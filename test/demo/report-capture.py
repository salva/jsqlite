#!/usr/bin/env python3
"""Finite report fixtures and independently executed pinned-C answers. Fresh output only."""
import ctypes as C
import hashlib
import importlib.util
import json
import pathlib
import sys
root = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('native',root/'test/conformance/capture-multisource-select.py')
h = importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
library,out = [pathlib.Path(p).resolve() for p in sys.argv[1:3]]
assert not out.exists(), 'fresh owned output required'
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(library) == 'f25939901729cede1f66585999ca74c7ae9be57e298b87a5485ea5558d60cbcf'
d = h.load(str(library))
pin = json.loads((root/'reference/sqlite/manifest.json').read_text())
assert d.sqlite3_sourceid().decode() == pin['sqliteSourceId']
assert d.sqlite3_libversion() == b'3.53.4'
out.mkdir(parents=True)
receipt = dict(sourceId=pin['sqliteSourceId'],librarySha256=sha(library),generatorSha256=sha(pathlib.Path(__file__)),scales=[])
fields = ['name','declaredType','database','table','origin']
functions = [d.sqlite3_column_name,d.sqlite3_column_decltype,d.sqlite3_column_database_name,d.sqlite3_column_table_name,d.sqlite3_column_origin_name]
for encoding in ['UTF-8','UTF-16le','UTF-16be']:
 for size,count in [('small',12),('larger',192)]:
  path = out/(size+'-'+encoding+'.sqlite'); db = h.P()
  assert d.sqlite3_open(str(path).encode(),C.byref(db)) == 0
  def execute(sql):
   error = C.c_char_p(); rc = d.sqlite3_exec(db,sql.encode(),None,None,C.byref(error))
   assert rc == 0,(rc,error.value)
  try:
   execute(f"PRAGMA page_size=4096; PRAGMA encoding='{encoding}'; BEGIN;"
    "CREATE TABLE employee(id INTEGER PRIMARY KEY,manager INTEGER REFERENCES employee(id),name TEXT COLLATE NOCASE,team TEXT COLLATE NOCASE);"
    "CREATE TABLE sale(id INTEGER PRIMARY KEY,employee INTEGER REFERENCES employee(id),amount INTEGER,note TEXT);"
    "CREATE INDEX sale_employee ON sale(employee);")
   base = 9007199254740993
   for i in range(count):
    manager = 'NULL' if i%4==0 else str(base+i-i%4)
    name = ['Ada','ada','É水','Zoe'][i%4]; team = ['North','north','South','south'][i%4]
    execute(f"INSERT INTO employee VALUES({base+i},{manager},'{name}','{team}');")
    for j in range(i%4):
     amount = 'NULL' if j==1 else str((i%5)*10)
     execute(f"INSERT INTO sale VALUES({i*4+j+1},{base+i},{amount},'é水');")
   execute("INSERT INTO sale VALUES(-1,NULL,7,'unassigned'); COMMIT;")
   runs = [[0,6],[20,3],[99999,6],[0,6]]
   queries = [
    ('team-summary','SELECT e.team,count(s.id) AS sales,sum(s.amount) AS revenue FROM employee e LEFT JOIN sale s ON s.employee=e.id GROUP BY e.team HAVING count(s.id)>=?1 ORDER BY revenue DESC,e.team LIMIT ?2',runs),
    ('manager-report','SELECT e.id,e.name,m.id AS manager_id,m.name AS manager_name FROM employee e LEFT JOIN employee m ON m.id=e.manager WHERE e.id>=?1 ORDER BY e.name,e.id LIMIT ?2',[[base,6],[base+count-2,6],[base+count,6],[base,6]]),
    ('active-report','SELECT e.id,e.name FROM employee e WHERE EXISTS(SELECT 1 FROM sale s WHERE s.employee=e.id AND s.amount>=?1) ORDER BY e.name,e.id LIMIT ?2',runs),
    ('cte-report','WITH totals AS MATERIALIZED (SELECT employee,sum(amount) AS revenue FROM sale GROUP BY employee HAVING count(*)>=?1) SELECT employee,revenue FROM totals ORDER BY revenue DESC,employee LIMIT ?2',[[1,6],[2,3],[999,6],[1,6]])]
   # random() is non-NULL in native SQLite; used only as an observable execution
   # checkpoint in public cancellation tests, never to manufacture expected cells.
   active = next(q for q in queries if q[0]=='active-report')
   queries.append(('active-progress',active[1].replace('s.amount>=?1','s.amount>=?1 AND random() IS NOT NULL'),runs))
   for mode in ['INDEXED BY sale_employee','NOT INDEXED']:
    queries.append(('indexed' if mode.startswith('INDEXED') else 'scan',f'SELECT id,employee,amount,note FROM sale {mode} WHERE employee=?1 ORDER BY id LIMIT ?2',[[base+3,6],[base,6],[base+count-1,6],[base+3,6]]))
   scale = dict(id=size+'-'+encoding,fixture=path.name,encoding=encoding,pageSize=4096,employees=count,cases=[],nativeErrors=[])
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
      case['runs'].append(dict(bindings=[str(v) for v in values],rows=rows))
     scale['cases'].append(case)
    finally: assert d.sqlite3_finalize(st) == 0
   for sql in ['SELECT missing FROM employee','SELECT * FROM missing_report_table']:
    st,tail = h.P(),C.c_char_p()
    rc = d.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),C.byref(tail))
    assert rc != 0 and not st
    scale['nativeErrors'].append(dict(sql=sql,resultCode=rc,message=d.sqlite3_errmsg(db).decode()))
   profile,tail = h.P(),C.c_char_p()
   assert d.sqlite3_prepare_v2(db,b'PRAGMA compile_options',-1,C.byref(profile),C.byref(tail)) == 0
   try:
    rc,options = h.rows(d,profile,1); assert rc == 101
    receipt['compileOptions'] = options
   finally: assert d.sqlite3_finalize(profile) == 0
  finally: assert d.sqlite3_close(db) == 0
  scale.update(sha256=sha(path),bytes=path.stat().st_size)
  receipt['scales'].append(scale)
  print('native',scale['id'],scale['bytes'],scale['sha256'])
(out/'expected.json').write_text(json.dumps(receipt,indent=2)+'\n')
