#!/usr/bin/env python3
"""Pinned native inspection receipts. Fresh output only; no runtime dependency."""
import ctypes as C
import hashlib
import importlib.util
import json
import pathlib
import sys
import time
root = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('native', root/'test/conformance/capture-multisource-select.py')
h = importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
library = pathlib.Path(sys.argv[1]).resolve()
out = pathlib.Path(sys.argv[2]).resolve()
assert not out.exists(), 'Use a fresh owned output directory; no overwrite'
out.mkdir(parents=True)
d = h.load(str(library))
pin = json.loads((root/'reference/sqlite/manifest.json').read_text())
assert d.sqlite3_sourceid().decode() == pin['sqliteSourceId']
assert d.sqlite3_libversion() == b'3.53.4'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
receipt = dict(sourceId=pin['sqliteSourceId'], librarySha256=sha(library), generatorSha256=sha(pathlib.Path(__file__)), scales=[])
fields = ['name','declaredType','database','table','origin']
functions = [d.sqlite3_column_name,d.sqlite3_column_decltype,d.sqlite3_column_database_name,d.sqlite3_column_table_name,d.sqlite3_column_origin_name]
for encoding in ['UTF-8','UTF-16le','UTF-16be']:
 for size,count in [('small',8),('larger',128)]:
  start = time.monotonic(); identity = size+'-'+encoding
  path = out/(identity+'.sqlite'); db = h.P()
  assert d.sqlite3_open(str(path).encode(),C.byref(db)) == 0
  def execute(sql):
   err = C.c_char_p(); rc = d.sqlite3_exec(db,sql.encode(),None,None,C.byref(err))
   assert rc == 0,(rc,err.value)
  try:
   execute(f"PRAGMA page_size=4096; PRAGMA encoding='{encoding}'; BEGIN;"
           "CREATE TABLE wr(label TEXT, ordinal INTEGER, payload TEXT, bytes BLOB, PRIMARY KEY(ordinal DESC,label)) WITHOUT ROWID;"
           "CREATE INDEX wr_label ON wr(label);"
           "CREATE TABLE strict_values(id INTEGER PRIMARY KEY, n INTEGER, r REAL, t TEXT, b BLOB, absent ANY, virtual_n INTEGER GENERATED ALWAYS AS (n+1) VIRTUAL, stored_n INTEGER GENERATED ALWAYS AS (n+2) STORED) STRICT;"
           "CREATE TABLE child(id INTEGER PRIMARY KEY, parent INTEGER REFERENCES strict_values(id) ON DELETE SET NULL);"
           "CREATE TABLE mixed(id INTEGER PRIMARY KEY, value);")
   text = 'é水🦉'*320; blob = bytes(range(256))*5
   for i in range(1,count+1):
    execute(f"INSERT INTO wr VALUES('key-{i:04}',{i},'{text}',x'{blob.hex()}');"
            f"INSERT INTO strict_values(id,n,r,t,b,absent) VALUES({i},{9007199254740991+i},1.25,'é水🦉',x'0080ff',NULL);"
            f"INSERT INTO child VALUES({i},{i});")
   execute("INSERT INTO mixed VALUES(1,9223372036854775807),(2,-9223372036854775808),(3,7.0),(4,NULL),(5,'é水🦉'),(6,x'0080ff'); COMMIT;")
   queries = [('schema','SELECT type,name,tbl_name,rootpage,sql FROM sqlite_schema ORDER BY type,name',[[]]),
    ('database_list','SELECT * FROM pragma_database_list ORDER BY seq',[[]]),
    ('table_info',"SELECT * FROM pragma_table_info('strict_values') ORDER BY cid",[[]]),
    ('table_xinfo',"SELECT * FROM pragma_table_xinfo('strict_values') ORDER BY cid",[[]]),
    ('wr_table_xinfo',"SELECT * FROM pragma_table_xinfo('wr') ORDER BY cid",[[]]),
    ('index_list',"SELECT * FROM pragma_index_list('wr') ORDER BY seq",[[]]),
    ('index_info',"SELECT * FROM pragma_index_info('wr') ORDER BY seqno",[[]]),
    ('index_xinfo',"SELECT * FROM pragma_index_xinfo('wr') ORDER BY seqno",[[]]),
    ('foreign_key_list',"SELECT * FROM pragma_foreign_key_list('child') ORDER BY id,seq",[[]]),
    ('wr','SELECT label,ordinal,payload,bytes FROM wr WHERE ordinal BETWEEN ?1 AND ?2 ORDER BY ordinal,label',[[1,2],[count-1,count],[-2,-1],[1,2]]),
    ('generated_strict','SELECT * FROM strict_values WHERE id BETWEEN ?1 AND ?2 ORDER BY id',[[1,2],[count-1,count],[-2,-1],[1,2]]),
    ('mixed','SELECT id,value FROM mixed WHERE id>=?1 ORDER BY id',[[1],[7],[1]])]
   scale = dict(id=identity,fixture=path.name,encoding=encoding,pageSize=4096,rowsPerPhysicalTable=count,cases=[],nativeErrors=[])
   for name,sql,bindings in queries:
    st,tail = h.P(),C.c_char_p()
    assert d.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),C.byref(tail)) == 0,h.err(d,db,'prepare')
    try:
     n = d.sqlite3_column_count(st)
     case = dict(id=name,sql=sql,metadata=[dict(zip(fields,[h.txt(f,st,i) for f in functions])) for i in range(n)],runs=[])
     for values in bindings:
      assert d.sqlite3_reset(st) == 0 and d.sqlite3_clear_bindings(st) == 0
      h.bind(d,st,[dict(type='integer',value=str(v)) for v in values])
      rc,rows = h.rows(d,st,n); assert rc == 101,h.err(d,db,'step')
      case['runs'].append(dict(bindings=values,rows=rows))
     if name == 'database_list':
      # Native disk filename and resident-memory filename are distinct contracts.
      # Independently capture memory, do not overwrite native disk evidence.
      case['nativeDiskRuns'] = case['runs']; mem = h.P(); ms = h.P()
      assert d.sqlite3_open(b':memory:',C.byref(mem)) == 0
      try:
       assert d.sqlite3_prepare_v2(mem,sql.encode(),-1,C.byref(ms),C.byref(tail)) == 0
       rc,rows = h.rows(d,ms,n); assert rc == 101
       case['runs'] = [dict(bindings=[],rows=rows)]
      finally:
       if ms: assert d.sqlite3_finalize(ms) == 0
       assert d.sqlite3_close(mem) == 0
     scale['cases'].append(case)
    finally: assert d.sqlite3_finalize(st) == 0
   for sql in ['SELECT missing FROM wr','SELECT * FROM missing_inspection_table']:
    st,tail = h.P(),C.c_char_p()
    rc = d.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),C.byref(tail))
    assert rc != 0 and not st
    scale['nativeErrors'].append(dict(sql=sql,**h.err(d,db,'prepare')))
  finally: assert d.sqlite3_close(db) == 0
  scale.update(bytes=path.stat().st_size,sha256=sha(path),generationMs=round((time.monotonic()-start)*1000,3))
  receipt['scales'].append(scale)
db = h.P(); st = h.P(); tail = C.c_char_p()
assert d.sqlite3_open(b':memory:',C.byref(db)) == 0
try:
 assert d.sqlite3_prepare_v2(db,b'PRAGMA compile_options',-1,C.byref(st),C.byref(tail)) == 0
 rc,receipt['compileOptions'] = h.rows(d,st,1); assert rc == 101
finally:
 if st: assert d.sqlite3_finalize(st) == 0
 assert d.sqlite3_close(db) == 0
(out/'expected.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps([{k:v for k,v in s.items() if k not in ['cases','nativeErrors']} for s in receipt['scales']],indent=2))
