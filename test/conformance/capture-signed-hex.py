#!/usr/bin/env python3
"""SourceID-qualified public signed-hex boundaries, errors and metadata."""
import ctypes as C,json,pathlib,sys
root=pathlib.Path(__file__).resolve().parents[2];L=C.CDLL(sys.argv[1]);P=C.c_void_p
for n,a,r in [('sqlite3_sourceid',[],C.c_char_p),('sqlite3_open',[C.c_char_p,C.POINTER(P)],C.c_int),('sqlite3_prepare_v2',[P,C.c_char_p,C.c_int,C.POINTER(P),P],C.c_int),('sqlite3_errmsg',[P],C.c_char_p),('sqlite3_step',[P],C.c_int),('sqlite3_column_count',[P],C.c_int),('sqlite3_column_type',[P,C.c_int],C.c_int),('sqlite3_column_int64',[P,C.c_int],C.c_longlong),('sqlite3_column_double',[P,C.c_int],C.c_double),('sqlite3_column_text',[P,C.c_int],C.c_char_p),('sqlite3_reset',[P],C.c_int),('sqlite3_finalize',[P],C.c_int),('sqlite3_close',[P],C.c_int)]+[(n,[P,C.c_int],C.c_char_p) for n in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']]:
 f=getattr(L,n);f.argtypes=a;f.restype=r
assert L.sqlite3_sourceid().decode()==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
tokens=['0xffffffff9b0a1fae','0x7fffffffffffffff','0x8000000000000000','0xffffffffffffffff','0XFFFFFFFF9B0A1FAE','0x00000000000000000ffffffffffffffff','0x10000000000000000','-0x8000000000000000','-(0x8000000000000000)','-0xffffffffffffffff','+0xffffffffffffffff','-0x7fffffffffffffff','0x00000000000000000','9223372036854775808','-9223372036854775808','-09223372036854775808','-(-9223372036854775808)',"CAST('0xffffffff9b0a1fae' AS INTEGER)","CAST('9223372036854775808' AS INTEGER)","CAST('-9223372036854775809' AS INTEGER)"]
queries=[f'SELECT typeof({t}) AS t,{t} AS v' for t in tokens]+[
 'SELECT 0xffffffff9b0a1fae IN (-1693835346), 0xffffffffffffffff=-1, 0x8000000000000000 < 0',
 'SELECT 1 AS v UNION ALL SELECT 0xffffffffffffffff ORDER BY v',
 'SELECT 0xffffffff9b0a1fae + 0.0 AS v',
 'SELECT CASE WHEN 0 THEN -0x8000000000000000 ELSE 1 END',
 'SELECT -0x8000000000000000,missing',
 'SELECT missing,-0x8000000000000000',
 'SELECT typeof(-(+0xffffffffffffffff)), -(+0xffffffffffffffff)',
 'SELECT typeof(-0x00008000000000000000), -0x00008000000000000000',
 'SELECT typeof(0x1000000000000000),0x1000000000000000',
 'SELECT 2147483648 UNION SELECT 2 ORDER BY 0x80000000',
 'SELECT 0x80000000 UNION SELECT 2 ORDER BY 0x80000000',
]+[f'SELECT {v} UNION SELECT 2 ORDER BY {v}' for v in [
 '-2147483648','-2147483647','-2147483649','+(-2147483648)',
 '-(+2147483648)','-(-2147483648)','-0x80000000','-(+0x80000000)',
 '-0x7fffffff','-0x80000001','1','-1','+1','-(-1)',
 '(-2147483648) COLLATE binary','1 COLLATE binary',
 '-(1 COLLATE binary)','+(1 COLLATE binary)','-((1 COLLATE binary))',
 '-(-(1 COLLATE binary))','+(+(1 COLLATE binary))',
 '-(1 COLLATE binary) COLLATE binary','(-(1 COLLATE binary)) COLLATE binary',
 '(-1) COLLATE binary','((-1) COLLATE binary)','((1 COLLATE binary))',
 '-(1 COLLATE binary COLLATE binary)','-(-(1))',
]
]
def cell(s,i):
 t=L.sqlite3_column_type(s,i)
 return ['integer',str(L.sqlite3_column_int64(s,i))] if t==1 else ['real',L.sqlite3_column_double(s,i)] if t==2 else ['null',None] if t==5 else ['text',L.sqlite3_column_text(s,i).decode()]
allcases=None
for enc in ['utf8','utf16le','utf16be']:
 db=P();assert L.sqlite3_open(str(root/f'test/fixtures/row-vector/pairs-{enc}.db').encode(),C.byref(db))==0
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
