Independent finite G30 correction acceptance: [E Review35](record:///review.md?card=card-e&v=35)
and [l117](record:///status.md?card=card-e-l&v=117) approve the combined annotation/
NEEDCOLL repair described below; G integration does not imply full-suite acceptance.
SQLF-0003 and SQLF-0010 remain OPEN.

Current finite acceptance: [E Review34](record:///review.md?card=card-e&v=34)
and [independent l112](record:///status.md?card=card-e-l&v=112) approve corrected
7777137f, not rejected d71. This supersedes delivery-time pending-review labels;
SQLF-0003 and SQLF-0010 remain separate OPEN obligations. That bounded acceptance
does not cover the subsequently reproduced G30 init-collation regression below.

## G30 initialization-context correction

Base `2032b887bc1749388940e40a4059aa8d8b621baa`, tree
`6bb340b9d9dbce63cf41abe867069f3a4d8b5a13`; W311 and e-h status68 retain red
provenance. Original two row-width unavailable-collation testfiles fail all six
encoding cases at schema initialization (proc-1f79961c19cb), not at index use.
`callback.c:sqlite3LocateCollSeq` uses init.busy to retain a placeholder and skips
comparator lookup; `build.c:sqlite3CreateIndex` also defers collation availability
while initializing. `resolve.c:sqlite3ResolveSelfReference` retains the Parse
context. The TS linked resolver had lost this initialization distinction.

Historical candidate37a9ae1 used `NameContext.schemaInitialization`, deferring
availability only for stored indexes. Original6 passed, but l113 independently
showed its new projection-error assertion was false: native projection COLLATE
is annotation, not comparator use. Candidate and blanket-query guide contract
are rejected as sufficient, while the initialization effect remains valid.

Current correction removes eager resolver/result-metadata/lowering validation
and the obsolete flag. Children still resolve normally; structural/physical index
ownership and forced-index rejection remain unchanged. Existing compiler
collation/binaryCollation/NEEDCOLL consumers now acquire the selected comparator.
Non-comparison Binary operators do not acquire one. ORDER alias/ordinal
substitution retains result COLLATE wrappers rather than discarding them through
the direct-column projection fast path. No second resolver/evaluator, annotation
validation walk, custom comparator, or StringToId change is involved.

Source: expr.c AddCollateToken, ExprCollSeq, BinaryCompareCollSeq and ExprCodeTarget
TK_COLLATE; resolve.c resolveAlias/resolveOrderGroupBy. Fresh native
proc-29bc7d30098e uses the explicit existing library with manifest SourceID check,
12 queries ×3 encodings, typed INTEGER/TEXT cells, prepare/step/finalize/close.
Projection/nested COLLATE/concat/length/precedence/ORDER override succeed;
DISTINCT/GROUP/min/ORDER ordinal/IN/invalid-name negatives fail. Full output:
`work:///cards/card-e-h/processes/proc-29bc7d30098e/stdout.log`.
Historical eadd699 corrected projection, but l115 exposed non-NEEDCOLL aggregates
still acquiring their argument comparator. The correction routes aggregate
construction and all three ordinary/derived lowering callers through the existing
functionArgumentCollation registry flag gate, matching select.c:updateAccumulator
6927–6941 and func.c min/max NEEDCOLL registration. No name-based count/sum exception.
DISTINCT/GROUP/order keys retain independent checks. Tests add count/sum/avg,
zero-source and grouped derived positives, true min/max and key negatives,
all encodings with typed cells/five metadata fields/reset/finalize/close.
Fresh pinned SourceID-checked native proc-e1d0e48fb5ef asserts the same twelve SQL
cases ×3 encodings (the final committed matrix omits one separately unsupported
nested max form), two resets for positives, INTEGER1 versus REAL1, and cleanup.
Before repair proc-f0a84879193b fails0/3 at aggregate construction (an earlier
caller than lowerResult). Intermediate proc-c51eece40dc8 exposed a legitimate
subquery-column metadata lookup: select.c2426 calls ExprCollSeq independently.
The grouped test therefore explicitly overrides its output with binary rather
than incorrectly weakening that separate check. A tentative metadata-check removal
was reverted after direct source comparison; no such change is delivered.
Current author checks and exact delivery are in [[card:card-e-h]] status;
independent finite acceptance is E Review35/l117 linked above. Combined root
verification remains separate. Failed37a9/l113,
eadd699/l115 and original full581 RED578/3 are not erased.

Historical candidate37a9 serial commands (80-second limit each) in author candidate:
- Original two testfiles plus `index-collation-context.test.mjs`:9/9.
- `INDEX_FIXTURES=<retained fixtures-collate> ... index-term-semantics.test.mjs`:18/18.
- `WR_FIXTURES=<retained wr-validation fixtures> ... wr-declaration-identity.test.mjs`:16/16.
- `run-advanced-index-ts.test.mjs`:92/92; `git diff --check`:0.
All completed in proc-da39b8071f8a, no skips; full output
`work:///cards/card-e-h/processes/proc-da39b8071f8a/stdout.log`.
Explicit candidate TypeScript compiler check (180-second limit) passed in
proc-9412a8ee4f11. Context test covers unavailable unused vs selected index,
explicit query COLLATE errors, typed rows/five metadata fields/reset twice,
cancellation/schemaBytes0/retry/cache/close, all encodings. Its initial expected
b declaredType INT was wrong (fixture INTEGER), causing3 assertion failures in
proc-3050af6a9d9e; corrected expectation, no product change for that hypothesis.
W311 pinned native receipts are reused, not new captures: all six schema reads
and rowid ordinary reads succeed; existing committed forced-index/WR captures
supply the bounded use-time contract. No whole581 rerun or independent correction
acceptance is claimed. TSV bounded acceptance history remains unchanged.


# INITIAL-001: index declaration self-reference

Base G29 `c94d3556fc96374bad18765f409da3b85c36d499` (tree
`eff6333753ea7a2e2f5064acb2597ac7249bc709`). Frozen external packet:
`/home/salva/review-inputs/jsqlite-sqlancer-20261111/`, findings001 and
reports/minimal-index-null. Original files are not modified.

`schema.ts` formerly treated a singleton keyword as a column, corrupting NULL
expression indexes. `build.c:sqlite3CreateIndex` instead applies StringToId,
ResolveSelfReference(NC_IdxExpr), ExprSkipCollate, then tests TK_COLUMN vs XN_EXPR.
The repair uses generated reductions and the existing linked resolver; it does
not add an evaluator or change planner selection. Parentheses are elided for
classification. StringToId converts only root STRING or the immediate COLLATE
operand when it is STRING, never through nested COLLATE nodes. TRUE/FALSE consult
actual columns before literal fallback. Unresolved identifiers still fail catalog
initialization; expressions retain original Lemon identity for existing consumers.

Independent review [l110](record:///status.md?card=card-e-l&v=110) found that the
initial d71e9c360234b240a2071a856aaa38b72a7e34b3 candidate recursively converted
nested COLLATE strings, unlike build.c1788–1794/parse.y1176. With a real column x,
`(('x' COLLATE binary) COLLATE nocase)` was misclassified as column x, losing rows
on forced reads. A string absent from the table is not a sufficient discriminator.
The corrected helper separates parenthesis elision from the bounded StringToId
operation. Schema classification can then retain its existing carrier contract;
no planner or physical-index special case is needed. Original d71 evidence remains
valid for its inputs but is not candidate acceptance.

Reproduce with explicit pinned source-ID-checked library (never host SQLite):

```
INDEX_ORACLE=/absolute/libsqlite3-oracle.so INDEX_FIXTURES=/owned/new-fixtures \
 python3 test/schema/capture-index-terms.py
INDEX_FIXTURES=/owned/new-fixtures timeout 80 node --experimental-strip-types \
 --test --test-concurrency=1 test/schema/index-term-semantics.test.mjs
```

Use a new owned fixture directory on capture. Eighteen fixtures cover three
encodings, NULL/boolean/numeric/string/expression/parenthesized/quoted-column
terms, boolean column precedence, unknown-column and malformed-schema negatives,
and root/immediate/deep STRING/COLLATE boundaries with real column-name strings.
PRAGMA index_xinfo supplies independent column-vs-expression classification;
public selected/forced reads compare typed cells and five metadata fields over
reset, with finalize/close and cancelled-publication/retry controls.

Revision-bound author evidence: before repair proc-ffcd9cb3e042 9/12, three
NULL corruption failures; after repair proc-ae83b38e705e 12/12; expanded boolean
literal/column suite proc-8686cec30ef5 15/15 and isolated explicit typecheck0.
Exact original packet witness proc-b5d514aacde6 returns INTEGER1 all3 encodings;
schema/UTF neighbors17/17. Native receipt and generated DBs remain under
card-e-h/sqlf-initial001/fixtures-v2, not bulky committed captures. Current
status records final candidate identity and verification. Nested-boundary capture
proc-cb8fc1057b80 ran before production correction: pinned18 fixtures, TS15 pass/
3 fail (nested classification). Corrected helper proc-c2f7174c398c18/18, typecheck0.
Fresh fixtures/receipt are retained in card-e-h/sqlf-initial001/fixtures-collate;
original packet and reviewer counterexample DBs are untouched. These finite results
are not full expression-index or SQLite compatibility approval. SQLF-0003 has
not been independently reduced to this cause; SQLF-0010 is separate.

## G31 selected-consumer follow-up

On base07ee60bd (tree8ea6a0ee), W313 and E status79 reproduce missing
rowid ORDER errors and automatic-index raw KeyInfo errors. Pinned select.c
1598–1620/8218–8228 builds ORDER KeyInfo with ExprNNCollSeq before WHERE
sorter elimination; where.c1131–1143 acquires ExprCompareCollSeq while adding
an automatic-index driving key. The TS repair preserves that ownership:
resolve ORDER expressions and acquire even when sorting is consumed, then omit
only sorter emission; check selected automatic keys before KeyInfo construction.
The shared callback-style acquisition moved to collation.ts, without annotation
validation or changed comparator registry. Resolver observers now assert retained
annotations/child resolution; public tests retain actual consumer errors. The
NEEDCOLL observer checks checked first-selected-argument acquisition, not an
unchecked return. Existing SQL/fixture reproducers are unchanged.

Author verification: proc-4fb50cd7351b75/75 across original ORDER/source
reproducers, resolver/derived-owner observers, context and original schema/WR
collation regressions; explicit owned TypeScript compiler and diff-check0.
Context adds all-encoding rowid/autoindex prepare errors twice, then override/
ordinary rowid metadata, typed INTEGER, ROW/DONE/reset and finalize/reuse.
Fresh pinned native proc-55d8bf9708b5 asserts manifest SourceID, read-only
original fixtures, both errors and both positive typed rows twice/reset,
finalize/close0 in all encodings. Native does not assert five metadata fields;
public context does. proc-3d1d072a1ec1 adds6 row-width autoindex/WR cases
and typecheck0; its nonexistent where-order-terms path added no cases.
proc-2555b08d511a automatic-build observation1/1. Partial command captures
are retained in card-e-h process evidence; current status supplies exact delivery
identity. Initial67/69 exposed two further stale projection/compound resolver
expectations; corrected semantic assertions, not product bypasses. No full-suite,
package/browser acceptance implied by these author checks. The finite consumer
correction is independently accepted in [E Review36](record:///review.md?card=card-e&v=36);
the separate single-path harness correction is accepted in
[Q31](record:///status.md?card=card-q&v=31). Combined local integration evidence
is retained in [G status](record:///status.md?card=card-g), not independent
reapproval. Original W313582 RED575/4/3 remains true on its input; subsequent
unchanged correlated-IN author passes under the same100s bound establish
variability, not a cause or retrospective pass. Final combined/full qualification
remains with W/V. INITIAL-001 and MANUAL-HEX closures remain bounded and distinct
from SQLF-0003 and grouped SQLF-0001; all359 mandatory OPEN dispositions remain.
