#!/usr/bin/env python3
"""Pinned C API oracle for func.c initial-] class state (run before TS)."""
import ctypes as C
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[2]
lib = C.CDLL(sys.argv[1])
p = C.c_void_p
for name, args, result in (
    ('sqlite3_sourceid', [], C.c_char_p),
    ('sqlite3_open', [C.c_char_p, C.POINTER(p)], C.c_int),
    ('sqlite3_prepare_v2', [p, C.c_char_p, C.c_int, C.POINTER(p), p], C.c_int),
    ('sqlite3_step', [p], C.c_int),
    ('sqlite3_column_type', [p, C.c_int], C.c_int),
    ('sqlite3_column_int', [p, C.c_int], C.c_int),
    ('sqlite3_finalize', [p], C.c_int),
    ('sqlite3_close', [p], C.c_int),
):
    f = getattr(lib, name)
    f.argtypes, f.restype = args, result
assert lib.sqlite3_sourceid().decode() == json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
cases = json.loads((root/'test/conformance/cases/pattern-class-state.json').read_text())
def literal(value):
    return 'NULL' if value is None else "'" + value.replace("'", "''") + "'"
checks = 0
for encoding in ('UTF-8', 'UTF-16le', 'UTF-16be'):
    db = p()
    assert lib.sqlite3_open(b':memory:', C.byref(db)) == 0
    try:
        stmt = p()
        assert lib.sqlite3_prepare_v2(db, f"PRAGMA encoding='{encoding}'".encode(), -1, C.byref(stmt), None) == 0
        assert lib.sqlite3_step(stmt) == 101
        assert lib.sqlite3_finalize(stmt) == 0
        for pattern, value, expected in cases:
            for expression in (f'glob({literal(pattern)},{literal(value)})', f'{literal(value)} GLOB {literal(pattern)}'):
                stmt = p()
                assert lib.sqlite3_prepare_v2(db, ('SELECT '+expression).encode(), -1, C.byref(stmt), None) == 0
                try:
                    assert lib.sqlite3_step(stmt) == 100
                    assert lib.sqlite3_column_type(stmt, 0) == (5 if expected is None else 1), expression
                    if expected is not None:
                        assert lib.sqlite3_column_int(stmt, 0) == expected, expression
                    assert lib.sqlite3_step(stmt) == 101
                    checks += 1
                finally:
                    assert lib.sqlite3_finalize(stmt) == 0
    finally:
        assert lib.sqlite3_close(db) == 0
print(json.dumps({'outcome': 'pass', 'typedChecks': checks, 'encodings': 3}))
