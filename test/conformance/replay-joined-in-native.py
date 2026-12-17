#!/usr/bin/env python3
"""Read-only replay of the supplemental joined-IN contract (not frozen credit)."""
import argparse
import ctypes as C
import hashlib
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
loader = importlib.util.spec_from_file_location('index_capture', HERE / 'capture-index-planner.py')
index = importlib.util.module_from_spec(loader)
loader.loader.exec_module(index)


def replay(d, db, contract, case, metadata_functions):
    sql = contract['sql'].format(hint=case['hint'], column=case['column'])
    plan = index.explain(d, db, 'EXPLAIN QUERY PLAN ', sql, ())
    assert plan == case['nativeEqp'], (case['id'], plan)
    st = C.c_void_p()
    assert d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(st), None) == index.OK, sql
    try:
        for phase in ('fresh', 'reset'):
            if phase == 'reset':
                assert d.sqlite3_reset(st) == index.OK
            assert d.sqlite3_column_count(st) == 2
            metadata = [{key: func(st, i).decode() for key, func in metadata_functions.items()}
                        for i in range(2)]
            assert metadata == contract['columnMetadata'], (case['id'], phase, metadata)
            rows = []
            while (rc := d.sqlite3_step(st)) == index.ROW:
                rows.append([index.cell(d, st, i) for i in range(2)])
            expected = [[{'type': 'integer', 'value': value} for value in row]
                        for row in case['integerRows']]
            assert (rc, rows) == (index.DONE, expected), (case['id'], phase, rc, rows)
    finally:
        assert d.sqlite3_finalize(st) == index.OK
    print(f"{case['id']}: {plan}; {case['integerRows']}; {metadata}; fresh/reset DONE")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--library', required=True, help='Pinned SQLite built with SQLITE_ENABLE_COLUMN_METADATA')
    args = parser.parse_args()
    spec = json.loads((HERE / 'cases/stage3-advanced-index.spec.json').read_text())
    capture = json.loads((HERE / 'cases/stage3-advanced-index.json').read_text())
    manifest = json.loads((ROOT / spec['source']['manifest']).read_text())
    d = index.load(args.library)
    assert (d.sqlite3_libversion().decode(), d.sqlite3_sourceid().decode()) == (
        manifest['version'], manifest['sqliteSourceId'])
    print(d.sqlite3_sourceid().decode())
    metadata_functions = {}
    for key, suffix in [('name', 'name'), ('declaredType', 'decltype'), ('database', 'database_name'),
                        ('table', 'table_name'), ('origin', 'origin_name')]:
        func = getattr(d, 'sqlite3_column_' + suffix)
        func.argtypes = [C.c_void_p, C.c_int]
        func.restype = C.c_char_p
        metadata_functions[key] = func
    contract = spec['joinedInCompanion']
    for variant in capture['variants']:
        fixture = variant['fixture']
        path = ROOT / fixture['path']
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        assert digest == fixture['sha256'], path
        print(variant['id'], digest)
        db = C.c_void_p()
        assert d.sqlite3_open_v2(str(path).encode(), C.byref(db), index.SQLITE_OPEN_READONLY, None) == index.OK
        try:
            for case in contract['cases']:
                replay(d, db, contract, case, metadata_functions)
        finally:
            assert d.sqlite3_close(db) == index.OK


if __name__ == '__main__':
    main()
