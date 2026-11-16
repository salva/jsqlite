"""Exact R4 window witness; library identity is checked BEFORE CDLL loading."""
import ctypes as C, hashlib, json, pathlib, sys
root=pathlib.Path(__file__).resolve().parents[2]
lib, destination=sys.argv[1:3]
assert hashlib.sha256(pathlib.Path(lib).read_bytes()).hexdigest()=='f25939901729cede1f66585999ca74c7ae9be57e298b87a5485ea5558d60cbcf'
d=C.CDLL(lib)
d.sqlite3_sourceid.restype=C.c_char_p
assert d.sqlite3_sourceid().decode()==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
d.sqlite3_open_v2.argtypes=[C.c_char_p,C.POINTER(C.c_void_p),C.c_int,C.c_void_p]
d.sqlite3_prepare_v2.argtypes=[C.c_void_p,C.c_char_p,C.c_int,C.POINTER(C.c_void_p),C.c_void_p]
for name in ['sqlite3_step','sqlite3_finalize','sqlite3_close','sqlite3_column_count']:
 getattr(d,name).argtypes=[C.c_void_p]
for name in ['sqlite3_column_type','sqlite3_column_int64','sqlite3_column_double','sqlite3_column_text']:
 getattr(d,name).argtypes=[C.c_void_p,C.c_int]
d.sqlite3_column_int64.restype=C.c_longlong
d.sqlite3_column_double.restype=C.c_double
d.sqlite3_column_text.restype=C.c_char_p
fixture=pathlib.Path(sys.argv[3]) if len(sys.argv)>3 else root/'test/fixtures/aggregate-window/w2rows.db'
db=C.c_void_p();st=C.c_void_p()
assert d.sqlite3_open_v2(str(fixture).encode(),C.byref(db),1,None)==0
sql=sys.argv[4] if len(sys.argv)>4 else 'SELECT a, sum(d) OVER (ORDER BY d ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) FROM t1'
assert d.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),None)==0
rows=[]
try:
 while True:
  rc=d.sqlite3_step(st)
  if rc!=100:break
  row=[]
  for i in range(d.sqlite3_column_count(st)):
   t=d.sqlite3_column_type(st,i)
   if t==1:cell={'type':'integer','value':str(d.sqlite3_column_int64(st,i))}
   elif t==2:cell={'type':'real','value':d.sqlite3_column_double(st,i)}
   elif t==3:cell={'type':'text','value':d.sqlite3_column_text(st,i).decode()}
   elif t==5:cell={'type':'null','value':None}
   else:raise AssertionError(('unanticipated fixture BLOB',i))
   row.append(cell)
  rows.append(row)
 assert rc==101,rc
finally:
 assert d.sqlite3_finalize(st)==0
 assert d.sqlite3_close(db)==0
out=pathlib.Path(destination);out.mkdir(parents=True,exist_ok=True)
receipt={'sourceId':d.sqlite3_sourceid().decode(),'sql':sql,'fixtureSha256':hashlib.sha256(fixture.read_bytes()).hexdigest(),'rows':rows}
(out/'native.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'rows':len(rows),'fixtureSha256':receipt['fixtureSha256']}))
