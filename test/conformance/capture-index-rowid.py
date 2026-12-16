#!/usr/bin/env python3
"""Capture selected-index rowid read compatibility using the pinned development oracle."""
import argparse
import ctypes as C
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
p = argparse.ArgumentParser()
p.add_argument('--library', required=True)
p.add_argument('--output-dir', type=Path, required=True)
a = p.parse_args()
a.output_dir.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('oracle', Path(__file__).with_name('capture-index-planner.py'))
o = importlib.util.module_from_spec(spec)
spec.loader.exec_module(o)
d = o.load(a.library)
pin = json.loads((ROOT / 'reference/sqlite/manifest.json').read_text())
assert d.sqlite3_sourceid().decode() == pin['sqliteSourceId']
assert d.sqlite3_libversion().decode() == pin['version']
d.sqlite3_extended_errcode.argtypes = [C.c_void_p]
d.sqlite3_extended_errcode.restype = C.c_int
fields = {'name': 'name', 'declaredType': 'decltype', 'database': 'database_name',
          'table': 'table_name', 'origin': 'origin_name'}
meta = {k: getattr(d, 'sqlite3_column_' + v) for k, v in fields.items()}
for f in meta.values():
    f.argtypes = [C.c_void_p, C.c_int]
    f.restype = C.c_char_p
queries = {
    'deferred': 'SELECT json(a) AS expr,a FROM j INDEXED BY j_json WHERE id+0=?1 LIMIT 1',
    'idxrowid': 'SELECT id FROM j INDEXED BY j_json WHERE id+0=?1 LIMIT 1',
    'off-path': 'SELECT json(a) AS expr,a FROM j NOT INDEXED WHERE id+0=?1 LIMIT 1',
    'expression-only': 'SELECT json(a) FROM j INDEXED BY j_json LIMIT 1',
}
results = []
for enc, first_serial in [('UTF-8', 19), ('UTF-16le', 25), ('UTF-16be', 25)]:
    fixture = ROOT / f'test/conformance/fixtures/expression-index-order-{enc}.db'
    for variant, offset, byte in [('clean', 0, None), ('overlong', 2, 125), ('reserved-10', 2, 10), ('reserved-11', 2, 11),
                                  ('short-header', 1, 2), ('large-header', 1, 127),
                                  ('noninteger-tail', 3, 7), ('short-tail', 3, 6)]:
        b = bytearray(fixture.read_bytes())
        root = 1024
        cell = root + int.from_bytes(b[root+8:root+10], 'big')
        assert b[root] == 10 and b[cell+1:cell+4] == bytes([3, first_serial, 1])
        if byte is not None:
            b[cell+offset] = byte
        name = f'{enc}-{variant}.db'
        path = a.output_dir / name
        path.write_bytes(b)
        db = C.c_void_p()
        assert d.sqlite3_open_v2(str(path).encode(), C.byref(db), 1, None) == 0
        for label, sql in queries.items():
            if label == 'expression-only' and variant not in ('reserved-10', 'reserved-11', 'overlong'):
                continue
            st = C.c_void_p()
            assert d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(st), None) == 0
            cols = [{k: ((x := f(st, i)) and x.decode()) for k, f in meta.items()}
                    for i in range(d.sqlite3_column_count(st))]
            binds = [None] if label == 'expression-only' else [2, 1]
            ops, _ = o.query(d, db, 'EXPLAIN ' + sql, [] if binds == [None] else [2])
            opnames = [o.text(row[1]) for row in ops]
            assert ('DeferredSeek' in opnames) == (label in ('deferred', 'expression-only')), opnames
            assert ('IdxRowid' in opnames) == (label in ('deferred', 'idxrowid')), opnames
            if label == 'expression-only':
                assert 'Column' in opnames
            case = dict(file=name, encoding=enc, variant=variant, sha256=hashlib.sha256(b).hexdigest(),
                        label=label, sql=sql, metadata=cols, runs=[])
            for bind in binds:
                if bind is not None:
                    assert d.sqlite3_bind_int64(st, 1, bind) == 0
                for _ in range(2):
                    rows = []
                    while (rc := d.sqlite3_step(st)) == 100:
                        types = [d.sqlite3_column_type(st, i) for i in range(len(cols))]
                        assert all(t in (1, 3, 5) for t in types)
                        rows.append([[{1: 'integer', 3: 'text', 5: 'null'}[t],
                                      str(d.sqlite3_column_int64(st, i)) if t == 1 else
                                      C.string_at(d.sqlite3_column_text(st, i), d.sqlite3_column_bytes(st, i)).decode()
                                      if t == 3 else None] for i, t in enumerate(types)])
                    extended = d.sqlite3_extended_errcode(db) if rc != 101 else None
                    reset = d.sqlite3_reset(st)
                    assert rc in (101, 11) and reset == (0 if rc == 101 else rc)
                    case['runs'].append(dict(bind=bind, rows=rows, rc=rc, extended=extended, reset=reset))
            assert d.sqlite3_finalize(st) == 0
            results.append(case)
        assert d.sqlite3_close(db) == 0
(a.output_dir / 'native.json').write_text(json.dumps(results, indent=2) + '\n')
print(f'Captured {len(results)} SQLite cases / {sum(len(c["runs"]) for c in results)} executions')
