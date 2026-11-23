#!/usr/bin/env python3
"""Capture only admitted grouped Window coroutine controls on read-only fixtures."""
import ctypes as C
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('aggregate', here / 'capture-aggregate-window.py')
aggregate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(aggregate)
d = aggregate.load(sys.argv[1])
assert d.sqlite3_libversion() == b'3.53.4'
P = C.c_void_p
d.sqlite3_open_v2.argtypes = [C.c_char_p, C.POINTER(P), C.c_int, C.c_char_p]
for suffix in ('database_name', 'table_name', 'origin_name'):
    f = getattr(d, 'sqlite3_column_' + suffix)
    f.argtypes = [P, C.c_int]
    f.restype = C.c_char_p
source = d.sqlite3_sourceid().decode()
assert source == '2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
queries = {
    'having-partition-outer': 'SELECT i,t,max(r),sum(max(r)) OVER (PARTITION BY n ORDER BY i ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM t GROUP BY n,i HAVING max(r)<>2.5 ORDER BY i DESC',
    'partition-rollover': 'SELECT i,t,max(r),sum(max(r)) OVER (PARTITION BY t ORDER BY i ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM t GROUP BY t,i',
    'ascending': 'SELECT max(b),count(*) OVER (ORDER BY t) FROM t GROUP BY t',
    'collation': 'SELECT max(b),count(*) OVER (ORDER BY t COLLATE NOCASE) FROM t GROUP BY t',
    'nulls-last': 'SELECT max(b),count(*) OVER (ORDER BY t NULLS LAST) FROM t GROUP BY t',
}
variants = []
for fixture in ('typed', 'typed-utf-16le', 'typed-utf-16be'):
    path = here.parent / 'fixtures' / 'aggregate-window' / (fixture + '.db')
    h = P()
    assert d.sqlite3_open_v2(bytes(path), C.byref(h), 1, None) == 0
    for id_, sql in queries.items():
        st = P()
        assert d.sqlite3_prepare_v2(h, sql.encode(), -1, C.byref(st), None) == 0, d.sqlite3_errmsg(h)
        n = d.sqlite3_column_count(st)
        columns = [{key: aggregate.textptr(getattr(d, 'sqlite3_column_' + fn)(st, i))
                    for key, fn in [('name', 'name'), ('declaredType', 'decltype'), ('database', 'database_name'), ('table', 'table_name'), ('origin', 'origin_name')]}
                   for i in range(n)]
        runs = []
        for _ in range(2):
            rows = []
            while (rc := d.sqlite3_step(st)) == 100:
                row = [aggregate.cell(d, st, i) for i in range(n)]
                for cell in row:
                    if cell['type'] == 'text':
                        cell['value'] = bytes.fromhex(cell.pop('utf8Hex')).decode()
                rows.append(row)
            assert rc == 101
            runs.append(rows)
            assert d.sqlite3_reset(st) == 0
        assert d.sqlite3_finalize(st) == 0
        variants.append(dict(fixture=fixture, fixtureSha256=hashlib.sha256(path.read_bytes()).hexdigest(), id=id_, sql=sql, columns=columns, runs=runs))
    assert d.sqlite3_close(h) == 0
print(json.dumps(dict(sourceId=source, variants=variants), sort_keys=True, separators=(',', ':')))
