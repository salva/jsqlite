#!/usr/bin/env python3
"""Retained G49 absence reproducer, plus complete finite report enrollment checks."""
import json
import pathlib
import re
import sys
b = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.')
a = b/'examples/browser'
bundles = list(a.rglob('expected.json'))
sql = [c['sql'] for p in bundles for s in json.loads(p.read_text()).get('scales',[json.loads(p.read_text())]) for c in s.get('cases',[])]
missing = [label for label,pat in [('HAVING',r'\bHAVING\b'),('EXISTS',r'\bEXISTS\s*\('),('WITH',r'\bWITH\b'),('indexed/scan',r'\bINDEXED\s+BY\b|\bNOT\s+INDEXED\b')] if not any(re.search(pat,q,re.I) for q in sql)]
if missing:
 sys.exit('RED G49: mandatory APPLICATION REPORT qualification absent (not an engine rejection or wrong-result finding): '+','.join(missing))
e = json.loads((a/'report/expected.json').read_text())
assert len(e['scales'])==6
for s in e['scales']:
 assert len(s['cases'])==7 and len(s['nativeErrors'])==2
 for c in s['cases']:
  assert len(c['runs'])==4
  assert all(set(m)=={'name','declaredType','database','table','origin'} for m in c['metadata'])
  assert c['runs'][0]==c['runs'][3]
assert "'report/expected.json'" in (a/'app.js').read_text()
for part in ['scale','run','cap','cancel','expected','actual']:
 assert f'id="report-{part}"' in (a/'index.html').read_text()
print('PASS original absence reproducer and report enrollment: six scales, full native rows/five metadata, prepared controls. Runtime tests are separate.')
