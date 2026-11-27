"""Capture pinned SQLite C API outcomes for Review78 on the Review77 fixture."""
import ctypes as C, json, pathlib, sys, hashlib
root=pathlib.Path(__file__).resolve().parent.parent/'review77-agginfo'
sys.path.insert(0,str(root.parent))
from importlib.util import spec_from_file_location,module_from_spec
spec=spec_from_file_location('capture',root.parent/'capture-aggregate-group.py'); m=module_from_spec(spec);spec.loader.exec_module(m)
d=m.load(sys.argv[1]); P=m.P
manifest=json.loads((root.parents[2]/'reference/sqlite/manifest.json').read_text());assert d.sqlite3_sourceid().decode()==manifest['sqliteSourceId']; assert d.sqlite3_libversion().decode()==manifest['version']
d.sqlite3_bind_parameter_count.argtypes=[P]
d.sqlite3_bind_parameter_name.argtypes=[P,C.c_int];d.sqlite3_bind_parameter_name.restype=P
d.sqlite3_exec.argtypes=[P,C.c_char_p,P,P,P];d.sqlite3_close.argtypes=[P]
path=root/'physical.db'; db=P()
assert hashlib.sha256(path.read_bytes()).hexdigest()=='609afc43b3f0a602301333c57f594f42e404e4731ef551da9b9f8807e4e6539b'
keys=['name','declaredType','database','table','origin']; fns=[getattr(d,'sqlite3_column_'+n) for n in ['name','decltype','database_name','table_name','origin_name']]
assert d.sqlite3_open_v2(bytes(path),C.byref(db),1,None)==0
out={}
for name,sql in json.loads((pathlib.Path(__file__).parent/'cases.json').read_text()).items():
 print('CASE',name,file=sys.stderr,flush=True)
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
 out[name]=dict(columns=cols,parameters=params,first=first,second=second,reset=reset,finalize=finalize)
assert d.sqlite3_close(db)==0
# Full EXPLAIN stays in scratch; keep only the asserted opcode evidence in Git.
if len(sys.argv)>2: pathlib.Path(sys.argv[2]).write_text(json.dumps(out,indent=2)+'\n')
