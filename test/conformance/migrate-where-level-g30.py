#!/usr/bin/env python3
"""Finite source-derived G30 migration; never copies a compiler capture.

expr.c:codeInteger negFlag removes two ops and two register allocations.
One global serialization Map then loses two object IDs. -- fourth argument is
an independent supported capture, checked exhaustively before writing.
"""
import copy,json,pathlib,sys
old=json.loads(pathlib.Path(sys.argv[1]).read_text());x=copy.deepcopy(old);r=x[2]
assert r['name']=='right-barrier' and r['registers']==17 and len(r['ops'])==54
assert r['ops'][10]=={'code':'Integer','p1':{'$bigint':'1'},'p2':9}
assert r['ops'][11]=={'code':'Integer','p1':{'$bigint':'0'},'p2':11}
assert r['ops'][12]=={'code':'Subtract','p1':11,'p2':9,'p3':10}
r['ops'][10]['p1']['$bigint']='-1';del r['ops'][11:13];r['registers']=15
registers={'Binary':['p1','p2','p3'],'IfNot':['p1'],'Rowid':['p2'],'SeekRowid':['key']}
addresses={'Rewind':['p2'],'IfNot':['p2'],'Goto':['p2'],'Found':['jump'],'SeekRowid':['p2'],'IfPos':['p2'],'Next':['p2'],'Gosub':['p2']}
for op in r['ops']:
 for key in registers.get(op['code'],[]):
  v=op[key];op[key]=9 if v==10 else v-2 if v>=12 else v
 for key in addresses.get(op['code'],[]):
  if op[key]>=13:op[key]-=2
for target in r['targets']:target['index']-=2;target['target']-=2
def refs(v):
 if isinstance(v,dict):
  if '$ref' in v:
   if v['$ref']>=202:v['$ref']-=2
  else:
   for w in v.values():refs(w)
 elif isinstance(v,list):
  for w in v:refs(w)
for witness in x[3:]:refs(witness)
if len(sys.argv)>3:assert x==json.loads(pathlib.Path(sys.argv[3]).read_text()),'unexpected delta: do not refresh'
pathlib.Path(sys.argv[2]).write_text(json.dumps(x,separators=(',',':'),ensure_ascii=False))
for a,b in zip(old,x):print(a['name'],'unchanged' if a==b else 'migrated',f"ops {len(a['ops'])}->{len(b['ops'])}, registers {a['registers']}->{b['registers']}")
