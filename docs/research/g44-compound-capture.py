"""Capture finite G44 compound cases with pinned read-only oracle.
Args: project-root output-work pinned-lib. Host sqlite3 only creates t fixture.
"""
import ctypes as C, pathlib, json, sys, importlib.util, hashlib, base64, sqlite3
root=pathlib.Path(sys.argv[1]);work=pathlib.Path(sys.argv[2]);work.mkdir(parents=True,exist_ok=True)
spec=importlib.util.spec_from_file_location('capture',root/'test/conformance/capture-index-planner.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=m.load(sys.argv[3]);source=d.sqlite3_sourceid().decode();assert source==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
for name in ['name','decltype','database_name','table_name','origin_name']:
 f=getattr(d,'sqlite3_column_'+name);f.argtypes=[C.c_void_p,C.c_int];f.restype=C.c_char_p
d.sqlite3_errmsg.argtypes=[C.c_void_p];d.sqlite3_errmsg.restype=C.c_char_p
variants=[]
generation=json.loads((root/'test/fixtures/CURRENT.json').read_text())['generationId']
for enc,pragma in [('utf8','UTF-8'),('utf16le','UTF-16le'),('utf16be','UTF-16be')]:
 for family in ['width','identity']:
  if family=='width':
   raw=(root/f'test/fixtures/generations/{generation}/generated/subquery-{enc}.db').read_bytes()
   queries=[f'SELECT {fields} FROM t1 q UNION ALL SELECT {right} FROM t1' for fields in ['*','q.*','q.a,q.b,q.c'] for right in ['a,b,c','a,b','a']]
   queries+=['SELECT a,b,c FROM t1 UNION ALL SELECT * FROM t1','SELECT q.* FROM t1 q UNION ALL SELECT a,b,c FROM t1 ORDER BY 3,1 LIMIT 3 OFFSET 1']
  else:
   fixture=work/f't-{enc}.db';c=sqlite3.connect(fixture);c.execute(f"pragma encoding='{pragma}'");c.executescript("CREATE TABLE t(x INTEGER,y TEXT); INSERT INTO t VALUES(1,'c'),(2,'b'),(3,'a');");c.close();raw=fixture.read_bytes()
   queries=[]
   for projection,key in [('a.x,b.x','b.x'),('a.x,b.x','a.x'),('a.x,b.x','2'),('a.x AS same,b.x AS same','b.x'),('a.x AS same,b.x AS same','same'),('a.x+0,b.x+0','b.x+0'),('-a.x,-b.x','-b.x'),('abs(a.x),abs(b.x)','abs(b.x)'),('CAST(a.x AS TEXT),CAST(b.x AS TEXT)','CAST(b.x AS TEXT)'),('a.x,b.x','missing.x')]:
    sql=f'SELECT {projection} FROM t a,t b WHERE a.x+b.x=4 UNION ALL SELECT {projection} FROM t a,t b WHERE 0 ORDER BY {key}'
    queries.extend([sql,sql+' LIMIT 1'])
  path=work/f'{family}-{enc}.db';path.write_bytes(raw)
  db=C.c_void_p();assert d.sqlite3_open_v2(str(path).encode(),C.byref(db),1,None)==0;cases=[]
  for sql in queries:
   st=C.c_void_p();rc=d.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),None);item={'sql':sql,'prepare':rc}
   if rc:item['error']=d.sqlite3_errmsg(db).decode()
   else:
    item['metadata']=[dict(zip(['name','declaredType','database','table','origin'],[(getattr(d,'sqlite3_column_'+n)(st,i) or b'').decode() or None for n in ['name','decltype','database_name','table_name','origin_name']])) for i in range(d.sqlite3_column_count(st))];item['runs']=[]
    for _ in range(2):
     rows=[]
     while True:
      rc=d.sqlite3_step(st)
      if rc!=100:break
      rows.append([m.cell(d,st,i) for i in range(d.sqlite3_column_count(st))])
     assert rc==101;assert d.sqlite3_reset(st)==0;item['runs'].append({'rows':rows,'end':rc})
    d.sqlite3_finalize(st)
   cases.append(item)
  assert d.sqlite3_close(db)==0
  variants.append({'encoding':enc,'family':family,'fixtureSha256':hashlib.sha256(raw).hexdigest(),'fixtureBase64':base64.b64encode(raw).decode(),'cases':cases})
print(json.dumps({'sourceId':source,'librarySha256':hashlib.sha256(pathlib.Path(sys.argv[3]).read_bytes()).hexdigest(),'variants':variants},separators=(',',':')))
