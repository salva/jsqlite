# Joined UNION ALL scalar preparation

Base f8b6fc6df9a7fafc5faf0dd0e48ea21c11a302c6; pinned SQLite 3.53.4
bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc.
Author evidence, not independent acceptance or root adoption.

## Branch and caller map

`sharedCompoundArms` retains ordinary single-source compound admission and adds
nonderived, non-DISTINCT, nongroup/nonaggregate/nonwindow joined UNION ALL arms.
`compileWideSubquery` owns CodeSubselect initialization, correlation-qualified
Once, scalar X<>0/count/offset/capacity and linked child bindings. Both physical
projection dispatch and `resolvedScalarSubqueryEmitter` use that admission;
finalized grouped `delegatedScalar` now delegates that partition too. Scalar
singleton nesting and retained table production explicitly forward schema to the
existing emitter. Linked plans and location/positionedSources/aggregateOutput
remain shared objects, not reconstructed names.

`compileScalarSelect` sends prepared non-Exists linked ALL to the existing
`emitScalarCompoundMerge` sequential tail; the tail's coroutine destination keeps
each physical producer alive across rejected OFFSET rows. Ordered ALL uses the
existing sorter/merge callbacks, honoring sorter versus coroutine destinations.
The unordered tail does not sort. Exists stays on the sequential projection-free
owner: using its coroutine output would evaluate irrelevant erroring ELists.
IN keeps full count rather than scalar normalization.

Pinned expr.c3888–3975 initializes NULL/false, normalizes scalar LIMIT and checks
SELECT generation before publishing; resolve.c1394–1419 assigns correlation.
select.c2990–3065 ALL shares destination/final LIMIT and skips the right producer
on exhaustion; select.c3520–3588 ordered ALL copies ordering to children and
allocates A/B coroutine capacities. Existing sequential-tail coroutines are a
browser-safe suspension representation of serial left-then-right iteration, not
an eager arm evaluation or a new evaluator. Existing Mem/Exists/Set destinations
and WhereBegin/WhereEnd continue to own row positioning and cleanup.

Retired for this partition: private result/Once/normalized-limit and per-arm
local binding assembly is unreachable from ordinary, nested, retained and grouped
Mem consumers. The old branch is not deleted: derived/DISTINCT/other unreplaced
arms still reach it. Joined set operators, grouped/window/derived arms and broader
compound/materialization/relocation obligations remain open, not excluded.

## Tests first and causal repairs

New `compound-scalar-mem-owner.test.mjs` uses the admitted independent tiny fixture
and native helper, all three encodings. Native runs before TS on identical DB,
SQL, bindings and reset lifecycle. 57 checks cover typed values/five metadata
fields, empty/NULL/WHERE rejection/LIMIT0, unordered/ordered final limits/OFFSET,
correlated/Once, nested/retained/finalized grouped callers, bound reset/clear/rebind,
Mem/IN/Exists neighbors and overflow/reset/finalize stickiness.

Baseline proc-5ca55145b7e9: 57/51/6, grouped and joined IN prepare refusals;
ordinary Mem samples matched despite structural divergence. First migration
proc-ec9c08c94b70:45/57, exposed unordered OFFSET premature Mem producer exit
and missing retained schema. Fixed at shared destination dispatch and schema
carrier, not SQL shape. Compiler plus second focused proc-912a1da0acf2:54/57,
remaining nested schema argument misplacement; proc-2ad078cbf1a4 then57/57.
First compiler/combined proc-61dc9ea13762:592/593, existing Exists error-projection
regression from overbroad coroutine dispatch. Restored projection-free Exists
branch. Final proc-692af5799a60: compiler followed with && by17 serial files,
593/593,0fail/cancel/skip,96878.393627ms. Prior failures retain their input scope.

Commands use explicit Node24.18.0, TS5.9.3, qualified native
`/tmp/card-c-b-cf06-shared-k6pg6u4u/build/libsqlite3-oracle.so`;
`timeout -k 3s 180s .../node .../typescript/lib/tsc.js --noEmit`, then
`SQLF_NATIVE_LIBRARY=... timeout -k 3s 600s .../node --experimental-strip-types
--test --test-concurrency=1 --test-timeout=80000 test/select/{compound-scalar-mem-owner,
ordered-distinct-mem-owner,physical-distinct-mem-owner,distinct-in-owner,
distinct-scalar-owner,aggregate-ordered-scalar-owner,aggregate-scalar-mem-owner,
aggregate-exists-owner,correlated-in-owner,recursive-current,retained-parent-expression,
expression-select-identity,transient-column-names,scalar-ordered-all-merge,
first-select,sqlf0004,r4-finite-admission}.test.mjs` (brace list without whitespace).
Captures: card-t-c shell `compound-mem-{baseline,candidate,second,third,combined,
final-combined}.log`. Pinned C reread proc-441c6cad209f; actual delivery/destination
comparison proc-19d8abd68bf4; current caller/source diff proc-bf88bbeaaa47.
No exhaustive planner, work/error-schedule or whole-engine fidelity claim.
