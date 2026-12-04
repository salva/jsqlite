"""Recapture typed rows, metadata, prepare errors, and selected opens read-only."""
import ctypes as C
import importlib.util
import json
from pathlib import Path
from shutil import copyfileobj
import sys

spec = importlib.util.spec_from_file_location('capture', Path(__file__).with_name('capture-index-planner.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
d = m.load(sys.argv[1])
root = Path(__file__).resolve().parents[2]
assert d.sqlite3_sourceid().decode() == json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
d.sqlite3_errmsg.argtypes = [C.c_void_p]
d.sqlite3_errmsg.restype = C.c_char_p
metadata = {'name':'name', 'declaredType':'decltype', 'database':'database_name', 'table':'table_name', 'origin':'origin_name'}
for name in metadata.values():
    fn = getattr(d, 'sqlite3_column_'+name)
    fn.argtypes = [C.c_void_p, C.c_int]
    fn.restype = C.c_char_p

def run(db, sql):
    st = C.c_void_p()
    rc = d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(st), None)
    if rc:
        assert not st
        return dict(phase='prepare', code=rc, message=d.sqlite3_errmsg(db).decode())
    count = d.sqlite3_column_count(st)
    meta = [{k: v.decode() if (v := getattr(d,'sqlite3_column_'+n)(st,i)) is not None else None
             for k,n in metadata.items()} for i in range(count)]
    def rows():
        out = []
        while (rc := d.sqlite3_step(st)) == 100:
            out.append([m.cell(d,st,i) for i in range(count)])
        assert rc == 101, (sql, rc)
        return out
    out = rows()
    assert d.sqlite3_reset(st) == 0 and rows() == out
    assert d.sqlite3_finalize(st) == 0
    return dict(rows=out, meta=meta)

def check_matched_right(explain, own_on, indexed_on):
    # Compare cursor roles, not instruction addresses or cursor numbering.
    ops = [(bytes.fromhex(row[1]['utf8Hex']).decode(),
            *(int(cell['value']) for cell in row[2:5])) for row in explain]
    (matched, fresh) = [i for i,(op,_,root,_) in enumerate(ops) if op == 'OpenRead' and root == 10]
    selected, reader = ops[matched][1], ops[fresh][1]
    assert selected != reader
    assert ('NullRow', selected, 0, 0) in ops[matched:fresh]
    gosub, = [i for i in range(fresh,len(ops)) if ops[i][0] == 'Gosub']
    body = ops[gosub][2]
    position, = [i for i in range(fresh,gosub) if ops[i][0] == 'NotFound']
    primary, key = ops[position][1], ops[position][3]
    assert ops[position-1] == ('Column',reader,1,key)
    found, = [i for i in range(position+1,gosub) if ops[i][0] == 'Found']
    assert ops[position+1] == ('Column',reader,1,ops[found][3])
    assert not any(op == 'Column' and c == primary and slot == 2
                   for op,c,slot,_ in ops[fresh:gosub])
    guard, = [i for i in range(body,fresh) if ops[i][:2] == ('IfNullRow',selected)]
    _,_,fallback,target = ops[guard]
    assert ops[guard-1][:2] == ('IfNullRow',primary)
    assert ops[guard-1][3] == target and ops[guard-1][2] > fallback
    assert ops[guard+1] == ('Column',selected,0,target)
    assert ops[fallback][:3] == ('Column',primary,2)
    matched_position, = [i for i in range(matched,body) if ops[i][:2] == ('NotFound',primary)]
    assert ops[matched_position-1] == ('Column',selected,1,ops[matched_position][3])
    match_insert, = [i for i in range(matched_position,body) if ops[i][0] == 'IdxInsert']
    assert sum(op[:3] == ('Column',primary,2) for op in ops[matched_position:match_insert]) == int(own_on or indexed_on)
    if indexed_on:
        read, = [i for i in range(matched_position,match_insert) if ops[i][:3] == ('Column',selected,0)]
        target = ops[read][3]
        assert ops[read-2][:2] == ('IfNullRow',primary) and ops[read-2][3] == target
        assert ops[read-1][:2] == ('IfNullRow',selected) and ops[read-1][3] == target
        assert ops[ops[read-1][2]][:3] == ('Column',primary,2)

fixtures = root/'test/fixtures'
folder = fixtures/'wr-selected-readers'
cases = json.loads((folder/'cases.json').read_text())
report = {}
for enc, encoding_id in (('UTF-8',1),('UTF-16le',2),('UTF-16be',3)):
    if sys.argv[2:] == ['--create-rowid-lhs']:
        # Extend copies only; keep the two-WR control images unchanged.
        image = folder/f'rowid-lhs-{enc}.db'
        with (folder/f'{enc}.db').open('rb') as src, image.open('xb') as dst:
            copyfileobj(src,dst)
        db = C.c_void_p()
        assert d.sqlite3_open_v2(str(image).encode(), C.byref(db), 2, None) == 0
        m.execsql(d,db,'CREATE TABLE row_lhs(a INTEGER PRIMARY KEY); INSERT INTO row_lhs SELECT a FROM plain;')
        assert d.sqlite3_close(db) == 0
    with (folder/f'rowid-lhs-{enc}.db').open('rb') as image:
        assert int.from_bytes(image.read(60)[56:60],'big') == encoding_id
    report[enc] = {}
    for key,(image,sql) in cases.items():
        db = C.c_void_p()
        path = fixtures/image.format(enc=enc, shortenc=enc.lower().replace('-', ''))
        with path.open('rb') as header:
            assert int.from_bytes(header.read(60)[56:60], 'big') == encoding_id
        assert d.sqlite3_open_v2(str(path).encode(), C.byref(db), 1, None) == 0
        r = run(db,sql)
        if 'rows' in r:
            explain = run(db,'EXPLAIN '+sql)['rows']
            r['opens'] = [int(row[3]['value']) for row in explain if row[1].get('utf8Hex') == '4f70656e52656164']
            if key.startswith('not_indexed_'):
                ops = [(bytes.fromhex(row[1]['utf8Hex']).decode(),
                        *(int(cell['value']) for cell in row[2:5])) for row in explain]
                by_root = {page: cursor for op,cursor,page,_ in ops if op == 'OpenRead'}
                rowid_root = 15 if enc == 'UTF-8' else 18
                roots, scan, fetch, sort = {
                    'not_indexed_wr_fetch': ([2,6], 6, True, False),
                    'not_indexed_wr_cover': ([6], 6, False, False),
                    'not_indexed_wr_primary': ([2], 2, False, False),
                    'not_indexed_wr_forced_sort': ([2,6], 6, True, True),
                    'not_indexed_rowid_sort': ([rowid_root], rowid_root, False, True),
                }[key]
                assert sorted(r['opens']) == roots, (enc, key, r['opens'])
                assert any(op == 'Rewind' and cursor == by_root[scan] for op,cursor,_,_ in ops), key
                assert any(op == 'SorterOpen' for op, *_ in ops) == sort, key
                misses = [(i,cursor,reg) for i,(op,cursor,_,reg) in enumerate(ops) if op == 'NotFound']
                assert len(misses) == int(fetch), key
                if fetch:
                    (i,cursor,reg), = misses
                    assert cursor == by_root[2] and ops[i-1] == ('Column',by_root[6],1,reg), key
                r['scan'] = scan
                r['primaryFetch'] = fetch
                r['sort'] = sort
            if key.startswith('two_wr_'):
                root = 3 if key == 'two_wr_composite' else 10
                assert r['opens'].count(root) == (0 if key == 'two_wr_canonical' else 2), key
                if key != 'two_wr_canonical':
                    ops = [(bytes.fromhex(row[1]['utf8Hex']).decode(),
                            *(int(cell['value']) for cell in row[2:5])) for row in explain]
                    matched, fresh = [i for i,(op,_,page,_) in enumerate(ops) if op == 'OpenRead' and page == root]
                    assert ops[matched][1] != ops[fresh][1]
                    assert ('NullRow', ops[matched][1], 0, 0) in ops[matched:fresh]
                    if key == 'two_wr_composite':
                        entry, = [i for i in range(fresh,len(ops)) if ops[i][0] == 'Gosub']
                        position, = [i for i in range(fresh,entry) if ops[i][0] == 'NotFound']
                        identity, = [i for i in range(position+1,entry) if ops[i][0] == 'Found']
                        for op in (position, identity):
                            expected = [('Column', ops[fresh][1], field, ops[op][3]+field-1) for field in (1,2)]
                            # SQLite can put its Bloom Filter between identity loads and Found.
                            before = [ins for ins in ops[fresh:op] if ins[0] != 'Filter']
                            assert before[-2:] == expected, (enc, ops[fresh:entry], expected)
            if key.startswith('rowid_lhs_matched_'):
                check_matched_right(explain, key.endswith('_own_on'), key.endswith('_indexed_on'))
        report[enc][key] = r
        assert d.sqlite3_close(db) == 0
(folder/'native.json').write_text(json.dumps(report,indent=1)+'\n')
