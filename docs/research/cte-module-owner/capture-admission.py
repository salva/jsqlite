"""Capture prepare and lifecycle on the existing read-only G96 images."""
import ctypes as C
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
repo = here.parents[2]
library = Path(sys.argv[1])
library_sha = 'ff7977483b0c50a8d3c3af2b4969c804343aa79d1c7a418c243886e04e72736c'
assert library.resolve() == library
assert hashlib.sha256(library.read_bytes()).hexdigest() == library_sha
spec = importlib.util.spec_from_file_location('capture', repo / 'test/conformance/capture-index-planner.py')
capture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(capture)
d = capture.load(str(library))
source_id = d.sqlite3_sourceid().decode()
assert source_id == json.loads((repo / 'reference/sqlite/manifest.json').read_text())['sqliteSourceId']

sql = {
    'missing': 'WITH c AS (SELECT x,js FROM t) SELECT j.value FROM c JOIN json_each(c.missing) j',
    'derived': 'SELECT c.x,j.value FROM (SELECT x,js FROM t LIMIT 2) c JOIN json_each(c.js) j ORDER BY c.x,j.value',
    'derivedGroup': 'SELECT c.x,sum(j.value) FROM (SELECT x,js FROM t LIMIT 2) c JOIN json_each(c.js) j GROUP BY c.x',
    'recursive': "WITH RECURSIVE c(x,js) AS (SELECT 1,'[7]' UNION ALL SELECT x+1,js FROM c WHERE x<2) SELECT c.x,j.value FROM c JOIN json_each(c.js) j",
    'rowid': 'WITH c AS (SELECT x,js FROM t) SELECT c.rowid FROM c JOIN json_each(c.js) j',
}
fields = dict(zip(['name', 'declaredType', 'database', 'table', 'origin'],
                  ['name', 'decltype', 'database_name', 'table_name', 'origin_name']))
for name in fields.values():
    fn = getattr(d, 'sqlite3_column_' + name)
    fn.argtypes = [C.c_void_p, C.c_int]
    fn.restype = C.c_char_p
d.sqlite3_errmsg.argtypes = [C.c_void_p]
d.sqlite3_errmsg.restype = C.c_char_p


def query(db, text, unordered=False):
    stmt = C.c_void_p()
    rc = d.sqlite3_prepare_v2(db, text.encode(), -1, C.byref(stmt), None)
    if rc != 0:
        assert not stmt.value
        return {'prepare': rc, 'message': d.sqlite3_errmsg(db).decode()}
    assert stmt.value
    try:
        assert d.sqlite3_close(db) == 5  # Live VDBE; BUSY leaves connection usable.
        width = d.sqlite3_column_count(stmt)
        metadata = [{key: value.decode() if (value := getattr(d, 'sqlite3_column_' + name)(stmt, i)) is not None else None
                     for key, name in fields.items()} for i in range(width)]
        runs = []
        for _ in range(2):
            rows = []
            while (rc := d.sqlite3_step(stmt)) == 100:
                rows.append([capture.cell(d, stmt, i) for i in range(width)])
            assert rc == 101
            runs.append(sorted(rows, key=json.dumps) if unordered else rows)
            assert d.sqlite3_reset(stmt) == 0
        assert runs[0] == runs[1]
        return {'prepare': 0, 'busy': 5, 'metadata': metadata, 'rows': runs[0]}
    finally:
        assert d.sqlite3_finalize(stmt) == 0


results = {}
for code, image in enumerate(json.loads((here / 'native.json').read_text())['encodings'], 1):
    file = repo / 'test/fixtures/cte-module-owner' / image['file']
    data = file.read_bytes()
    assert hashlib.sha256(data).hexdigest() == image['sha256']
    assert int.from_bytes(data[56:60], 'big') == code
    db = C.c_void_p()
    assert d.sqlite3_open_v2(str(file).encode(), C.byref(db), 1, None) == 0
    try:
        cases = {}
        for name, text in sql.items():
            cases[name] = query(db, text, unordered=name in ('recursive', 'derivedGroup'))
            assert query(db, 'SELECT 1')['rows'] == [[{'type': 'integer', 'value': '1'}]]
        assert all(case['prepare'] == (1 if name in ('missing', 'rowid') else 0)
                   for name, case in cases.items())
        results[image['encoding']] = cases
    finally:
        assert d.sqlite3_close(db) == 0

# This small matrix has the same result in each physical encoding.
assert list(results) == ['UTF-8', 'UTF-16le', 'UTF-16be']
assert all(cases == results['UTF-8'] for cases in results.values())
print(json.dumps({'sourceId': source_id, 'librarySha': library_sha,
                  'encodings': list(results), 'sql': sql, 'cases': results['UTF-8']}, indent=2))
