#!/usr/bin/env python3
"""Pinned public-C oracle for retained ID52 destination/lifecycle families.
Usage: python3 -B test/conformance/select-entry-offset-native.py LIBRARY
"""
import ctypes as C
import importlib.util
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('capture', root/'test/conformance/capture-relational-working-state.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
d = m.load(sys.argv[1])
assert d.sqlite3_sourceid().decode() == json.loads((root/'reference/sqlite/manifest.json').read_text())['sqliteSourceId']
d.sqlite3_bind_double.argtypes = [C.c_void_p, C.c_int, C.c_double]
d.sqlite3_bind_null.argtypes = [C.c_void_p, C.c_int]
d.sqlite3_bind_text.argtypes = [C.c_void_p, C.c_int, C.c_char_p, C.c_int, C.c_void_p]
d.sqlite3_bind_int64.argtypes = [C.c_void_p, C.c_int, C.c_int64]
generation = json.loads((root/'test/fixtures/CURRENT.json').read_text())['generationId']
count = 0
json_executions = 0

def check_cases(db, sql, cases):
    """Retained ID52 cases: one prepare, two reset/rebind cycles."""
    global json_executions
    st = C.c_void_p()
    assert d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(st), None) == 0
    try:
        for cycle in range(2):
            for bindings, expected in cases:
                for i, value in enumerate(bindings, 1):
                    if value is None:
                        rc = d.sqlite3_bind_null(st, i)
                    elif isinstance(value, int):
                        rc = d.sqlite3_bind_int64(st, i, value)
                    elif isinstance(value, float):
                        rc = d.sqlite3_bind_double(st, i, value)
                    else:
                        rc = d.sqlite3_bind_text(st, i, value.encode(), -1, C.c_void_p(-1))
                    assert rc == 0
                if isinstance(expected, str):
                    assert d.sqlite3_step(st) == 1
                    assert d.sqlite3_errmsg(db).decode() == expected
                    assert d.sqlite3_reset(st) == 1
                else:
                    for row in expected:
                        assert d.sqlite3_step(st) == 100
                        cells = [v if isinstance(v, dict) else {'type': 'null'} if v is None else {'type': 'integer', 'value': str(v)} for v in row]
                        assert [m.cell(d, st, i) for i in range(d.sqlite3_column_count(st))] == cells
                    assert d.sqlite3_step(st) == 101
                    assert d.sqlite3_reset(st) == 0
                json_executions += 1
    finally:
        assert d.sqlite3_finalize(st) == 0

for encoding in ['utf8', 'utf16le', 'utf16be']:
    db = C.c_void_p()
    path = root/'test/fixtures/generations'/generation/'generated'/f'subquery-{encoding}.db'
    assert d.sqlite3_open(str(path).encode(), C.byref(db)) == 0
    try:
        for sql in ['SELECT EXISTS(SELECT missing LIMIT 0)', "SELECT EXISTS(SELECT json('broken') LIMIT missing)"]:
            failed = C.c_void_p()
            assert d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(failed), None) == 1
            assert not failed.value
            assert d.sqlite3_errmsg(db).decode() == 'no such column: missing'
        for limit, offset, expected in [(0, 0, 0), (1, 0, 1), (-1, 0, 1), (1, 1, 0)]:
            check_cases(db, f"SELECT EXISTS(SELECT json('broken') LIMIT {limit} OFFSET {offset}) AS hit", [([], [[expected]])])
        check_cases(db, "SELECT (SELECT ?1 LIMIT ?2 OFFSET ?3) AS value, EXISTS(SELECT json('broken') LIMIT ?2 OFFSET ?3) AS hit", [
            ([17, 1, 0], [[17, 1]]), ([23, 0, 0], [[None, 0]]),
            ([1.5, -2, 0], [[{'type': 'real', 'ieee754be': '3ff8000000000000'}, 1]]),
            (['hidden', 1, 1], [[None, 0]]),
            (['restored', 1, 0], [[{'type': 'text', 'utf8Hex': '726573746f726564'}, 1]])])
        for exists in [False, True]:
            sql = "SELECT EXISTS(SELECT json('broken') LIMIT 1 OFFSET ?1)" if exists else 'SELECT (SELECT 41 LIMIT 1 OFFSET ?1)'
            st = C.c_void_p()
            assert d.sqlite3_prepare_v2(db, sql.encode(), -1, C.byref(st), None) == 0
            try:
                for invalid in [1.5, 'not-an-integer', None]:
                    if invalid is None:
                        rc = d.sqlite3_bind_null(st, 1)
                    elif isinstance(invalid, float):
                        rc = d.sqlite3_bind_double(st, 1, invalid)
                    else:
                        rc = d.sqlite3_bind_text(st, 1, invalid.encode(), -1, C.c_void_p(-1))
                    assert rc == 0
                    assert d.sqlite3_step(st) == 20
                    assert d.sqlite3_errmsg(db).decode() == 'datatype mismatch'
                    assert d.sqlite3_reset(st) == 20
                    for offset in ['0', 1]:
                        rc = d.sqlite3_bind_text(st, 1, b'0', -1, C.c_void_p(-1)) if offset == '0' else d.sqlite3_bind_int64(st, 1, 1)
                        assert rc == 0
                        assert d.sqlite3_step(st) == 100
                        expected = {'type': 'integer', 'value': str(1 if exists else 41)} if offset == '0' else ({'type': 'integer', 'value': '0'} if exists else {'type': 'null'})
                        assert m.cell(d, st, 0) == expected
                        assert d.sqlite3_step(st) == 101
                        assert d.sqlite3_reset(st) == 0
                    count += 1
            finally:
                assert d.sqlite3_finalize(st) == 0
        check_cases(db, "SELECT (SELECT value FROM json_each(?1,?2)), EXISTS(SELECT json('broken') FROM json_each(?1,?2)), 7 IN (SELECT value FROM json_each(?1,?2))", [
            (['{"a":[7],"b":[null]}', root], [values]) for root, values in [
                ('$.a', [7, 1, 1]), ('$.missing', [None, 0, 0]),
                ('$.b', [None, 1, None]), (None, [None, 0, 0]), ('$.a', [7, 1, 1])]])
        input_json = '{"a":[7],"b":[8]}'
        check_cases(db, "SELECT EXISTS(SELECT json('broken') FROM json_each(?1,?2) WHERE json=?3 AND root=?4 AND value=?5)", [
            ([input_json, '$.a', other_json, other_root, value], [[expected]])
            for other_json, other_root, value, expected in [
                (input_json, '$.a', 7, 1), (input_json, '$.b', 8, 0),
                ('{"a":[7]}', '$.a', 7, 0), (input_json, '$.a', 8, 0),
                (input_json, None, 7, 0), (input_json, '$.a', 7, 1)]])
        presence_sql = "SELECT EXISTS(SELECT json('broken') FROM json_each(?1,?2))"
        check_cases(db, presence_sql, [
            (['broken', None], 'malformed JSON'), (['[7]', None], [[0]]), (['[7]', chr(36)], [[1]])])
        check_cases(db, presence_sql, [
            ([None, 'bad-root'], [[0]]), (['broken', 'bad-root'], 'malformed JSON'),
            (['[7]', 'bad-root'], "bad JSON path: 'bad-root'"), (['[7]', chr(36)], [[1]]),
            ([None, 'bad-root'], [[0]])])
        check_cases(db, "SELECT EXISTS(SELECT json('broken') FROM json_each(?1) LIMIT ?2 OFFSET ?3)", [
            (['broken', 0, 0], [[0]]), (['broken', 1, 100], 'malformed JSON'),
            (['[7]', 1, 1], [[0]]), (['[7]', 1, 0], [[1]]), (['broken', 0, 0], [[0]])])
        check_cases(db, "SELECT EXISTS(SELECT json('broken projection') FROM json_each(?1) WHERE json(value) = '7')", [
            ([value], expected) for value, expected in [
                ('["broken"]', 'malformed JSON'), ('[7]', [[1]]), ('[8]', [[0]]),
                ('[null]', [[0]]), ('[]', [[0]]), ('[7]', [[1]])]])
        check_cases(db, "SELECT o.a FROM t1 AS o WHERE EXISTS(SELECT json('broken projection') FROM json_each(?1) AS i WHERE i.value=o.a)", [
            (['[1,null,5]'], [[1], [5]]), (['[3,null,7]'], [[3], [7]]), (['[]'], [])])
    finally:
        assert d.sqlite3_close(db) == 0
print(f'{json_executions} JSON destination/residual/error/limit/predicate/correlated executions matched; finalize/close checked')
print(f'{count} error/reset/rebind sequences, {count*3} executions matched; finalize/close checked')
