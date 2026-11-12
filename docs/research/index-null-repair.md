Current finite acceptance: [E Review34](record:///review.md?card=card-e&v=34)
and [independent l112](record:///status.md?card=card-e-l&v=112) approve corrected
7777137f, not rejected d71. This supersedes delivery-time pending-review labels;
SQLF-0003 and SQLF-0010 remain separate OPEN obligations.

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
