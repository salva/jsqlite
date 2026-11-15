"""Dev-only R3 capture using original pinned ctypes recipe; no runtime dependency."""
import argparse,ctypes as C,hashlib,importlib.util,json,pathlib
p=argparse.ArgumentParser();p.add_argument('--library',required=True);p.add_argument('--root',type=pathlib.Path,required=True);p.add_argument('--output',required=True);a=p.parse_args();root=a.root
s=importlib.util.spec_from_file_location('native',root/'test/conformance/capture-index-planner.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);d=m.load(a.library)
pin=json.loads((root/'reference/sqlite/manifest.json').read_text());assert d.sqlite3_sourceid().decode()==pin['sqliteSourceId'];assert d.sqlite3_libversion().decode()==pin['version']
gen=json.loads((root/'test/fixtures/CURRENT.json').read_text())['generationId'];folder=root/'test/fixtures/generations'/gen/'generated'
queries=['SELECT id,i,r,t,b,k FROM storage_values NOT INDEXED ORDER BY id','SELECT id,i,r,t,b,k FROM storage_values NOT INDEXED ORDER BY id DESC','SELECT k,id FROM storage_values INDEXED BY storage_k ORDER BY k,id','SELECT k,id FROM storage_values INDEXED BY storage_k ORDER BY k DESC,id DESC',"SELECT id,i,r,t,b,k FROM storage_values WHERE k='overflow'",'SELECT id,i FROM storage_values WHERE id IN (-9223372036854775808,9223372036854775807) ORDER BY id','SELECT type,name,tbl_name,rootpage,sql FROM sqlite_schema ORDER BY rowid',"SELECT id,k FROM storage_values INDEXED BY storage_k WHERE k>='key-000999' AND k<'key-001003' ORDER BY k,id"]
out=[]
for f in sorted(folder.glob('storage-*.db')):
 db=C.c_void_p();assert d.sqlite3_open_v2(str(f).encode(),C.byref(db),1,None)==0
 try:
  cases=[]
  for sql in queries:
   rows,_=m.query(d,db,sql);h=hashlib.sha256()
   for row in rows:h.update((json.dumps(row,separators=(',',':'),ensure_ascii=True)+'\n').encode())
   cases.append(dict(sql=sql,count=len(rows),sha256=h.hexdigest()))
  out.append(dict(fixture=f.name,sha256=hashlib.sha256(f.read_bytes()).hexdigest(),cases=cases))
 finally:assert d.sqlite3_close(db)==0
pathlib.Path(a.output).write_text(json.dumps(dict(sourceId=pin['sqliteSourceId'],generation=gen,variants=out),indent=2)+'\n');print('pinned native capture:',len(out),'fixtures',sum(len(v['cases']) for v in out),'queries')
