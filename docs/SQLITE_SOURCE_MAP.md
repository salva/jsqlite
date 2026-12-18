# SQLite source map

## Expression bytecode ownership

- `parse.y:1514–1526` → `parse.ts` shared expression reduction: try singleton
  constant/nonvector EQ/UPLUS first, otherwise transfer a bare `TK_SELECT`
  (including transparent parentheses) to the direct IN SELECT RHS. The syntax
  children retain original labels. `resolve.ts` then links the RHS as membership
  and checks its width against the linked LHS; `where-plan.ts` and `vdbe.ts`
  consume that linked SELECT through their existing selected/residual paths.
  See `singleton-select-membership.test.mjs` and the surviving-SELECT exclusions
  in `where-plan-analysis.test.mjs`.
- `parse.y:1235ff` → `sqlite3ExprFunction` (`expr.c:1169ff`) and `resolve.c:1142ff` → decoded scalar-call name in `resolve.ts` and `vdbe.ts` reduction lowering; result labels retain the original token spelling.
- `expr.c:2395ff,2965ff,5198ff,5234ff,6200ff,6400ff` → `expression-compiler.ts` scalar operand order and NULL guards; predicate consumers retain their own polarity and NULL policy. IS/IS NOT and vector comparisons do not use that scalar shortcut.
- `expr.c:4592ff,5457ff`, `vdbe.c` `OP_NotNull`/`OP_CollSeq`, and `func.c` `sqlite3GetFuncCollSeq` → shared inline coalesce target and preceding-opcode collation in the scalar function context.
- `expr.c:4610ff,5171ff,5683ff` and `vdbe.c:2162ff` → IF/IIF reuse searched CASE; reached CASE arms and CAST operands code to the requested target, with `Cast` mutating that Mem in place. `expr.c:5704ff,6060ff,6200ff,6400ff` → synthetic comparisons have no parent `EP_Subquery` guard; projected BETWEEN still combines both comparisons, separate from predicate branching. See `test/conformance/scalar-ownership.test.mjs` and the saved CASE/BETWEEN observers.

- `expr.c:248–442` (`sqlite3ExprCollSeq`, `sqlite3BinaryCompareCollSeq`) →
  optional sequence and separate explicit flag in `expression-compiler.ts` and
  linked reduction semantics in `resolve.ts`. `where.c:319–419,3185–3194` →
  `where-plan.ts` consumes the same flag-first comparison selection through
  `collation.ts` for equality/range and vector-IN access admission;
  `test/conformance/where-comparison-collation.test.mjs` checks indexed rows,
  comparison orientation and virtual access terms. `expr.c:3738–3755,4109ff` →
  IN(SELECT) field comparisons and scalar list's left-only sequence;
  `vdbe.ts:compileWideSubquery` preserves scalar versus vector SELECT identity.
  `expr.c:538–555,5534–5550` → linked vector field descriptors in
  `expression-compiler.ts` and `vdbe.ts`, with COLLATE value emission descending
  to the operand and sequence acquisition left to comparison/key consumers.
  `test/conformance/linked-comparison-collation.test.mjs` checks losing and
  winning unavailable names, linked NOCASE, saved vector fields and Set keys.
  Public comparison, WHERE/HAVING and compound projection controls:
  `test/conformance/select-derived-table-compound-owner.test.mjs`.

- `expr.c:538–551` (`sqlite3VectorFieldSubexpr`), `659ff`/`697ff`
  (`exprVectorRegister`/`codeVectorCompare`), `4516` (`sqlite3ExprToRegister`),
  `4950` (`sqlite3ExprCodeTarget`), `5683` (TK_CASE), `6048`
  (`exprCodeBetween`), and `6120/6286` (`sqlite3ExprIfTrue/False`) →
  `expression-compiler.ts` `compileExpressionTree`: save the scalar or all
  vector fields once; comparisons use the original list or linked EList
  fields for affinity and independent collation provenance. Simple CASE
  lowers via EQ and false-or-NULL rejection, and BETWEEN via GE/LE under AND.
  `resolve.c:1391ff` → `resolve.ts` links SELECTs, retaining resolved projection
  widths and producer errors. `expr.c:5474ff` checks width at scalar target
  coding. Synthetic EQ dispatches on the saved left width; parsed comparisons
  and IN keep their separate consumer checks. `expr.c:3490ff`,
  `5797ff`/`5875ff`, `util.c:242ff` and `build.c:145ff`/`243ff` map to scalar
  SELECT versus row-misuse diagnostics and main-body versus deferred constant
  diagnostics in `expression-compiler.ts` (no change to executable factoring).
  `expr.c:4883ff`/`5234ff`/`5273ff`/`5876ff` assign temporary operands by
  coding path: both arithmetic operands, the second coded value AND/OR
  operand, and the operand of nonliteral negation, value NOT and bit-not.
  `select.c:687–694` and `expr.c:5973ff` share a pending
  diagnostic over the ordered EList; see `select-singleton.ts`, ordinary
  physical row delivery in `vdbe.ts`, and `row-vector/saved-case.test.mjs`.
  `codeVectorCompare` and `sqlite3CodeSubselect` check for pending errors at
  their own entry points, not as CASE-wide or EList-wide aborts. The retained
  no-FROM scalar fallback passes the enclosing diagnostic into WHERE and EList.
  `expr.c:631ff,717ff,3854ff` → `vectorOperand` and SELECT adapters in `vdbe.ts`:
  the entered child can contribute to the enclosing EList; a pending error
  skips a second SELECT without skipping inline fields of the current comparison.
  Singleton and positioned/ordinary physical projection owners can borrow that
  state. Other SELECT producers and statement-wide phase ordering are not covered
  by these local boundaries.
  `resolve.c:814–833` and `where.c:4194` → `resolve.ts:resolvedSourceColumnDemand`
  and the physical SELECT covering checks: linked lexical references contribute
  demand to the matched FROM occurrence before selecting its reader.
  Public and branch-provenance controls:
  `test/conformance/saved-case-comparison.test.mjs` and
  `test/conformance/row-vector/saved-case.test.mjs`. Outer-ON propagation
  stops at the attached SELECT. The TS register-valued branch adaptation emits
  `ShortCircuit`/`Boolean`; these are not native opcode sequence equivalents.
- `select.c:688/720/1285` → projection and deferred row consumption by
  enclosing SELECT producers, with `select-delivery.ts` for destinations.
  `vdbeaux.c:272/637/1321/2647` → append, patch and finalize via the expression
  emitter and `select-program.ts`; `vdbe.c:sqlite3VdbeExec` → dispatch in
  `vdbe.ts`. See `test/conformance/expression-compiler.test.mjs` for finalized
  Program and reached typed caller controls, including retained nested SELECTs.

## Implicit aggregate output ORDER

`select.c:8215–8259,8908–8926` → `compileAggregateSelect` prospective ORDER
KeyInfo/open before local LIMIT, then direct finalized destination delivery;
`compileWideSubquery` keeps initialization/Once and delegates the local gate.
The retained-source aggregate branch in `compileScalarSelect` shares
`emitImplicitAggregateOrderOpen` and keeps the producer LIMIT separate.
`expr.c:sqlite3CodeSubselect` → `computeScalarLimitRegisters` through the
retained consumer and local aggregate fallback for Mem/Exists regardless of
ORDER. Set keeps row-count LIMIT; caller-owned gates are not emitted again.
`vdbe.c` OpenEphemeral/SorterOpen and `vdbeaux.c` halt/reset → typed
`PrivateBlobkeyPages`/`SorterCursor` ownership and VM cleanup, independently
of sorter insertion. See `test/conformance/review78-implicit-order`.

## Physical expression caller: aggregate Exists

`expr.c:3921–3960` → `compileTableSelectProducer`'s expression callback,
`resolvedScalarSubqueryEmitter` and `compileWideSubquery`: linked outer
positions, false initialization and scalar LIMIT/OFFSET before child scan.
`select.c:7637ff,8734–8754,8904–8912,1172,1412` → `compileAggregateSelect`
and SELECT destination delivery: no Exists ORDER setup, group finalization,
HAVING, then output OFFSET and presence. See the correlated bind/reset and
boundary controls in `test/conformance/review78-implicit-order`.

## Physical expression caller: retained aggregate Set and Exists

`expr.c:3680–3735,3921–3960` → `compileTableSelectProducer` delegates the
linked aggregate SELECT before legacy scan admission checks. `select.c:4336–4345,8055ff`
→ `compileAggregateSelect` consumes a coroutine with independent producer LIMIT.
`resolve.c:846–853,1805–1864` retains outer name binding and correlation;
`select.c:7637–7653,8432–8450` and `expr.c:analyzeAggregate` distinguish dropping
Exists ORDER before AggInfo from enrolling local accumulator columns for Set/Mem.
`select.c:6834–6852,8852–8873,8899` → implicit `AggReset` separates NULL saved
cells from the integer first-row flag consumed by the min/max FILTER magnet
(`mem-filter-first` in Review78).
`select.c:1172,1391–1416,8904–8911` → output admission then Set insertion or Exists
presence. See the `corr-*` controls in `test/conformance/review78-implicit-order`.

## Source-free single-arm expression SELECT

expr.c `sqlite3CodeSubselect` → `resolvedScalarSubqueryEmitter`/`compileWideSubquery`
(Once, initialized Mem/Exists, scalar LIMIT/OFFSET). `select.c:8257,8292,8338–8354,8931`
and `where.c:6943–6957,7034` → `compileScalarSelect` → `select-singleton.ts`
`beginSingletonSelect`: bounds, constant-candidate WHERE, OFFSET, staging and
row delivery/exit fixups. `select.c:1168–1210,1293–1301,1384–1450,1518–1524`
distinguishes ordinary pre-EList OFFSET from DISTINCT UNIQUE post-EList OFFSET
and omits EList for Exists. `resolve.c` enclosing NameContext →
`linkedPlan`/`expressionBinding`; `select.c` `columnType`/`TK_SELECT` → resolved
aggregate result descriptor. Controls: `select-singleton.test.mjs`,
`limit-offset-adjudication.test.mjs`, `select-scalar-child.test.mjs`.
The retained no-FROM fallback in `compileScalarSelect` does not use
`beginSingletonSelect`; it shares a local stage/deliver schedule across its
Mem/Exists and IN RHS Set callers. `expr.c:3905–3957` → initialized Mem and
separate EList staging; `selectInnerLoop` → DISTINCT UNIQUE EList before
OFFSET, Copy or Set insertion after it. Set retains raw row-count admission
and probes after the producer exit. See `nested-distinct-offset.test.mjs` and
[finite evidence](research/source-free-scalar-owner.md). Physical DISTINCT,
derived and compound residuals remain separate.

## Physical CASE boolean identity

resolve.c lookupName/resolveExprStep TK_IS and expr.c TK_TRUTH →
vdbe.ts bindResolvedExpression/assignTableExpression keyword provenance and
compileExpressionTree truth lowering; test/select/sqlf0006.test.mjs compares
eighteen original physical occurrences and24 nearby native typed/reset controls;
RHS COLLATE classification follows resolve.c TK_IS, with six additional
single/multi-source, three-encoding truth/ordinary-operand differential matrices.
`test/select/sqlf0006-members.json` indexes all124 completed-report symptom
members plus3 incomplete-report extras with exact excluded/unrun dispositions.
[Boundary and adaptation evidence](research/sqlf0006-physical.md).

## Finite R4 materializer lifecycle controls

`select.c` DISTINCT/group/materialize and `vdbe.c` SorterInsert/IdxInsert/Insert
→ production SorterCursor/EphemeralIndexCursor insertion owners;
`r4-family-lifecycle.test.mjs` compares exact pinned native rows, interrupts after
successful insertion and checks saved-error reset/finalize/release/reuse.
`wherecode.c codeINTerm`/`vdbe.c next_tail` → PrivateKeyVmCursor.next;
`selected-select-in-lifecycle.test.mjs` observes movement after LHS seeks and
checks cancellation/deadline and balanced release, with exact native ID receipts.

`window.c sqlite3WindowCodeStep` (`OP_Insert`) → `vdbe.ts` window buffer
MakeRecord/NewRowid/Insert → `EphemeralIndexCursor.insert`. The public
`r4-window-midwork.test.mjs` observes successful buffer insertion before abort,
checks saved-error reset/finalize, balanced release and connection reuse, and
compares typed replay with `r4-window-native.py` pinned read-only capture.
[Finite family evidence and explicit remaining closure](research/h-b-r4-materializer-matrix.md).
This is bounded author evidence, not whole-window/R4 acceptance.

## Resolver diagnostic traversal and aggregate WHERE demand

- `walker.c:64–112` and `resolve.c:1160–1484` → `resolve.ts`
  `resolveAgainstSources`: callback entry, explicit walks and ordinary error
  exit. `util.c:242ff` owns replacement of the pending prepare diagnostic.
- `expr.c:7126–7232` and `resolve.c:1358–1382` → `resolve.ts`
  `aggregateNameContext`: args/ORDER/FILTER carry linked SELECT column provenance
  and match the nearest enclosing SrcList by resolved source identity.
  `resolve.c:674ff,1975–2019` → alias lookup and result/GROUP permission.
  `select.c:8430ff` and `expr.c:5333–5343` → AggInfo
  result-register binding in `vdbe.ts`; an unbound aggregate diagnosed by
  scalar codegen is distinct from resolver permission failure.
- `resolve.c:resolveAlias/resolveOrderGroupBy`, `expr.c:sqlite3ExprCompare/sqlite3ExprListCompare`,
  `select.c:sqlite3KeyInfoFromExprList/sqlite3CopySortOrder/orderByGrp` →
  `resolve.ts:effectiveOrderTerm/sameLinkedAggregateExpr` and `vdbe.ts:compileAggregateSelect`:
  COLLATE compares its token and linked operand before column-binding equality,
  including in ORDER-result matching and AggInfo deduplication.
  resolved ORDER comparator is independent of key register reuse; GROUP ordinal
  substitution retains any root COLLATE for equality and positional comparison.
  Equal-arity GROUP copies DESC before positional comparison, never BIGNULL. The actual
  GROUP sorter or the retained child’s emitted result-column prefix (cf.
  `where.c:wherePathMatchSubqueryOB/WHERE_SORTBYGROUP`) supplies the second
  gate for final sort elision. The retained matcher requires parent column
  nodes of that source and matching emitted result slots, not matching child
  and parent collations or sort flags in GROUP mode. See
  `grouped-output-order.test.mjs` for direct GROUP, retained coroutine, and
  separate final sorter paths.
- `expr.c:sqlite3ExprCodeTarget` (TK_COLLATE) and `sqlite3ExprIfFalse` (TK_CASE
  caller and default branch path) → `expression-compiler.ts`: explicit COLLATE
  codes its child as a value, retaining the requested destination but not the
  branch demand. A reached wrapped WHEN can therefore evaluate both operands
  of AND even when an unwrapped WHEN would skip the RHS. IF/IIF share CASE.
- `where.c:6941,7034`, `whereexpr.c:whereClauseInsert/sqlite3WhereSplit` →
  `where-plan.ts` `wherePredicateTerms`/`whereConjuncts` and physical term analysis.
  Split top-level AND through COLLATE/likely, then unwrap each term root for
  predicate coding, not its nested operands. Physical analysis keeps occurrence
  identity separate from normalized expression; local producers emit rejection
  jumps to their own candidate exit or row advance. `select.c:sqlite3ProcessJoin`
  transfers ON into the same term construction, with separate join provenance.
  Physical INNER ON admits eligible prerequisite-free deterministic terms to the
  pre-loop bypass (`where.c`); outer ON stays in the match phase. Deferred ON
  keeps its term owner separate from the loop it rejects. The mixed table/module
  adapter uses `predicateTermUsage` for source prerequisites and the two
  `wherecode.c` residual passes (`TERM_VARSELECT` comes from resolved child
  correlation, not SELECT syntax). Retained derived input has its own continuation
  targets. For unordered physical UNION ALL with direct rowid outputs, the
  retained INNER ON caller can supply a parameterized upper bound through
  `compoundArmRowidEnds` (`select.c:pushDownWhereTerms`/`substExpr`).
  `compileSimpleTableCompound` emits the bound at each arm's positioning site
  (`wherecode.c`, rowid inequality Case 3), with numeric comparison and
  false/NULL exhaustion before delivery. Consumer residuals stay in place;
  general arm flattening/predicate transfer is not implemented. The ordinary
  physical single-table caller separately supports raw-AND integer rowid facts
  for direct, pre-loop-ready comparisons (`physicalFixedRowidOperands`): the
  expression compiler emits the value with column affinity without replacing
  the equality's seek operand. See `collate-branch.test.mjs`
  for paired CASE/WHERE/ON controls, `right-residual.test.mjs` for match-phase and
  NULL-bypass controls, and `resolver-prepare.test.mjs` for alias and diagnostic
  controls. The bounded ungrouped derived-aggregate path uses
  `select.c:flattenSubquery` WHERE transfer (`spliceResolvedSource`) before
  `physicalFixedRowidOperands`. Deterministic local WHERE terms can lose their
  input prerequisite through fixed occurrences; attached SELECTs retain their
  positioning and residual order. `compileInnerTableSelect` owns scan cleanup
  before `AggFinal` on pre-input rejection or seek miss. FILTER still uses the
  separate `select.c:updateAccumulator` branch consumer.
- `select.c:innerLoopLoadRow` and `pushOntoSorter` → `vdbe.ts` mixed physical/module
  projection and ORDER key compilation request values, not WHERE/ON branch demand.
  The module-row binding is shared without sharing the consumer's demand.

## ORDER permission, satisfaction and residual key demand

- `resolve.c:1975–1994,2041ff` → `resolve.ts` resolves ORDER after saving
  result/GROUP aggregate classification; `select-compiler.ts` consumes that
  snapshot where a lexical plan is available. `vdbe.ts:selectHasAggregate`
  excludes ORDER from syntactic producer classification.
- `where.c:6351–6435,7080` → `where-plan.ts:planWhereInvocation` publishes the
  bounded rowid EQ/IS shortcut for the selected single-source path.
  `select.c:8304–8319` → `vdbe.ts:compileTableSelectProducer` suppresses key
  emission on that proof, retaining collation validation. `expr.c:4895ff,
  5333–5343` → shared key lowering and demanded unbound-aggregate error.
  Controls: `resolver-prepare.test.mjs`, `cases/order-aggregate-demand-native.json`.
- `where.c:5289–5454`, `expr.c:6685` → `where-plan.ts:resolvedWhereOrder`,
  `fieldMatchesOrder`, `orderContribution` and `joinedOrder`: match a single
  rowid-table occurrence's expression to the selected physical field, then
  check effective collation and direction. `select.c:8308–8322` →
  `vdbe.ts:compileTableSelectProducer` / `compileInnerTableSelect`: consume
  complete order on the retained cursor/direction, including linked scalar
  full scans. `expression-index-order.test.mjs` distinguishes this from a
  surviving sort; it does not certify sorter payload semantics. For the
  unbounded single-loop partition, `where.c:5414–5445` limits BIGNULL to
  `j==nEq` but continues matching the physical suffix in a common direction.
  The full proof (including a matching rowid tail when requested) gates
  emission. `wherecode.c:1933–1963,2015–2087,2119–2160` and `where.c:7601–7603`
  map to `vdbe.ts:beginNullPartition`
  / `endNullPartition`: a NULL-prefix seek and a bounded edge restart on the
  same cursor, initialized at each scan entry. See `expression-index-null-order.test.mjs`.

## Reviewed G55 checkpoint deltas

- resolve.c/ walker.c callback diagnostics and permissions → resolve.ts;
  src/index.ts removes competing bare-window prewalk; select-entry-context,
  expression-select-identity and minmax-aggregate-ownership tests.
- parse.y QNUMBER/util.c sqlite3DequoteNumber/expr.c sqlite3ExprCompare →
  normalized token identity and SELECT-bearing refusal; expression-select-identity
  and expression-subquery-composition tests.
- select.c sqlite3ColumnsFromExprList → shared resolver/compiler
  transientColumnNames: ordinal fallback for null or sqlite3IsTrueOrFalse
  names before unsigned suffix sequencing/Web Crypto; transient-column-names,
  resolver and window-ownership tests.
- vdbe.c OP_Column/OP_IdxInsert → decoded default/NullRow priority and explicit
  last-use carrier cleanup; vdbe-private-continuation, packed-record-consumption
  and record-pack tests.
- parse.y:1306–1314 / window.c sqlite3WindowAttach / expr.c
  sqlite3ExprAddFunctionOrderBy → parse.ts function production; Window
  DISTINCT and argument ORDER BY precedence before resolver callbacks,
  with FILTER-only excluded. `index.ts` initial prepare and saved-SQL reprepare
  both enter this reduction before CTE selection; no post-parse Window DISTINCT
  scan. window-allocation-order and window-prepare-ownership tests.
- parse.y:1985–1998 / window.c sqlite3WindowChain → parse.ts WINDOW list
  reductions: first definition passes through; append inherits from predecessors
  or raises a construction error. The SELECT reads its own constructed list;
  the resolver never repeats declaration chaining. window-graph and
  named-window-declaration tests.
- resolve.c resolveExprStep / window.c sqlite3WindowChain, sqlite3WindowUpdate,
  sqlite3WindowLink → resolve.ts consuming-function update (direct named copy
  vs. inline chain using the shared chain helper), independent effective clause
  walks and linked grouping. parse.y LIKE/PTR, IS-null and NOT wrappers
  plus resolve.c IS/IN callbacks determine child traversal before the generic
  error exit. resolve.c:1429–1484 → shared IS/IS NOT RHS identifier lookup
  (including COLLATE) before descent regardless of prior errors, with
  resolved-leaf reuse and TK_TRUTH left walk; walker.c:65–85 → ordinary
  fallback descent. resolver, window-graph, select-entry-context
  and window-ownership cover diagnostic order, graph and prepare publication;
  window-rewrite retains T controls plus independently reviewed O suffix.
- func.c likeFunc → size/ESCAPE/NULL order; ordinary-scalars-pattern tests.

[Detailed comparisons and residuals](research/g55-vdbe-cleanup-reconciliation.md),
[coordinate qualification](research/g55-block-coordinate-status.json) and
[O merge merit](research/g58-window-merge-merit.md) are revision-bound evidence,
not whole-product acceptance or overlapping-coordinate bug denominators.

Current upstream → TS owner → tests/evidence navigator. [SPEC](SPEC.md) owns scope,
[guide](TRANSLATION.md) current design, [API](api.md) observable contract.
Source identity is [manifest](../reference/sqlite/manifest.json); upstream paths
are under `reference/sqlite/sqlite-src-3530400/`. Tests below are evidence entry
points, not new executions or a completeness claim. Full former mappings, exact
four-layer captures and run inventories remain in
[historical mapping/provenance](research/merge-provenance/g56-doc-layers.md).

## API and immutable database

| Pinned C producer/consumer | TypeScript owner and relationship | Tests / bounded evidence |
| --- | --- | --- |
| main.c openDatabase → sqlite3BtreeOpen → sqlite3PagerOpen immutable branch | src/index.ts open → ImmutableStorage; HTTP decoded acquisition is a browser boundary, not a new pager | test/acquisition/a12-a14-red.test.mjs, a12-a14-boundaries.test.mjs; [comparison](research/acquisition-a12-a14.md) |
| prepare.c sqlite3Prepare, resolve.c resolveSelectStep/lookupName, vdbe.c OP_Init | ConnectionImpl.prepare validates options/control checkpoints and owns unpublished VM cleanup; synchronous parser is not task-preemptible | test/acquisition/a15-prepare-controls.test.mjs; [evidence](research/a15-prepare-controls.md) |
| vdbeapi.c bindText → vdbeUnbind → vdbemem.c sqlite3VdbeMemSetStr | vdbe.ts bind → mem.ts memFromPublic; owned bytes/encoding but no public MemLimits; replacement-error order differs | test/select/a21-binding-budget.test.mjs, test/a21-contract.py; [adjudication](research/a21-binding-budget.md) |
| sqlite3_column_blob/value_blob → value_text → sqlite3VdbeMemStringify | vdbe.ts columnBlob uses temporary Mem.stringify for numerics and copies resident bytes, retaining original row type | test/select/a16-column-blob.test.mjs; [native comparison](research/a16-column-blob/README.md) |
| expr.c TK_STRING/LoadString, vdbeaux.c MultiLoad → vdbe.c:1414ff OP_String8 → OP_String; tokenize.c CC_QUOTE | expression/PRAGMA emit UTF-8 bytes via String8; the immutable TS program converts to database encoding per execution instead of rewriting to String. tokenize.ts rejects quoted NUL/unterminated token | test/select/utf16-literal.test.mjs; [producer evidence](research/utf16-literal/README.md); [private record callers](CONFORMANCE.md#makerecord-internal-accounting-observer) |

Public safety limits, integer/REAL distinctions, lifecycle and cancellation are
specified in API, not inferred from finite tests. Binding allocation is not
controlled by result-byte limits. Endpoint harness drift checks are not continuous
immutability: [TEST-01](research/g43-contract-ledger.md).

## Persistent cursor demand and comparison primitives

`pager.c`, `btree.c` MemPage/BtCursor and `vdbe.c` Column/Next/Prev/Seek operations
→ `storage.ts`, `btree.ts`, `record.ts`, `vdbe.ts`. Physical traversal preserves
position/EOF/exactness and invalidates demanded record/rowid state on movement.
OP_Column's terminal-header check applies only when demanded parsing reaches the
header end; generic raw unpacking retains its separate full-record contract.
Index prefix GE/LE must retain before/after equal-interior separator bias.
`vdbemem.c`, `utf.c`, KeyInfo/UnpackedRecord → Mem, UTF and record comparison:
encoding, collation, direction and NULL order are consumer-owned.

- `btree.c` moveToRoot/moveToChild, First/Last, TableMoveto, Next/Previous
  → `btree.ts` positioned TableCursor and IndexCursor use active ancestry and
  binary probes; VDBE forward table Rewind/Next use TableScanCursor's suspended
  `iterateTable`. All use `admitTreePage` for reached root/child admission.
  Cursor owners invalidate their position and borrow accessors on failed movement.
  `test/storage/table-active-path.test.mjs`, `btree-reader.test.mjs`,
  `btree-row-admission.test.mjs` and
  [R3-DE-1 correction](research/card-d-d-table-movement.md).
- `btree.c:sqlite3BtreePayload` / `accessPayload` → `btree.ts` payload reads;
  forward `TableScanCursor.payloadChunks` rechecks the owner and captured row
  before each deferred read. `btree-row-admission.test.mjs` covers resumption
  across overflow, movement, failure, EOF and close.
- `select.c:2535–2545,8068,8255,8296` / `where.c:6351–6428,7080–7122` →
  `planWhere` publishes signed WHERE output separately from raw path rows.
  A represented singleton rowid or full nonpartial unique-key shortcut
  publishes 1 before the normal DISTINCT discount; unique-key IS requires
  the same `uniqNotNull` fact used by `physicalIndex` for KeyInfo sizing.
  `publishOrdinarySelectRows` applies SELECT's initial and literal LIMIT ceilings.
  `installResolvedTableSources` attaches the live result to the resolved
  coroutine occurrence, and `coroutineScans` supplies the scan-only proposal
  before the parent solve (`where-if-empty.test.mjs`). For admitted singleton
  physical producers, `where.c:7044–7052, 5394–5425, 5577–5586, 6187–6204`
  maps to `where-plan.ts`: offer an implicit result-key order when there is
  no explicit ORDER BY, cost the DISTINCT comparison term separately, and
  publish adjacency only from the selected path. `where.c:6200–6209` maps
  to publication without the solver's reverse direction in the implicit
  DISTINCTBY branch; explicit ORDER can still request reverse traversal.
  `select.c:codeDistinct`
  maps to `select-delivery.ts:emitOrderedDistinct`, shared by the standalone
  scan and joined coroutine producer, before OFFSET/LIMIT; unproved paths
  keep their ephemeral key set. `where-distinct-access.test.mjs` exercises
  index selection, collation, NULL equality and restart. This is not a full
  translation of DISTINCT proofs (e.g. explicit ORDER and multi-loop paths).
- `where.c:7243–7318` / `vdbe.c:OP_IfEmpty` /
  `btree.c:sqlite3BtreeIsEmpty` → `vdbe.ts:compileInnerTableSelect`,
  `VdbeStatement`, and `btree.ts:BtreeDatabase.isEmpty`: test eligible opened
  physical tables at chosen level ≥ 2 in the outer halt domain, then branch to
  the common WHERE exit on an empty root. The per-level table open and probe
  precede the selected index open (`where.c:7311–7380`). An index-only rowid
  secondary omits the primary reader, its probe and deferred positioning;
  LEFT `NullRow` and `IfNullRow` use the index cursor (`where.c:7680ff`,
  `7789–7863`). The inherited position binding transports that cursor into
  correlated SELECT and aggregate guards independently of AggInfo column
  locations (`select.c:3825–3851`, `expr.c:5622–5658`;
  `test/conformance/covering-left-null-owner.test.mjs`). A covering WITHOUT ROWID secondary likewise has
  no separate primary reader to probe. The immutable reader uses root page
  geometry (including the page-1 virtual-root exception), without restoring
  cursor state or decoding a row. `test/conformance/where-if-empty.test.mjs`.
- `btree.c:sqlite3BtreeCount` → `btree.ts:countEntries`: visit table leaf
  and all index cells by page totals, with left and final right edges and no
  payload access. The TS stack is private, so it needs no cursor reset;
  caller checkpoints and repeated-page checks bound traversal.
  `test/storage/btree-count.test.mjs` (internal controls, not SQL coverage).
  `resolve.c:NC_OrderAgg` / `select.c` tag-select-0230 →
  `resolve.ts:resolveSelect` validates both frames and records which aggregate
  owner needs input order. `prepareUnusedChildOrder` supplies effective
  child order from the linked producer before transfer (outer ORDER BY or join,
  no child LIMIT or required-order/materialization fence). The ordinary
  `vdbe.ts:flattenOrdinaryDerived` caller uses the resolved physical splice
  before retained demand at the eligible FROM position. `sqlite3Select` passes
  the scan ordinal to `flattenSubquery` (`select.c:7879`); transfer starts
  at `iFrom` (`4583–4626`) and substitution uses the displaced cursor
  (`4659–4681`). The TS caller passes that same FROM ordinal to
  `spliceResolvedSource`; the helper substitutes resolved identities and
  qualifies aliases for re-resolution. See `select-splice-ordinal.test.mjs`
  for the later LEFT reader and child-LIMIT retention control. `select.c:8127`
  publishes the materialized child's estimate before parent WHERE;
  `installResolvedTableSources` passes the live estimate by resolved occurrence to
  scan and automatic-index costing (`where.c:4062,4096–4112`). See
  `select-materialized-estimate.test.mjs` for LIMIT 1/16. The splice fences sources
  at or before NATURAL or explicit USING: `sqlite3ProcessJoin` binds comparisons
  against the original exports, and TS re-resolution cannot transfer that domain.
  `parse.ts:sourceList` preserves original derived exports through expansion;
  `select.c:379–408,533–648` and `build.c:5220–5240` map to
  `resolve.ts:resolveJoinColumns` (first eligible export, SrcList-wide RIGHT/FULL
  branch, ordered prior-USING operands). `vdbe.ts:compileInnerTableSelect`
  supplies those operands before match publication. The mixed table/JSON caller
  also uses `bindResolvedExpression` for these `resolve.c:sqlite3CreateColumnExpr`
  operands; `expr.c` column codegen and `sqlite3ColumnDefault` own the value of
  absent trailing fields. See `test/conformance/json-mixed-using-default.test.mjs`.
  For a retained leading plain rowid-table projection, the scalar mixed path
  and positioned AggInfo input share `compileMixedDerivedInput`. This consumes
  the expanded child plan rather than opening a physical table under the
  child alias. For AggInfo `emitRetainedTableFill` provides the `select.c`
  tag 0488 callable body with `Once`; `compileInnerTableSelect` uses the resolved
  source's positioned call site (`where.c:7440–7452`) after the parent
  `select.c:8257` LIMIT gate. The scalar route already gates its inline fill. Native may instead
  flatten a legal projection after binding (tags preceding 0480). See
  `test/conformance/json-mixed-derived-using.test.mjs` for export, cursor and LIMIT controls.
  `resolve.c:lookupName` and `select.c` star expansion remain separate projection paths. See
  `test/conformance/retained-using-binding.test.mjs`.
  `select-substitute.ts` maps `substExpr`/`EP_OuterON`: an explicit LEFT child's
  predicate stays in match
  processing, and substituted computed expressions bind an `IfNullRow` guard
  to the replacement cursor (`expr.c:sqlite3ExprCodeTarget`).
  `select.c:flattenSubquery` / `isSimpleCount` (tag-select-0821) →
  `vdbe.ts:flattenUnusedAggregateSource` transfers eligible resolved physical
  sources before retained-input emission in aggregate and scalar compilation;
  the aggregate compiler then admits Count from local AggInfo and chooses the root using schema widths,
  linkage and selected-index KeyInfo demand. Exact `vdbe.c:OP_Count` (P3=0) →
  `vdbe.ts` Count dispatch, with a statement-owned read descriptor and shared
  cleanup, then shared SELECT bounds/delivery. See
  [`simple-count.test.mjs`](../test/conformance/simple-count.test.mjs) for public
  cases paired with pinned EXPLAIN and executed native traces.
- `util.c:sqlite3GetVarint` and `vdbeaux.c:sqlite3VdbeSerialTypeLen` /
  `sqlite3VdbeSerialGet` → `record.ts` bounded varints and raw serial values →
  [`record-primitives.test.mjs`](../test/storage/record-primitives.test.mjs)
  (pinned-source layout assertions and separate local safety checks). See
  [primitive consolidation](research/wr-matched-evidence.md#persistent-primitive-consolidation--author-decisions).
- [Prefix boundary source repair](research/card-s-f-or/verification.md#multi-page-prefix-seek-boundary-repair).
- `build.c` declaration/root/link construction → `schema.ts` load-local WR
  descriptors, separate raw/physical PK ordinals:
  [WR controls](../test/schema/wr-declaration-README.md).
- `btree.h:BTREE_FILE_FORMAT`, `prepare.c:sqlite3InitOne` and
  `build.c:sqlite3CreateIndex` → `schema.ts`: read the schema format cookie from
  the immutable owner; mask index DESC below format 4 before layout construction
  ([legacy sort controls](../test/schema/wr-legacy-sort.test.mjs)).
- `build.c:convertToWithoutRowidTable` → `schema.ts:physicalIndexLayout`:
  WR primary auxiliaries skip VIRTUAL, preserve stored-column order and carry
  `sqlite3ColumnColl` spelling (or BINARY). The same field metadata feeds
  `pragma.ts:indexMetadataRows`, size/STAT4 consumers and cursor construction.
  `isDupColumn` matches by column and case-insensitive collation; implicit UNIQUE
  conversion appends ASC suffixes, whereas `sqlite3CreateIndex` copies PK sort
  flags into explicit secondary suffixes.
  `wherecode.c` primary fetch → `build.c:sqlite3TableColumnToIndex` →
  `schema.ts:PhysicalIndexLayout.primaryKeyFields`: first physical occurrence
  by column identity in PK term order. Collation-sensitive suffix deduplication
  determines field presence, not which duplicate supplies the lookup value.
  `build.c:sqlite3CreateIndex`, `sqlite3AddNotNull`, `sqlite3KeyInfoOfIndex` →
  `schema.ts:implicitIndexDefinitions`/`physicalIndex`: WR secondary uniqueness
  width differs from field capacity. `vdbe.c:OP_Seek*` supplies the compared
  prefix → `comparison.ts:compareRecordKey`, including represented suffix terms
  for persistent WR secondary seeks.
  `build.c:sqlite3KeyInfoOfIndex`/`callback.c:sqlite3LocateCollSeq` demand and
  diagnostics belong to actual cursor opens, not layout publication.
  `build.c:recomputeColumnsNotIndexed` before `convertToWithoutRowidTable` →
  `where-plan.ts:coveringField` for implicit UNIQUE covering admission;
  `where.c:sqlite3WhereEnd` → per-use supplying slot in `vdbe.ts` even
  when the selected secondary needs a primary open and Case 4 positioning.
  `wherecode.c:sqlite3WhereRightJoinLoop` and `expr.c` SELF/IfNullRow →
  fresh scan identity, separate primary positioning, and shared generated reads
  in `vdbe.ts` and `expression-compiler.ts`. [Affected controls](../test/conformance/wr-selected-readers.test.mjs)
  verify bounded two-physical-table RIGHT matched index supply with WR RHS,
  distinct fresh supply and a fixture where canonical supply wins despite
  `NOT INDEXED`. `where.c:whereLoopAddBtree` (4031–4061, 4119–4145) →
  `where-plan.ts:btreeLoops`: rowid `NOT INDEXED` omits the real index list;
  WITHOUT ROWID retains it. Ordinary ordered covering/lookup and forced-sort
  controls are in `wr-selected-readers.test.mjs`; `wr-matched-index.test.mjs`
  checks a qualified WR RHS that actually seeks `wr_c` in the matched phase.
  `wherecode.c:2888–2900` → `rightJoinResidual`: suppress left-of-RIGHT,
  stop at the first virtual or slice term except exact `WO_ROWVAL`, then filter
  readiness and WHERE ownership. `whereexpr.c:1457–1489` → `analyzeClause`:
  for represented tuple/tuple comparisons, keep the disabled whole in its
  original slot and append scalar slices in reverse original-analysis order
  (`whereexpr.c:1885–1892`). A slice can have its own commuted child; it is not
  linked for disabling the whole comparison. `vdbe.ts:expressionFromReduction`
  preserves post-resolution field `IS`, rather than treating Boolean RHS as a
  scalar truth-test. Mixed vector/SELECT comparisons use shared `TK_SELECT_COLUMN`
  references (`expr.c:576–605,5490–5503`): a field reads the common result
  register range plus its ordinal, with reuse bounded by RIGHT-subroutine
  depth. `expression-compiler.ts:compileExpressionTree` currently obtains a
  wide SELECT's result range inside the whole-vector comparison. Independent
  WHERE slices need an equivalent shared producer and invocation boundary;
  copying SELECT projections or reusing the SELECT-IN ordinals is not that.
  Two SELECT operands stay whole. Vector SELECT-IN fields are a different role
  (`whereexpr.c:1491–1521`). OR analysis publishes virtual derivations during
  the originating term's reverse-analysis visit (`whereexpr.c:1321,1890`),
  before any slices belonging to earlier originals. `wherecode.c:disableTerm`
  marks the selected slot, not equivalent-looking siblings. In the joined
  caller, `sameWherePredicate` pairs the original conjunct and slice ordinal
  across analyses of one resolved input; `codeSelectedTerms` and Case 5 keep
  coded state local. `parse.y:1208` / `expr.c:sqlite3ExprAssignVarNumber` →
  existing `retainSelectParameters` before joined key and residual emission.
  See the joined parameter controls in `wr-fresh-where.test.mjs`.
  The copied singleton rebuilds native slices and enters the shared pre-loop
  scheduler (`where.c:7022–7037`) after preceding `NullRow` operations. Its
  deterministic prerequisite-free base guards branch to the local tail before
  fresh acquisition or positioning. Guard activation does not own the borrowed
  canonical reader, including the Case 5 primary arm (`where.c:7327–7333`,
  OR-subclause `iTabCur`). Native may emit a fresh singleton `OpenRead` in
  `sqlite3WhereBegin`; the TS drain borrows the parent's already acquired
  canonical reader. The secondary arm still acquires its separate reader.
  See `wr-fresh-guard.test.mjs` for fault, skip, LIMIT and mixed-reader controls.
  [Fresh Case 5 hit](../test/conformance/wr-fresh-right-or.test.mjs) separates
  acquisition from successful movement. `wherecode.c:2170–2186` excludes
  OR-subclauses and RIGHT drains from the covering shortcut: `emitJoinedOr`
  calls `emitWrPrimaryPosition` to map the secondary PK into a full `NotFound`
  on the borrowed reader, before arm identity and the independent RIGHT match
  probe. Persistent `NotFound` installs the lazy record consumed by shared
  `Column`; a demanded uncovered slot is read before sorter insertion.
  `wherecode.c:2912–2920` → singleton `planWhere` fresh request (copied RHS
  `colUsed`, no SELECT/ORDER, only eligible SQL residuals). `where.c:4189–4277`
  → `btreeLoops`/`indexCandidate`: WR scan admission is structural and
  missing-column cost is independent of canonical supply. `where.c:3700–3728`
  → `usablePartialIndex` proves both AND branches for fresh partial admission
  (DDL parentheses are transparent, `parse.y:1176`). `where.c:3926–3961`
  → `partialScanConstants` follows the stored predicate's right subtree, then
  tests only the immediate left for eligible EQ/IS demand bits. `where.c:2660–2695`
  compares the planner's index-only flag, not the consumer's supply. `where.c:7272ff`
  and `wherecode.c:2170–2185` keep the fresh WR secondary's full-PK lookup
  separate from the shared body and from typed match identity. See
  [producer controls](../test/conformance/wr-fresh-where.test.mjs). The copied
  singleton in `compileInnerTableSelect` requests the phase and consumes its
  canonical-supply decision; [reached controls](../test/conformance/wr-fresh-select.test.mjs)
  distinguish fresh secondary positioning from an unforced primary scan.
  `where.c`
  `whereLoopAddAll` → `planWhereInvocation` retains LTORJ/RIGHT prerequisites;
  `whereexpr.c:exprAnalyze` supplies the outer-ON owner and preceding bits.
  The composite witness distinguishes primary positioning from typed match keys.
- `wherecode.c` Case 5 and `where.c` `WHERE_OR_SUBCLAUSE`/`sqlite3WhereEnd`
  → `vdbe.ts` arm-local residual binding and mapped full PK identity, separate
  from primary positioning. Ordinary and joined SELECT share the common-body
  rewrite: primary physical slot → logical column → agreed secondary slot;
  uncovered inputs remain on the primary. `IfNullRow` uses the agreed common
  WR reader, which LEFT reentry nulls along with the primary. Mixed arms retain
  the primary guard. [Generated reader controls](../test/conformance/wr-selected-readers.test.mjs),
  [Case 5 boundary controls](../test/conformance/or-wr-boundary.test.mjs).

## SELECT resolution and construction

`select-compound-merge.ts:emitCompoundMerge` maps `select.c:multiSelectByMerge`
and `generateOutputSubroutine`: recursive arm setup, key permutation, ordered
competition, initial-empty vs positioned EOF, publication and continuation. The
live `vdbe.ts:emitScalarCompoundMerge` adapter binds resolver/collation state,
leaf producers and `select-bounds.ts` to one builder. Source-free coroutine
leaves can yield directly (`where.c:6945–6946`). Physical leaves bind all
merge ORDER terms against the expanded leaf EList (`select.c:3549–3602`)
before ordinary SELECT lowering; selected rowid equality
(`where.c:6383,6425`) and full path order allow sorter elision
(`select.c:8307–8322`), not merely the presence of a physical source.
Ordered ALL's retained adapter and admitted non-ALL Output/Set/Mem/Exists/Coroutine routes use this
entry; unordered sequential ALL and legacy one-sorter routes remain separate.
For physical single-table GROUP arms, `vdbe.ts:compileSimpleTableCompound`
installs the isolated SELECT's `compileAggregateSelect` on the same builder
(`select.c:multiSelect`, `multiSelectByMerge`). The local GROUP change and
final flush call the destination (`selectInnerLoop`): sorter delivery for
merge leaves, or shared destination/bounds for sequential ALL including a
mixed set/ALL tail. The merge scheduler forwards its actual destination, bound
registers and common exit list through `emitTailArm` before the projected-row
fallback. The physical caller resolves the leaf by its existing arm identity
and emits GROUP or positioned scan delivery on the same builder.
`prepareLinkedTableArms` shares terminal-bound, prior-arm and adjacent-width
validation with transient FROM and retained fill callers. `resolveSelectStep`
(resolve.c:1943ff, 2098–2122) prepares the child before parent lookup and
checks each expanded EList against `pNext` before visiting `pPrior`;
`resolve.ts` binds compound ORDER after those checks. Retained mixed
physical/zero-source ALL passes the written plans to `select-union-all.ts`:
first-arm names and terminal descriptors are independent of live scan cursor
allocation in the coroutine builder. Ordinary unsorted ALL
leaves also deliver through `select-delivery.ts`: WHERE positions the input;
OFFSET can skip projection unless DISTINCT needs the row, and LIMIT debits
after publication. Only published root slots prove adjacency to the consumer,
not GROUP equality.
See `test/conformance/derived-order-limit-aggregate.test.mjs`.
See `test/conformance/select-compound-merge.test.mjs` and the retained joined
fallback-owner native panel. VM dispatch and resource lifetimes remain in
`vdbe.ts`.

Exact ALL versus DISTINCT semantic production and its physical-source/output
callers have [SQLF-0004 original-three regression mapping](research/sqlf0004-all.md).

| C semantic owner | TS producer → consumer | Tests / evidence |
| --- | --- | --- |
| parse.y productions, resolve.c NameContext/lookupName/resolveSelectStep, select.c sqlite3Select | generated parse.ts carriers → linked resolve.ts descriptors → shared vdbe.ts entry/builder/destination; scope and expression identity survive caller binding | [SELECT seam matrix](research/card-t-a-select-seams.md), [reconciliation](research/card-u-reconciliation/README.md) |
| util.c sqlite3DecOrHexToI64, expr.c codeInteger, vdbemem.c valueFromExpr | integer-literal.ts status/negFlag → ordinary/grouped compiler and default/probe extraction; errors are not swallowed by capability probes | signed-hex.test.mjs, sqlf-0001-grouped.test.mjs; [hex](research/signed-hex.md), [original grouped fixture](research/sqlf-0001-grouped.md), [WhereLevel equality](research/where-level-g30.md) |
| parse.y INTEGER, QNUMBER, empty exprlist and `sqlite3PExprIs` / `sqlite3PExprIsNull`; util.c sqlite3GetInt32 / sqlite3DequoteNumber; expr.c sqlite3ExprAnd / sqlite3ExprSimplifiedAndOr / exprCodeTargetAndOr / ExprIfTrue and ExprIfFalse; select.c sqlite3SetJoinExpr | parse.ts `integerReductionTruth` and semantic vs syntax children; vdbe.ts symmetric truth selection after binding/AggInfo, value coercion and subquery scheduling distinct from branch policy; outer ON masks truth flags without crossing an attached SELECT | `test/conformance/row-vector/empty-in.test.mjs`, `test/conformance/physical-where-schedule.test.mjs`, `test/conformance/run-expression-opcodes-ts.mjs` (projected value shape), `test/conformance/review78-and-or.test.mjs` (public demand and lifecycle) |
| where.c `sqlite3WhereBegin` / `exprIsDeterministic`, resolve.c function flags, expr.c `sqlite3ExprIfFalse`, wherecode.c residual and Case 5 `TERM_CODED` consumers | `where-plan.ts` `physicalPreLoopTerms` checks analyzed base terms; `vdbe.ts` `compileTableSelectProducer` jumps false/NULL to producer exit before physical positioning and preserves coded term identity for residuals and Case 5 | `test/conformance/physical-where-schedule.test.mjs` (pinned native lifecycle and selected access programs in all three database encodings) |
| resolve.c `resolveOrderGroupBy` / `resolveCompoundOrderBy`, expr.c `sqlite3ExprIsInteger`, select.c `multiSelectByMergeKeyInfo` / `SRT_Queue` | `resolve.ts` result-column mapping and shared reduction ordinal classifier; `vdbe.ts` result/key selection (recursive queue has bounded field lookup); `select-ordered-union-all.ts` probes a finite identity prefix before arm metadata, not native across-arm resolution | `test/conformance/row-vector/empty-in.test.mjs` (TRUEFALSE vs INTEGER, retained prefix rejection at root and under operators, alias/structural controls, COLLATE and mixed key order) |
| resolve.c `resolveSelectStep` (`pOuterNC`) / `lookupName` (`nRef`); expr.c `sqlite3CodeSubselect`; select.c `columnTypeImpl` and correlated fill guard | `resolve.ts` resolves ordinary FROM producers through enclosing, not sibling, frames and keeps expanded-star metadata on the linked slot. Both scalar callers in `vdbe.ts` use shared bounded admission and prepared physical delivery for ordinary derived children, including local bindings. Correlated fills use the caller binding and omit `Once`. | `test/conformance/row-vector/subquery-consumers.test.mjs`: scalar/vector, local shadowing, retained coroutine/materialization and unbound/nonlateral controls; `test/conformance/stat4-parameter-reprepare.test.mjs`: saved-SQL replacement with linked retained child. |
| select.c `selectExpander` (`SF_View`, `sqlite3WithPush`), `searchWith` (`bView`) | `resolve.ts:viewSelectWithLocalCtes` enters ordinary WITH at the stored-view boundary with a fresh lexical scope. `attachViewSources` supplies the resulting occurrence to the retained producer and the resolver uses the same child for its view descriptor. The catalog definition and caller scope are not modified. | `test/conformance/cte-admission.test.mjs`: persisted view-local `c` vs caller `c`, with typed rows, metadata, reset and reuse in three encodings |
| select.c `selectExpander`, tag-select-0230, `flattenSubquery`/`substSelect`, `SF_ComplexResult`, `fromClauseTermCanBeCoroutine` (1a) and tag-select-0482 | `attachViewSources` supplies the stored occurrence; `flattenOrdinaryDerived`/`spliceResolvedSource` transfer bound ordinary joined SrcItems when eligible. `positionedRetainedPhysicalArm` admits the surviving ordered joined body ahead of a complex EList even without LIMIT; `installResolvedTableSources` owns the physical cursors and yielded export registers. The ordered-ALL adapter retains `positionedRetainedLimitArm`. | `test/conformance/joined-immutable-view.test.mjs` body cases |
| select.c `flattenSubquery` restriction (19) / retained source tags 0482 and 0488, where.c coroutine column rewrite | `select-ordered-union-all.ts` passes the linked retained sorter arm to `vdbe.ts` `compileDerivedProducer` / `compileResolvedTableProducer`; position the child registers or materialized reader by resolved-source identity, not by transient root page | `test/conformance/select-ordered-retained-all.test.mjs` |
| select.c `sqlite3ColumnsFromExprList` / `sqlite3SubqueryColumnTypes`, `disableUnusedSubqueryResultColumns`, `selectInnerLoop`, `generateSortTail` (`SRT_Coroutine`); where.c coroutine column rewrite | Ordinary retained `vdbe.ts:transientSourceTable` and `compileResolvedTableProducer` share the current prepared producer EList, including exposed names carried by view substitution rather than names inferred from stored arms. Pruning masks evaluation by ordinal; the sorter drains the payload into the coroutine window read by the linked parent occurrence. Special compound/VALUES naming and terminal lineage remain separate. | `test/conformance/nested-select-order.test.mjs`: native star/explicit payload, enclosing predicate and join, Program width and register correspondence. |
| select.c `sqlite3GenerateColumnNames` / `generateColumnTypes` / `columnTypeImpl`, `selectInnerLoop` | For bounded retained joined ordered ALL, `vdbe.ts:compileResolvedTableProducer` reads the positioned child through ordinary outer EList/SelectDest; `resolve.ts` links current-arm provenance independently of leftmost names and execution affinity/collation. `select-ordered-retained-all.test.mjs` contrasts direct, retained and computed projections. |
| select.c `fromClauseTermCanBeCoroutine`, 8075–8086 (0484 CteUse reuse), 8100–8142 (0488 first fill); where.c 7440–7452 materialized read call | `select-from-route.ts` supplies shared eligibility; `select-materialized-cte.ts` emits bypass and fill-local Once/Return, setup Gosub before OpenDup, and separate original-reader Once/Gosub before positioning on the caller’s builder. 0486 is adjacent view reuse, not this route. `vdbe.ts` dispatches and binds child producers; ordinary fills use no-KeyInfo `SRT_EphemTab` with `MakeRecord`/`NewRowid`/`Insert`, and independent duplicate readers over shared packed records (`vdbe.c` OpenEphemeral/OpenDup, NewRowid and Insert; `btree.c` integer-key table insertion). | `test/conformance/select-cte-fallback-destination-owner.test.mjs` and pinned native companion: finalized relationships and distinct-reader demand/error order. `test/conformance/select-materialized-cte-compiler.test.mjs`: reached mixed JSON aggregate destination, synthetic shared caller, resolver precedence and bounds. |
| expr.c `sqlite3CodeSubselect`; select.c `flattenSubquery` (9), tag-select-0482; wherecode.c coroutine positioning | `vdbe.ts:compileScalarSelect` hands the admitted bounded derived aggregate to `compileWideSubquery` and `compileAggregateSelect`; the destination owns the scalar bound and the child coroutine owns input ORDER/LIMIT/OFFSET. | `test/conformance/bounded-scalar-aggregate-producer.test.mjs` |
| where.c:7023–7037 pre-loop base predicates | `where-plan.ts:partitionWhereConjuncts` retains resolved residuals and shares the deterministic-expression check with physical WHERE. `vdbe.ts:compileAggregateSelect` checks eligible terms before the first retained input request and branches to the empty-input continuation. Producers that already own WHERE are unchanged. | `test/conformance/bounded-scalar-aggregate-producer.test.mjs`: false/NULL skip, positive/row/volatile demand, and rebind controls |
| select.c:5305–5376 `disableUnusedSubqueryResultColumns`, tag-select-0440 | The aggregate coroutine branch in `vdbe.ts:compileAggregateSelect` shares `disableUnusedRetainedResults` with ordinary retained readers. Resolved SrcItem demand and child ORDER BY slots keep values live; either source of demand at ordinal 63 or higher keeps the shared TOPBIT group live, while lower ordinals remain independent. original projection validation and parameter identity precede publishing the masked simple-table projection to `compileInnerTableSelect`. `resolve.c:resolveOrderGroupBy` supplies the last identical linked EList ordinal for an ordinary term before pruning; physical ORDER and retained demand consume that same ordinal. `where.c` GROUP ordering consumes the delivered slot, independently of GROUP equality and the final ORDER comparator. | `test/conformance/bounded-scalar-aggregate-producer.test.mjs`: reached input with unused slots, live ORDER slot, DISTINCT, validation and rebind. |
| select.c explicit materialization fence and tags 0488/0484; where.c 7440–7452; select.c aggregate input | `vdbe.ts:installResolvedTableSources` shares the fill, destination and CteUse binding between ordinary SELECT and aggregate consumers. `compileAggregateSelect` takes positioned rows from shared WHERE rather than using the 0482 coroutine route for an explicit fence; child bounds stay in the producer and consumer bounds stay in AggInfo. | `test/conformance/cte-materialized-aggregate.test.mjs`: all three encodings, fill/position identity, error precedence, skipped demand, duplicate readers and reset. |
| select.c `sqlite3ColumnsFromExprList` / `sqlite3SubqueryColumnTypes`, `columnTypeImpl`, `multiSelect` (`SRT_EphemTab`), resolve.c `resolveSelectStep` | `vdbe.ts:compoundArmColumns` describes the MATERIALIZED fallback's logical left arm with its own EList and SrcList, then applies explicit names to the exposed columns only; `resolveTransientArm`/`resolve.ts` publish attached terminal lineage by position without replacing names, affinity or collation. `select-union-all.ts` fills the retained physical payload in the shared builder and delivers bound reader positions to the same compound destination. | `select-vdbe-owner-boundary.test.mjs`: literal/mixed/linked lineage, nested and bound-name prepares, body alias versus exposed-name prepare controls, repeated and empty fill, finalized ranges and return targets in three encodings. |
| select.c `multiSelectByMerge` / `generateOutputSubroutine` (`SRT_Output`, `SRT_Coroutine`), vdbeaux.c `sqlite3VdbeAddOp3` / `sqlite3VdbeResolveLabel` | `select-ordered-union-all.ts` composes live ordered ALL arms, including the filtered singular LIMIT child via positioned WHERE/EList and arm-local ordering. `parse.y` VALUES `nexprlist` supplies ordinal names; `insert.c` multi-VALUES row delivery feeds the arm’s sorter (not the singleton shortcut). `resolve.ts` projects the same prepared VALUES spans into `select.c` `sqlite3SubqueryColumnTypes` for resolver and live transient columns, independently of merge KeyInfo and terminal provenance. The shared A/B merge owns demand, tie/EOF branches and bounds before returning to the enclosing `SelectDest`; bounded sorter destinations deliver each arm’s own LIMIT(+OFFSET) capacity to `SorterInsert` (`select.c:pushOntoSorter`). Residual carriers can still use the global drain; `select-program.ts` supplies one instruction stream and slot/label namespace | `test/conformance/select-ordered-retained-all.test.mjs` (reached merge, typed ties, continuation), `test/conformance/select-compound-owner.test.mjs`, `test/conformance/select-derived-table-compound-owner.test.mjs` |
| select.c tag-select-0482 `sqlite3Select`, `multiSelectByMerge` and `selectInnerLoop` | `compileDerivedProducer` admits the bounded ordinal DESC case before the physical-scan guard; `compileResolvedTableProducer` installs the live FROM coroutine; a physical joined ALL child and the bounded MATERIALIZED joined witness both use the ordered A/B merge. The retained arm feeds only A's sorter; source-free B yields directly. An unpublished validation Program is not the producer. | `test/conformance/select-derived-joined-fallback-owner.test.mjs`: finalized arm/fill, destination and EOF relationships paired with public consumers in all three encodings. |
| select.c 8123–8139 child `nSelectRow` publication / 8086 reuse; 2525–2577 LIMIT; where.c `whereShortCut`, `whereLoopAddAll`, `wherePathSolver`, 6183 selected `iFrom` | `vdbe.ts` publishes the reached window input WHERE estimate and output LIMIT cap; `select-materialized-cte.ts` carries it by CteUse and supplies resolved source scans to `where-plan.ts`. The selected path controls read entry and exhaustion, not fill setup or column binding. | `test/conformance/select-cte-fallback-destination-owner.test.mjs` and pinned native companion: ordinary/CROSS, bound and OFFSET discriminators, point input, and scan-only re-entry. No transient index lowering on this route. |
| select.c `multiSelect` (ordered dispatch), `multiSelectByMerge`, `selectInnerLoop`, `generateSortTail`; vdbeaux.c construction vs vdbe.c execution | `select-joined-union-all.ts` resolves and emits the separate joined-first/scalar-tail fallback into the shared A/B arm merge and the caller's `SelectDest`, or publishes a standalone Program. Admission uses `select-order.ts`; the bound expression and source producer adapters remain in `vdbe.ts`. For retained FROM inputs, the resolved plan goes to `compileResolvedTableProducer` (`select.c` tag-select-0488; `where.c` fill call), which pairs the fill cursor with the WHERE reader rather than opening a physical page. Reached bounded MATERIALIZED joined arms enter that same producer through `select-ordered-union-all.ts` and use the shared A/B merge via the earlier ordered ALL dispatch. The fallback uses that merge too: the joined arm alone feeds a sorter and singleton tails yield directly. | `test/conformance/select-joined-union-all-compiler.test.mjs`: reached MATERIALIZED fill/reader in A, physical operand/target signatures, enclosing and standalone publication, decline vs terminal diagnostics. |
| select.c tag-select-0486/0488, `sqlite3WhereIsOrdered` check, `generateSortTail` | `vdbe.ts:compileRepeatedImmutableView` owns reusable fill and duplicate readers, not proof of consumer order; `select-repeated-view-parent-builder.test.mjs` checks the bounded ORDER admission separately from row parity |
| select.c `flattenSubquery` restriction 17h / `compoundHasDifferentAffinities` / `multiSelectByMergeKeyInfo` / `multiSelectCollSeq` / `substExpr` | `resolve.ts` compares bound EList affinities across every slot and every prior arm. For the ordinary physical UNION ALL prefix, `compileSingleCompoundDerived` passes the eligible substituted ORDER to `emitCompoundMerge`; otherwise the child delivers its own bounded stream before the consumer's independently collated sort. `resolvedCompoundCollation` reads the first available CollSeq from the bound result slots, including expanded columns. | `test/conformance/row-vector/empty-in.test.mjs`, `test/conformance/select-derived-compound-affinity.test.mjs` (typed lifecycle and finalized key/branch controls) |
| expr.c exprCodeBetween/exprCodeVector/ExprToRegister and IfTrue/IfFalse | compileExpressionTree saved left/field width and explicit predicate polarity/NULL policy → GE/LE/AND and CASE branches | row-vector/between.test.mjs, case-predicate.test.mjs; [comparison](research/row-between-repair.md), [caller correction](research/where-predicate-repair.md) |
| build.c sqlite3CreateIndex/StringToId, resolve.c ResolveSelfReference, expr.c CollSeq | resolvedIndexExpressionCarrier → schema.ts index terms; requireCollation at actual comparator consumption, not projection | test/schema/index-term-semantics.test.mjs, index-collation-context.test.mjs; [source/error boundaries](research/index-null-repair.md) |
| resolve.c `resolveExprStep` (1391ff), expr.c `sqlite3ExprCheckIN` and scalar/vector lowering, select.c `multiSelectValues` (2848–2891) | `parse.ts` `hasLinkedValuesRows`, `resolve.ts` `resolveNested`, `vdbe.ts` `compileWideSubquery` and `compileScalarSelect`: validate/retain all rows and parameters; only lower the first EList for Mem on the all-linked window-free chain. Propagate consumer width deferral through omitted descendant SELECT frames (including derived sources and compound arms), not through the selected row's descendants. Unbound aggregate codegen errors belong to the emitted EList (`expr.c` `TK_AGG_FUNCTION`); preserve prepared spans and the local-window bailout | `scalar-linked-values-mem.test.mjs`; [linked VALUES evidence](research/linked-values.md) |
| parse.y values / insert.c sqlite3MultiValues / sqlite3MultiValuesEnd | reduction-time VALUES eligibility and finalized coroutine spans; compileScalarSelect streams seed-column spans and fallback rows in linked order | `test/conformance/row-vector/prepared-values.test.mjs` |
| parse.y selectnowith compound RHS; select.c `sqlite3SubqueryColumnTypes`, `selectAddSubqueryTypeInfo`; expr.c `sqlite3CompareAffinity`, `sqlite3CodeRhsOfIN` | `valuesRhsDerived` retains the generated FROM boundary. `preparedValuesTerms` and `subqueryColumnAffinity` preserve NONE separately from BLOB, datatype conflicts and implicit collation; `transientSelectColumn` carries the same distinction across retained sources. The comparison vector drives both Set insertion and `InSet` probing | `test/conformance/row-vector/prepared-values.test.mjs` |
| expr.c `sqlite3ExprCodeIN` (`sqlite3FindInIndex` then live LHS), `exprCodeVector` | `compileWideSubquery` completes the retained RHS Set and its Once before computing the probe key; scalar/vector LHS expressions reuse the enclosing subquery compiler. A bare SELECT operand still supplies its contiguous register range. Selected Set production returns to the LOOP owner without compiling a membership key. | `test/conformance/row-vector/prepared-values.test.mjs` (nested scalar/vector/physical LHS, Once boundary and key copy) |
| select.c `multiSelectValues` local `pWin` bailout, `multiSelect` unordered `TK_ALL` (3004–3053), `selectInnerLoop`, `resolveSelectStep` (`pPrior`) | `valuesHasLocalWindow` identifies packed carriers; `resolveNested` resolves names in reverse linked order but retains `valuesRowPlans` in written order. `compileWideSubquery`/`compileScalarSelect` and the derived coroutine caller lower each row into the actual destination; local window rewrite consumes only its row, never the terminal metadata EList. The shared count and continuation guards prevent later runtime work; EXISTS does not consume projection widths in the window-bearing chain. | `test/select/values-window-order.test.mjs` (native-first snapshots, control flow and lifecycle); [linked VALUES evidence](research/linked-values.md) |
| expr.c exprINAffinity/sqlite3CodeRhsOfIN; select.c columnType | raw EList or prepared column supplies affinity and CollSeq independently of scalar declared metadata; `resolvedScalarSubqueryEmitter` passes nested VALUES IN and positioned row bindings to shared Set, separate from Mem first-row stop | `row-vector/subquery-consumers.test.mjs`, [linked VALUES native/source evidence](research/linked-values.md) |

## WHERE and joins

`whereexpr.c`, `where.c`, `wherecode.c`, `whereInt.h` → `where-plan.ts` shared
analysis/candidate exploration/path selection → `vdbe.ts` shared WhereLevel
emission. Costs, budgets and ordered bounded slots are not generic Pareto pruning.
Lazy recursive/index/rowid iterators close on stop/error. Canonical unary NOTNULL
and exact partial residual omission retain their semantic identities.
[OR lifecycle and source comparison](research/card-s-f-or/verification.md).
`parse.y` empty/singleton IN and `expr.c` mode-one constancy → `parse.ts`
expression construction; `whereexpr.c:whereCombineDisjuncts` and
`expr.c:sqlite3ExprCompare` → `where-plan.ts` necessary operand proof on the
resolved reductions (including exact TRUEFALSE token identity). The
`where-plan-analysis` controls distinguish surviving SELECTs from discarded
operands and check IN width diagnostics at public preparation.

### Declared-column, seek and selected-loop primitives

For ordinary single-source WITHOUT ROWID primary access, `expr.c:4447–4472`
→ `vdbe.ts:compileTableSelectProducer` (`assignTableExpression`,
`physicalScalarBinding`) separates generated SELF evaluation from stored-slot
mapping. `expr.c:4393–4418` → `expression-compiler.ts:compileExpressionTree`
emits `IfNullRow` on that reader before the dependency and affinity/STRICT
read check. Unlike `where.c:sqlite3WhereEnd`'s selected-index rewrite, this
route already owns the actual primary reader; no late slot or guard retargeting
is needed. The joined `compileInnerTableSelect` uses the selected primary
cursor for per-occurrence SELF and leaves stored dependencies to `columnAccess`.
Its LEFT exit clears that same cursor (`where.c:sqlite3WhereEnd`, LEFT NullRow
branch) before entering the synthetic body. This applies only where the
selected primary is the supplier; OR arms, RIGHT continuations, and secondary
readers do not inherit that proof. See [WR primary SELECT controls](../test/conformance/wr-generated-primary.test.mjs).

`expr.c:sqlite3ExprCodeGetColumnOfTable` owns declared-REAL extraction;
linked physical Column/RealAffinity is distinct from raw storage decoding. The
generated/copied accessor extension remains a candidate pending independent review,
not incorporated MAIN behavior ([candidate](research/card-t-generated-real/README.md)).
`vdbe.c:OP_SeekRowid` → private Mem copy
NUMERIC conversion before integer gate/cursor access, preserving binding type;
IntReal uses its exact BigInt, REAL uses lossless conversion with strict int64
endpoint exclusion. `wherecode.c:codeAllEqualityTerms` → equality NULL exits the
owning level including IN iterations (not a range addrNxt guard); IS/ISNULL keys
remain searchable and LEFT unmatched continuation survives. Joined end bounds
exhaust the owning level/Return, never a SELECT-wide exit around OR Gosub.
[Scoped source controls](research/card-s-f-or/scoped-closure.md),
[seek correction](research/seek-rowid-numeric-repair.md),
`test/conformance/candidate-lifecycle-public.test.mjs`.

### Joined WHERE readiness frontier

`wherecode.c` level start/end and `resolve.c` dependencies → source-ready
positioning, codedWhere/codedOrIdentities/leftOfRightJoin in invocation state.
Physical-ready sources precede dependent module Filter. ON records hit before
non-ON WHERE; later-source predicates wait; null extension/unmatched drain reuses
the ready constraint body. Lexical source membership is not positioning.

`planWhereInvocation` selects one RIGHT barrier with at most three physical rowid
sources, or two physical tables with a WR RHS, without source USING. Other RIGHT/FULL
layouts return null path/zero candidates from this invocation, not necessarily
unsupported execution. Repeated barriers and mixed USING execution retain their
bounded runtime evidence. `resolve.c` RIGHT USING resets earlier FULL merged-name
state. See [guide](TRANSLATION.md#where-joins-and-physical-indexes).

### Linked NOTNULL range owner

`whereexpr.c` NOTNULL produces a linked TERM_VNULL with the parent's dependencies
and zero RHS prerequisites. `where-plan.ts` retains `virtualNull`; ordinary,
joined and recursive-OR range emitters in `vdbe.ts` suppress the ordinary NULL
guard for that bound, matching `wherecode.c`. `where-prefix.ts` uses Rewind/Last
for zero keys and preserves the already positioned all-skip prefix before
WhereEnd restart/exit patching.
[Direction/end and no-start controls](research/card-s-g/IMPLEMENTATION.md#notnull-linked-range-repair-continuation).

For linked rowid-table fills, `installResolvedTableSources` supplies an unopened
result destination to the ordinary SELECT producer. `compileInnerTableSelect`
and `compileTableSelectProducer` emit it between ORDER setup and local bounds
(`select.c:8210–8261`). Same-producer rewrites carry the pending open; distinct
LIMIT-child and compound routes are separate (`multiSelect`, `2964ff`). For the
retained joined ALL, `emitOrderedAllLeaf` supplies the merge coroutine and
`compileResolvedTableProducer` installs the arm-local fill before its ORDER
setup (`3571–3599`, `8103–8129`); the WHERE reader invokes it later. See
`test/select/physical-bounded-order-owner.test.mjs` and
`test/conformance/select-derived-joined-fallback-owner.test.mjs`.

### Ordinary physical ORDER with local LIMIT

`select.c:8215–8323` prospective KeyInfo/open, LIMIT and `WhereBegin` proof
cancellation → `compileTableSelectProducer` comparator/open, `select-bounds.ts:emitLimitRegisters`
via the local binding, and existing physical access proofs. `where.c:5147ff,
5244ff,5386ff` resolved cursor/column requirements → `resolvedWhereOrder`,
including reductionless direct result slots, not merged or computed slots.
`resolve.c:459,775` FULL USING coalesce is not a direct column even when a
representative use exists. `resolve.c:68–105` clause COLLATE substitution →
`effectiveOrderTerm` before WHERE narrows to available comparators.
`wherecode.c:1496,1781–1806` reverse positioning/advance → selected capabilities
consumed by `compileTableSelectProducer` and `compileInnerTableSelect`; local
LIMIT/OFFSET ownership stays with each producer. A selected proof must cover
all ORDER terms before staging is removed, including any suffix following the
supported single-loop NULL partition mapped above. A partial or
unsupported proof still stages records. `select.c:3510–3599`
`multiSelectByMerge` → `emitCompoundMerge` passes terminal ORDER slots and
per-arm capacity to eligible ordinary physical coroutine producers before proof choice.
`select.c:704–864,1755ff` and `vdbe.c:MakeRecord,IdxInsert,SorterData,Column`
→ physical `SorterOpen.orderRecord` and `Mem.orderRecordField`: retain owned
decoded record fields, not live Mem flags/subtype. The record mode is not used
by consumed order or by unrelated private stores. Check both JSON witnesses,
including NULL partition and terminal-only ALL, in
`test/conformance/ordinary-physical-order-record.test.mjs`.
`test/conformance/compound-output-resolution.test.mjs` checks the two
`sqlite3Select` calls at `select.c:3584,3599` against one physical lowering
and one live coroutine body per eligible leaf, in one finished Program.
Named and later-arm ORDER probes resolve the key before lowering; the
MATERIALIZED consumer still receives the merge output in its own destination.
The separate retained sorter adapter is not this physical ORDER record path.
`test/conformance/resolved-star-order.test.mjs`
checks both consumers, bounded delivery and representative sorter controls.
The mixed JSON RIGHT/FULL SELECT and direct AggInfo callers install retained
operands through `installResolvedTableSources` before emitting the shared WHERE
scan. `select.c:6002–6037` expands the ordinary subquery and CTE independently
on their own SrcItems. `fromSourceProducers` preserves this ordering for transient
binding and installation; materialization identity remains with the CTE use.
`select.c` tag 0488 and `where.c:7440–7452` map the positioned fill call;
`select.c:8257` maps the preceding AggInfo LIMIT gate. `where.c:7731` and
`wherecode.c:sqlite3WhereRightJoinLoop` map the separate unmatched RHS scan:
NULL the prefix, rewind the same export storage (or refilter the JSON cursor),
and deliver through the existing continuation. See
`test/conformance/json-mixed-retained-right.test.mjs` for both operand directions,
completion, shared destinations and reset/demand controls. Resolved explicit
hidden USING equalities from `select.c:623–649` enter `json-table-plan.ts`
alongside split WHERE/ON and positional terms (`whereexpr.c:exprAnalyze`);
`where-json-loops.ts` separates eligibility from readiness and selects argv in
`json.c:jsonEachBestIndex` order. `vdbe.ts` uses those argv in the fixed-prefix
projection and shared scan; the copied RHS plans independently. Omission
is separate from argv: `where.c:whereLoopAddVirtualOne` only honors an omit
request for constraint indexes below 16 in the represented inventory.
`whereexpr.c:allowedOp` distinguishes unary `WO_ISNULL` from binary `WO_IS`;
`allocateIndexInfo` counts eligible unary terms without allocating them argv.
`json.ts` maps `jsonEachFilter` and `jsonEachColumn(JEACH_JSON)` separately:
the admitted text representation is exposed as TEXT even for legacy text BLOB inputs. See
`test/conformance/select-json-using-positioned.test.mjs`. For a supported
linked prefix comparison, `resolve.ts` supplies effective flags for the
RIGHT-to-INNER or FULL-to-LEFT decision (`select.c:7742–7784`,
`expr.c:sqlite3ExprImpliesNonNullRow`); planning and lowering use those flags
without rebinding the SELECT. A bounded TEXT literal with a BINARY founding
comparison can supply selected argv without replacing the founding predicate.
Native `where.c:termCanDriveIndex` and `constructAutomaticIndex` can place a
transient prefix index after JSON Filter. The shared `vdbe.ts` WhereLevels
lower that ordering for the positioned materialized CTE prefix; candidate,
descriptor and build-predicate checks in `where-plan.ts` use the effective
join flags rather than the unreduced SrcItem flags. `wherePathSatisfiesOrderBy`
maps to the joined ORDER proof in `where-plan.ts`: ready scalar WHERE terms
can satisfy a direct ORDER column independently of the selected access keys.
For a real `WHERE_IPK` scan, `where.c:5277–5292,5356–5364,5416–5439`
matches `XN_ROWID` and retains scan direction; the index NULL-partition
traversal in `wherecode.c:1933ff` is not needed. `where-plan.ts` carries this
through candidate direction and joined order proof. `multiSelectByMerge`
and `selectInnerLoop` deliver the fully ordered physical arm directly to A's
coroutine; the retained sorted arm still uses the sorter tail. See
`test/conformance/select-joined-union-all-compiler.test.mjs` for both paths.
For the advanced-index observers, `whereexpr.c:sqlite3WhereSplit` and
`wherecode.c:2620–2685` identify the separate surviving rejection tests counted
as `residualTests`. `vdbe.c:6708–6762` maps the shared `OP_DeferredSeek` /
`OP_IdxRowid` read to the positioned index record used by `DeferredSeek` and
persistent-index `Rowid`. `vdbeaux.c:sqlite3VdbeIdxRowid` maps to
`record.ts:CursorRecord.indexRowid` / `decodeIndexRowid`: full selected-payload
acquisition precedes header-size and integer-tail checks. The immutable cursor
uses its current position; `NullRow` and movement retire the positioned cache.
`vdbe.c:3125–3156,3192–3197,3228–3243` and `vdbeaux.c:3968ff,4129–4140`
map to persistent `OP_Column` via `CursorRecord.column`: zero-width tags
10/11 produce read-only NULL (no virtual-UPDATE no-change state). The shared
incremental cache tracks the first such tag so strict readers cannot reuse a
prefix they would have rejected. Bounds and terminal consumption still apply.
`vdbeaux.c:sqlite3VdbeFinishMoveto` maps to the TS rowid cursor calling
`BtreeDatabase.tablePosition` at the uncovered read, which the advanced runner
observes. See `record-primitives.test.mjs` and `index-rowid-differential.test.mjs`
for the separate tail, field, selected and off-path checks. For value supply, `where.c:6669–6717,7350` maps to enrollment from
selected persistent opens in `vdbe.ts` (`enrollIndexedValues`); `insert.c`
`computeIndexAffStr` maps to stored SELF TABLE expression affinity or the
VIRTUAL column's declared affinity. `expr.c:4697–4827,4968` maps to the
bound value annotation and guarded emission in `expression-compiler.ts`.
`resolve.c:947–972,1209ff` maps to argument/result demand in `resolve.ts` and
reuse of that linked child in scalar producers. `json.c:jsonArrayFunc`,
`jsonObjectFunc` and the `JFUNCTION` registrations map to `json.ts:jsonConstruct`
and `functions.ts` capability flags; `parse.y` PTR's `->` becomes `json_arrow`
in `vdbe.ts` before the `expr.c` subtype-capability walk. See
`expression-index-order` and `run-advanced-index-ts` for separate supply and
seek assertions.
The native oracle
can flatten some of those inputs after binding (`select.c:4667–4682,7655,7879`);
this route does not implement that substitution.
The ordinary mixed-module aggregate caller passes
the real `SRT_EphemTab` result-table open to the ordinary producer for emission
between ORDER setup and LIMIT (`select.c:8232–8236`). `flattenOrdinaryDerived`
and `flattenImmutableView` re-enter that producer with the same pending open;
distinct producer delegates do not inherit it. Retained payload remains eager
(`select.c:1216ff`). `select.c:691–724,745–873,1216–1287`
row load/admission → `SorterAdmit`'s key-only comparison and a branch around
result-only loads, then `SorterInsert` / `SorterCursor.insertAdmitted`.
`select.c:1748ff` and `vdbe.c:5903,6254,6348–6570,6827` ordered-index positioning,
replacement and drain → bounded array admission, sort/advance, OFFSET before
`SorterData`. `vdbeaux.c:2838,3315–3339` halt/cursor release → normal sorter
close or statement halt/error cleanup. Controls:
`test/select/physical-bounded-order-owner.test.mjs` and `test/value/private-state.test.mjs`.

### Ordinary ordered physical Exists

`expr.c:3888–3968 sqlite3CodeSubselect` → linked or width-adapted
`compileWideSubquery` Once/false initialization, then
`compileInnerTableSelect` normalized bounds and WHERE scan. After resolution,
`select.c:7637–7654` → suppress ORDER planning and DISTINCT for Exists;
`selectInnerLoop:1202ff,1412ff` → no EList evaluation, OFFSET over scan rows,
Integer 1 destination on first admitted row. Table/join and grouped saved-output
callers share the linked route. See `ordinary-physical-scalar-owner.test.mjs`
and `aggregate-exists-owner.test.mjs`.

### Ordinary ordered physical scalar Mem

`expr.c:3888–3968` → linked or width-adapted `compileWideSubquery`
Once/NULL initialization and normalized-bound emitter;
`select.c:8215–8259` → `compileInnerTableSelect` stages demanded sorter before
bounds and access, or elides sorter on a complete order proof. `where.c`
prerequisite-free guard → empty tail without child access;
`select.c:1216–1287` → eager Mem payload (not Output key-only admission);
`generateSortTail:1748ff` → OFFSET before `SorterData`, then Mem delivery.
`wherecode.c:sqlite3WhereCodeOneLoopStart` (case 5) → rowid OR identity
register; `vdbe.c:OP_RowSetTest` attaches its RowSet to that `Mem`.
`where.c:sqlite3WhereEnd` → `wherecode.c:sqlite3WhereRightJoinLoop` enters a
fresh RHS scan and calls the shared continuation. The TS scalar completion
clears its OR identity registers and closes its scan slots, including distinct
RIGHT drain acquisitions but not a second close of the borrowed RHS alias.
For the ordinary rowid witness, the matched scan and the fresh drain seek
both use `ta` (root 4) in distinct slots; the test observes movement and local
slot removal separately from root acquisition. Native EXPLAIN also shows
two slots, but no explicit scalar-local `Close` for these readers.
`vdbeaux.c:closeAllCursors` maps to statement fallback, not the TS local
release timing. Controls: `ordinary-physical-scalar-owner.test.mjs`,
`ordinary-physical-scalar-lifetime.test.mjs`, `sqlf0004`, and
[scope and residuals](research/ordinary-ordered-mem-owner.md).

### Aggregate lexical scalar Mem

`expr.c3841–3990 sqlite3CodeSubselect`, `select.c1418–1445 SRT_Mem` and
`resolve.c1355–1385` map to the lexical scalar branch of
`compileAggregateSelect.compileAggregateSubquery` → `compileWideSubquery` →
`compileInnerTableSelect`/shared Mem destination in `src/internal/vdbe.ts`.
Outer AggInfo supplies register values. `resolve.c:1986ff` and
`select.c:7711,8891–8905` map `SF_Aggregate` to linked `aggregateSelect` in
`compileWideSubquery`: the SELECT owning a deeper use runs its full aggregate
input, while the consuming SELECT keeps ordinary iteration and Mem LIMIT.
`test/conformance/select-linked-aggregate-owner.test.mjs` checks the resulting
accumulator, consumer, and nullable-position order. `expr.c:7454–7471`
(`analyzeAggregate`'s current `SrcList` check) maps to `resultLocation`
marking local columns and `cacheBare` checking that owner for ungrouped EList,
HAVING, ORDER and nested discovery. `select.c:8891ff` finalizes the implicit
group even without a qualifying input row; the test distinguishes its reset
local representative from the still-positioned ancestor read and from an
ancestor's own saved representative. See [branch map](research/aggregate-scalar-mem-owner.md)
and `test/select/aggregate-scalar-mem-owner.test.mjs` plus
`test/select/aggregate-ordered-scalar-owner.test.mjs`. Ordered Mem uses shared
`select.c pushOntoSorter/generateSortTail` ownership; `parse.y927–934` direct
sortlist append maps to `parse.ts selectAction` → `sortTermsForWindow`, excluding
nested SELECT sortlists. Local aggregate-only children map through
`resolvedScalarSubqueryEmitter` → `compileWideSubquery` → `compileAggregateSelect`
to `select.c resetAccumulator/updateAccumulator/finalizeAggFunctions` and Mem;
the displaced private aggregate scalar scan is removed. Local/outer, count/sum,
empty-input and enclosing argument/FILTER/HAVING/ORDER controls are in
`test/select/aggregate-scalar-mem-owner.test.mjs`. Farther-context functions use
recursive `enrollNested` depth and retain `aggregateOutput` through the ordinary
scalar delegate, physical `nestedBinding` and emitter cursor binding; no local
reaggregation replaces the enclosing finalized AggInfo register.

### Aggregate expression IN

`expr.c:sqlite3CodeRhsOfIN` → `vdbe.ts:compileAggregateSubquery` →
`compileWideSubquery` → linked SELECT producer/Set destination, then packed
`InSet`. `resultLocation` retains finalized AggInfo source identity; shared
comparison descriptors own affinity/binary collation, correlated rebuild and Once.
The former aggregate-private physical RHS scan is removed.
Controls: `test/select/correlated-in-owner.test.mjs`; independent fixture recipe:
`correlated-in-fixture.py`. [Scope/evidence](research/aggregate-in-owner.md).

### IS polarity and NULL specialization

`parse.y:1415–1446` maps the long forms to `TK_IS` / `TK_ISNOT` before
`sqlite3PExprIs` specializes a literal NULL RHS. `parse.ts` constructs the
canonical generated reduction and preserves the original syntax children.
`resolve.ts` retains `resolve.c:1429–1444` RHS identifier/truth handling for
infix comparisons; `where-plan.ts` consumes the same production for index
admission and residual planning. In `vdbe.ts`, generic comparisons lower both
real operands; `isPostfixNullTest` recognizes the unary form for binding and
AggInfo, even when scalar codegen represents it with a synthetic right NULL.
Controls: `test/conformance/review76-is.test.mjs` (pinned 3.53.4 oracle; the
original `expr-relational.db` and a derived UTF-8 `t2(a)` / `t2_a(a)` image),
`test/conformance/aggregate-postfix-null.test.mjs`.

### Row-value fields in aggregate results

`select.c:sqlite3Select` / `walker.c:sqlite3WalkExprList` /
`expr.c:analyzeAggregate` → `compileAggregateSelect.lowerResult` visits each
resolved vector field before accumulator emission and substitutes finalized
registers. `select.c:updateAccumulator` / `expr.c:TK_AGG_COLUMN` → positioned
bare-column capture (`cacheBare` for implicit groups), preserving the column's
comparison properties through register substitution. `expr.c:codeVectorCompare`
→ shared `compileExpressionTree` scalar field comparison and runtime exit paths.
Controls: `test/conformance/aggregate-vector-fields.test.mjs`.

### Physical DISTINCT Mem

`expr.c:sqlite3CodeSubselect`/`resolve.c:NameContext` → physical projection,
`resolvedScalarSubqueryEmitter` and finalized `compileAggregateSubquery` →
`compileWideSubquery` NULL/Mem/scalar-limit preparation →
`compileInnerTableSelect`/`createSelectDelivery` DISTINCT-before-OFFSET → Mem.
Ordered rows: `select.c:selectInnerLoop` SRT_Mem1422ff / `generateSortTail1673ff`
→ DISTINCT membership before SorterInsert → sortTail OFFSET and Mem publication.
Projection storage is separate from initialized destination. Controls:
`test/select/physical-distinct-mem-owner.test.mjs` and
`test/select/ordered-distinct-mem-owner.test.mjs`.
[Contract, retirement and residual owners](research/physical-distinct-mem-owner.md).

### Physical DISTINCT IN

`expr.c:isCandidateForInOpt` (optimization only)/`sqlite3CodeRhsOfIN` →
`vdbe.ts:compileExpressionSubquery` and `resolvedScalarSubqueryEmitter` →
`compileWideSubquery` → `compileInnerTableSelect`/`createSelectDelivery` →
`select-program.ts:emitSelectDestination` Set → packed InSet. Linked plan and
outer binding preserve saved/positioned/AggInfo identities. DISTINCT membership
precedes OFFSET/LIMIT and final Set affinity; Set is not IgnorableDistinct.
Controls: `test/select/distinct-in-owner.test.mjs` using independent duplicate
fixture; [branch/retirement/residual map](research/physical-distinct-in-owner.md).

### Joined ordinary-index literal IN

`where.c:whereLoopAddBtreeIndex` admits equality-prefix slots;
`wherecode.c:codeAllEqualityTerms` calls `codeEqualityTerm`, which sends
selected TK_IN to `codeINTerm` for iteration and owning-level seek restart.
In `src/internal/vdbe.ts`, the joined lowerer consumes ready selected equality
slots and restarts the composite seek for each selected RHS value. For `m_abc`,
`a=? AND b=?` drives the two-field seek; same-field IN on `a` stays an
expression-membership filter on the `a=?` join seek (`expr.c:sqlite3ExprCodeIN`),
not another slot. See the [joined-IN companion](CONFORMANCE.md#joined-ordinary-index-in-companion)
for native plan evidence and separate TS private access assertions.

### Selected SELECT-IN LOOP

`wherecode.c:removeUnindexableInClauseTerms`/`codeEqualityTerm` and
`expr.c:sqlite3FindInIndex`/SRT_Set → `vdbe.ts:compileSelectedInRhs` →
`where-in-producer.ts`/`where-in-loop.ts`: selected-field projection before
KeyInfo/uniqueness, mapped scalar/vector tuple, per-field NULL skips, direction,
LHS seek and owning restart. Correlated RHS rebuilds UNIQUE storage without Once;
uncorrelated simple base projections may reuse rowid/IPK or compatible unique
nonpartial scalar/exact-width vector indexes, otherwise use the shared SELECT
destination within its admission. No blanket vector/correlation/reuse gap and
no global planner parity follows. See [current boundary](TRANSLATION.md#selected-select-in-loop)
and [delivery evidence](research/selected-select-in-delivery.md).
Source-based controls: `where-in-producer.test.mjs`, `where-in-loop.test.mjs`,
`selected-vector-in.test.mjs`, `selected-correlated-in.test.mjs`,
`selected-select-in-reuse-matrix.test.mjs` under `test/conformance/`.

### Selected OR, automatic indexes and Bloom filters

- `where.c` multi-OR and `wherecode.c` Gosub/Return → rowid RowSet or persistent
  WR typed PK dedup → shared full residual/destination. Safe LEFT admission is
  not prohibited by unsafe ON factoring exclusions.
  [WR matrix](research/card-s-i/acceptance-matrix.md).
- `where.c` constructAutomaticIndex/sqlite3ConstructBloomFilter,
  `wherecode.c` filterPullDown → immutable ready-frontier descriptors → Once,
  OpenAutoindex, MakeRecord, FilterAdd, IdxInsert, Filter/seek, covering Column.
  Standalone persistent filters retain authoritative seeks; RIGHT match-membership
  Bloom is separate. CandidateOptions and bounded runtime callers remain explicit.
  [Admission](research/where-autoindex-admission.md),
  [executable boundaries](research/where-autoindex-boundary.md).
- `vdbe.c` OP_MustBeInt → owning Mem NUMERIC affinity then INTEGER test; nonzero P2
  no-match, zero mismatch, with relocation preserving zero. Not a text shortcut.
  `test/value/must-be-int-continuation.test.mjs` feeds UTF-8 byte `String8` into
  each database encoding, checks both P2 dispositions and reset/error identity,
  and retains REAL, integer, NULL and BLOB controls.

## Bounded STAT4 sample consumers

- `analyze.c`: `sqlite3AnalysisLoad` → `loadStat4` → `loadStatTbl` (count/group,
  then acquire Index samples) → [`schema.ts`](../src/internal/schema.ts):
  the schema analysis loader calls `loadStat4Samples` with `stat4Rows` and the
  index/WR primary-key alias resolver, then publishes frozen Index sample state.
- `vdbemem.c:sqlite3Stat4ProbeSetValue` → [`stat4-probe.ts`](../src/internal/stat4-probe.ts)
  for represented probe values and prefix cleanup. `vdbeaux.c` record decoding
  → `stat4-skipscan.ts` lazy field decode/sample count.
- `where.c:whereKeyStats` → [`stat4-estimate.ts`](../src/internal/stat4-estimate.ts);
  `whereEqualScanEst`/`whereInScanEst` and `whereRangeScanEst` →
  [`where-plan.ts`](../src/internal/where-plan.ts) `sampleEquality` (including
  literal-list IN) and `sampleRange`. HIGHTRUTH/HEURTRUTH second pass resets the
  construction frontier and reruns the whole `buildAll` before path solving.

Reservations include all-field metadata and conservative extraction high water;
all slots release on failure. Costing remains builder-local, with bounded
reprepare tracking. Vector/function/subquery estimates remain gaps. These
consumers use retained SQLite samples, not independent histograms; they do not
establish arbitrary native plan/cost parity.

Focused checks: [loader](../test/conformance/stat4-loader-primitive.test.mjs),
[probe](../test/conformance/stat4-probe-primitive.test.mjs), and
[KeyStats and planner consumers](../test/conformance/stat4-keystats.test.mjs).
[Archived attribution](research/merge-provenance/g56-doc-layers.md) is not replacement validation: the former `card-s-h/CONSUMER_SKIPRANGE.md` target is absent from this exact export.
[skipscan coverage](research/card-s-g/COVERAGE.md#current-bounded-contract-and-review).

## Bounded LIKE/GLOB prefix selected ranges

`whereexpr.c` isLikeOrGlob and paired virtual terms → shared pattern byte scan,
escape/successor/collation/numeric safety → selected standalone index range.
`vdbe.c` String8 TEXT/BLOB passes and `wherecode.c` restart → per-pass equality
key rebuild, NULL/EOF/repeat ownership. Residual remains on both passes, unlike
native disableTerm: extra work, not platform necessity. Joined/IN/skipscan/WR and
STAT4 prefix extraction remain optimization gaps. Tests:
`test/conformance/like-prefix-*.test.mjs`, cases/like-prefix-native.json and
like-prefix-branches-native.json receipts.

## Sort, compound and aggregates

`select.c:computeLimitRegisters` → `select-bounds.ts:emitLimitRegisters`;
`expr.c:sqlite3CodeSubselect` Mem/Exists normalization → `emitScalarLimitRegisters`.
The `vdbe.ts` binding delegates bound expressions to `compileExpressionTree`
with the caller's parameters and optional subquery emitter. Ordinary physical,
positioned/retained, aggregate, compound, recursive and expression SELECT callers
retain setup, shared/prepared gates and zero-target patching; Set does not
normalize. `vdbe.c` MustBeInt/IfNot/OffsetLimit → `VdbeStatement` dispatch.
Pinned `select.c:1139` `selectInnerLoop`, `:730` `pushOntoSorter`, and `:1673`
`generateSortTail` → positioned `select-delivery.ts:createSelectDelivery` and
`select-program.ts:emitSelectDestination`; `vdbe.ts:compileInnerTableSelect`
places these phases around WHERE positioning/advance and patches continuations
and the caller-owned zero target. `select.c:688,1285` `innerLoopLoadRow` and
`expr.c:4426,5973` column/ExprList emission map to `select-projection.ts`:
result registers and selected-source snapshots share column emission, with
`update.c:61` defaults/REAL affinity. Resolved locations (including covering
slots), expression binding and snapshot selection stay with the caller; WHERE
retains continuation and rewrite ownership. Native `select.c:8347–8354,8926`
closes WHERE before the sort tail. The distinct ordinary
`compileTableSelectProducer` calls `select-physical-delivery.ts`'s
`emitPhysicalScanRow` before WHERE end and `emitPhysicalSortTail` after it, with
explicit sorter close at its producer exit and a caller-owned zero target.
Both translated drains
check OFFSET before payload reload. Native bounded
ORDER uses an ephemeral index rather than this translated bounded sorter.
`vdbeaux.c:637,871` label/fixup phases → `SelectProgramBuilder` and caller
patches; `vdbe.c` executes publication/sorter/counter operations in
`VdbeStatement`. The ordinary explicit close releases browser-owned sorter
state before Halt; it is not an assertion of identical `vdbeaux.c` terminal
cleanup timing. See `select-delivery-phase`, `limit-offset-adjudication`, and
`relational-private-lifecycle` (the last is the ordinary cleanup witness).
Zero LIMIT skips OFFSET and producers after the caller's setup.
[LIMIT adjudication](research/card-u-rule-correction/README.md).

`multiSelect`, `multiSelectByMerge`, ORDER resolution → source-free scalar
Mem homogeneous ordered ALL/UNION/EXCEPT/INTERSECT and unordered non-ALL callers enter existing same-VM A/B merge (synthetic ascending key for unordered non-ALL), per-arm sorting,
KeyInfo, InitCoroutine/Yield/EndCoroutine and shared Mem destination; scalar limit
normalization plus OFFSET remains caller-owned. `sqlite3CodeSubselect` Exists
initialization and `sqlite3Select` ignorable ORDER removal → homogeneous source-free
non-ALL Exists caller uses synthetic-key merge and shared Exists destination.
ALL/VALUES Exists removes ORDER before dispatch and streams sequentially; Once
covers false initialization and scalar-normalized LIMIT/OFFSET, with no projection
evaluation for Exists or sort storage. `sqlite3CodeRhsOfIN` expr.c3674–3755
maps unordered ALL/VALUES IN to Once before final OpenEphemeral and sequential
production, prepared rightmost descriptor/binary comparison KeyInfo, shared Set
affinity insertion and existing InSet NULL lookup. Correlated callers omit Once;
final Set remains necessary, with no merge/sorter for this branch. See the same
set-branch evidence below.
`expr.c` sqlite3CodeRhsOfIN/exprINAffinity → homogeneous source-free non-ALL and ordered ALL
IN compose the merge into shared Set Affinity/MakeRecord/IdxInsert, then existing
InSet empty/NULL/exact/fallback lookup. Once precedes RHS initialization, full
LIMIT/OFFSET and explicit ORDER stay RHS-owned; final set KeyInfo uses the binary
comparison collation independently of compound duplicate keys. ORDER COLLATE
conversion shares its predicate with production and supplies transient output
affinity/collation rather than the unconverted rightmost expression. Scalar and
wide physical callers share preparedCompoundResultField for this descriptor;
source-free ordered mixed and unordered mixed terminal-set expression callers reach the same recursive
emitScalarCompoundMerge prior graph (select.c3526–3584), retaining per-node
operators, linked plans and final IN storage. Trailing unordered ALL and other
callers retain their live owners; see set caller research for bounded evidence;
its linked compound-arm plans retain outer NameContexts while deriving affinity
and leftmost collation (correlated conversion regression: see set caller evidence);
explicit RHS COLLATE becomes derived column collation across the conversion.
Unordered mixed trailing ALL uses the recursive prior merge followed by sequential
right-arm production into the common destination (select.c3004–3044); literal and
linked callbacks honor coroutine destinations. Structural/public-native coverage is
in scalar-ordered-all-merge.test.mjs. Physical outer scalar/EXISTS consumers with
source-free compound arms also delegate to compileWideSubquery, preserving linked
outer bindings and Mem/Exists initialization/normalized scalar limits. Source-free
WHERE arms retain singleton predicate-before-destination filtering, including
coroutine yield; WHERE alone does not select table/CTE ALL production.
Linked ordinary single-table physical RHS arms and nonderived/non-DISTINCT,
nongroup/nonwindow joined UNION ALL RHS arms use compileResolvedTableProducer
from these same compound callbacks. `sharedCompoundArms` and compileWideSubquery
own admission/preparation; nested/retained/finalized grouped Mem callers preserve
schema and linked saved/positioned/aggregate bindings. For unordered ALL,
`select.c:3005–3032,1168–1211` maps to `compileScalarSelect`'s shared arm bounds,
`compileInnerTableSelect`'s qualified-row handoff and `createSelectDelivery`'s
pre-EList skip to live scan continuation. Singleton WHERE uses the same OFFSET;
Exists stays projection-free. Sorter and DISTINCT delivery retain their later OFFSET.
For single-source physical aggregate arms in unordered ALL, `expr.c:3889–3959`
prepares Mem/Exists and the normalized bound in `compileWideSubquery`;
`select.c:3004–3040` maps to `compileCteUnionAll` emitting complete linked arms in
the caller builder. `build.c:4924–4938` assigns SrcItem cursors from shared
`Parse.nTab`; the linked ALL owner assigns local scan identities through
`SelectProgramBuilder`, not the lexical numbering from `resolve.ts`.
`select.c:8075–8086,8100–8139` corresponds to retained readers and guarded fill
into the backing cursor in the same allocation space. See
`test/conformance/cte-linked-all-cursors.test.mjs` for value and Program controls.
`resolve.c:1909–1935,1943–1980,2096–2122` → `transientSourceTable` prepares
linked compound arms (including unordered arms), checks expanded widths, and
binds root ORDER when present against the linked ELists before parent lookup.
This lookup does not demand an ORDER comparator. The converted set case also
binds against the inner compound even though code generation may sort a wrapper.
`select.c:7837–7848,8055ff,2989–3006,3454–3495` → retained aggregate input
prepares the effective compound root ORDER, then `emitCompoundMerge` publishes
its resolved coroutine result slots (including synthesized/extended root set
keys). `where.c:5078–5127,6235–6246` and `select.c:8532–8559,8636ff` →
`compileAggregateSelect` matches the leading slots for GROUP adjacency and
independently checks final ORDER elision. See `derived-order-limit-aggregate.test.mjs`.

`select.c:8729–8751,8904–8911` maps to the grouped and
implicit branches of `compileAggregateSelect`; HAVING and pre-EList OFFSET
(`select.c:1168–1173`) precede publication and the shared stop
(`select.c:1412–1437`). See `test/conformance/physical-aggregate-all-owner.test.mjs`
for public and finalized Program controls at physical, positioned and aggregate
expression callers.
See [branch/caller/retirement evidence](research/compound-scalar-mem-owner.md)
and `test/select/compound-scalar-mem-owner.test.mjs`.
Independent reader allocation, linked arm
plan and outer expressionBinding pass through to existing compileInnerTableSelect
WhereBegin/WHERE/EList/destination production. Physical callers dispatch before
the scalar-only shape guard; compileWideSubquery retains Once and scalar/IN
limit/destination ownership. The fixed-cursor single-table fast path stays live
for other callers; no equal access-plan/work schedule is claimed. DISTINCT,
group/window/derived RHS remain outside this handoff. Mixed source-free/ordinary
table arms share the linked callbacks: compileScalarSelect singleton filtering or
compileResolvedTableProducer independent readers, with one destination/limit owner.
See C811 evidence in research/scalar-ordered-distinct-merge.md.
Source owners:
expr.c sqlite3CodeSubselect and select.c multiSelect. C800 rejection and repair
controls: research/scalar-ordered-distinct-merge.md, card-t-c status records.
Unordered pure ALL/VALUES retains its sequential route. Physical-table expression
compound IN delegates to resolvedScalarSubqueryEmitter/compileWideSubquery and
shared SELECT SRT_Set; compileScalarSelect passes linked compoundArms, positioned
bindings and caller LIMIT to emitScalarCompoundMerge (resolve.c outer NameContext
preservation), avoiding isolated transient re-resolution of correlated arms.
For finite retained VALUES/ALL FROM inputs, `select.c:8055ff` coroutine
positioning → `compileResolvedTableProducer` → positioned parent EList in
`compileInnerTableSelect`. The `where.c:6990–7036` false-WHERE bypass uses
`physicalPreLoopTerms` and the shared invocation guard before first Yield or
materialization Gosub. False/NULL enters the existing empty scan delivery tail;
local-source-dependent or ineligible terms retain residual scheduling.
The same EList serves Output or Set; the latter
uses `expr.c:3715ff` and `select.c:1384ff` affinity/record insertion, then
`InSet` probes after producer exhaustion (or its own LIMIT). See
`test/conformance/row-vector/prepared-values.test.mjs` for Set, Mem and Exists
controls. This does not claim native flattening/coroutine opcode identity.
[ALL evidence](research/scalar-ordered-all-merge.md),
[DISTINCT caller and prepared-plan recursion](research/scalar-ordered-distinct-merge.md).
Full-row arm producers,
expanded-star width checks and same-VM A/B merge. Ordered/non-ALL table arms retain
WHERE/projection/local DISTINCT; empty-A EOF branches preserve EXCEPT/INTERSECT
ordering. Maximal same-operator suffix split, ALL-only capacities and comparison
work reach shared VM owners. [Merge mapping/evidence](research/card-j-d-b-a-c-filtered/MERGE.md),
[G44 identity/width controls](research/g44-compound-evidence.md),
[retained JOIN contracts](research/join-retained-compound-contracts-evidence.md),
[expanded width](research/compound-expanded-width-evidence.md).

Finite scalar/VALUES ordered ALL/literal-parent eager routes remain an unresolved
source-alignment/ownership gap. Same-VM coroutines exist; no-native-stack rationale
is historical, not an accepted exception. [Disposition](record:///status.md?card=card-t&v=96).

`expr.c:7473ff` `analyzeAggregate` / exact `sqlite3ExprCompare(...,-1)` →
`resolve.ts` `sameLinkedAggregateExpr` and `vdbe.ts` `compileAggregateSelect`
ordinary physical SELECT slot enrollment. `resolve.c:1824ff` and
`select.c:8432ff` → alias/ordinal, last exact result match, then unmatched ORDER
analysis before HAVING; runtime key demand is separate. See
`test/conformance/review77-agginfo/probe.mjs` for allocation and final readers.
`parse.y:1306ff,1604,2094ff` builds an empty argument list independently of
FILTER; `expr.c:6602ff` / `window.c:1354ff` compare the attached predicate.
`sameLinkedAggregateExpr` models that split for STAR/empty calls without
changing syntax, ordinary-owner gates or real OVER handling.
`parse.y` QNUMBER / `util.c:sqlite3DequoteNumber` → semantic numeric opcode
and dequoted token in `parse.ts`; exact AggInfo comparison uses the token,
not the LR terminal id, and compares inline int32 literals by value.
`parse.y:1514ff` / `expr.c:2482ff,2645ff` / `insert.c:603ff,679ff` →
`parse.ts` `walkParseConstant` publishes visited TRUEFALSE edits before
singleton-IN rewriting or VALUES span selection; `resolve.ts` `direct` honors
those semantic nodes rather than looking up display tokens. The walk follows
native ordering on the represented visited edges, not every SELECT source edge.
See `test/conformance/review77-truth/probe.mjs` for failed walks and shadowing.

AggInfo/updateAccumulator → aggregate analysis/register phase and shared step,
FILTER, DISTINCT/ORDER/private storage. Physical column ordinal is not payload/iAgg.
For ordinary ungrouped `INDEXED BY` input, `select.c:8873–8905` maps to
`compileAggregateSelect` using `compileInnerTableSelect` for WHERE positioning
and a row callback for accumulator updates. The index loop positions the table
cursor before argument reads; aggregate finalization follows loop completion.
See `select-aggregate-forced-input.test.mjs` for selected-root and reached-loop
checks, including scalar Mem and `NOT INDEXED` controls.
For positioned GROUP input, `where.c`'s Rowid-to-IdxRowid substitution and
`vdbe.c` null-row read map to the producer's location and index-tail column
read before `SorterInsert`. `expr.c` TK_AGG_COLUMN direct-mode reads and
`select.c:updateAccumulator` representative writes consume different phases
of the same occurrence's payload. See `grouped-positioned-identity.test.mjs`
for physical, retained and null-extended controls.
`expr.c` CodeIN/scalar/Exists → linked width/correlation/Once/NULL reset and shared
SELECT destination; EXISTS validates but does not evaluate EList. See seam matrix
above, not blanket baseline missing-subquery predictions.

Aggregate expression EXISTS maps `expr.c3841–3990 sqlite3CodeSubselect`,
`resolve.c1399–1415` correlation and `select.c1202/1412` SRT_Exists to
`compileAggregateSubquery` → `compileWideSubquery` with AggInfo resultLocation.
Shared SELECT owns Once/init/limits/iteration; private correlation-key semijoin
and local-level walker are displaced. `select.c7326 existsToJoin` is not this
FILTER/output caller. Navigator/tests:
[aggregate EXISTS owner](research/aggregate-exists-owner.md),
`test/select/aggregate-exists-owner.test.mjs`.

## Retained aggregate input ownership

`select.c` flatten restriction9/SRT_Coroutine and AggInfo → retained derived
ORDER/LIMIT child consumes its installed transient identity without a second
flatten. Shared builder cursor frontier keeps child scans, DISTINCT/order state
and suspended outer readers disjoint. Mem/Exists/Set destinations resume their
consumer, never publish child ResultRow. GROUP adjacency proof is not an ascending
output promise; GROUP sorters precede output LIMIT. Final parameter inventory
publishes after deferred input lowering (`sqlite3VdbeMakeReady` ownership).
[Derived evidence](research/retained-aggregate-delivery.md),
[GROUP evidence](research/retained-group-delivery.md),
[cursor controls](research/limited-cte-cursor-ownership.md).
Ordinary retained table parent ELists (direct columns included) consume
`compileResolvedTableProducer` → `compileInnerTableSelect`, not output-name
indices. `positionedFiniteValuesSource` shares that admission with the wide IN
RHS for source-free finite VALUES/ALL/UNION. The positioned child identity is
supplied to `compileScalarSelect` for both unpublished validation and
coroutine/fill emission (`select.c` tags 0482/0488). It is not inherited by
merge leaves or inferred from a shared builder: standalone Output and direct
expression consumers retain the existing multi-column/multi-term merge fence.
Native public VALUES names instead use the leftmost result and `column%d`
fallback (`parse.y` 676ff, `insert.c` 679ff, `select.c` 2141–2198); the
transient descriptor is not a public naming implementation.
`resolveRetainedValuesTable` shares the retained FROM descriptor between IN
and Output. `selectExpander` / `sqlite3ExpandSubquery` / `sqlite3ColumnsFromExprList`
(`select.c` 2249–2291, 5885–5903) take names from the expanded leftmost EList
before lookup; `retainedValuesExportNames` reads generated raw identifiers or
packed slots, separately from post-bind type enrichment and terminal lineage.
`columnTypeImpl` (`select.c` 1985–2004, 2035–2049) follows the terminal EList
for public declaration and origin. `terminalValuesSeed` selects the last raw
row or last packed span’s seed, also through a wrapped RHS. The transient
column's affinity and collation still come from the separate type-info walk.
`finishSelectResolution` maps `sqlite3SelectPrep` / `sqlite3SelectAddTypeInfo`
(`select.c` 6438ff) and the post-child SELECT callback (`walker.c`): finish
binding names before validating retained FROM type information. The finite
retained descriptor branch in `transientSourceTable` uses names-only
`resolveTransientArm` / `bindSelectNames` for its leaves so a prebuilt table
cannot finish this walk before the enclosing SELECT binds. The
[`construction observer`](../test/conformance/select-derived-table-compound-owner.test.mjs)
checks that boundary alongside descriptor and producer reuse. The selected
explicit COLLATE uses the `sqlite3ExprCollSeq` / `sqlite3GetCollSeq` branch
(`expr.c` 248ff, `callback.c` 205ff), unlike implicit column collation. A packed
seed is a generated FROM dependency; packed payloads do not supply its EList.
For `valuesRhsDerived` (`parse.y` 620ff), the retained type-info walk visits
that RHS's inner spans, then applies `sqlite3SubqueryColumnTypes` (`select.c`
2346ff, 6408ff) to its own leftmost prepared FROM projection before proceeding
to the preceding outer arm. The wrapper and the containing transient table
use the same projection selection rule; a packed projection has already
acquired its collation at its seed boundary. Unwrapped later arms do not get
a wrapper callback. This check precedes destination admission even with a zero
bound. See
[`retained-values-type-info.test.mjs`](../test/conformance/row-vector/retained-values-type-info.test.mjs).
`resolveRetainedValuesLinks` prepares the ELists: `insert.c`
`sqlite3MultiValues` checks packed arity; `parse.y` preserves wrapped RHS links;
`resolveSelectStep` (`resolve.c` 1900ff, 2100–2126) checks the terminal bound,
ELists and adjacent widths right to left. `resolveCompoundOrderColumns` follows
`resolveCompoundOrderBy` (1616ff) left to right before the parent resolves its
expressions, and supplies the same slot mapping rule to the merge. `multiSelectByMerge`
(`select.c` 3399ff, 3516ff, 3555ff) maps to leaf keyed stores and singleton
coroutines in `emitCompoundMerge`. `generateOutputSubroutine` (3106ff) maps
previous-key suppression, then OFFSET, destination and LIMIT; the conversion
for explicit ORDER collation (5522ff) orders the surviving set without changing
its identity. The positioned consumer can stop before producer EOF, so both
exit paths close the owned private sorters. `selectInnerLoop` SRT_Set (1384ff)
and `expr.c` 4029–4101 stay in `emitSelectDestination` and the live wide IN
probe owner: child comparison is not parent affinity. See
[`retained-values-compound.test.mjs`](../test/conformance/row-vector/retained-values-compound.test.mjs).
Scalar retained consumers use `compileWideSubquery`'s linked plan,
FIRST/LIMIT and outer binding; child physical loops allocate from the enclosing
cursor frontier. `test/select/retained-parent-expression.test.mjs` preserves
original CF05 D0/D1 and correlated enclosing physical/OFFSET controls across
three encodings. Ordinary single-table retained LIMIT parent WHERE/EList/ORDER
also routes here before flattening; its positioned consumer owns predicate,
projection and sorter/LIMIT drain rather than output-index reconstruction.
`select.c:pushOntoSorter` → positioned ORDER key `compileExpressionTree` passes
`compileJoinSubquery` (physical caller: `compileExpressionSubquery`), sharing
linked correlation/NULL/FIRST ownership with predicate/projection. F1 direct,
nested, arithmetic ORDER-only scalars and physical enclosing controls are in the
same regression; see [causal evidence](research/cf05-retained-parent-expression.md).

## Derived sources, CTE and windows

`build.c:sqlite3ViewGetColumnNames` supplies explicit or inferred names through
`select.c:sqlite3ColumnsFromExprList` → `transientColumnNames` (ordinal fallback
before collision suffixes). `select.c:6030–6061` maps to `attachViewSources`
in `resolve.ts`: attach the stored Select by SrcItem ordinal before routing,
then bind its exported descriptor and separate producer plan. `vdbe.ts` uses
that plan for resolved projection substitution: `select.c:6100ff` star slots
are reified in both singleton frames before `spliceResolvedSource`; nested
singletons substitute the inner occurrence first. Retained readers (0482/0488)
are installed before `where.c:7240ff` physical table opens. The open loop skips
an installed coroutine by resolved source identity; `wherecode.c:1543ff`
positioning and advance consume that same owner. The compound source walk
likewise consumes attached view declarations. For admitted compound arms, `multiSelect` /
`multiSelectByMerge` pass the arm's resolved plan to the retained-source
installer, not a physical reader on the view's transient descriptor.
`joined-immutable-view.test.mjs` pairs ordinary routes with derived equivalents
and checks unordered/ordered view arms in all three encodings. Ordinary scalar
derived preparation is separate:
`select.c:selectExpander` / transient typing and `resolve.c:resolveOrderGroupBy`
map ordinary scalar derived preparation to expanded result descriptors in
`resolve.ts`. `select.c:substExpr` / `flattenSubquery` map to producer-relative
column bindings and prepared ORDER transfer in `vdbe.ts`; the retained scalar
path consumes the same key before its saved outer predicate. The legacy scalar
sorter consumes the resolved result index or column use, not the consumer's
alias spelling. `resolve.c:395–522,697–705` counts actual column matches and
continues outward only on zero. `resolveSubstitutionConsumer` keeps the prepared
transient descriptor visible while resolving nested uses. The two legacy scalar
callers then apply `select.c:3797–3824,3889,3914–3934` substitution to uses of that
source occurrence and EList slot, not to all uses of a qualifier. Copied
computed slots keep their resolved producer column leaves. Restriction 19
keeps LIMIT plus consumer WHERE out of flattening. `select.c`
coroutine result registers and `where.c:translateColumnToCopy` map to
register-backed outer reads. In the separate legacy sorter continuation,
`resolvePostProducerPredicate` links the saved predicate and `SorterData`
publishes the fields used by its linked children. See
`nested-select-order.test.mjs` for public and finalized-program controls.

`select.c:sqlite3GenerateColumnNames` runs before `flattenSubquery`. For direct
qualified projections in the bounded single-source immutable-view path,
`flattenImmutableView` preserves that exposed name in `resultDisplayName` before
substitution. Resolved descriptors publish it without changing the physical origin
or `projectionLookupName`. See `qualified-view-metadata.test.mjs`.

`select.c` flattenSubquery/fromClauseTermCanBeCoroutine/SRT_Coroutine → retained
producer and consumer ownership; hidden ORDER demands retain producer fields,
child LIMIT stays child-owned. MATERIALIZED CteUse shares Once fill but independent
OpenDup readers; window/set fallback rejects outer WHERE after resolution rather
than omitting it. [Containment](research/cf01-containment.md),
[retained composition](research/retained-constant-composition.md).
`expr.c` `sqlite3CodeSubselect` → `compileWideSubquery` (Mem/Exists and
LIMIT); `select.c` unordered `multiSelect` / `TK_ALL` → `select-union-all.ts`
`compileCteUnionAll`, `emitDerivedUnionAll` and `emitPreparedUnionAll`
(common destination and stop, including coroutine Yield). The last adapter
accepts preflighted physical Output and ordinary FROM arms; their WHERE loops
call `select-delivery.ts:createSelectDelivery` before unsorted non-DISTINCT
projection. The FROM consumer and its coroutine share one live builder;
`vdbeaux.c` branch fixups correspond to builder labels and the common stop list.
[Public caller controls](../test/conformance/union-all-caller.test.mjs).
For ordinary single-source physical Output, `resolve.ts:resolveExpandedPhysicalCompoundArms`
combines source expansion and the adjacent resolver. `vdbe.ts:resolveLinkedTableArms`
connects it to the simple factory and table compound admission (including set),
the ordered ALL factory's merge projection, and the mixed grouped ALL factory
before shared publication. Written-index plans carry result metadata and bindings
into the respective set, merge and aggregate lowering paths. Retained
unordered grouped ALL forwards the linked preparation to `emitDerivedUnionAll`:
aggregate and ordinary leaves use the prepared plans with live cursor bindings,
and the shared stop list targets the continuation before `EndCoroutine`.
An ordered ALL
prefix decline passes prepared ELists to the table owner without a second
`resolveSelectStep` term walk. `resolve.c:1541–1580,1614ff` maps to
`resolveCompoundOrderColumns` and `resolveCompoundOrderProbe`: match against
prepared ELists in written order, binding only copied terms still unmatched
by ordinal or alias. `resolvePhysicalCompoundDerived` retains those same
written-index plans and matched slots across literal sorter admission and
coroutine delivery. `select.c:5884–5902` maps to the transient names taken
from the first resolved EList in `resolveSelect`, independently of the terminal
descriptor context. `select.c:3574ff` dispatches sorted arms through
`sqlite3Select`; `compileSingleCompoundDerived` declines aggregate arms before
ordinary emission, leaving the prepared plans to the bounded aggregate sorter
and coroutine. Its mixed prepared path classifies every arm, dispatches each
through its ordinary row or aggregate owner, and derives the sorter key from
the prepared slot and compound collation. The table path passes the resolved ORDER key into merge;
a recursive unordered set coroutine intentionally receives no ORDER key.
[Compound Output prepare and lifecycle controls](../test/conformance/compound-output-resolution.test.mjs).
For the ordinary physical compound FROM prefix, `select.c` `selectExpander`
→ `resolve.ts:expandPhysicalCompoundSources`; `resolve.c:2096–2120`
→ `resolveAdjacentCompoundArms` (also used by ordinary ALL and linked table
preparation), then `resolveCompoundOrderColumns`. `lookupName` diagnostics
use the supplied identifier parts, not the transient table alias. See
[compound FROM prepare and lifecycle controls](../test/conformance/compound-derived-resolution.test.mjs).
For ordinary table aggregate ALL, `select.c`
`selectExpander` (FROM/index lookup and wildcard qualification) and `walker.c`
`sqlite3WalkSelect` (arm expressions before `pPrior`) → `resolve.ts`
`expandOrdinaryUnionSources`; `resolve.c` `resolveSelectStep` (LIMIT, then arm
expressions and adjacent expanded width) → `resolveOrdinaryUnionAll`; `select.c` aggregate finalization/HAVING and
`selectInnerLoop` OFFSET-before-EList → `vdbe.ts` `compileAggregateSelect`.
[Public admission and lifecycle controls](../test/conformance/aggregate-union-admission.test.mjs).
`build.c` `sqlite3SrcListAssignCursors` → live
linked scan allocation on the caller's builder, not on metadata carriers.
`select.c` retained fill → Once/Gosub/Return and independent OpenDup readers
in the scheduler; `compileAggregateSelect` and other VM-hosted per-arm
adapters emit directly on that builder. See `union-all-scheduling.test.mjs`,
`cte-linked-all-cursors.test.mjs`, and `cte-expression-compound.test.mjs`.

Recursive `generateWithRecursiveQuery` → `compileRecursiveCteSelect` resolves
single-reference step arms against shared Current schema; `wherecode.c` Case 6 →
`compileInnerTableSelect.positionedRows` avoids Current Rewind/Next and binds
sourceLocation registers, then shared SELECT delivery → Queue/history/priority.
`compileRecursiveConsumer` → `compileResolvedTableProducer`/coroutine source →
`compileInnerTableSelect` owns ordinary enclosing WHERE/EList/DISTINCT/sort/LIMIT;
body queue generation no longer owns private enclosing projection assembly.
`select.c` tag-select-0482 / `where.c` virtual-loop dependencies /
`wherecode.c` OP_VFilter / `json.c` jsonEachFilter → the coroutine source and
shared WHERE JSON loop (`JsonTableRewind`) for the bounded recursive
`json_each(c.js)` companion. [CTE/module evidence](research/cte-module-owner/README.md).
[Enclosing source comparison](research/cf04-enclosing-consumer.md).
`test/select/recursive-current.test.mjs` covers original R0/R1 and affected paths;
[revision evidence/boundaries](research/cf04-current-step.md).
Recursive queue/dedup/LIMIT producers feed represented retained physical JOIN/
AggInfo/merge consumers without changing producer queue order. General recursive
composition is not implied.

`window.c` sqlite3WindowRewrite/sqlite3WindowCodeStep and `select.c` coroutine input
→ compileWindowSelectLowering with lifted sourceRow/rowid and grouped payload.
`select.c:8065ff,8394ff,8634ff` → `compileAggregateSelect` certifies the
physical GROUP sorter's `KeyInfo` and unchanged finalized column slots;
`compileWindowSelectLowering` matches the full rewritten key before feeding
surviving groups directly into the shared frame loop. `Yield` EOF targets the
usual flush. See `window-grouped-order-owner.test.mjs` (ordinal 16 and controls).
`parse.y:window` → `updateWindow` takes only the production's own PARTITION and
ORDER lists before inheritance; `groupResolvedWindows` consumes the bound graph.
`window.c:exprListAppendList` → `integerSortTarget` /
`copySortExpression` → generated `SorterInsert` key slots, not buffered peers.
`expr.c:sqlite3ExprIsInteger`, `sqlite3SkipCollateAndLikely`, and
`sqlite3ExprListCompare` map to copied-key eligibility and the enclosing prefix
check, using resolver `sameSortFlags`. `resolve.c:resolveOrderGroupBy` and
`resolveAlias` map to resolved result slots and `effectiveOrderTerm`; both
rewrite prefix checks and the outer window sorter consume that term.
`select.c:selectInnerLoop` / `pushOntoSorter` and `expr.c:sqlite3ExprCodeExprList`
map `iOrderByCol` to a copy from the projected slot in the retained sorter.
The full payload remains separate, with per-key collation and flags intact. See [A11](research/window-owner-reconciliation.md#a11-follow-up-on-g91)
for the final-coroutine delivery boundary and affected-path controls.
`select.c:sqlite3Select` (`IgnorableDistinct`) and `selectInnerLoop` map to
`compileWindowSelectLowering`'s EXISTS outer-clause omission and payload-free
ready-row delivery. `window.c:sqlite3WindowRewrite` still lifts EList terminals
and supplies keys/arguments for the initial compatible chain and reachable later
Window occurrences. The generated producer's WHERE planning excludes outer ORDER
requirements (`window.c` child sort construction). `selectInnerLoop:codeOffset` maps to the
pre-projection jump for direct non-DISTINCT rows, not a producer bypass.
See [destination controls](research/window-exists-destination.md).
Outer DISTINCT uses complete result Found/IdxInsert before ORDER/OFFSET/LIMIT;
not pre-window input dedup. [Original corpus](research/sqlf0003-window-distinct.md).
Direct and mixed physical/JSON Window input use the same owner:
[direct](research/direct-json-window/README.md),
[mixed](research/mixed-json-window/README.md).

`window.c:selectWindowRewriteExprCb` → `window-rewrite.ts`, `vdbe.ts`, `mem.ts`, packed private owners;
[`sqlf0005.test.mjs`](../test/select/sqlf0005.test.mjs) checks recursive terminal
projection through CASE/vector expressions; [finite source/caller evidence](research/sqlf0005-window-vector.md)
(O21/c58 independently accepted exact original three, no runtime change). The
caller-selected sourceRow policy (complete snapshots for AggInfo; module-only
for window physical-cursor Yield handoff) also applies to packed private owners. The physical
window input retains only rewritten terminals; ordinary AggInfo still receives
physical/module payload and independent row identity. The
json-mixed-rowid-red/metadata-generated-aggregate controls map that default;
window-rewrite tests map no-extra-copy and frame/lifecycle ownership.
`sqlite3WindowCodeInit`, `sqlite3WindowCodeStep`, `windowCacheFrame` retain
rewrite/init/step/cache responsibilities within represented paths.
[Caller correction and finite boundaries](research/card-s-i/window-owner-correction.md).

### Private record and Window state consumers

`window.c` frame scheduling → Window lowering retains pending input/end-peer and
independent current/start/end positions; EOF precedes inverse and deletion
precedes Next. RANGE comparison retains typed Mem int64/overflow, PRECEDING
precompare and BIGNULL-before-DESC. Cached frame/EXCLUDE scheduling remains
bounded, not native allocation/work parity; see the [guide](TRANSLATION.md#windows-and-private-storage)
and archived Window revision evidence. For the represented whole-partition
EXCLUDE drain, `window.c:1416,1840–1910,1920–1988,2029–2046` maps to
`wholePartitionExclusion`, `emitWholePartitionExcludedDrain` and the application
cursor branch of `windowFullScan` in `src/internal/vdbe.ts`. Retention lasts
through the ready-row handoff, including the final output; a separate cursor
scans the inclusive partition extent before each destructive finalization.
`window-whole-exclude-owner.test.mjs` observes the loop and resume edges;
`window-extrema-native.test.mjs` compares typed result delivery. For explicit
cumulative ROWS, `windowCodeOp` end movement and `windowReturnOneRow` normal/EOF
calls map to `explicitRowsPrefixLayer` and the bounded `windowFullScan` call:
seek the retained start, compare the current application rowid to the inclusive
output rowid before reading payload, then Final before ready/Yield.
`window-prefix-exclude-owner.test.mjs` distinguishes this from implicit
Step/Value/Delete. For the unpartitioned bounded `EXCLUDE CURRENT ROW` slice,
`window.c:2280–2359,2836–2870,2980–3140` maps the normal lookahead gate and EOF
flush to `emitScannedRowsReturn`, with the same `windowFullScan` application
contract and post-return start retirement. `window-first-nth-endpoint-owner.test.mjs`
checks both compiled sites; the compatible implicit endpoint route is separate.
Bounded ROWS `NO OTHERS` uses `explicitBoundedRowsLayer` and the same
`emitScannedRowsReturn`; ordered current-to-current GROUPS `NO OTHERS` closes
its interval in `emitExplicitCurrentGroup` and applies it for each peer
output, not once per peer group. Both use the `windowFullScan` rowid guard
before payload and Final before handoff. See `window-current-no-others-owner.test.mjs`
for the normal/flush and implicit control paths.

`window.c:2836–2869,3046–3116` fixed-end explicit ROWS suffix flush maps to
`emitExplicitSuffixDrain` (before insertion on rollover and at EOF). The
last insertion rowid fixes the end; CURRENT/PRECEDING advance the retained
start after a successor check and any offset delay. FOLLOWING uses the checked
rowid distance to select its moving start or empty tail; `windowFullScan`
finalizes both cases before handoff. Native `OP_ResetSorter` after the flush
maps to the shared `ClearEphemeral` at rollover and before producer EOF; the
aliases no longer retain frame rows when the caller continues. The implicit
suffix drains remain separate.

`window.c:2282–2358,2936–3107` maps explicit same-direction finite ROWS
schedules to `explicitFiniteRowsLayer` and `emitExplicitFiniteRows`:
first insertion, normal return, reversed empty return, rollover/EOF flush,
and schedule-specific retirement. Rowid distances encode the positional
countdowns; `windowFullScan` performs the inclusive application and Final
before handoff. The finite owner and native-capture tests compare these
paths with implicit schedules; the prefix-owner suite checks continuation
and cache release.

`vdbe.c` OP_MakeRecord affinity-before-size → `Mem.recordConversionBytes` and
MakeRecord scratch admission before mutation/encoding. The serialized snapshot
can outlive that scratch and overlap the source register and logical Insert copy;
see the [accounting observers](CONFORMANCE.md#makerecord-internal-accounting-observer).

`vdbe.c:5093ff` OP_SeekScan + OP_SeekGE maps to `IndexSeekPrefix` with
`seekScan` and the physical `IndexCursor.seekScan`. The
[indexed VM fixture](../test/storage/skipscan-seekscan-vdbe.test.mjs) observes
`Alpha` TEXT from `vdbe.c:1414ff` String8 at the positioned comparison in all
three database encodings, in addition to checking rows and seek counts.

Packed KeyInfo selects BLOBKEY storage. `vdbe.c` SeekGE/SeekLE and IdxGT/IdxLT
→ `IndexSeekPrefix` and `IndexPrefixEnd` over `PrivateKeyVmCursor`; `vdbeaux.c`
`sqlite3VdbeFindCompare` / `sqlite3VdbeRecordCompare` → `compareRecordKey` with
KeyInfo collation and prefix bias. The VM collation fixture tests `String8` TEXT
in all three encodings against same-input BINARY controls. `IdxInsert` with
`consumeRecord` refunds after awaited insert, including errors. `btree.c`
overflow acquire/copy/unref → private page borrowed-copy owner
with synchronous revocation checks, no exported raw buffer and no new await
inside a borrow. Logical reservations are not exact heap or native buffer-reuse
accounting. [Conversion evidence](research/card-m-conditional-conversion-admission.md),
[copy capability](research/card-s-i/private-blobkey-copy-capability.md).

## Functions and encoding

`func.c`, `date.c`, `vdbemem.c`, `utf.c` → shared scalar/aggregate and Mem owners.
LIKE/GLOB parse argument permutation is shared by all caller policies:
[pattern evidence](research/card-p-b-c-pattern-count-diagnosis.md).
Math wrapper valueNumericTypeCopy differs from generic affinity; binary log X
keeps its separate valueDouble branch. Host libm last-bit limits remain bounded.
Date step-entry environment/UTC/iJD and conditional Once are distinct owners:
[provider](research/card-q-a-a-provider-admission.md),
[corrections](research/card-q-a-b-provider-r1-r2.md).

### JSON semantic error ownership

`json.c` document parse/JSONB header/tag/span, lookup/edit/render and each/tree
cursors → shared JSON document/byte owners and VM Function/module lowering.
Document errors precede path coercion; only path C-string termination applies.
Lazy JsonTableColumn owns reached evaluation after WHERE/CASE/COALESCE/EXISTS,
including grouped rebinding/snapshots; static demand does not evaluate skipped
expressions. Parent bounds/depth and contextual insertion/lookup errors remain
separate. [Admission](research/card-r-b-scalar-admission.md),
[arrows](research/card-r-b-arrow.md), [merge-patch](research/card-r-b-mergepatch.md).
Pretty scanning uses consumed-position checkpoints and bounded chunked output,
not interruptible host allocation. Aggregate label conversion uses UTF8 first-zero
byte prefix, and NULL label/value admission and inverse accounting remain shared.
`json.c:4850–4884,5062` (`jsonArrayCompute`, `jsonObjectCompute`) →
`vdbe.ts:jsonAggregateDefinition` xValue/xFinal result subtype. The binary
array branch keys on context presence, not bytes after inverse.
`test/conformance/json-aggregate-subtype.test.mjs` covers live subtype reads,
context versus no context, exact payload controls and scalar consumers.
Historical missing root-parent evidence in this export is a limitation, not new
fidelity credit. JSON COLLATE UNMATCHED remains unresolved.

### Membership, callback and module ownership

`callback.c:sqlite3GetCollSeq` Parse.rc → NameResolutionError/compiler boundaries
retains primary1/extended257. Linked joined `compileWideSubquery` owns correlated
no-Once SRT_Set and packed probes; RIGHT downstream readiness remains joined
continuation-owned. For the positioned finite retained VALUES child, `resolve.c`
FROM `isCorrelated` and RHS `SF_Correlated` map to `retainedValuesRowPlan`
and the consumer flag; `lookupName` column demand and `whereexpr.c:exprSelectUsage`
map separately to `resolvedSourceColumnDemand` and `prereq`. `expr.c` correlated
RHS open and `select.c` coroutine/SRT_Set dispatch map to `compileWideSubquery`
and `compileResolvedTableProducer`. `wherecode.c:codeINTerm` consumes that Set
through `compileSelectedInRhs` on the indexed join path. For the single-column,
unsorted/nondistinct scalar consumer, `expr.c:sqlite3CodeSubselect` maps to the
same wide emitter (no Once, NULL initialization and scalar LIMIT normalization).
The linked coroutine executes in the enclosing builder;
`select.c:selectInnerLoop` OFFSET, SRT_Mem copy and LIMIT exit map to
`createSelectDelivery` and `emitSelectDestination`, not the unpublished
validation program. See `retained-values-correlation.test.mjs` for repeated
projected and selected Set and `retained-values-mem.test.mjs` for Mem timing.
[Error repair](research/card-m-packed-independent-review.md#joined-error-repair),
[right-nested controls](research/right-nested-in/README.md).

`json.c:jsonEachFilter` → JsonTableRewind passes root Mem unchanged; the cursor
admits the document before private value-text/NUL-root conversion. Hidden json
retains input, hidden root the lookup string. Parse.nTab → shared builder cursor
frontier for scan/ORDER/GROUP and interleaved coroutine occurrences. OP_Close →
scan close before sort and private sorter close on common return, including empty/
LIMIT exits. This ownership is not new nested-source admission.
[Root evidence](research/json-table-root/README.md),
`test/conformance/json-shared-cursor-owner.test.mjs`,
`test/value/json-producer-close.test.mjs`.

`vdbe.c` AggFinal/AggValue and vdbeapi.c result setters → shared callback result
publication converts TEXT to database encoding after callback error/cleanup and
checks converted bytes; non-TEXT/subtype survive. Raw BLOB byte identity is separate
from carried encoding used for SQL-to-TEXT conversion. [BLOB comparison](research/card-r-b-pretty-blob-encodings.md),
`test/conformance/callback-result-encoding.test.mjs`.
`func.c:minmaxStep`/`minMaxValueFinalize` → `vdbe.ts:extremaDefinition`:
argument, best and replacement/result are separately charged `Mem` owners until
the old best is released. The hooked callback result transfers ownership through
`FunctionContext.takeResult`; final clears the aggregate after copying, value does
not. `aggregate-group-lifecycle.test.mjs` isolates replacement and final-copy peaks.

## Metadata cursor identity (bounded consumers)

`pragma.c` table-valued declarations and pragma result production → immutable
schema metadata modules, shared MetadataFilter/Next and real per-occurrence BigInt
rowid (starting 1), separate from cid/seq. Hidden EQ omit retains other residuals;
value-text/NUL conversion and empty resident filenames/types remain observable.
Generic loops, linked scalar/EXISTS, covering, aggregate and Window sourceRow
consumers use their existing VM owners, not synthetic Btrees.
[Identity](research/card-e-n-pragma-red/IDENTITY.md),
[repair](research/card-e-n-pragma-red/REPAIR.md),
[view metadata](research/card-e-n-pragma-red/VIEW.md).

## Schema estimates, ordering and delivery integration

`prepare.c:sqlite3InitCallback → sqlite3Prepare → sqlite3RunParser` shares
connection limits with submitted SQL. `index.ts:schemaParseLimits` →
`schema.ts:loadSchemaGraph/parseDdl/parseTrigger` carries immutable limits through
all declaration parses before graph publication; the submitted-SQL work fallback
does not apply to catalog DDL. Source-free carriers do not initialize that cache.
Tests: `test/schema/r4-parser-limits.test.mjs` with pinned fixture recipe
`test/schema/r4-physical.py` ([scope/evidence](research/h-b-r4-schema-limits.md)),
and `test/conformance/expression-subquery-composition.test.mjs` for the distinction
between prepare rejection and per-step exhaustion in the correlated EXISTS caller.

`build.c` AffinityType/estimateTableWidth/estimateIndexWidth and analyze.c stat1
loading → schema.ts frozen numeric estimates/physical field widths → where-plan.ts
BigInt costs. Structural unknown-collation index metadata is separate from
executable KeyInfo; no fabricated width1 or whole-schema rejection. Transient
metadata freezes on publication. `where.c` bounded path recurrence separates
prior unsorted from total; selected full order count is consumed by production,
not re-proved in the VM. Complete outer IPK plus inner singleton/LEFT NullRow
and final ordered producer after singleton predecessors are bounded evidence,
not arbitrary fanout/partial-order certification.
[Order attribution](research/card-s-i/original225-residual-attribution.md),
[width closure and historical checkpoints](research/merge-provenance/g56-doc-layers.md).

Distributable build emits existing runtime/declarations without a new C algorithm.
`tools/package/build.mjs` and `tsconfig.build.json` → local package/browser
consumers; [package evidence](research/card-v-a-package-evidence.md),
[demo evidence](research/card-v-c-demo-evidence.md). Those artifact-bound checks
add no SQL compatibility credit.

## VM host delivery control boundary

VDBE work/continuation → VdbeHostAdmission and ExecutionTaskScheduler: immediate
first/reset task admission, later admission-start spacing, deterministic work and
control checks throughout resumed execution. Periodic timer/MessageChannel/task
cleanup is retained; finite tests do not prove fairness, hard wall-clock latency
or preemptible JS allocation. See [guide](TRANSLATION.md#vm-host-delivery) and the
complete revision-bound archived mapping for original controls.

The [joined WR controls](../test/conformance/without-rowid-joined.test.mjs)
separate `src/index.ts` prepare and `schema.ts` catalog parsing under connection
limits from `vdbe.ts` step work charging. Pinned `func.c:1343–1360` reads BLOB
bytes for HEX, so the no-abort TEXT control checks the database encoding before
exercising cancellation. `vdbe.c:1091,9377` and `vdbeapi.c:134` map to the
interrupt/error and reset lifecycle, not to an equivalence between native
progress callbacks and JS host deadlines or quotas.
