"""Regenerate compact Window-call observations with a pinned SQLite public-C library.
Usage: python3 test/conformance/window-ownership-native.py /path/libsqlite3.so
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
    'reset': ([P], C.c_int),
    'column_text': ([P, C.c_int], P), 'column_blob': ([P, C.c_int], P),
    'column_bytes': ([P, C.c_int], C.c_int),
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
encoding = sys.argv[2] if len(sys.argv) > 2 else 'utf8'
assert encoding in ('utf8', 'utf16le', 'utf16be')
assert lib.sqlite3_open_v2(str(root / f'test/fixtures/generations/{generation}/generated/subquery-{encoding}.db').encode(), C.byref(db), 1, None) == 0

def read_metadata(stmt):
    metadata = []
    for i in range(lib.sqlite3_column_count(stmt)):
        item = {}
        for key, suffix in [('name', 'name'), ('declaredType', 'decltype'), ('database', 'database_name'), ('table', 'table_name'), ('origin', 'origin_name')]:
            value = getattr(lib, 'sqlite3_column_' + suffix)(stmt, i)
            item[key] = value.decode() if value is not None else None
        metadata.append(item)
    return metadata

exact = json.loads(golden.read_text())
invariants = json.loads(golden.with_name('window-ownership-invariants.json').read_text())
out = []
try:
    for case in exact + invariants:
        stmt = P()
        try:
            assert lib.sqlite3_prepare_v2(db, case['sql'].encode(), -1, C.byref(stmt), None) == 0
            invariant = 'rows' not in case
            metadata = ([dict(name=name, declaredType=None, database=None, table=None, origin=None)
                         for name in ('k', 'row_number() OVER (ORDER BY t1.a)')]
                        if invariant else case['metadata'])
            for cycle in range(12 if invariant else 3):
                if cycle:
                    assert lib.sqlite3_reset(stmt) == 0
                assert read_metadata(stmt) == metadata, (encoding, cycle, case['sql'])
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
                        elif kind in (3, 4):
                            pointer = (lib.sqlite3_column_text if kind == 3 else lib.sqlite3_column_blob)(stmt, i)
                            size = lib.sqlite3_column_bytes(stmt, i)
                            data = C.string_at(pointer, size) if size else b''
                            value = {'type': 'text' if kind == 3 else 'blob',
                                     'value': data.decode('utf-8') if kind == 3 else data.hex()}
                        else:
                            assert kind == 5
                            value = {'type': 'null', 'value': None}
                        row.append(value)
                    rows.append(row)
                assert read_metadata(stmt) == metadata, (encoding, cycle, case['sql'])
                context = f'{encoding} cycle {cycle}: {case["sql"]}'
                if invariant:
                    expected_ranks = case.get('ranks')
                    assert len(rows) == (len(expected_ranks) if expected_ranks else case['count']), context
                    assert all(k['type'] == case['type'] and n['type'] == 'integer' for k, n in rows), context
                    ranks = sorted(int(n['value']) for _, n in rows)
                    assert len(set(ranks)) == len(ranks) and all(1 <= n <= 4 for n in ranks), context
                    if expected_ranks:
                        assert ranks == expected_ranks, context
                    keys = [int(k['value']) if case['type'] == 'integer' else k['value'] for k, _ in rows]
                    assert keys == sorted(keys, reverse=case.get('desc', False)), context
                else:
                    assert rows == case['rows'], context
            if not invariant:
                out.append({'sql': case['sql'], 'metadata': metadata, 'rows': rows})
        finally:
            if stmt:
                assert lib.sqlite3_finalize(stmt) == 0
    # Correlated Window input error retains phase and prior error at reset/finalize.
    stmt = P()
    sql = 'SELECT a,(SELECT sum(abs(-9223372036854775808)) OVER () FROM t1 b WHERE b.a=t1.a) FROM t1 ORDER BY a'
    assert lib.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(stmt), None) == 0
    for cycle in range(3):
        if cycle:
            assert lib.sqlite3_reset(stmt) == 1
        assert lib.sqlite3_step(stmt) == 1
        assert lib.sqlite3_errmsg(db).decode() == 'integer overflow'
    assert lib.sqlite3_finalize(stmt) == 1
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
assert out == exact, 'Native observations changed'
print(f'Pinned SourceID; {encoding}: {len(out)} exact golden queries x 3 executions + {len(invariants)} sorted-projection queries x 12 executions and 2 atomic negative controls matched')

# The existing enrolled command validates every native fixture, bounded by the
# runner's prerequisite watchdog; no native runtime is shipped to consumers.
if len(sys.argv) == 2:
    import subprocess
    for other in ('utf16le', 'utf16be'):
        subprocess.run([sys.executable, '-I', '-B', __file__, sys.argv[1], other], check=True, timeout=50)
