#!/usr/bin/env python3
"""Development-only, logical copy and native controls for the exact G95 Chinook."""
import ctypes as C
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import sys

INPUT = '7651ba378ac2fcd0dfc3c66fb101f7a7eed3ba39a612ec642b96e20702061f15'
ROOT = Path(__file__).resolve().parents[2]
VARIANTS = [('utf8', 'UTF-8', 1), ('utf16le', 'UTF-16le', 2), ('utf16be', 'UTF-16be', 3)]
SCHEMA = 'SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


class Native:
    def __init__(self, path):
        lib = C.CDLL(str(path))
        p, i, s = C.c_void_p, C.c_int, C.c_char_p
        for name, args, result in [
            ('sourceid', [], s), ('libversion_number', [], i),
            ('compileoption_get', [i], s), ('errmsg', [p], s),
            ('open_v2', [s, C.POINTER(p), i, s], i), ('close', [p], i),
            ('prepare_v2', [p, s, i, C.POINTER(p), p], i), ('step', [p], i),
            ('finalize', [p], i), ('reset', [p], i),
            ('bind_value', [p, i, p], i), ('column_value', [p, i], p),
            ('column_count', [p], i), ('column_name', [p, i], s),
            ('column_type', [p, i], i), ('column_int64', [p, i], C.c_int64),
            ('column_double', [p, i], C.c_double), ('column_text', [p, i], p),
            ('column_blob', [p, i], p), ('column_bytes', [p, i], i),
        ]:
            fn = getattr(lib, 'sqlite3_' + name)
            fn.argtypes, fn.restype = args, result
            setattr(self, name, fn)

    def check(self, db, rc, expected=0):
        if rc != expected:
            raise RuntimeError(f'SQLite rc={rc}, expected {expected}: {self.errmsg(db).decode()}')

    @contextmanager
    def connect(self, path, flags):
        db = C.c_void_p()
        try:
            self.check(db, self.open_v2(os.fsencode(path), C.byref(db), flags, None))
            yield db
        finally:
            if db:
                self.check(db, self.close(db))

    @contextmanager
    def statement(self, db, sql):
        st = C.c_void_p()
        self.check(db, self.prepare_v2(db, sql.encode(), -1, C.byref(st), None))
        require(st.value is not None, 'empty SQL')
        try:
            yield st
        finally:
            self.finalize(st)  # do not replace a step diagnostic with its repeated error

    def rows(self, db, st):
        while (rc := self.step(st)) == 100:
            yield st
        self.check(db, rc, 101)

    def typed(self, st, i):
        typ = self.column_type(st, i)  # sample before any converting accessor
        if typ == 1:
            return typ, self.column_int64(st, i)
        if typ == 2:
            return typ, self.column_double(st, i).hex()
        if typ in (3, 4):
            ptr = (self.column_text if typ == 3 else self.column_blob)(st, i)
            data = C.string_at(ptr, self.column_bytes(st, i))
            return typ, data.decode() if typ == 3 else data.hex()
        require(typ == 5, 'unexpected SQLite storage class')
        return typ, None

    def query(self, db, sql):
        with self.statement(db, sql) as st:
            labels = [self.column_name(st, i).decode() for i in range(self.column_count(st))]
            return labels, [[self.typed(st, i) for i in range(len(labels))] for _ in self.rows(db, st)]

    def execute(self, db, sql):
        with self.statement(db, sql) as st:
            self.check(db, self.step(st), 101)

    def copy_table(self, src, dst, table):
        table = quote_ident(table)
        with self.statement(src, f'SELECT rowid,* FROM {table} ORDER BY rowid') as read:
            width = self.column_count(read)
            columns = ','.join(['rowid'] + [quote_ident(self.column_name(read, i).decode())
                                          for i in range(1, width)])
            params = ','.join('?' for _ in range(width))
            with self.statement(dst, f'INSERT INTO {table}({columns}) VALUES({params})') as write:
                for _ in self.rows(src, read):
                    for i in range(width):
                        self.check(dst, self.bind_value(write, i + 1, self.column_value(read, i)))
                    self.check(dst, self.step(write), 101)
                    self.check(dst, self.reset(write))


def quote_ident(name):
    return '"' + name.replace('"', '""') + '"'


def physical(path, encoding):
    data = path.read_bytes()
    require(data[:16] == b'SQLite format 3\0' and int.from_bytes(data[56:60], 'big') == encoding,
            f'{path.name}: wrong SQLite header or encoding (expected {encoding})')
    require(not any(Path(str(path) + s).exists() for s in ('-wal', '-shm', '-journal')),
            f'{path.name}: unexpected sidecar')
    return {'headerEncoding': encoding, 'bytes': len(data), 'sha256': sha(data)}


def plain(query):
    return [tuple(value for _, value in row) for row in query[1]]


def main(source, output, receipt_path, receipt_sha, library_sha, sql):
    source, output, receipt_path = (Path(p).resolve(strict=True) for p in (source, output, receipt_path))
    data = source.read_bytes()
    require(len(data) == 1007616 and sha(data) == INPUT, 'wrong Chinook input')
    # Expected digests come from the trusted fresh qualifier's terminal output,
    # not from the receipt being authenticated. Check both before CDLL.
    raw = receipt_path.read_bytes()
    require(sha(raw) == receipt_sha, 'wrong CF06 receipt digest')
    receipt = json.loads(raw)
    require(receipt['schema'] == 'jsqlite-new-shared-build/1' and
            receipt['status'] == 'qualified-new-development-artifact' and
            'failure' not in receipt, 'unqualified CF06 receipt')
    manifest_path = ROOT / 'reference/sqlite/manifest.json'
    manifest = json.loads(manifest_path.read_text())
    for key, path in [('manifest', manifest_path),
                      ('archive', manifest_path.parent / manifest['archive']),
                      ('recipe', ROOT / 'tools/oracle/qualify-shared.py')]:
        require(receipt[key]['sha256'] == sha(path.read_bytes()), f'wrong CF06 {key} identity')
    work = Path(receipt['work']).resolve(strict=True)
    library = Path(receipt['library']['path']).resolve(strict=True)
    require(library == work / 'build/libsqlite3-oracle.so', 'wrong CF06 build output path')
    library_bytes = library.read_bytes()
    require(len(library_bytes) == receipt['library']['bytes'] and
            receipt['library']['sha256'] == library_sha == sha(library_bytes),
            'wrong CF06 library digest')
    require(not any(output.iterdir()), 'fixture output must be an empty owned directory')
    physical(source, 1)
    native = Native(library)
    source_id = native.sourceid().decode()
    require(source_id == manifest['sqliteSourceId'] == receipt['sharedIdentity']['sourceId']
            and native.libversion_number() == 3053004, 'wrong native identity')
    options = []
    while (option := native.compileoption_get(len(options))) is not None:
        options.append(option.decode())
    require(options == receipt['sharedIdentity']['compileOptions'], 'wrong native compile options')

    with native.connect(source, 1) as db:  # SQLITE_OPEN_READONLY
        schema = native.query(db, SCHEMA)
        objects = plain(schema)
        tables = [name for kind, name, _, _ in objects if kind == 'table']
        require({'Album', 'Track'} <= set(tables) and not any(t.startswith('sqlite_') for t in tables),
                'unexpected Chinook table inventory')
        for stem, enc, _ in VARIANTS[1:]:
            path = output / (stem + '.sqlite')
            with native.connect(path, 6) as dst:  # SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE
                native.execute(dst, f"PRAGMA encoding='{enc}'")
                native.execute(dst, 'BEGIN')
                for kind, name, _, ddl in objects:
                    if kind == 'table':
                        native.execute(dst, ddl)
                        native.copy_table(db, dst, name)
                for kind, _, _, ddl in objects:
                    if kind != 'table' and ddl is not None:
                        native.execute(dst, ddl)
                native.execute(dst, 'COMMIT')
            path.chmod(0o444)

        report = {'sourceId': source_id, 'receiptSha256': receipt_sha, 'librarySha256': library_sha,
                  'sql': sql, 'fixtures': {}}
        for stem, enc, code in VARIANTS:
            path = source if code == 1 else output / (stem + '.sqlite')
            info = physical(path, code)
            with native.connect(path, 1) as candidate:
                require(plain(native.query(candidate, 'PRAGMA encoding')) == [(enc,)], 'encoding pragma disagrees')
                require(plain(native.query(candidate, 'PRAGMA integrity_check')) == [('ok',)], 'integrity failure')
                require(native.query(candidate, SCHEMA) == schema, 'schema mismatch')
                info['tableRows'] = {}
                for table in tables:
                    select = f'SELECT rowid,* FROM {quote_ident(table)} ORDER BY rowid'
                    reference = native.query(db, select)
                    require(native.query(candidate, select) == reference, f'typed row mismatch: {table}')
                    info['tableRows'][table] = len(reference[1])
                labels, rows = native.query(candidate, sql)
                require(labels == ['Title', 'n'] and rows == [
                    [(3, 'Greatest Hits'), (1, 57)], [(3, 'Minha Historia'), (1, 34)],
                    [(3, 'Unplugged'), (1, 30)]], 'unexpected native CTE labels/typed rows')
                counts = [r[0] for r in plain(native.query(candidate,
                    'SELECT count(*) FROM Track GROUP BY AlbumId ORDER BY count(*) DESC LIMIT 4'))]
                require(counts[:3] == [57, 34, 30] and len(counts) == 4 and counts[2] > counts[3],
                        'tie in ordering or at LIMIT cutoff')
                require(native.query(candidate, 'SELECT 1')[1] == [[(1, 1)]], 'native reuse failed')
                info.update(labels=labels, typedRows=rows, topFourCounts=counts)
            report['fixtures'][stem] = info
    require(sha(source.read_bytes()) == INPUT, 'original changed')
    print(json.dumps(report, ensure_ascii=False, sort_keys=True))


if __name__ == '__main__':
    main(*sys.argv[1:])
