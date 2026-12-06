# Generate native.json in an empty scratch directory with the pinned normal
# shared library. Then use --trace with the pinned DEBUG library in the same
# directory and redirect stdout to native-trace.txt.
import ctypes as C, json, pathlib, hashlib, sys
D=pathlib.Path.cwd(); P=C.c_void_p; S=C.c_char_p; I=C.c_int
assert sys.argv[2:] in ([],['--trace'])
L=C.CDLL(sys.argv[1]); debug=sys.argv[2:]==['--trace']
def bind(n,r,*a):
 f=getattr(L,'sqlite3_'+n); f.restype=r; f.argtypes=a; return f
src=bind('sourceid',S)().decode(); assert src==json.loads((pathlib.Path(__file__).resolve().parents[2]/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
op=bind('open',I,S,C.POINTER(P)); cl=bind('close',I,P); ex=bind('exec',I,P,S,P,P,C.POINTER(S)); prep=bind('prepare_v2',I,P,S,I,C.POINTER(P),P); step=bind('step',I,P); fin=bind('finalize',I,P); nc=bind('column_count',I,P); ty=bind('column_type',I,P,I); dt=bind('column_text',S,P,I)
keys=['name','declaredType','database','table','origin']; meta=[bind('column_'+n,S,P,I) for n in ('name','decltype','database_name','table_name','origin_name')]
def dec(x): return x.decode() if x is not None else None
def execute(db,sql):
 err=S(); assert ex(db,sql.encode(),None,None,C.byref(err))==0,(sql,err.value)
def query(db,sql):
 p=P(); assert prep(db,sql.encode(),-1,C.byref(p),None)==0,sql
 cols=[dict(zip(keys,[dec(f(p,i)) for f in meta])) for i in range(nc(p))]; rows=[]
 while (rc:=step(p))==100:
  rows.append([dict(type={1:'integer',3:'text',5:'null'}[ty(p,i)],value=dec(dt(p,i))) for i in range(nc(p))])
 assert rc==101,(sql,rc); assert fin(p)==0; return cols,rows
def vals(r): return [[c['value'] for c in row] for row in r]
cases={k:'SELECT '+q for k,q in dict(table='count(*) AS n FROM plain',complete='count(*) AS n FROM t',not_indexed='count(*) AS n FROM t NOT INDEXED',forced_partial='count(*) AS n FROM t INDEXED BY part',only_partial='count(*) AS n FROM pt',wr_primary='count(*) AS n FROM w NOT INDEXED',wr_secondary='count(*) AS n FROM w',empty='count(*) AS n FROM empty_t',where='count(*) AS n FROM t WHERE x>2',arg='count(x) AS n FROM t',wrapped='count(*)+1 AS n FROM t',distinct='count(DISTINCT x) AS n FROM t',filtered='count(*) FILTER(WHERE x>2) AS n FROM t',having='count(*) AS n FROM t HAVING count(*)>0',grouped='count(*) AS n FROM t GROUP BY x ORDER BY x',multiple='count(*) AS n,sum(x) AS s FROM t',zero_limit='count(*) AS n FROM t LIMIT 0',view='count(*) AS n FROM v').items()}
setup='''CREATE TABLE plain(x); INSERT INTO plain VALUES(1),(2),(3);
CREATE TABLE t(x INTEGER,payload TEXT); CREATE INDEX part ON t(x) WHERE x>2; CREATE INDEX slim ON t(x);
WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<120) INSERT INTO t SELECT CASE WHEN i%5<>0 THEN i%4 END,printf('%0600d',i) FROM n;
CREATE TABLE pt(x,payload); CREATE INDEX part_only ON pt(x) WHERE x>2; INSERT INTO pt SELECT * FROM t;
CREATE TABLE w(k INTEGER,s INTEGER,payload TEXT,PRIMARY KEY(k,s)) WITHOUT ROWID; CREATE INDEX w_s ON w(s); INSERT INTO w SELECT rowid,coalesce(x,0),payload FROM t;
CREATE TABLE empty_t(x); CREATE VIEW v AS SELECT * FROM t WHERE x>2;'''
cases.update({key:'SELECT count(*) AS n FROM '+table for key,table in {
 'tie':'ties','overridden':'sized','unordered':'unord','table_width':'tabwidth',
 'wr_ipk':'wi','wr_virtual':'wv',
}.items()})
cases.update(offset='SELECT count(*) AS n FROM t LIMIT 1 OFFSET 1',
 order='SELECT count(*) AS n FROM t ORDER BY n',
 distinct_result='SELECT DISTINCT count(*) AS n FROM t',
 parentheses='SELECT (count(*)) AS n FROM t',
 collation_override='SELECT count(*) AS n FROM custom NOT INDEXED',
 wr_aux_override='SELECT count(*) AS n FROM wr_aux',
 wr_virtual_collation='SELECT count(*) AS n FROM wr_virtual_collation NOT INDEXED',
 wr_xinfo='PRAGMA index_xinfo(wr_virtual_collation)',
 order_extra='SELECT count(*) AS n FROM t ORDER BY sum(x)',
 scalar='SELECT (SELECT count(*) FROM w) AS n')
setup+="""
CREATE TABLE wr_aux(a PRIMARY KEY,b COLLATE example_unknown,c,d,e) WITHOUT ROWID;
CREATE INDEX wr_aux_c ON wr_aux(c);
CREATE TABLE wr_virtual_collation(a PRIMARY KEY,b AS (a) VIRTUAL COLLATE example_unknown,c COLLATE nocase) WITHOUT ROWID;
CREATE TABLE custom(a,b,c,d,e); CREATE INDEX custom_a ON custom(a COLLATE example_unknown);
INSERT INTO custom VALUES(1,2,3,4,5);
CREATE TABLE ties(a,b,c,d,e); CREATE INDEX tie_a ON ties(a); CREATE INDEX tie_b ON ties(b);
CREATE TABLE sized(a,b,c,d,e); CREATE INDEX sz_a ON sized(a); CREATE INDEX sz_b ON sized(b,c);
CREATE TABLE unord(a,b,c,d,e); CREATE INDEX unord_a ON unord(a);
CREATE TABLE tabwidth(a,b,c,d,e); CREATE INDEX tabwidth_a ON tabwidth(a);
CREATE TABLE wi(a INTEGER PRIMARY KEY,b,c) WITHOUT ROWID; CREATE INDEX wi_b ON wi(b,c);
CREATE TABLE wv(a PRIMARY KEY,b,c AS (b) VIRTUAL) WITHOUT ROWID; CREATE INDEX wv_b ON wv(b);
INSERT INTO ties VALUES(1,2,3,4,5); INSERT INTO sized SELECT * FROM ties;
INSERT INTO unord SELECT * FROM ties; INSERT INTO tabwidth SELECT * FROM ties;
INSERT INTO wi VALUES(1,2,3); INSERT INTO wv VALUES(1,2);
ANALYZE;
UPDATE sqlite_stat1 SET stat='1 1 1 sz=2' WHERE idx='sz_b';
UPDATE sqlite_stat1 SET stat='1 1 unordered' WHERE idx='unord_a';
INSERT INTO sqlite_stat1 VALUES('tabwidth',NULL,'1 sz=2');
"""
setup+='\nCREATE TABLE tt(a,b,c,d,e); INSERT INTO tt VALUES(1,2,3,4,5); CREATE INDEX ti ON tt(a);\n'
cases.update(review_derived='SELECT count(*) FROM (SELECT * FROM tt)',
             review_cte='WITH cx AS (SELECT * FROM tt) SELECT count(*) FROM cx',
             derived='SELECT count(*) FROM (SELECT * FROM t)',
             derived_distinct='SELECT count(*) FROM (SELECT DISTINCT x FROM t)',
             derived_order='SELECT count(*) FROM (SELECT x FROM t ORDER BY x)',
             derived_redundant_order='SELECT count(*) AS n FROM (SELECT x FROM t ORDER BY x) ORDER BY n',
             cte_redundant_order='WITH c AS (SELECT x FROM t ORDER BY x) SELECT count(*) AS n FROM c ORDER BY n',
             derived_bounded_order='SELECT count(*) AS n FROM (SELECT x FROM t ORDER BY x LIMIT 121) ORDER BY n',
             cte_bounded_order='WITH c AS (SELECT x FROM t ORDER BY x LIMIT 121) SELECT count(*) AS n FROM c ORDER BY n',
             cte_materialized_order='WITH c AS MATERIALIZED (SELECT x FROM t ORDER BY x) SELECT count(*) AS n FROM c ORDER BY n',
             required_aggregate_order="SELECT substr(group_concat(x,''),1,4) AS n FROM (SELECT x FROM t ORDER BY x DESC) ORDER BY n",
             scalar_redundant_order='SELECT (SELECT count(*) AS n FROM (SELECT x FROM t ORDER BY x) ORDER BY n)',
             scalar_bounded_order='SELECT (SELECT count(*) AS n FROM (SELECT x FROM t ORDER BY x LIMIT 121) ORDER BY n)',
             derived_named='SELECT count(*) FROM (SELECT x FROM t)',
             derived_alias='SELECT count(*) FROM (SELECT b.* FROM t AS b NOT INDEXED) AS d',
             cte='WITH cx AS (SELECT * FROM t) SELECT count(*) FROM cx',
             cte_wr='WITH cx AS NOT MATERIALIZED (SELECT * FROM w) SELECT count(*) FROM cx',
             cte_fence='WITH cx AS MATERIALIZED (SELECT * FROM t) SELECT count(*) FROM cx',
             derived_where='SELECT count(*) FROM (SELECT * FROM t WHERE x>2)',
             derived_limit='SELECT count(*) FROM (SELECT * FROM t LIMIT 1)',
             derived_zero='SELECT count(*) FROM (SELECT * FROM t) LIMIT 0',
             derived_outer_where='SELECT count(*) FROM (SELECT * FROM t) WHERE x>2',
             derived_arg='SELECT count(x) FROM (SELECT * FROM t)',
             derived_scalar='SELECT (SELECT count(*) FROM (SELECT * FROM t)) AS n')
errors={'collation':'SELECT count(*) AS n FROM custom',
        'wr_aux_collation':'SELECT count(*) AS n FROM wr_aux NOT INDEXED',
        'multiple_missing':'SELECT count(*) AS n FROM multiple_missing',
        'missing_index':'SELECT count(*) FROM t INDEXED BY missing_idx'}
errors.update(derived_missing='SELECT count(*) FROM (SELECT missing FROM t)',
              child_index_first='SELECT count(*) FROM (SELECT missing FROM t INDEXED BY missing_idx)',
              child_before_parent='SELECT count(missing_outer) FROM (SELECT missing_inner FROM t)',
              cte_missing='WITH cx AS (SELECT missing FROM t) SELECT count(*) FROM cx',
              derived_order_before_parent='SELECT count(*) AS n FROM (SELECT x FROM t ORDER BY missing_inner) ORDER BY missing_outer',
              cte_order_before_parent='WITH c AS (SELECT x FROM t ORDER BY missing_inner) SELECT count(*) AS n FROM c ORDER BY missing_outer',
              index_before_child_order='SELECT count(*) AS n FROM (SELECT x FROM t INDEXED BY missing_idx ORDER BY missing_inner) ORDER BY n')
setup+='''CREATE TABLE multiple_missing(a,b,c,d,e);
CREATE INDEX multi_ab ON multiple_missing(a COLLATE example_unknown,b COLLATE other_unknown);'''
collation=C.CFUNCTYPE(I,P,I,P,I,P)(lambda _,na,a,nb,b:
    (C.string_at(a,na)>C.string_at(b,nb))-(C.string_at(a,na)<C.string_at(b,nb)))
create_collation=bind('create_collation',I,P,S,I,P,type(collation))
errmsg=bind('errmsg',S,P)
all_data={}
for enc in ('UTF-8','UTF-16le','UTF-16be'):
 f=D/(enc+'.db'); db=P()
 if not debug: assert not f.exists(),f
 assert op(str(f).encode(),C.byref(db))==0
 if not debug:
  assert create_collation(db,b'example_unknown',1,None,collation)==0
  assert create_collation(db,b'other_unknown',1,None,collation)==0
  execute(db,f"PRAGMA page_size=512; PRAGMA encoding='{enc}';"+setup)
  assert cl(db)==0
  assert op(str(f).encode(),C.byref(db))==0
 b=f.read_bytes(); roots={n:[int(p), b[(int(p)-1)*512]] for n,p in vals(query(db,'SELECT name,rootpage FROM sqlite_schema WHERE rootpage>0')[1])}; results={}
 for key,sql in cases.items():
  if debug:
   print('CASE',enc,key,flush=True); execute(db,'PRAGMA vdbe_trace=ON'); query(db,sql); execute(db,'PRAGMA vdbe_trace=OFF'); C.CDLL(None).fflush(None); continue
  ops=vals(query(db,'EXPLAIN '+sql)[1]); counts=[]
  for pc,code,p1,p2,p3,p4,_,_ in ops:
   if code=='Count':
    assert p3=='0'; o=next(o for o in ops if o[1]=='OpenRead' and o[2]==p1)
    counts.append(dict(pc=int(pc),root=int(o[3]),kind='index' if o[5].startswith('k(') else 'table'))
  cols,rows=query(db,sql); results[key]=dict(sql=sql,cols=cols,rows=rows,counts=counts,ops=ops)
 err_results={}
 if not debug:
  for key,sql in errors.items():
   stmt=P(); rc=prep(db,sql.encode(),-1,C.byref(stmt),None)
   assert rc==1 and not stmt,(key,rc)
   err_results[key]=dict(sql=sql,code=rc,message=dec(errmsg(db)))
 assert cl(db)==0
 if not debug: all_data[enc]=dict(roots=roots,sha256=hashlib.sha256(b).hexdigest(),cases=results,errors=err_results)
if not debug: (D/'native.json').write_text(json.dumps(all_data,indent=2)+'\n')
print(src)
