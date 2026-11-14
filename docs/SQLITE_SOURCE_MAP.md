# SQLite source map

- `vdbeapi.c:bindText` / `vdbemem.c:sqlite3VdbeMemSetStr` →
  `vdbe.ts:bind` / `mem.ts:memFromPublic`: owned parameter bytes and connection
  encoding, but public caller supplies no MemLimits (unlike native connection
  SQLITE_LIMIT_LENGTH). maxResultBytes is result-only. Tests:
  `test/a21-contract.py`, `test/select/a21-binding-budget.test.mjs`;
  [A21 source/contract adjudication](research/a21-binding-budget.md).

- `vdbeapi.c:sqlite3_column_blob`/`sqlite3_value_blob` numeric fallback to
  `sqlite3_value_text` and `vdbemem.c:sqlite3VdbeMemStringify` → existing
  `Mem.stringify`, called by `vdbe.ts:columnBlob`. Resident TEXT/BLOB bytes are
  copied; numeric rendering leaves row value/type unchanged. Tests:
  `test/select/a16-column-blob.test.mjs`; [native comparison](research/a16-column-blob/README.md).
- `expr.c:sqlite3ExprCode` TK_STRING / `sqlite3VdbeLoadString` and
  `vdbeaux.c:sqlite3VdbeMultiLoad` → expression/PRAGMA `String8` producers;
  `vdbe.c:OP_String8` → existing Mem UTF8-to-database encoding dispatch.
  Superseded UTF8-only `String` path removed. `tokenize.c:CC_QUOTE` NUL stop
  → `tokenize.ts` quoted-token illegal span. Tests:
  `test/select/utf16-literal.test.mjs`; [source/branch evidence](research/utf16-literal/README.md).

- `prepare.c:sqlite3Prepare` error-finalize/success-ppStmt publication,
  `resolve.c:resolveSelectStep`/`lookupName` and `vdbe.c:OP_Init` retain their
  compilation/execution owners. `index.ts:ConnectionImpl.prepare` adds API-only
  validated entry/parse-return/schema/compiler/publication control checks, with
  unpublished VM finalize on late rejection. Native has no millisecond timeout
  option equivalent; synchronous JS does not preempt parsing or dispatch timers.
  Test: `test/acquisition/a15-prepare-controls.test.mjs`; [evidence](research/a15-prepare-controls.md).

- `main.c:openDatabase` / `btree.c:sqlite3BtreeOpen` /
  `pager.c:sqlite3PagerOpen` immutable branch → `index.ts:open` browser Fetch
  boundary → existing ImmutableStorage validation/residency. Native VFS opening
  is not HTTP acquisition: TS owns decoded byte caps, representation-aware length
  checks, transport abort/body cancellation and entry-relative publication
  checkpoints. CORS-hidden encoding defers framing to Fetch. Tests:
  `test/acquisition/a12-a14-red.test.mjs`, `a12-a14-boundaries.test.mjs`,
  `open-http.test.mjs`. [Rationale/evidence](research/acquisition-a12-a14.md).

- `window.c:sqlite3WindowRewrite`, `select.c:selectInnerLoop/codeDistinct` →
  `vdbe.ts:compileWindowSelectLowering` final result Found/IdxInsert before
  ORDER/OFFSET/LIMIT; `parse.y:distinct` → `parse.ts` standalone/arm DISTINCT
  flag excludes ALL. Coverage:
  `test/conformance/sqlf0003-window-distinct.test.mjs`, its pinned public-C
  `sqlf0003-window-distinct-native.{py,json}` typed/metadata corpus, and
  [bounded original-corpus evidence](research/sqlf0003-window-distinct.md).

- `expr.c:exprCodeBetween/exprCodeVector/sqlite3ExprToRegister` →
  `vdbe.ts:compileExpressionTree` saved scalar/vector registers and shared
  vector-SELECT carrier, synthetic GE/LE/AND; `resolve.ts:resolveAgainstSources`
  BETWEEN SELECT-width consumers. `row-vector/between.test.mjs` covers eager
  once-production/copy lifetime, all-encoding binding and lifecycle controls;
  [bounded native/public evidence](research/row-between-repair.md). No claim of
  full specialized IfTrue/IfFalse parity or native temp-register reuse.
- `expr.c:TK_CASE`5683–5743, `sqlite3ExprIfTrue/False` AND/OR/NOT and
  `exprCodeBetween` → `vdbe.ts:compileExpressionTree` explicit CASE predicate
  polarity/NULL contract, value-consumer boundary and ShortCircuit NULL branch.
  `row-vector/case-predicate.test.mjs` and compact pinned native goldens cover
  false/required/eager/NULL/NOT vector neighbors and scalar CASE value/error
  ordering in all encodings; [evidence](research/row-between-repair.md).

- `util.c:sqlite3DecOrHexToI64` / `expr.c:codeInteger` →
  `integer-literal.ts` lexical signed64/status and negFlag; `vdbe.ts`
  generated INTEGER/unary and legacy token lowering. `vdbemem.c:valueFromExpr`
  consumes shared status separately in DEFAULT/probe extraction.
  `parse.y` INTEGER/GetInt32/EP_IntValue + `expr.c:sqlite3ExprCompare` and
  `sqlite3ExprIsInteger` → `resolve.ts:expressionStructurallyEqual` and
  `vdbe.ts:expressionIntegerOrdinal` → `resolveCompoundMergeOrder`
  (pre-lowering EP_IntValue admission, caller-only outer COLLATE stripping,
  recursive unary recognition retaining inner COLLATE, then structural fallback; never runtime signed32 membership).
  Tests: `signed-hex.test.mjs`, native capture `capture-signed-hex.py`;
  grouped admission propagates codeInteger errors through `simpleGroupShape` →
  `aggregateShapeSupported` → `compileAggregateSelect`; original-fixture
  `sqlf-0001-grouped.test.mjs` / `capture-sqlf-0001.py`
  ([finite source and native evidence](research/sqlf-0001-grouped.md));
  [source/caller comparison and finite evidence](research/signed-hex.md).

- `build.c:sqlite3CreateIndex/sqlite3StringToId`,
  `resolve.c:sqlite3ResolveSelfReference`, generated `parse.y` expression productions
  → `resolve.ts:resolvedIndexExpressionCarrier` (parenthesis elision separate from
  root/immediate-COLLATE-child StringToId) → `schema.ts` explicit index terms.
  `expr.c:sqlite3ExprAddCollateToken` → resolver/lowering annotation retention;
  `sqlite3ExprCollSeq/sqlite3BinaryCompareCollSeq` → vdbe.ts collation,
  binaryCollation and functionArgumentCollation acquire selected comparators.
  `select.c:updateAccumulator` NEEDCOLL branch → aggregate construction and
  ordinary/derived AggStep lowering reuse functionArgumentCollation's registry
  flag gate; `index-collation-context.test.mjs` covers count/sum/avg positives,
  min/max negatives and independent DISTINCT/ORDER consumers in all encodings.
  Projection is not comparator consumption. ORDER alias/ordinal substitution
  retains result COLLATE wrappers, including overridden annotations.
  `select.c:sqlite3Select` initial ORDER KeyInfo / `sqlite3KeyInfoFromExprList`
  → single-table ORDER resolution acquires before rowid/index sorter elision;
  `where.c:constructAutomaticIndex` ExprCompareCollSeq →
  `where-plan.ts:automaticIndexDescriptor` checked driving-key acquisition.
  `collation.ts:requireCollation` owns their shared callback.c missing-comparator
  error. Original ORDER/source-resolution reproducers and context all-encoding
  rowid/autoindex errors, binary override and reuse cover these boundaries.
  `callback.c:sqlite3LocateCollSeq` init.busy → `schema.ts` structural layout vs
  physical KeyInfo; `where-plan.ts:btreeLoops` keeps unavailable forced-index
  rejection separate. Tests: original `row-width-unsupported-collation` and
  `row-width-wr-unknown-collation`, plus `index-collation-context.test.mjs`
  (all encodings, metadata/typed reads/reset, cancellation/cache/close and query
  availability). [Regression evidence](research/index-null-repair.md).
  Tests: `test/schema/index-term-semantics.test.mjs`, pinned native generator
  `test/schema/capture-index-terms.py`. [Scope/evidence](research/index-null-repair.md).

- `resolve.c:resolveSelectStep` result `NameContext.pNext`, `select.c:multiSelectValues`
  and `columnType` TK_SELECT branch → `resolve.ts` per-row `valuesRowPlans` and
  enclosing rightmost-result descriptor; `vdbe.ts:compileScalarSelect` consumes
  linked row plans on the existing shared builder/destination. Tests:
  `linked-values.test.mjs`, unchanged `row-vector/subquery-consumers.test.mjs`;
  native capture `capture-linked-values.py`. [Owner comparison/evidence](research/linked-values.md).

- `parse.y:967-973` LIMIT production actions → `parse.ts:selectFromReduction`
  direct expression roles, swapping only for exact `limit_opt ::= LIMIT expr COMMA expr`.
  `select.c:2517-2565` and `expr.c:3890-3985` downstream zero-guard/scalar normalization
  remain unchanged. Tests: `test/parser/limit-production.test.mjs`,
  `test/conformance/limit-offset-adjudication{,-cases,-native}.{mjs,py}`;
  source-owned A8/SQL-01 repair evidence: [[card:card-e-b]].

### Retained input with enclosing aggregate/window rewrite

`resolve.c:1356–1380` assigns aggregate depth by argument SrcList;
`window.c:selectWindowRewriteExprCb/sqlite3WindowRewrite` moves grouped production
below window execution. `vdbe.ts:compileWindowSelectLowering` preserves that owner
for retained sources: source coroutine → positioned `compileAggregateSelect`
input on the same builder → grouped payload → window buffer. Existing resolver
`aggregateUses` is consumed, not recomputed from SQL text. Original complete
CTE/window/outer-only SUM queries, LIMIT0/fractional and local-argument controls:
`select-linked-scalar-preparation-owner.test.mjs`. Whole-query native adjudication
and command qualifications: [card status](record:///status.md?card=card-t-c).

### Retained VALUES scalar children

`expr.c:sqlite3CodeSubselect` (3934–3963) normalizes scalar LIMIT then delegates
through the same Parse to `select.c:sqlite3Select` / coroutine SrcItem production.
`vdbe.ts:compileScalarSelect.compileSubquery` admits retained VALUES to existing
`compileDerivedProducer`; its scalar consumer uses `computeScalarLimitRegisters`,
while ordinary derived consumers keep ordinary LIMIT coercion. No physical scan
of transient CTE descriptors. `compound-values-unsupported.test.mjs` checks exact
nested WITH, multirow FIRST, LIMIT 0/fractional, names/types and reset;
`cte-admission.test.mjs` covers original witnesses across encodings and atomic
negatives. Evidence: [card status](record:///status.md?card=card-t-c).

### Ordinary ALL expression destinations (CF03)

Native producer `cf03-cte-native.py` keeps its SQL/metadata/two-reset/error witness; `cf03-native-provenance.py` qualifies the consumed library before SQL. `tools/test/cf03-paired.py` binds compared native/public behavior to exact library/source/fixture/producer hashes; `cf03-provenance-test.py` rejects actual wrong-source and wrong-profile libraries. Historical exact979c provenance is retained; fresh Linux ELF qualification is intentionally fail-closed and compiler-bounded. [Boundary/build/regression evidence](research/cf03-native-qualification.md).

Scalar compound metadata in compileScalarSelect's compileSubquery consumes
`linked.compoundArms[0].result[0].descriptor`, preserving the leftmost resolved
expression rather than invoking the single-arm metadata resolver on a whole
compound. Upstream: select.c columnType/generateColumnNames; expr.c
sqlite3CodeSubselect; resolve.c sqlite3ResolveSelectNames. Existing scalar-child
case290 covers distinct arm names/sources and NULL/Exists/reset. Filtered
source-free ALL arms also route through compileWideSubquery/compileCteUnionAll's
existing per-arm scalar WHERE producer and shared destination/limit. Case300
covers scalar/EXISTS/IN over false-left/true-right arms. Native whole-query and
full scalar-child regression evidence: [[card:card-t-c]] status513.

`expr.c:3956–3963` passes the same Parse into sqlite3Select. Physical
`compileTableSelectProducer` wide-child callers supply schema alongside the
linked plan and positioned binding. `join-retained-compound-contracts.test.mjs`
checks public vector/EXISTS compound paths, correlated replay, Once/reset,
skipped/reached errors and resource refunds. G15 evidence: [[card:card-t-c]] status509.

Expression SELECT children inherit the enclosing lexical WITH frame during CTE
lowering. Each compound arm resolves its own derived transient Table; terminal
arm resolution must not reuse a different arm's binding. The ordinary-derived
flatten adapter leaves CteUse sources to CTE dispatch (MATERIALIZED is upstream
restriction 28; other CTE modes retain their existing specialized producer).
Materialized arm readers consume the same compound LIMIT/OFFSET stop helper as
ordinary arms, so Mem/Exists stop before later-arm evaluation. Single-field
retained CTE aggregate consumers enroll their duplicate reader as the existing
`compileAggregateSelect` positioned input, preserving linked transient identity,
CteUse fill sharing and AggInfo WHERE/group/HAVING ownership. Shared arm limits
are consumed by aggregate output, never by its input scan. Metadata expressions
use resolver descriptors; direct payloads retain child origins. Regression:
`cte-expression-compound.test.mjs`; [paired native/evidence](research/card-t-c-cf03.md).

`select.c:2980–3065` TK_ALL recursive sqlite3Select arm calls map to `compileCteUnionAll` aggregate/table/scalar owners sharing SelectDest and compoundLimit. `expr.c:3885–3985` maps to `compileWideSubquery` Mem/Exists initialization, conditional Once and normalized scalar LIMIT/OFFSET. The scalar expression caller uses this linked path instead of independent restricted physical-arm dispatch. Tests: `compound-aggregate-destinations.test.mjs`; [bounded evidence/removal map](research/card-t-c-cf03.md). Ordered merge, window expression arms and recursive queue are not migrated by this slice.

### Materialized CTE consumer containment (CF01)

`select.c:8100–8140` materializes; `8292ff sqlite3WhereBegin` and
`wherecode.c:2627–2688` own residual filtering, distinct from ON.
`vdbe.ts:compileCteDerivedSources` enrolls explicitly MATERIALIZED noncompound
source-free SELECT/VALUES and single physical/aggregate children in
`compileResolvedTableProducer`: linked transient identity -> callable Once fill ->
`compileInnerTableSelect` retained cursor, shared WHERE/expression/delivery owners.
`select.c:8080–8140` maps CteUse sharing to a shared fill plus OpenDup per occurrence;
`wherecode.c:1538,2781` / `where.c:7677ff` supply LEFT match/null completion;
`expr.c:364,424ff` supplies affinity/collation through linked descriptors;
`selectInnerLoop/pushOntoSorter/generateSortTail` maps to shared delivery's collection
and final ORDER/OFFSET/LIMIT phases. Manual predicate/join/sort-limit admission is
bypassed for this enrolled slice, not removed from remaining window/set fallbacks.
[Boundaries, source-owner/removal map and native-first cases](research/retained-constant-composition.md).
`select.c:5315` CTE/correlation guards map to `disableUnusedRetainedResults`;
actual retained CTE identity prevents NULLing unused child expressions.
The singleton physical-derived coroutine in `compileDerivedProducer` also invokes
that primitive after original validation and parameter retention, before its
`compileInnerTableSelect` body. `singleton-retained-demand.test.mjs` covers the
no-ORDER witness, demanded/star errors, missing-name validation and bind numbering.
`materialized-cte-linked-consumer{.test.mjs,-native.py}` covers completed filtering
and unused-child error phase/reset with ordinary-derived pruning controls;
`materialized-cte-filter-containment{.test.mjs,-native.py}` retains remaining
boundaries. [Rationale and evidence](research/cf01-containment.md).

### WR declaration ownership

`prepare.c:corruptSchema/sqlite3InitCallback` and `build.c:sqlite3CreateIndex/convertToWithoutRowidTable`
map to `schema.ts:schemaDeclarationError`, load-local WR `implicitIndexDefinitions`
and `attachmentDefinitions`. Raw declaration terms retain actual column identity,
ordinal and conflict/list order across physical PK compaction and root attachment.
Ordinary rowid timing and existing STAT4 ownership remain unchanged. Affected
PK-name and explicit-index link/root errors retain object context and ordering.
[Source comparison and typed native/public controls](../test/schema/wr-declaration-README.md).

### Joined implementation-level continuation ownership

`whereInt.h:WhereLevel`53–113 maps to the local `WhereLevel` in
`vdbe.ts:compileInnerTableSelect`: `iFrom` is FROM identity, nesting is array
position, `pWLoop` is the selected algorithm, `iLeftJoin` is match state,
`inRestart`/`prefixLoop` own IN and prefix continuation, and separate `pRJ`
owns RIGHT match-set/subroutine state. Stage-specific `nextAt`/`advanceAt`
retain address/end-control relationships rather than a common exit policy.
`wherecode.c:filterPullDown`1391–1437 borrows the initiating exit only during
ready later filters; `where.c:sqlite3WhereEnd`7534–7554 resolves/replaces RIGHT
continuation before Return. Reverse normal unwind and forward RIGHT drain stay
distinct. Full ops/targets/register allocation witnesses including strict prefix
retry and two-filter borrowed/restored targets:
`test/conformance/where-level-representation.test.mjs`. The G30 `codeInteger`
negFlag delta and traversal-reference relabeling are exhaustively derived in
[WhereLevel reconciliation](research/where-level-g30.md); full equality and
register/target/reference sensitivity remain required. Evidence and remaining
acceptance gates: [[card:card-s-b-a-a-b-a-a-a]] status.

### Descriptor-owned resolver lookup

Pinned `resolve.c:resolveExprStep`1160ff / `callback.c:matchQuality`299–325
map to resolver lookup using existing `functions.ts` name/arity descriptors.
Catalogued scalar/date/math/JSON spelling and arity lists are removed from
resolver policy. `func.c`3312–3316 one-argument min/max aggregate overloads
remain distinct from scalar variadic descriptors, including OVER eligibility.
Paired `function-descriptor-resolution-native.py` / `.test.mjs` cover exact
errors, metadata/storage and reset/rebind in three encodings. Noncatalogued
aggregate/window branches remain specialized; evidence: [[card:card-t-c]] status.
`function-registration-boundaries{,-native}` additionally compares the finite
catalog with pinned registrations and tests date/JSON zero/one/edit boundaries.
Descriptor minima reflect callback.c registration matching, not body shape rules.
`json.c:jsonSetFunc/jsonReplaceFunc/jsonRemoveFunc` map to json.ts shared
sync/async edit primitive: argc0 returns NULL, then edit oddness precedes NULL
and parse checks. `date.c:strftimeFunc` and `jsonExtractFunc` short-arity NULL
branches use existing date-time.ts/json.ts execution, not prepare-time rejection.

### Function-expression construction

`parse.y` function reductions -> `expr.c:sqlite3ExprFunction` ->
`parse.ts:productionAction`: count ExprList elements at reduction, reject more
than 1000 before resolver/compile callers. Original name token spelling is kept;
ORDER BY and FILTER/OVER do not contribute arguments. Generated bottom-up
reduction preserves inner construction before outer resolution. Paired
`function-descriptor-resolution-native.py` / `.test.mjs` cover boundaries,
unknown/registered names, quoted tokens and competing errors across CTE/VALUES/
view/public and direct parser entrypoints. Evidence: [[card:card-t-c]] status485
and current status; internal SQLite nested-parse exemption is not a public mode.

### Resolver scalar-width callbacks

`resolve.c:resolveExprStep`1392–1420 walks nested SELECTs in their NameContext;
`expr.c:sqlite3SubselectError/sqlite3VectorErrorMsg`3495–3527 owns scalar width
errors. `resolve.ts:resolveAgainstSources` keeps consumer width explicit: function
and COLLATE child callbacks forward the node only, not the array index. Scalar,
parenthesis, vector comparison and IN rules remain distinct. Paired
`select-collate-scalar-width-native.py` / `.test.mjs` preserve the original
`SELECT (SELECT 1) COLLATE binary` discriminator plus exact invalid-width errors,
five metadata fields, INTEGER storage, DONE/reset/rebind across three encodings.
Correction evidence and remaining scope: [[card:card-t-c]] current status.

### Window CASE terminal binding

`window.c:selectWindowRewriteExprCb` (748–826) retains CASE structure while
rewriting column/aggregate terminals; `expr.c:TK_CASE` (5683–5748) evaluates
base/WHEN/THEN/ELSE through those terminals. `vdbe.ts:bindResolvedExpression`
now traverses CASE children for `window-source` too, using the existing linked
payload location callback rather than leaving physical column leaves unchanged.
Paired `select-review32-boundaries-native.py` / `.test.mjs` cover simple CASE
mixed NULL/REAL/TEXT/BLOB ordering, searched CASE column reads in WHEN/THEN/ELSE,
three encodings, five metadata fields and reset; they also bound repeated/empty
scalar/EXISTS/IN caller parity. `json-group-numeric-types.test.mjs` checks current
JSON `text` / REAL0.0 aggregate relay storage against pinned controls.
Revision-bound RED/GREEN evidence: [[card:card-t-c]] status470 and current status.

### Retained window-derived predicate binding

`select.c:tag-select-0488`, `window.c:sqlite3WindowCodeInit/CodeStep` and
`vdbeaux.c:MakeLabel/ResolveLabel` -> retained `compileDerivedProducer` setup,
entry and drain labels plus `compileWindowSelectLowering`'s explicit `exitLabel`.
The caller allocates these targets before child emission; setup enters the
unmoved child and completion bypasses late subroutines into the parent drain.
No child Halt scan or first-instruction copying remains. Structural and typed
public controls share `select-window-payload-binding.test.mjs`; d196 closes the
nonzero-parent-PC construction witness at starts0/7. Independent caller review
and whole-candidate enrollment remain open (not whole-window compatibility).
See the [authenticated finite matrix](research/card-t-a-select-seams.md#finite-obligation--caller-matrix).

`resolve.c:lookupName/resolveSelectStep` -> `vdbe.ts:resolveTransientArm` parent
carrier; `expr.c:sqlite3ExprCodeTarget` TK_COLUMN/TK_REGISTER -> shared
`bindResolvedExpression` with scalar producer-row `ResolvedExpressionBinding`.
`compileDerivedProducer` maps the linked source/column ordinal to the window
materialization payload without local spelling lookup. Projection consumes the
parent plan's expanded result/source ordinals; ORDER consumes `orderResultColumns`
(alias/ordinal substitution) or `resolvedExpressionCarrier` for a source read.
The retained admission is direct payload projection/ORDER only, not computed
expression execution. Explicit ORDER collation precedes inherited EList collation.
Entry/exit remains the separate explicit-label contract; see d196's witnesses.
Native/public regression: `select-window-payload-binding-native.py` and
`select-window-payload-binding.test.mjs` (BETWEEN/IN/CASE, three encodings,
INTEGER, five metadata fields, DONE/reset). The mixed physical/JSON branch likewise uses the complete parent plan for result/ORDER/predicates and physical-only positioned argv carriers; only module ordinal/rowid-to-register layout remains local. Native/public controls: `select-mixed-json-binding{,-native}` plus existing mixed binding/readiness/USING suites. The bounded zero-source derived aggregate also consumes retained parent/source plans: `resolve.c:lookupName/resolveAlias` → `resolvedExpressionCarrier`; `expr.c:TK_REGISTER` → source-ordinal producer registers; `select.c:updateAccumulator/selectInnerLoop` → FILTER/ORDER/argument/step then finalized HAVING/destination. No local spelling resolution remains in that branch. Single-candidate DISTINCT/sort storage elision retains expression evaluation, not general multirow planning. Tests: `select-zero-source-binding-native.py`, `select-zero-source-binding.test.mjs`. Revision-bound evidence and remaining whole-delta gates: [[card:card-t-c]] status.
The derived-first/physical-second materialized join consumer likewise resolves
its parent through `resolveTransientArm`, maps source[0] to producer-row registers
and source[1] to the positioned physical cursor, and binds result/ORDER/ON via
that same carrier. No local ambiguity/affinity/collation reconstruction remains.
`select-derived-physical-binding-native.py` / `.test.mjs` cover nullable derived
payloads, physical and derived ordering, LIMIT/OFFSET and reset across encodings;
this is not outer-join/null-extension or selected-index ownership acceptance.

### Derived VALUES / joined merge resource observers

`vdbemem.c:sqlite3VdbeMemSetStr` → Mem.#ownBytes admission before publication;
`where.c:constructAutomaticIndex`1180–1222 → vdbe.ts automaticLevels Once/build
and shared OpenAutoindex arena; `select.c` compound sorters → SorterCursor.
`derived-values-registers.test.mjs` and `join-retained-compound-contracts.test.mjs`
separate live producer/arena ownership from sorter logical bytes and check actual
below/at admission boundaries, saved errors and cleanup across encodings.
[Ownership rationale/evidence](research/join-retained-compound-contracts-evidence.md).

### Ordinary aggregate and selected-INNER resource fixtures

`func.c:minmaxStep/minMaxValueFinalize` independent argument/best/publication →
`extremaDefinition`, `AggregateContext`, AggFinal and budget-backed `Mem` copies;
`where.c:constructAutomaticIndex` OpenAutoindex/build → shared INNER lowering and
`PrivateBlobkeyPages` admission. `aggregate-group-lifecycle.test.mjs` checks whole
live peaks, peak−1 rejection and error/reset/refund; `multisource-inner-order.test.mjs`
keeps zero-cap streaming CROSS and rejects zero-cap selected automatic storage;
`aggregate-where-chinook.test.mjs` checks selected counters and live/refund contract
without closing the diagnostic schema. [Ownership/source and pinned-path evidence](research/card-s-i/review27-resource-reconciliation.md).

### MakeRecord conversion and register ownership

`vdbe.c:OP_MakeRecord` retains live input registers while producing output →
`where-plan-analysis.test.mjs` descriptor input/filter/scratch/record accounting,
original-cap negatives and below/exact replacement controls. These internal
programs use the current UTF8-byte `String8` producer, which converts to database
encoding before MakeRecord; they do not assume the removed JS-string `String`
opcode or charge a second encoding conversion. Nonnumeric TEXT with numeric
P4 affinity separately exercises actual scan scratch and release-before-filter
replacement. Packed publication is checked after all input fields are replaced,
including TEXT/BLOB content and identity on reset/replay. See
[finite M-1 adjudication](research/m1-descriptor-vm.md). Native
`where.c:wherePathSatisfiesOrderBy` partial matched-prefix return → joined-order
outer-prefix positive, inner-only and collation-mismatch negatives in that file.
`without-rowid-joined.test.mjs` separates zero-quota input rejection from measured
whole-operation H−1 first-step rejection and H native typed rows/five metadata
on reset/replay; the exact-query manifest-checked producer is
`capture-without-rowid-joined.py` (`boundary` controls). OP_Column persistent
TEXT / sqlite3VdbeMemCopy nonstatic ownership → independent TEXT recovery
positive Mem highwater, exact native typed bags and refunds; same-cap numeric
survival remains distinct. Caller `vdbe.ts` multiOrderConsumed requires full
ORDER equality, not the partial prefix1. `joined-order-boundary.test.mjs` maps
the actual caller boundary to pinned native ordered typed rows/five metadata,
selected index work and sorter/no-sort witnesses across encodings/reset:
nonunique nullable outer `m.a` proves only1 of2, whereas outer rowid followed
by the represented inner key proves2. `capture-joined-order-boundary.py` reuses
the existing read-only advanced-index fixtures. Revision-bound W198 evidence
and outstanding independent acceptance: [[card:card-s-c-d-e]] current status.

`vdbe.c:OP_Insert` retains packed input across `sqlite3BtreeInsert`; the bounded
logical ephemeral carrier retains separate copied cells. `EphemeralIndexCursor.insert`
sizes through existing `Mem.diagnostic().byteLength` (borrow-checked prefix+nZero,
`vdbemem.c:sqlite3ValueBytes`), without calling `sqlite3VdbeMemExpandBlob`'s TS
counterpart `blobValue`, then admits logical bytes before MemCopy, unwinds partial copies/checkpoint failure,
and commits sequence/positions only after successful insertion. Original UTF8
INTEGER7/TEXTabc witness now observes register3 + packed71 + logical11 =85;
original81/82 remain rejection controls,84/85/86 prove the current boundary.
`record-insert-overlap-review.test.mjs` and `ephemeral-insert-admission.test.mjs`
cover atomic admission, copy/checkpoint rollback, copied lifetime, sticky/reset,
retry and close refunds. This is a logical representation adaptation, not native
Btree allocation equivalence; source comparison and results: [[card:card-f-a-b]] status.

`vdbe.c:OP_MakeRecord` live input affinity then separate packed output,
`utf.c:sqlite3VdbeMemTranslate` allocate-before-free and endian writable swap,
`vdbemem.c:sqlite3VdbeMemCopy` nonstatic writable copy → `Mem` backing admission,
`VdbeStatement` MakeRecord scratch/record owners and `PrivateStateByteBudget`
categories. `test/value/record-pack.test.mjs` directly observes all three
categories and old/new transitions across UTF8/16le/16be, exact153/154/155
UTF16 packing bounds, original147/148 rejection controls, zero-entry admission,
error identity/reset and independent survivor. Logical scratch remains an
additional conservative allowance, not a native malloc measurement. Original148
success observer predates register ownership; correction provenance and actual
checks are in [[card:card-f-a-b]] status. Backing-production failure/borrow/copy
controls remain in `private-demand-observation.test.mjs`.
`makerecord-controls.test.mjs` maps actual admitted scratch/record boundaries to
VM `#privateControl`/`#checkControl` cancel/deadline detection and halt/reset
cleanup: all encodings, saved error identity, detached survivor and skipped
zero-byte-quota path. These deterministic budget-boundary probes exercise the
TS control adaptation, not native interrupt timing parity; record-admitted
controls are observed at the next VM check after synchronous packing.

### Local standalone filter boundaries

`where.c:sqlite3ConstructBloomFilter` current build versus later LEFT/LTORJ/IN
exclusions → `vdbe.ts` local Bloom enrollment and `bloomPullDownEligible`.
`wherecode.c` local Filter addrNxt versus filterPullDown borrowed continuation →
`emitBloomProbe` next-IN/outer fixup (NULL equality remains level exit).
Independent native capture/actual public SQL regression:
`docs/research/where-bloom-boundaries-{native.py,real.mjs}`; bounded evidence and
remaining frame obligations: [boundary research](research/where-autoindex-boundary.md).
`filterPullDown` live Affinity/IPK MustBeInt → `emitBloomProbe` consumed eligibility,
borrowed failure target and later authoritative seek. Existing capture
`--semantic-probes` plus baseline consumer exercise heterogeneous independent
pulled probes with pinned native on/off placement, typed rows and reset across
encodings; `where-autoindex-semantic-probes.test.mjs` retains enrollment controls.
This is representative semantic-boundary evidence, not every safety permutation;
exact results and remaining acceptance are in [[card:card-s-j-c]] status.
`whereLoopAddBtreeIndex`/`whereCheckIfBloomFilterIsUseful` nSkip equality now maps
to descriptor enrollment; `sqlite3ConstructBloomFilter` all-nEq physical-field
build and `filterPullDown` nSkip consumer skip map to vdbe build/probe owners.
The two-skip boundary asserts local build Once controls and positioned
probes separated by the first authoritative seek, with native/public rows.
The boundary drivers retain the unhinted range workload as native SCAN/no-filter
control; an additional explicit `INDEXED BY ab` range witness asserts native
ANY(a)/b>? and actual TS nSkip>0/no-filter selection. This is SQL-directed access,
not unforced planner parity. Neither range control covers filterPullDown's nSkip
branch (no WHERE_COLUMN_EQ). Mixed inner/local-LEFT two-Once/separate-continuation
execution remains separately mapped to native EQP, EXPLAIN and public typed rows.
F2 input/placement reconciliation and exact evidence: [boundary research](research/where-autoindex-boundary.md).

### Execution observation identity

`vdbeaux.c:sqlite3VdbeRewind`/`sqlite3VdbeReset` ready/run lifetime →
`VdbeStatement.step/reset` production-private identities. Opaque realm-local IDs
distinguish executions and retained programs; reprepare preserves execution but
replaces program identity. No cross-worker identity or native pointer is implied.
Frozen snapshot/reset/done/concurrent-statement controls:
`test/select/vdbe-private-continuation.test.mjs` (owned String backing plus
independent sorter-key budget, preserving exact continuation work; F1 evidence
in [[card:card-s-j-c]] status); VM dispatch entry records
unique actually entered TS opcodes separately from retained-program emitted
opcodes. Snapshots detach/freeze both arrays and reset clears entered history;
entry is not successful-completion evidence. Filter-to-cursor candidate tracking
resolves rejection at failed Seek or first IndexPrefixEnd, not duplicate exhaustion;
`test/value/filter-probe-observation.test.mjs` covers both rejection branches,
duplicate matches and reset. Once build-exit observation and covered source
cursor reads map to `where.c:constructAutomaticIndex` fill-loop/covering ownership;
`test/value/automatic-build-observation.test.mjs` distinguishes failed partial
builds from completion and detects a deliberately introduced postbuild table read.
Version1 work contract is asserted by the actual consumer runner, including empty
builds (emitted FilterAdd is not dispatched).
`btree.c:accessPayload` caller buffer → `PrivateBlobkeyCursor.withPayload`
await-owned copy: existing payload+64 charge now publishes live/highwater
`payloadScratchBytes`/`payloadScratchHighwaterBytes` on the shared budget.
This is a subset of aggregate bytes, not all scratch/Mem. Paused callback and
failure/refund controls: `test/value/private-demand-observation.test.mjs`;
actual SQL release zero-check: `where-autoindex-baseline.mjs`. Native uses
caller storage; the TS copy bounds page borrows across awaits, without changing
seek/record semantics. Native `where.c:wherePathSatisfiesOrderBy` matched-mask/order-distinct rowid
prefix continuation → `where-plan.ts:joinedOrder` and ordered solver call.
Multi-source ORDER retains local full-scan/range rowid direction; consumed IPK
one-row loops do not disrupt the prefix. Ordinary dependent-IPK native/public
placement now enrolls both filters, while CROSS remains a separate continuation
control. Ascending/descending prefix and wrong-leading-loop regressions:
`test/conformance/row-width-output-adjust.test.mjs`. Expression-index and WR
extensions remain conservative. See [[card:card-s-j-c]] status for exact evidence.
`vdbeaux.c:closeAllCursors`/Halt
maps to VM halt-owned cursor/filter/Once release snapshots; Bloom storage size
comes directly from `PrivateBloomFilter`. The existing receipt runner's
`AUTO_REAL_SURVIVOR=1` invokes `where-autoindex-real-survivor.mjs`: independently
paused SQL owner survives done/reset/finalize and post-row cancel/timeout, with
unchanged live snapshots and complete native row continuation (automatic and
persistent standalone). Positive INNER/LEFT now use the same owner. A bound
unlimited LIMIT exercises actual reset/rebind with native rows and retained
program identity. Separate connection runs mark the database zombie with two
live resource owners, finalize the first, reject new prepare and resume the
independent survivor to complete native rows. Parameter-sensitive standalone
reprepare uses `where-autoindex-real-reprepare.mjs` and the same owner: native
STAT4 expiration/replacement, positive actual filter work, native rows/metadata
and ordinary/zombie lifetime controls. The independent C capture requires native
BLOOM FILTER and SQLITE_STMTSTATUS_REPREPARE; LIMIT rebinding remains distinct.
The same owner schedules work-limit failure inside actual replacement planning
before publication (prepare.c failed LockAndPrepare branch), checks retained plan,
saved-error reset/finalize, balanced failed-entry accounting and live independent
survivor. This is not partial-allocation or exhaustive construction-fault coverage.
Evidence:
[[card:card-s-j-c]] status. `where-autoindex-real-progress.mjs` uses the existing
`VdbeHostAdmission.checkpoint` seam to cancel/expire automatic build after an
insert and probe after positive progress; standalone observes FilterAdd before
any probe for build and positive FilterAdd/probes for probe. Both require exact public/saved errors,
release, independent survivor and native-result retry.
`where-autoindex-real-page-fault.mjs` injects second-page allocation failure via
the existing arena hook; `where-autoindex-real-filter-fault.mjs` fails filter
initialization after reservation and before publication, including standalone.
Multi-filter pulldown cases select the second actual filter allocation after
positive prior filter bytes/adds. Progress controls associate add/probe calls with
the selected filter object and drain public steps until interruption: a dependent
local build may follow earlier probes, unlike grouped independent construction.
Native grouping/readiness remains in where.c:sqlite3ConstructBloomFilter and
consumption in wherecode.c:filterPullDown; no runtime lowering change here.
These source-owned serial controls restore hooks/clock in finally. Native
`vdbe.c` interrupt checks and `vdbeaux.c` Halt own exit/cleanup, not the adapter.
Record allocation, selected/offpath corruption, exhaustive reprepare/close and
page/scratch/Mem observation remain pending.
`where-autoindex-real-capacity.mjs` exercises the actual public maxPrivateBytes
limit at measured whole-execution H−1/H/H+1 (build and probe scratch included),
including positive INNER/LEFT covering consumers (`inner`/`original` receipts).
`assertPositiveCoveringWork` checks their actual build/probe/covering path and
positive record/scratch/Mem/payload/page highwaters (individual peaks, not
simultaneous maxima), plus zero live backing categories on release. Evidence:
[[card:card-s-j-c]] status. No engine allocation algorithm changes for this coverage.
with independent live SQL survivor, exact native rows/metadata, no below-boundary
row and preserved public limit/cause/reset identity. The same real driver now
separately exercises maxEntries and maxKeyBytes boundaries. Demand observation
is owned by existing admission points: packed arena newEntry/fillCell and
unpacked cursor moveto; sorter insert/bounded replacement; ephemeral/FIFO/
priority/IN/RowSet policies. Maxima across per-cursor policies are not summed;
byte ownership remains aggregate. `private-demand-observation.test.mjs` checks
shared cursor max semantics; actual fixture controls include packed and sorter
limiting branches and encoding-dependent unpacked target byte demand. The same
capacity driver exercises standalone filter/sorter H−1/H/H+1 for all dimensions.
Two-filter independent/grouped and dependent/local witnesses use the native-first
`where-autoindex-capture.py --capacity-order` variant: a complete expression-key
sort reaches whole-execution demand before publishing rows. The existing helper
asserts 20000 live filter bytes in the independent survivor and distinct released
limited owners; `where-autoindex-capacity-enrollment.test.mjs` preserves admission.
This is bounded pre-publication capacity evidence, not a guarantee that a streaming
query cannot return earlier rows before a later allocation fails. Evidence and
failed transfer hypotheses: [[card:card-s-j-c]] status and boundary research.
Physical backing page lifetime (`pager.c` page acquisition/close; private arena
append/installPage/close) maps to budget packedPages/packedPagesHighwater; retained freelist
pages count as owned, renumber/reuse does not allocate. Partial open and two-live
arena tests in `private-demand-observation.test.mjs`, plus actual progress/release
controls, distinguish positive live pages, peak and zero-after-halt. This is not
persistent Pager cache or total heap accounting. Construction-only installPage
append (not replacement) now also records its backing allocation; this closes an
observation gap exposed while preparing corruption controls.
`vdbe.c OP_MakeRecord` sizing/allocation failure maps to actual packRecord
allocator-failure controls in `where-autoindex-real-record-fault.mjs` (partial
build, first/saved error, release and independent survivor/retry). The same original
consumer runs both ordinary cleanup and a secondary diagnostic thrown after actual
owned Bloom release; `vdbeaux.c:closeCursorsInFrame` / TS halt loops retain exhaustive
cleanup and failed-step primary precedence. This bounded diagnostic-after-release
schedule does not cover a destructor failing before release; evidence and receipt
identity: [[card:card-s-j-c]] status74 and current status. The original consumer
also enrolls native INNER witnesses for record/page faults and confirmed build/
probe cancellation/deadline, preserving first-error/reset/retry and independent
survivor checks. Enrollment regression: `where-autoindex-enrollment.test.mjs`.
`where-autoindex-real-corruption.mjs` traces actual consumed index cells, damages
a selected cell pointer and broad index backing, versus an untraversed page-one
signature. Collision LEFT additionally requires a genuinely unconsumed offpath
slot; full-consumption INNER asserts no such slot exists and does not claim that
schedule. Source-owned research controls restore prototypes/globals in finally;
exact native/author executions and applicability: [[card:card-s-j-c]] status.
Actual auto/Bloom consumer
controls: `docs/research/where-autoindex-baseline.mjs`. Remaining finite safety
obligations and revision evidence: [[card:card-s-j-c]].
The existing execution-shared `PrivateStateByteBudget` now exposes cumulative
successful reserve/replace/release transfers, live deterministic charged bytes
and highwater through that snapshot. This is browser representation accounting,
not a translation of native heap-size measurement. Owner/rejected-transfer,
replacement/refund and independent-budget controls:
`test/value/private-byte-observation.test.mjs`. It does not yet establish the
pending page/Mem or exhaustive lifetime contract. Explicit arena cursor scratch
and MakeRecord conversion reservations now report live/highwater scratch (payload
copies are a subset); packed MakeRecord output has separate live/highwater record
ownership through replacement/consume/halt. `vdbe.c:OP_MakeRecord` retains native
output Mem; TS retains immutable packed register storage with old/new overlap,
not native buffer reuse parity. `private-demand-observation.test.mjs` covers
non-payload scratch, rejected admission, subset overlap and actual VM record
replacement/halt. `vdbe.c:OP_Copy`, `vdbemem.c:sqlite3VdbeMemSetStr`,
Deephemeralize/release map to optional register-owned admission in `mem.ts`
(set/copy/snapshot/writeable/move/drop) and VDBE execution-owner register factories.
The same regression covers actual String→Copy capacity64 and H−1/H/H+1,
borrow versus owned copies, move/numeric refund, reset/finalize and independent
live statement survival. Live/highwater Mem backing excludes scalar slots,
bindings, detached temporaries and aggregate/rowset internals; encoding/adopt
producer allocation overlap remains unproved for adopt.
`utf.c:sqlite3VdbeMemTranslate` UTF16→UTF8 `2*n+1` allocation maps to
`Mem.changeEncoding` reserving native backing capacity through #ownBytes before
`sqliteUtf16ToUtf8` production. The returned subarray retains this capacity,
charged until replacement/release; maxLength bounds logical output separately.
Demand tests instrument both source endians at original caps5/6/7 (now no
production) and actual overlap12/13/14, plus producer/length failure and retry.
`utf.c:sqlite3VdbeMemTranslate` allocation-before-conversion maps for UTF8→UTF16
to `Mem.changeEncoding`: decoded JS code-unit length predicts exact logical
byte demand; #ownBytes admits replacement overlap before encoding, refunding
producer failure. Demand tests preserve cap5/6/7 production instrumentation for
both endian outputs, failure/retry and malformed/supplementary/NUL controls.
JS string storage and native worst-case allocation capacity are not counted.
UTF-16 endian swap remains in-place/admitted-copy as mapped below. `vdbemem.c:sqlite3VdbeMemStringify`
ClearAndResize-before-render maps to `mem.ts:stringify` admitting exact ASCII
backing demand via #ownBytes before encoding; producer exceptions refund.
Demand tests instrument actual production at cap3/4/5 and injected failure.
This counts logical backing bytes, not native reusable32-byte capacity or JS
numeric-rendering temporaries; [[card:card-s-j-c]] status37 retains red evidence.
`utf.c:sqlite3VdbeMemTranslate` endian MakeWriteable/swap maps to
`mem.ts:changeEncoding` using existing makeWriteable admission before copying
borrowed/static storage and no allocation for owned storage. Demand tests
instrument actual Uint8Array construction under rejected admission and preserve
odd-byte/round-trip behavior; [[card:card-s-j-c]] status34 retains red evidence.
`pager.c:sqlite3PagerGet` /
`sqlite3PagerUnref` acquisition lifetimes map to private arena leases/raw leases;
their revoked-view capabilities, arena control and derived/packed staging now
share scratch admission/refund in `private-blobkey-pages.ts`. Packed page backing
remains aggregate-only with page counts (replacement overlap is scratch).
`private-demand-observation.test.mjs` preserves the 8576→8704 acquisition witness,
H−1/H/H+1, raw capabilities, failed init and independent-owner cleanup controls.
All-consumer resource acceptance remains open. Evidence: [[card:card-s-j-c]]
status (accepted red evidence v28/v31 and subsequent repair evidence).
Reset retains release totals
until next execution entry installs a fresh budget owner; VM continuation tests
check distinct execution owners, balanced cleanup and paused independent budgets.

### Shared automatic/Bloom prerequisites (not SQL enrollment)

`vdbe.c:filterHash`, `vdbemem.c:sqlite3VdbeIntValue` →
`Mem.filterHashContribution`, `private-bloom.ts:filterHash` (unsigned64 sum).
`vdbe.c:OP_FilterAdd/OP_Filter` → execution-owned `PrivateBloomFilter` and VM
dispatch; zero-filled native Blob allocation → charged internal FilterInit.
Native `vdbe.c:OP_Blob`/`vdbemem.c:sqlite3VdbeMemSetZeroBlob` release before
expansion → FilterInit closes/deletes the old execution owner before admission.
`private-bloom-lifetime.test.mjs` covers exact single-allocation replacement,
cleared bits, capacity/work failures, saved-error/reset and paused filter survivor.
`private-bloom-cancel.test.mjs` adds timer abort/elapsed deadline during replacement
and independent multipage NOCASE packed-prefix continuation across reset/finalize;
exact deadline checkpoint timing is not asserted.
`private-key-vm-prefix-failure.test.mjs` enumerates every Seek* checkpoint failure,
explicit reseek/complete suffix traversal and cumulative disposal refund; retained
page/path metadata means immediate byte equality is not a scratch-leak test.
`private-key-vm-split-failure.test.mjs` discovers actual first root expansion and
rejects every insertion checkpoint, checking primary error/cache invalidation,
independent arena readability and cumulative disposal refund (not victim rollback).
`private-key-vm-snapshot-failure.test.mjs` covers synchronous input/borrowed-Mem
snapshot rejection for6000-byte TEXT/BLOB overflow keys (12 insert/4 seek sites),
and10 async insertion/5 overflow-seek failures per type, including rejected
insertion after page-count growth; primary error/borrow ownership and disposal
are preserved, with no retry of failed mutation or rollback claim. Its real byte
budget sweep also witnesses capacity rejection after partial overflow allocation
and cumulative disposal refund. The same input's observed reserve/replace peak
accepts at42427 bytes and rejects at42426 on fresh owners; this is aggregate
accounted admission, not JS heap measurement or full page/Mem attribution.
Borrowed large-BLOB boundJump separately accepts12515-byte incremental headroom
and rejects12514 with explicit post-pressure reseek/column verification; this
primitive recovery is not permission to continue a halted VM.
`private-bloom-mixed-state.test.mjs` composes cached numeric/Str Mem hash,
filter bit preservation and authoritative packed collision rejection through
real scratch capacity failure (three encodings); direct primitives, not VM
mixed-state failure acceptance. `private-bloom-text-consumption.test.mjs`
adds existing VM concat/numeric ownership, post-result work failure and reset
rebuild controls; native restores numeric flags and TS formats a copy, so concat
is not a live mixed-Str producer.
`vdbe.c:OP_Rewind/OP_Last/OP_Next/OP_Prev/OP_Column` maps to shared packed
cursor first/last/next/previous/column via
`vdbe.ts` dispatch; descriptor replacement/overflow payload and empty/clear
controls in `where-plan-analysis.test.mjs` ([evidence](research/where-autoindex-primitives.md)).
`btree.c:btreeRestoreCursorPosition/sqlite3BtreeCursorRestore` and
`vdbeaux.c:sqlite3VdbeHandleMovedCursor` map to held cursor `#restore`,
`withRestoredPayload` and facade Column cache/nullRow notification; held
`#next/#previous` keep restoration and movement in one admission. `btree.c:balance`
and Delete's conditional ancestor pass map to `#balancePath`'s reached depth and
same-operation prefix truncation. `balance_nonroot` staged-parent child acquisition
maps to logical-slot validation through existing internal staging descriptors before
resident offsets/right-child resolution; no staging copy or validation bypass.
The actual larger-predecessor Delete regression checks ordered/physical conservation
at entry capacity and staging/reference cleanup; staged/shifted/right-child and stale
path controls are in `private-blobkey-cellarray.test.mjs`. Source-derived no-op/collapse
and path576+lease128 capacity controls remain there as well.
OpenDup controls map `vdbe.c:OP_OpenDup`/`btree.c:btreeCursor` to primitive and
facade `duplicate()`: shared arena/root/KeyInfo, independent unpositioned state,
cursor128 admission and existing registry last-handle disposal. Tests in
`private-blobkey-delete.test.mjs` cover cache/restore independence, H−1/H/H+1,
borrow-admission exclusion and terminal FAULT cleanup.
`btree.c:saveCursorKey/sqlite3BtreeDelete` maps to `#saveKey/deleteCurrent`,
module-private conserving predecessor drop and existing divider TRANSFER insertion,
overflow-clear owner and balance continuation; `sqlite3BtreeLast` maps to VALID
AtLast fast path. Source-derived leaf signs, peer restoration, interior full-capacity
transfer and repeated collapse controls are in `private-blobkey-delete.test.mjs`.
That suite also maps the strict predicted-free two-thirds branch to exact boundary
states/movement, staged consumption to simultaneous admission and cancellation
with secondary release/primary FAULT cleanup, and UTF16BE NOCASE ties to exact
typed survivors and moved-peer Column/next behavior. These are source-derived
fixtures, not executed native INTERNAL parity captures.
`freePage2`'s first page1 freelist-count write reports mutation ownership through
held `#clearCellOverflow` to Delete; its checkpoint1/2 rejection and checkpoint3
partial-failure controls distinguish retryable prewrite from all-peer FAULT.
The finite overflow/staged/multilevel/error/capacity matrix and representative
pinned comparisons are locally accepted in the
[NONAUTHOR assessment](record:///status.md?card=card-s-i-c-a-h&v=12);
delivery evidence: [[card:card-s-i-c-a-j]] status. Native INTERNAL execution
remains unobtained; application/Window, full522/browser and combined-parent
delivery remain later obligations, not outcomes of this primitive acceptance.

`vdbe.c:OP_MakeRecord` output sizing/reuse maps to `record-pack.ts` and
`vdbe.ts` packed-record publication: fresh-array replacement charges old/new
overlap rather than native zMalloc reuse. Exact threshold/refund controls in
`where-plan-analysis.test.mjs`; [tradeoff/evidence](research/where-autoindex-primitives.md).

`where.c:constructAutomaticIndex` MakeRecord→FilterAdd and
`wherecode.c:2024` codeApplyAffinity→Filter→seek → live-register Affinity and
MakeRecord ahead of shared Filter dispatch. Tests: `private-bloom-affinity.test.mjs`
(all encodings, numeric/text/REAL/IntReal/NULL/BLOB, collation, collisions,
reset and missing-affinity negative control). This caller obligation is not
satisfied by IndexSeekPrefix's private coercion alone.
`vdbe.c:OP_SeekGE/GT/LE/LT`, `OP_IdxGT/GE/LT/LE` →
`PrivateKeyVmCursor.seekBound/boundJump`, packed indexMoveto/payload owners;
`vdbe.ts:IndexSeekPrefix/IndexPrefixEnd` private dispatch preserves persistent
and exact Found/IN ownership. Tests: `private-bloom*.test.mjs`,
`private-key-vm-bound.test.mjs`, `private-key-vm-prefix-dispatch.test.mjs`,
`private-key-vm-collation.test.mjs` and `private-key-vm-collation-dispatch.test.mjs`
(all encodings, BINARY/NOCASE/RTRIM multipage prefix duplicates, directional bounds,
null/empty/reuse, forward/reverse VM and reset). Native public-API witness and
limits: [primitive evidence](research/where-autoindex-primitives.md).
[Evidence and pending gates](research/where-autoindex-primitives.md).
`where.c:columnIsGoodIndexCandidate/termCanDriveIndex` →
`where-plan.ts:columnIsGoodAutomaticIndexCandidate/termCanDriveAutomaticIndex`;
`whereLoopAddBtree` cost formula → `automaticIndexCosts`. Tests:
`where-plan-foundation.test.mjs` (declared-key stat1 threshold, readiness,
EQ/IS, affinity and outer provenance, ephemeral tuning/clamp).
`constructAutomaticIndex` ready-key/dedup/covering layout →
`automaticIndexDescriptor`; `resolve.c:sqlite3ExprColUsed` driving-expression
high-bit ownership is retained independently of caller covering requests (high
key expands every column>=63, including a duplicate key payload). Regression:
`where-plan-foundation.test.mjs` high driving column controls and
`where-plan-analysis.test.mjs` resolved high residual/implicit-PK boundary and
stored/virtual generated-column ALLBITS and rowid/IPK identity-tail coverage;
native witnesses
and boundary in [primitive evidence](research/where-autoindex-primitives.md).
Automatic proposal gates/cost templates →
`automaticIndexCandidates`; smallouter readiness/threshold →
`automaticIndexPathEligible` and actual `wherePathSolver`.
`whereLoopOutputAdjust` unused/exact-local/outer-safe branches → `outputAdjust`
immutable `selfCulling` on ordinary loops; `whereCheckIfBloomFilterIsUseful` →
independent `standaloneBloomDescriptors(path,enabled)`, requiring selected-path
stat1 prefix, producer-owned selfcull, equality and repeated-search cost.
`sqlite3ConstructBloomFilter` → `vdbe.ts:compileInnerTableSelect` ordinary two-rowid INNER/CROSS equality-only Once/source-table build, source-local predicate binding, FilterAdd, and live-affinity Filter before persistent seek. Native-FIRST all-encoding/reset typed-row and metadata controls: `where-autoindex-baseline.mjs` with `STANDALONE_BLOOM_RUNTIME=1`; evidence/remaining observation and safety gates: [[card:card-s-j-b]] status. Local LEFT/IN and equality skip consumers are mapped in the boundary controls below. Scalar-child binding and aggregate positioned-row consumers use the same builder/cursor mapping and source-local Once/build/probe sequence; `where-bloom-boundaries-{native.py,real.mjs}` cover exhaustion and first-row return, metadata, all encodings and reset. `where.c:7438–7472` materialized invocation followed by physical Bloom construction → the same loop-level Gosub and standalone build/probe owners in `compileInnerTableSelect`; retained-source identity excludes producer payloads as build targets without suppressing physical siblings. Boundary drivers include later independent materialized-sibling exhaustion and ordered LIMIT return with native/public invocation-after-probe assertions. Independent materialized producer automatic proposals apply the ephemeral setup discount per source (`where.c:whereLoopAddBtree` → `WherePlanRequest.automaticIndexEphemeralSources`); selected builds consume the retained reader after Gosub using the existing packed covering/Once/affinity/seek owner. `where-autoindex-materialized.mjs` compares independently pinned rows/five metadata across encodings/reset and asserts dispatched build/probe/refunds. Coroutine automatic conversion, generalized bound consumers and separate RIGHT match-membership Bloom remain gaps. Evidence: [boundary investigation](research/where-autoindex-boundary.md).
Foundation tests cover used/virtual/nonlocal and LEFT/left-of-RIGHT rejection,
null-rejecting operator admission, stat1 prefix break, accumulated search threshold,
allocation clamps, integrated automatic context gates and descriptor layouts.
`where.c:whereLoopAddBtree/whereLoopFindLesser/wherePathSolver` →
`btreeLoops` automatic-first opt-in, declared EQ/IS (not skip-scan/IS NULL)
replacement before cost dominance, and actual solver smallouter gate. Tests:
`where-plan-foundation.test.mjs` (native costs/order, budget exhaustion,
pruning exceptions, prerequisites and outer-row threshold). No SQL caller opts in;
runtime enrollment remains missing.
`expr.c:sqlite3ExprIsSingleTableConstraint/sqlite3ExprIsTableConstant` →
`automaticIndexBuildPredicate` and descriptor `buildPredicates`, using resolved
column/alias/function owners and native outer-join rules. Tests:
`where-plan-analysis.test.mjs` (all-encoding local/other-source, alias, subquery,
volatile/stable function, virtual and LEFT/RIGHT provenance controls).

### Scalar comparison affinity

`expr.c:codeCompare/binaryCompareP5/sqlite3CompareAffinity` →
`vdbe.ts:compileExpressionTree` scalar Binary emission uses the shared two-operand
`comparisonAffinity` owner, as vector fields already do. Joined resolved column
metadata survives to this consumer; comparison temporaries, not stored/projected
cells, receive affinity. Controls: `scalar-comparison-affinity.test.mjs` and
native-FIRST forward/reverse multikey LEFT joins with NOCASE/NULL/duplicates,
all encodings/reset. [Finite repair evidence](research/scalar-comparison-affinity.md).

### Persistent cursor demand and comparison primitives

`btree.c:sqlite3BtreeIndexMoveto`, `cursorOnLastPage`, movement parent pages →
`btree.ts:indexSeek/indexMove/IndexCursor`: cursor-owned initialized Page path,
probe-only payload-header decoding and default_rc0 exact membership. Boundary
seek still descends equal prefixes; rightmost-leaf restart requires a strictly
smaller first key rather than native nearest-cell/pRes equality. This bounded
boundary-API adaptation does not claim full IndexMoveto parity.
`vdbe.c:OP_Column/next_tail/OP_NullRow` → `record.ts:CursorRecord` and
`vdbe.ts` demand/loading/movement owners: parse demanded serial prefix, check
terminal header/data consumption, invalidate on physical movement/null/reset.
`update.c:sqlite3ColumnDefault`, `vdbemem.c:valueFromExpr` and
`expr.c:sqlite3ExprCodeGetColumnOfTable` → `vdbe.ts:columnDefault`,
`defaultValue`, `finalizeColumnDefaults`: the finite extractor consumes retained
Lemon reductions/tokens, not eager numeric expression IR. FLOAT/overflow INTEGER
text precedes affinity; INTEGER conversion, direct decimal sign folding, recursive
unary numerification, CAST, BLOB/NULL and unsupported branches remain distinct.
`parse.y:1228` → `vdbe.ts:castParts`, shared by `defaultValue` and
`expressionFromReduction`: direct E/T children preserve nested CAST type ownership.
`build.c:sqlite3AffinityType` → `type-affinity.ts:typeAffinity`: ASCII-folded rolling
substring scan, TEXT overrides, BLOB overrides NUMERIC/REAL, REAL only from
NUMERIC, terminating INT, empty token NUMERIC. `castTypeAffinity` consumes `parse.ts:productionAction`'s existing typetoken.semantic
raw span (including empty, interior comments and dimensions), then dequotes it
(`expr.c:sqlite3ExprAlloc`, `util.c:sqlite3Dequote`) for resolver and vdbe IR/DEFAULT;
no lexical-leaf reassembly. Raw-span/boundary tests: `select-cast-raw-token.test.mjs`
and `column-default-raw-token.test.mjs` (native all encodings, actual short/filled/
storedNULL/NullRow, metadata/bytes/reset). `columnDeclaredAffinity` keeps absent
column BLOB policy at direct/JSON/outer column and REAL projection callers;
schema's `columnTypeEstimate` separately owns pCol sizing.
Empty/quoted-empty, quoted-prefix multiword and absent declaration controls:
`column-default-empty.test.mjs` (native-read all encodings, short/filled/storedNULL/
NullRow, metadata and reset), `select-cast-empty.test.mjs` (original R5 RED).
Native-read all-encoding mixed CAST SELECT/short DEFAULT values/types/bytes,
metadata/reset and stored NULL/filled/NullRow: `column-default-affinity.test.mjs`;
unchanged initial RED: `select-cast-affinity.test.mjs`. Provenance: [[card:card-t-c]] status.
`parse.y:1569–1596` → `vdbe.ts:expressionFromReduction` CASE: direct
case_operand/case_else and recursive case_exprlist own operand, ordered WHEN/THEN
pairs and optional fallback. `resolve.ts:resolvedExpressionCarrier` preserves
that same child order for `bindResolvedExpression`; nested expressions stay
single children. `expr.c:TK_CASE` consumes pairs and optional fallback, otherwise
NULL. Public native-derived ownership/reset controls: `select-case-owner.test.mjs`;
revision-bound native/RED/GREEN evidence: [[card:card-t-c]] status.
Resolved logical column defaults follow
physical field substitution into Column; statement-owned encoding/affinity Mem
is copied only for a positioned record's absent field, never stored NULL or
NullRow. Ordinary REAL coercion remains separate.
`parse.y:DEFAULT id/tokenExpr` and `expr.c:sqlite3ExprIdToTrueFalse` →
`finalizeColumnDefaults` raw-token quote guard before dequoting: quoted
TRUE/FALSE remain strings; only unquoted names become booleans. Public
all-encoding typed/reset/metadata controls: `column-default.test.mjs` and
`column-default-quoted.test.mjs`, `column-default-float.test.mjs` (original ALTER
short rows), `column-default-branches.test.mjs` and `column-default-cast.test.mjs`
(explicit synthesized short rows read independently by native; latter also checks
ordinary SELECT CAST ownership) under `test/conformance/`; corresponding
`capture-column-default{,-quoted,-float,-branches,-cast}.py` and native receipts.
Candidate evidence/remaining
integration acceptance: [[card:card-t-c]] status.
`vdbeaux.c:sqlite3VdbeRecordCompareWithSkip/vdbeRecordDecodeInt` →
`RawRecordReader.advance/integer`, `comparison.ts:compareRecordKey`; generic
unpacking retains trailing-byte behavior independently of OP_Column.
`vdbe.c:OP_Found/OP_NotFound r.aMem` → synchronous register-backed
`UnpackedRecordKey(...,false)`, descriptor-only finally release; owning keys
retain value release. `utf.c:sqlite3VdbeMemTranslate` → `utf.ts` bounded UTF16
conversion and private per-call comparison conversion (no persistent RHS cache).
Controls: `test/storage/{btree-reader,record-primitives}.test.mjs`,
`test/value/comparison.test.mjs`, public `wr-matched-*`, `wr-boundary`,
`in-range-selected-red`, `or-wr-right`. Decisions, exact evidence applicability
and remaining entire-delta acceptance: [WR evidence](research/wr-matched-evidence.md).

### Joined WHERE readiness frontier

`wherecode.c:sqlite3WhereCodeOneLoopStart` ripe base-term loop and
`code_outer_join_constraints` → `vdbe.ts:codeReadyConstraints`: emit uncoded
WHERE terms at each ready ordinary loop in covered/noncorrelated/correlated
passes. `whereexpr.c:ExprUsageFull`/TERM_VARSELECT →
`where-plan.ts:termHasCorrelatedSelect`/`WhereTerm.variableSelect`;
`expr.c:sqlite3ExprCoveredByIndex` → `termCoveredByIndex` (cursor-owned column
walk, no SELECT descent). `where.c:7800–7833` selected OP_Column substitution
→ `vdbe.ts:columnAccess`: available physical fields/rowid tails use the selected
cursor even on non-covering rowid loops; missing columns retain deferred table
lookup. RIGHT shared-drain primary-reader identity remains unchanged.
`capture-covered-deferred.py` / `covered-deferred.test.mjs` compare native/public
false-covered, rowid-tail, uncovered overflow and table-root off-path corruption,
three encodings, metadata, access counts and two executions/reset/retry.
LTORJ deferral and distinct single-pass
LEFT-hit/RIGHT-subroutine placement remain. This avoids entering inner scans for
rejected outer rows; it does not cache correlated RHS sets or omit their residual.
`correlated-in-work-cases.mjs` asserts all three encodings, both executions,
typed native rows, selected access and the outer-frontier scan-work upper bound,
plus correlated-error/reversed-AND empty-success controls, metadata and reset/retry.
`capture-correlated-in-work.py` retains pinned native ordering EXPLAIN and checks
positive error/reset without leaking native statements.
[Author evidence and remaining gates](record:///status.md?card=card-s-c-d-e).

### CTE fallback linked identity

The bounded forced/repeated CTE materializer consumes `resolveTransientArm` and
`resolvedExpressionCarrier` source/column identities for direct projection and
equality ON operands. Its local source-array index is only a row-register layout
adapter, not a spelling resolver. Non-column/outer/merged references decline this
specialization before emission. Once/Return/OpenDup and independent reader loops
retain their existing scheduling; this does not broaden join/expression admission.
Pinned `resolve.c:lookupName` produces identity before `select.c` tag0488 materializes.
[Repair evidence](research/card-t-b-cte-linked-identity.md).

`build.c:viewGetColumnNames` / `select.c:selectExpander,flattenSubquery` →
`compileDerivedProducer` resolves and substitutes a single flattenable immutable
view before retained child physical-plan selection, reusing `flattenImmutableView`.
Expanded star width and explicit view names reach the existing coroutine producer;
view metadata roots are not physical cursors. Tests: paired
`select-repeated-view-parent` (three encodings, origin metadata, TEXT/NULL, reset,
stored arity error/reuse). [Evidence](research/card-t-b-retained-view-callers.md).

### Selected SELECT-IN LOOP

`select.c:flattenSubquery` restrictions4/8/9/11/19 and tags0482/0488 →
`vdbe.ts:compileDerivedProducer` routes bounded joined retained DISTINCT or
ORDER/LIMIT physical producers to `compileResolvedTableProducer`, preserving
transient descriptors, physical siblings, child ORDER/LIMIT before parent filters
and coroutine versus callable Once materialization.
`capture-derived-selected-in.py --distinct/--retained-limit` +
`derived-selected-in.test.mjs`/`retained-limit-selected-in.test.mjs` reuse attributed
g52 typed/metadata/selected-work/reset assertions across encodings.
Evidence: [retained DISTINCT](research/selected-select-in-delivery.md#retained-distinct-caller-repair),
[retained ORDER/LIMIT](research/selected-select-in-delivery.md#retained-orderlimit-caller-repair).
`select.c:sqlite3Select` SF_Aggregate retention and destination dispatch →
`compileResolvedTableProducer:compileChild` selects existing `compileAggregateSelect`
for GROUP/HAVING/aggregate children in validation and shared coroutine/ephemeral
emission. `capture-derived-selected-in.py --grouped` and mandatory
`grouped-selected-in.test.mjs` cover grouped/HAVING/aggregate children, both
retained destinations and selected correlated consumers. [Source/control evidence](research/selected-select-in-delivery.md#retained-group-caller-repair).

`whereexpr.c:exprAnalyze` TERM_SLICE/iField → `where-plan.ts:analyzeClause`
retains original vector IN identity, per-field resolved affinity/collation and
parent residual ownership. `wherecode.c:removeUnindexableInClauseTerms` →
`vdbe.ts:compileSelectedInRhs` projects/reorders actual linked SELECT results in
selected slot order before comparison/KeyInfo/storage selection.
`adjustOrderByCol` → `resolve.ts:resolvedProducerProjection` remaps retained
ORDER slots and preserves removed resolved expressions; GROUP bindings retain
original expression identity, including applicable linked arms.
`compileInnerTableSelect` consumes resolved ORDER slots without ordinal rebinding.
`resolve.c:resolveAlias`, `select.c:sqlite3KeyInfoFromExprList` and
`expr.c:sqlite3ExprCollSeq` → table ORDER expression substitution retains clause
COLLATE for KeyInfo independently of result-register value reuse. Reduced and
original residual consumers share this owner. Native ordinal/alias reverse,
inherited, DESC and NULL-sort controls: [collation evidence](research/selected-select-in-delivery.md#r15-order-comparison-ownership).
Native/public partial/permuted ordinal/alias LIMIT and GROUP coverage plus resolver
repeated-slot/arm checks: [projection evidence](research/selected-select-in-delivery.md#r14-result-reference-repair).
Reduced UNIQUE
SRT_Set prevents duplicate partial-prefix probes. Ordinary/INNER/LEFT callers
consume the resulting field map. OR uses the existing AND-owned arm analysis;
`where.c:whereLoopAddOr` retains INDEXED BY for recursive candidates, and
`wherecode.c` Case5 residuals use the linked scalar subquery emitter. The frozen
two-vector-arm witness checks seeks/probes and two branch starts through reset.
`expr.c:sqlite3FindInIndex` aiMap/colUsed →
`where-in-producer.ts:selectedVectorInStorage`, frozen `SelectedInSet.fieldMap`;
`wherecode.c:codeINTerm` → `beginInVectorLoop` and `vdbe.ts:emitInAdvance`
share one positioning/movement pair and all field NULL guards. Finite mapping,
parent identity and public all-encoding/reset controls: `where-in-producer.test.mjs`,
`where-in-loop.test.mjs`, `selected-vector-in.test.mjs`.
`expr.c:sqlite3CodeRhsOfIN` EP_VarSelect and `whereexpr.c:exprSelectUsage`
→ prerequisite-bearing field children, caller-bound `compileSelectedInRhs`,
Once-free `emitSelectedInRhs` at the ready outer level, and reentrant
OpenEphemeral release. `selected-correlated-in.test.mjs` with
`capture-selected-correlated-in.py` covers the original three-encoding
CROSS JOIN equality-prefix/range/reset witness. `selected-in-r1-matrix.test.mjs`
adds finite typed LEFT/OR/empty/rebind composition; `selected-correlated-in-lifecycle.test.mjs`
checks awaited movement and live-owner rebuild failure/retry with terminal
owned-byte-accounting refunds (`vdbeaux.c:sqlite3VdbeHalt/closeAllCursors`). `capture-correlated-in-work.py` and
`correlated-in-work.test.mjs` contrast actual selected and scan work at 20k LHS
cardinality with bounded correlated residual invocations. Shared
`correlated-in-work-cases.mjs` retains all workload/assertions; mandatory wrappers
`correlated-in-work.test.mjs`, `correlated-in-work-utf16le.test.mjs` and
`correlated-in-work-utf16be.test.mjs` run every encoding serially under separate
file60 boundaries, not fewer cases or a larger limit. [Organization evidence](research/selected-select-in-delivery.md#useful20k-same-work-organization). [Finite evidence and
remaining gaps](research/selected-select-in-delivery.md#correlated-finite-composition-and-fault-evidence).
`capture-correlated-in-corruption.py` / `correlated-in-corruption.test.mjs`
map `btree.c:decodeFlags/btreeInitPage/moveToRoot` and VDBE halt cleanup to
native-first correlated selected-root faults, reset/retry, byte-accounting
refunds and NOT INDEXED off-path controls under CROSS/LEFT ON/LEFT WHERE/OR.
`select.c:substExpr/substSelect`3782–3934 and source transfer4614–4681
→ `select-substitute.ts` resolved-identity traversal/qualification/splice,
consumed by `vdbe.ts:flattenOrdinaryDerived` using `resolveTransientArm`.
The bounded first ordinary source/one physical producer preserves later caller
sources, nested bindings and public names. Nested compound dependencies collect
resolved `compoundArms` and map all arm ELists/FROM/WHERE/GROUP/HAVING plus shared
ORDER and expression SELECT semantic/reduction carriers, preserving local owners.
`select.c:selectInnerLoop SRT_Set/multiSelect` → `vdbe.ts:resolvedScalarSubqueryEmitter`
ordinary child readers and Set destination use disjoint shared-builder cursors
(`expr.c:sqlite3FindInIndex` Parse.nTab ownership), including expanded views.
Regression: `select-scalar-child.test.mjs` and `w172-owner.test.mjs` (emitted live reader/IN/DISTINCT cursor separation; pinned five-field metadata and twice/reset in all encodings). [Native capture and validation](research/w172-owner-evidence.md).
source-free compound IN admission → existing `compileWideSubquery`/shared compound
destination (not scalar SRT_Mem). Both parent/child windows and retained
DISTINCT/order/limit owners are fenced; expanded joined stars remain a gap.
`capture-derived-selected-in.py` / `derived-selected-in.test.mjs` cover the
three-encoding native-positive selected witness; structural identity/shadowing
controls live in `where-plan-analysis.test.mjs`, including correlated later-arm
and local-shadow ownership; `capture-derived-selected-in.py --nested` reuses the
public matrix with native-first nested UNION ALL dependencies. [Nested evidence](research/selected-select-in-delivery.md#nested-compound-substitution). [Evidence](research/selected-select-in-delivery.md#correlated-finite-composition-and-fault-evidence).
Pinned independent receipts: `capture-selected-vector-in.py` (full EXPLAIN, typed
id rows, five metadata fields; all three encodings).

`expr.c:isCandidateForInOpt/sqlite3FindInIndex` →
`where-in-producer.ts:selectedInStorage/emitSelectedInRhs` retains scalar LOOP
ROWID or compatible single-column UNIQUE physical identity, Once/OpenRead and
physical KeyInfo/direction. `selected-select-in-reuse.test.mjs` and pinned
`capture-select-in-reuse.py` compare full native opcode materialization gates
and public rows/reset with real delegated arena-open observations for ASC/DESC,
IPK and nonunique/WHERE/DISTINCT/aggregate/LIMIT fallback. `where-in-loop.ts`
uses Rowid plus table movement for ROWID, Column plus index movement otherwise.
`expr.c:sqlite3CodeRhsOfIN` / `select.c:SRT_Set` →
`vdbe.ts:compileWideSubquery/compileSelectedInRhs`, `where-in-producer.ts` retain
linked producer, KeyInfo/affinity, Once and original parameter ownership.
`wherecode.c:codeINTerm` / `where.c:sqlite3WhereEnd` → `where-in-loop.ts`,
`vdbe.ts:emitInAdvance` and selected ordinary/join/OR callers position, copy,
skip NULL and unwind RHS slots inside-out. LEFT continuation retains the initial
NULL-to-IfNotOpen target unless EARLYOUT retargets past IfNoHope to movement,
matching sqlite3WhereEnd's two JumpHere sites. Controls:
`where-in-loop.test.mjs`, `private-in-left-continuation.test.mjs` (both directions).
`wherecode.c:disableTerm` →
`vdbe.ts:compileInnerTableSelect` invocation-owned exact equality-term coding,
prerequisite/LEFT-WHERE guards and owning ON omission before match production.
`selected-select-in-reuse-matrix.test.mjs` / `capture-select-in-reuse-matrix.py`
map typed physical reuse, affinity/collation fallback, joined unrelated residuals,
LEFT null-extension and useful composite-range work; [finite evidence](research/selected-select-in-delivery.md#joined-direct-rhs-residual-ownership).
`vdbe.c:Next/Prev next_tail` → physical `IndexCursor.previous`, VDBE IndexPrev
and step-loop control boundary. `selected-select-in-persistent-errors.test.mjs`
delegates actual native-root-identified RHS movement for cancel/deadline and
reset/retry; `capture-select-in-persistent-corruption.py` supplies native readonly
selected/offpath corruption codes. The matrix also requires selected OR branches,
not scan credit. [Scope and attribution](research/selected-select-in-delivery.md#physical-rhs-coverage-promotion).
`vdbe.c` endpoint/movement/Column →
`private-in-dispatch.ts`, `private-key-vm.ts`; `btree.c` reverse traversal →
`private-blobkey-pages.ts`. Public chosen/executed native comparisons:
`selected-select-in-red.test.mjs`; `selected-select-in-null-prefix.test.mjs`
maps codeAllEqualityTerms slot-order/early-NULL bypass (ordinary and LEFT), with
native program ordering and zero-private admission for the empty result path;
LEFT TEXT projection separately witnesses zero-quota rejection and the exact
register-only success boundary (OP_Column owns text independently of skipped IN).
Physical control/corruption coverage uses the same register-only boundary and
requires no ephemeral arena; see [current boundary evidence](research/selected-select-in-delivery.md#register-backing-boundary).
`selected-select-in-affinity.test.mjs` maps codeAllEqualityTerms SELECT-IN BLOB
seek/end affinity ownership through ordinary, joined and recursive joined-OR
public execution; linked SRT_Set producer owns the coercion. Linked producer/VM and private cursor controls
accompany it. `vdbe.c:SeekHit/IfNoHope/NotFound` → physical `IndexCursor.seekHit`,
`prefixExists`, selected caller `IndexSeekHit/IndexIfNoHope` and equality-prefix
success publication; `selected-select-in-earlyout.test.mjs` and pinned capture
`capture-select-in-earlyout.py` cover non-SeekScan SELECT-IN prefix earlyout,
NULL/empty/LEFT and reset/repeat boundaries. Selected list-IN uses the same
cursor hit/prefix owner after its fused non-NULL value producer; the same capture
and test cover absent/present/NULL/empty/join/LEFT/reverse/two-slot and mixed slots.
`selected-select-in-lifecycle.test.mjs` observes awaited private movement and
cancel/deadline/reset. `capture-select-in-corruption.py` discovers/corrupts the
native selected root; `selected-select-in-errors.test.mjs` maps persistent
Btree/VDBE corruption propagation and PrivateBlobkeyPages.open arena cleanup to
public sticky-error/reset/retry/finalize and real zero-budget observations.
Private-page injections occur before lease retention, not deep mutation failure.
`in-range-branch-applicability.test.mjs` retains typed native controls and now
requires positive scalar SELECT-IN equality/range work for the historical
subquery-IN-RHS fixture; archived review-v6 residual provenance remains intact.
[Evidence/boundaries](research/selected-select-in-delivery.md).

### SQL numeric semantic production

`tokenize.c:CC_DIGIT` QNUMBER dispatch, `parse.y:term ::= QNUMBER`,
`util.c:sqlite3DequoteNumber` → `parse.ts:terminal/productionAction` validate
separator neighbors and replace the reduction-owned semantic terminal, retaining
raw lexical bytes/spans. Both `stat4ValueFromExpr` and VDBE
`expressionFromReduction` consume the same normalized INTEGER/FLOAT leaf;
strings are not normalized. `sqlite3DequoteNumber` opcode update →
`parse.ts:canonicalNumericReduction` via Lemon's post-action publication callback:
only QNUMBER publishes its generated INTEGER/FLOAT rule/signature while LR goto
and trace retain the actual rule. `expr.c:sqlite3ExprCompare` numeric semantic
identity → existing `resolve.ts:expressionStructurallyEqual`, now consuming the
canonical production without equality relaxation. `test/parser/numeric-identity.test.mjs`
and mandatory `resolver.test.mjs` cover separator/plain identity, REAL/token/unary
nonidentity and raw spans/trace; pinned public prepare controls are retained in
`numeric-identity-native.jsonl`. [Evidence and bounded tests](research/card-s-h/NUMERIC_PRODUCTION.md).

### RIGHT/FULL WITHOUT ROWID identity

`where.c:7393–7425` per-level nKeyCol/KeyInfo match store and disabling
WHERE_IDX_ONLY → `vdbe.ts:compileInnerTableSelect` rightStates and primary-bound
RHS interior. `wherecode.c:2738–2802/sqlite3WhereRightJoinLoop` PK aiColumn reads,
ON-before-WHERE insertion and unmatched membership → shared `emitPrimaryKeyRead`,
`case5KeyInfo`, packed MakeRecord/IdxInsert/Found; drain receives the active
column binding and positions the interior primary reader before Gosub.
`emitCase5Identity` shares only PK reads, not the OR algorithm.
`without-rowid-right-full.test.mjs` compares pinned typed values/metadata in all
encodings across two resets, mixed rowid/WR, RTRIM duplicate-prefix and empty
sources; [evidence and boundaries](research/recursive-join/wr-right-full-evidence.md).

### JSON5 value-name and label admission

`json.c:aNanInfName/jsonTranslateTextToBlob` → `Parser.literal`: ordered,
case-insensitive name prefix plus source alphanumeric boundary produces FLOAT
`9e999` or actual NULL. Standard lowercase literals retain distinct failure/
fallthrough rules; signed numeric inf retains its different suffix admission.
`Parser.object` rejects successfully parsed non-TEXT labels before identifier
fallback; quoted labels remain strings. Complete-text trailing NUL is C EOF.
No independent whole-token scanner or NaN-shaped numeric node is used for names.
[Source comparison and finite native/public tests](research/card-r-a-json-token-green.md).


### Quoted string production and TEXT5 rendering

`json.c:jsonTranslateTextToBlob(parse_string)` → `Parser.str`: admission,
current error cursor and TEXT/TEXTJ/TEXT5 tag production share one pass; quoted
labels and values immediately consume its raw-spelling/tag result. Single quote
syntax alone leaves TEXT; raw nonzero controls are JSON5-only TEXT5, NUL fails
at the current cursor. `jsonTranslateBlobToText(TEXT5)` → `translateStringSteps`
escapes raw controls through the shared canonical quoting primitive. Container
separator mismatch preserves current cursor before consumption.
[Source comparison, finite tests and resource boundaries](research/card-r-a-json-string-green.md).


## JSON5 whitespace and comment production

Pinned `json.c:json5Whitespace` → `json.ts:Parser.ws/spaceAt`: exact ASCII
and UTF8-codepoint classes, line-comment CR/LF/U+2028/U+2029 ends and complete-only
block-comment cursor commits. Required-child EOF preserves the caller's entry
cursor; top-level trailing whitespace uses the separate conversion path. Existing
strict/JSON5 parser modes encode native nonstandard admission. Label continuation
shares the classifier; `value` owns native literal/alnum boundaries so comments
following null/true/false reach the scanner. JSON's UTF8 decoder preserves BOM
for parser admission instead of silently dropping it. No JS-whitespace broadening.
[Source comparison and finite native/public evidence](research/card-r-a-json-ws-green.md).
The synchronous JSONB validator still lacks per-byte cooperative yield/charge;
representative VM admission checks do not establish resource-accounting parity.

## TEXT JSON label and escape error ownership

Pinned `json.c:jsonTranslateTextToBlob` object fallback and string escape branches
map to `json.ts:Parser.label/str/object`. Unquoted labels retain raw spelling and
TEXT/TEXTJ tag using `sqlite3JsonId1/2` and `jsonIs4HexB` admission, with decoded
keys supplied to consumers. Colon lookahead does not consume the failing token;
its recursive parse failure takes precedence. Quoted invalid escape offsets name
the escape code, not the following digit. JSONB-first document classification and
TEXT character-position publication remain separate, unchanged callers.
[Finite source/native/public evidence](research/card-r-a-json-text-green.md).


## JSON scalar admission and SQL text coercion

`json.c:jsonTypeFunc/jsonArrayLengthFunc` → `jsonInspectionNode` then the
respective type/count consumer: document admission precedes private path coercion,
NULL, lookup, missing/error and publication. `jsonSqlText` factors the existing
extraction private-Mem cast/release; extraction, edits, validity and error-position
inspection reuse it. Paths alone terminate at NUL. `jsonInsertIntoBlob` root
array-insert is a no-op after value admission; `jsonErrorFunc` tests JSONB admission
before text fallback. Ordinary VDBE Function arguments remain uncoerced inputs;
registry arities/flags are unchanged. Test: `json-scalar-admission.test.mjs`;
[source comparison and bounded evidence](research/card-r-b-scalar-admission.md).

## JSON numeric semantic production

`json.c:jsonTranslateTextToBlob` numeric branches → `json.ts:nodeNumber`;
JSONB decoding retains `numericType` and payload rather than reparsing spelling.
`jsonReturnFromBlob` → `numericResult` (INT/INT5 sign/hex/overflow versus
FLOAT/FLOAT5 double), reusing `mem.ts:atoi64Prefix/atof` util.c scanners.
`jsonTranslateBlobToText` → `renderNumeric`; `jsonbValidityCheck` →
`jsonbValidityCheck`, shared by deep validity and error-position, deliberately
distinct from scalar conversion. [Validation evidence](research/card-r-a-jsonb-validation-green.md). `jsonTypeName`
consumes the same header. Multipath JSON_BLOB reparses accumulated JSON text as
upstream `jsonReturnString` does. Test: `json-numeric-type.test.mjs`;
[pinned evidence and boundaries](research/card-r-b-numeric.md).

## JSON extraction and abbreviated arrow paths

`json.c:jsonExtractFunc` maps to `json.ts:jsonExtractFunc` and thin extraction/
arrow wrappers: document-first admission, sequential private TEXT conversion,
lookup/error/NULL order, single versus multipath shaping and JSON_BLOB/JSON_SQL/
JSON_JSON flags. `parseJsonMem` releases its private conversion Mem on success
and error. VDBE Function dispatch retains result-size/checkpoint ownership.
Tests: `json-extract-sequence.test.mjs`, [typed pinned oracle and boundaries](research/card-r-b-extract.md).

`json.c:jsonExtractFunc` JSON_ABPATH / JSON_SQL and `jsonAllAlphanum` map to
`json.ts:jsonArrow`: document-before-path ordering, owned Mem text conversion,
original storage-class index production, full/bracket/label paths, original-path
error reporting and subtype suppression for `->>`. Existing `jsonLookup` /
`pathStep` own reached traversal. Expression arrow lowering feeds the ordinary
VDBE Function dispatcher, which enforces output size. Tests:
`json-arrow-path.test.mjs`; [typed pinned oracle and boundaries](research/card-r-b-arrow.md).

Exact `window.c:sqlite3WindowCompare` / `expr.c:sqlite3ExprCompare` column identity
maps to resolved source/ordinal/depth comparisons in `resolve.ts` and parent
Window ORDER-prefix decisions in `window-rewrite.ts`. `TK_AGG_FUNCTION.op2`
lifting consumes linked `aggregateUses`. `resolve.c` local SELECT ownership and
`expr.c:sqlite3CodeSubselect` Mem/Exists/Set map to `vdbe.ts:selectHasWindow`,
`compileWideSubquery` and shared prepared Window output limits. Physical table
`compileExpressionSubquery` delegates Window children to this same destination
owner; `compileWindowSelectLowering` carries its cursorFor and expressionBinding
through the original input producer and lifted column reads (resolve.c enclosing
NameContext contract). Tests:
`window-ownership.test.mjs`, `window-ownership-native.{json,py}`; bounded
[evidence and limitations](research/window-owner-reconciliation.md). Compound
ORDER comparison is a separate unchanged consumer, not closed by this mapping.

Exact `window.c:selectWindowRewriteExprCb` call ownership maps
`resolve.ts:collectResolvedWindows` call reductions to `window-rewrite.ts` arguments
and `vdbe.ts:expressionWithTerminals` result-register leaves. Surrounding CASE,
arithmetic and scalar calls keep shared expression lowering; all calls participate
in readiness and executable-frame admission. `resolve.c:TK_FUNCTION` classification
maps to structural `functionArgumentNodes`, not argument code generation;
`parse.y:filter_over` / `Window.pFilter` map to call-local `functionFilterNode`
in lowering and linked aggregate binding. Regression: `window-call-identity.test.mjs`
and `window-call-identity-native.json` (CASE/laziness, modulo, two calls, lag/default
wrappers, sum/FILTER, NULL/INTEGER/REAL, non-ASCII/empty TEXT and exact empty/zero-byte
BLOBs, plus scalar-FILTER negatives). `window-call-identity-native.py` validates
three executions/two resets per query on every encoding fixture through the pinned
public C API; the public consumer asserts the same typed rows and five-field metadata.
Finite coverage extension: [[card:card-w]] status; revision-bound original native
comparison and delivery: [[card:card-o-b-a]] status.
Physical/JSON Window inputs now enter the shared Window rewrite before scalar
module projection, retaining positioned sourceRow payload and independent rowid.
Finite typed/full-metadata and lifecycle author evidence, source comparison and
remaining acceptance gates: [mixed Window correction](research/mixed-json-window/README.md).

## SELECT delivery phases

`select.c:selectInnerLoop` DISTINCT/sorter insertion/direct delivery and
`generateSortTail` → `vdbe.ts:createSelectDelivery`, consumed directly by
`compileInnerTableSelect`. Builder and enclosing compound retain label/stop
identity; WHERE retains final continuation, RIGHT Return/drain and cleanup.
Tests: `select-delivery-phase.test.mjs`, scalar-child, RIGHT continuation and
aggregate destination controls. [Boundary/evidence](research/select-delivery-phase.md).

## Shared scalar metadata admission

`expr.c:sqlite3CodeSubselect` destination/Once initialization independent of
`select.c:sqlite3Select` grouped/ungrouped production → `vdbe.ts:compileScalarSelect`
shared FROM-backed aggregate-subquery inline destination body, including GROUP BY
without aggregate calls. Existing materialized specialization remains first.
Tests: `beta6-aggregate-subquery-destination.test.mjs` and existing grouped/scalar/
aggregate/atomic destination controls. [Comparison and evidence](research/beta6-destination.md).

`expr.c:sqlite3CodeSubselect` SRT_Mem and `select.c` aggregate ownership map to
`resolvedScalarSubqueryEmitter`: aggregate EList expressions dispatch to AggInfo,
not the physical planner. `pragma.c:pragmaVtabFilter` arguments use linked
carriers and positioned parent binding in `compileTableSelectProducer`, whose
Filter/Next consume callback supplies AggInfo. The exact correlated expression
passes. Zero-source GROUP BY maps `resolve.c` SF_Aggregate to
`compileScalarSelect` → `compileAggregateSelect`, including nonaggregate ELists.
`compileTableSelectProducer`'s grouped IN and AggInfo's grouped nested expressions
use `compileWideSubquery`; joined scalar aggregation preserves Exists versus Mem.
Linked result descriptors own grouped correlated metadata. `selectInnerLoop`'s
Exists projection omission and pre-projection OFFSET map to grouped emission;
`select.c:7637–7656` IgnorableDistinct maps to AggInfo's destination-derived
result clauses: Exists suppresses DISTINCT and the result sorter in grouped and
ungrouped output; Mem/Set retain DISTINCT-before-OFFSET. The linked native/public
controls include the multi-group DISTINCT/Exists/OFFSET F4 witness.
[Source branches, callers and finite native controls](research/grouped-scalar-correction.md).
`compileWideSubquery` retains schema/module production and scalar
limits; singleton module cursor slots come from the shared builder. Singleton
`bindColumns` binds TK_IN's lhs from the positioned module payload; its rhs
retains its linked SELECT and shared SRT_Set destination. Finite native controls
pass in three encodings, not exhaustive compatibility. Typed planner rejection stays
public. Regressions: `metadata-scalar-error.test.mjs` (execution expectation)
and `metadata-scalar-filter.test.mjs` (native controls), plus
`metadata-scalar-bind.test.mjs` (bound/rebound/reset, cancellation and private
SRT_Set budget controls; pinned `scalar-bind-native.json`). These bind controls
alone do not establish evaluation counts or mid-execution cancellation.
`expr.c:sqlite3CodeSubselect` conditional Once/reset and correlated invocation →
[metadata-scalar-invocation.test.mjs](../test/conformance/metadata-scalar-invocation.test.mjs),
with [capture-metadata-scalar-invocation.py](../tools/oracle/capture-metadata-scalar-invocation.py)
and [scalar-invocation-native.json](research/card-e-n-pragma-red/scalar-invocation-native.json):
exact counts for Once/correlated/conditional/skipped branches, repeated bind/reset,
INTEGER/NULL and full metadata across encodings. Public checkpoints after child
progress check cancellation/saved-error/reset/reuse; deterministic native callbacks
are not RNG parity or native AbortSignal semantics, nor exhaustive interruption or
budget-schedule coverage. Bounded combined artifact a745aa62 is accepted in
[[card:card-e-l]] `record:///status.md?card=card-e-l&v=254`; root original18/expanded36
remains a separate [[card:card-w]] gate.
[Scalar delivery evidence](research/metadata-scalar-delivery.md).
[Evidence and boundary](research/metadata-destination-correction.md#shared-scalar-planner-admission-boundary).

## Metadata cursor identity (bounded consumers)

`resolve.c:lookupName` → `resolve.ts:direct`: real columns precede implicit
rowid candidates. `pragma.c:pragmaVtabCursorClear/pragmaVtabNext/pragmaVtabRowid`
→ `vdbe.ts:MetadataFilter/MetadataNext` per-cursor counter and explicit identity
register; singleton/mixed binders and declared metadata aggregate payloads retain that
identity independently of visible fields. `metadata-identity.test.mjs` compares
pinned `identity-native.json` (capture: `tools/oracle/capture-metadata-identity.py`)
including full metadata/reset/all encodings. Physical scalar child bindings map
outer logical columns through the selected covering index (where.c:WhereEnd),
with table-storage mapping for non-covering scans. `where-metadata-loops.ts`
translates pragmaVtabBestIndex last-hidden-EQ selection and prerequisite masks;
selected constraint reductions carry omit ownership into WHERE/ON emission.
`vdbemem.c:valueToText/sqlite3ValueText` → `Mem.valueText` private UTF-8
representation (preserves producer type); pragmaVtabFilter copies its NUL-prefix
after clearing the prior cursor. `mem-core.test.mjs` and native identity controls
cover numeric/NULL/BLOB/text conversion and selected versus duplicate residuals.
`compileInnerTableSelect` gives each metadata occurrence its own Filter/Next/Close
cursor and declaration-width register payload. Two-source, hidden-EQ, Result0
and empty LEFT controls pass in the native corpus. `bindResolvedExpression`
retains resolved source identity; singleton module rebinding preserves linked
outer locations rather than comparing remapped cursor numbers. Correlated
outer-rowid aggregate predicates and positive `metadata-identity-boundary.test.mjs`
controls pass. `window.c:sqlite3WindowRewrite` → module window admission and
`compileWindowSelectLowering` sourceRow registration: the shared WHERE coroutine
publishes declaration payload plus identity to existing window buffer bindings.
`select.c` AggInfo input → seven-family declared metadata aggregate enrollment,
including Result0 database_list; no B-tree descriptor is fabricated. Native
controls cover aggregate/window identity in all seven families, empty input and
window LIMIT. Independent finite producer/caller acceptance for the 15-path delta
at `404b6d00` (tree `f2bdce253622`) is recorded in [[card:card-e-l]]
`record:///status.md?card=card-e-l&v=269`; this is not general virtual-table parity.
Detailed source/native evidence: [identity rationale](research/card-e-n-pragma-red/IDENTITY.md)
and [[card:card-e-n]] status.

## Mixed module predicate readiness

The mixed physical/module producer resolves WHERE/ON against both declarations before partitioning bound dependencies. INNER/CROSS physical-ready conjuncts execute once before module arguments/Filter and are removed from inner residual evaluation. Module-dependent terms retain inner-row positioning; LEFT match/null-extension ordering is unchanged. Child Select prerequisites follow linked source identities through nested/compound children and SrcItem pFuncArg (`where-plan.ts:prereq/selectUsage`); enclosing masks exclude child-local sources. Tests: `where-plan-analysis.test.mjs` function-argument prerequisites and `correlated-json-exists.test.mjs` mixed nested predicate; author evidence: [[card:card-s-c-d-e]] status. Shared Mem/Set/Exists lowering retains positioned parent cursor/register locations. `resolve.c:resolveSelectStep` pOuterNC/pPrior and `select.c:multiSelect` TK_ALL map to `compileScalarSelect` and its WHERE-arm `compileCteUnionAll` consumer retaining linked compound-arm plans, positioned caller binding and one enclosing prepared LIMIT/OFFSET owner; arm consumers preserve Exists runtime EList elision after prepare validation and do not re-resolve against an empty outer scope or decrement the shared counter twice. Physical-ready children run in the later pass at that same ready level, while module-dependent children remain after Filter (`whereexpr.c:exprSelectUsage`). Regression: `json-child-readiness.test.mjs`; correction evidence: [[card:card-m-f-k]] status. This bounded readiness translation follows `resolve.c:lookupName`, `select.c:sqlite3SelectPrep` and `wherecode.c:sqlite3WhereCodeOneLoopStart` prereqAll/notReady and TERM_CODED ownership, not a general virtual-table planner substitution. Tests: `json-mixed-readiness.test.mjs`, `json-mixed-resolution-controls.test.mjs`, `json-mixed-resolution.test.mjs`. Revision-bound author evidence and remaining acceptance obligations: [[card:card-m-f-k]] accepted status615/622.

Bounded JOIN/retained compound arms now use the same enclosing VM resolved
producer and projected full-row delivery for widths two/three. Retained children
are limited to existing single-table ORDER/LIMIT producers. Sequential ALL and
full-key coroutine merge keep their existing ownership. This is bounded author
implementation, not arbitrary composition or independent compatibility approval.
Source mapping, native/public tests and outstanding verification are in
[JOIN/retained evidence](research/join-retained-compound-implementation.md).
Unordered ALL dispatches bounded retained JOIN arms to the same resolved full-row
producer before arm emission, using expanded EList widths (including stars), not
raw syntax-item counts. Resolved arity is checked before producer lowering;
resolved result references also preserve demanded retained payloads.
[Expanded-width source/native/public controls](research/compound-expanded-width-evidence.md).
Specialized linked scalar/IN/EXISTS retain their
arity and shape gates; ordered/set table subqueries are not blanket-admitted.
[Linked contracts and accounting](research/join-retained-compound-contracts-evidence.md)
records finite native/error/invocation, live-key, rollback and cleanup controls.


## Linked JSON module enrollment and selected execution

- `json.c:jsonEachColumn` / `select.c:selectInnerLoop` requested values → `vdbe.ts:jsonColumnDemand`, legacy resolved binders, JsonTableRewind → `json.ts:openJsonTableCursor` demanded conversion. Ten positional slots remain; undemanded fields are NULL through sourceRow/AggInfo snapshots, explicit hidden TEXT/BLOB retains owning Mem copies. Final `finalizeJsonColumnReads` instruction selection maps each occurrence’s producer-slot reads to `JsonTableColumn` (null-extension writes to `JsonTableNullColumn`), preserving instruction addresses and ordinary owning snapshot Copies. `openJsonTableCursor.column` converts only executed reads; Rewind/Next position traversal. See [runtime-demand correction](research/card-r-d-lazy-column-repair.md). Handcrafted VM consumers read into separate owning registers before ResultRow/Close; Next targets include those reads. Direct cursor eager defaults do not apply to VM producer slots. Tests: `json-producer-close.test.mjs`; [caller audit/evidence](research/card-r-d-lifecycle-callers.md). Tests: `json-hidden-demand.test.mjs`, `json-hidden-consumers.test.mjs`; boundaries/evidence: [column demand](research/card-r-d-hidden-demand.md).

## Joined destination and row identity closure

`select.c:selectInnerLoop` SRT_Exists / `multiSelect` TK_ALL → `vdbe.ts:resolvedScalarSubqueryEmitter` no-source/compound branches: prepare validation, projection suppression, WHERE/OFFSET/shared LIMIT/Once/source-order presence exit. All-encoding/reset/error controls: `expression-subquery-composition.test.mjs`. `select.c:columnType/sqlite3GenerateColumnNames` negative column/IPK and COLLATE branches → `jsonResultMetadata` and mixed producer independent module-rowid caller; tests `json-mixed-ordered.test.mjs`, `json-table-functions.test.mjs`. [Scoped integration evidence](research/card-m-f-k-production-integration.md#reviewer-repair-integration). JSON planner modules remain production dependencies; experiment copies are excluded from this delivery.


- `select.c:selectExpander/cannotBeFunction`, `json.c:jsonEachConnect` → `resolve.ts:expandAndResolveSelect`, `json-table-plan.ts:jsonTableDeclaration`: genuine module declaration, catalog precedence, callable rejection and hidden-column metadata. Tests: `json-module-enrollment`, `hidden-source-expansion`.
- `where.c:whereLoopAddVirtualOne/whereLoopAddVirtual/whereLoopInsert`, `json.c:jsonEachBestIndex` → `where-json-loops.ts`, `where-plan.ts`: linked hidden constraints, usable-mask retries, shared dominance/budget insertion and selected argv. Tests: `json-virtual-candidates`, `json-table-plan`. IN/LIMIT virtual terms/orderByConsumed remain unmapped here.
- `expr.c:sqlite3CodeSubselect`, `select.c:selectInnerLoop`, `wherecode.c:sqlite3WhereCodeOneLoopStart` → `vdbe.ts:compileWideSubquery/compileInnerTableSelect`: linked outer storage/readiness, conditional Once, normalized LIMIT, shared Mem/Set/Exists, register payload/rowid, OFFSET and common module cleanup. Mixed AggInfo captures selected rows; retained physical input materializes into an actual ephemeral cursor before reading. Tests: `correlated-json-exists`, `scalar-linked-context`, `json-aggregate-paths`.

Current bounded evidence and remaining validation gaps: [integration evidence](research/card-m-f-k-production-integration.md), [[card:card-m-f-k]] status. This mapping is not a general virtual-table compatibility claim.


## Aggregate immutable-view substitution

`select.c:substExpr/substSelect` column-owner substitution →
`vdbe.ts:compileAggregateSelect` immutable-view branch re-resolves the substituted
SELECT via `resolveTransientArm`, retaining the shared VM/destination but replacing
obsolete expression carriers. Public nested-view/aggregate destination and
source-control coverage: `test/conformance/select-scalar-child.test.mjs`.
[Bounded working-tree evidence](research/card-m-f-k-production-integration.md).


# SQLite source map

## Ordinary CTE + mixed JSON source identity

`select.c:resolveFromTermToCte` SrcItem Table/subquery/CteUse and tag-select-0488 → `cte.ts:lowerOrdinaryCtes`, `vdbe.ts:transientSourceTable`, mixed `compileTableSelectProducer` and aggregate module adapter. Tests: `cte-module-owner.test.mjs` (all encodings; metadata, two executions, aliases/LIMIT, empty/NULL LEFT, changed bindings/reset, derived/recursive temporary admission and CTE rowid rejection); `cte-module-resources.test.mjs` covers combined retained budgets and lifecycle. [Bounded adaptation and native evidence](research/cte-module-owner/README.md).

## Retained GROUP scalar destinations

| Pinned upstream owner | Current TS owner | Tests/evidence |
| --- | --- | --- |
| `select.c:sqlite3Select` SF_Aggregate dispatch; `selectInnerLoop` SRT_Coroutine/Mem/Exists | `vdbe.ts` retained child aggregate dispatch and `compileDerivedProducer`, scalar subquery destination composition; EXISTS presence-only consumer after transient resolution | `retained-no-from-group.test.mjs`, `retained-group-native-public.test.mjs` |
| `resolve.c:resolveAlias`, aggregate argument/FILTER/ORDER ownership | `resolve.ts:resolvedExpressionCarrier` canonical identity plus original `sourceReduction`; aggregate modifier linked binding in `vdbe.ts` | alias FILTER/ordered group_concat/parenthesized max in no-FROM GROUP tests |
| GROUP sort/accumulator/HAVING and output LIMIT branches | shared aggregate compiler, existing private sorter and statement lifecycle (not independent evaluator) | `retained-group-resources.test.mjs`; [bounded native/control/resource accounting](research/retained-group-delivery.md) |



### Read-only metadata PRAGMA (bounded consumers)

`pragma.c:sqlite3Pragma/PragTyp_INDEX_INFO` → `pragma.ts:indexMetadataRows` (nColumn/nKeyCol width, aiColumn/name, aSortOrder/azColl/key). `compilePragma` and `metadataRows` retain their own lookup/WR alias and direct-emission versus module-check/iterator schedules. `metadata-index-production.test.mjs` compares both public consumers to pinned typed rows in three encodings/reset cycles; [source and analyzer evidence](research/card-e-n-pragma-red/INDEX-OWNERSHIP.md).

`wherecode.c` VFilter argv / `resolve.c` generated SELF / `expr.c:sqlite3ExprCodeGeneratedColumn` → physical-left scalar metadata dispatch to `compileInnerTableSelect`, `resolvedGeneratedExpressionCarrier`, `bindResolvedExpression` and shared `IfNullRow`/storage lowering. `pragma.c:pragmaVtabFilter/Next` → unchanged MetadataFilter/Next. Native typed/full-metadata regression: `metadata-generated.test.mjs`, captured by `capture-metadata-generated.py`; [source comparison and finite evidence](research/card-e-n-pragma-red/GENERATED.md). `select.c:updateAccumulator` positioned direct-mode row → metadata `compileAggregateSelect` caller → `compileInnerTableSelect.sourceRow/consumeRow` → existing AggInfo payload registers including independent identities; no scalar projection reparse. `metadata-generated-aggregate.test.mjs` compares typed/full metadata, two reset cycles and all encodings using `capture-metadata-generated.py --aggregate`.

`pragma.c:pragmaVtabConnect/pragmaVtabBestIndex/pragmaVtabFilter/pragmaVtabNext` → `pragma.ts:METADATA_MODULE_COLUMNS/metadataHiddenColumns/metadataSource`, `resolve.ts:moduleSourceSchema` → VDBE MetadataFilter/Next and canonical mixed projection. Bounded SELECT consumers admit `pragma_database_list`, `pragma_table_info`, `pragma_table_xinfo`, `pragma_index_list`, `pragma_index_info`, `pragma_index_xinfo` and `pragma_foreign_key_list` through genuine module declarations and shared MetadataFilter/Next. `pragma_database_list` has no hidden columns and accepts zero arguments; the other six declare hidden `arg`/`schema`. Resident main/temp filenames are empty strings, never Fetch URLs. Canonical visible-star expansion precedes mixed-source ORDER ordinals/aliases and result metadata. This is finite module admission, not general virtual-table planner parity; module reverse/RIGHT/FULL/NATURAL/USING shapes remain unadmitted. The TS producer shares catalog traversal with direct PRAGMA rather than nesting public SQL execution; hidden-field width follows upstream Result0 versus Result1/SchemaOpt flags. [Source comparison and retained public regressions](research/card-m-f-k-production-integration.md#metadata-family-restoration); finite independent acceptance: [[card:card-m-f-l]] status16.

Pinned `parse.y:1714–1721` → `parse.ts:productionAction` PRAGMA semantic ownership → `index.ts:prepare` admission → `pragma.ts:compilePragma` → normal `VdbeStatement`. `pragma.c:PragTyp_TABLE_INFO/INDEX_LIST/INDEX_INFO/FOREIGN_KEY_LIST/DATABASE_LIST` and `vdbeaux.c:sqlite3VdbeMultiLoad` map to catalog traversal and literal register loads/ResultRow. `build.c:sqlite3AddColumn` standard types, `sqlite3AddDefaultValue` and `malloc.c:sqlite3DbSpanDup` map to stored-DDL type/default-span producers. Generated `pragma.h`/`mkpragmatab.tcl` supplies result column names. `parse.y:plus_num` → numeric PRAGMA argument terminal; `build.c:sqlite3CreateIndex` linked order/azColl spelling and `convertToWithoutRowidTable` layout → schema Index/layout (folded lookup plus retained metadata name) → index metadata; [argument/collation regression evidence](research/card-e-n-pragma-red/argument-collation-repair.md); `sqlite3CreateForeignKey` pNextFrom prepending → reversed schema declaration-order FK consumption. `pragmaLocate`/`mkpragmatab.tcl` → pinned `pragma-names.ts` distinguishes unknown no-op from known untranslated forms; explicit-temp initialization → connection temp-residency state. Btree/Pager memory filename → empty snapshot filename (not acquisition URL). `db-public.mjs` and `memory-db.py` cover Db rows/residency and no-ops. `index-public.mjs` compares index/FK paths with independent pinned `index-native.json`. [Native/public repair evidence and remaining forms](research/card-e-n-pragma-red/REPAIR.md).

`build.c:viewGetColumnNames` → `resolve.ts:resolvedViewTable` (same stored-view source owner), `select.c:sqlite3ColumnsFromExprList/sqlite3SubqueryColumnTypes` → transient naming and metadata NONE-affinity retention → common TABLE_INFO emission. [VIEW evidence](research/card-e-n-pragma-red/VIEW.md) covers prepare-time derivation, not row inference; the bounded table-valued consumers share this same producer.

`pragma.c:pragmaVtabConnect/BestIndex/Filter/Next/Column`, `whereexpr.c:sqlite3WhereTabFuncArgs`, `wherecode.c` ready-term and VFilter/VNext lowering → `pragma.ts:metadataSource/metadataRows` shared catalog producer (table/view branches use `metadataTableSource/tableMetadataRows`), `METADATA_MODULE_COLUMNS/metadataHiddenColumns/metadataColumnDeclaredType`, `pragma.ts:setMetadataDatabases`/`index.ts:prepare` connection descriptor/residency binding, and `vdbe.ts` bounded private-source admission, MetadataFilter/Next state and shared result/cleanup. Seven bounded families: `pragma_table_info`, `pragma_table_xinfo`, `pragma_index_list`, `pragma_index_info`, `pragma_index_xinfo`, `pragma_foreign_key_list`, and sole-source `pragma_database_list`; logical/generated/view metadata is not a parallel evaluator. Result1+SchemaOpt families have hidden arg/schema slots: hidden EQ constraints and positional args bind through ordinary expressions; Result0 database_list has zero hidden slots/max arity zero and emits resident main/explicit-empty-temp descriptors with empty-text memory filenames. Ready outer INNER WHERE/ON prerequisites precede Filter, LEFT matching/null completion remains distinct; `select.c:sqlite3SelectPrep/selectExpander` expand before `resolve.c:resolveOrderGroupBy` → canonical mixed-source visible-result descriptors exclude hidden slots and feed ORDER ordinal/alias resolution, projection, metadata and destination width. [Expand-before-resolve repair evidence](research/card-e-n-pragma-red/TVF-STAR-ORDER.md). [Index/FK producer evidence](research/card-e-n-pragma-red/TVF-INDEX-FK.md) and [Result0/residency/star evidence](research/card-e-n-pragma-red/TVF-DB.md) extend the [initial table/view TVF evidence](research/card-e-n-pragma-red/TVF.md) and [independent assessment](research/card-e-n-pragma-red/independent-tvf-assessment.md). Explicit temp remains empty; attached schemas, database_list joins, metadata rowid and generic virtual-table/planner breadth remain unsupported. The mixed-source column binder rejects qualified metadata identity before JSON identity-register admission; physical and JSON identity remain separate. [R1 native/rejection evidence](research/card-e-n-pragma-red/TVF.md#r1-identity-boundary-repair).

`pragma.c:pragmaVtabConnect/Filter/Column/Next` + `select.c:sqlite3SelectPrep/AggInfo` → `vdbe.ts:compileAggregateSelect` retained metadata module NameContext and payload input → shared MetadataFilter/Next producer and grouped sorter. The source descriptor has no physical scan; hidden arg/schema preserve empty declared type. The scan selects hidden EQ inputs before Filter and evaluates residual WHERE once before aggregate input; the aggregate consumer does not repeat that predicate. [Bounded GROUP evidence](research/card-e-n-pragma-red/TVF-GROUP.md).


Current upstream → TypeScript → test/evidence navigation. The source root is
`reference/sqlite/sqlite-src-3530400/`, pinned by
[manifest](../reference/sqlite/manifest.json). [Translation guide](TRANSLATION.md)
owns current design; [API](api.md) owns the public contract. This map does not
claim complete upstream coverage or reproduce execution inventories.

## Ordinary materialized producer cursors

- select.c:7290–7295 preceding SrcItem/subquery and join-edge walk →
  vdbe.ts precedingFromCoroutineBarrier, consumed by all three route callers.
  Derived/CTE producer slots and schema views distinguish subqueries from physical
  prefixes; LEFT/RIGHT join representations imply native JT_OUTER.
  Tests: from-subquery-routes.test.mjs original executable0482 opcode assertion,
  physical/derived/view/expanded-CTE prefixes and crossed join barriers.
  [Scoped evidence](research/from-coroutine-prefix.md).

- select.c flattenSubquery restrictions 8/9/11/19, tags0482/0488 and
  selectInnerLoop SRT_EphemTab → vdbe.ts compileRetainedFilter:
  resolved transient producer tables, shared-builder ORDER/LIMIT child fill,
  private retained cursor mapping → compileInnerTableSelect WHERE/FULL/order
  consumer. select.c computeLimitRegisters and wherecode.c coroutine first/next
  plus where.c materialized Gosub → parent LIMIT before sourceProducers invocation;
  register-backed Yield rows or callable Once fill and retained FULL replay.
  select.c disableUnusedSubqueryResultColumns/tag0440 → resolved parent column
  uses (including nested scopes), ORDER-result dependencies and slot-preserving
  NULL rewrite before both bodies; original validation/metadata remain intact.
  parse.y VARIABLE / expr.c sqlite3ExprAssignVarNumber → retainSelectParameters:
  complete SelectNode.tokens in byte order plus generated reduction carriers,
  position identity shared by all existing CTE/compound/retained helper callers.
  Tests: retained-filter.test.mjs with pinned metadata/typed/reset/error oracle;
  from-subquery-routes.test.mjs retains the original t1 ORDER/LIMIT+WHERE case
  with exact-fixture native metadata/typed/reset proof and mixed-module prepare boundary
  ([contract adjudication](research/original-test-contract.md));
  [evidence](research/retained-filter.md), [demand correction](research/retained-filter-demand.md).

- build.c sqlite3SrcListAssignCursors / Parse.nTab; select.c tag-select-0488,
  selectInnerLoop SRT_EphemTab → vdbe.ts compileCteDerivedSources and fallback:
  shared-builder physical input cursor mapping, separate destination, fill/return
  and OpenDup reuse. compileRepeatedImmutableView reserves resolved input slots
  before allocating owner/dup, preserving the same Parse.nTab frontier invariant.
  Tests: select-repeated-view-parent.test.mjs (native companion),
  select-repeated-view-parent-builder.test.mjs, from-subquery-routes.test.mjs,
  select-cte-order-owner.test.mjs,
  select-cte-fallback-destination-owner.test.mjs (all encodings, bind/reset).
  expr.c sqlite3ExprAnalyzeAggregates (iDistinct = Parse.nTab++) →
  compileScalarSelect derived aggregate-expression input cursorFor mapping before
  DISTINCT/order allocation; select-scalar-child.test.mjs and
  select-scalar-cursor-owner.test.mjs (allocation invariant/all-encoding public resets).
  [Evidence and bounded residuals](research/limited-cte-cursor-ownership.md).

## Retained derived aggregate input

- select.c flatten restriction9, SRT_Coroutine and AggInfo input; where.c
  wherePathMatchSubqueryOB → vdbe.ts compileAggregateSelect input/adjacentGroups,
  resolvedScalarSubqueryEmitter linked outer binding and shared child cursors.
  Installed input/NameContext prevents late flattening; scalar compound merge
  receives the same SelectDest (select.c selectInnerLoop SRT_Coroutine).
  Regression coverage: cte-execution.test.mjs and recursive-cte-aggregate.test.mjs;
  [handoff evidence](research/cte-aggregate-handoff-repair.md).
- build.c sqlite3FinishCoding / vdbeaux.c sqlite3VdbeMakeReady Parse.nVar →
  select-compiler.ts aggregate publication of shared parameters.
- Public tests: derived-order-limit-aggregate.test.mjs (independent pinned producer
  derived-order-limit-aggregate-native.py), derived-aggregate-resources.test.mjs.
  [Bounded evidence and accounting](research/retained-aggregate-delivery.md).

The [complete prior map](research/card-u-history/SQLITE_SOURCE_MAP.md) preserves
original line/section pointers and run provenance; [history manifest](research/card-u-history/manifest.json)
records exact capture identity. [Oracle](oracle.md) owns reproducible development
setup. Baseline findings in the [mutable audit](reviews/translation-fidelity-2026-09-14.md)
require current producer/consumer verification, not automatic acceptance.

## API and immutable database

| Pinned implementing owners | Current TS owners | Tests/evidence navigation |
|---|---|---|
| `sqlite.h.in`; `main.c:sqlite3Close`; `prepare.c:sqlite3Prepare`; `vdbeapi.c:sqlite3_step`, `sqlite3_reset`, `sqlite3_finalize`, bind/column APIs | [src/index.ts](../src/index.ts), statement VM lifecycle in [vdbe.ts](../src/internal/vdbe.ts) | [test/select](../test/select/), [API lifecycle](api.md#lifecycle-and-cleanup); [[card:card-b]], [[card:card-t]] |
| `pager.c` read acquisition; `btree.c:sqlite3BtreeOpen`, page initialization/traversal/overflow routines | [storage.ts](../src/internal/storage.ts), [btree.ts](../src/internal/btree.ts): `BtreeDatabase`, `openBtreeDatabase` | [test/storage](../test/storage/), [test/storage](../test/storage/); prior map “Pinned source and usable development cache”, “Stage 3” storage sections |
| `vdbeaux.c:sqlite3VdbeSerialGet`, record comparison; `vdbemem.c`; `utf.c` | [record.ts](../src/internal/record.ts), [mem.ts](../src/internal/mem.ts), [utf.ts](../src/internal/utf.ts), [comparison.ts](../src/internal/comparison.ts) | [test/conformance](../test/conformance/), prior map “Stage 3 comparison/collation/record-key mapping”, “Internal Mem/value slice” |
| `build.c`, `pragma.c` schema metadata, `prepare.c` initialization and `select.c` view/result descriptors | [schema.ts](../src/internal/schema.ts), parser and resolver | [API metadata](api.md#stepping-bounded-work-and-rows); [[card:card-e]], [[card:card-r]] metadata evidence |

Immutable whole-file residency and browser async Fetch replace pager write/locking
machinery, not record/page semantics. UTF-8/UTF-16le/UTF-16be and overflow/bounds
remain required. WITHOUT ROWID primary layouts are not ordinary rowid roots.

## SELECT resolution and construction

`vdbeaux.c:sqlite3VdbeNoJumpsOutsideSubrtn` (995ff), called by
`wherecode.c:codeRIGHTJOIN` (2864), maps to `vdbe.ts:visitControlTargets` and
`compileInnerTableSelect`'s deferred `validateRightInterior`, with
`select-program.ts:reachesOwningReturn`. Address inspection is read-only; producer
exemptions and first-error timing remain unchanged. Direct family/sentinel/order
and public RIGHT/FULL controls: [source comparison](research/right-control-visitor.md).

| Pinned owners | Current TS path | Tests/evidence |
|---|---|---|
| `tokenize.c:sqlite3GetToken`, `parse.y`, generated Lemon parser, `prepare.c` tail/error flow | [tokenize.ts](../src/internal/tokenize.ts), [parse.ts](../src/internal/parse.ts), [lemon-runtime.ts](../src/internal/lemon-runtime.ts), [admission.ts](../src/internal/admission.ts) | [test/parser](../test/parser/); prior guide “Stage 3 parser and schema representation decision”; [[card:card-e]] |
| `resolve.c:lookupName`, `resolveExprStep`, `resolveSelectStep`; `expr.c` collation/affinity/subquery lowering | [resolve.ts](../src/internal/resolve.ts): `expandAndResolveSelect`, linked NameContext/aggregate owners; shared expression codegen in [vdbe.ts](../src/internal/vdbe.ts) | [[card:card-t-c]]; [linked scalar census](record:///status.md?card=card-t-c); prior guide/source map aggregate/subquery ownership sections |
| `select.c:sqlite3Select`, `sqlite3SelectDestInit`, `selectInnerLoop` | [select-compiler.ts](../src/internal/select-compiler.ts): `compileSelect`; [select-program.ts](../src/internal/select-program.ts): `SelectProgramBuilder`, `emitSelectDestination`; selected generators in [vdbe.ts](../src/internal/vdbe.ts) | [[card:card-t-b]], [[card:card-t-d]]; [fallthrough census](record:///status.md?card=card-t-b), [current integration evidence](record:///status.md?card=card-t-d) |
| `vdbe.c:sqlite3VdbeExec`, coroutine/branch/column/value operations | [vdbe.ts](../src/internal/vdbe.ts), [vdbe-primitives.ts](../src/internal/vdbe-primitives.ts) | [relational lifecycle](../test/conformance/relational-private-lifecycle.test.mjs), [aggregate lifecycle](../test/conformance/aggregate-group-lifecycle.test.mjs); [[card:card-t]] changed-export records |

Shared builder/parameters/destinations own selected compilation and publication;
branch decline precedes emission and selected errors propagate. Linked identities
and phase select physical/sorter/saved/coroutine registers. Accepted bounded
migrations do not establish full AggInfo/analyzer or arbitrary composition.

## WHERE and joins

[Runtime automatic-index/Bloom proposal](research/where-autoindex-admission.md)
and [native executable boundary/pending private assertions](research/where-autoindex-boundary.md):
`where.c:whereLoopAddBtree/constructAutomaticIndex/sqlite3ConstructBloomFilter`,
`whereInt.h:WhereLoop/WhereLevel`, `wherecode.c:codeAllEqualityTerms/filterPullDown`,
`vdbe.c:filterHash/Once/OpenAutoindex/FilterAdd/Filter` → `where-plan.ts` native-costed candidates/ready-frontier immutable automatic descriptors and independent standalone descriptors → `vdbe.ts:compileInnerTableSelect` Once/build/packed MakeRecord/FilterAdd/IdxInsert, live-affinity Filter/SeekGE/IdxGT, shared covering Column/LEFT NullRow. Standalone uses source-local build and authoritative persistent seek. `where.c:sqlite3ConstructBloomFilter` / `wherecode.c:filterPullDown` → shared Once construction of deeper ready persistent-index filters, consumed register placement before the first seek and initiating-level absent/NULL continuation; dependent RHS remains local. `where-autoindex-baseline.mjs` asserts independent/dependent placement, Once count, target equality and typed public rows/metadata from pinned pulldown receipts (current [[card:card-s-j-c]] status). IPK local and independent deeper-ready enrollment now uses Rowid build keys and MustBeInt before Filter/SeekRowid; native typed public controls are in the same runner. Dependent-IPK planner enrollment remains a reproduced gap; outer/IN/frame extensions remain gaps. `vdbe.c:OP_MustBeInt` → `vdbe.ts` shared Mem numeric conversion, nonzero-P2 no-match branch and zero-P2 mismatch; `relocateControlTargets` preserves the zero sentinel. `test/value/must-be-int-continuation.test.mjs` covers all encodings, typed conversions, reset and saved mismatch identity; primitive error coverage complements the native local/deeper-ready IPK SQL controls, not full standalone closure. Shared `PrivateKeyVmCursor` owns positioning and execution cleanup; no fake persistent index or decoded-row join exists.
Adjacent `where-autoindex-capture.py` and `where-autoindex-baseline.mjs` map native
ON/OFF EXPLAIN, all3enc typed rows/metadata/reset, actual NOT INDEXED controls and dispatched automatic build/insert/probe/filter/covering counters. Bounded author evidence and remaining observation/resource/wider-consumer gates: [[card:card-s-j-b]] status; this is not independent acceptance.
[Historical twelve-family inventory](research/where-beta4-admission.md) applies to7d9/W174/V19,
not current-runtime certification. Current selected RIGHT/FULL mapping is bounded:
`where.c:constraintCompatibleWithOuterJoin/whereUsablePartialIndex/whereLoopAddAll`
→ `where-plan.ts:analyzeWhere/usablePartialIndex/planWhere`: up to three physical
rowid sources with exactly one RIGHT/FULL barrier, source-order prerequisite,
RHS-owned outer ON admission, WHERE retained post-extension. Two-source physical
rowid-LHS/WR-RHS pairs also participate: `wherecode.c:2175–2186` →
`emitWrPrimaryPosition` exact primary NotFound/continue and selected complete PK
reads → existing typed match set; `wr-matched-capture.py` / `wr-matched-native.json`
/ `wr-matched-index.test.mjs` map forced/unforced matched and fresh-drain controls,
three encodings; `wr-matched-controls.test.mjs` maps post-selected lifecycle errors.
`wherecode.c:2914–2920` fresh single-source `WHERE_RIGHT_JOIN` → caller
`rightJoinDrain` retains exact primary positioning and disables covering substitution;
`wr-boundary-capture.py` / `wr-boundary-native.json` / `wr-boundary.test.mjs`
map mixed composite PK, physical-empty LHS, metadata/reset, damaged-root and stale-PK continuation.
[Decision and finite evidence](research/wr-matched-evidence.md); bounded independent
acceptance is attributed to parent [[card:card-s]] status51/G84/K-f35.
Repeated barriers, wider/WR-LHS/multiple-WR/module matched layouts retain fallback.
`where.c:7394ff` / `wherecode.c:2740ff` pRJ →
`vdbe.ts:compileInnerTableSelect`: selected physical index rowid tail feeds the
exact match set before WHERE, independent of deferred primary lookup; unmatched
drain retains its separate primary reader and shared continuation.
`right-matched-index.test.mjs` → native typed/five-metadata/twice-reset/error
controls, selected/NOT INDEXED physical accounting, all encodings.
`right-matched-safety-capture.py` / `right-matched-safety.test.mjs` map the same
pRJ selected RHS identity and vdbe.c interrupt/error/cleanup path to representative
corrupt required/off-path reads, post-selected execution controls, match-set capacity
and saved-first-error/refund/reuse assertions across encodings.
[Evidence and bounded tradeoffs](research/right-matched-evidence.md).
Three-physical-source implementation (bounded independent acceptance:
[[card:card-s]] [review18](record:///review.md?card=card-s&v=18)) →
`three-source-red-capture.py` / `three-source-native.json` /
`three-source-right.test.mjs`; representative selected cleanup/corruption →
`right-matched-safety-capture.py --three-source` /
`three-source-safety-native.json` / `right-matched-safety.test.mjs`.
[Source/caller ordering argument and controls](research/three-source-matched-evidence.md);
review18 assesses this extension, rather than inheriting two-source approval.
`expr.c:sqlite3ExprCompare` → `where-plan.ts:indexedExpressionIdentity/indexedBinding`
and immutable `WhereTerm.indexedIdentity` → `admitIndexConstraint`: resolve query
column leaves against the indexed source, preserving nested COLLATE/structure.
Qualified expression and wrong-alias controls map to `three-source-right.test.mjs`;
nested-COLLATE negative coverage remains in `run-advanced-index-ts.test.mjs`.
No mechanical family-count credit,
whole-query guarantee or final ROOT acceptance is implied.

`where.c:whereLoopOutputAdjust` (3037ff, `pExpr->pRight` at3090) →
`where-plan.ts:outputAdjust/expressionOperand`: live ordinal RHS projection,
no per-insertion child array or cross-call mutable-graph memo. Progress/error
ordering and all-encoding borrowed-carrier replacement are covered by
`where-plan-analysis.test.mjs` (output RHS projection); original150+150/21002
budget stress remains unchanged. Bounded timing evidence: [[card:card-s-f-b]] status.


`whereexpr.c:sqlite3WhereExprAnalyze` → [where-plan.ts](../src/internal/where-plan.ts)
terms/dependencies. `where.c:whereLoopAddBtree`, `wherePathSolver`,
`sqlite3WhereBegin`, `sqlite3WhereEnd` → candidate/path/level state and SELECT
caller in [vdbe.ts](../src/internal/vdbe.ts). `wherecode.c` → seek/range/deferred
positioning and residual checks; `resolve.c` → resolved ORDER/alias/column identity.

Tests: [multisource-inner-order](../test/conformance/multisource-inner-order.test.mjs),
[multisource-left](../test/conformance/multisource-left.test.mjs),
[multisource-right-full](../test/conformance/multisource-right-full.test.mjs),
[advanced-index runner](../test/conformance/run-advanced-index-ts.test.mjs).
Evidence: [[card:card-k]], [[card:card-s]],
[card-s status](record:///status.md?card=card-s), prior map advanced-index/selected
WHERE sections, [mutable audit tail](reviews/translation-fidelity-2026-09-14.md).

Current boundaries: JSON `json.c:jsonEachFilter/Next/Rowid` and
`wherecode.c:2738–2958` → `vdbe.ts:compileInnerTableSelect` module rowIdentity,
register-prefix nulling and common-interior unmatched Filter replay;
`json-right-full.test.mjs` tests both physical/module directions, independent
aliases, duplicates, metadata, ordered output and reset against pinned native output.
`select.c:checkOnExpr/selectCheckOnClauses` → `resolve.ts` linked source-identity
checks for outer table-function arguments and constrained ON clauses, including
nested/compound children; `vdbe.ts` RIGHT fallback filters prereq against its
positioned prefix. Prepare/error-phase and finite coverage:
[JSON evidence](research/recursive-join/json-right-full-evidence.md).
Per-barrier RIGHT/FULL state; selected expression/partial/covering/
WITHOUT ROWID paths, not optimizer completeness.
`whereexpr.c:sqlite3WhereSplit`, `wherecode.c` ripe-constraint passes →
`vdbe.ts` outer-ON caller consumes ordered base conjuncts from RIGHT-aware
constraint analysis, noncorrelated before TERM_VARSELECT. Uncorrelated scalar-first
NULL guards preserve native error order; correlated/reversed controls suppress.
Evidence: [[card:card-k-e]] status and `right-residual.test.mjs`.
`expr.c:sqlite3ExprIfTrue/IfFalse` (AND/OR/NOT), `exprEvalRhsFirst` → joined
`vdbe.ts:compilePredicate`: recursive polarity/NULL policy, sole-subquery operand
postponed, shared caller-patched failure exit. Leaves delegate actual polarity
and NULL policy to `compileExpressionTree`, including synthetic BETWEEN AND.
Scalar/table/child/compound WHERE, ON, HAVING and FILTER rejection callers use
false-or-NULL; value arguments remain eager and NOT switches polarity. The
scalar-table residual now shares the boolean owner (no duplicate AND/OR emitter).
`where-predicate.test.mjs` and its native-first compact goldens cover rejection,
required errors, nested OR, child destinations, ON, HAVING/FILTER and CASE value
boundaries in three encodings. [Bounded caller repair evidence](research/where-predicate-repair.md).
This is not full specialized comparison/TRUTH/BETWEEN branch credit.
`right-residual.test.mjs` covers nested error guards, decisive neighbors, both
operand orders, typed rows/errors and reset across INNER/LEFT/RIGHT/FULL and
encodings; [[card:card-k-e]] status retains pinned native and author gate evidence.
Genuine IPK/rowid proof and
complete resolved ORDER/NULL flags precede plan consumption. Conservative typed
sorting handles unproved BIGNULL ordering. Ordinary continuation must revisit
`scan.loopStart` including DeferredSeek before projecting a new row. WR NOT INDEXED
uses the primary layout. Prior baseline seek/scan predictions are historical,
not universal current failures.

## Sort, compound and aggregates

Ordinary physical arm expansion/arity and compound ORDER source identity map
`resolve.c:resolveSelectStep/resolveOrderByTermToExprList`, `expr.c:sqlite3ExprCompare`
and `select.c:multiSelect` to `compileCteUnionAll` → `compileSimpleTableCompound`,
`resolveCompoundMergeOrder` → `resolveTransientArm` / `expressionStructurallyEqual`,
including the `emitScalarCompoundMerge` consumer.
[G44 finite native/public regression](../test/conformance/g44-compound.test.mjs),
[source/provenance and limits](research/g44-compound-evidence.md).

| Pinned owners | TS consumers | Tests/evidence |
|---|---|---|
| `select.c:pushOntoSorter`, `generateSortTail`, `computeLimitRegisters`, `DistinctCtx`, `SortCtx`; `vdbe.c` sorter/ephemeral ops | [vdbe.ts](../src/internal/vdbe.ts), [private-state.ts](../src/internal/private-state.ts), [comparison.ts](../src/internal/comparison.ts) | [relational lifecycle](../test/conformance/relational-private-lifecycle.test.mjs); prior guide ORDER/DISTINCT/LIMIT sections |
| `select.c:multiSelect`, `multiSelectByMerge`, `multiSelectCollSeq` | `resolveCompoundMergeOrder` / `emitScalarCompoundMerge` and compound/table/CTE/derived producers in [vdbe.ts](../src/internal/vdbe.ts); shared destinations | [compound collation](../test/conformance/compound-collation.test.mjs), [UNION ALL](../test/conformance/compound-union-all.test.mjs), [VALUES unsupported](../test/conformance/compound-values-unsupported.test.mjs); [[card:card-j]], [[card:card-t]] |
| `select.c:updateAccumulator`, grouped/non-grouped codegen; `resolve.c` aggregate analysis; `func.c` callbacks | linked aggregate phases in [resolve.ts](../src/internal/resolve.ts), lowering/VM in [vdbe.ts](../src/internal/vdbe.ts), [functions.ts](../src/internal/functions.ts) | [aggregate lifecycle](../test/conformance/aggregate-group-lifecycle.test.mjs), [JSON numeric groups](../test/conformance/json-group-numeric-types.test.mjs); [[card:card-l]], [[card:card-t-c]] |
| `expr.c:sqlite3CodeSubselect`, `sqlite3ExprCodeIN`, RHS construction | linked scalar/EXISTS/IN destinations and correlated rebuild/Once control in [vdbe.ts](../src/internal/vdbe.ts) | [[card:card-m]], [[card:card-t-c]]; prior map expression-subquery sections |

[Surviving finite adaptations](TRANSLATION.md#surviving-finite-materialization-adaptation)
are not the same-VM coroutine merge algorithm. [Finite disposition](record:///status.md?card=card-t&v=96)
and [[card:card-t]] retain bounded evidence and limitations; lack of a native
resumable stack is not a current platform rationale. Expression InSet now requires
packed BLOBKEY storage: `parse.y:seltablist` immediate `LP select RP` child →
`parse.ts:sourceList` derived SrcItem; ON/function-argument SELECTs remain expression
children, not independent metadata producers. Parser production guard and packed
all-encoding ON scalar/vector/EXISTS controls map this seam; [R1 evidence](research/card-m-packed-independent-review.md#r1-repair--srcitem-production-ownership).
`select.c:SRT_Set` → shared MakeRecord/IdxInsert destination;
`vdbe.c:OP_MakeRecord` affinity-before-size → `Mem.recordConversionBytes`
branch prediction + shared MakeRecord conditional scratch admission/finally;
[owner matrix/tests/evidence](research/card-m-conditional-conversion-admission.md)
maps no-op versus actual conversion and preserves packed admission/overlap.
`vdbe.c:OP_IdxInsert` → PrivateKeyVmCursor.insert/private BLOBKEY packed snapshot;
VDBE private control supplies synchronous bounded snapshot checks before borrowed
input copying, followed by asynchronous insertion checks. Public all-encoding
large Once/correlated reset schedules in `packed-public-resource.test.mjs` and
[repair evidence](research/card-m-packed-independent-review.md#large-packed-snapshot-control-repair)
cover the admitted-large-input caller contract;
`expr.c:sqlite3ExprCodeIN` steps 3/6 → exact seek then NULL fallback (scalar first
row only, vector traversal). `btree.c:First/Next/payload` → private cursor traversal
and callback-scoped payload. `btree.c:IndexMoveto` overflow branch and
`accessPayload/copyPayload/PagerGet/unref` map to `private-blobkey-pages.ts`
overflow loops and module-private `copyBorrowedBytes`: same bounded page chain,
checkpoint, copy and cleanup, with view liveness checked immediately before a
native typed-array bulk copy. [Capability boundary and tests](research/card-s-i/private-blobkey-copy-capability.md).
No borrowed membership evaluator remains; unrelated DISTINCT/set-operator cursors retain their own contracts. [Packed public evidence](research/card-m-packed-membership.md)
and [source-control tests](../test/conformance/row-vector/structure.test.mjs) map
these branches, not general storage/complexity parity.

## Derived sources, CTE and windows

- `select.c:flattenSubquery`, SrcItem coroutine/materialized branches,
  `resolve.c` transient descriptors → [cte.ts](../src/internal/cte.ts),
  [resolve.ts](../src/internal/resolve.ts), same-builder producers in
  [vdbe.ts](../src/internal/vdbe.ts). Evidence [[card:card-m]], [[card:card-n]],
  [[card:card-t]]; prior map subquery/view and ordinary WITH sections.
- `select.c:generateWithRecursiveQuery` Queue/Current/setup/recursive/destination
  control → `recursiveCteOwner`, `CtePrepareContext`, recursive generators in
  [vdbe.ts](../src/internal/vdbe.ts). Body versus consumer LIMIT ownership and
  duplicate/queue order remain separate. Setup `sqlite3Select(pSetup,&destQueue)`
  (select.c2788ff) → `compileTableSelectProducer` / `compileScalarSelect` with
  `SelectDest.queue` → `emitSelectDestination` FIFO/priority/history delivery
  (selectInnerLoop1307ff/1464ff). Setup expressions no longer have a parallel
  manual evaluation loop. Source-free GROUP/HAVING delegates through
  `compileAggregateSelect` with the same queue destination (not output).
  Tests: `recursive-cte-setup.test.mjs`;
  [bounded CF04 evidence](research/recursive-join/cf04-evidence.md).
  `select.c:sqlite3Select` retained
  materialization → `compileRecursiveJoinedSelect` → ephemeral destination →
  shared `compileInnerTableSelect`/`compileAggregateSelect`, with retained cursor
  handles skipped by physical OpenRead. VDBE Rewind/Next/Column/Rowid dispatch
  ephemeral handles through the existing private cursor primitive. `where.c`
  LEFT match/NullRow completion → shared LEFT loops with retained cursor readiness;
  `vdbe.c` OpenEphemeral/OpenDup initialize independent null-row handles;
  `btree.c` btreeMoveto/Insert + `vdbeaux.c` RecordUnpack actual nField map
  to the private packed writer's nonempty/maximum-width (not exact-width)
  admission. Short-record retained-KeyInfo regression: `private-key-vm-reuse.test.mjs`;
  pinned debug amalgamation witness and qualifications in
  [primitive evidence](research/where-autoindex-primitives.md), `short-key-witness.c`.
  Rewind/Next publish empty/exhausted flags; SeekRowid clears after integer seek;
  NullRow/Column/Rowid/IfNullRow consume handle-local state without deleting
  shared records. Clear/sort preserve flags while invalidating positions.
  [Branch evidence](research/recursive-join/left-evidence.md). `select.c:columnTypeImpl`
  follows the right-most recursive arm to Current-table metadata. Tests:
  `recursive-cte-left.test.mjs`, `ephemeral-null-row.test.mjs`,
  `recursive-cte-join.test.mjs` and `cte-admission.test.mjs` (pre-emission
  specialization decline preserves derived/multiple recursive dispatch);
  `select.c:tag-select-0484` CteUse reuse → `compileRecursiveJoinedSelect` one
  retained producer plus per-alias OpenDup cursors, shared WHERE/AggInfo consumers.
  `recursive-cte-repeated.test.mjs` covers INNER/CROSS/LEFT/GROUP, correlation,
  queue/consumer controls, resets/rebinds and bounds/cancellation;
  [repeated-reader comparison and typed native/public evidence](research/recursive-join/repeated-evidence.md).
  [Native/public evidence and boundaries](research/recursive-join/README.md).
  Evidence [[card:card-n]], [[card:card-n-c]], [[card:card-t-d]].
- `window.c:selectWindowRewriteExprCb` terminal projection → shared
  `compileInnerTableSelect` caller-selected sourceRow policy (complete snapshots
  for AggInfo; module-only for window physical-cursor Yield handoff); regressions
  json-mixed-rowid-red/metadata-generated-aggregate plus
  `physical window input retains only rewritten terminals`
  in window-rewrite.test.mjs. [Beta5 evidence](research/card-s-i/window-owner-correction.md).
- `window.c:sqlite3WindowRewrite`, `sqlite3WindowCodeInit`,
  `sqlite3WindowCodeStep`, `windowCacheFrame` →
  [window-rewrite.ts](../src/internal/window-rewrite.ts): `sqlite3WindowRewrite`,
  shared lowering in [vdbe.ts](../src/internal/vdbe.ts).
  Tests [retained endpoint integration](../test/conformance/select-window-retained-endpoint-integration.test.mjs),
  [first/nth endpoint](../test/conformance/window-first-nth-endpoint-owner.test.mjs).
  Evidence [[card:card-o]], [[card:card-t]] and prior map window sections.
- `btree.c:sqlite3BtreeTableMoveto`, `vdbe.c:OP_SeekRowid` → finite private
  `seekRowid` in [private-state.ts](../src/internal/private-state.ts), awaited VM
  caller. Controlled async linear adaptation is not native Btree complexity.
  [Primitive tests](../test/conformance/private-endpoint-seek-control.test.mjs),
  [public tests](../test/conformance/window-endpoint-seek-control-public.test.mjs),
  [repair evidence](record:///status.md?card=card-t-d&v=456).

Windows and multi-source/CTE consumers are no longer blanket preimplementation
gates; actual bounded semantic branches govern admission. Cached EXCLUDE/frame
schedules retain endpoint ownership; arbitrary cross-feature composition is not
promised.

## Functions and encoding

`func.c`, `printf.c:sqlite3_str_vappendf`, `date.c`, `json.c`, `utf.c`,
`vdbemem.c` → [functions.ts](../src/internal/functions.ts),
[ordinary-scalars.ts](../src/internal/ordinary-scalars.ts),
[pattern.ts](../src/internal/pattern.ts), [printf.ts](../src/internal/printf.ts),
[date-time.ts](../src/internal/date-time.ts), [math.ts](../src/internal/math.ts),
[json.ts](../src/internal/json.ts), [utf.ts](../src/internal/utf.ts),
[mem.ts](../src/internal/mem.ts).

`func.c:patternCompare` initial literal-`]`/prior endpoint, range reset and
seen-XOR-invert branches → `pattern.ts:globSet`; shared
`cases/pattern-class-state.json`, `pattern-class-state-native.py`,
`pattern-class-state.test.mjs` and `run-ordinary-scalars-pattern-ts.mjs` under
`test/conformance/` cover primitive and typed scalar/infix paths.
[A18 bounded evidence](research/a18-pattern-class-state.md).

`date.c:computeYMD_HMS/parseModifier` calendar-cache authority →
`date-time.ts:apply` consumes `displayFields` before cache invalidation for
ordinary/compound month/year and retains `start of` calendar state;
`test/conformance/cases/date-overflow.json`, `capture-date-overflow.py` and
`run-date-overflow-ts.mjs` cover typed pinned-native overflow/order/floor controls,
including retained `nFloor` across repeated floor and intervening modifiers versus
ceiling/numeric-reset and calendar-recompute branches.
[A19 evidence](research/a19-date-overflow.md).

`date.c:setDateTimeToCurrent/osLocaltime/toLocaltime/parseModifier(utc)`,
`vdbeapi.c:sqlite3StmtCurrentTime`, `vdbe.c:iCurrentTime` and
`os.c:sqlite3OsCurrentTimeInt64` → private `date-time.ts` environment,
`index.ts` symbol enrollment and `VdbeStatement` Function clock. Entry reset
and UTC provenance use the shared producer; failed clock acquisition remains
uncached so later calls retry as `sqlite3StmtCurrentTime` does.
`resolve.c:resolveExprStep` registration checks/Expr.op2 → generated carrier and
both virtual bindings → PureFunc/P5 → FunctionContext.notPure → reached date
branches. Tests: `run-date-time-provider-ts.mjs`, `run-date-time-provider-failure-ts.mjs`,
`run-date-time-generated-matrix-ts.mjs` (native metadata/nested/STORED matrix),
`run-date-time-once-ts.mjs` (expr.c constant walker), `run-date-time-entry-ts.mjs`
(real-task/independent entry cache) and `run-date-time-registration-ts.mjs`.
[Admission assessment](research/card-q-a-a-provider-admission.md),
[repair evidence and residual matrix](research/card-q-a-b-provider-repair.md).
`date.c:strftimeFunc` format/NULL short-circuit precedes `isDate` in
`evaluateDateTime`; generated native/public matrix and ordinary provider/failure
runners cover NULL formats and reached nonNULL neighbors. Constant scalar Once
is a charged opcode: bounded-expression regression retains a finite23-fail/24-row
boundary for `hex(?1)`, including saved-error/reset/reuse (same evidence link).
`date.c:isDate`/`setRawDateNumber` → shared `isDate`/`parse`/`rawDateNumber`;
`timediffFunc` → sequential complete `isDate` admission before calendar consumers;
value_text → private
`Mem.valueText`, with consumer-owned C-NUL boundaries in parse/format/apply.
`parseModifier` numeric prefix/unit branches overwrite incoming n before use;
unixepoch/auto preserve floating add-before-round and range-before-cast order.
[Argument receipts/generator and public runner](research/card-q-a-b-date-admission.md)
cover these paths without changing selected upstream denominators.

`json.c:jsonLookupStep` reached-step path parsing and shape/NOTFOUND exits →
`json.ts:pathStep/jsonLookup/editNode/pathLabelIndex` (unparsed tail threaded into construction;
raw quoted spans plus escape flags, producer-label byte comparison via `jsonReadLabel`,
retained mutation labels with deferred TEXT rendering; [quoted-path evidence](research/card-r-b-quoted-path.md);
bounded index digit accumulation and contextual from-end NOTFOUND before delimiter
validation). [Index boundary matrix](../test/conformance/json-from-end-delimiter-order.test.mjs)
compares all shared scalar consumers against [pinned native capture](research/card-r-b-from-end-native.json).
`json.c:jsonMergePatch/jsonPatchFunc/jsonBlobEdit/jsonBlobOverwrite/jsonAfterEditSizeAdjust`
→ `json.ts:mergePatchBlob/JsonPatchBlob/jsonPatch` → shared VDBE json_patch/jsonb_patch:
private byte-buffer edits, per-member first-match scan, raw-label copy, overwrite
header widening, recursive delta/depth and target-before-patch parsing.
`json.c:jsonLabelCompare/jsonLabelCompareEscaped/jsonUnescapeOneChar` → byte-span
`jsonRawLabelEqual/jsonEscapedLabelEqual`; `jsonTranslateBlobToText` → `jsonBlobText`
→ owned UTF-8 Mem TEXT (byte consumers do not decode). Public tests:
`json-mergepatch-duplicate-delete.test.mjs`, `json-mergepatch-byte-order.test.mjs`,
`json-mergepatch-raw-label.test.mjs`;
[native evidence/limits](research/card-r-b-mergepatch.md).

[Path reachability](../test/conformance/json-path-reachability.test.mjs) covers
reached errors versus unreached suffixes across extraction/type/length/arrows and
TEXT/JSONB mutation callers. Scoped author evidence: [[card:card-r-b]] status.

`json.c:jsonLookupStep` missing-key/array-end branches and
`jsonCreateEditSubstructure` → `json.ts:editNode/createEditSubstructure`, using
private copy-on-write containers and retaining label encodings. Regression:
[missing edit substructure](../test/conformance/json-missing-edit-substructure.test.mjs)
(TEXT/JSONB, no-shell bounds, scalar shape, sequential edits, reset/reuse);
scoped author evidence and remaining matrix: [[card:card-r-b]] status.

JSON parser/path/mutation/JSONB and aggregate/table callbacks are translated
internals, not host JSON.parse semantics. Tests
[JSON full scalar](../test/conformance/json-scalar-full.test.mjs),
[table functions](../test/conformance/json-table-functions.test.mjs),
[aggregate paths](../test/conformance/json-aggregate-paths.test.mjs),
[BLOB document](../test/conformance/json-blob-document.test.mjs),
[pattern/window](../test/conformance/ordinary-scalars-pattern-window.test.mjs).
Evidence [[card:card-p]], [[card:card-q]], [[card:card-r]] and
[card-r metadata status](record:///status.md?card=card-r).
`json_pretty` accepted bounded delivery `f1eb053` is retained in this baseline; built-in JSON is not a blanket gap.
Exact function tranche runs/IDs remain in existing oracle/conformance research,
not duplicated here.

## Current schema, vector and packed-consumer mapping

| Pinned producer/control | Committed TS consumer | Evidence |
|---|---|---|
| `build.c:sqlite3EndTable`, `resolve.c:sqlite3ResolveSelfReference` | `schema.ts` immutable generated/STRICT publication; `parse.ts` retained DDL | [generated](research/card-t-c-generated-consumers/README.md), [STRICT](research/card-e-h-strict/README.md) |
| `expr.c:sqlite3ExprCodeGetColumn`, `vdbe.c` TypeCheck | `vdbe.ts` logical/generated binding, BUSY/finally, NullRow and single-column type check | [generated](research/card-t-c-generated-consumers/README.md), [boundaries](research/card-e-h-strict/boundaries-README.md) |
| `expr.c:sqlite3ExprVectorSize`, `sqlite3ExprCodeIN` | `vdbe.ts` field-width/vector IN destinations; `resolve.ts` linked source | [vector review](research/card-i-c-row-vector-review.md) |
| `wherecode.c:sqlite3WhereCodeOneLoopStart`, `where.c:sqlite3WhereEnd` | `where-plan.ts`, shared ordinary/INNER/scalar/represented LEFT WR PK dedup and continuation | [source comparison](research/card-s-i/source-owner-comparison.md) |
| `func.c` GroupConcatCtx/step/inverse/value; `printf.c` StrAccum growth | `vdbe.ts` ConcatCtx/concatAppend/concatDefinition/concatResult | `window-concat-straccum.test.mjs`; [source/control boundary](research/card-s-i/review28-extrema-application.md) |
| `vdbeaux.c` closeAllCursors/sqlite3VdbeHalt; `vdbemem.c` aggregate release | `vdbe.ts` #closeWindowExtrema / #halt / AggReset; `Mem` detached cleanup | `window-extrema-cleanup.test.mjs`; [throwing-destructor adaptation](research/card-s-i/review28-extrema-application.md) |
| `window.c` min/max application sequence/SeekGE/Delete/Last | `vdbe.ts` packed application state via `PrivateKeyVmCursor` / `PrivateBlobkeyPages` | [typed ties, cleanup, inherited storage boundary](research/card-s-i/review28-extrema-application.md) |
| `window.c` bounded frame comparison/step/return/inverse control | `window-rewrite.ts`, `vdbe.ts`, `mem.ts`, packed private owners | [owner correction](research/card-s-i/window-owner-correction.md) |
| `btree.c:sqlite3BtreeInsert`, `balance` | `btree.ts`, `private-state.ts`, `record.ts`; selected packed private VM consumers | [acceptance matrix](research/card-s-i/acceptance-matrix.md) |
| `where.c` selectivity, `vdbeapi.c:sqlite3_bind` expiry | `schema.ts` sample loading, `where-plan.ts` bounded consumers, `index.ts` reprepare | [reprepare](research/card-h-b-reprepare/README.md) |

Current [guide](TRANSLATION.md) and [API](api.md) own admission. The
[reconciliation archive](research/card-u-reconciliation/README.md) preserves
superseded map additions and exact run attribution without making them current
contract authority.

### Mixed physical/JSON input and metadata

`where.c:sqlite3WhereEnd` ON-match/null-extension → mixed
`vdbe.ts:compileTableSelectProducer`; `select.c` aggregate production → existing
`compileAggregateSelect` input-register/AggInfo seam with SELECT-private
`SchemaGraph.withTransientTable`. `json.c:jsonBlobChangePayloadSize/jsonEachColumn`
→ `json.ts:openJsonTableCursor` offsets; `select.c:columnType` versus column names
→ `jsonResultMetadata` COLLATE naming without origins.
`json-physical-left-red.test.mjs` and `json-mixed-integration.test.mjs` supply
public typed, metadata/error/reset evidence across three encodings;
[repair provenance](research/card-r-d-physical-json-repair.md),
[verification bounds](research/card-r-e-mixed-json-verify.md).
No host registration or generalized virtual-table planner credit.

### Review27 mixed row identity and delivery state

Mixed physical/JSON AggInfo input now retains separate physical OP_Rowid and
JSON per-scan identity slots, including grouped sorter/saved rows. JSON identity
resets to zero on rewind and increments on successful Next; unmatched LEFT
extension is SQL NULL. rowid/_rowid_/oid are not JSON id/key/offset aliases.
Direct implicit identity metadata follows select.c:columnType: INTEGER rowid
origins, or the physical IPK declared name/type. Ordinary recursive aggregate
input keeps its original layout, without the mixed rowIdentities flag.
Pinned json.c:jsonEachCursorReset/Next/Rowid, expr.c negative-column lowering and
select.c accumulator/metadata consumers map to vdbe.ts identity registers and
AggInfo source/input/group capture. All-encoding IPK/non-IPK native/public
companions are in json-mixed-rowid-integration.test.mjs;
[correction evidence](research/card-r-e-review27-correction.md).
Accepted pretty `f1eb053` bounded implementation is retained from MAIN; no
pretty source change or breadth claim is part of this mixed correction.


### Additional bounded index/FK table-valued PRAGMA consumers

`pragma_index_list`, `pragma_index_info`, `pragma_index_xinfo` and `pragma_foreign_key_list` share direct-PRAGMA catalog traversal and existing statement-owned metadata Filter/Next/Column state with table_info/xinfo. Hidden arg/schema retain empty declared type versus NULL visible type, normal runtime binding/reset and physical-left correlated schema joins with explicit projections. Qualified metadata identity remains temporarily unsupported; JSON/physical rowid ownership is separate. Mixed metadata stars expand visible fields in source order, excluding hidden arg/schema. Sole-source `pragma_database_list` has zero hidden slots (Result0), max arity zero, and consumes resident main/explicit-empty-temp descriptors; filenames remain empty text by the immutable-memory API boundary. Joins involving database_list remain temporarily unsupported. This is not generic vtab admission. Native evidence and precise boundaries: [index/FK TVF evidence](research/card-e-n-pragma-red/TVF-INDEX-FK.md).


### Standard declared-type metadata

build.c sqlite3AddColumn1530–1586 / util.c sqlite3ColumnType104 / select.c columnTypeImpl → parse.ts declaredTypeSource → schema columns → resolver descriptors. Standard/custom/null metadata boundaries: declared-type-standard-native.test.mjs (allenc/reset/alias/generated/STRICT/view/catalog) and original multisource test16:1. [Evidence and separate generated-value gap](research/card-k-c-declared-type/README.md).

## Generated REAL opcode mapping

Pinned expr.c:sqlite3ExprCodeGeneratedColumn/GetColumnOfTable → generated lowering → vdbe.c:OP_Affinity/OP_TypeCheck → vdbe.ts:opcodeRealAffinity → existing Mem IntReal/double. Native/public generated-real-value-native.test.mjs exercises six-byte boundaries, STRICT/STORED/VIRTUAL and represented callers.

[Isolated candidate evidence and remaining boundaries](research/card-t-generated-real/README.md). Candidate pending independent review; not MAIN incorporation.

- `window.c:selectWindowRewriteExprCb` generated projection / `select.c:columnTypeImpl`
  → `resolve.ts:resolvedProducerProjection` and recursive grouped lowering in
  `vdbe.ts`; lifted terminals retain lexical bindings, generated result ordinals
  own descriptors, ephemeral recursive sources have no physical origin.
  [Eight-case pinned typed/metadata parity](research/recursive-group-window/README.md).
  `select.c:sqlite3ColumnsFromExprList` direct-column naming and SRT_Coroutine
  producer ownership map to `transientSourceTable` and retained-source
  `compileWindowSelectLowering`/`compileInnerTableSelect` for CTE/module input.
  [Composition tests and boundary](research/cte-json-window-composition.md).

## JSON grouped identity metadata

`select.c:selectInnerLoop/codeDistinct/computeLimitRegisters/generateSortTail` →
`vdbe.ts:compileTableSelectProducer` mixed JSON projection, Found/IdxInsert,
KeyInfo/Sorter and SelectDest; `json-mixed-ordered.test.mjs` four-module,
three-encoding typed row/metadata/reset matrix.
[Evidence](research/card-r-d-ordered-consumer.md).

`wherecode.c:sqlite3WhereCodeOneLoopStart` prerequisite and outer-join deferral
branches, plus `resolve.c:lookupName` and `whereexpr.c` source usage → mixed
`compileTableSelectProducer` complete-scope binding before source-identity AND-term lowering:
INNER/CROSS terms precede JSON/metadata Filter; inner-dependent terms remain
residual. LEFT retains ON-match/WHERE/null-extension ownership. Public typed
rows, full descriptors, step-error phase and repeated execution/reset controls:
`json-mixed-readiness.test.mjs`, [native/source evidence](research/card-r-d-readiness.md).
Visible/hidden name-collision prepare errors and qualified controls:
`json-mixed-resolution*.test.mjs`, [resolution evidence](research/card-r-d-resolution.md).

`json.c:jsonEachConnect` schema-owned virtual declaration and
`select.c:columnTypeImpl` negative TK_COLUMN/iPKey/schema origin branches →
`vdbe.ts:compileAggregateSelect` SELECT-private TableNode provenance
binding → `resolve.ts:descriptor` original-source metadata → existing aggregate
saved-phase result descriptor. Dedicated row identities remain independent of
JSON parse offsets/id. [Pinned capture and public regression](research/card-r-d-grouped-rowid-metadata.md)
cover duplicate aliases, computed/physical controls, all4 modules/all encodings
and NULL extension/reset; no generic module or planner parity claim.

### Linked NOTNULL range owner

Pinned `whereexpr.c:1331–1360` turns a non-rowid column NOTNULL test outside
outer-ON into a linked virtual `x > NULL` term (`TERM_VNULL`), with zero RHS
prerequisites and the parent's dependency mask. `where-plan.ts:analyzeClause`
retains that parent/child relationship as `virtualNull`; it is not an ordinary
SQL NULL comparison. `wherecode.c:1997/2099` exempts this bound from NULL guards;
the ordinary, joined and recursive-OR range consumers in `vdbe.ts` use the same
flag for start/end guard suppression. `wherecode.c:aStartOp` maps to
`where-prefix.ts:emitPrefixSeek`: zero-key Rewind/Last, not a zero-field seek;
when `nConstraint == nSkip`, already-positioned prefix columns fall through
without a redundant suffix seek. `where.c:sqlite3WhereEnd` maps to shared
`finishPrefixLoop` restart/exit patching.

Current positional stat1 skipscan ownership is `where-plan.ts:btreeLoops` →
shared `where-prefix.ts` → the existing ordinary/joined/recursive-OR consumers,
not an eager distinct-prefix scan. Native/typed selection and boundary evidence,
including NOTNULL direction/end and joined no-start continuation, is retained in
[owner evidence](research/card-s-g/IMPLEMENTATION.md#notnull-linked-range-repair-continuation).
[Generated-fixture closure](research/card-w-current-integration-outcome.md) and
`test/storage/skipscan-prefix-seek.test.mjs`, `skipscan-seekscan-state.test.mjs`,
`test/conformance/skipscan-position-owner.test.mjs` and
`skipscan-docs.test.mjs` map current primitive/control/document contracts.
Historical disabled-caller checkpoints in the owner evidence are not current
production exclusions. These bounded mappings do not establish arbitrary
optimizer or STAT4 sample parity.

## Bounded STAT4 sample consumers

| Pinned upstream owner | Current TS owner | Tests/evidence |
| --- | --- | --- |
| `analyze.c:loadStat4`, sample counts/record acquisition; `vdbemem.c:sqlite3Stat4ProbeSetValue` and ProbeFree | `schema.ts:loadStat4Samples` acquires encoded records; `stat4-record.ts` privately retains owned padded identity for scalar/probe borrowing while public reads copy; `stat4-probe.ts:Stat4Probe` shares Mem affinity/comparison and restores active prefixes/all-slot cleanup | `stat4-loader-primitive.test.mjs`, `stat4-probe-primitive.test.mjs`, `stat4-owned-sample.test.mjs`; [ownership evidence](research/card-s-h/SAMPLE_OWNERSHIP.md); [mapped review](research/card-s-h/d-diagnosis/MAPPED_REVIEW.md) |
| `where.c:whereKeyStats` (1718), equality/IN/range estimators | `stat4-estimate.ts:whereKeyStats` virtual-prefix search; `where-plan.ts:sampleEquality`, `sampleRange` consume contiguous prefix/literal equality, IS/NULL, literal-list IN and scalar range/DESC estimates | `stat4-keystats.test.mjs`, `docs/research/card-s-h/public-first.test.mjs`; [integrated evidence](research/card-s-h/main-integration/) |
| `where.c:sqlite3WhereBegin` second pass (7086–7106), HIGHTRUTH/HEURTRUTH | `where-plan.ts:WhereTruthState`, `buildAll` reconstruct whole loop groups with restored construction budget and progress checks; probe callers restore prefix state on failure | `docs/research/card-s-h/caller-first.test.mjs`, `stat4-schema-lifecycle.test.mjs`; same integrated evidence |

| `where.c:whereRangeSkipScanEst`, `vdbemem.c:sqlite3Stat4Column` | `stat4-skipscan.ts:stat4Column/stat4SkipScanRange` scalar sample extraction/count loop; `where-plan.ts:indexLoopEstimate` invalid-prefix branch consumes adjustment or close-bound fallback | `docs/research/card-s-h/skiprange-*.test.mjs`, `numeric-production.test.mjs`; [useful native/profile evidence](research/card-s-h/skiprange-native.json) |

These are bounded delivered consumers, not independent histograms or arbitrary native plan/cost parity. Wider vector/function/subquery probes and remaining STAT4 skipscan sample-range refinements remain gaps. Parameter-sensitive reprepare is separately mapped in the current guide; this sample slice alone does not certify general reprepare parity.

## Right-nested correlated membership residual

`expr.c:sqlite3CodeRhsOfIN/sqlite3ExprCodeIN` → `vdbe.ts:compileWideSubquery` linked joined binding, correlated no-Once SRT_Set and packed probe; RIGHT downstream readiness remains with joined continuation. Exact original positives and adjacent atomic ordered-compound gate: `test/conformance/right-nested.test.mjs`. [Native-first typed three-encoding and affected control/lifecycle evidence](research/right-nested-in/README.md). No runtime admission change or general nested-join completeness claimed.

Ordered filtered/projected full-row ordinary table arms use resolved scan destinations into the same-VM A/B merge; separate order/permutation and full-output duplicate keys, initial-empty A scheduling, balanced UNION/ALL and independent ALL capacities map to `select.c:multiSelectByMerge` and `resolve.c:resolveCompoundOrderBy`. [Current bounded source/test evidence](research/card-j-d-b-a-c-filtered/MERGE.md). Unordered ordinary table UNION ALL scans sequentially; unordered non-ALL uses the same full-row merge via `select.c:multiSelect`'s invented ORDER route. Local DISTINCT remains scan-owned typed ephemeral production. [Wide native/source evidence](research/compound-wide-repair.md).

### CF06 aggregate source enrollment

`select.c:sqlite3Select/updateAccumulator` and window rewrite's inner grouped
SELECT consume WHERE-positioned rows; `wherecode.c` coroutine/virtual loop
branches retain Filter/Next ownership. `vdbe.ts:compileAggregateSelect` now uses
resolved `aggregatePlan.sources` identity and the shared sourceRow/consumeRow
register seam for JSON-containing inputs regardless of ordinal/count, with one
identity slot per source. `aggregate-module-position.test.mjs` covers reversed
and third-source grouped/window input, typed metadata, reset/rebind and error
ordering across encodings. [Evidence/boundaries](research/card-l-c/cf06-positioned-input.md).

### Ordered mixed metadata consumers

`select.c:selectInnerLoop/pushOntoSorter/generateSortTail`, `resolve.c:resolveOrderGroupBy` and `wherecode.c` ready-term/LEFT completion map to the shared mixed-source `compileSelect` binder, candidate subroutine, SorterInsert and drain/destination in `vdbe.ts`. Metadata retains `MetadataFilter/Next` and the shared catalog producer, not JSON identity. Bounded admission, comparison and native-backed tests: [TVF-ORDER](research/card-e-n-pragma-red/TVF-ORDER.md). DISTINCT/LIMIT joins, metadata identity and database_list joins remain deferred.

### Metadata module declaration and resident caller restoration

`pragma.c:pragmaVtabConnect/pragmaVtabFilter` and registry Result0/Result1/SchemaOpt → `pragma.ts:METADATA_MODULE_COLUMNS/metadataHiddenColumns/metadataSource`; `resolve.ts:moduleSourceSchema` enrolls all seven genuine declarations. `index.ts:setMetadataDatabases` binds connection resident main/temp state. `select.c:sqlite3SelectPrep` visible expansion and ORDER resolution → mixed metadata canonical projection in `vdbe.ts`; MetadataFilter/Next appends only declared hidden payload. Tests: retained `card-e-n-pragma-red` tvf-five/db/order/star-order/bindings/admission/boundaries and `test/conformance/metadata-restoration.test.mjs`. [Bounded evidence and qualifications](research/card-m-f-k-production-integration.md#metadata-family-restoration).

### Metadata singleton destination correction

`select.c:selectInnerLoop` SelectDest → `vdbe.ts:compileTableSelectProducer`
singleton and mixed consume callbacks with register high-water synchronization,
including sorter drain. Filter/Next retains iteration ownership; shared AggInfo
retains aggregate semantics. Native typed/full-metadata/reset coverage:
`test/conformance/metadata-destination.test.mjs`; [evidence and boundaries](research/metadata-destination-correction.md).

## VM host delivery control boundary

| Pinned source | Execution owner | Tests and rationale |
| --- | --- | --- |
| `vdbe.c:check_for_interrupt`, `vdbeaux.c:sqlite3VdbeReset` | VM private work/control remains per-unit; [host admission](../src/internal/vdbe-host-admission.ts) is separate conditional task transport | [private continuation/reset and stable merge](../test/select/vdbe-private-continuation.test.mjs), [source comparison/evidence](research/card-t-d-vm-admission-disposition.md) |


## Direct JSON Window input

Single-source JSON each/tree Window inputs now consume the original shared WHERE
coroutine with source-identity register locations and independent rowid, rather
than B-tree Column/Rowid. Existing window rewrite/frame owners remain unchanged.
This is bounded progressive admission, not arbitrary module/window support.
Pinned metadata/typed rows and reset comparisons:60 variants/180 native runs;
no new upstream assertion credit or denominator change. Direct controls include
admission and suspended cancellation/deadline recovery. See
[finite evidence](research/direct-json-window/README.md).

- `expr.c:TK_AGG_COLUMN/useSortingIdx`, `select.c:updateAccumulator` grouped sorter drain → `vdbe.ts:bindSorterSnapshot` recursively selects saved register leaves for module aggregate arguments before expression lowering; producer conversion occurs before Next/EOF, drain Copies retain ownership. Tests: `json-grouped-snapshot.test.mjs` (nested arithmetic/CASE/COALESCE/cast/IN/BETWEEN, four modules, TEXT/actual JSONB, all public encodings, reset). [Evidence and bounded guarantees](research/card-r-d-grouped-snapshot.md).

| `json.c:jsonTranslateTextToBlob`, `jsonbPayloadSize`, `jsonValidFunc`, `jsonbValidityCheck`, `jsonTranslateBlobToText` | `json.ts:Parser.value`, `jsonbSize`, `jsonValid` | `json-foundation-boundaries.test.mjs`; [depth/header evidence](research/card-r-a-json-boundary-green.md) |

| `json.c:jsonTranslateTextToBlob` numeric production; `jsonConvertTextToBlob`; `jsonErrorFunc` | `json.ts:Parser.numeric`, `Parser.parse`, `jsonErrorPosition` | `json-numeric-production.test.mjs`; [evidence](research/card-r-a-numeric-green.md) |

| `json.c:jsonbValidityCheck`, `jsonArgIsJsonb`, `jsonValidFunc`, `jsonErrorFunc`, `jsonUnescapeOneChar`, `jsonBytesToBypass`; `utf.c:sqlite3Utf8ReadLimited` | `json.ts:jsonbValiditySteps`, `jsonbUnescapeLengthSteps`, `jsonArgIsJsonbSteps`, `jsonValidSteps`, `jsonErrorPositionSteps`; `vdbe.ts:Function/PureFunc` async drivers | `jsonb-validation.test.mjs`, `jsonb-unicode.test.mjs`; [recursive unescape evidence](research/card-r-a-jsonb-unicode-green.md); [shared validator/error evidence](research/card-r-a-jsonb-validation-green.md); [cooperative owner/caller evidence](research/card-r-a-json-validation-progress.md); [nested TEXT5 bypass controls](research/card-r-a-json-text5-progress.md) |

| `json.c:jsonEachFilter` document admission → sqlite3_value_text(root) → sqlite3Strlen30/lookup | `vdbe.ts:JsonTableRewind` passes Mem; `json.ts:openJsonTableCursor/jsonSqlText` owns ordered private conversion and C-string path | `json-table-root.test.mjs`; [pinned typed/metadata/error/lifecycle evidence](research/json-table-root/README.md) |

## JSON semantic error ownership

`json.c:jsonEachPathLength` reverse candidate lookup/payload comparison and
`jsonExtractFunc` diagnostic conversion map to json.ts private path-error
classification; array-insertion contextual conversion has a separate sentinel.
Control failures are never inferred from message text. Tests:
`json-root-parent-errors.test.mjs`, `json-root-parent-native.test.mjs`,
`json-path-control.test.mjs`. [Owner source comparison](research/card-r-b-lazy-jsonb-delivery/root-parent-errors/evidence.md);
[combined independent verification](research/card-r-e-json-final-verification.md).

### Enabled math and combined scalar callers

`func.c:ceilingFunc/logFunc/math1Func/math2Func/piFunc` and
`vdbe.c:numericType` → `math.ts`, `Mem.valueNumericTypeCopy` → registry
`functions.ts` → resolver/`select-compiler.ts` Function lowering → `vdbe.ts`.
Tests: `run-math-cases-ts.mjs` (23 cases/69 typed observations, 30 registration
rows/29 names), `math-manifest.test.py`; INTEGER-preserving rounding and
second-operand log coercion retain source ownership. ECMAScript Math is the
browser-safe libm adaptation; finite host last-bit qualifications persist.
`func.c:math2Func` and pow/power registration rows → shared `math.ts:pow`
callback: abs(base)=1 with ±infinite exponent returns 1 before result admission;
other inputs retain Math.pow. Tests: `a20-pow.test.mjs` with native-first
`cases/a20-pow.native.json` (44 pairs/both aliases/three encodings, metadata,
reset/binding/arity). [Bounded comparison/provenance](research/a20-pow.md).
DATE/provider mappings above use the same combined callers, not a parallel
execution path. [Combined provenance/validation](research/card-q-a-b-combined-r3.md).

`select.c:selectInnerLoop` nResultCol/nSdst → `compileSimpleTableCompound` resolved expanded width, contiguous row and full-row local DISTINCT ephemeral destination (not compound set accumulation). `multiSelectByMerge` duplicate versus ORDER keys → existing shared merge with full-row callback payload and retained-arm identity. [Tests](../test/conformance/compound-multi-output.test.mjs), [repair evidence](research/multi-output-compound-repair.md).

## Retained recursive prefix RIGHT/FULL

`select.c` CteUse/tag-select-0484 and `wherecode.c:sqlite3WhereRightJoinLoop`
→ `vdbe.ts:compileRecursiveJoinedSelect` retainedCursors/cursorFor → existing
`compileInnerTableSelect` per-barrier match/drain. Physical identity remains rowid;
retained RHS uses `private-state.ts:rowid` insertion sequence+1 at both sites.
Drain carries retainedCursors/cursorFor; preceding handles receive NullRow.
[Native/public metadata, duplicate and alias discriminators](research/recursive-join/right-full-evidence.md).

## Joined metadata Window input

`window.c:sqlite3WindowRewrite/CodeStep`, `windowAggFinal/windowCodeOp` and
`pragma.c:pragmaVtabFilter/Next` map to `vdbe.ts:compileTableSelectProducer`,
`compileWindowSelectLowering` original-input WHERE coroutine and disjoint
cumulative-peer/generic-RANGE drains. Genuine metadata source identity is carried
by sourceRow registers, not physical Rowid. Tests: `joined-metadata-window.test.mjs`
and `joined-metadata-window-controls.test.mjs`; [source comparison/native evidence](research/joined-metadata-window/README.md).
No additional upstream assertion credit or general module planner closure.

## Bounded LIKE/GLOB prefix selected ranges

Pinned `whereexpr.c:isLikeOrGlob/exprAnalyze TERM_LIKEOPT` maps to
`like-prefix.ts:likePrefixRange` and `where-plan.ts:analyzeClause` byte-owned
paired GE/LT terms, provenance and complete child relationships. `where.c`
paired candidate enrollment maps to `capabilities`; generic range estimates are
used (no prefix STAT4 extraction). `wherecode.c` counter setup/fixup and
`where.c:sqlite3WhereEnd` map to standalone `compileBound`, String8 and shared
WhereEnd DecrJumpZero. `vdbe.c:OP_String8/OP_String` maps to encoded Mem loads
then counter-controlled BLOB conversion. Existing reprepare owns bound TEXT
inspection/expiry. Complete residuals remain intentionally enabled on both
passes: extra scalar work, not conditional-disable or native work parity.

Current standalone rowid-index boundary (including scalar equality prefixes) and fallback gaps:
[guide](TRANSLATION.md#bounded-likeglob-prefix-ranges). Native identity, SQL,
fixtures, EQP/programs, typed results and metadata are retained in
`test/conformance/cases/like-prefix-native.json`; producer
`capture-like-prefix.py`. Tests: `like-prefix-{red,primitive,string8,native-red,branches}.test.mjs`.
`cases/like-prefix-branches-native.json` maps wherecode direction XOR/counter
setup and WhereEnd empty/repeat branches to actual ordered SQL across encodings;
first/second persistent seek fault/cancel controls cover VDBE saved-error cleanup.
`cases/like-prefix-composite-native.json` and `like-prefix-composite{,-red}.test.mjs`
map saved_nEq scalar recursion to the same full-key seek, equality NULL exit,
field[nEq] direction XOR and shared WhereEnd repeat; no new lowering owner.
Revision-bound verification and acceptance obligations: [[card:card-s-c-d-n]].

## Bounded recursive JOIN-arm compounds

Direct consumer resolution: `resolve.c:lookupName` (schema/table/alias checks),
`select.c:sqlite3SelectPrep` before `generateWithRecursiveQuery` →
`prepareRecursiveSource` → linked `expandAndResolveSelect` →
`bindResolvedExpression` with resolved Current register locations.
`recursive-cte-resolution.test.mjs` covers qualifiers/alias hiding/schema,
ambiguity, EXISTS diagnostics, LIMIT 0, reset/rebind and operation controls in all
three encodings. [CF02 evidence](research/recursive-join/cf02-evidence.md).

Same-operator UNION/UNION ALL consumers admit recursive INNER/CROSS/LEFT arms and physical arms through the existing full-row compound merge. One lazy Once-guarded retained recursive producer supplies independent OpenDup readers; Queue/Current retains body controls while the compound owner retains outer ORDER/LIMIT, arity and full-row duplicate semantics. Leftmost setup-expression collation is independent of rightmost metadata provenance. Materialization charges the full requested producer before its first row; this is not streaming or native work/allocation parity. Mixed operators, grouped/window/derived arms and additional recursive declarations remain temporary gaps in this route; RIGHT/FULL and physical producer-term joins remain outside this slice.

Pinned `select.c:multiSelect/multiSelectByMerge`, CteUse tag-select-0484 and `selectAddColumnTypeAndCollation` map to `vdbe.ts:compileRecursiveCompoundSelect/compileSimpleTableCompound/prepareRecursiveSource` and `select-compiler.ts` dispatch. `test/conformance/recursive-cte-compound.test.mjs` and [source comparison and finite native/public evidence](research/recursive-join/compound-evidence.md) cover this boundary, without additional upstream assertion credit.
