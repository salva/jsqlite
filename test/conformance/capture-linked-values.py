#!/usr/bin/env python3
"""Pinned public oracle for linked VALUES ELists; output is the compact test fixture."""
import ctypes as C,json,pathlib,sys
root=pathlib.Path(__file__).resolve().parents[2]
L=C.CDLL(sys.argv[1]);P=C.c_void_p
for n,args,res in [('sqlite3_sourceid',[],C.c_char_p),('sqlite3_open',[C.c_char_p,C.POINTER(P)],C.c_int),('sqlite3_prepare_v2',[P,C.c_char_p,C.c_int,C.POINTER(P),P],C.c_int),('sqlite3_step',[P],C.c_int),('sqlite3_column_count',[P],C.c_int),('sqlite3_column_type',[P,C.c_int],C.c_int),('sqlite3_column_int64',[P,C.c_int],C.c_longlong),('sqlite3_column_double',[P,C.c_int],C.c_double),('sqlite3_column_text',[P,C.c_int],C.c_char_p),('sqlite3_column_bytes',[P,C.c_int],C.c_int),('sqlite3_column_blob',[P,C.c_int],P),('sqlite3_reset',[P],C.c_int),('sqlite3_finalize',[P],C.c_int),('sqlite3_close',[P],C.c_int)]+[(n,[P,C.c_int],C.c_char_p) for n in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']]:
 f=getattr(L,n);f.argtypes=args;f.restype=res
assert L.sqlite3_sourceid().decode()==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
queries=[
 "SELECT '01' IN (VALUES(0),(p.a)) AS result FROM pairs p",
 "SELECT (VALUES(p.a),(p.id)) AS result FROM pairs p",
 "SELECT (VALUES((SELECT p.a)),((SELECT p.id))) AS result FROM pairs p",
 "SELECT p.a IN (VALUES(NULL),(p.a),(p.id)) AS result FROM pairs p",
 "SELECT p.a NOT IN (VALUES(NULL),(p.a)) AS result FROM pairs p",
 "SELECT EXISTS(VALUES(abs(-9223372036854775808)),(p.a)) AS result FROM pairs p",
 "SELECT (SELECT p.a IN (VALUES((SELECT p.a)),(0))) AS result FROM pairs p",
 "SELECT p.id IN (VALUES((SELECT p.id FROM pairs p WHERE p.id=2)),(p.id)) AS result FROM pairs p",
 "SELECT p.a IN (VALUES(0),(p.a+0.5)) AS result FROM pairs p",
 "SELECT p.b IN (VALUES(x'00'),(p.b)) AS result FROM pairs p",
 "SELECT CASE WHEN p.id=1 THEN (VALUES(p.a),(p.id)) ELSE NULL END AS result FROM pairs p",
 "SELECT 1 IN (VALUES(0),(1)) AS result FROM pairs p",
]
def cell(s,i):
 t=L.sqlite3_column_type(s,i)
 if t==1:return ['integer',str(L.sqlite3_column_int64(s,i))]
 if t==2:return ['real',L.sqlite3_column_double(s,i)]
 if t==5:return ['null',None]
 if t==4:return ['blob',C.string_at(L.sqlite3_column_blob(s,i),L.sqlite3_column_bytes(s,i)).hex()]
 return ['text',L.sqlite3_column_text(s,i).decode()]
allcases=[]
for enc in ['utf8','utf16le','utf16be']:
 db=P();assert L.sqlite3_open(str(root/f'test/fixtures/row-vector/pairs-{enc}.db').encode(),C.byref(db))==0
 try:
  cases=[]
  for sql in queries:
   s=P();assert L.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(s),None)==0,sql
   try:
    meta=[{k:(v.decode() if v else None) for k,f in [('name','sqlite3_column_name'),('declaredType','sqlite3_column_decltype'),('database','sqlite3_column_database_name'),('table','sqlite3_column_table_name'),('origin','sqlite3_column_origin_name')] for v in [getattr(L,f)(s,i)]} for i in range(L.sqlite3_column_count(s))]
    cycles=[]
    for _ in range(2):
     rows=[]
     while True:
      rc=L.sqlite3_step(s)
      if rc==101:break
      assert rc==100,(sql,rc)
      rows.append([cell(s,i) for i in range(L.sqlite3_column_count(s))])
     cycles.append(rows);assert L.sqlite3_reset(s)==0
    assert cycles[0]==cycles[1];cases.append(dict(sql=sql,metadata=meta,rows=cycles[0]))
   finally:assert L.sqlite3_finalize(s)==0
  if allcases:assert allcases==cases
  allcases=cases
 finally:assert L.sqlite3_close(db)==0
print(json.dumps(allcases,indent=2))
