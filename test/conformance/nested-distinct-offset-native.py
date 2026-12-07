"""Pinned native half of nested-distinct-offset.test.mjs; no system fallback."""
import ctypes as C
import json
from pathlib import Path
import runpy
import sys

root = Path(__file__).resolve().parents[2]
helpers = runpy.run_path(str(Path(__file__).with_name('capture-relational-working-state.py')))
library = Path(sys.argv[1]).resolve(strict=True)
db = helpers['load'](str(library))
pin = json.loads((root / 'reference/sqlite/manifest.json').read_text())
assert db.sqlite3_sourceid().decode() == pin['sqliteSourceId']
assert db.sqlite3_libversion().decode() == pin['version']
db.sqlite3_bind_int64.argtypes = [C.c_void_p, C.c_int, C.c_int64]
fields = [getattr(db, 'sqlite3_column_' + k) for k in ('name', 'decltype', 'database_name', 'table_name', 'origin_name')]
for fn in fields:
    fn.argtypes = [C.c_void_p, C.c_int]

def capture(handle, case):
    def error(rc):
        return [rc, db.sqlite3_extended_errcode(handle), db.sqlite3_errmsg(handle).decode()]

    stmt = C.c_void_p()
    name = case['name']
    rc = db.sqlite3_prepare_v2(handle, case['sql'].encode(), -1, C.byref(stmt), None)
    if rc:
        return dict(name=name, prepare=error(rc))

    def metadata():
        return [[helpers['text_at'](fn, stmt, i) for fn in fields] for i in range(db.sqlite3_column_count(stmt))]

    def bind(values):
        for i, value in enumerate(values, 1):
            assert db.sqlite3_bind_int64(stmt, i, int(value)) == 0

    bind(case['bindings'])
    columns, runs = metadata(), []
    rebound = case['rebind']
    for i in range(3 if rebound else 2):
        if i == 2:
            bind(rebound)
        rows = []
        while (rc := db.sqlite3_step(stmt)) == 100:
            rows.append([helpers['cell'](db, stmt, j) for j in range(len(columns))])
        run = dict(rows=rows, step='done' if rc == 101 else error(rc))
        if i == 0 or (i == 1 and rebound):
            rc = db.sqlite3_reset(stmt)
            run['reset'] = error(rc) if rc else 'ok'
            assert metadata() == columns
        runs.append(run)
    rc = db.sqlite3_finalize(stmt)
    return dict(name=name, columns=columns, runs=runs, finalize=error(rc) if rc else 'ok')

handle = C.c_void_p()
assert db.sqlite3_open(str(Path(sys.argv[2]).resolve(strict=True)).encode(), C.byref(handle)) == 0
try:
    print(json.dumps([capture(handle, case) for case in json.load(sys.stdin)]))
finally:
    assert db.sqlite3_close(handle) == 0
