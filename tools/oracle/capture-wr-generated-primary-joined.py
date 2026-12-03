"""Capture joined WR primary reads from the existing images using the pinned oracle .so."""
import ctypes as C
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / 'test/fixtures/wr-generated-primary'
lib = C.CDLL(sys.argv[1])
P = C.c_void_p


def api(name, args, result=C.c_int):
    fn = getattr(lib, 'sqlite3_' + name)
    fn.argtypes, fn.restype = args, result
    return fn


sourceid = api('sourceid', [], C.c_char_p)
open_db = api('open_v2', [C.c_char_p, C.POINTER(P), C.c_int, C.c_char_p])
close = api('close', [P])
prepare = api('prepare_v2', [P, C.c_char_p, C.c_int, C.POINTER(P), P])
step, reset, finalize, count = (api(n, [P]) for n in ('step', 'reset', 'finalize', 'column_count'))
kind = api('column_type', [P, C.c_int])
integer = api('column_int64', [P, C.c_int], C.c_int64)
metadata = {k: api('column_' + n, [P, C.c_int], C.c_char_p) for k, n in {
    'name': 'name', 'declaredType': 'decltype', 'database': 'database_name',
    'table': 'table_name', 'origin': 'origin_name',
}.items()}


def read(db, sql):
    stmt = P()
    assert prepare(db, sql.encode(), -1, C.byref(stmt), None) == 0, sql
    columns = range(count(stmt))
    meta = [{k: None if (v := fn(stmt, i)) is None else v.decode()
             for k, fn in metadata.items()} for i in columns]
    replay = []
    for cycle in range(2):
        rows = []
        while (rc := step(stmt)) == 100:
            row = []
            for i in columns:
                t = kind(stmt, i)
                assert t in (1, 5), (sql, t)
                row.append({'type': 'integer', 'value': str(integer(stmt, i))} if t == 1 else {'type': 'null'})
            rows.append(row)
        assert rc == 101, (sql, rc)
        replay.append(rows)
        if cycle == 0:
            assert reset(stmt) == 0
    assert finalize(stmt) == 0 and replay[0] == replay[1], sql
    return {'meta': meta, 'rows': replay[0]}


assert sourceid().decode() == json.loads((ROOT / 'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
cases = json.loads((FIXTURE / 'joined-cases.json').read_text())
captures = []
for enc in ('UTF-8', 'UTF-16le', 'UTF-16be'):
    db = P()
    assert open_db(str(FIXTURE / (enc + '.db')).encode(), C.byref(db), 1, None) == 0
    captures.append({name: read(db, sql) for name, sql in cases.items()})
    assert close(db) == 0
assert captures[0] == captures[1] == captures[2]
print(json.dumps(captures[0], indent=2))
