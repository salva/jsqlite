# Source-free single-arm scalar preparation

Author delta from 4e0bcd4577986f0d398e32aaeab040e765b4967f (tree683a36c15c9bc2835fa36316aff9e256a34e660c), brief17. Not independent acceptance or whole-engine qualification.

## Actual ownership

The unordered ordinary dispatch already used compileWideSubquery. The selected live residual was ordered one-column non-DISTINCT, nongroup/nonaggregate/nonwindow, no FROM/derived/compound/VALUES. It reached resolvedScalarSubqueryEmitter's private Once/initialization/limits and no-source delivery. Now it routes before that assembly to compileWideSubquery → compileScalarSelect, as unordered siblings do. The old no-source branch remained live for DISTINCT at this revision; its subsequent retirement is described below.

Pinned SQLite3.53.4 manifest source bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc: expr.c3880–3968 CodeSubselect owns correlation-qualified Once, NULL/false, normalized LIMIT with OFFSET and SELECT/error handoff. select.c1166–1215 applies unsorted OFFSET before EList and suppresses EList for Exists;1412ff owns Mem/Exists delivery; where.c6945ff supplies the zero-FROM candidate. select.c7637ff eliminates irrelevant Exists ORDER/DISTINCT. resolve.c1355ff retains outer NameContext aggregate ownership. select.c2035ff columnType follows scalar SELECT into the enclosing context.

The proposed shared owner originally ran projection before OFFSET. Native-first independent control `SELECT o.a,(SELECT abs(-9223372036854775808) LIMIT 1 OFFSET 1) FROM outer_rows o ORDER BY o.a` returns NULL scalar cells natively but overflowed in TS in every encoding. Its ordered sibling passed before migration. Moved singleton OFFSET between WHERE and projection, not an overflow-specific bypass.

Migration exposed two actual handoff defects: nested callbacks entered the isolated legacy scalar compiler and re-resolved outer names; saved/grouped callers lacked schema despite an already-resolved linked plan. Shared callbacks now delegate with that plan and expressionBinding, and ordered singleton admission accepts the existing linked resolution. No evaluator/cache or manual relocation. The grouped control also exposed lost metadata: aggregate publication discarded the existing scalar descriptor. It now consumes aggregatePlan.result for scalar subqueries, matching columnType TK_SELECT.

Factory caller ledger remains window filter/final output, retained saved row, compound arm, positioned and physical/joined rows, module arguments/rows, physical compound/scalar and aggregate saved/finalized delegate. This is not runtime coverage of all callers. Tests exercise physical, retained, nested and grouped locations. Other finite admission guards remain.

## Reproducible evidence

Controls reside in aggregate-exists-owner.test.mjs using independent outer_rows(NULL,1,2,3) and rhs(NULL,2,2.5,'x',BLOB78), pinned native first then public TS. UTF8/UTF16le/UTF16be; typed rows, five metadata fields and reset; actual same-statement int64 LIMIT/OFFSET pairs [0,0],[1,0],[-1,1],[2,9],[-1,-1] with reset/clear/rebind/twice execution. New source-free controls cover NULL/INTEGER/REAL/text/BLOB, predicate rejection, nested correlation, retained/group saved output, ignored overflowing ORDER/projection and OFFSET exclusion; existing physical EXISTS binding control remains in the same statement.

Baseline118 tests:112 pass/6 fail (three overflow and three grouped metadata failures). Dispatch/ordering-only attempt fixed overflow but regressed nested/retained/grouped resolution. A later compiler attempt failed TS2345/2448/2454/2339/2322 (shadowed owner, missing schema/database narrowing); no tests ran then. Corrected owner capture and existing resolution handoffs: compiler passed and focused118/118. Final twelve-file neighbor batch359/359,0fail/cancel/skip,103.94s: aggregate-ordered-scalar-owner, aggregate-scalar-mem-owner, aggregate-exists-owner, correlated-in-owner, recursive-current, retained-parent-expression, expression-select-identity, transient-column-names, scalar-ordered-all-merge, first-select, sqlf0004, r4-finite-admission.

Commands use explicit /opt/node-v24.18.0-linux-x64/bin/node, /usr/bin/python3.12, authenticated132-file TS5.9.3 compiler, native library ff7977483b0c50a8d3c3af2b4969c804343aa79d1c7a418c243886e04e72736c, helper dee21885f6d68605e3ba3d94f477bb94cd43b928e89fd1cb5e00034ebb3200cb. Compiler timeout180s; file100s/test80s/batch600s; concurrency1. Raw logs retained under card-t-c shell/source-free (baseline.log, attempt1.log, repaired.log, attempt3.log, combined.log). Exact terminal evidence and export identities in card status.

## Brief22 DISTINCT singleton delta (from be443915)

The current source-free single-arm one-result DISTINCT Mem/Exists partition now
uses the same `compileWideSubquery -> compileScalarSelect` handoff. Dispatch is
before private preparation, after compound/wide/aggregate dispatch, excluding
VALUES/GROUP/HAVING/window/aggregate/FROM. ORDER was already linked/resolved and
a zero-source UNIQUE candidate needs no sorter. `compileScalarSelect` now keeps
DISTINCT EList before OFFSET (select.c1293–1302), unlike non-DISTINCT EList.
Separate expression registers leave CodeSubselect's initialized NULL unchanged
when OFFSET excludes the row. Exists discards DISTINCT/ORDER/EList instead.
Initialization, correlation-qualified Once, scalar-normalized LIMIT, OFFSET
coercion, WHERE rejection and final exits stay in shared owners. No evaluator,
cache or PC relocation was introduced.

The previously live private no-source WHERE/OFFSET/projection/destination branch
is displaced and removed. Physical DISTINCT private preparation remains live;
its physical SELECT handoff is unchanged. Factory callers retain linked
aggregateOutput/positionedSources/location; grouped finalized output additionally
delegates this exact singleton partition instead of rejecting DISTINCT before
shared dispatch. Nested, retained, physical, grouped Mem/Exists controls exercise
these handoffs, not every factory caller. Broader groups/physical DISTINCT,
derived/compound/window/module/WITH and manual-relocation residuals remain open.

New independently authored `distinct-scalar-owner.test.mjs` and compact
`distinct-scalar-fixture.py` exercise all three encodings, typed rows/five metadata,
reset, actual same-statement int64 clear/rebind, NULL/duplicate INTEGER-REAL/text/
BLOB and NOCASE physical neighbors, zero/negative/bound LIMIT/OFFSET, rejection,
correlation and Once, nested/retained/grouped saved consumers and ordinary IN.
Native executes before TS per encoding. The new fixture extends only the tiny
independent fixture, not a historical/refused witness. A DISTINCT physical IN
neighbor was honestly rejected at the existing admission guard; that unimplemented
partition is retained as a residual, not relabeled as supported or fixed here.

The initial native-first baseline sampled 30 controls:27 pass/3 grouped refusal.
The first prototype shared migration then passed those controls. An additional
independently authored overflow control established the unsampled causal defect:
`SELECT o.a,(SELECT DISTINCT abs(-9223372036854775808) LIMIT 1 OFFSET 1)
FROM outer_rows o ORDER BY o.a` must error, not return NULL. Native-first execution
failed the rows-only helper with rc1; its optional error mode now records actual
message, repeated execution/reset and finalize status, without changing the
non-error protocol. Initial error test forgot finalize rethrows sticky error;
production was correct, test cleanup now asserts it. Exact final controls rerun
against an archived unchanged be443915 tree:39 tests/33 pass/6 fail (three missing
overflows, three grouped refusals), including the duplicate fixture. Current
compiler and thirteen-file combined regression:398/398,0fail/cancel/skip,
42.014s. This includes the predecessor twelve-file359 plus39 new controls.
Commands: explicit Node24.18.0/Python3.12.3; TS5.9.3 authenticated132-file tool;
compiler180s, batch600s, test80s; Node strip-types/concurrency1.

Current oracle is `/tmp/card-c-b-cf06-shared-k6pg6u4u/build/libsqlite3-oracle.so`,
5019720 bytes, SHA27642b59c71bfbb7d5bc65294c113c96c4e837094224c52fceecc5099a10b819;
receipt SHAfd127088ab4c12031175cbeb0f7b0087972d15d65fc909be03e2ac9b031f5d5c.
This card rechecked hashes, actual loaded SourceID/version, metadata/math flags
and relevant OMIT absence, then fixture/native helper encoding/binding behavior.
The historical ff797 evidence above is predecessor-only, not substituted.
Current exact captures/export identities are in card status; scratch under
card-t-c shell/distinct retains baseline/attempt/repaired/combined evidence.
Author checks are not independent new-delta acceptance or root/release qualification.

DISTINCT/derived/compound and broader retained/group/window/recursive/WITH/manual-relocation residuals remain open. Missing historical-IN immutable input remains root/T obligation; no refused reconstruction. No publication, resource reconciliation or whole-VM/package/browser qualification claimed.
