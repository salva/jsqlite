# Physical DISTINCT IN: shared SELECT admission repair

Baseline: cdc5843a5a2cad25152d1b272369d3953b269ae8 (tree e924465b).
This is both a behavioral admission failure and a source/control-ownership
repair, not evidence that already-executed DISTINCT IN returned wrong rows.
Original independent witness and native-first failure capture remain under
card-t-c shell/physical-distinct-in-red (accepted status870): 15 tests,9 pass,
6 failures across UTF8/UTF16le/UTF16be. Native succeeds; TS prepare rejects:

```sql
SELECT o.a,o.a IN (SELECT DISTINCT r.v FROM rhs r)
FROM outer_rows o ORDER BY o.a;
```

## Branch/caller and retirement map

Pinned expr.c3072 `isCandidateForInOpt` rejects DISTINCT only for direct existing
index/table optimization. expr.c3715 `sqlite3CodeRhsOfIN` initializes SRT_Set and
its comparison affinity and calls sqlite3Select even for DISTINCT. resolve.c
1399–1415 retains outer NameContext correlation; expr.c3605ff omits Once for it.
select.c7637 does not include Set in IgnorableDistinct. selectInnerLoop1293
performs DISTINCT before OFFSET, then1384 packs with affinity into the final Set.
The separate DISTINCT equality set cannot be removed merely because final Set
is unique: OFFSET/LIMIT consume distinct result rows before affinity insertion.

Two finite dispatch edges now admit DISTINCT IN to compileWideSubquery:
physical projection compileExpressionSubquery, and resolvedScalarSubqueryEmitter's
compileJoinSubquery (nested/retained/positioned consumers). These edges already
used this owner for non-DISTINCT. Scalar DISTINCT remains on its live residual
route. Aggregate finalized-output IN already delegates to this same owner and
needs no second implementation. Selected-IN also already delegates with its own
destination and is not rewritten here. No ordered/derived/compound/group/window
RHS guard is removed by this repair.

The shared contract is unchanged: linked plan, local cursor identities and
outer expressionBinding carry cursor/register/AggInfo locations; uncorrelated
Once encloses OpenEphemeral and child production, correlated calls reopen it.
computeLimitRegisters retains IN's actual bound LIMIT/OFFSET, not scalar LIMIT1.
compileInnerTableSelect opens independent DISTINCT storage with resolved result
KeyInfo. WHERE/EList feed createSelectDelivery: Found duplicates jump to producer
continuation; accepted unique rows consume OFFSET, Set delivery and LIMIT in that
order. Empty Rewind and LIMIT0 leave the initialized final set empty; Next and
exit labels remain producer-owned. emitSelectDestination applies final comparison
affinities; packed InSet keeps empty-first and nullable fallback. Once ends before
LHS/probe. Generation errors propagate rather than entering another evaluator;
existing reset/finalize sticky-error and cursor disposal semantics remain live.

Retired only the two DISTINCT exclusions on these finite IN edges. No private
loop was displaced by this admission repair; private physical scalar DISTINCT
preparation and all other live residual producers remain. No cache, finished-PC
relocation, SQL-special-case evaluator or new storage representation is added.
Mapped where/wherecode iteration and selected-IN remain their existing owners.

## Evidence and attempts

A physical-edge-only hypothesis passed the original15, but new nested/retained
controls still failed at compileJoinSubquery (initial33:27pass/6fail). Repairing
that affected caller at the same delegation boundary passed33, then final42.
The final42 controls on archived unchanged cdc5843a produce3pass/39fail; all
failures are admission refusals (including the overflow control's expected
execution-error mismatch). No failed baseline is retrospectively accepted.

`test/select/distinct-in-owner.test.mjs` preserves both isolated and combined
original witnesses using the independent duplicate fixture and native helper.
Native executes first per encoding; public API compares typed rows, five metadata
fields, reset/repeat and actual same-statement int64 clear/rebind pairs
0/0,1/0,-1/1,2/9,-1/-1. Cases include NULL/empty RHS, duplicate INTEGER/REAL,
text/BLOB, NOCASE duplicate OFFSET, correlated rebuild, uncorrelated Once,
nested/retained/grouped saved locations, ordinary IN and Mem/Exists neighbors.
Overflow-before-OFFSET and LIMIT0 suppressing overflow compare errors, repeat and
sticky reset/finalize. These are finite controls, not exhaustive runtime fidelity.

Commands use explicit Node24.18.0/Python3.12 and qualified pinned library
`/tmp/card-c-b-cf06-shared-k6pg6u4u/build/libsqlite3-oracle.so` SHA256
27642b59c71bfbb7d5bc65294c113c96c4e837094224c52fceecc5099a10b819.
`SQLF_NATIVE_LIBRARY=... timeout -k 3s 100s /opt/node-v24.18.0-linux-x64/bin/node --experimental-strip-types --test --test-concurrency=1 --test-timeout=80000 test/select/distinct-in-owner.test.mjs`
passes42. TS5.9.3 `tsc --noEmit` and combined fourteen-file440 pass
(proc-cd02f998abf4); exact status/export identities are in this card's status.

Historical original correlated-IN provenance remains T/root's unresolved
obligation; these independently authored controls do not reconstruct or close it.
Broader fullT/R1–R7 producer migrations and independent assessment/root adoption
remain separate. No stored-view/refused witness, owner-scope or resource cleanup
change is part of this repair.
