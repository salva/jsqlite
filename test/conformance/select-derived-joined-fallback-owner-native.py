#!/usr/bin/env python3
"""Pinned native controls for the live retained joined ordered ALL producer."""
import ctypes as C
import hashlib
import json
from pathlib import Path
import sys

P = C.c_void_p
lib = C.CDLL(sys.argv[1])
for name, args, restype in [
    ('sourceid', [], C.c_char_p), ('open_v2', [C.c_char_p,C.POINTER(P),C.c_int,C.c_char_p], C.c_int),
    ('prepare_v2', [P,C.c_char_p,C.c_int,C.POINTER(P),P], C.c_int), ('errmsg', [P], C.c_char_p),
    ('step', [P], C.c_int), ('reset', [P], C.c_int), ('finalize', [P], C.c_int), ('close', [P], C.c_int),
    ('bind_parameter_index', [P,C.c_char_p], C.c_int), ('bind_int64', [P,C.c_int,C.c_longlong], C.c_int),
    ('bind_text', [P,C.c_int,C.c_char_p,C.c_int,P], C.c_int), ('bind_null', [P,C.c_int], C.c_int),
    ('column_type', [P,C.c_int], C.c_int), ('column_int64', [P,C.c_int], C.c_longlong),
    *[(f'column_{n}', [P,C.c_int], C.c_char_p) for n in ('name','decltype','database_name','table_name','origin_name','text')],
]:
    f = getattr(lib, 'sqlite3_' + name)
    f.argtypes, f.restype = args, restype
    globals()[name] = f

root = Path(__file__).resolve().parents[2]
assert sourceid().decode() == json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
generation = json.loads((root/'test/fixtures/CURRENT.json').read_text())['generationId']
fixtures = root/'test/fixtures/generations'/generation
catalog = json.loads((fixtures/'catalog.json').read_text())['semantic']['fixtures']
witness = 'SELECT a FROM (WITH c(a) AS MATERIALIZED (VALUES(1),(3),(7)) SELECT x.a AS a FROM t1 x JOIN c ON c.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1) AS d LIMIT 2'
bound = witness.replace('LIMIT 2','LIMIT ?3 OFFSET ?4')
physical = 'SELECT d.x FROM (SELECT t2.x AS x FROM t1 JOIN t2 ON t1.a=t2.x UNION ALL SELECT 9 ORDER BY 1) d LIMIT 2 OFFSET 1'
physical_bound = physical.replace('t1.a=t2.x','t1.a=t2.x AND 0').replace('SELECT 9','SELECT ?1').replace('LIMIT 2 OFFSET 1','LIMIT ?2 OFFSET ?3')
cases = [
    (witness,b'a',[((10,2),[1,2]),((1,2),[2]),((10,2),[1,2])]),
    (bound,b'a',[((10,1,4,0),[1,1,3,7]),((10,9,2,1),[3,7]),((10,None,1,0),[None]),((10,2,0,0),[]),((4,'b',3,0),[1,3,'b'])]),
    (bound.replace('VALUES(1),(3),(7)','SELECT a FROM t1 WHERE 0'),b'a',[((10,2,3,0),[2])]),
    (bound.replace('SELECT ?2 ORDER','SELECT ?2 WHERE ?5 ORDER'),b'a',[((10,2,3,0,0),[1,3,7]),((1,2,3,0,0),[]),((10,2,3,0,1),[1,2,3])]),
    (bound.replace('SELECT ?2','SELECT abs(?2)'),b'a',[((10,-2**63,n,0),None if n else []) for n in (0,1,0)]),
    (physical,b'x',[((),[1,3]),((),[1,3])]),
    (physical_bound,b'x',[((12,2,0),[12]),((12,2,1),[]),((None,2,0),[None]),((12,0,0),[]),((12,2,0),[12])]),
    ('SELECT 99',b'99',[((),[99])]),
]

desc = json.loads((Path(__file__).with_name('select-derived-joined-desc-cases.json')).read_text())
for before, after, cycles in desc['cases']:
    cases.insert(-1, (desc['witness'].replace(before,after,1) if before else desc['witness'], b'a', cycles))

cases.insert(-1, (desc['witness'].replace('SELECT ?2','SELECT abs(?2)'), b'a',
                  [((10,-2**63,n,0),None if n else []) for n in (0,1,0)]))
errors = [
    (witness.replace('SELECT ?2','SELECT missing').replace('LIMIT 2','LIMIT 0'), b'no such column: missing'),
    (physical.replace('SELECT 9','SELECT missing'), b'no such column: missing'),
    (desc['witness'].replace('SELECT ?2','SELECT missing').replace('LIMIT ?3','LIMIT 0'), b'no such column: missing'),
    (desc['witness'].replace('1 DESC','1 COLLATE unavailable DESC'), b'no such collation sequence: unavailable'),
    (desc['witness'].replace('1 DESC','2 DESC'), b'ORDER BY term out of range'),
    (desc['witness'].replace('SELECT ?2','SELECT ?2, 0'), b'do not have the same number of result columns'),
]

def typed(value):
    return (5,None) if value is None else (3,value) if isinstance(value,str) else (1,value)

def run(db, sql, name, cycles):
    stmt = P()
    assert prepare_v2(db,sql.encode(),-1,C.byref(stmt),None) == 0, (sql,errmsg(db))
    try:
        assert [f(stmt,0) for f in (column_name,column_decltype,column_database_name,column_table_name,column_origin_name)] == [name,None,None,None,None]
        for bindings, expected in cycles:
            for i, value in enumerate(bindings,1):
                assert bind_parameter_index(stmt,f'?{i}'.encode()) == i
                rc = (bind_null(stmt,i) if value is None else bind_text(stmt,i,value.encode(),-1,P(-1))
                      if isinstance(value,str) else bind_int64(stmt,i,value))
                assert rc == 0
            rows = []
            while (rc := step(stmt)) == 100:
                tag = column_type(stmt,0)
                rows.append((tag,{1:lambda:column_int64(stmt,0),3:lambda:column_text(stmt,0).decode(),5:lambda:None}[tag]()))
            if expected is None:
                assert (rows,rc,errmsg(db)) == ([],1,b'integer overflow')
                assert reset(stmt) == 1
            else:
                assert (rows,rc) == ([typed(value) for value in expected],101), (sql,bindings,rows,rc)
                assert reset(stmt) == 0
    finally:
        assert finalize(stmt) == 0

for encoding in ('utf8','utf16le','utf16be'):
    entry = next(item for item in catalog if item['id'] == f'subquery-{encoding}')
    path = fixtures/entry['path']
    body = path.read_bytes()
    assert (len(body),hashlib.sha256(body).hexdigest()) == (entry['bytes'],entry['sha256'])
    assert not any(Path(str(path)+suffix).exists() for suffix in ('-wal','-shm','-journal'))
    db = P()
    assert open_v2((path.as_uri()+'?immutable=1').encode(),C.byref(db),0x41,None) == 0
    try:
        for query,message in errors:
            stmt = P()
            assert prepare_v2(db,query.encode(),-1,C.byref(stmt),None) == 1
            assert not stmt and message in errmsg(db), (query,errmsg(db))
        for case in cases:
            run(db,*case)
    finally:
        assert close(db) == 0
    print(encoding, sum(len(cycles) for _,_,cycles in cases), 'typed lifecycle cycles and', len(errors), 'prepare errors')
