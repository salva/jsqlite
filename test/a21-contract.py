"""A21 contract reproducer: old unconditional promise must be absent.
Run with Python3 from the candidate root; --baseline accepts the original red text.
"""
from pathlib import Path
import sys
api = Path('docs/api.md').read_text()
vm = Path('src/internal/vdbe.ts').read_text()
mem = Path('src/internal/mem.ts').read_text()
index = Path('src/index.ts').read_text()
assert 'memFromPublic(value, this.#program.encoding)' in vm
assert 'limits: MemLimits = {}' in mem
assert 'limit !== undefined' in mem
assert 'Maximum bytes in one scalar result' in index
old = 'Byte limits account for both the complete source' in api
if '--baseline' in sys.argv:
    assert old, 'baseline no longer reproduces original promise'
    print('RED confirmed: unconditional binding-limit promise with no caller limit')
else:
    assert not old, 'A21: unspecified binding-limit promise still present'
    assert '**no configurable byte ceiling**' in api
    assert 'do not bound binding allocation' in api
    print('PASS: explicit binding-budget boundary; result-only cap unchanged')
