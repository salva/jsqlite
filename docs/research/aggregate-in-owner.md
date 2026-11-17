# Aggregate expression IN: finite owner migration

Base: 26af1060c6f0077a0d4004d3572fad6f2f6624de (CF04 remains unchanged).
This is a source/control-ownership repair. The eight original **new** source-derived
controls agreed before repair; no wrong-result historical witness is claimed.
Original provenance and pre-repair results are retained in accepted C status838.

## Owning edge and state

Pinned SQLite3.53.4 expr.c3695–3732 initializes SRT_Set and calls sqlite3Select;
select.c1384 handles Set packing/affinity insertion and sorter deferral. resolve.c
1399–1415 marks correlation from outer NameContext references; expr.c3605 onward
omits Once for EP_VarSelect. FindInIndex nullable status and CodeIN empty/probe/
nullable fallback semantics remain represented by existing packed InSet storage.

Before this change, compileAggregateSubquery emitted its own column-only RHS
OpenRead/Rewind/Next, manual LIMIT/OFFSET and Set population. Sharing the final
emitSelectDestination did not transfer SELECT production. That branch is removed.
The caller now delegates the linked plan to compileWideSubquery with resultLocation
and the aggregate subquery callback for the LHS. The shared owner chooses local
cursors, preserves external saved group bindings, creates comparison KeyInfo and
Set affinities, and invokes the actual SELECT producer. No finished-program
relocation, SQL-shape evaluator or InSet change is introduced.

Initialization stays inside Once for uncorrelated RHS and is repeated for
correlated groups. LIMIT0 skips production with an empty initialized set;
Rewind empty never evaluates a row, Next belongs to the SELECT owner. The shared
owner patches its exit before LHS/probe evaluation. Statement reset clears VM
Once/cursor state through existing lifecycle; finalize releases statement state.
No new native allocation/error recovery simulation is added.

## Independent finite controls

`test/select/correlated-in-fixture.py` creates three tiny databases using the pinned
native library, with only newly authored CREATE/INSERT SQL (no views, corpus or
packed-membership inputs). `correlated-in-owner.test.mjs` runs pinned native first,
then the public TS API: thirteen SQL across UTF8/UTF16le/UTF16be, typed ordered
rows, five metadata fields and reset. Original eight controls remain verbatim.
Added controls cover varying empty/nonempty correlated WHERE, REAL, BLOB, NOCASE
text and ordered LIMIT/OFFSET. Public reset/rebind/clear cycles compare against
native equivalent literal inputs, **not native binding API parity**.

Run with explicit Node24.18.0/Python3.12 and
`SQLF_NATIVE_LIBRARY=/home/salva/review-inputs/jsqlite-sqlancer-20261111/libsqlite3.so`:
`timeout 100s /opt/node-v24.18.0-linux-x64/bin/node --experimental-strip-types --test --test-concurrency=1 --test-timeout=80000 test/select/correlated-in-owner.test.mjs`.
An optional CF_IN_FIXTURE_DIR reuses independently authenticated fixtures.

Author verification: proc-9b46dbd7a8b8 typegate passed with authenticated132-file
TS5.9.3. proc-27f5fd2be764 nine-file serial bounded batch passed71 tests, including
new controls and existing CF04/retained/identity/scalar/lifecycle/error tests.
Native diagnostic strings, native binding lifecycle and private scheduling parity
are not established. Exact commands/artifact identities are in current C status.

Historical original correlated-IN submission remains unidentified, handed to T;
these new controls do not close it. Specialized retained/literal/derived/group/
window/compound/recursive owner maps and broader R63 obligations remain open.
Independent combined acceptance and root adoption remain separate.
