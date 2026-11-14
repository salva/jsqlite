# Row-value BETWEEN repair evidence

The source-era implementation and author runs below began on G32 `ebdb56e7b7882de6cb4db9913e7346631eb9b1b1`, tree
`f1e9f0d79a05a5ef2e42b9fd15df80d7d1586876`. Tests-first authority:
[[card:card-i-a]] status27, commits `935e41df`/`909ce96d`.
The unchanged manual native/public helpers are retained
here; `manual-between-results.json` in commit `935e41df` is **pre-repair** evidence, not current results.
That implementation stage made no SQLF ledger closure or duplicate disposition;
the current bounded manual disposition follows below.

## Bounded root disposition (G35)

[Root review20](record:///review.md?card=project&v=20) accepts **MANUAL-VECTOR**
as bounded fixed on candidate `ffe1ee208f11a4fd4c2c8a150c110c256db2e707`, tree
`774336ff982cda74e6f8e1bdfe729981aed8cd13`, not grouped SQLF-0002 closure.
The original `SELECT (1,2,3) NOT BETWEEN (0,0,0) AND (2,2,2)` INTEGER0 witness,
necessary CASE/WHERE caller corrections, reconciled observers and persistent
vector enrollment are included. The ledger changes only that manual row;
INITIAL-001/MANUAL-HEX retain review19 dispositions. At U6's delivery all358
grouped rows were OPEN; subsequent [T Review57](record:///review.md?card=card-t&v=57)
accepts exact SQLF-0001 separately, not through this manual witness.
SQLF-0002/0003/0010 remain OPEN. No runtime or release credit is made by this
 documentation reconciliation.

Review20 records direct pinned `expr.c:exprCodeBetween` and predicate-owner
comparison plus independent execution attribution:
- [I review8](record:///review.md?card=card-i&v=8) semantic repair; review9 and
  [T review56](record:///review.md?card=card-t&v=56) separate observer corrections.
- [Q status32](record:///status.md?card=card-q&v=32) persistent enrollment;
  [G35 receipt](record:///status.md?card=card-g&v=35) exact incorporation.
- [W323](record:///status.md?card=card-w&v=323) exact G35 full593/70 native
  prerequisites and [V-d77](record:///status.md?card=card-v-d&v=77) independent
  combined/installed real-HTTP Chromium evidence: BETWEEN45/CASE69/WHERE63,
  three encodings, typed values/five metadata fields/reset/error controls.
  Final manifest: `work:///cards/card-w/g35-verification/full/integration-run/manifest.json`.

This ledger successor authenticates the actual G35 Git carrier against its
5555-member source manifest SHA256
`f7d1ff3a4f282eb663a09dac67de2d3c66eeced4ebb4d1b672974ea04ba01c4a`;
review20's separate archive receipt is attributed, not rehashed here.
Original G33/W318593 RED591success/two observer failures, earlier red CASE/WHERE
attempts and resource/tooling qualifications remain historical nonpasses. R1–R7,
mandatory workloads, remaining A/CF/algorithm ownership, specialized branches and
full SELECT caller migration remain open. No campaign restart or publication.

## Source comparison

Pinned SQLite3.53.4 `expr.c:exprCodeBetween`6048 duplicates the left expression,
`exprCodeVector`4539 eagerly produces all left fields (or one SELECT destination),
and `sqlite3ExprToRegister` retains its semantic carrier. GE and LE share that
carrier; synthetic AND delegates to value/IfTrue/IfFalse owners. Scalar/vector
comparison owners retain per-field affinity/CollSeq. Upstream temp release does
not mean resetting runtime Mem before its consumers execute.

TS now uses the existing vector SELECT carrier for both binary comparisons and
BETWEEN, eagerly saves literal-row fields once, preserves affinity, implicit and
explicit collation, and delegates synthetic GE/LE/AND to existing owners. No row
storage class, global guard deletion, textual rewrite or second evaluator.
The generated resolver admits SELECT widths inside BETWEEN, just as comparison
operands do; ordinary scalar consumers still enforce width one. Runtime saved
registers are statement-owned, never reallocated to a bound comparison; register
reads emit Copy into comparison temporaries, so affinity cannot corrupt the
saved value. TS allocates monotonically rather than native temp-register reuse;
this legitimate existing representation tradeoff retains registers to statement
halt/reset/finalize cleanup. It is not a claim of native register-count parity.
The structural test verifies two lhs function calls precede comparisons and both
comparisons copy the same saved results to distinct registers. This is compiler
single-evaluation evidence, not a host-function callback-count oracle.

## Commands and observed results

From own candidate root, oracle run before public:

```sh
python3 docs/research/manual-between-native.py /work/jsqlite2/.saivage/work/cards/card-i-a/oracle-build/build/libsqlite3-oracle.so "$PWD" > "$SAIVAGE_CARD_WORK_ROOT/between-native.json"
node --experimental-strip-types docs/research/manual-between-public.mjs "$PWD" "$SAIVAGE_CARD_WORK_ROOT/between-native.json" > "$SAIVAGE_CARD_WORK_ROOT/between-public.jsonl"
node --experimental-strip-types --test test/conformance/row-vector/between.test.mjs test/conformance/row-vector/lifecycle.test.mjs test/conformance/expression-subquery-composition.test.mjs
npm run typecheck
node --experimental-strip-types test/conformance/row-vector/public.mjs
npm run test:conformance:expressions:ts
```

Unchanged native oracle reused from red capture, source ID asserted, library
SHA256 `1a9ad3868522f193bb0b2c1fd6bea8da6e569636facd48e14e926bcfc26c022b`.
Red:45/9/36, manual INTEGER0 vs prepare error1 in all encodings. First fix:
45/45/0 (`proc-55cc23244252`), typecheck passed. Final replay after resolver
correction:45/45/0, vector123/123/0, expressions40/40/credit40
(`proc-fc78a3072f2d`). No new canonical credit.

Supplemental regression initially exposed SELECT-left resolver expected1
(`proc-c01eea9037d6`); fixed generated BETWEEN consumer ownership, not a special
SQL example. Next failure was an invalid test-only private-accounting property
`entries` (`proc-d5a9f85e7cbe`), corrected to existing ownedBytes/charged/refunded
seam; no product accounting fix claimed. Then24/24 lifecycle/subquery tests,
typecheck/diff passed (`proc-6eeff1a0a3e2`). Added structural once/copy assertion
subsequently; final combined tests25/25, typecheck/diff passed
(`proc-164da0ab09a7`); bounded expression suite and package boundary passed
(`proc-e5e47e8c03f1`, `proc-bf0c37825834`). A native-first supplement adds
SELECT-left, CASE and nested NOT controls:54/54 (`proc-bf0c37825834`). The first
supplemental public launch correctly refused a different existing generated
runner (`proc-05f53dfbf149`); moved that owned runner to evidence before rerun.
No runtime failure was suppressed. Full current commands/resources are in
[[card:card-i-b]] current status.

Supplemental all-encoding controls cover parameter INTEGER/REAL/TEXT/BLOB/NULL
rebinding/reset/finalize, multi-column SELECT lhs, CASE, nested NOT/predicates,
required eager-lhs/upper errors and first-error identity, work/deadline/live-yield
abort, same-connection reuse and ephemeral-field cleanup. These are author tests,
not separate independent acceptance. Existing broader vector lifecycle tests
retain held-yield BUSY and private-limit controls.

## CASE predicate caller follow-up (original candidate c4196838)

Independent [[card:card-i-c]] status49 found two searched CASE conditions with
false lower vector bounds and overflowing upper bounds: native INTEGER7 versus
public overflow, all encodings (six executions). The prior54 CASE neighbor had
a true lower bound and did not establish this behavior. Red reproduced in
[[card:card-i-b]] accepted status20 (0/6); earlier finite greens remain applicable
only to their inputs.

Pinned `expr.c:TK_CASE`5683–5743 calls ExprIfFalse with JUMPIFNULL for searched
WHEN, but codes simple CASE comparison operands and THEN/ELSE as values.
ExprIfTrue/False AND/OR recurse with polarity/NULL policy, NOT exchanges polarity,
and exprCodeBetween delegates the synthetic AND after eager lhs production.
INLINEFUNC_iif4610 becomes the same CASE. TS previously inherited the enclosing
projection's false predicateContext into WHEN and evaluated upper eagerly.

The correction makes recursive emission a value consumer by default; only
boolean branch owners propagate explicit polarity/NULL context. Searched WHEN
and inline iif conditions start false-or-NULL; simple CASE operands, branches,
function arguments, arithmetic and comparison operands remain value-coded even
inside WHERE. AND/OR left-child contexts follow the source continuation, NOT
(including NOT BETWEEN) flips it, and ShortCircuit can preserve NULL while
skipping a branch whose truth cannot affect the caller. Eager saved lhs fields
and projected upper errors are unchanged. This extends the existing register VM
rather than introducing a separate evaluator or global lazy AND policy. No new
algorithm substitution or temp-register parity claim.

`case-predicate-queries.json` pins six vector neighbors (the exact two, required
upper, eager lhs, NULL lower, NOT NULL requiring upper), projected upper and
scalar CASE/inline-iif controls for NULL, NOT/OR, nested continuation, simple CASE,
THEN/ELSE/comparison/function value errors and branch order. Compact native
`case-predicate-native.json` stores one result per query only after asserting
identical full native outcomes across all three encodings. Reproduce from root:

```sh
python3 docs/research/case-predicate-native.py /work/jsqlite2/.saivage/work/cards/card-i-a/oracle-build/build/libsqlite3-oracle.so "$PWD" > "$SAIVAGE_CARD_WORK_ROOT/case-predicate-green/native-final.json"
# Preserve any different owned generated runner before manual-between-public.
node --experimental-strip-types docs/research/manual-between-public.mjs "$PWD" "$SAIVAGE_CARD_WORK_ROOT/case-predicate-green/native-final.json"
node --experimental-strip-types --test test/conformance/row-vector/case-predicate.test.mjs
```

Fresh native-before-public **69/69 zero credit**, lifecycle regression3/3
(`proc-52e0808d4cbe`); original45/45 fresh native/public, bounded expressions,
package boundary, typecheck/diff and focused28/28 (`proc-5b5b0754b3f8`). Unchanged
supplement54/54 replay (`proc-1b14a21a4a43`), vector123/123 and expressions40/40
credit40 (`proc-c59012615e42`). First implementation typecheck caught map(emit)
passing array indices as the new optional context; changed to explicit arg
lambda and reran native/public/typecheck successfully (`proc-4f9b4c4b8d6c`).
No runtime mismatch was suppressed. Raw captures stay in the card work root
`case-predicate-green/`; final candidate identity belongs in card status, not a
self-referential commit note. Independent review is still required.

## Limits

Focused repair, not full specialized IfTrue/IfFalse or universal vector
composition closure. No release, campaign restart, package publication, full
suite or exhaustive register/resource proof. Original ordinary-scalar/backlog,
B1/B5 qualifications and peer/G8 restrictions remain applicable. Independent
review must judge repair and broader obligations. Source identity unchanged.
