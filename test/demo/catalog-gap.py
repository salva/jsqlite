#!/usr/bin/env python3
"""Focused structural acceptance-gap reproducer (runtime checks remain separate)."""
import json,pathlib,sys
r=pathlib.Path(sys.argv[1]);smoke=json.loads((r/'examples/browser/expected.json').read_text())
p=r/'examples/browser/catalog/expected.json'
assert p.exists(), 'RED: exact G46 demo expectations contain albums/types smoke only, no mandatory small/larger CATALOG batch'
x=json.loads(p.read_text());assert {s['id'] for s in x['scales']}=={'small','larger'}
for s in x['scales']:
 assert s['albumRows']>20 and s['trackRows']>200
 assert {c['id'] for c in s['cases']}=={'browse','summary','duplicates'}
 for c in s['cases']:
  assert len(c['metadata']) and all(set(m)=={'name','declaredType','database','table','origin'} for m in c['metadata'])
 assert len(s['cases'][2]['runs'][0]['rows'])==2
assert 'reset-after-error' in (r/'examples/browser/catalog.js').read_text()
assert 'catalog-cancel' in (r/'test/demo/browser.test.mjs').read_text()
print('PASS structural CATALOG bundle; runtime/installed receipts still required separately')
