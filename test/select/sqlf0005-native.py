"""Recapture SQLF-0005: python3 -I -B test/select/sqlf0005-native.py /absolute/libsqlite3.so"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

here = Path(__file__).resolve().parent
case = json.loads((here / 'sqlf0005-case.json').read_text())
library = Path(sys.argv[1]).resolve()
assert hashlib.sha256(library.read_bytes()).hexdigest() == case['library_sha256']
fixture = here.parent / 'fixtures/sqlf0004'
members = json.loads((fixture / 'manifest.json').read_text())
cases = []
for member in members:
    file = fixture / member['path']
    assert hashlib.sha256(file.read_bytes()).hexdigest() == member['sha256']
    cases.append({'file': str(file), 'sql': case['sql']})
# Shared finite public-C capture asserts version/SourceID, read-only open,
# reset/finalize/close. It is never a runtime backend.
result = subprocess.run([sys.executable, '-I', '-B', str(here / 'sqlf0004-native.py'), str(library)],
                        input=json.dumps(cases), text=True, capture_output=True, timeout=80, check=True)
def bag(rows):
    counts = {}
    for row in rows:
        key = json.dumps(row, separators=(',', ':'), ensure_ascii=False)
        counts[key] = counts.get(key, 0) + 1
    return [{'row': json.loads(key), 'count': counts[key]} for key in sorted(counts)]
output = []
for member, captured in zip(members, json.loads(result.stdout), strict=True):
    assert bag(captured['rows']) == bag(captured['reset'])
    output.append({'encoding': member['path'][:-3], 'metadata': captured['metadata'],
                   'bag': bag(captured['rows']), 'reset': bag(captured['reset'])})
json.dump(output, sys.stdout, indent=2, ensure_ascii=False)
print()
