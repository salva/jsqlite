# Linked VALUES producer correction

## Current owner mapping

`resolve.c:resolveSelectStep` result NameContext `pNext` maps to linked
expression-child resolution in `resolve.ts`. `valuesRowPlans` retains one linked
EList per VALUES row, with enclosing cursor bindings and nested identities for
correlation and validation. Even rows a consumer will not reach are resolved.

`parse.y` VALUES reductions and `insert.c:sqlite3MultiValues` distinguish eligible
coroutine spans from raw UNION ALL fallback. An incoming row must pass the
constant-expression test (an uncorrelated SELECT is not enough), and starting a
span requires a constant raw seed row with no affinity. WITH and schema-init
context also prevent eligibility; SQLite has a special-parse guard not claimed
by this translation. `sqlite3MultiValuesEnd` finalizes an active prefix before a
fallback row, without discarding the prefix or preventing a later eligible span.
`parse.ts` carries these spans on the arm. `vdbe.ts:compileScalarSelect` streams
them and the raw rows (`select.c:multiSelectValues` for packed raw rows) in
linked order into the shared builder and destination. It uses each row's own
linked expressions rather than the seed's expressions. For scalar Mem with the
implicit one-row limit and only linked rows, `multiSelectValues` emits only the
first projection (`select.c:2848–2891`; limit installed by `expr.c:3933–3966`).
The shared VALUES producer does not allocate opcodes or registers for the later
ELists. Names, producer row widths and variable numbering still cover all rows.
Width checks for scalar and IN consumers are deferred across descendant SELECT
frames within omitted projections, including derived sources and compound arms.
Name/function resolution and producer-width checks still run there. This is a
scoped bridge to `expr.c` consumption ownership, not a change to selected
subquery admission. Unbound aggregate misuse (`expr.c:5333ff`) is still diagnosed
when the offending projection is emitted.
The all-linked check does not take this path for a local window (`pWin` bailout).
Emission-time checks do not run on an omitted EList: for example, SQLite
accepts `SELECT (VALUES(CAST(7 AS INTEGER)),((1,2)))` and returns integer 7.
Prepared spans, including a span after a linked prefix, do not take this path.
The repair does not expand window or aggregate composition.

The focused 3-encoding public comparison uses identical fixture bytes, SQL and
bind/reset cycles. The all-linked CAST family with 2, 8 and 32 rows has 11 native
EXPLAIN opcodes for each size. The TS public compiler's (ops, registers) went
from (32,14), (98,44), (362,164) to (20,9) for each size; the no-database
compiler produces (15,6) for each. This is projection-elision evidence, not
identical bytecode or a measured time/heap claim. The focused comparisons and
regressions are revision-bound and do not add release-ledger credit.

The J27-relative lexical correction compares the two retained-FROM missing-name
witnesses and nearby controls in UTF-8/16LE/16BE against SQLite 3.53.4. The primary
panel matches 18/21; the neighboring panel matches 3/9. The nine remaining outcomes
are prepare refusals for correlated retained child execution, not missing-name
matches. Recovery is 21/21 and 9/9 respectively and is not conformance credit.
`row-vector/retained-values-lexical.test.mjs` preserves the bounded public contract;
the separate exact compound panel remains 22/22 credited.

`select.c:sqlite3SubqueryColumnTypes` and the prepared EList feed
`expr.c:exprINAffinity` and `sqlite3CodeRhsOfIN`. `parse.y` wraps a right
`oneselect` that still has `pPrior` before outer compound linkage. Creating a
coroutine moves the seed's prior link onto the coroutine reader, so a restarted
coroutine may still require this wrapper. The reduction retains that boundary
as `valuesRhsDerived`. The resolver walks one prepared term per inner span:
a raw row or the coroutine seed's generated column, not each yielded row.
It reuses the derived affinity walk (scan past NONE, then check datatype
compatibility), with FROM's NONE default rather than forcing BLOB. CollSeq
comes from the leftmost inner term, with the generated column's default when
unnamed. The outer Set sees an implicit column CollSeq, not the inner explicit
COLLATE. Standalone raw terminal rows still contribute their own expression.
`vdbe.ts` uses the prepared result for affinity and KeyInfo, separately from
ordinary compound comparison and the collation inside row computations.
`sqlite3CodeSubselect` still maps to the shared correlation/Once, initial
NULL/EXISTS0 and scalar-limit owners. Set exhausts the RHS before probing, even
if a later row raises an error; Mem stops at the first accepted row. Raw Exists
can skip projection, whereas a coroutine evaluates its payload before yielding.

The historical scalar declared-type/origin example below concerns a different
owner: `select.c:columnType` for TK_SELECT (branch 2035ff) and the enclosing
metadata path. In `(VALUES(p.a),(p.id))`, the scalar value comes from the first
row's `a`, while declared metadata follows the rightmost EList's `id`. Neither
that metadata nor any single row's payload is a general source of prepared
comparison semantics. See the [source map](../SQLITE_SOURCE_MAP.md) and
[Brief40 native and lifecycle evidence](record:///status.md?card=card-t-c&v=922)
for the G98 producer repair. The evidence below pertains to the earlier linked
row-binding repair, not to G98 preparation or combined caller acceptance.

## Revision-bound author evidence

Base O corrected `23a7b8db94c4e6e5e1e8885f2479cd827c05a464` / tree `7f39531890560a52b639dc8861d1b8a2f4de7953`, full5523-file authenticated export atop G27. [[card:card-t-c]] accepted status534 retains original3-encoding RED and independent native/G27 receipts; current status carries delivery identities.

Native-first `capture-linked-values.py` consumed reused W g16 pinned3.53.4 library, SHA256 `0d9bd04d435fc9eb0e382e0365e8a1cd944c704d835de681ed9bd18b802c0223`, and asserts manifest SourceID before SQL. No fresh build/profile claim. Command:

```
python3 test/conformance/capture-linked-values.py /work/jsqlite2/.saivage/work/cards/card-w/g16-validation/native-fresh/oracle-build/build/libsqlite3-oracle.so > docs/research/linked-values-native.json
```

proc-4289e0d82fd4 exit0:12SQL ×3enc ×2 executions/reset, typed rows and five metadata fields, finalize/close0. Compact golden retains every case; public expectations are not derived from TS. Cases cover original IN, scalar first row, nested scalar rows, NULL/NOT IN, lazy EXISTS overflow projection, outer/nested correlation, shadowed inner alias, REAL arithmetic, TEXT/BLOB-capable cell capture, lazy CASE and uncorrelated control. Actual pairs fixture determines types; no claim all cases contain BLOB/REAL output. Public `linked-values.test.mjs` checks these rows/types/metadata, two full cycles, interrupted reset reuse and repeated invalid-later-row prepare errors. Original `row-vector/subquery-consumers.test.mjs` remains byte-for-byte unchanged and now executes its previously stopped tails.

First propagation fixed original3/3 (proc-17b2a8047fe4), but expanded test failed scalar first-row identity (proc-dac1cb666679; trailing tsc exit0 did not make tests pass). Reusing the packed plan as first-row plan was incorrect because parser's scalar VALUES result carrier differs from row EList; resolving every row with original outerContext fixes identity. proc-bddb8d2f26a6 supplies exact scalar witness. proc-37f183342562 then exposed five-field metadata mismatch (a/NUMERIC versus native id/INTEGER), corrected at enclosing TK_SELECT descriptor owner, not test expectation. proc-17fa62e192cd: expanded3/3 pass. These failed invocations remain evidence, not acceptance.

Final proc-55ffa12b175a `set -e`: serial per-file `timeout 100s node --experimental-strip-types --test --test-concurrency=1 --test-timeout=100000` over linked-values, row-vector/subquery-consumers, structured-values, derived-values-registers, cte-expression-compound, window-linked-source-owner, window-call-identity, window-ownership, window-rewrite; all nine files pass, then isolated `beta8-c1-tooling` tsc `--noEmit -p tsconfig.json` and `git diff --check` exit0. Full process receipt is `work:///cards/card-t-c/processes/proc-55ffa12b175a/stdout.log` (terminal tail read). Existing lifecycle/resource assertions in those suites are author regressions, not newly obtained native error/cancellation parity. No new allocation owner, cursor lifetime or async boundary introduced by this compile-time plan propagation.

Full suite/C1-C6/Chinook/package/browser/release and independent O combined-input adjudication remain open. Parent composes this delta on O corrected base; same nonauthor O reviewer must assess combined source and affected tails. Author passing tails is not independent approval. G8 restrictions and historical failed invocations remain as in status534. This correction closes the reproduced finite producer gap, not arbitrary VALUES/compound/window composition or the full migration brief.
