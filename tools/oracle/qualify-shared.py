#!/usr/bin/env python3
"""Fresh development-only shared build; never qualifies historical binaries.
Run under timeout -k 3s 180s. No install, cleanup, network or existing-output reuse.
"""
import ctypes as C
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def info(p):
    return {'path': str(p), 'bytes': p.stat().st_size, 'sha256': sha(p)}


def main():
    manifest = ROOT / 'reference/sqlite/manifest.json'
    pin = json.loads(manifest.read_text())
    archive = manifest.parent / pin['archive']
    raw = archive.read_bytes()
    assert len(raw) == pin['bytes'] and hashlib.sha256(raw).hexdigest() == pin['sha256']
    assert hashlib.sha3_256(raw).hexdigest() == pin['sha3_256']
    # Exclusive NEW directory, outside checkout; never rm/rmtree an old resource.
    work = pathlib.Path(tempfile.mkdtemp(prefix='card-c-b-cf06-shared-')).resolve()
    assert not work.is_relative_to(ROOT)
    print('NEW_OWNED_WORK=' + str(work), flush=True)
    receipt = {'schema': 'jsqlite-new-shared-build/1', 'status': 'incomplete',
               'work': str(work), 'manifest': info(manifest), 'archive': info(archive),
               'recipe': info(pathlib.Path(__file__)), 'commands': [], 'probes': {}}

    def save():
        (work / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')

    save()
    try:
        inventory = []
        with zipfile.ZipFile(archive) as z:
            for member in z.infolist():
                p = pathlib.PurePosixPath(member.filename)
                assert not p.is_absolute() and '..' not in p.parts
                assert p.parts[0] == 'sqlite-src-' + str(pin['versionNumber'])
                assert (member.external_attr >> 16) & 0o170000 != 0o120000
                if member.is_dir():
                    continue
                data = z.read(member)
                target = work / p
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open('xb') as f:
                    f.write(data)
                assert target.read_bytes() == data
                inventory.append({'path': member.filename, 'bytes': len(data),
                                  'sha256': hashlib.sha256(data).hexdigest()})
        inv = work / 'source-inventory.json'
        inv.write_text(json.dumps(inventory, indent=2) + '\n')
        receipt['extractedSource'] = info(inv)
        receipt['extractedSource']['members'] = len(inventory)
        source = work / ('sqlite-src-' + str(pin['versionNumber']))
        assert (source / 'VERSION').read_text().strip() == pin['version']
        assert (source / 'manifest.uuid').read_text().strip() == pin['fossilCheckin']
        for p in (source / 'autosetup').rglob('*'):
            if p.is_file():
                p.chmod(p.stat().st_mode | 0o100)
        cc = pathlib.Path(shutil.which('cc')).resolve(strict=True)
        make = pathlib.Path(shutil.which('make')).resolve(strict=True)
        shell = pathlib.Path(shutil.which('sh')).resolve(strict=True)
        receipt['compiler'] = info(cc)
        receipt['compiler']['version'] = subprocess.check_output([str(cc), '--version'], text=True)
        build = work / 'build'
        build.mkdir()
        flags = '-O2 -g -DSQLITE_ENABLE_COLUMN_METADATA -DSQLITE_ENABLE_MATH_FUNCTIONS'
        env = {'PATH': os.environ['PATH'], 'HOME': str(work), 'LC_ALL': 'C',
               'CC': str(cc), 'CFLAGS': flags}
        receipt['buildEnvironment'] = env

        def run(args):
            log = work / ('command-%02d.log' % len(receipt['commands']))
            entry = {'argv': args, 'cwd': str(build), 'log': str(log)}
            receipt['commands'].append(entry)
            save()
            with log.open('xb') as out:
                result = subprocess.run(args, cwd=build, env=env,
                                        stdout=out, stderr=subprocess.STDOUT)
            entry.update({'exitCode': result.returncode, 'logSha256': sha(log)})
            save()
            result.check_returncode()

        run([str(shell), str(source / 'configure'), '--disable-shared'])
        run([str(make), 'sqlite3.c', 'sqlite3.h', 'libsqlite3.a'])
        receipt['amalgamation'] = info(build / 'sqlite3.c')
        receipt['header'] = info(build / 'sqlite3.h')
        run([str(cc), '-std=c11', '-O2', '-g', '-fPIC', '-shared',
             '-DSQLITE_ENABLE_COLUMN_METADATA', '-DSQLITE_ENABLE_MATH_FUNCTIONS',
             'sqlite3.c', '-lm', '-o', 'libsqlite3-oracle.so'])
        library = build / 'libsqlite3-oracle.so'
        receipt['library'] = info(library)
        save()
        # Load only the NEW output of the recorded successful shared command.
        assert sha(library) == receipt['library']['sha256']
        d = C.CDLL(str(library))
        ptr = C.c_void_p

        def sig(name, args, result=C.c_int):
            fn = getattr(d, 'sqlite3_' + name)
            fn.argtypes, fn.restype = args, result

        for name in ['libversion', 'sourceid']:
            sig(name, [], C.c_char_p)
        sig('libversion_number', [])
        sig('compileoption_get', [C.c_int], C.c_char_p)
        sig('open', [C.c_char_p, C.POINTER(ptr)])
        sig('close', [ptr])
        sig('prepare_v2', [ptr, C.c_char_p, C.c_int, C.POINTER(ptr), ptr])
        sig('prepare16_v2', [ptr, ptr, C.c_int, C.POINTER(ptr), ptr])
        for name in ['step', 'reset', 'clear_bindings', 'finalize', 'column_count']:
            sig(name, [ptr])
        sig('bind_int64', [ptr, C.c_int, C.c_int64])
        sig('column_type', [ptr, C.c_int])
        sig('column_int64', [ptr, C.c_int], C.c_int64)
        sig('column_double', [ptr, C.c_int], C.c_double)
        for name in ['column_text', 'column_name', 'column_decltype',
                     'column_database_name', 'column_table_name', 'column_origin_name']:
            sig(name, [ptr, C.c_int], C.c_char_p)
        assert d.sqlite3_libversion() == b'3.53.4'
        assert d.sqlite3_libversion_number() == 3053004
        assert d.sqlite3_sourceid().decode() == pin['sqliteSourceId']
        options = []
        while True:
            option = d.sqlite3_compileoption_get(len(options))
            if option is None:
                break
            options.append(option.decode())
        assert {'ENABLE_COLUMN_METADATA', 'ENABLE_MATH_FUNCTIONS'} <= set(options)
        assert not {'OMIT_JSON', 'OMIT_UTF16', 'OMIT_FLOATING_POINT', 'OMIT_AUTORESET'} & set(options)
        receipt['sharedIdentity'] = {'version': d.sqlite3_libversion().decode(),
                                    'versionNumber': 3053004,
                                    'sourceId': d.sqlite3_sourceid().decode(), 'compileOptions': options}

        def prepare(db, sql):
            st = ptr()
            assert d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(st), None) == 0
            return st

        def execsql(db, sql):
            st = prepare(db, sql)
            try:
                assert d.sqlite3_step(st) == 101
            finally:
                assert d.sqlite3_finalize(st) == 0

        for encoding in ['UTF-8', 'UTF-16le', 'UTF-16be']:
            db = ptr()
            dbfile = work / (encoding + '.db')
            assert d.sqlite3_open(str(dbfile).encode(), C.byref(db)) == 0
            try:
                execsql(db, "PRAGMA encoding='%s'" % encoding)
                execsql(db, 'CREATE TABLE profile(i INTEGER,t TEXT)')
                execsql(db, "INSERT INTO profile VALUES(9223372036854775807,'é水')")
                st = prepare(db, 'PRAGMA encoding')
                assert d.sqlite3_step(st) == 100
                assert d.sqlite3_column_text(st, 0).decode() == encoding
                assert d.sqlite3_finalize(st) == 0
                st = prepare(db, 'SELECT i,t,sqrt(9),json(\'[1]\'),1.5 FROM profile')
                assert d.sqlite3_column_count(st) == 5
                metadata = [getattr(d, 'sqlite3_' + name)(st, 0).decode()
                            for name in ['column_name', 'column_decltype', 'column_database_name',
                                         'column_table_name', 'column_origin_name']]
                assert metadata == ['i', 'INTEGER', 'main', 'profile', 'i']
                assert d.sqlite3_step(st) == 100
                assert d.sqlite3_column_type(st, 0) == 1
                assert d.sqlite3_column_int64(st, 0) == 9223372036854775807
                assert d.sqlite3_column_text(st, 1).decode() == 'é水'
                assert d.sqlite3_column_double(st, 2) == 3.0
                assert d.sqlite3_column_text(st, 3) == b'[1]'
                assert d.sqlite3_column_type(st, 4) == 2
                assert d.sqlite3_column_double(st, 4) == 1.5
                assert d.sqlite3_step(st) == 101
                assert d.sqlite3_step(st) == 100  # actual autoreset after DONE
                assert d.sqlite3_reset(st) == 0
                assert d.sqlite3_finalize(st) == 0
                st = ptr()
                raw16 = C.create_string_buffer('SELECT ?1'.encode('utf-16') + b'\0\0')
                assert d.sqlite3_prepare16_v2(db, raw16, -1, C.byref(st), None) == 0
                assert d.sqlite3_bind_int64(st, 1, -9223372036854775808) == 0
                assert d.sqlite3_step(st) == 100
                assert d.sqlite3_column_int64(st, 0) == -9223372036854775808
                assert d.sqlite3_reset(st) == 0
                assert d.sqlite3_step(st) == 100
                assert d.sqlite3_column_int64(st, 0) == -9223372036854775808
                assert d.sqlite3_reset(st) == 0
                assert d.sqlite3_clear_bindings(st) == 0
                assert d.sqlite3_step(st) == 100
                assert d.sqlite3_column_type(st, 0) == 5
                assert d.sqlite3_finalize(st) == 0
            finally:
                assert d.sqlite3_close(db) == 0
            assert int.from_bytes(dbfile.read_bytes()[56:60], 'big') == {
                'UTF-8': 1, 'UTF-16le': 2, 'UTF-16be': 3}[encoding]
            receipt['probes'][encoding] = {'math': True, 'json': True, 'fiveMetadata': metadata,
                'float': True, 'prepare16': True, 'autoreset': True, 'int64ResetClear': True,
                'database': info(dbfile)}
        assert sha(library) == receipt['library']['sha256']
        receipt['status'] = 'qualified-new-development-artifact'
        save()
        print(json.dumps({'receipt': str(work / 'receipt.json'),
                          'receiptSha256': sha(work / 'receipt.json'),
                          'library': receipt['library'], 'status': receipt['status']}), flush=True)
    except BaseException as error:
        receipt['failure'] = repr(error)
        save()
        raise


if __name__ == '__main__':
    main()
