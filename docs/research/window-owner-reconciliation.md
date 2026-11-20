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
- G27 kept parent ORDER across distinct-window layers. An earlier producer's
  ordering is not final delivery; see the [bounded G91 follow-up](#a11-follow-up-on-g91).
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

### A11 follow-up on G91

The original wrong-row witnesses still match on G91; they did not prove that
actually emitted keys or parent prefix controls agree. In pinned 3.53.4,
`window.c:892–925,1004–1015` copies PARTITION + ORDER, replaces the selected
integer node in the copy, truncates the list temporarily, and compares flags
and identity (`expr.c:6666ff`). `expr.c:218ff,2899ff` strips outer COLLATE and
likelihood before testing inline integers with no Parse. Parentheses do not
make C Expr nodes; unary signs recurse but do not strip inner wrappers or make
2147483648 eligible. Legal numeric separators and the hex magnitude follow
`parse.y` INTEGER/QNUMBER and `util.c:sqlite3GetInt32`. The source expression
remains the peer/payload expression. `parse.y:2030ff` attaches only direct lists;
function argument lists nested under inline ORDER cannot become PARTITION keys.
The emitted slot is NULL only for the converted copy; unconverted terms retain
resolver provenance. Explicit default NULL placement is the same flag value as
omission, not the same as explicit opposite placement.

Native compares the current rewritten SELECT and protects required producer order
(`window.c:1004ff`, `select.c:7840ff`, `SF_OrderByReqd`). TS assembles source-ordered
layers and drains only the root coroutine. Every nonempty keyed root sorter takes
child rows after the output-ready guard; an earlier key cannot order a later sort.
For unpartitioned cumulative ROWS the root advances `SorterData`/`SorterNext`
and yields the copied current payload after its step/value. For admitted cumulative
aggregate peers the record is appended at `NewRowid`/`Insert`; peer change flushes
the prior peer before incrementing the pending count for the current row, and EOF
flushes the tail. The output cursor advances by rowid independently of the
aggregate cursor and puts the returned row in `regNew` before ready/Yield. A
matching direct-column prefix tracks the same source occurrence and column through
that payload, with the same collation and sort flags. The outer ready guard means
internal coroutine transitions are not delivered as rows. This is not a proof
across lookahead, partition resets, exclusion or recomputed expression payloads:
retain an outer sort there, spending a sort to avoid relying on a key whose
preservation through that frame/payload path has not been established.

`window-rewrite.test.mjs` checks actual `SorterInsert` key/peer registers and
counts sorters: matching final column order uses two; an earlier-only match,
expression payload, or bounded frame uses three in the two-layer controls.
`window-ownership` retains the original oracle and adds grouped/key and final
order cases, with DONE, ordered typed rows, five metadata fields before and after
each cycle, two resets, finalize and close in three physical encodings.

The first packet nevertheless failed independent c60: `-a AS a` with enclosing
`ORDER BY a` was compared as the source `t1.a`, dropping a required sorter in
both one and two layers. `resolve.c:1805ff,1727ff,68ff` chooses an alias or ordinal
before the window rewrite, duplicates the result expression and reapplies the
clause's outer COLLATE. TS preserves the bound result tree and carries the
clause override separately; the retained sorter uses the effective term
for result ownership and KeyInfo. Unary operators remain value operators;
a fresh likelihood call is not yet flagged during alias/ordinal recognition.
Ordinary resolved keys can still compare directly without reusing a result slot.
An explicit override on a result-owned key retains the sorter rather than
pretending the unwrapped result tree proves COLLATE identity. Default null flags
remain normalized, including for true result aliases/ordinals of the source key.

The opposing-order self-join controls distinguish `ORDER BY 1` (x) from
`ORDER BY 2` (y); both trace the final sort key back to the child's concrete y
register and check ordered final peer output through DONE. The copied key in
that path has no original reduction identity; qualified lowered comparison
finds the y payload, and the chosen register agrees with the cursor/ordinal
lookup. This is not a proof for unrelated name-based fallback/recomputation.
Independent c61 then showed that correct result ownership at resolution was not
sufficient: the retained sorter lowered the result expression again for its key.
With `random()` or `hex(randomblob(16))`, sorting one draw and returning another
violated projected-value order. `select.c:1216–1256,1817ff` can store the value only
as the key and reconstruct the result field from it; `select.c:782` and
`expr.c:5997ff` copy from the result register when the complete tuple is kept.
The Window emitter now copies from the projected slot for each result-owned key,
retaining the complete payload and existing DISTINCT and destination processing.
Non-result keys still lower independently. The emitted-register tests prove a
single evaluation and the source of each key. Public and native tests check
sorted projections after reset in every fixture encoding without pinning random
values; mixed key flags, DISTINCT, LIMIT/OFFSET and a scalar destination have
separate controls. No change to prefix admission or sorter layout.

The controls add no corpus or release credit.
