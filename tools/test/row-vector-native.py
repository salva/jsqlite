#!/usr/bin/env python3
"""Development-only vector recapture. Never regenerate fixtures in the checkout."""
import ctypes
import hashlib
import json
import pathlib
import shutil
import subprocess
import sys

ENCODINGS = ('utf8', 'utf16le', 'utf16be')
OUTPUTS = ('native.json', 'packed-membership-native.json', 'packed-errors-native.json',
           'case-predicate-native.json', 'where-predicate-native.json', 'receipt.json',
           *(f'capture-root/test/fixtures/row-vector/pairs-{e}.db' for e in ENCODINGS))


def capture(script, library, root, *args):
    result = subprocess.run([sys.executable, '-I', '-B', str(script), str(library), *args],
                            cwd=root, capture_output=True)
    sys.stderr.buffer.write(result.stderr)
    result.check_returncode()
    return json.loads(result.stdout)


def main():
    library = pathlib.Path(sys.argv[1]).resolve()
    output = pathlib.Path(sys.argv[2]).resolve()
    source = pathlib.Path.cwd()
    pin = json.loads((source/'reference/sqlite/manifest.json').read_text())
    lib = ctypes.CDLL(str(library))
    for field in ('sqlite3_sourceid', 'sqlite3_libversion'):
        getattr(lib, field).restype = ctypes.c_char_p
    assert lib.sqlite3_sourceid().decode() == pin['sqliteSourceId']
    assert lib.sqlite3_libversion().decode() == pin['version']
    # Refuse reuse: capture.py intentionally unlinks its output DBs.
    output.mkdir(parents=True, exist_ok=False)
    root = output/'capture-root'
    vector = pathlib.Path('test/conformance/row-vector')
    for file in sorted((source/vector).iterdir()):
        if file.suffix in ('.json', '.py'):
            target = root/vector/file.name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(file, target)
    manifest = json.loads((source/'test/fixtures/row-vector/manifest.json').read_text())
    assert manifest['sourceId'] == pin['sqliteSourceId']
    results = {}
    for script, name in (('capture.py', 'native.json'),
                         ('capture-packed-membership.py', 'packed-membership-native.json'),
                         ('capture-packed-errors.py', 'packed-errors-native.json')):
        actual = capture(root/vector/script, library, root)
        expected = json.loads((source/vector/name).read_text())
        # Preserve both executable identities in receipt; only this provenance
        # field is excluded from semantic equality (not fixture/query hashes).
        if name == 'packed-errors-native.json':
            expected_library = expected['librarySha256']
            assert actual['librarySha256'] == hashlib.sha256(library.read_bytes()).hexdigest()
            assert {k:v for k,v in actual.items() if k != 'librarySha256'} == {
                k:v for k,v in expected.items() if k != 'librarySha256'}, name
        else:
            assert actual == expected, name
        (output/name).write_text(json.dumps(actual, indent=2)+'\n')
        results[name] = 'equal except recorded library provenance' if name.startswith('packed-errors') else 'equal'
    for file in manifest['files']:
        assert hashlib.sha256((root/'test/fixtures/row-vector'/file['path']).read_bytes()).hexdigest() == file['sha256'], file['path']
    # These recipes share the vector C API but create neighbor DBs. Keep each
    # recipe's mutation in this owned capture root, never the source checkout.
    for stem in ('case-predicate', 'where-predicate'):
        actual = capture(source/f'docs/research/{stem}-native.py', library, root, str(root))
        expected = json.loads((source/vector/f'{stem}-native.json').read_text())
        assert actual['sourceId'] == expected['sourceId'] == pin['sqliteSourceId']
        assert actual['credit'] == expected['credit'] == 0
        for encoding in ENCODINGS:
            assert [{'id':c['id'], 'native':c['native']} for c in actual['encodings'][encoding]['cases']] == expected['cases'], (stem, encoding)
        name = stem+'-native.json'
        (output/name).write_text(json.dumps(actual, indent=2)+'\n')
        results[name] = 'all three encodings equal compact golden'
    (output/'receipt.json').write_text(json.dumps(dict(sourceId=pin['sqliteSourceId'],
        librarySha256=hashlib.sha256(library.read_bytes()).hexdigest(),
        retainedErrorsLibrarySha256=expected_library, comparisons=results), indent=2)+'\n')
    assert all((output/name).is_file() for name in OUTPUTS)


if __name__ == '__main__':
    main()
