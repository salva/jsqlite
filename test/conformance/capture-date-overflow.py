"""Pinned ctypes oracle; explicitly supplied library, no host sqlite3 fallback."""
import ctypes as c,json,sys,struct,pathlib
s=c.CDLL(sys.argv[1]);s.sqlite3_sourceid.restype=c.c_char_p;s.sqlite3_libversion.restype=c.c_char_p
assert s.sqlite3_libversion()==b'3.53.4'
assert b'bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc' in s.sqlite3_sourceid()
for name,args,ret in [('open',[c.c_char_p,c.POINTER(c.c_void_p)],c.c_int),('prepare_v2',[c.c_void_p,c.c_char_p,c.c_int,c.POINTER(c.c_void_p),c.c_void_p],c.c_int),('bind_text',[c.c_void_p,c.c_int,c.c_char_p,c.c_int,c.c_void_p],c.c_int),('bind_null',[c.c_void_p,c.c_int],c.c_int),('step',[c.c_void_p],c.c_int),('column_type',[c.c_void_p,c.c_int],c.c_int),('column_text',[c.c_void_p,c.c_int],c.c_char_p),('column_double',[c.c_void_p,c.c_int],c.c_double),('finalize',[c.c_void_p],c.c_int),('close',[c.c_void_p],c.c_int)]:
 f=getattr(s,'sqlite3_'+name);f.argtypes=args;f.restype=ret
root=pathlib.Path(__file__).resolve().parents[2];cases=json.loads((root/'test/conformance/cases/date-overflow.json').read_text());out=[]
for encoding,file in [('UTF-8','users-utf8.db'),('UTF-16le','users-utf16le.db'),('UTF-16be','users-utf16be.db')]:
 db=c.c_void_p();assert s.sqlite3_open(str(root/'test/fixtures/expression-cursor'/file).encode(),c.byref(db))==0
 for value,mods in cases:
  params=[value]+mods;args=','.join('?'+str(i+1) for i in range(len(params)));sql=f"SELECT date({args}),datetime({args}),julianday({args}),strftime('%Y-%m-%d %H:%M:%S',{args})";st=c.c_void_p();assert s.sqlite3_prepare_v2(db,sql.encode(),-1,c.byref(st),None)==0
  for i,p in enumerate(params):
   assert (s.sqlite3_bind_null(st,i+1) if p is None else s.sqlite3_bind_text(st,i+1,p.encode(),-1,c.c_void_p(-1)))==0
  assert s.sqlite3_step(st)==100;row=[]
  for i in range(4):
   t=s.sqlite3_column_type(st,i)
   row.append({'type':'null'} if t==5 else {'type':'real','hex':struct.pack('>d',s.sqlite3_column_double(st,i)).hex()} if t==2 else {'type':'text','value':s.sqlite3_column_text(st,i).decode()})
  assert s.sqlite3_step(st)==101;s.sqlite3_finalize(st);out.append(dict(encoding=encoding,sql=sql,params=params,row=row))
 s.sqlite3_close(db)
print(json.dumps(dict(sourceId=s.sqlite3_sourceid().decode(),observations=out),indent=2))
