#!/usr/bin/env python3
"""A20 bounded native-first pow boundary capture; not a full libm parity claim."""
import ctypes as C, hashlib, json, pathlib, struct, sys
root=pathlib.Path(__file__).resolve().parents[2]
lib=C.CDLL(sys.argv[1]); P=C.c_void_p
sigs={'sqlite3_sourceid':([],C.c_char_p),'sqlite3_compileoption_used':([C.c_char_p],C.c_int),'sqlite3_open':([C.c_char_p,C.POINTER(P)],C.c_int),'sqlite3_close':([P],C.c_int),'sqlite3_prepare_v2':([P,C.c_char_p,C.c_int,C.POINTER(P),P],C.c_int),'sqlite3_step':([P],C.c_int),'sqlite3_finalize':([P],C.c_int),'sqlite3_column_type':([P,C.c_int],C.c_int),'sqlite3_column_double':([P,C.c_int],C.c_double)}
for n,(a,r) in sigs.items(): f=getattr(lib,n);f.argtypes=a;f.restype=r
pin=json.loads((root/'reference/sqlite/manifest.json').read_text());source=lib.sqlite3_sourceid().decode();assert source==pin['sqliteSourceId']
options={x:bool(lib.sqlite3_compileoption_used(x.encode())) for x in ['ENABLE_MATH_FUNCTIONS','ENABLE_COLUMN_METADATA']};assert all(options.values())
# Both alias registrations use math2Func and the same libm callback.
pairs=[(b,e) for b in ['1','-1','0.0','-0.0','1e999','-1e999'] for e in ['1e999','-1e999','0','2','3','0.5']]
pairs += [("'1.0'",'1e999'),("'-1e0'",'-1e999'),('NULL','2'),("'1x'",'2'),("x'31'",'2'),('2','NULL'),('2',"'2.0'"),('2',"'2x'")]
rows=[];db=P();assert lib.sqlite3_open(b':memory:',C.byref(db))==0
for base,exponent in pairs:
 st=P();sql=f'SELECT pow({base},{exponent}),power({base},{exponent})';assert lib.sqlite3_prepare_v2(db,sql.encode(),-1,C.byref(st),None)==0
 assert lib.sqlite3_step(st)==100;cells=[]
 for i in range(2):
  typ=lib.sqlite3_column_type(st,i);assert typ in (2,5)
  cells.append({'type':'null'} if typ==5 else {'type':'real','bits':struct.pack('>d',lib.sqlite3_column_double(st,i)).hex()})
 assert cells[0]==cells[1];rows.append({'base':base,'exponent':exponent,'expected':cells[0]});lib.sqlite3_finalize(st)
lib.sqlite3_close(db)
out={'sourceId':source,'compileOptions':options,'librarySha256':hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest(),'pairs':rows}
(root/'test/conformance/cases/a20-pow.native.json').write_text(json.dumps(out,indent=2)+'\n');print(f'A20 pinned capture: {len(rows)} pairs, both aliases')
