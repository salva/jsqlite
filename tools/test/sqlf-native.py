#!/usr/bin/env python3
"""Qualify original SQLF captures without modifying immutable packet inputs."""
import ctypes
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import sys

CONSUMERS = {
    'grouped': 'test/conformance/sqlf-0001-grouped.test.mjs',
    'window': 'test/conformance/sqlf0003-window-distinct.test.mjs',
}
# Original packet final-seed7 and final-seed42 byte identities, not TS output.
FIXTURES = {
    'grouped': dict(zip(('UTF-8.db', 'UTF-16le.db', 'UTF-16be.db'), (
        '5366f03fad85ff4c21ed30a0174e4376e1eb39e4c96a1d3af6c5342dac620b7a',
        '383053a23add83e3763f5919f258396f855cb5070cf4801e469ec8a80dd50337',
        '4de623fa5bd06c4a47e0faf6981c27a67bdeede4b11d650d93bef0be30814f0d'))),
    'window': dict(zip(('UTF-8.db', 'UTF-16le.db', 'UTF-16be.db'), (
        '3f64785a542fd82e3246d3fe69cdb4c9e7c08cc309cb5e00634b8e6e5afac2a6',
        '85c49946e00221d5f18e81614052d64dd3543a204232b4eb467845c48377f0c0',
        '39939b494607e581f2e1f33d3ac4884942971a90513bc7b4b97689588ae4cd47'))),
}
RECIPES = {
    'grouped': ('test/conformance/capture-sqlf-0001.py', 'docs/research/sqlf-0001-native.json'),
    'window': ('test/conformance/sqlf0003-window-distinct-native.py',
               'test/conformance/sqlf0003-window-distinct-native.json'),
}


def selected(files):
    return [kind for kind, consumer in CONSUMERS.items() if consumer in files]


def fixture_root(kind):
    if kind == 'grouped':
        return pathlib.Path('test/fixtures/sqlf-0001').resolve()
    return pathlib.Path(os.environ['SQLF0003_CORPUS']).resolve()


def inventory(kind):
    root = fixture_root(kind)
    # Only the exact consumed DB membership is admitted; no unconsumed corpus
    # reports or SQL text are treated as database dependencies.
    return {str(p): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.glob('*.db')) if p.is_file()}


def qualified_fixtures(kind):
    actual = inventory(kind)
    root = fixture_root(kind)
    assert actual == {str(root/name): digest for name, digest in FIXTURES[kind].items()}, \
        f'{kind}: original fixture membership/bytes mismatch'
    return actual


def outputs(kind):
    return ('capture.json', 'receipt.json', *(f'fixtures/{n}' for n in FIXTURES[kind]))


def main():
    kind, library, destination = sys.argv[1:]
    library, destination = pathlib.Path(library).resolve(), pathlib.Path(destination).resolve()
    pin = json.loads(pathlib.Path('reference/sqlite/manifest.json').read_text())
    lib = ctypes.CDLL(str(library))
    lib.sqlite3_sourceid.restype = lib.sqlite3_libversion.restype = ctypes.c_char_p
    assert lib.sqlite3_sourceid().decode() == pin['sqliteSourceId']
    assert lib.sqlite3_libversion().decode() == pin['version']
    originals = qualified_fixtures(kind)
    destination.mkdir(parents=True, exist_ok=False)
    fixtures = destination/'fixtures'
    fixtures.mkdir()
    for name in FIXTURES[kind]:
        shutil.copyfile(fixture_root(kind)/name, fixtures/name)
    # The grouped original recipe derives root from __file__ and uses writable
    # sqlite3_open. Run an unchanged copy against owned copies, never the packet.
    script, golden = RECIPES[kind]
    root = destination/'recipe-root'
    target = root/script
    target.parent.mkdir(parents=True)
    shutil.copyfile(script, target)
    pin_target = root/'reference/sqlite/manifest.json'
    pin_target.parent.mkdir(parents=True)
    shutil.copyfile('reference/sqlite/manifest.json', pin_target)
    if kind == 'grouped':
        target_fixtures = root/'test/fixtures/sqlf-0001'
        shutil.copytree(fixtures, target_fixtures)
        args = []
    else:
        args = [str(fixtures)]
    result = subprocess.run([sys.executable, '-I', '-B', str(target), str(library), *args],
                            capture_output=True)
    sys.stderr.buffer.write(result.stderr)
    result.check_returncode()
    actual = json.loads(result.stdout)
    assert actual == json.loads(pathlib.Path(golden).read_text()), f'{kind}: native golden mismatch'
    assert qualified_fixtures(kind) == originals
    assert all(hashlib.sha256((fixtures/n).read_bytes()).hexdigest() == h
               for n, h in FIXTURES[kind].items())
    if kind == 'grouped':
        assert all(hashlib.sha256((target_fixtures/n).read_bytes()).hexdigest() == h
                   for n, h in FIXTURES[kind].items())
    (destination/'capture.json').write_bytes(result.stdout)
    (destination/'receipt.json').write_text(json.dumps(dict(
        sourceId=pin['sqliteSourceId'], version=pin['version'],
        library=str(library), librarySha256=hashlib.sha256(library.read_bytes()).hexdigest(),
        recipe=script, recipeSha256=hashlib.sha256(pathlib.Path(script).read_bytes()).hexdigest(),
        golden=golden, goldenSha256=hashlib.sha256(pathlib.Path(golden).read_bytes()).hexdigest(),
        fixtures=originals, captureSha256=hashlib.sha256(result.stdout).hexdigest()), indent=2)+'\n')


if __name__ == '__main__':
    main()
