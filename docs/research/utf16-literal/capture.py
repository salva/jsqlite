"""Pinned public literal/bound/physical TEXT oracle. Usage: capture.py LIB"""
import ctypes as c,json,sys
l=c.CDLL(sys.argv[1]);P=c.c_void_p
for name,args,result in [('sqlite3_sourceid',[],c.c_char_p),('sqlite3_open',[c.c_char_p,c.POINTER(P)],c.c_int),('sqlite3_exec',[P,c.c_char_p,P,P,P],c.c_int),('sqlite3_prepare_v2',[P,c.c_char_p,c.c_int,c.POINTER(P),P],c.c_int),('sqlite3_errmsg',[P],c.c_char_p),('sqlite3_step',[P],c.c_int),('sqlite3_reset',[P],c.c_int),('sqlite3_finalize',[P],c.c_int),('sqlite3_close',[P],c.c_int),('sqlite3_column_type',[P,c.c_int],c.c_int),('sqlite3_column_blob',[P,c.c_int],P),('sqlite3_column_text',[P,c.c_int],P),('sqlite3_column_bytes',[P,c.c_int],c.c_int),('sqlite3_bind_text64',[P,c.c_int,P,c.c_ulonglong,P,c.c_ubyte],c.c_int)]+[(n,[P,c.c_int],c.c_char_p) for n in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']]:
 f=getattr(l,name);f.argtypes=args;f.restype=result
source=l.sqlite3_sourceid().decode();assert source=='2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
queries=[("SELECT 'éΩ'",None),("SELECT ''",None),("SELECT 'a\0b'",None),("SELECT ?1",'éΩ'),("SELECT ?1",'a\0b'),("SELECT a FROM t1",None)]
cases=[]
for enc,codec,tag in [('UTF-8','utf-8',1),('UTF-16le','utf-16le',2),('UTF-16be','utf-16be',3)]:
 db=P();assert l.sqlite3_open(b':memory:',c.byref(db))==0
 assert l.sqlite3_exec(db,('PRAGMA encoding="'+enc+'";CREATE TABLE t1(a PRIMARY KEY,b,c);INSERT INTO t1 VALUES(\'one\',\'I\',1);').encode(),None,None,None)==0
 for sql,binding in queries:
  s=P();b=sql.encode();rc=l.sqlite3_prepare_v2(db,b,len(b),c.byref(s),None);row=dict(encoding=enc,sql=sql,binding=binding)
  if rc:row['error']=l.sqlite3_errmsg(db).decode()
  else:
   if binding is not None:
    raw=binding.encode(codec);buf=c.create_string_buffer(raw);assert l.sqlite3_bind_text64(s,1,buf,len(raw),P(-1),tag)==0
   row['metadata']=dict(zip(['name','declaredType','database','table','origin'],[(x.decode() if x else None) for x in [getattr(l,n)(s,0) for n in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']]]))
   results=[]
   for run in range(2):
    assert l.sqlite3_step(s)==100;typ=l.sqlite3_column_type(s,0);ptr=l.sqlite3_column_blob(s,0);n=l.sqlite3_column_bytes(s,0);blob=c.string_at(ptr,n).hex()
    ptr=l.sqlite3_column_text(s,0);n=l.sqlite3_column_bytes(s,0);text=c.string_at(ptr,n).decode();results.append(dict(type=typ,blob=blob,text=text));assert l.sqlite3_step(s)==101;assert l.sqlite3_reset(s)==0
   assert results[0]==results[1];row.update(results[0])
  assert l.sqlite3_finalize(s)==0;cases.append(row)
 assert l.sqlite3_close(db)==0
print(json.dumps(dict(sourceId=source,cases=cases),ensure_ascii=False,indent=2))
