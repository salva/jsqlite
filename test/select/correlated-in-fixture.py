"""Independent tiny IN-owner fixture; no imported corpus or stored views.
Usage: python3.12 -B correlated-in-fixture.py PINNED_LIBRARY OUTPUT_DIRECTORY
"""
import ctypes as C
import pathlib
import sys
lib = C.CDLL(sys.argv[1])
lib.sqlite3_sourceid.restype = C.c_char_p
assert lib.sqlite3_sourceid() == b'2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc'
lib.sqlite3_open.argtypes = [C.c_char_p, C.POINTER(C.c_void_p)]
lib.sqlite3_exec.argtypes = [C.c_void_p, C.c_char_p, C.c_void_p, C.c_void_p, C.c_void_p]
lib.sqlite3_close.argtypes = [C.c_void_p]
for encoding, pragma in [('utf8', 'UTF-8'), ('utf16le', 'UTF-16le'), ('utf16be', 'UTF-16be')]:
    path = pathlib.Path(sys.argv[2]) / f'new-in-{encoding}.db'
    assert not path.exists()
    db = C.c_void_p()
    assert lib.sqlite3_open(str(path).encode(), C.byref(db)) == 0
    try:
        sql = f"PRAGMA encoding='{pragma}'; CREATE TABLE outer_rows(a);INSERT INTO outer_rows VALUES(NULL),(1),(2),(3);CREATE TABLE rhs(v);INSERT INTO rhs VALUES(NULL),(2),(2.5),('x'),(x'78');"
        assert lib.sqlite3_exec(db, sql.encode(), None, None, None) == 0
    finally:
        assert lib.sqlite3_close(db) == 0
