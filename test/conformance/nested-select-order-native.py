"""Capture the nested SELECT public contract with the pinned native library."""
import ctypes as C
import hashlib
import importlib.util
import json
from pathlib import Path
import os
import subprocess
import sys

spec = importlib.util.spec_from_file_location('capture', Path(__file__).with_name('capture-index-planner.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
lib = Path(sys.argv[1])
d = m.load(str(lib))
manifest = json.loads(Path('reference/sqlite/manifest.json').read_text())
assert d.sqlite3_libversion_number() == 3053004
assert d.sqlite3_sourceid().decode() == manifest['sqliteSourceId']
d.sqlite3_compileoption_used.argtypes = [C.c_char_p]
assert all(d.sqlite3_compileoption_used(o) for o in (b'ENABLE_COLUMN_METADATA', b'ENABLE_MATH_FUNCTIONS'))
print('loaded', d.sqlite3_libversion_number(), d.sqlite3_sourceid().decode(), hashlib.sha256(lib.read_bytes()).hexdigest())
for name in ['name', 'decltype', 'database_name', 'table_name', 'origin_name']:
    f = getattr(d, 'sqlite3_column_' + name)
    f.argtypes = [C.c_void_p, C.c_int]
    f.restype = C.c_char_p
d.sqlite3_errmsg.argtypes = [C.c_void_p]
d.sqlite3_errmsg.restype = C.c_char_p
d.sqlite3_extended_errcode.argtypes = [C.c_void_p]
d.sqlite3_db_readonly.argtypes = [C.c_void_p, C.c_char_p]
query_env = {name: value for name, value in os.environ.items() if name not in ('NESTED_ORDER_NATIVE', 'NESTED_BINDING_NATIVE', 'NESTED_SLOT_NATIVE', 'NESTED_VIEW_NATIVE')}
views = '--views' in sys.argv[3:]
slots = '--slots' in sys.argv[3:]
binding = views or slots or '--binding' in sys.argv[3:]
export = 'retainedViewQueries' if views else 'retainedSlotQueries' if slots else 'bindingQueries' if binding else 'queries'
queries = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import {{{export}}} from './test/conformance/nested-select-order.test.mjs'; console.log(JSON.stringify({export}))"], text=True, env=query_env))
root = Path(os.environ.get('NESTED_FIXTURE_ROOT', 'test/fixtures'))
selector = json.loads((root/'CURRENT.json').read_text())
assert selector == {'generationId':'g-fee22cf861600cad6529c65e4a6561aeedca2a0405e64643575b7752aa9d2fd0','semanticCatalogSha256':'f7cc9e0def442228322fd5ed2b2efc8dcf965c2e7920cb638bb57810d2ae369c'}
images = []
if binding:
    fixtures = [('UTF-8','subquery-utf8',12288,1,'8bd51f684d531f99f7869ea5d9dd3d1f99488c24887055137f2dfe8f399a873c'),
                ('UTF-16le','subquery-utf16le',12288,2,'0306bf9b00c44a780b34334ed9cf800f252df989fdc95a87b89ff6ad416aed45'),
                ('UTF-16be','subquery-utf16be',12288,3,'c505412f30f61df28a9a7f3a52d53a107b9b11497216c6d6c3ab6c490836dad2')]
else:
    fixtures = [('UTF-8','storage-p4096',176128,1,'3cdc53b8de52dc3f0ca055d2b87f7c318df4cd58fe61cd6393c610d9132ff0ec'),
                ('UTF-16le','storage-p4096-utf16le',258048,2,'731d139a92d34b8909a5a6418b028ab4f7d9ca114d6d55e44d5dbf66d4bffb3e'),
                ('UTF-16be','storage-p4096-utf16be',258048,3,'d48f65788e111855730ab4b8fa36e18a3f19ba4762d4da654bd16896ad65e56d')]
for encoding, stem, size, tag, digest in fixtures:
    p = root/'generations'/selector['generationId']/'generated'/f'{stem}.db'
    b = p.read_bytes()
    sidecars = [Path(str(p)+ext) for ext in ('-wal','-shm','-journal')]
    assert len(b) == size and hashlib.sha256(b).hexdigest() == digest and int.from_bytes(b[56:60],'big') == tag
    assert not any(f.exists() for f in sidecars)
    db = C.c_void_p()
    assert d.sqlite3_open_v2(str(p).encode(), C.byref(db), 1, None) == 0
    assert d.sqlite3_db_readonly(db, b'main') == 1
    if not binding:
        assert m.query(d, db, "SELECT count(*) FROM sqlite_schema WHERE type='view'")[0] == [[{'type':'integer','value':'0'}]]
    cases = []
    for q in queries:
        st = C.c_void_p()
        rc = d.sqlite3_prepare_v2(db, q.encode(), -1, C.byref(st), None)
        a = {'sql':q,'prepare':rc,'extended':d.sqlite3_extended_errcode(db)}
        if rc:
            assert not st
            a['error'] = d.sqlite3_errmsg(db).decode()
            assert m.query(d, db, 'SELECT 99')[0] == [[{'type':'integer','value':'99'}]]
        else:
            assert st and a['extended'] == 0
            width = d.sqlite3_column_count(st)
            fields = ('name','decltype','database_name','table_name','origin_name')
            a['metadata'] = [dict(zip(('name','declaredType','database','table','origin'), [v.decode() if (v := getattr(d,'sqlite3_column_'+f)(st,i)) is not None else None for f in fields])) for i in range(width)]
            a['runs'] = []
            for _ in range(2):
                rows = []
                while (rc := d.sqlite3_step(st)) == 100:
                    rows.append([m.cell(d,st,i) for i in range(width)])
                assert rc == 101, (encoding,q,rc)
                a['runs'].append(rows)
                assert d.sqlite3_reset(st) == 0
            assert d.sqlite3_finalize(st) == 0
        cases.append(a)
    assert d.sqlite3_close(db) == 0
    assert p.read_bytes() == b and not any(f.exists() for f in sidecars)
    print(encoding, 'read-only, unchanged' if binding else 'read-only, view-free, unchanged', len(cases), 'cases')
    images.append({'encoding':encoding,'file':str(p),'cases':cases})
Path(sys.argv[2]).write_text(json.dumps(images))
