#!/usr/bin/env python3
"""Dev-only pinned native CATALOG fixture/expectation generator. No host SQL evaluator."""
import ctypes as C, hashlib, importlib.util, json, pathlib, sys
root=pathlib.Path(__file__).resolve().parents[2]
s=importlib.util.spec_from_file_location('native',root/'test/conformance/capture-multisource-select.py')
h=importlib.util.module_from_spec(s);s.loader.exec_module(h)
d=h.load(sys.argv[1]); pin=json.loads((root/'reference/sqlite/manifest.json').read_text())
assert d.sqlite3_sourceid().decode()==pin['sqliteSourceId'] and d.sqlite3_libversion()==b'3.53.4'
source=root/'examples/browser/chinook.sqlite'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(source)=='7651ba378ac2fcd0dfc3c66fb101f7a7eed3ba39a612ec642b96e20702061f15'
out=root/'examples/browser/catalog';out.mkdir(exist_ok=True)
queries=[dict(id='browse',sql='SELECT a.AlbumId,a.Title,t.TrackId,t.Name,t.Milliseconds,t.UnitPrice FROM Album a JOIN Track t ON t.AlbumId=a.AlbumId WHERE a.ArtistId=?1 AND a.AlbumId>=?2 ORDER BY t.Name,a.AlbumId,t.TrackId LIMIT ?3 OFFSET ?4',bindings=[[1,1,8,0],[1,1,8,8],[2,1,8,0],[-1,1,8,0],[1,1,8,0]]),dict(id='summary',sql='SELECT a.AlbumId,a.Title,count(t.TrackId) AS tracks,sum(t.Milliseconds) AS duration FROM Album a LEFT JOIN Track t ON t.AlbumId=a.AlbumId WHERE a.AlbumId BETWEEN ?1 AND ?2 GROUP BY a.AlbumId,a.Title ORDER BY a.AlbumId',bindings=[[1,5],[999999,999999],[1,5]]),dict(id='duplicates',sql='SELECT t.Name AS name,t.Name AS name,t.Milliseconds,t.UnitPrice FROM Track t WHERE t.AlbumId=?1 AND t.TrackId>=999991 ORDER BY t.Name,t.TrackId LIMIT 8',bindings=[[1],[-1],[1]])]
result={'sourceId':pin['sqliteSourceId'],'inputSha256':sha(source),'generatorSha256':sha(pathlib.Path(__file__)),'scales':[]}
for name,albums in [('small',20),('larger',347)]:
 p=out/(name+'.sqlite');assert not p.exists(), 'Refuse overwriting existing fixture; choose a fresh owned export'
 db=h.P();assert d.sqlite3_open(str(p).encode(),C.byref(db))==0
 def execute(sql):
  err=C.c_char_p();rc=d.sqlite3_exec(db,sql.encode(),None,None,C.byref(err));assert rc==0,(rc,err.value)
 try:
  execute("PRAGMA page_size=4096; ATTACH '"+str(source)+"' AS original; BEGIN; CREATE TABLE Album(AlbumId INTEGER PRIMARY KEY,Title TEXT NOT NULL,ArtistId INTEGER NOT NULL); CREATE TABLE Track(TrackId INTEGER PRIMARY KEY,Name TEXT NOT NULL,AlbumId INTEGER,Milliseconds INTEGER NOT NULL,UnitPrice NUMERIC NOT NULL); INSERT INTO Album SELECT AlbumId,Title,ArtistId FROM original.Album WHERE AlbumId<="+str(albums)+"; INSERT INTO Track SELECT TrackId,Name,AlbumId,Milliseconds,UnitPrice FROM original.Track WHERE AlbumId<="+str(albums)+"; INSERT INTO Album VALUES(999999,'Unmatched album',1); INSERT INTO Track VALUES(999991,'Duplicate catalog name',1,12345,0.99),(999992,'Duplicate catalog name',1,23456,1.99); CREATE INDEX album_artist ON Album(ArtistId,AlbumId); CREATE INDEX track_album ON Track(AlbumId); COMMIT; DETACH original;")
  scale={'id':name,'fixture':name+'.sqlite','bytes':p.stat().st_size,'sha256':sha(p),'cases':[]}
  for case in queries:
   st=h.P();tail=C.c_char_p();raw=case['sql'].encode();assert d.sqlite3_prepare_v2(db,raw,len(raw),C.byref(st),C.byref(tail))==0
   try:
    fields=['name','declaredType','database','table','origin'];fns=[d.sqlite3_column_name,d.sqlite3_column_decltype,d.sqlite3_column_database_name,d.sqlite3_column_table_name,d.sqlite3_column_origin_name]
    n=d.sqlite3_column_count(st);metadata=[dict(zip(fields,[h.txt(fn,st,i) for fn in fns])) for i in range(n)];runs=[]
    for vals in case['bindings']:
     assert d.sqlite3_reset(st)==0 and d.sqlite3_clear_bindings(st)==0
     h.bind(d,st,[{'type':'integer','value':str(v)} for v in vals]);rc,rows=h.rows(d,st,n);assert rc==101;runs.append({'bindings':vals,'rows':rows})
    scale['cases'].append({'id':case['id'],'sql':case['sql'],'metadata':metadata,'runs':runs})
   finally:assert d.sqlite3_finalize(st)==0
  st=h.P();tail=C.c_char_p();q=b'SELECT (SELECT count(*) FROM Album),(SELECT count(*) FROM Track)';assert d.sqlite3_prepare_v2(db,q,-1,C.byref(st),C.byref(tail))==0;assert d.sqlite3_step(st)==100;scale['albumRows']=d.sqlite3_column_int64(st,0);scale['trackRows']=d.sqlite3_column_int64(st,1);assert d.sqlite3_finalize(st)==0
  result['scales'].append(scale)
 finally:assert d.sqlite3_close(db)==0
(out/'expected.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps([{k:v for k,v in x.items() if k!='cases'} for x in result['scales']],indent=2))
