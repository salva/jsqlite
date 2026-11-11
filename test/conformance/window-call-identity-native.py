"""Regenerate compact Window-call observations with a pinned SQLite public-C library.
Usage: python3 test/conformance/window-call-identity-native.py /path/libsqlite3.so
Queries live in the compact golden; no native runtime dependency in the TS test.
"""
import ctypes as C
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[2]
golden = pathlib.Path(__file__).with_suffix('.json')
lib = C.CDLL(sys.argv[1])
P = C.c_void_p
signatures = {
    'sourceid': ([], C.c_char_p),
    'open_v2': ([C.c_char_p, C.POINTER(P), C.c_int, C.c_char_p], C.c_int),
    'prepare_v2': ([P, C.c_char_p, C.c_int, C.POINTER(P), P], C.c_int),
    'step': ([P], C.c_int), 'finalize': ([P], C.c_int), 'close': ([P], C.c_int),
    'column_count': ([P], C.c_int), 'column_type': ([P, C.c_int], C.c_int),
    'column_int64': ([P, C.c_int], C.c_longlong),
    'column_double': ([P, C.c_int], C.c_double),
    'errmsg': ([P], C.c_char_p),
}
for name in ['name', 'decltype', 'database_name', 'table_name', 'origin_name']:
    signatures['column_' + name] = ([P, C.c_int], C.c_char_p)
for name, (args, result) in signatures.items():
    fn = getattr(lib, 'sqlite3_' + name)
    fn.argtypes, fn.restype = args, result
assert lib.sqlite3_sourceid().decode() == json.loads((root / 'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
generation = json.loads((root / 'test/fixtures/CURRENT.json').read_text())['generationId']
db = P()
assert lib.sqlite3_open_v2(str(root / f'test/fixtures/generations/{generation}/generated/subquery-utf8.db').encode(), C.byref(db), 1, None) == 0
out = []
try:
    for case in json.loads(golden.read_text()):
        stmt = P()
        try:
            assert lib.sqlite3_prepare_v2(db, case['sql'].encode(), -1, C.byref(stmt), None) == 0
            metadata = []
            for i in range(lib.sqlite3_column_count(stmt)):
                item = {}
                for key, suffix in [('name', 'name'), ('declaredType', 'decltype'), ('database', 'database_name'), ('table', 'table_name'), ('origin', 'origin_name')]:
                    value = getattr(lib, 'sqlite3_column_' + suffix)(stmt, i)
                    item[key] = value.decode() if value else None
                metadata.append(item)
            rows = []
            while True:
                rc = lib.sqlite3_step(stmt)
                if rc == 101:
                    break
                assert rc == 100
                row = []
                for i in range(lib.sqlite3_column_count(stmt)):
                    kind = lib.sqlite3_column_type(stmt, i)
                    if kind == 1:
                        value = {'type': 'integer', 'value': str(lib.sqlite3_column_int64(stmt, i))}
                    elif kind == 2:
                        value = {'type': 'real', 'value': format(lib.sqlite3_column_double(stmt, i), '.17g')}
                    else:
                        assert kind == 5, 'This finite corpus has INTEGER/REAL/NULL outputs only'
                        value = {'type': 'null', 'value': None}
                    row.append(value)
                rows.append(row)
            out.append({'sql': case['sql'], 'metadata': metadata, 'rows': rows})
        finally:
            if stmt:
                assert lib.sqlite3_finalize(stmt) == 0
    for sql, error in [
        ('SELECT abs(a) FILTER (WHERE a>2) FROM t1', 'FILTER may not be used with non-aggregate abs()'),
        ('SELECT abs(a) FILTER (WHERE a>2) OVER () FROM t1', 'abs() may not be used as a window function'),
    ]:
        stmt = P()
        assert lib.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(stmt), None) == 1
        assert not stmt
        assert lib.sqlite3_errmsg(db).decode() == error
finally:
    assert lib.sqlite3_close(db) == 0
assert out == json.loads(golden.read_text()), 'Native observations changed'
print(f'Pinned SourceID; {len(out)} exact golden queries and 2 atomic negative controls matched')
