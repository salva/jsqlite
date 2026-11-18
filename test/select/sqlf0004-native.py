"""Read-only pinned SQLite oracle for the SQLF-0004 finite regression."""
import ctypes as C
import json
import sys

lib = C.CDLL(sys.argv[1])
for name, args, result in [
    ('libversion', [], C.c_char_p), ('sourceid', [], C.c_char_p),
    ('errmsg', [C.c_void_p], C.c_char_p),
    ('open_v2', [C.c_char_p, C.POINTER(C.c_void_p), C.c_int, C.c_char_p], C.c_int),
    ('prepare_v2', [C.c_void_p, C.c_char_p, C.c_int, C.POINTER(C.c_void_p), C.c_void_p], C.c_int),
    ('step', [C.c_void_p], C.c_int), ('reset', [C.c_void_p], C.c_int),
    ('finalize', [C.c_void_p], C.c_int), ('close', [C.c_void_p], C.c_int),
    ('clear_bindings', [C.c_void_p], C.c_int),
    ('bind_int64', [C.c_void_p,C.c_int,C.c_longlong], C.c_int),
    ('column_count', [C.c_void_p], C.c_int), ('column_type', [C.c_void_p,C.c_int], C.c_int),
    ('column_bytes', [C.c_void_p,C.c_int], C.c_int),
    ('column_blob', [C.c_void_p,C.c_int], C.c_void_p),
    ('column_text', [C.c_void_p,C.c_int], C.c_void_p),
    ('column_int64', [C.c_void_p,C.c_int], C.c_longlong),
    ('column_double', [C.c_void_p,C.c_int], C.c_double),
] + [('column_'+n, [C.c_void_p,C.c_int], C.c_char_p) for n in ['name','decltype','database_name','table_name','origin_name']]:
    f=getattr(lib,'sqlite3_'+name); f.argtypes=args; f.restype=result
assert lib.sqlite3_libversion()==b'3.53.4'
assert lib.sqlite3_sourceid()==b'2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
output=[]
for case in json.load(sys.stdin):
    db=C.c_void_p(); stmt=C.c_void_p()
    assert lib.sqlite3_open_v2(case['file'].encode(),C.byref(db),1,None)==0
    try:
        assert lib.sqlite3_prepare_v2(db,case['sql'].encode(),-1,C.byref(stmt),None)==0
        try:
            count=lib.sqlite3_column_count(stmt)
            metadata=[]
            for i in range(count):
                metadata.append({k:(v.decode() if v is not None else None) for k,n in [('name','name'),('declaredType','decltype'),('database','database_name'),('table','table_name'),('origin','origin_name')] for v in [getattr(lib,'sqlite3_column_'+n)(stmt,i)]})
            def rows():
                out=[]
                while True:
                    rc=lib.sqlite3_step(stmt)
                    if rc==101: return out
                    if rc!=100 and case.get('error'):
                        assert rc==1,rc
                        return {'error':lib.sqlite3_errmsg(db).decode()}
                    assert rc==100,rc
                    row=[]
                    for i in range(count):
                        t=lib.sqlite3_column_type(stmt,i)
                        if t==1: value=['integer',str(lib.sqlite3_column_int64(stmt,i))]
                        elif t==2: value=['real',lib.sqlite3_column_double(stmt,i)]
                        elif t==5: value=['null',None]
                        else:
                            ptr=getattr(lib,'sqlite3_column_'+('blob' if t==4 else 'text'))(stmt,i)
                            n=lib.sqlite3_column_bytes(stmt,i)
                            raw=C.string_at(ptr,n) if n else b''
                            value=['blob',raw.hex()] if t==4 else ['text',raw.decode()]
                        row.append(value)
                    out.append(row)
            executions=[]
            for values in case.get('bindings',[[]]):
                assert lib.sqlite3_reset(stmt)==0
                assert lib.sqlite3_clear_bindings(stmt)==0
                for i,value in enumerate(values,1):
                    assert lib.sqlite3_bind_int64(stmt,i,int(value))==0
                first=rows(); assert lib.sqlite3_reset(stmt)==(1 if isinstance(first,dict) else 0)
                executions.append({'metadata':metadata,'rows':first,'reset':rows()})
            output.append(executions if 'bindings' in case else executions[0])
        finally: assert lib.sqlite3_finalize(stmt)==(1 if case.get('error') else 0)
    finally: assert lib.sqlite3_close(db)==0
json.dump(output,sys.stdout)
