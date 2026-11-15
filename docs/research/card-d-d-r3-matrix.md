# R3 storage boundary matrix (6dfdf037 candidate)

This is author evidence, not whole-R3 or independent acceptance. The development
capture reuses `test/conformance/capture-index-planner.py` ctypes load/query/cell
ownership against the authenticated SQLite 3.53.4 library. Run:

```
python3 docs/research/card-d-d-r3-capture.py --library QUALIFIED_LIBRARY --root "$PWD" --output docs/research/card-d-d-r3-native.json
node --test test/storage/r3-public-matrix.test.mjs
```

The JSON retains every workload/count and a SHA256 of every complete ordered typed
row stream (newline-delimited compact cell JSON). INTEGER decimal, REAL IEEE754be,
NULL, UTF-8 text bytes and BLOB bytes remain distinct. No rows or payload tails are
truncated. Fixture hashes bind inputs. This avoids committing duplicate full
large-payload results; source recipes and compact deterministic assertions remain.

Current ten fixtures cover eight page sizes and additional UTF-16le/be at4096.
Eight queries each cover forward/reverse table rows including complete overflow
TEXT/BLOB, index traversal and bounded range positioning, extreme signed rowids,
and physical schema. Each query repeats after reset and tests done stability;
finalize/connection close run in finally. Capture and public tests pass80 queries,
160 executions. This is **not** the full24-size/encoding cross-product.

Pinned C btreeInitPage validates page type/header/cell geometry; moveToRoot resets
position and handles empty roots; moveToChild bounds depth and obtains the child;
accessPayload checks current cell before local/overflow reads. Current TS page,
tableSeek/indexSeek/indexMove and payload are physical owners; public compiler/
VDBE consume them rather than this harness implementing an evaluator. Existing
btree-reader tests cover selected-path corruption/depth/cycles, off-path lazy
validation, movement/borrow invalidation and overflow cycle/count; prefix-seek
companions cover malformed packed-key cleanup. This targeted assessment is not a
branch-complete fidelity certification. Production algorithms were not changed.

Execution evidence and outstanding qualification obligations are synthesized in
[[card:card-d-d]] status; full command logs remain in card work, not this guide.
