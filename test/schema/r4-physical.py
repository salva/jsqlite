"""Regenerate the tiny R4 table fixture with the authenticated pinned C4 library.
Usage: python3 .../r4-physical.py /absolute/owned/libsqlite3-oracle.so
"""
import ctypes, hashlib, sys
from pathlib import Path
library = Path(sys.argv[1]).resolve()
assert hashlib.sha256(library.read_bytes()).hexdigest() == 'f25939901729cede1f66585999ca74c7ae9be57e298b87a5485ea5558d60cbcf'
sqlite = ctypes.CDLL(str(library))
sqlite.sqlite3_open.argtypes = [ctypes.c_char_p, ctypes.POINTER(ctypes.c_void_p)]
sqlite.sqlite3_exec.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
sqlite.sqlite3_close.argtypes = [ctypes.c_void_p]
path = Path(__file__).with_name('r4-physical.db')
assert not path.exists(), 'Preserve the existing fixture; generate in a disposable copy'
db = ctypes.c_void_p()
assert sqlite.sqlite3_open(str(path).encode(), ctypes.byref(db)) == 0
try:
    sql = 'CREATE TABLE t(x DEFAULT (' + '+'.join(['1'] * 24) + '))'
    assert sqlite.sqlite3_exec(db, sql.encode(), None, None, None) == 0
finally:
    assert sqlite.sqlite3_close(db) == 0
