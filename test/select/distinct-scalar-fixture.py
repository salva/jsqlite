"""Finite DISTINCT equality fixture, derived from the independent tiny fixture.
No corpus, stored views or historical witness reconstruction.
"""
import ctypes as C
import pathlib
import runpy
import sys
runpy.run_path(str(pathlib.Path(__file__).with_name('correlated-in-fixture.py')))
lib = C.CDLL(sys.argv[1])
lib.sqlite3_open.argtypes = [C.c_char_p, C.POINTER(C.c_void_p)]
lib.sqlite3_exec.argtypes = [C.c_void_p, C.c_char_p, C.c_void_p, C.c_void_p, C.c_void_p]
lib.sqlite3_close.argtypes = [C.c_void_p]
for encoding in ['utf8', 'utf16le', 'utf16be']:
    db = C.c_void_p()
    assert lib.sqlite3_open(str(pathlib.Path(sys.argv[2]) / f'new-in-{encoding}.db').encode(), C.byref(db)) == 0
    try:
        assert lib.sqlite3_exec(db, b"INSERT INTO rhs VALUES(NULL),(2),(2.0),('X'),(x'78');", None, None, None) == 0
    finally:
        assert lib.sqlite3_close(db) == 0
