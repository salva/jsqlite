#!/usr/bin/env python3
"""SourceID-qualified public signed-hex boundaries, errors and metadata."""
import ctypes as C,json,pathlib,sys
root=pathlib.Path(__file__).resolve().parents[2];L=C.CDLL(sys.argv[1]);P=C.c_void_p
for n,a,r in [('sqlite3_sourceid',[],C.c_char_p),('sqlite3_open',[C.c_char_p,C.POINTER(P)],C.c_int),('sqlite3_prepare_v2',[P,C.c_char_p,C.c_int,C.POINTER(P),P],C.c_int),('sqlite3_errmsg',[P],C.c_char_p),('sqlite3_step',[P],C.c_int),('sqlite3_column_count',[P],C.c_int),('sqlite3_column_type',[P,C.c_int],C.c_int),('sqlite3_column_int64',[P,C.c_int],C.c_longlong),('sqlite3_column_double',[P,C.c_int],C.c_double),('sqlite3_column_text',[P,C.c_int],C.c_char_p),('sqlite3_reset',[P],C.c_int),('sqlite3_finalize',[P],C.c_int),('sqlite3_close',[P],C.c_int)]+[(n,[P,C.c_int],C.c_char_p) for n in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']]:
 f=getattr(L,n);f.argtypes=a;f.restype=r
assert L.sqlite3_sourceid().decode()==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
queries=['SELECT ALL 0xffffffff9b0a1fae FROM t0 GROUP BY t0.c1','SELECT ALL 0x7fffffffffffffff FROM t0 GROUP BY t0.c1','SELECT ALL 0x8000000000000000 FROM t0 GROUP BY t0.c1','SELECT ALL 0xffffffffffffffff FROM t0 GROUP BY t0.c1','SELECT ALL -0x8000000000000000 FROM t0 GROUP BY t0.c1','SELECT ALL 0x10000000000000000 FROM t0 GROUP BY t0.c1']
def cell(s,i):
 t=L.sqlite3_column_type(s,i)
 return ['integer',str(L.sqlite3_column_int64(s,i))] if t==1 else ['real',L.sqlite3_column_double(s,i)] if t==2 else ['null',None] if t==5 else ['text',L.sqlite3_column_text(s,i).decode()]
allcases=None
for enc in ['utf8','utf16le','utf16be']:
 db=P();assert L.sqlite3_open(str(root/'test/fixtures/sqlf-0001'/({'utf8':'UTF-8','utf16le':'UTF-16le','utf16be':'UTF-16be'}[enc]+'.db')).encode(),C.byref(db))==0
 cases=[]
 try:
  for sql in queries:
   s=P();rc=L.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(s),None)
   if rc:
    assert not s.value;cases.append(dict(sql=sql,error=L.sqlite3_errmsg(db).decode()));continue
   try:
    meta=[{k:(v.decode() if v else None) for k,f in [('name','sqlite3_column_name'),('declaredType','sqlite3_column_decltype'),('database','sqlite3_column_database_name'),('table','sqlite3_column_table_name'),('origin','sqlite3_column_origin_name')] for v in [getattr(L,f)(s,i)]} for i in range(L.sqlite3_column_count(s))]
    cycles=[]
    for _ in range(2):
     rows=[]
     while True:
      rc=L.sqlite3_step(s)
      if rc==101:break
      assert rc==100,(sql,rc);rows.append([cell(s,i) for i in range(L.sqlite3_column_count(s))])
     cycles.append(rows);assert L.sqlite3_reset(s)==0
    assert cycles[0]==cycles[1];cases.append(dict(sql=sql,metadata=meta,rows=cycles[0]))
   finally:assert L.sqlite3_finalize(s)==0
 finally:assert L.sqlite3_close(db)==0
 if allcases is not None:assert allcases==cases
 allcases=cases
print(json.dumps(allcases,indent=2))
