import ctypes as C,json,pathlib,sys
root=pathlib.Path(sys.argv[2]);source=root/'test/conformance/row-vector/capture.py'
exec(source.read_text().split("out={'schema'")[0].replace("root=pathlib.Path(__file__).resolve().parents[3]","root=pathlib.Path(sys.argv[2])"))
queries=[('manual','SELECT (1,2,3) NOT BETWEEN (0,0,0) AND (2,2,2)'),('positive','SELECT (1,2,3) BETWEEN (0,0,0) AND (2,2,2)'),('expanded','SELECT (1,2,3)>=(0,0,0) AND (1,2,3)<=(2,2,2)'),('where','SELECT 7 WHERE (1,2,3) BETWEEN (0,0,0) AND (2,2,2)'),('not-where','SELECT 7 WHERE (1,2,3) NOT BETWEEN (0,0,0) AND (2,2,2)'),('null','SELECT (1,NULL,3) BETWEEN (1,0,0) AND (1,9,9)'),('null-definite','SELECT (3,NULL,3) BETWEEN (0,0,0) AND (2,2,2)'),('width','SELECT (1,2,3) BETWEEN (0,0) AND (2,2,2)'),('collation',"SELECT ('b' COLLATE NOCASE,2) BETWEEN ('A',0) AND ('C',9)"),('affinity',"SELECT (a,b) BETWEEN ('1',0) AND ('3',9) FROM neighbor"),('parameters','SELECT (?1,?2) BETWEEN (0,0) AND (3,3)'),('lazy-field','SELECT (0,abs(-9223372036854775808)) BETWEEN (-1,0) AND (1,0)'),('upper-error','SELECT (0,1) BETWEEN (1,0) AND (abs(-9223372036854775808),0)'),('scalar','SELECT 2 BETWEEN 1 AND 3'),('classes',"SELECT (1.0,x'00') BETWEEN (0.5,x'00') AND (2.0,x'ff')")]
spec['setup']+=['CREATE TABLE neighbor(a INTEGER,b TEXT)',"INSERT INTO neighbor VALUES(2,'5')"]
out={'sourceId':L.sqlite3_sourceid().decode(),'credit':0,'encodings':{}}
for key,enc in [('utf8','UTF-8'),('utf16le','UTF-16le'),('utf16be','UTF-16be')]:
 d=init(enc,str(root/f'neighbor-{key}.db'));cases=[]
 for id,sql in queries:
  c={'id':id,'sql':sql,'bindings':[2,2] if id=='parameters' else []};c['native']=run(d,c);cases.append(c)
 out['encodings'][key]={'cases':cases};assert L.sqlite3_close(d)==0
print(json.dumps(out,indent=2))
