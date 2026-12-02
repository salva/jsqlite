#!/usr/bin/env python3
"""Pinned native controls for select-joined-union-all-compiler.test.mjs."""
import ctypes as C
import hashlib
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[2]
lib = C.CDLL(sys.argv[1])
P, I, S = C.c_void_p, C.c_int, C.c_char_p
metadata = ['name', 'decltype', 'database_name', 'table_name', 'origin_name']
for name, args, result in [
    ('sourceid', [], S), ('errmsg', [P], S), ('open_v2', [S, C.POINTER(P), I, S], I),
    ('prepare_v2', [P, S, I, C.POINTER(P), C.POINTER(S)], I),
    ('bind_int64', [P, I, C.c_int64], I), ('bind_null', [P, I], I),
    ('step', [P], I), ('reset', [P], I), ('finalize', [P], I), ('close', [P], I),
    ('column_type', [P, I], I), ('column_int64', [P, I], C.c_int64),
    *[('column_' + key, [P, I], S) for key in metadata],
]:
    fn = getattr(lib, 'sqlite3_' + name)
    fn.argtypes, fn.restype = args, result

assert lib.sqlite3_sourceid().decode() == json.loads((root / 'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
fixtures = root / 'test/fixtures'
current = json.loads((fixtures / 'CURRENT.json').read_text())
generation = fixtures / 'generations' / current['generationId']
catalog = json.loads((generation / 'catalog.json').read_text())
entries = {entry['id']: entry for entry in catalog['semantic']['fixtures']}
sql = 'WITH c(a) AS MATERIALIZED (SELECT 2) SELECT x.a AS a FROM t1 x JOIN c ON c.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1'
nonempty = sql.replace('SELECT 2', 'VALUES(1),(3),(7)')
bounded = nonempty.split(' UNION ALL ')[0] + ' ORDER BY 1 LIMIT ?2 OFFSET ?3'
original = 'SELECT d.x FROM (SELECT t2.x AS x FROM t1 JOIN t2 ON t1.a=t2.x UNION ALL SELECT 9 ORDER BY 1) d LIMIT 2 OFFSET 1'
bound_derived = original.replace('t1.a=t2.x', 't1.a=t2.x AND 0').replace('SELECT 9', 'SELECT ?1').replace('LIMIT 2 OFFSET 1', 'LIMIT ?2 OFFSET ?3')
retained = f'SELECT a FROM ({nonempty}) AS d LIMIT 2'
cases = [
    (sql, [((10, 9), [9]), ((0, None), [None]), ((10, 9), [9])]),
    (nonempty, [((10, 2), [1, 2, 3, 7]), ((4, 3), [1, 3, 3]), ((1, None), [None])]),
    (bounded, [((10, 1, 1), [3]), ((10, 0, 0), []), ((4, -1, 0), [1, 3])]),
    (original, [((), [1, 3]), ((), [1, 3])]),
    (bound_derived, [((12, 2, 0), [12]), ((12, 2, 1), []), ((None, 2, 0), [None]), ((12, 0, 0), []), ((12, 2, 0), [12])]),
    (retained, [((10, 2), [1, 2]), ((1, 2), [2]), ((10, 2), [1, 2])]),
    ('SELECT 99', [((), [99])]),
]
for encoding in ['utf8', 'utf16le', 'utf16be']:
    entry = entries['subquery-' + encoding]
    image = generation / entry['path']
    digest = hashlib.sha256(image.read_bytes()).hexdigest()
    assert digest == entry['sha256'] and image.stat().st_size == entry['bytes']
    assert not any(image.with_name(image.name + suffix).exists() for suffix in ('-wal', '-shm', '-journal'))
    db = P()
    assert lib.sqlite3_open_v2((image.as_uri() + '?immutable=1').encode(), C.byref(db), 0x41, None) == 0
    invalid = P()
    assert lib.sqlite3_prepare_v2(db, original.replace('SELECT 9', 'SELECT missing').encode(), -1, C.byref(invalid), None) == 1
    assert not invalid.value and lib.sqlite3_errmsg(db) == b'no such column: missing'
    for query, runs in cases:
        stmt = P()
        assert lib.sqlite3_prepare_v2(db, query.encode(), -1, C.byref(stmt), None) == 0
        fields = tuple(getattr(lib, 'sqlite3_column_' + k)(stmt, 0) for k in metadata)
        if query in (original, bound_derived, retained):
            assert fields == (b'a' if query == retained else b'x', None, None, None, None)
        elif query != 'SELECT 99':
            assert fields == (b'a', b'INTEGER', b'main', b't1', b'a')
        for bindings, expected in runs:
            for i, value in enumerate(bindings, 1):
                assert (lib.sqlite3_bind_null(stmt, i) if value is None else lib.sqlite3_bind_int64(stmt, i, value)) == 0
            rows = []
            while (rc := lib.sqlite3_step(stmt)) == 100:
                kind = lib.sqlite3_column_type(stmt, 0)
                rows.append((kind, None if kind == 5 else lib.sqlite3_column_int64(stmt, 0)))
            assert rc == 101
            assert rows == [(5 if value is None else 1, value) for value in expected]
            assert lib.sqlite3_reset(stmt) == 0
            print(encoding, digest, fields, bindings, rows, 'DONE/reset=101/0')
        assert lib.sqlite3_finalize(stmt) == 0
    assert lib.sqlite3_close(db) == 0
