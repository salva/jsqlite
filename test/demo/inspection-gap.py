#!/usr/bin/env python3
"""Preserve original structural RED; runtime coverage lives in browser.test.mjs."""
import json
import pathlib
import sys
root = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.')
text = '\n'.join(p.read_text() for base in ['examples/browser','test/demo'] for p in (root/base).rglob('*') if p.is_file() and p.suffix in ['.js','.mjs','.json','.py','.html'])
modules = ['database_list','table_info','table_xinfo','index_list','index_info','index_xinfo','foreign_key_list']
assert all(m in text for m in modules), 'RED G47: integrated CATALOG/smoke lacks mandatory seven-module small/larger INSPECTION/INTERCHANGE app workload and all-encoding typed native expectations'
p = root/'examples/browser/inspection/expected.json'
assert p.is_file(), 'RED: missing independent inspection receipt'
e = json.loads(p.read_text())
assert {s['id'] for s in e['scales']} == {size+'-'+enc for size in ['small','larger'] for enc in ['UTF-8','UTF-16le','UTF-16be']}
for s in e['scales']:
 assert set(modules).issubset({c['id'] for c in s['cases']})
 assert all(len(c['metadata']) == len(c['runs'][0]['rows'][0]) for c in s['cases'])
print('PASS inspection structural reproducer; runtime/native independence remains separate')
