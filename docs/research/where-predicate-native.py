import json,pathlib,sys
root=pathlib.Path(sys.argv[2])
# Same pinned ctypes API/typed result and lifecycle oracle as row-vector corpus.
source=root/'test/conformance/row-vector/capture.py'
exec(source.read_text().split("out={'schema'")[0].replace("root=pathlib.Path(__file__).resolve().parents[3]","root=pathlib.Path(sys.argv[2])"))
queries=json.loads((root/'test/conformance/row-vector/where-predicate-queries.json').read_text())
out={'sourceId':L.sqlite3_sourceid().decode(),'credit':0,'encodings':{}}
for key,enc in [('utf8','UTF-8'),('utf16le','UTF-16le'),('utf16be','UTF-16be')]:
 d=init(enc,str(root/f'neighbor-{key}.db'));cases=[]
 for id,sql in queries:
  c={'id':id,'sql':sql,'bindings':[]};c['native']=run(d,c);cases.append(c)
 out['encodings'][key]={'cases':cases};assert L.sqlite3_close(d)==0
print(json.dumps(out,indent=2))
