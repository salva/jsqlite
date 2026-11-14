"""Read-only G42/archive/import bridge verifier; optional exclusive patch export."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tarfile

BASE = '60c8478831307cd962700d7681ae6b8b9f4ff2b8'
CANDIDATE = '5a9544e3b34bfc7d66d31264ff153c69f19c903e'
ARCHIVE_SHA = '23c9ce88e8f5979fdbcc5cfcb19d9a61a8d1203baaceb5e1d176702055ec2477'
PATCH_SHA = 'ccac8f30e2f28ec61a042ce25762218e42927d209db7fbb1e326853671ccbf66'
HARNESS_SHA = '9d2f215c3a98fe3e0be06ea1677f24a683ab73f998a9e8b9e65f2c5846b0bd44'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def compare_projection(archive, base):
    shared = archive.keys() & base.keys()
    require(len(shared) == 2825, 'shared membership drift')
    require(all(archive[p] == base[p] for p in shared), 'shared preimage drift')
    require(base.keys() - archive.keys() == {'a15-red.mjs'}, 'import-only drift')
    require(base['a15-red.mjs'] == ('100644', 1103, HARNESS_SHA), 'harness drift')
    omitted = archive.keys() - base.keys()
    refs = {p for p in omitted if p.startswith('reference/')}
    logs = {p for p in omitted if p.endswith('.log') and p not in refs}
    require(len(refs) == 2209 and len(logs) == 551 and refs | logs == omitted,
            'archive-only projection drift')
    return omitted


def verify(archive_path, manifest_path, repo):
    require(digest(Path(archive_path).read_bytes()) == ARCHIVE_SHA, 'archive hash drift')
    archive = {}
    with tarfile.open(archive_path) as tar:
        for member in tar:
            if member.isdir():
                continue
            require(member.isfile(), 'unexpected nonregular archive member')
            name = member.name.removeprefix('./')
            require(name not in archive, 'duplicate archive member')
            data = tar.extractfile(member).read()
            mode = '100755' if member.mode & 0o111 else '100644'
            archive[name] = (mode, len(data), digest(data))
    manifest = {}
    for line in Path(manifest_path).read_text().splitlines():
        row = json.loads(line)
        require(row['path'] not in manifest, 'duplicate manifest member')
        manifest[row['path']] = (row['mode'], row['bytes'], row['sha256'])
    require(archive == manifest, 'full G42 manifest/archive mismatch')

    def git(*args):
        return subprocess.check_output(['git', '-C', str(repo), *args])

    def inventory(revision):
        result = {}
        for entry in git('ls-tree', '-rz', revision).split(b'\0'):
            if not entry:
                continue
            description, path = entry.split(b'\t')
            mode, kind, oid = description.split()
            require(kind == b'blob', 'unexpected Git member kind')
            data = git('cat-file', 'blob', oid.decode())
            result[path.decode()] = (mode.decode(), len(data), digest(data))
        return result

    base, candidate = inventory(BASE), inventory(CANDIDATE)
    omitted = compare_projection(archive, base)
    patch = git('diff', '--binary', BASE, CANDIDATE)
    require(digest(patch) == PATCH_SHA, 'reviewed patch drift')
    changed = {p for p in base.keys() | candidate.keys() if base.get(p) != candidate.get(p)}
    require(len(changed) == 18, 'reviewed changed membership drift')
    require(not changed & omitted and 'a15-red.mjs' not in changed, 'projection leaked into delta')
    integrated = dict(archive)
    for path in changed:
        require(archive.get(path) == base.get(path), 'changed G42 preimage mismatch: ' + path)
        if path in candidate:
            integrated[path] = candidate[path]
        else:
            del integrated[path]
    require(all(integrated[p] == archive[p] for p in omitted), 'omitted member changed')
    require(all(integrated.get(p) == candidate.get(p) for p in changed), 'postimage drift')
    print(json.dumps(dict(archiveMembers=len(archive), sharedMembers=2825,
                          retainedArchiveOnly=len(omitted), excludedImportHarness='a15-red.mjs',
                          changedPaths=sorted(changed), patchSha256=digest(patch),
                          expectedIntegratedMembers=len(integrated)), sort_keys=True))
    return patch


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--archive', required=True)
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--repo', type=Path, default=Path('.'))
    parser.add_argument('--patch-out', type=Path)
    args = parser.parse_args()
    patch = verify(args.archive, args.manifest, args.repo)
    if args.patch_out:
        with args.patch_out.open('xb') as output:
            output.write(patch)
