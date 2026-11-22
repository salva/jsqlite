"""Development-only packed extrema oracle; no product code imports.
Run: python3 tools/oracle/capture-window-extrema.py /path/to/pinned/libsqlite3.so
Optional selectors --late-drains, --whole-exclude, --prefix-exclude,
--bounded-exclude and --current-no-others capture focused frame-owner witnesses.
"""
import ctypes as C, hashlib, json, pathlib, struct, sys
root=pathlib.Path(__file__).resolve().parents[2]
L=C.CDLL(sys.argv[1]); P=C.c_void_p
for name,args,res in [('sourceid',[],C.c_char_p),('open',[C.c_char_p,C.POINTER(P)],C.c_int),('prepare_v2',[P,C.c_char_p,C.c_int,C.POINTER(P),P],C.c_int),('step',[P],C.c_int),('column_count',[P],C.c_int),('column_type',[P,C.c_int],C.c_int),('column_int64',[P,C.c_int],C.c_int64),('column_double',[P,C.c_int],C.c_double),('column_bytes',[P,C.c_int],C.c_int),('reset',[P],C.c_int),('finalize',[P],C.c_int),('close',[P],C.c_int)]:
 f=getattr(L,'sqlite3_'+name);f.argtypes=args;f.restype=res
for name in ['name','decltype','database_name','table_name','origin_name','text','blob']:
 f=getattr(L,'sqlite3_column_'+name);f.argtypes=[P,C.c_int];f.restype=P
source=L.sqlite3_sourceid().decode();assert source==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
def string(p):return C.string_at(p).decode() if p else None
def cell(st,i):
 t=L.sqlite3_column_type(st,i)
 if t==5:return {'type':'null'}
 if t==1:return {'type':'integer','value':str(L.sqlite3_column_int64(st,i))}
 if t==2:return {'type':'real','ieee754be':struct.pack('>d',L.sqlite3_column_double(st,i)).hex()}
 p=(L.sqlite3_column_text if t==3 else L.sqlite3_column_blob)(st,i);n=L.sqlite3_column_bytes(st,i)
 return {'type':'text','value':C.string_at(p,n).decode()} if t==3 else {'type':'blob','hex':C.string_at(p,n).hex()}
queries=[]
for fn in ['min','max']:
 for expr in ['CASE i WHEN 1 THEN 1 WHEN 2 THEN 1.0 ELSE NULL END','CASE i WHEN 1 THEN 1.0 WHEN 2 THEN 1 ELSE NULL END','t COLLATE NOCASE',"'é'","x'00ff'",'NULL']:
  for suffix in ['', ' EXCLUDE NO OTHERS',' EXCLUDE CURRENT ROW',' EXCLUDE GROUP',' EXCLUDE TIES']:
   queries.append(f'SELECT i,{fn}({expr}) OVER (ORDER BY i ROWS BETWEEN 1 PRECEDING AND CURRENT ROW{suffix}) AS w FROM t ORDER BY i')
# Finite shared-label observer witnesses: ordinary sliding/following and the
# explicit fullscan owner that must not be overwritten by the sliding drain.
if len(sys.argv)>2:
 assert len(sys.argv)==3 and sys.argv[2] in ('--late-drains','--whole-exclude','--prefix-exclude','--bounded-exclude','--current-no-others','--suffix-no-others','--finite-no-others')
prefix=len(sys.argv)>2 and sys.argv[2]=='--prefix-exclude'
whole=len(sys.argv)>2 and sys.argv[2]=='--whole-exclude'
bounded=len(sys.argv)>2 and sys.argv[2]=='--bounded-exclude'
current=len(sys.argv)>2 and sys.argv[2]=='--current-no-others'
suffix_rows=len(sys.argv)>2 and sys.argv[2]=='--suffix-no-others'
finite=len(sys.argv)>2 and sys.argv[2]=='--finite-no-others'
if whole or prefix or bounded or current or suffix_rows or finite:
 L.sqlite3_bind_int64.argtypes=[P,C.c_int,C.c_int64];L.sqlite3_bind_int64.restype=C.c_int
 L.sqlite3_errmsg.argtypes=[P];L.sqlite3_errmsg.restype=C.c_char_p
if prefix:
 frame='ROWS UNBOUNDED PRECEDING EXCLUDE NO OTHERS'
 queries=[
  f'SELECT i,sum(i) OVER (ORDER BY i {frame}) FROM t ORDER BY i',
  f'SELECT i,r,t,b,n,sum(i) FILTER (WHERE i>?1) OVER w AS s,count(i) OVER w AS c,min(t COLLATE NOCASE) OVER w AS m FROM t WINDOW w AS (PARTITION BY i%2 ORDER BY i DESC {frame}) ORDER BY i DESC LIMIT 3 OFFSET 1',
  f'SELECT i,sum(i) OVER (ORDER BY i {frame}) AS s FROM t WHERE i<0 ORDER BY i',
  f'SELECT i,sum(i) OVER (ORDER BY i {frame}) AS s,count(i) OVER ({frame}) AS c FROM t ORDER BY i',
  f'SELECT i,sum(CASE WHEN ?1 AND i>1 THEN 9223372036854775807 ELSE i END) OVER (ORDER BY i {frame}) AS s FROM t ORDER BY i'
 ]
elif suffix_rows:
 queries=[f'SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN {start} AND UNBOUNDED FOLLOWING{exclusion}) AS s FROM t ORDER BY i'
          for start in ['CURRENT ROW','1 PRECEDING'] for exclusion in ['', ' EXCLUDE NO OTHERS']]
 frame='ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING EXCLUDE NO OTHERS'
 queries += [f'SELECT i,r,t,b,n,sum(i) OVER w AS s,min(t COLLATE NOCASE) FILTER (WHERE i>?1) OVER w AS m FROM t WINDOW w AS (PARTITION BY i%2 ORDER BY i DESC {frame}) ORDER BY i',
             'SELECT i,sum(CASE WHEN ?1 THEN 9223372036854775807 ELSE i END) OVER (ORDER BY i ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING EXCLUDE NO OTHERS) AS s FROM t',
             'SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING EXCLUDE NO OTHERS) AS s FROM t WHERE i<0']
elif finite:
 queries=[f'SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN {bounds}{suffix}) FROM t ORDER BY i DESC'
          for bounds in ['1 FOLLOWING AND 2 FOLLOWING','2 PRECEDING AND 1 PRECEDING'] for suffix in ['', ' EXCLUDE NO OTHERS']]
 queries += [f'SELECT i,t,sum(i) OVER w AS s,count(i) FILTER (WHERE i>?1) OVER w AS c FROM t WINDOW w AS (PARTITION BY i%2 ORDER BY i DESC ROWS BETWEEN {bounds} EXCLUDE NO OTHERS) ORDER BY i'
             for bounds in ['1 FOLLOWING AND 2 FOLLOWING','2 PRECEDING AND 1 PRECEDING','2 FOLLOWING AND 1 FOLLOWING','1 PRECEDING AND 2 PRECEDING','0 FOLLOWING AND 0 FOLLOWING','?1 FOLLOWING AND 2 FOLLOWING']]
 queries += [f'SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN {bounds} EXCLUDE NO OTHERS) FROM t {where}'
             for bounds,where in [('1 FOLLOWING AND 9223372036854775807 FOLLOWING',''),('2 PRECEDING AND 1 PRECEDING','WHERE i<0')]]
 queries += ['SELECT i,sum(CASE WHEN ?1 THEN 9223372036854775807 ELSE i END) OVER (ORDER BY i ROWS BETWEEN 1 FOLLOWING AND 2 FOLLOWING EXCLUDE NO OTHERS) FROM t']
elif current:
 rows='ROWS BETWEEN 1 PRECEDING AND CURRENT ROW EXCLUDE NO OTHERS'
 groups='GROUPS BETWEEN CURRENT ROW AND CURRENT ROW EXCLUDE NO OTHERS'
 queries=[
  f'SELECT i,r,t,b,n,sum(i) OVER w AS s,count(i) FILTER (WHERE i>?1) OVER w AS c FROM t WINDOW w AS (PARTITION BY i%2 ORDER BY i DESC {rows}) ORDER BY i',
  f'SELECT i,r,t,b,n,sum(i) OVER w AS s,min(t COLLATE NOCASE) FILTER (WHERE i>?1) OVER w AS m FROM t WINDOW w AS (ORDER BY i%2 {groups}) ORDER BY i',
 ]
 for frame,key in [(rows,'i'),(groups,'i%2')]:
  queries += [f'SELECT i,sum(CASE WHEN ?1 THEN 9223372036854775807 ELSE i END) OVER (ORDER BY {key} {frame}) AS s FROM t ORDER BY i',
              f'SELECT i,sum(i) OVER (ORDER BY {key} {frame}) AS s FROM t WHERE i<0 ORDER BY i']
elif bounded:
 frame='ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING EXCLUDE CURRENT ROW'
 queries=[
  f'SELECT i,sum(i) OVER (ORDER BY i {frame}) FROM t ORDER BY i',
  f'SELECT i,r,t,b,n,count(i) FILTER (WHERE i>?1) OVER w AS c,min(t COLLATE NOCASE) OVER w AS m FROM t WINDOW w AS (ORDER BY i DESC {frame}) ORDER BY i DESC LIMIT 2 OFFSET 1',
  'SELECT i,sum(CASE WHEN ?1 THEN 9223372036854775807 ELSE i END) OVER (ORDER BY i ROWS BETWEEN CURRENT ROW AND 2 FOLLOWING EXCLUDE CURRENT ROW) AS s FROM t ORDER BY i',
  'SELECT i,count(i) OVER (ORDER BY i ROWS BETWEEN CURRENT ROW AND CURRENT ROW EXCLUDE CURRENT ROW) FROM t ORDER BY i'
 ]
elif whole:
 complete='ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING'
 queries=[f'SELECT i,r,t,b,n,sum(i) OVER (ORDER BY i {complete}{suffix}) AS s FROM t ORDER BY i LIMIT 2 OFFSET 1' for suffix in ['', ' EXCLUDE NO OTHERS',' EXCLUDE GROUP']]
 queries += [f'SELECT i,r,t,b,n,sum(i) FILTER (WHERE i>?1) OVER w AS s,count(i) OVER w AS c FROM t WINDOW w AS (PARTITION BY i%2 ORDER BY i DESC {complete}{suffix}) ORDER BY i DESC LIMIT 3 OFFSET 1' for suffix in [' EXCLUDE NO OTHERS',' EXCLUDE GROUP']]
 queries += [f'SELECT i,count(i) OVER (PARTITION BY i%2 {frame} EXCLUDE NO OTHERS) AS c FROM t ORDER BY i' for frame in ['RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW','GROUPS BETWEEN CURRENT ROW AND CURRENT ROW','GROUPS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING']]
 queries += [f'SELECT i,sum(CASE WHEN ?1 THEN 9223372036854775807 ELSE i END) OVER (ORDER BY i {complete} EXCLUDE NO OTHERS) AS s FROM t ORDER BY i']
elif len(sys.argv)>2:
 queries=[
  'SELECT i,r,t,b,n,sum(r) FILTER (WHERE i>1) OVER w AS s,count(i) OVER w AS c FROM t WINDOW w AS (ORDER BY i ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) ORDER BY i',
  'SELECT i,r,t,b,n,sum(r) FILTER (WHERE i>1) OVER w AS s,count(i) OVER w AS c FROM t WINDOW w AS (ORDER BY i ROWS BETWEEN CURRENT ROW AND 1 FOLLOWING) ORDER BY i',
  'SELECT i,min(CASE i WHEN 1 THEN 1 WHEN 2 THEN 1.0 ELSE NULL END) OVER (ORDER BY i ROWS BETWEEN 1 PRECEDING AND CURRENT ROW EXCLUDE NO OTHERS) AS w FROM t ORDER BY i'
 ]
result={'sourceId':source,'librarySha256':hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest(),'variants':[]}
for fixture in ['typed','typed-utf-16le','typed-utf-16be']:
 path=root/'test/fixtures/aggregate-window'/f'{fixture}.db'
 db=P();assert L.sqlite3_open(str(path).encode(),C.byref(db))==0
 try:
  for sql in queries:
   st=P();assert L.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),None)==0,sql
   try:
    columns=[dict(zip(['name','declaredType','database','table','origin'],[string(getattr(L,'sqlite3_column_'+f)(st,i)) for f in ['name','decltype','database_name','table_name','origin_name']])) for i in range(L.sqlite3_column_count(st))]
    runs=[]; binds=None; errors=[]
    if (whole or prefix or bounded or current or suffix_rows or finite) and '?1' in sql: binds=[1,0] if 'CASE WHEN' in sql else [0,2]
    for run in range(2):
     if binds is not None: assert L.sqlite3_bind_int64(st,1,binds[run])==0
     rows=[]
     while True:
      rc=L.sqlite3_step(st)
      if rc!=100:break
      rows.append([cell(st,i) for i in range(len(columns))])
     if (whole or prefix or bounded or current or suffix_rows or finite) and 'CASE WHEN' in sql and run==0:
      assert rc==1 and (len(rows)==1 if prefix or (current and '1 PRECEDING' in sql) else not rows)
      errors.append(L.sqlite3_errmsg(db).decode());assert L.sqlite3_reset(st)==rc
     else:
      assert rc==101;assert L.sqlite3_reset(st)==0;errors.append(None)
     runs.append(rows)
    variant={'fixture':fixture,'fixtureSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'sql':sql,'columns':columns,'runs':runs}
    if binds is not None: variant.update(binds=binds,errors=errors)
    result['variants'].append(variant)
   finally:assert L.sqlite3_finalize(st)==0
 finally:assert L.sqlite3_close(db)==0
print(json.dumps(result,indent=2))
