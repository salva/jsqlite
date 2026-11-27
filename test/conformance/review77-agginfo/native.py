"""Capture pinned SQLite C API and EXPLAIN for the standalone Review77 fixture."""
import ctypes as C, json, pathlib, sys, hashlib
root=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent))
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('capture',root.parent/'capture-aggregate-group.py'); m=module_from_spec(spec);spec.loader.exec_module(m)
d=m.load(sys.argv[1]); P=m.P
manifest=json.loads((root.parents[2]/'reference/sqlite/manifest.json').read_text());assert d.sqlite3_sourceid().decode()==manifest['sqliteSourceId']; assert d.sqlite3_libversion().decode()==manifest['version']
d.sqlite3_bind_parameter_count.argtypes=[P]
d.sqlite3_bind_parameter_name.argtypes=[P,C.c_int];d.sqlite3_bind_parameter_name.restype=P
d.sqlite3_exec.argtypes=[P,C.c_char_p,P,P,P];d.sqlite3_close.argtypes=[P]
path=root/'physical.db'; db=P()
if not path.exists():
 assert d.sqlite3_open_v2(bytes(path),C.byref(db),6,None)==0
 assert d.sqlite3_exec(db,b"CREATE TABLE t1(c0 INTEGER,g INTEGER,txt TEXT);INSERT INTO t1 VALUES(5,1,'B'),(5,1,'a'),(-2,2,'c'),(NULL,2,'D');CREATE TABLE t2(c0 INTEGER);INSERT INTO t2 VALUES(7),(11);CREATE TABLE big(c0 INTEGER);INSERT INTO big VALUES(9223372036854775807),(1);",None,None,None)==0
 assert d.sqlite3_close(db)==0
print(hashlib.sha256(path.read_bytes()).hexdigest())
keys=['name','declaredType','database','table','origin']; fns=[getattr(d,'sqlite3_column_'+n) for n in ['name','decltype','database_name','table_name','origin_name']]
assert d.sqlite3_open_v2(bytes(path),C.byref(db),1,None)==0
out={}
for name,sql in json.loads((root/'cases.json').read_text()).items():
 def prepare(text):
  s=P(); raw=text.encode(); rc=d.sqlite3_prepare_v2(db,raw,len(raw),C.byref(s),None);return rc,s
 rc,s=prepare(sql)
 if rc: out[name]={'prepare':m.error(d,db,'prepare')};continue
 n=d.sqlite3_column_count(s); cols=[{k:m.text(fn(s,i)) for k,fn in zip(keys,fns)} for i in range(n)]
 if name.endswith('param') or name=='same-numbered': m.bind(d,s,[{'type':'integer','value':2},{'type':'integer','value':3}])
 params=[m.text(d.sqlite3_bind_parameter_name(s,i)) for i in range(1,d.sqlite3_bind_parameter_count(s)+1)]
 first=m.run(d,db,s,n); reset=d.sqlite3_reset(s)
 if name.endswith('param') or name=='same-numbered': m.bind(d,s,[{'type':'integer','value':4},{'type':'integer','value':1}])
 second=m.run(d,db,s,n);finalize=d.sqlite3_finalize(s)
 rc,s=prepare('EXPLAIN '+sql);assert rc==0
 explain=[]
 while (rc:=d.sqlite3_step(s))==100:
  explain.append([d.sqlite3_column_int(s,i) if i in (0,2,3,4,6) else m.text(d.sqlite3_column_text(s,i)) for i in range(8)])
 assert rc==101 and d.sqlite3_finalize(s)==0
 out[name]=dict(columns=cols,parameters=params,first=first,second=second,reset=reset,finalize=finalize,explain=explain)
assert d.sqlite3_close(db)==0
# Full EXPLAIN stays in scratch; keep only the asserted opcode evidence in Git.
if len(sys.argv)>2: pathlib.Path(sys.argv[2]).write_text(json.dumps(out,indent=2)+'\n')
for name,case in out.items():
 if 'explain' in case:
  full=case['explain']
  case['explain']=[r[:6] for r in case['explain'] if r[1].startswith('AggStep') or r[1] in ('AggFinal','Copy','ResultRow','SorterOpen','SorterInsert','IsNull','Subtract') or (name.startswith('like-') and name!='like-spelling' and r[1] in ('Function','Not','SCopy')) or (name.startswith(('polarity-','singleton-')) and r[1] in ('SCopy','OpenRead','MakeRecord'))]
  if name=='cast-enclosing':
   case['explain']=sorted(case['explain']+[r[:6] for r in full if r[1] in ('OpenRead','SCopy','Function')],key=lambda r:r[0])
  if name.startswith('cast-order-'):
   case['explain']=sorted(case['explain']+[r[:6] for r in full if r[1]=='MakeRecord'],key=lambda r:r[0])
  if name.startswith('order-duplicate-') or name=='cast-order-last':
   final=next(r for r in full if r[1]=='AggFinal')
   drain=next(r for r in full if r[0]>final[0] and r[1]=='SorterData')
   case['explain']=sorted(case['explain']+[drain[:6]]+[r[:6] for r in full if r[0]>drain[0] and r[1]=='Column' and r[2]==drain[4]],key=lambda r:r[0])
  case['close']=0
(root/'native.json').write_text('{\n'+',\n'.join('  '+json.dumps(k)+': '+json.dumps(v,separators=(',',':')) for k,v in out.items())+'\n}\n')
