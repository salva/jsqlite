"""Pinned native public column_blob oracle. Usage: python3 capture.py LIB > native.json"""
import ctypes as c,json,sys
l=c.CDLL(sys.argv[1]);l.sqlite3_sourceid.restype=c.c_char_p
source=l.sqlite3_sourceid().decode()
assert source=='2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
for f in ['sqlite3_column_blob','sqlite3_column_text']:getattr(l,f).restype=c.c_void_p
for f in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']:getattr(l,f).restype=c.c_char_p
sql="SELECT 9223372036854775807,-9223372036854775808,1.0,-0.0,1e20,1e-7,1e-6,1e15,1e16,NULL,?1,x'00ff80'"
rows=[]
for encoding in ['UTF-8','UTF-16le','UTF-16be']:
 db=c.c_void_p();assert l.sqlite3_open(b':memory:',c.byref(db))==0
 assert l.sqlite3_exec(db,('PRAGMA encoding="'+encoding+'";CREATE TABLE force_encoding(x);').encode(),None,None,None)==0
 s=c.c_void_p();assert l.sqlite3_prepare_v2(db,sql.encode(),-1,c.byref(s),None)==0
 metadata=[]
 for i in range(12):
  vals=[getattr(l,f)(s,i) for f in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name']]
  metadata.append(dict(zip(['name','declaredType','database','table','origin'],[v.decode() if v is not None else None for v in vals])))
 assert l.sqlite3_bind_text(s,1,'éΩ'.encode(),-1,c.c_void_p(-1))==0
 # Match connection-encoded resident TEXT rather than UTF8 literal opcode.
 if encoding!='UTF-8':
  raw='éΩ'.encode('utf-16le' if encoding=='UTF-16le' else 'utf-16be')
  buf=c.create_string_buffer(raw);assert l.sqlite3_bind_text64(s,1,buf,len(raw),c.c_void_p(-1),2 if encoding=='UTF-16le' else 3)==0
 assert l.sqlite3_step(s)==100
 columns=[]
 for i in range(12):
  typ=l.sqlite3_column_type(s,i);p=l.sqlite3_column_blob(s,i);n=l.sqlite3_column_bytes(s,i)
  columns.append({'type':typ,'blob':None if typ==5 else c.string_at(p,n).hex()})
 rows.append({'encoding':encoding,'metadata':metadata,'columns':columns});l.sqlite3_finalize(s);l.sqlite3_close(db)
print(json.dumps({'sourceId':source,'sql':sql,'cases':rows},ensure_ascii=False,indent=2))
