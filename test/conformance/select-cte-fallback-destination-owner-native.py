#!/usr/bin/env python3
"""Pinned native controls for bounded MATERIALIZED CTE fill scheduling."""
import ctypes as C
import hashlib
import json
import pathlib
import sys
root=pathlib.Path(__file__).resolve().parents[2]
L=C.CDLL(sys.argv[1]); P=C.c_void_p
for name,args,restype in [
 ('sqlite3_sourceid',[],C.c_char_p),('sqlite3_open_v2',[C.c_char_p,C.POINTER(P),C.c_int,C.c_char_p],C.c_int),
 ('sqlite3_errmsg',[P],C.c_char_p),('sqlite3_reset',[P],C.c_int),
 ('sqlite3_bind_int64',[P,C.c_int,C.c_longlong],C.c_int),
 ('sqlite3_bind_text',[P,C.c_int,C.c_char_p,C.c_int,P],C.c_int),
 ('sqlite3_prepare_v2',[P,C.c_char_p,C.c_int,C.POINTER(P),C.POINTER(C.c_char_p)],C.c_int),
 ('sqlite3_step',[P],C.c_int),('sqlite3_column_count',[P],C.c_int),
 ('sqlite3_column_name',[P,C.c_int],C.c_char_p),('sqlite3_column_type',[P,C.c_int],C.c_int),
 ('sqlite3_column_decltype',[P,C.c_int],C.c_char_p),('sqlite3_column_database_name',[P,C.c_int],C.c_char_p),('sqlite3_column_table_name',[P,C.c_int],C.c_char_p),('sqlite3_column_origin_name',[P,C.c_int],C.c_char_p),
 ('sqlite3_column_double',[P,C.c_int],C.c_double),('sqlite3_column_text',[P,C.c_int],C.c_char_p),
 ('sqlite3_column_blob',[P,C.c_int],P),('sqlite3_column_bytes',[P,C.c_int],C.c_int),
 ('sqlite3_column_int64',[P,C.c_int],C.c_longlong),('sqlite3_finalize',[P],C.c_int),('sqlite3_close',[P],C.c_int),
]:
 f=getattr(L,name);f.argtypes=args;f.restype=restype
assert L.sqlite3_sourceid().decode()==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
generation=json.loads((root/'test/fixtures/CURRENT.json').read_text())['generationId']
fixture_root=root/'test/fixtures/generations'/generation
catalog=json.loads((fixture_root/'catalog.json').read_text())
cases=[
 ('WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 2) SELECT l.r FROM c l JOIN c r ON (l.r)=(r.r) ORDER BY 1',['r'],[[1],[2]]),
 ('WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1) SELECT r FROM c ORDER BY 1',['r'],[[1],[2],[3],[4]]),
 ('WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 0) SELECT r FROM c ORDER BY 1',['r'],[]),
 ('WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 2 OFFSET 1) SELECT l.r FROM c l CROSS JOIN c r ORDER BY 1',['r'],[[2],[2],[3],[3]]),
 ('WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 2) SELECT x AS y FROM c ORDER BY 1',['y'],[[1],[1]]),
 ('WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 0) SELECT x AS y FROM c ORDER BY 1',['y'],[]),
 ('WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 1 OFFSET 2) SELECT x AS y FROM c ORDER BY 1',['y'],[[3]]),
 ('WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 2) SELECT l.x AS y FROM c l CROSS JOIN c r ORDER BY 1',['y'],[[1],[1],[1],[1]]),
]
window_body='SELECT row_number() OVER (ORDER BY a) AS r FROM t1'
overflow_body=window_body.replace(' FROM',', abs(-9223372036854775808) AS x FROM')
def distinct(left,right,body=window_body):
 return f'WITH l AS MATERIALIZED ({window_body} LIMIT {left}), q AS MATERIALIZED ({body} LIMIT {right}) SELECT l.r FROM l CROSS JOIN q'

bound=f'WITH c AS MATERIALIZED ({window_body} LIMIT ?1 OFFSET ?2) SELECT l.r FROM c l CROSS JOIN c r ORDER BY 1'
mismatch=(20,b'datatype mismatch')
reordered_join='''WITH l AS MATERIALIZED (
  SELECT row_number() OVER (ORDER BY a) AS r,
         abs(-9223372036854775808) AS x FROM t1 LIMIT 1000
), q AS MATERIALIZED (
  SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 1 OFFSET 100
)
SELECT l.r FROM l JOIN q ON l.r=q.r;'''
overflow=(1,b'integer overflow')
reentry=f'WITH l AS MATERIALIZED ({window_body} LIMIT 1000), q AS MATERIALIZED ({window_body} LIMIT 2) SELECT q.r AS r, l.r AS s FROM q CROSS JOIN l'
precedence=[
 (reordered_join,[],None),
 (reordered_join.replace('l JOIN','l CROSS JOIN'),[],overflow),
 (reordered_join.replace('LIMIT 1000','LIMIT 1').replace('LIMIT 1 OFFSET','LIMIT 1000 OFFSET'),[],overflow),
 (reordered_join.replace('LIMIT 1000','LIMIT 1'),[],overflow),
 (reordered_join.replace('LIMIT 1000','LIMIT 1').replace('FROM l JOIN q','FROM q JOIN l'),[],None),
 (reordered_join.replace(' OFFSET 100',''),[],overflow),
 (reordered_join.replace('FROM t1 LIMIT 1000','FROM t1 WHERE a=1 LIMIT 1000').replace('LIMIT 1 OFFSET','LIMIT 2 OFFSET'),[],overflow),
 (distinct(0,"'bad'"),[],None), (distinct(1,"'bad'"),[],mismatch),
 (distinct(0,1),[],None), (distinct(1,1),[[1]],None),
 (distinct(0,1,overflow_body),[],None), (distinct(1,1,overflow_body),[],(1,b'integer overflow')),
 (distinct("'bad'",1,overflow_body),[],mismatch),
 (cases[0][0].replace('LIMIT 2','LIMIT 0'),[],None),
 (cases[0][0].replace('LIMIT 2',"LIMIT 'bad'"),[],mismatch),
]

def prepare(db,sql,names):
 stmt=P()
 assert L.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(stmt),None)==0,sql
 assert [L.sqlite3_column_name(stmt,i).decode() for i in range(L.sqlite3_column_count(stmt))]==names
 if names==['r']:
  assert [f(stmt,0) for f in (L.sqlite3_column_decltype,L.sqlite3_column_database_name,L.sqlite3_column_table_name,L.sqlite3_column_origin_name)]==[None]*4
 return stmt

def assert_reentry_rows(got,expected):
 # Sort complete rows, preserving column positions, SQLite type tags and counts.
 assert sorted(got)==sorted(expected),got

def step(db,stmt,rows,error,*,reentry_multiset=False):
 if error:
  assert (L.sqlite3_step(stmt),L.sqlite3_errmsg(db))==error
  return
 got=[]
 while True:
  rc=L.sqlite3_step(stmt)
  if rc==101:break
  assert rc==100,rc
  got.append([(L.sqlite3_column_type(stmt,i),L.sqlite3_column_int64(stmt,i)) for i in range(L.sqlite3_column_count(stmt))])
 expected=[[(1,value) for value in row] for row in rows]
 if reentry_multiset:assert_reentry_rows(got,expected)
 else:assert got==expected,got

for encoding in ('utf8','utf16le','utf16be'):
 entry=next(e for e in catalog['semantic']['fixtures'] if e['id']==f'subquery-{encoding}')
 fixture=fixture_root/entry['path'];data=fixture.read_bytes()
 assert len(data)==entry['bytes'] and hashlib.sha256(data).hexdigest()==entry['sha256']
 assert not any(pathlib.Path(f'{fixture}{suffix}').exists() for suffix in ('-journal','-wal','-shm'))
 db=P();assert L.sqlite3_open_v2((fixture.as_uri()+'?immutable=1').encode(),C.byref(db),0x41,None)==0
 try:
  for sql,names,rows,error in ([(*case,None) for case in cases]+[(sql,['r'],rows,error) for sql,rows,error in precedence]):
   stmt=prepare(db,sql,names);rc=error[0] if error else 0
   step(db,stmt,rows,error);assert L.sqlite3_reset(stmt)==rc,sql
   step(db,stmt,rows,error);assert L.sqlite3_finalize(stmt)==rc,sql
   if sql in (reordered_join,reordered_join.replace('l JOIN','l CROSS JOIN')):
    print(encoding,'CROSS' if ' CROSS JOIN ' in sql else 'ordinary', 'prepare OK; step/reset/step/finalize', (1,1,1,1) if error else (101,0,101,0))
  typed=prepare(db,"WITH c AS MATERIALIZED (SELECT 7 AS i, 1.25 AS r, '雪é' AS t, x'00ff' AS b, NULL AS n FROM t1 LIMIT 2) SELECT l.i,l.r,l.t,l.b,l.n FROM c l CROSS JOIN c q ORDER BY 1",['i','r','t','b','n'])
  for i in range(5):
   assert [f(typed,i) for f in (L.sqlite3_column_decltype,L.sqlite3_column_database_name,L.sqlite3_column_table_name,L.sqlite3_column_origin_name)]==[None]*4
  for cycle in range(2):
   for _ in range(4):
    assert L.sqlite3_step(typed)==100
    assert [L.sqlite3_column_type(typed,i) for i in range(5)]==[1,2,3,4,5]
    assert (L.sqlite3_column_int64(typed,0),L.sqlite3_column_double(typed,1),L.sqlite3_column_text(typed,2).decode(),C.string_at(L.sqlite3_column_blob(typed,3),L.sqlite3_column_bytes(typed,3)))==(7,1.25,'雪é',b'\x00\xff')
   assert L.sqlite3_step(typed)==101
   if cycle==0:assert L.sqlite3_reset(typed)==0
  assert L.sqlite3_finalize(typed)==0
  print(encoding,'typed record and metadata, two cycles passed')
  stmt=prepare(db,reentry,['r','s']);rows=[[q,l] for q in (1,2) for l in (1,2,3,4)]
  step(db,stmt,rows,None,reentry_multiset=True);assert L.sqlite3_reset(stmt)==0
  step(db,stmt,rows,None,reentry_multiset=True);assert L.sqlite3_finalize(stmt)==0
  stmt=prepare(db,bound,['r'])
  for count,offset,rows in [(2,1,[[2],[2],[3],[3]]),(0,0,[]),(1,4,[]),(b'bad',0,None),(1,0,[[1]])]:
   if rows is None:assert L.sqlite3_bind_text(stmt,1,count,len(count),P(-1))==0
   else:assert L.sqlite3_bind_int64(stmt,1,count)==0
   assert L.sqlite3_bind_int64(stmt,2,offset)==0
   step(db,stmt,rows,mismatch if rows is None else None)
   assert L.sqlite3_reset(stmt)==(20 if rows is None else 0)
  assert L.sqlite3_finalize(stmt)==0
  stmt=prepare(db,'SELECT 99 AS r',['r']);step(db,stmt,[[99]],None);assert L.sqlite3_finalize(stmt)==0
  for child in ('missing','row_number() OVER (ORDER BY missing)'):
   stmt=P();sql=f'WITH c AS MATERIALIZED (SELECT {child} AS x FROM t2 LIMIT 0) SELECT x FROM c ORDER BY 1'
   assert L.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(stmt),None)==1 and not stmt
 finally:
  assert L.sqlite3_close(db)==0
 print(encoding, f'{len(cases)+len(precedence)+1} cases each executed twice, 5 rebinds, connection reuse and 2 prepare errors passed')
