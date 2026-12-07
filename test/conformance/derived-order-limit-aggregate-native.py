"""Pinned native-first witnesses for retained SrcItem -> AggInfo coroutine."""
import ctypes as C, pathlib, json, sys, importlib.util, hashlib, os
root=pathlib.Path(os.environ['COMMON_CHECKPOINT_OUTPUT']);root.mkdir(parents=True,exist_ok=True)
spec=importlib.util.spec_from_file_location('capture',pathlib.Path(__file__).with_name('capture-index-planner.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=m.load(sys.argv[1]);manifest=json.load(open('reference/sqlite/manifest.json'));assert d.sqlite3_sourceid().decode()==manifest['sqliteSourceId']
for name in ['name','decltype','database_name','table_name','origin_name']:
 f=getattr(d,'sqlite3_column_'+name);f.argtypes=[C.c_void_p,C.c_int];f.restype=C.c_char_p
d.sqlite3_errmsg.argtypes=[C.c_void_p];d.sqlite3_errmsg.restype=C.c_char_p
child='SELECT x FROM t ORDER BY x DESC LIMIT 2'
queries=[f'SELECT sum(x) FROM ({child})', f'SELECT count(*) AS n,count(x) AS v,sum(x) AS s FROM ({child})', f'SELECT sum(d.v) AS total FROM (SELECT x AS v FROM t ORDER BY x DESC LIMIT 2) AS d',f'SELECT sum(x) AS s FROM ({child}) HAVING sum(x)>4 ORDER BY s',f'SELECT sum(x) AS s FROM ({child}) HAVING sum(x)>5 ORDER BY s',f'SELECT x,count(*) FROM ({child}) GROUP BY x HAVING count(*)>0 ORDER BY x', 'SELECT sum(x),count(*),count(x) FROM (SELECT x FROM t WHERE x IS NULL ORDER BY x DESC LIMIT 2)', 'SELECT sum(x),count(*) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 0)', 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE x>99 ORDER BY x DESC LIMIT 2)', 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 2 OFFSET 1)', 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT -1)', 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 2) LIMIT 0', 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 2) LIMIT 1 OFFSET 1', 'SELECT a.x,(SELECT sum(d.x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 2) d WHERE d.x=a.x) AS s FROM t a WHERE a.x IS NOT NULL ORDER BY a.x', "SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 'bad')", 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT NULL)', 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 2 OFFSET NULL)', 'SELECT sum(z) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 2)', 'SELECT sum(x) FROM (SELECT x FROM t ORDER BY x DESC LIMIT x)']
# Adjacent grouping must preserve coroutine order, repeated keys, empty/NULL,
# and use an output sorter when ORDER is not the GROUP expression list.
queries += [
 'SELECT v,count(*) FROM (SELECT x AS v FROM t ORDER BY v DESC LIMIT 4) GROUP BY v ORDER BY v',
 'SELECT v,count(*) FROM (SELECT x AS v FROM t ORDER BY 1 DESC LIMIT 4) GROUP BY v ORDER BY v',

 'SELECT x,count(*) FROM (SELECT x FROM t ORDER BY x ASC LIMIT 3) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t ORDER BY x DESC LIMIT -1) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 0) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 4) GROUP BY x ORDER BY count(*) DESC,x ASC',
 'SELECT x,count(*) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 4) GROUP BY x HAVING count(*)>0 ORDER BY x LIMIT 1 OFFSET 1',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT x FROM t ORDER BY x DESC LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT a.x,(SELECT count(*) FROM (SELECT x FROM t ORDER BY x DESC LIMIT 4) d WHERE d.x=a.x GROUP BY d.x) FROM t a ORDER BY a.x',
]
# Keep producer delivery, GROUP prefix, and final ORDER independently visible.
compound='SELECT x FROM t UNION ALL SELECT x FROM t ORDER BY x DESC LIMIT 8'
queries += [
 compound,
 f'SELECT x,count(*) FROM ({compound}) GROUP BY x ORDER BY count(*) DESC,x ASC',
 'SELECT v,count(*) FROM (SELECT x AS v FROM t UNION ALL SELECT x FROM t ORDER BY 1 DESC NULLS FIRST LIMIT 6 OFFSET 1) GROUP BY v ORDER BY v',
 'SELECT x,count(*) FROM (SELECT x, x%2 AS k FROM t UNION ALL SELECT x, x%2 FROM t ORDER BY 2 DESC LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION SELECT x FROM t ORDER BY x COLLATE NOCASE DESC LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION SELECT x FROM t LIMIT 8) GROUP BY x ORDER BY x DESC',
 'SELECT x,count(*) FROM (SELECT a.x FROM t a CROSS JOIN t b WHERE b.x=1 UNION ALL SELECT 2 ORDER BY 1 DESC LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT a.x FROM t a CROSS JOIN t b WHERE b.x=1 UNION ALL SELECT 2 ORDER BY 1 DESC) GROUP BY x ORDER BY x',
]
# Resolve compound ORDER before deciding whether its comparator is needed.
for op in ['UNION ALL','UNION']:
 for order in ['x+1','2','x COLLATE bogus','1 DESC']:
  queries.append(f'SELECT x,count(*) FROM (SELECT x FROM t {op} SELECT x FROM t ORDER BY {order}) GROUP BY x ORDER BY x')
queries += [
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT x FROM t ORDER BY x+1 LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT x FROM t ORDER BY x+1) GROUP BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT missing FROM t ORDER BY x+1) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT x, x FROM t ORDER BY 3) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT x FROM t ORDER BY x COLLATE bogus LIMIT 8) GROUP BY x ORDER BY x',
]
# Earlier-arm aliases must bind on the linked root, not in the last arm's frame.
queries += [
 'SELECT x,count(*) FROM (SELECT x, x%2 AS k FROM t UNION ALL SELECT x, x%2 FROM t ORDER BY k DESC LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT * FROM t UNION ALL SELECT * FROM t ORDER BY 1 DESC LIMIT 8) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x+1 AS x FROM t UNION ALL SELECT x+1 FROM t ORDER BY (t.x+1) COLLATE bogus) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION SELECT x FROM t ORDER BY (x+1) COLLATE bogus) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT missing FROM t ORDER BY x+1 LIMIT bad_limit) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION SELECT x FROM t ORDER BY (x+1) COLLATE bogus LIMIT bad_limit) GROUP BY x ORDER BY x',
]
# A retained compound owns ORDER/bounds, but each arm owns GROUP/HAVING.
for op in ['UNION ALL','UNION']:
 outer=lambda child: f'SELECT x,count(*) FROM ({child}) GROUP BY x ORDER BY x'+(' DESC' if op=='UNION' else '')
 left=f'SELECT x FROM t {op} '
 grouped=left+'SELECT x FROM t GROUP BY x'
 having=grouped+' HAVING abs(x-9223372036854775807-2)>0'
 queries += [outer(grouped+tail) for tail in [' ORDER BY x DESC',' ORDER BY x DESC LIMIT 3 OFFSET 1'," ORDER BY x DESC LIMIT 'bad'",'',' ORDER BY x+1',' ORDER BY 2',' ORDER BY x COLLATE bogus']]
 queries += [outer(having+tail) for tail in [' ORDER BY x DESC'," ORDER BY x DESC LIMIT 'bad'",' ORDER BY x DESC LIMIT 0']]
 queries += [outer(left+tail) for tail in ['SELECT x FROM t WHERE 0 GROUP BY x ORDER BY x DESC','SELECT missing FROM t GROUP BY x ORDER BY x+1 LIMIT bad_limit','SELECT x,x FROM t GROUP BY x ORDER BY 3']]
 queries += [outer(f'SELECT x FROM t GROUP BY x {op} SELECT x FROM t ORDER BY x DESC'),
             outer(f'SELECT x FROM t WHERE 0 {op} SELECT x FROM t GROUP BY x ORDER BY x DESC'),
             f'SELECT x,0 AS n FROM t {op} SELECT x,count(*) FROM t GROUP BY x ORDER BY n DESC,x LIMIT 4 OFFSET 1']
queries += [
 'SELECT x,count(*) FROM (SELECT x FROM t GROUP BY x LIMIT 2 OFFSET 1) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t GROUP BY x UNION ALL SELECT x FROM t LIMIT 2 OFFSET 1) GROUP BY x ORDER BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t WHERE x IS NULL UNION ALL SELECT x FROM t GROUP BY x LIMIT 2 OFFSET 1) GROUP BY x ORDER BY x',
 'SELECT sum(x),count(*) FROM (SELECT x FROM t GROUP BY x UNION ALL SELECT count(*) FROM t LIMIT 3 OFFSET 3)',
 'SELECT x,count(*) FROM (SELECT x FROM t WHERE 0 UNION ALL SELECT x FROM t GROUP BY x HAVING CASE WHEN x=3 THEN abs(-9223372036854775808) ELSE 1 END ORDER BY x LIMIT 1) GROUP BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION SELECT x FROM t GROUP BY x ORDER BY x COLLATE NOCASE DESC LIMIT 3 OFFSET 1) GROUP BY x',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT * FROM t GROUP BY x ORDER BY x DESC) GROUP BY x ORDER BY x',
 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE 0 UNION SELECT x FROM t WHERE 0 UNION ALL SELECT CASE WHEN x=1 THEN abs(-9223372036854775808) ELSE x END FROM t GROUP BY x LIMIT 1 OFFSET 2)',
]
# AW4: shared ALL delivery and public/retained linked name precedence.
queries += [
 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE 0 GROUP BY x UNION SELECT x FROM t WHERE 0 UNION ALL SELECT abs(-9223372036854775808) AS x FROM t WHERE x=1 LIMIT 1 OFFSET 1)',
 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE 0 GROUP BY x UNION ALL SELECT abs(-9223372036854775808) AS x FROM t WHERE x=1 LIMIT 1 OFFSET 1)',
 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE 0 UNION SELECT x FROM t WHERE 0 UNION ALL SELECT CASE WHEN x=1 THEN abs(-9223372036854775808) ELSE x END FROM t GROUP BY x HAVING x IS NOT NULL LIMIT 1 OFFSET 1)',
 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE 0 UNION ALL SELECT CASE WHEN x=1 THEN abs(-9223372036854775808) ELSE x END FROM t GROUP BY x HAVING x IS NOT NULL LIMIT 1 OFFSET 1)',
 'SELECT sum(x),count(*) FROM (SELECT x FROM t WHERE 0 UNION SELECT x FROM t WHERE 0 UNION ALL SELECT CASE WHEN x=1 THEN abs(-9223372036854775808) ELSE x END FROM t GROUP BY x HAVING x>1 LIMIT 1 OFFSET 1)',
 'SELECT nonexistent FROM t UNION ALL SELECT missing FROM t GROUP BY x ORDER BY x LIMIT bad_limit',
 'SELECT x FROM t UNION ALL SELECT missing FROM t GROUP BY x ORDER BY x LIMIT bad_limit',
 'SELECT x,count(*) FROM (SELECT x FROM t UNION ALL SELECT missing FROM t GROUP BY x ORDER BY x LIMIT bad_limit) GROUP BY x ORDER BY x',
 'SELECT x FROM t WHERE 0 GROUP BY x UNION ALL SELECT abs(-9223372036854775808) AS x FROM t WHERE x=1 LIMIT 1 OFFSET 1',
 'SELECT x FROM t WHERE 0 GROUP BY x UNION SELECT x FROM t WHERE 0 UNION ALL SELECT abs(-9223372036854775808) AS x FROM t WHERE x=1 LIMIT 1 OFFSET 1',
 'SELECT x FROM t WHERE 0 GROUP BY x UNION ALL SELECT DISTINCT abs(-9223372036854775808) AS x FROM t WHERE x=1 LIMIT 1 OFFSET 1',
 'SELECT x FROM t WHERE x=1 GROUP BY x UNION ALL SELECT abs(-9223372036854775808) AS x FROM t WHERE x=1 LIMIT 1',
 'SELECT nonexistent FROM t UNION ALL SELECT missing FROM t GROUP BY x LIMIT 1 OFFSET bad_offset',
 'SELECT nonexistent FROM t UNION ALL SELECT missing FROM t GROUP BY x ORDER BY 2 LIMIT 1',
 'SELECT nonexistent FROM t UNION ALL SELECT * FROM t GROUP BY x UNION ALL SELECT x,x FROM t ORDER BY 3 LIMIT 1',
]
images=[]
for e in ['UTF-8','UTF-16le','UTF-16be']:
 p=root/(e+'.sqlite');assert not p.exists();db=C.c_void_p();assert d.sqlite3_open(str(p).encode(),C.byref(db))==0
 for q in [f"PRAGMA encoding='{e}'",'CREATE TABLE t(x INTEGER)', 'INSERT INTO t VALUES(1),(2),(3),(NULL)']:m.execsql(d,db,q)
 d.sqlite3_close(db);db=C.c_void_p();assert d.sqlite3_open_v2(str(p).encode(),C.byref(db),1,None)==0
 cases=[]
 for q in queries:
  st=C.c_void_p();rc=d.sqlite3_prepare_v2(db,q.encode(),-1,C.byref(st),None);a={'sql':q,'prepare':rc}
  if rc==0:
   a['metadata']=[dict(zip(['name','declaredType','database','table','origin'],[(getattr(d,'sqlite3_column_'+n)(st,i) or b'').decode() or None for n in ['name','decltype','database_name','table_name','origin_name']])) for i in range(d.sqlite3_column_count(st))];a['runs']=[]
   for repeat in range(2):
    rows=[]
    while True:
     rc=d.sqlite3_step(st)
     if rc!=100:break
     rows.append([m.cell(d,st,i) for i in range(d.sqlite3_column_count(st))])
    error=d.sqlite3_errmsg(db).decode() if rc!=101 else None
    a['runs'].append({'rows':rows,'end':rc,'error':error,'reset':d.sqlite3_reset(st)})
   a['finalize']=d.sqlite3_finalize(st)
  else:a['error']=d.sqlite3_errmsg(db).decode()
  cases.append(a)
 d.sqlite3_close(db);images.append({'encoding':e,'file':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'cases':cases})
(root/'native.json').write_text(json.dumps({'sourceId':d.sqlite3_sourceid().decode(),'librarySha':hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest(),'encodings':images},indent=2))
