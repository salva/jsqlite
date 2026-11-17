# Source-free single-arm scalar preparation

Author delta from 4e0bcd4577986f0d398e32aaeab040e765b4967f (tree683a36c15c9bc2835fa36316aff9e256a34e660c), brief17. Not independent acceptance or whole-engine qualification.

## Actual ownership

The unordered ordinary dispatch already used compileWideSubquery. The selected live residual was ordered one-column non-DISTINCT, nongroup/nonaggregate/nonwindow, no FROM/derived/compound/VALUES. It reached resolvedScalarSubqueryEmitter's private Once/initialization/limits and no-source delivery. Now it routes before that assembly to compileWideSubquery → compileScalarSelect, as unordered siblings do. The old no-source branch remains live for DISTINCT; deleting it would not be faithful retirement.

Pinned SQLite3.53.4 manifest source bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc: expr.c3880–3968 CodeSubselect owns correlation-qualified Once, NULL/false, normalized LIMIT with OFFSET and SELECT/error handoff. select.c1166–1215 applies unsorted OFFSET before EList and suppresses EList for Exists;1412ff owns Mem/Exists delivery; where.c6945ff supplies the zero-FROM candidate. select.c7637ff eliminates irrelevant Exists ORDER/DISTINCT. resolve.c1355ff retains outer NameContext aggregate ownership. select.c2035ff columnType follows scalar SELECT into the enclosing context.

The proposed shared owner originally ran projection before OFFSET. Native-first independent control `SELECT o.a,(SELECT abs(-9223372036854775808) LIMIT 1 OFFSET 1) FROM outer_rows o ORDER BY o.a` returns NULL scalar cells natively but overflowed in TS in every encoding. Its ordered sibling passed before migration. Moved singleton OFFSET between WHERE and projection, not an overflow-specific bypass.

Migration exposed two actual handoff defects: nested callbacks entered the isolated legacy scalar compiler and re-resolved outer names; saved/grouped callers lacked schema despite an already-resolved linked plan. Shared callbacks now delegate with that plan and expressionBinding, and ordered singleton admission accepts the existing linked resolution. No evaluator/cache or manual relocation. The grouped control also exposed lost metadata: aggregate publication discarded the existing scalar descriptor. It now consumes aggregatePlan.result for scalar subqueries, matching columnType TK_SELECT.

Factory caller ledger remains window filter/final output, retained saved row, compound arm, positioned and physical/joined rows, module arguments/rows, physical compound/scalar and aggregate saved/finalized delegate. This is not runtime coverage of all callers. Tests exercise physical, retained, nested and grouped locations. Other finite admission guards remain.

## Reproducible evidence

Controls reside in aggregate-exists-owner.test.mjs using independent outer_rows(NULL,1,2,3) and rhs(NULL,2,2.5,'x',BLOB78), pinned native first then public TS. UTF8/UTF16le/UTF16be; typed rows, five metadata fields and reset; actual same-statement int64 LIMIT/OFFSET pairs [0,0],[1,0],[-1,1],[2,9],[-1,-1] with reset/clear/rebind/twice execution. New source-free controls cover NULL/INTEGER/REAL/text/BLOB, predicate rejection, nested correlation, retained/group saved output, ignored overflowing ORDER/projection and OFFSET exclusion; existing physical EXISTS binding control remains in the same statement.

Baseline118 tests:112 pass/6 fail (three overflow and three grouped metadata failures). Dispatch/ordering-only attempt fixed overflow but regressed nested/retained/grouped resolution. A later compiler attempt failed TS2345/2448/2454/2339/2322 (shadowed owner, missing schema/database narrowing); no tests ran then. Corrected owner capture and existing resolution handoffs: compiler passed and focused118/118. Final twelve-file neighbor batch359/359,0fail/cancel/skip,103.94s: aggregate-ordered-scalar-owner, aggregate-scalar-mem-owner, aggregate-exists-owner, correlated-in-owner, recursive-current, retained-parent-expression, expression-select-identity, transient-column-names, scalar-ordered-all-merge, first-select, sqlf0004, r4-finite-admission.

Commands use explicit /opt/node-v24.18.0-linux-x64/bin/node, /usr/bin/python3.12, authenticated132-file TS5.9.3 compiler, native library ff7977483b0c50a8d3c3af2b4969c804343aa79d1c7a418c243886e04e72736c, helper dee21885f6d68605e3ba3d94f477bb94cd43b928e89fd1cb5e00034ebb3200cb. Compiler timeout180s; file100s/test80s/batch600s; concurrency1. Raw logs retained under card-t-c shell/source-free (baseline.log, attempt1.log, repaired.log, attempt3.log, combined.log). Exact terminal evidence and export identities in card status.

DISTINCT/derived/compound and broader retained/group/window/recursive/WITH/manual-relocation residuals remain open. Missing historical-IN immutable input remains root/T obligation; no refused reconstruction. No publication, resource reconciliation or whole-VM/package/browser qualification claimed.
