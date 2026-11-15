"""Capture pinned public-C window DISTINCT observations; no TS-derived expectations.
Run: python3 -I -B test/conformance/sqlf0003-window-distinct-native.py LIB CORPUS
Redirect stdout to sqlf0003-window-distinct-native.json; rerun and compare to verify.
"""
import ctypes as C
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[2]
lib = C.CDLL(sys.argv[1])
P = C.c_void_p
for name, args, result in [
    ('sourceid', [], C.c_char_p),
    ('open_v2', [C.c_char_p, C.POINTER(P), C.c_int, P], C.c_int),
    ('prepare_v2', [P, C.c_char_p, C.c_int, C.POINTER(P), P], C.c_int),
    ('step', [P], C.c_int), ('reset', [P], C.c_int),
    ('finalize', [P], C.c_int), ('close', [P], C.c_int),
    ('column_count', [P], C.c_int), ('column_type', [P, C.c_int], C.c_int),
    ('column_int64', [P, C.c_int], C.c_longlong),
    ('column_double', [P, C.c_int], C.c_double),
    ('column_text', [P, C.c_int], P), ('column_blob', [P, C.c_int], P),
    ('column_bytes', [P, C.c_int], C.c_int),
] + [('column_' + n, [P, C.c_int], C.c_char_p) for n in
     ['name', 'decltype', 'database_name', 'table_name', 'origin_name']]:
    fn = getattr(lib, 'sqlite3_' + name)
    fn.argtypes, fn.restype = args, result
assert lib.sqlite3_sourceid().decode() == json.loads((root / 'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
queries = [
    'SELECT DISTINCT RANK() OVER () FROM t1',
    'SELECT RANK() OVER () FROM t1',
    'SELECT ALL RANK() OVER () FROM t1',
    'SELECT DISTINCT RANK() OVER () FROM t1 LIMIT 1 OFFSET 1',
    'SELECT DISTINCT RANK() OVER () FROM t1 ORDER BY 1 DESC LIMIT 1',
    'SELECT DISTINCT RANK() OVER (), NULL FROM t1',
    'SELECT DISTINCT RANK() OVER () FROM t1 WHERE 0',
    'SELECT DISTINCT row_number() OVER () FROM t1',
    "SELECT DISTINCT rank() OVER (), (CASE WHEN rowid%2=0 THEN 'A' ELSE 'a' END) COLLATE NOCASE FROM t1",
    'SELECT DISTINCT rank() OVER (), dense_rank() OVER (ORDER BY rowid DESC) FROM t1 ORDER BY 2 LIMIT 3 OFFSET 2',
    'SELECT DISTINCT rank() OVER (), count(*) FROM t1 GROUP BY rowid%3 ORDER BY 2',
    'SELECT (SELECT DISTINCT rank() OVER () FROM t1), 17',
    'SELECT 1 IN (SELECT DISTINCT rank() OVER () FROM t1)',
    'SELECT ALL rank() OVER () FROM t1 UNION ALL SELECT DISTINCT rank() OVER () FROM t1',
    "SELECT DISTINCT rank() OVER (), CAST(1 AS REAL), x'00ff' FROM t1",
]
outputs = []
for encoding in ['UTF-8', 'UTF-16le', 'UTF-16be']:
    db = P()
    assert lib.sqlite3_open_v2(str(pathlib.Path(sys.argv[2]) / (encoding + '.db')).encode(), C.byref(db), 1, None) == 0
    cases = []
    try:
        for sql in queries:
            stmt = P()
            assert lib.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(stmt), None) == 0, sql
            try:
                metadata = [{k: (v.decode() if v else None) for k, v in
                             [(key, getattr(lib, 'sqlite3_column_' + suffix)(stmt, i)) for key, suffix in
                              [('name', 'name'), ('declaredType', 'decltype'), ('database', 'database_name'), ('table', 'table_name'), ('origin', 'origin_name')]]}
                            for i in range(lib.sqlite3_column_count(stmt))]
                for cycle in range(3):
                    if cycle:
                        assert lib.sqlite3_reset(stmt) == 0
                    rows = []
                    while True:
                        rc = lib.sqlite3_step(stmt)
                        if rc == 101:
                            break
                        assert rc == 100, (sql, rc)
                        row = []
                        for i in range(len(metadata)):
                            kind = lib.sqlite3_column_type(stmt, i)
                            if kind == 1:
                                value = str(lib.sqlite3_column_int64(stmt, i))
                            elif kind == 2:
                                value = format(lib.sqlite3_column_double(stmt, i), '.17g')
                            elif kind in (3, 4):
                                pointer = (lib.sqlite3_column_text if kind == 3 else lib.sqlite3_column_blob)(stmt, i)
                                data = C.string_at(pointer, lib.sqlite3_column_bytes(stmt, i))
                                value = data.decode() if kind == 3 else data.hex()
                            else:
                                assert kind == 5
                                value = None
                            row.append({'type': ['integer', 'real', 'text', 'blob', 'null'][kind-1], 'value': value})
                        rows.append(row)
                    if cycle:
                        assert rows == first
                    first = rows
                cases.append({'sql': sql, 'metadata': metadata, 'rows': rows})
            finally:
                assert lib.sqlite3_finalize(stmt) == 0
    finally:
        assert lib.sqlite3_close(db) == 0
    if outputs:
        assert cases == outputs[0]
    outputs.append(cases)
print(json.dumps(outputs[0], separators=(',', ':')))
