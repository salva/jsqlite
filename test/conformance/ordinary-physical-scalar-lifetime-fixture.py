"""Recreate T-R's Review103 special.sql in all three database encodings."""
import ctypes as C
from pathlib import Path
import sys

lib = C.CDLL(sys.argv[1])
lib.sqlite3_sourceid.restype = C.c_char_p
assert lib.sqlite3_sourceid() == b'2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
lib.sqlite3_open.argtypes = [C.c_char_p, C.POINTER(C.c_void_p)]
lib.sqlite3_exec.argtypes = [C.c_void_p, C.c_char_p, C.c_void_p, C.c_void_p, C.c_void_p]
lib.sqlite3_close.argtypes = [C.c_void_p]

for encoding in ['UTF-8', 'UTF-16le', 'UTF-16be']:
    path = Path(sys.argv[2]) / (encoding + '.db')
    assert not path.exists()
    db = C.c_void_p()
    assert lib.sqlite3_open(str(path).encode(), C.byref(db)) == 0
    try:
        sql = f"""PRAGMA encoding='{encoding}';
        CREATE TABLE outer_t(i INTEGER PRIMARY KEY); INSERT INTO outer_t VALUES(1),(2),(3);
        CREATE TABLE t(i INTEGER PRIMARY KEY, a INTEGER, b INTEGER); CREATE INDEX ta ON t(a); CREATE INDEX tb ON t(b);
        WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1000) INSERT INTO t SELECT i,i%67,i%71 FROM n;
        ANALYZE;"""
        assert lib.sqlite3_exec(db, sql.encode(), None, None, None) == 0
    finally:
        assert lib.sqlite3_close(db) == 0
