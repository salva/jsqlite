import ctypes as C,json,sys,pathlib
lib=C.CDLL(sys.argv[1]); P=C.c_void_p
for n,args,r in [('sourceid',[],C.c_char_p),('open_v2',[C.c_char_p,C.POINTER(P),C.c_int,P],C.c_int),('exec',[P,C.c_char_p,P,P,P],C.c_int),('prepare_v2',[P,C.c_char_p,C.c_int,C.POINTER(P),P],C.c_int),('bind_text',[P,C.c_int,C.c_char_p,C.c_int,P],C.c_int),('close',[P],C.c_int),('step',[P],C.c_int),('reset',[P],C.c_int),('clear_bindings',[P],C.c_int),('finalize',[P],C.c_int),('errmsg',[P],C.c_char_p),('column_count',[P],C.c_int),('column_type',[P,C.c_int],C.c_int),('column_int64',[P,C.c_int],C.c_longlong),('column_text',[P,C.c_int],C.c_char_p)]+[('column_'+n,[P,C.c_int],C.c_char_p) for n in ['name','decltype','database_name','table_name','origin_name']]:
 f=getattr(lib,'sqlite3_'+n);f.argtypes=args;f.restype=r;globals()[n]=f
assert sourceid()==b'2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
trace=len(sys.argv)>2
encodings=['UTF-8'] if trace else ['UTF-8','UTF-16le','UTF-16be']
p='SELECT k,abs(v) AS payload FROM t'
s=' ORDER BY k COLLATE nocase NULLS LAST'
bad=' ORDER BY k COLLATE bogus'
cases=[('safe',p+s+' LIMIT ? OFFSET ?', [('2','1'),('1','0'),('4','0'),('0','bad'),('bad','bad'),('2','bad'),('-1','1'),('1','0')]),('rowid',p+' ORDER BY rowid LIMIT ? OFFSET ?', [('2','1'),('0','bad'),('bad','0')]),('plain',p+' LIMIT ? OFFSET ?', [('2','1'),('0','bad'),('bad','0')]),('unbounded',p+s,[()]),('key',p+' ORDER BY abs(v) LIMIT 1',[()]),('distinct','SELECT DISTINCT k,abs(v) AS payload FROM t'+s+' LIMIT 1',[()]),('guard',p+' WHERE 0'+s+' LIMIT 1',[()]),('collation',p+bad+' LIMIT 0',[()]),('index','SELECT k,id FROM t ORDER BY k COLLATE binary LIMIT 2 OFFSET 1',[()]),('admitted',p+s+' LIMIT 5',[()]),('offsetskip',p+s+' LIMIT 1 OFFSET 4',[()]),('ties','SELECT k,id FROM t'+s+' LIMIT 2 OFFSET 1',[()])]
cases += [('partial',p+' ORDER BY rowid LIMIT 5',[()]),('nullout','SELECT k,id FROM t'+s+' LIMIT 5',[()]),('empty',p+' WHERE id>5'+s+' LIMIT 1',[()]),('proofcollation',p+' ORDER BY rowid COLLATE bogus LIMIT 0',[()])]
cases += [
 ('alias', 'SELECT k AS sort_key,abs(v) AS payload FROM t ORDER BY sort_key COLLATE nocase NULLS LAST, 1 LIMIT 2 OFFSET 1', [()]),
 ('ownedkey', 'SELECT k,abs(v) AS payload FROM t ORDER BY payload DESC LIMIT 1', [()]),
 ('replacement', p+' ORDER BY -id LIMIT 1', [()]),
]
retained = "WITH c AS MATERIALIZED ({}) SELECT sum(c.payload+j.value) FROM c JOIN json_each('[7]') j"
bounds = ' LIMIT ? OFFSET ?'
retained_binds = [('2','1'),('0','bad'),('bad','0'),('2','1')]
for name,projection,order in [
 ('retained-sort', 'v', s), ('retained-eager', 'abs(v)', s),
 ('retained-proof', 'v', ' ORDER BY rowid'), ('retained-plain', 'v', ''),
]:
 cases.append((name,retained.format(f'SELECT k,{projection} AS payload FROM t'+order+bounds),retained_binds))
for name,projection,order in [
 ('retained-flattened-sort', 'v', s), ('retained-flattened-eager', 'abs(v)', s),
 ('retained-flattened-proof', 'v', ' ORDER BY id'),
]:
 cases.append((name,retained.format(f'SELECT k,{projection} AS payload FROM (SELECT id,k,v FROM t WHERE id>0) AS d'+order+bounds),retained_binds))
cases.append(('retained-limit-child',retained.format('SELECT k,v AS payload FROM (SELECT k,v FROM t LIMIT -1) AS d'+s+bounds),retained_binds))
cases.append(('retained-view-sort',retained.format('SELECT k,v AS payload FROM filtered'+s+bounds),retained_binds))
cases.append(('retained-scalar',retained.format("SELECT 'A' AS k,10 AS payload"+bounds),retained_binds))
def dec(x):return x.decode() if x is not None else None
for enc in encodings:
 file=f'{enc}.db'; db=P(); b=file.encode();
 if not pathlib.Path(file).exists():
  assert open_v2(b,C.byref(db),6,None)==0
  assert exec(db,(f"PRAGMA encoding='{enc}'; CREATE TABLE t(id INTEGER PRIMARY KEY,k TEXT,v INTEGER); CREATE INDEX tk ON t(k COLLATE binary); CREATE VIEW filtered AS SELECT id,k,v FROM t WHERE id>0; INSERT INTO t VALUES (1,'d',40),(2,'A',10),(3,'a',20),(4,'b',30),(5,NULL,-9223372036854775808);").encode(),None,None,None)==0
  assert close(db)==0
 for name,sql,binds in cases:
  if trace: print('TRACE_CASE',name,flush=True)
  assert open_v2(b,C.byref(db),1,None)==0
  if trace: assert exec(db,b'PRAGMA vdbe_trace=ON',None,None,None)==0
  st=P(); rc=prepare_v2(db,sql.encode(),-1,C.byref(st),None); out=dict(enc=enc,name=name,sql=sql,binds=binds,prepare=rc)
  if rc: out['message']=dec(errmsg(db))
  else:
   out['meta']=[{k:dec(globals()['column_'+n](st,i)) for k,n in zip(['name','declaredType','database','table','origin'],['name','decltype','database_name','table_name','origin_name'])} for i in range(column_count(st))];out['runs']=[]
   for values in binds:
    assert clear_bindings(st)==0
    for i,v in enumerate(values,1):assert bind_text(st,i,v.encode(),-1,P(-1))==0
    if trace: print('TRACE_BIND',values,flush=True)
    rows=[]
    while (rc:=step(st))==100:
     rows.append([['integer',str(column_int64(st,i))] if column_type(st,i)==1 else ['null',None] if column_type(st,i)==5 else ['text',dec(column_text(st,i))] for i in range(column_count(st))])
    out['runs'].append(dict(rows=rows,rc=rc,message=dec(errmsg(db)) if rc!=101 else None,reset=reset(st)))
   # Re-execute final binding without reset to capture finalize's terminal status.
   while step(st)==100: pass
   out['finalize']=finalize(st)
  out['close']=close(db);print(json.dumps(out,ensure_ascii=False),flush=True)
