import ctypes as C, json, os, pathlib
root=pathlib.Path(__file__).resolve().parents[2]
lib=C.CDLL(os.environ['INDEX_ORACLE'])
lib.sqlite3_sourceid.restype=C.c_char_p
assert lib.sqlite3_sourceid().decode()==json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
lib.sqlite3_open.argtypes=[C.c_char_p,C.POINTER(C.c_void_p)]
lib.sqlite3_exec.argtypes=[C.c_void_p,C.c_char_p,C.c_void_p,C.c_void_p,C.POINTER(C.c_char_p)]
lib.sqlite3_close.argtypes=[C.c_void_p]
lib.sqlite3_prepare_v2.argtypes=[C.c_void_p,C.c_char_p,C.c_int,C.POINTER(C.c_void_p),C.c_void_p]
for fn in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name','sqlite3_errmsg']:
 getattr(lib,fn).restype=C.c_char_p
for fn in ['sqlite3_column_name','sqlite3_column_decltype','sqlite3_column_database_name','sqlite3_column_table_name','sqlite3_column_origin_name','sqlite3_column_text','sqlite3_column_blob','sqlite3_column_type','sqlite3_column_bytes']:
 getattr(lib,fn).argtypes=[C.c_void_p,C.c_int]
lib.sqlite3_column_text.restype=C.c_void_p;lib.sqlite3_column_blob.restype=C.c_void_p
lib.sqlite3_column_int64.argtypes=[C.c_void_p,C.c_int];lib.sqlite3_column_int64.restype=C.c_longlong
lib.sqlite3_column_double.argtypes=[C.c_void_p,C.c_int];lib.sqlite3_column_double.restype=C.c_double
for fn in ['sqlite3_step','sqlite3_finalize','sqlite3_column_count','sqlite3_errmsg']:
 getattr(lib,fn).argtypes=[C.c_void_p]
def typed(db,sql):
 stmt=C.c_void_p();rc=lib.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(stmt),None)
 if rc:return {'error':{'code':rc,'message':lib.sqlite3_errmsg(db).decode()}}
 try:
  columns=[]
  for i in range(lib.sqlite3_column_count(stmt)):
   columns.append({key:(value.decode() if value else None) for key,fn in [('name','name'),('declaredType','decltype'),('database','database_name'),('table','table_name'),('origin','origin_name')] for value in [getattr(lib,'sqlite3_column_'+fn)(stmt,i)]})
  rows=[]
  while True:
   rc=lib.sqlite3_step(stmt)
   if rc!=100:break
   row=[]
   for i in range(len(columns)):
    t=lib.sqlite3_column_type(stmt,i);kind={1:'integer',2:'real',3:'text',4:'blob',5:'null'}[t]
    if t==1:value=str(lib.sqlite3_column_int64(stmt,i))
    elif t==2:value=lib.sqlite3_column_double(stmt,i)
    elif t in [3,4]:
     p=getattr(lib,'sqlite3_column_'+('text' if t==3 else 'blob'))(stmt,i);b=C.string_at(p,lib.sqlite3_column_bytes(stmt,i));value=b.decode() if t==3 else b.hex()
    else:value=None
    row.append({'type':kind,'value':value})
   rows.append(row)
  assert rc==101,rc
  return {'columns':columns,'rows':rows}
 finally:lib.sqlite3_finalize(stmt)

folder=pathlib.Path(os.environ['INDEX_FIXTURES']);folder.mkdir(parents=True,exist_ok=True)
receipt={'sourceId':lib.sqlite3_sourceid().decode(),'files':[]}
def execute(db,sql):
 err=C.c_char_p();rc=lib.sqlite3_exec(db,sql.encode(),None,None,C.byref(err))
 assert rc==0,(sql,rc,err.value)
terms={'i_null':'NULL','i_true':'TRUE','i_false':'FALSE','i_int':'7','i_real':'7.5','i_string':"'x'",'i_expr':'x+1','i_paren':'(x)','i_quoted':'"x"','i_boolcol':'"true"'}
for enc in ['UTF-8','UTF-16le','UTF-16be']:
 for variant in ['terms','boolean-column','boolean-literals','unknown','malformed','collate-boundary']:
  file=enc+'-'+variant+'.db';db=C.c_void_p();assert lib.sqlite3_open(str(folder/file).encode(),C.byref(db))==0
  definition='x' if variant=='boolean-literals' else 'x,"true"'
  values='(1),(3)' if variant=='boolean-literals' else '(1,2),(3,4)'
  execute(db,f"PRAGMA encoding='{enc}'; CREATE TABLE t({definition}); INSERT INTO t VALUES{values}")
  chosen=terms if variant=='terms' else {'i_true':'TRUE','i_false':'FALSE'}
  if variant=='collate-boundary':
   chosen={'i_string':"(('x'))",'i_immediate':"(('x')) COLLATE nocase",'i_nested':"('x' COLLATE binary) COLLATE nocase",'i_deep':"((('x' COLLATE binary) COLLATE nocase)) COLLATE binary",'i_column':'((x COLLATE binary) COLLATE nocase)','i_parenthesized_child':"((('x'))) COLLATE binary"}
  for name,term in chosen.items():execute(db,f'CREATE INDEX {name} ON t({term})')
  columns={}
  for name in chosen:
   info=typed(db,f'PRAGMA index_xinfo({name})')['rows'][0];columns[name]=info[2]['value']
  queries=['SELECT x FROM t','SELECT x FROM t INDEXED BY i_true WHERE true=2']
  if variant=='terms':queries+=['SELECT x FROM t INDEXED BY i_expr WHERE x+1=2','SELECT x FROM t INDEXED BY i_null','SELECT x FROM t INDEXED BY i_paren WHERE x=1']
  if variant=='collate-boundary':
   assert columns=={'i_string':'x','i_immediate':'x','i_nested':None,'i_deep':None,'i_column':'x','i_parenthesized_child':'x'},columns
   queries=['SELECT x FROM t']+[f'SELECT x FROM t INDEXED BY {name} WHERE x=3' for name in chosen]
  reads=[{'sql':sql,**typed(db,sql)} for sql in queries]
  if variant in ['unknown','malformed']:
   sql='CREATE INDEX i_true ON t(absent)' if variant=='unknown' else 'CREATE INDEX i_true ON t(+)'
   execute(db,"PRAGMA writable_schema=ON; UPDATE sqlite_schema SET sql='"+sql+"' WHERE name='i_true'")
  lib.sqlite3_close(db)
  assert lib.sqlite3_open(str(folder/file).encode(),C.byref(db))==0
  error=typed(db,'SELECT x FROM t').get('error');lib.sqlite3_close(db)
  if variant in ['unknown','malformed']:assert error and error['code']==11
  receipt['files'].append({'file':file,'columns':columns,'reads':reads,'error':error})
(folder/'native.json').write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'sourceId':receipt['sourceId'],'files':len(receipt['files'])}))
