## G27 Window owner reconciliation (A2/A3/A11)

Input: G27 `1985adb59a01d8e9dd4caf8204565017ad2d0947`, tree
`a029434cd3f17df5c4c8fd135dfe512b7c8c1e92`; authenticated 5519 declared
source hashes against manifest SHA256
`f185c07d004c87db7ac57de3f086f34320cde65321cdd112a5cb9f5214c94825`.
This is author evidence, not independent acceptance or compound-consumer closure.

The native-first21-query corpus (original12 plus c46 caller regressions) is retained in
`test/conformance/window-ownership-native.json`. Its public test checks typed
rows, all five metadata fields, three executions/two resets and all encodings.
The companion native script checks SourceID against `reference/sqlite/manifest.json`
and each encoding through the public C API. It also preserves the existing two
atomic scalar-FILTER negative controls. Reproduce with:

```
python3 test/conformance/window-ownership-native.py /path/to/pinned/libsqlite3.so
node --experimental-strip-types --test --test-concurrency=1 --test-timeout=100000 test/conformance/window-ownership.test.mjs
```

The c46 independent review found physical-parent IN bypassing Window dispatch and
correlated scalar input losing enclosing binding on the original author candidate.
The follow-up routes that caller to shared Set/Mem/Exists and retains caller cursor
mapping/enclosing binding through Window input and lifted column reads. This is
existing producer enrollment, not invariant weakening or a new evaluator. Nine new
pinned-C cases include the exact witnesses, correlated scalar/EXISTS/IN predicates
and projections, empty/LIMIT0, ORDER/LIMIT and lazy CASE overflow. A correlated
step-overflow test compares native/public prepare success, step failure and prior
error on reset/finalize; public connection reuse is checked. All21 cases use three
encodings/three executions and full typed values/five-field metadata. Revision-bound
commands/results, earlier failed checks and corrected commit/manifest are in
[[card:card-o-b-a]] status; red provenance is accepted status26. No independent
re-adjudication or A10/release closure is claimed.

On unchanged G27, 36 observations comprised 6 equal and 30 mismatches. A11
selfjoin ORDER/PARTITION witnesses conflated different source occurrences and
elided the parent sort; same-key sharing passed. A2 zero-source scalar/EXISTS/IN
leaked internal compiler errors; physical-source children were unsupported.
A3 `min(2,3)` was already correct (INTEGER 2 beside row_number INTEGER 1), not
an alleged wrong-row case.

Repair follows `window.c:sqlite3WindowCompare` / `expr.c:sqlite3ExprCompare`
(TK_COLUMN table+column ownership), `window.c:selectWindowRewriteExprCb` and
`sqlite3WindowExtraAggFuncDepth`, `resolve.c` function/SELECT ownership and
`expr.c:sqlite3CodeSubselect` Mem/Exists/Set destinations:

- Compare resolved source occurrence, column ordinal and lexical depth in Window
  keys and parent-prefix comparisons, not only qualifier validity and leaf name.
- Keep parent ORDER across multiple distinct-window layers: an earlier producer
  ordering is not the final consumer ordering. Single-layer prefix elision remains.
- Lift only linked `aggregateUses`, including its resolved depth; scalar min/max
  overloads are not aggregates merely because of their spelling.
- Stop local Window detection at all three scalar SELECT expression productions.
  Route linked Window children through the existing shared destination owner;
  supply its prepared scalar LIMIT/OFFSET registers to Window output rather than
  replacing scalar destination semantics or compiling a second program.

Intermediate key-only repair left different-ORDER results in reversed parent
order, motivating the multi-layer elision correction. Subsequent dispatch repair
made 30/36 match, leaving just physical-source children; connecting the existing
Window compiler and prepared limit owner made **36/36 exact**. No guard conceals
an applicable submitted defect. Native/public corpus is finite, not global SQL
compatibility. A10 compound consumers are unchanged and remain open.

Final author validation: process `proc-d8ec3ae5d3f2` (36/36 plus tsc),
`proc-ccb892b21a20` (native twelve queries x three executions x all encodings;
affected parser/resolver/window/aggregate/subquery/CTE regressions **1001/1001**,
zero skipped). Initial broad run `proc-33b71e11fa46` had 1000 pass/1 stale
multi-layer elision expectation fail; the expectation was corrected to preserve
parent ORDER, not removed. Raw affected output remains at
`work:///cards/card-o-b-a/g27-window-red/affected-final.log` while retained.
The public/native probe outputs in that same work directory reflect the latest
repair, not immutable original-red captures. Original red counts/commands remain
in accepted card status23. Existing A7/O15/c45 TEXT/BLOB and SQLF coverage is
preserved; no release qualification, cleanup or dependency-loss restriction is
waived by this repair.
