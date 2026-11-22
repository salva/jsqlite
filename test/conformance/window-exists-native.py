"""Replay the Window destination controls through pinned public SQLite C APIs.
Usage: python3 test/conformance/window-exists-native.py /path/libsqlite3.so
Compare stdout to window-exists-native.json (same tracked bytes as TS replay).
"""
import collections
import ctypes as C
import hashlib
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
root = here.parents[1]
assert hashlib.sha256(Path(sys.argv[1]).read_bytes()).hexdigest() == 'ff7977483b0c50a8d3c3af2b4969c804343aa79d1c7a418c243886e04e72736c'
s = C.CDLL(sys.argv[1])
P, I, S = C.c_void_p, C.c_int, C.c_char_p
fields = dict(name='name', declaredType='decltype', database='database_name', table='table_name', origin='origin_name')
sigs = dict(sourceid=(S,), compileoption_used=(I,S), open_v2=(I,S,C.POINTER(P),I,S), close=(I,P),
            prepare_v2=(I,P,S,I,C.POINTER(P),P), step=(I,P), reset=(I,P), finalize=(I,P),
            bind_int64=(I,P,I,C.c_int64), bind_parameter_count=(I,P), bind_parameter_name=(S,P,I), stmt_status=(I,P,I,I), errmsg=(S,P), column_count=(I,P),
            column_text=(S,P,I), column_type=(I,P,I), column_int64=(C.c_int64,P,I))
sigs.update({'column_'+field:(S,P,I) for field in fields.values()})
for name, (restype, *argtypes) in sigs.items():
    fn = getattr(s, 'sqlite3_'+name)
    fn.argtypes, fn.restype = argtypes, restype
    globals()[name] = fn
assert sourceid().decode() == json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
assert all(compileoption_used(x) for x in (b'ENABLE_STAT4', b'ENABLE_COLUMN_METADATA'))

def text(raw):
    return None if raw is None else raw.decode()

def prepare(db, sql):
    st = P()
    rc = prepare_v2(db, sql.encode(), -1, C.byref(st), None)
    return st, rc

def meta(st):
    return [{key:text(globals()['column_'+value](st,i)) for key,value in fields.items()} for i in range(column_count(st))]

def traversal(db, sql):
    st, rc = prepare(db, 'EXPLAIN ' + sql)
    assert rc == 0
    ops = []
    while (rc := step(st)) == 100:
        ops.append((text(column_text(st,1)), *(column_int64(st,i) for i in (2,3,4))))
    assert rc == 101 and finalize(st) == 0
    start = next(p3 for code, _, _, p3 in ops if code == 'InitCoroutine')
    end = next(i for i in range(start,len(ops)) if ops[i][0] == 'EndCoroutine')
    return [code for code, *_ in ops[start:end+1]]

def control(db, case):
    st, rc = prepare(db, case['sql'])
    if rc:
        assert not st
        return {'prepareError':[rc,text(errmsg(db))]}
    metadata = meta(st)
    assert len(metadata) == 1
    parameters = [text(bind_parameter_name(st,i)) for i in range(1,bind_parameter_count(st)+1)]
    runs = []
    for value in case.get('binds',[None]*3):
        if value is not None:
            assert bind_int64(st,1,value) == 0
        actual = collections.Counter()
        while (rc := step(st)) == 100:
            typ = column_type(st,0)
            assert typ in (1,5)
            actual['null' if typ == 5 else 'integer:'+str(column_int64(st,0))] += 1
        assert meta(st) == metadata
        runs.append({'rows':dict(actual),'stepError':None if rc == 101 else [rc,text(errmsg(db))],
                     'reprepare':stmt_status(st,5,1)})
        assert reset(st) == (0 if rc == 101 else rc)
    assert finalize(st) == 0
    return {'metadata':metadata,'parameters':parameters,'runs':runs}

cases = json.loads((here/'window-exists-cases.json').read_text())
fixtures = {}
common = None
for number, encoding in enumerate(('UTF-8','UTF-16le','UTF-16be'),1):
    path = root/f'docs/research/card-s-h/{encoding}.db'
    data = path.read_bytes()
    assert data[:16] == b'SQLite format 3\0' and int.from_bytes(data[56:60],'big') == number
    fixtures[encoding] = {'header':number,'sha256':hashlib.sha256(data).hexdigest()}
    db = P()
    assert open_v2(str(path).encode(),C.byref(db),1,None) == 0
    results = {case['name']:control(db,case) for case in cases}
    for case in cases:
        if case.get('nativeTraversalOnly'):
            sql = case['sql']
            producer = traversal(db, sql)
            assert producer == traversal(db, sql.replace('ORDER BY id DESC', 'ORDER BY id ASC'))
            assert producer == traversal(db, sql.replace('ORDER BY id DESC ', ''))
            assert all(op in producer for op in ('Rewind', 'SeekRowid', 'Yield', 'Next'))
            results[case['name']]['producerOpcodes'] = producer
        if case.get('reprepare'):
            assert [r['reprepare'] for r in results[case['name']]['runs']] == [1,1,1]
    st, rc = prepare(db,'SELECT 7')
    assert rc == 0 and step(st) == 100 and column_int64(st,0) == 7 and step(st) == 101
    assert finalize(st) == close(db) == 0
    if common is None:
        common = results
    assert common == results, encoding
print(json.dumps(dict(fixtures=fixtures, results=common), separators=(',',':')))
