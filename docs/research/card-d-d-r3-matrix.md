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

Eight queries each cover forward/reverse table rows including complete overflow
TEXT/BLOB, index traversal and bounded range positioning, extreme signed rowids,
and physical schema. Each query repeats after reset and tests done stability;
finalize/connection close run in finally. Default catalog capture passes80 queries,
160 executions. For the full24 page-size/encoding combinations, use a fresh owned
`R3_FIXTURE_ROOT` for capture and set `R3_NATIVE_CAPTURE` to that root's native.json
for the test. Capture executes the unchanged storage SQL from sqlite_fixture.c
through the qualified ctypes library, avoiding a generated-header build dependency.
It refuses existing target DBs. Full cross-product passes192 queries/384 executions;
all ten overlapping fixture bytes and assertions equal the original capture.
`card-d-d-r3-cross-native.json` retains compact full cross-product expectations.
DBs remain reproducibly generated owned work artifacts, not duplicated large fixtures.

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
