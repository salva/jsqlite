# SQLF-0005: exact original Window / CASE / vector projection

## Finite disposition

Seed1001, campaign-1001-1794414489020597924/query4, original UTF-8,
UTF-16le and UTF-16be only. Fingerprint
`e1fd204ca4cbc6a09d0221f41778d613b9fdae70faef1a90947f2892be956e88`.
The exact SQL and witness digest are in
[`sqlf0005-case.json`](../../test/select/sqlf0005-case.json).
Historical snapshot363eaa5e returned last INTEGER0 versus native INTEGER1;
that historical difference is preserved. G69 commit51cad9a241ccee05e5925e14af2d478268d9f6ca,
tree969721c210528ad3617f9f4a0f8238b3faa227c5, already returns native's17 rows,
REAL -0.35720124685737487, INTEGER count17 and INTEGER1. No runtime change,
SQL-text workaround, substitution or causal attribution to A7 is warranted.

[Independent c58](record:///status.md?card=card-o-b-c&v=58) approves the complete
original-three packet; [O21](record:///status.md?card=card-o&v=21) approves its
finite integration. c56's earlier missing durable artifacts were supplied by the
original author, not waived. The integrated ledger promotes only0005 to
`INDEPENDENT-ACCEPTED-O21-c58-G69-already-fixed-exact-three-occurrences`:
361 rows retained, OPEN356→355. Other360 rows/identities remain unchanged.
Historical native1/TS0 is preserved; this is already-fixed adjudication on G69,
not an A7 causal claim. SQLF0003 partial206 and other203, broader Window/CASE/
frame/native/caller and R1–R7 remain unclosed.

## Source owners and actual callers

Pinned SQLite3.53.4 identity remains `reference/sqlite/manifest.json`.
`window.c:selectWindowRewriteExprCb` (748–837) traverses surrounding expressions,
prunes owned Window functions and replaces column/aggregate terminals with
subquery result columns; it does not replace whole vector/CASE expressions with
independently computed row values. `window-rewrite.ts:sqlite3WindowRewrite` and
`vdbe.ts` outputBinding/outputEntry (1745–1767) bind live outer Window results
and lifted inner payload. `expressionWithTerminals` (2206 onward) consults the
exact reduction/register map recursively, including parenthesized vector fields
and CASE operand/WHEN/THEN/ELSE; `bindResolvedExpression` carries resolved field
identity to `compileExpressionTree`. Incompatible layers retain payloads rather
than joining by rowid. This is the shared compiler path, not a test evaluator.

`expr.c:codeVectorCompare` (697–789) checks width before emission, initializes
destination1, acquires left/right fields in order and continues ordered comparisons
only through equal non-NULL ElseEq; comparison affinity/collation is per field.
`vdbe.ts` vector branch (2550 onward) retains width-before-emission, initial1,
per-field comparison/ElseEq and NULL completion. `expr.c:TK_CASE` (5683 onward)
saves the simple-CASE operand, tests ordered branches with NULL treated as false,
emits only chosen THEN, and defaults to ELSE/NULL. The recursive CASE production
and compiler preserve these distinct semantic children and lazy branch ownership.
The original exercises those consumers together with COUNT's Window projection;
selected controls cover saved operands, NULL/error and affinity/collation boundaries.
This mapping does not certify every branch, composition, function or frame.
No new algorithm adaptation is introduced.

## Durable regression and reproducibility

`test/select/sqlf0005.test.mjs` uses the exact original SQL through public open,
prepare, columnType/column/columnMetadata, step, reset, finalize and close.
It compares typed bags with full multiplicities and all five metadata fields in
all three encodings; both runs must retain17 rows, count17 and last1. Existing
`test/fixtures/sqlf0004/*.db` are byte-identical original campaign1001 corpus
(36864 bytes each, hashes in its manifest); query4 reuses those bytes, without
changing query3 provenance or duplicating databases.

The compact native golden retains every distinct typed row and its multiplicity,
metadata and reset bag, not the report's first-five-row preview. Regenerate:

```
python3 -I -B test/select/sqlf0005-native.py /absolute/pinned/libsqlite3.so > golden.json
SQLF_NATIVE_LIBRARY=/absolute/pinned/libsqlite3.so timeout 100 node --experimental-strip-types --test --test-concurrency=1 --test-timeout=100000 test/select/sqlf0005.test.mjs
```

The wrapper authenticates the library digest and fixture bytes, then reuses
SQLF0004's public-C capture asserting version3.53.4/exact SourceID, read-only
open, reset/finalize/close0. The explicit external library digest is recorded in
the case JSON; no silent system fallback. The test also runs offline against
the committed golden. This exact data does not exercise every native helper
INTEGER/REAL/NULL/BLOB branch or qualify a general build/allocation profile.

Author verification on the delivered inputs:
- proc-1233b3822b7a: fresh explicit pinned native generation and recapture parity,
  exact original3 public regression1/1 (all5metadata, typed bags, reset, finalize/close).
- proc-202c3e5590bd: offline exact regression1/1 plus existing Window identity1,
  CASE predicate3, review33 callers72, BETWEEN4 and structure5:86/86 total,
  zero failures/cancellations/skips/todo. Each file serial with timeout100s and
  Node100000ms; batch600s. Then explicit admitted TypeScript noEmit timeout180s
  and git diff --check both exit0. Existing controls' native goldens are fixtures,
  not newly recaptured controls or an expanded conformance denominator.
- No runtime source changed. Manifest/packet identity and final verification
  receipts are recorded in [[card:card-o-b-a]] status; independent final
  adjudication is c58/O21 above; original author receipts remain revision-bound.
