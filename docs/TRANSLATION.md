# SQLite-to-TypeScript translation guide

## Scalar expression targets and call context

Generated call reductions use decoded SQL names for lookup and diagnostics but
retain original token spelling for result labels. Scalar subquery-bearing binary
operators follow `exprComputeOperands`: guard a nullable first operand before
entering the other subquery, without changing logical operand order. Predicate
consumers still decide how the resulting NULL branches; null-equal and vector
comparisons retain separate lowering. Synthesized simple-CASE equality and
BETWEEN comparisons do not inherit `EP_Subquery` from their operands. A value
BETWEEN combines its two comparisons eagerly; predicate BETWEEN still follows
the consuming branch's polarity and NULL policy.

Inline `coalesce` and `ifnull` code each entered argument to one destination
and test it with `NotNull`. CAST codes its input to that destination and casts
in place; CASE writes the selected result there directly, including searched
CASE synthesized for `if`/`iif`. A borrowed register or an independently cached
`Once` value can require a Copy; a shared result is not the cached storage.
Scalar NEEDCOLL emits `CollSeq` immediately before Function/PureFunc, including
for BINARY. The call context reads that instruction; this does not change the
aggregate collation path or expand the scalar registry.

## Authority and current use

[SPEC](SPEC.md) owns product scope; [PLAN](PLAN.md) owns sequencing and the current
1.0/100s target. The engine is beyond first SELECT: represented joins, compounds,
aggregates, linked subqueries/views, CTEs, windows, ordinary/math/date-time/JSON
functions and selected WHERE/index routes execute through the public API. This
is neither arbitrary cross-feature admission nor whole-product acceptance.
In-scope unsupported branches remain temporary gaps, not new exclusions.

The source is SQLite 3.53.4, pinned by
[manifest](../reference/sqlite/manifest.json); C paths below are relative to
`reference/sqlite/sqlite-src-3530400/`. [Source map](SQLITE_SOURCE_MAP.md) navigates
C producers, TS consumers and tests. [API](api.md) defines public behavior;
[mutable audit](reviews/translation-fidelity-2026-09-14.md) is revision-qualified.
Read this core, the relevant subsystem, audit and mapped C before relevant work.
Trace initialization/reset, positioning before/after each operation,
empty/first/next/seek, destinations, and error/cleanup order through the actual
execution path. Repair semantic owners and their callers, not SQL spellings.
Preserve unsupported syntax sufficiently to reject it honestly.

Objects, BigInt, async I/O and browser-safe buffers adapt representation; they do
not authorize a parallel evaluator. Exceptional substitutions need a concrete
constraint, upstream comparison, preserved observables and source-based tests.
Missing native machinery alone is not a platform rationale. Planner/Reviewer own
technical decisions; scope or guarantee changes need the product owner.

This consolidation adds no compatibility credit. Complete four-layer inputs,
changed-range hashes and deltas are retained in
[merge provenance](research/merge-provenance/g56-doc-layers.md), including the
complete pre-consolidation guide, map, API, audit and conformance text. Earlier
card-u captures remain in [history](research/card-u-history/README.md).
Revision-bound counts, commands, hashes, failed runs and acceptance provenance
belong in these evidence destinations, not as competing current contracts.
Historical source/acceptance assertions remain attributed, not renewed by copying.

## Shared representations and ownership

- `sqlite3` maps to the connection and immutable database/schema/limits state;
  statements are its children. No runtime native engine, WASM, write execution,
  WAL recovery, host extensions or arbitrary external virtual modules are added.
- `Parse`, `Expr`, `Select`, `SrcList`, `NameContext` map to generated syntax,
  linked resolution and compilation state. Preserve expression identity, lexical
  depth, cursor/column identity, affinity and collation until their consumer.
- `Vdbe` programs are immutable; PC, registers, cursors, bindings and control
  state are mutable per statement. `Mem` distinguishes signed64 BigInt INTEGER,
  double REAL (including integral REAL), NULL, TEXT, BLOB, subtype and conversions.
  Public BLOB copies never expose internal mutable storage.
- `KeyInfo`/`UnpackedRecord` retain encoding, collation, direction and NULL flags.
  Host string/number comparison is not an SQL comparison replacement.
- Physical `Pager`/`MemPage`/`BtCursor` state is separate from statement-private
  sorter/ephemeral cursors and their execution-wide budgets.

## Connection, execution and cleanup

`main.c`, `prepare.c`, `vdbeapi.c`, `vdbeaux.c` map to `src/index.ts` and
`src/internal/vdbe.ts`. Fetch acquisition is a browser boundary adaptation:
complete decoded bytes enter existing immutable storage validation rather than a
new pager algorithm. Encoded Content-Length is not a decoded-size bound; hidden
Content-Encoding defers framing to Fetch, not decoded caps. Failure aborts owned
transport and cancels unread/locked bodies. Entry-relative deadline checks guard
admission, reads, assembly and publication, preserving the first control error.
[Acquisition source comparison and bounded evidence](research/acquisition-a12-a14.md).

`prepare()` validates finite nonnegative timeout, then abort before deadline at
entry, after parsing, through existing checkpoints and before publication,
including empty SQL. Lifecycle/admission misuse precedes option validation;
unpublished VM cleanup preserves the primary error. Synchronous parsing does not
yield for event-loop aborts. Empty SQL returns no statement and exact UTF-8-byte
tail offset. [Prepare evidence](research/a15-prepare-controls.md).

One connection rejects overlapping stateful operations while suspended; separate
connections may overlap. `step()` retains VM state across async suspension.
Reset clears execution/current row/private state but preserves bindings;
clearBindings nulls bindings; finalize is terminal. close rejects live children;
closeDeferred makes the connection zombie until its last child finalizes.
Failure retains its primary error and releases owned private state. Mem detaches
dynamic ownership before cleanup callbacks; reset/finalize complete releases and
state transitions before reporting the primary error, or first cleanup diagnostic
when there is no primary error. Cancellation,
deadline, work, row, result and private limits apply across physical, coroutine
and materialized producers; they do not establish native allocation/work parity.
The [joined WITHOUT ROWID controls](../test/conformance/without-rowid-joined.test.mjs)
assert catalog rejection at connection cap one separately from a prepared
statement's cap-one step, including latched error identity and reset/reuse.
Their no-abort HEX control uses native database-encoding bytes before testing
live cancellation and deadlines after selected joined access in all three
encodings. Native post-runtime progress controls are not TS quota equivalents.
The [finite materializer matrix](research/h-b-r4-materializer-matrix.md) separates
actual frame-buffer insertion cancellation from preabort/zero-cap admission
controls and records remaining family closure. Its finite family witnesses test the
existing owner paths (sorter, DISTINCT, GROUP, retained CTE and window), not
replacement runtime algorithms; selected-IN also checks balanced release on
saved-error reset and finalize.

Public bind creates owned Mem without MemLimits: there is **no configured binding
byte ceiling**. `maxResultBytes` is result-only. Synchronous encoding/copying
precedes step controls; invalid replacement conversion preserves the old binding,
unlike native unbind-before-conversion ordering. Native `bindText`/SetStr uses
SQLITE_LIMIT_LENGTH; native limit and replacement-error parity remain gaps.
[Binding adjudication](research/a21-binding-budget.md).

`columnBlob` copies resident TEXT/BLOB bytes; NULL stays null. Numeric conversion
uses a temporary Mem and existing UTF8 stringify, preserving row type/value.
SQL literal String8 conversion follows connection encoding per dispatch, rather
than self-modifying the immutable program. Quoted tokens stop at NUL; bound TEXT
may contain NUL. [Accessor evidence](research/a16-column-blob/README.md),
[literal producer evidence](research/utf16-literal/README.md).
The indexed SeekScan VM fixture supplies UTF-8 bytes through `String8` and
checks that the real positioned comparison consumes `Alpha` TEXT in the
connection encoding, including after reset and work-limit recovery.

## VM host delivery

VM-owned host admission separates real task delivery from per-unit deterministic
work/cancel/deadline checks. First/reset admission is immediate; later admissions
use admission-start spacing, including pending task time. Regressed/nonfinite
clocks admit conservatively. Timer/MessageChannel scheduling and finite timing
controls are not hard latency, fairness or interruptible-allocation guarantees.
JSON traversal, comparison, decoding and result-copy checkpoints must charge
actual consumed work, not merely aligned indices. Optional scheduling reductions
do not waive checks or owned-port cleanup. Details and historical controls remain
in the archived “VM host delivery” section and
[host-delivery mapping](SQLITE_SOURCE_MAP.md#schema-estimates-ordering-and-delivery-integration).
The harness checks endpoint source/generated membership/hash drift, not continuous
immutability or mutate-and-restore detection.
[Harness adjudication](research/g43-contract-ledger.md).

## Immutable storage and schema

`pager.c`, `btree.c`, `vdbeaux.c`, `vdbemem.c`, `utf.c` map to storage, btree,
record, Mem and UTF owners. Bounded immutable bytes replace dirty-page journals
and write locks, not read traversal algorithms. Table first/last and seek retain
page/cell ancestry; next/previous climb then descend only the adjacent path.
Forward table scans suspend at the current row; index seeks and movement also
follow selected ancestry. Row traversal and count reject reached empty or
wrong-kind children; empty leaf roots and page 1's virtual interior root stay
valid. Failed positioning clears the prior row and invalidates its borrow
accessors; close prevents reading even a cached rowid. The forward payload
iterator rechecks both owner and row generation on resumption, since unlike
SQLite’s synchronous payload read it can suspend between overflow pages.
Neither rule requires reading unrelated subtrees.
[Table movement correction and bounded evidence](research/card-d-d-table-movement.md).
The internal `countEntries(root, kind, control)` walk counts cells on table
leaves and on every index page. It takes the caller-selected physical root
and B-tree kind (including index-form primary storage). A disposable ancestry
stack follows each child including the final right edge; count neither moves
row cursors nor decodes payload or visits overflow. It validates shared page
geometry and rejects repeated pages, and checkpoints per page, child edge and
batch of at most 64 cell pointers. Only successful traversal returns a signed
64-bit `bigint`; this is not an integrity check of unread cell contents.

The aggregate SELECT compiler uses the resolved single physical source and
local AggInfo to admit exact `count(*)`. An eligible derived/CTE source with
an unused projection transfers its resolved physical source before coroutine
allocation; the child is validated even though its projection is not emitted.
For this single-source preparation path, a linked child's unbounded ORDER BY
is redundant when the parent has ORDER BY and neither resolved frame requires
input order. The resolver tracks order-sensitive aggregate ownership; bounded,
window, and explicit MATERIALIZED sources are not subject to this omission.
The original producer stays linked; only the effective child order used for
transfer changes. Materialized, bounded, still-ordered, distinct,
predicate-bearing and used-payload children are not admitted by this transfer.
Root selection starts at the table
or WITHOUT ROWID primary index and compares complete ordered indexes in schema
linkage order by strict row-width improvement. `NOT INDEXED` suppresses
alternatives; `INDEXED BY` is validated but does not force the Count root.
Only the chosen index demands KeyInfo. Exact VM Count uses a statement-owned
read descriptor instead of positioning a row cursor, publishes the integer
after traversal and control checks, and closes the descriptor before shared
result delivery. The ordinary aggregate path and shared LIMIT/OFFSET remain.

For the [paired Count control](../test/conformance/simple-count.test.mjs),
build the pinned oracle (`ORACLE_WORK_ROOT=… sh tools/oracle/build.sh`), then
compile its generated `sqlite3.c` as a shared library with `-fPIC -shared
-DSQLITE_DEBUG -DSQLITE_ENABLE_COLUMN_METADATA -DSQLITE_ENABLE_MATH_FUNCTIONS`
and `-lm`. In a fresh scratch directory, run `capture-simple-count.py` with
the normal oracle shared library (writes `native.json` and the images), then
with the DEBUG library and `--trace` (redirect stdout to `native-trace.txt`).
From the checkout run `SIMPLE_COUNT_ORACLE_DIR=… node --experimental-strip-types
--test test/conformance/simple-count.test.mjs`. No native dependency is shipped.
Validate pages, records and
overflow chains. Next/Prev invalidate demand records and rowid at EOF as well as
successful movement. OP_Column's terminal header consumption check applies when
the reached header ends; it does not eagerly parse unused fields. Generic record
unpacking retains its separate trailing-byte contract.
[Persistent primitive evidence](research/wr-matched-evidence.md#persistent-primitive-consolidation--author-decisions).
Prefix seeks retain boundary bias through equal interior separators: GE before,
LE after; fallback retains exactness and positioned movement, not eager unions.
[Seek evidence](research/card-s-f-or/verification.md#multi-page-prefix-seek-boundary-repair).

Schema loading parses immutable sqlite_schema into linked tables, columns,
indexes and views. Persisted declarations use the connection's immutable SQL-byte,
parser-depth, expression-depth and parser-work limits, including when an internal
catalog caller initializes the cache first. Failed construction publishes no graph;
source-free statements remain usable. [Bounded repair evidence](research/h-b-r4-schema-limits.md).
Logical declaration, physical ordinal, aggregate payload,
rowid and WITHOUT ROWID PK identity are separate. WR implicit declarations remain
load-local through root/link attachment, with raw and compacted PK terms sharing
column identity. Preserve corruptSchema context and error ordering.
[WR declaration controls](../test/schema/wr-declaration-README.md).
In a WR primary record, key terms precede non-key stored columns in declaration
order. VIRTUAL columns remain in the logical graph, not in the primary payload.
Schema initialization reads the `BTREE_FILE_FORMAT` cookie from the existing
immutable owner. As in `sqlite3CreateIndex`, formats below 4 mask DESC when
constructing index terms, before publishing any layout or comparator. Stored
SQL/grammar are not changed; explicit WR suffixes copy the effective PK direction.
Physical fields retain declared collation spelling separately from the folded
identity used for comparator lookup. A secondary suffix copies PK collations;
explicit indexes copy PK directions, while implicit UNIQUE suffixes are ASC.
Suffix deduplication matches column and collation against the declared secondary
key; the secondary-to-primary lookup instead reads each PK column from its
first physical occurrence in the secondary record, even if that occurrence uses
a different collation. The
primary KeyInfo supplies the comparison for that lookup.
WR secondary KeyInfo keeps uniqueness width separate from the full record
width. Implicit UNIQUE uses declaration nullability (including inline NOT NULL
after UNIQUE), not later PK promotion. Explicit UNIQUE sees the completed table.
A persistent secondary seek still compares its supplied prefix, including any
PK suffix fields in the bound.
Physical layout alone does not determine executable cursor demand: a covering
secondary scan need not open the primary, while a primary fetch does.
Before that choice, `resolvedSourceColumnDemand` collects linked SELECT and
retained VALUES references by matched source occurrence, including transitive
captures and rowid. This is the `resolve.c:814–833` `colUsed`/`rowidUsed` handoff
with exact ordinals instead of a fixed-width mask; lexical expression carriers
remain in the SELECT that resolved them. A captured field absent from the
selected index requires table positioning even when the containing projection
or predicate mentions it only inside a subquery.
Review97's caller findings apply to the historical layout-only input. In the
represented paired controls (UTF-8, UTF-16le and UTF-16be),
`SELECT a FROM wr INDEXED BY wr_c` returns INTEGER `1` without requiring primary
KeyInfo; `SELECT b FROM wr INDEXED BY wr_c` needs a primary fetch and fails at
prepare (SQLite code 1), with `LastMissing` taking precedence over
`FirstMissing`.
Omitting a VIRTUAL slot does not by itself enable VIRTUAL expression evaluation.
See the [layout control](../test/schema/wr-primary-layout.test.mjs).
Ordinary public main.sqlite_schema/sqlite_master SELECT uses physical root page1
and the same SELECT pipeline, not host graph introspection.

Generated STORED/VIRTUAL definitions resolve in SELF TABLE before publication
(`build.c:sqlite3EndTable`, `resolve.c:sqlite3ResolveSelfReference`). Binding selects
physical STORED layout or expands VIRTUAL dependencies with per-source BUSY/finally
ownership. NullRow and aggregate/saved-register phase precede expansion; covering
reads use logical index fields. In an ordinary single-source WITHOUT ROWID scan,
the producer identifies the primary reader by schema descriptor, not by whether
all logical values occur in its record. VIRTUAL evaluation uses that positioned
reader for SELF (including correlated reads); only stored dependencies request
primary slots. A joined non-OR primary loop can provide the same SELF contract
for its own FROM occurrence: selected seek/scan positions that cursor, and LEFT
synthetic entry nulls it before re-entering the body. Register-backed sources
still take precedence. At a selected secondary read site, bind a covered
logical column to the positioned reader even if another use requires the
primary. Covering admission is separate: an implicit WR UNIQUE index's
pre-conversion mask does not include subsequently appended PK fields. A
non-covering WR loop positions the primary by the full fetch map, not by
suffix identity. The bounded two-table RIGHT plan with a WR RHS (rowid or WR
LHS) can read indexed VIRTUAL from its matched secondary after canonical and
secondary NullRow guards. Fresh entry nulls that matched reader, uses a
separate scan for identity and primary positioning, and enters the shared body
without ON; the body then expands VIRTUAL from canonical SELF. The `dep_v`
controls check both positioned readers. The `dep` control ordered by `g.v`
with `g.s=40` chooses canonical primary supply in both phases; this is a
plan choice, not a guarantee of `NOT INDEXED`. In `whereLoopAddBtree`,
`NOT INDEXED` disconnects the real index list from the synthetic rowid
candidate. WITHOUT ROWID starts at the real primary and keeps the list;
`INDEXED BY` instead restricts the probe to the named index. Eligibility and
costing still decide among admitted candidates. The `generated` controls
separate ordered secondary covering, ordered secondary with exact primary
lookup, and canonical primary order. The fresh WHERE re-entry has no destination
SELECT or ORDER: copy the original RHS occurrence's resolved column demand,
including own ON uses but not its predicate. The WR secondary's full-scan
admission and missing-column cost do not decide whether the shared body can
read from it. Schema-wide `WHERE_IDX_ONLY` still participates in subset costing;
partial-predicate constants can clear missing-demand bits for a scan only after
separate eligibility proof. The cost walk follows the stored AND tree's right
branch and tests the immediate left for EQ/IS without descending a left AND;
implication checks both branches. Neither fact changes the physical fields or waives
canonical positioning before shared entry. Only the copied RHS singleton
requests this planner phase. Its resolved demand includes merged/star output
and correlated uses of that occurrence; the independent snapshot caller keeps
its all-column contract.
Case 5 binds residuals and full PK identity to each positioned secondary
where the slot exists. Primary positioning is separate. Ordinary and joined
SELECT translate emitted WR primary slots back through the physical fields
before looking them up in the agreed common secondary. Uncovered generated
inputs retain the primary slot. The common reader may guard VIRTUAL evaluation
before its dependencies are read: compatible arms position both readers, and
LEFT reentry nulls both. Mixed arms retain the primary guard and body payload.
The [fresh RIGHT Case 5 regression](../test/conformance/wr-fresh-right-or.test.mjs)
uses valid advanced-index images in all three encodings. REAL `2.5` and `3`
reach the secondary arm and the borrowed canonical reader even for covered
output. A NULL bind isolates the unchanged matched pass and the separate
primary arm. Adding `payload` changes the matched scan, not the fresh OR
ownership; only that projection reads the uncovered slot before sorting.
The earlier guard control still tests acquisition, not a successful hit.
STRICT validates PK before declared type; STRICT
ANY has BLOB affinity, unlike ordinary ANY. VIRTUAL reads use TypeCheck, not write
enforcement. Retained triggers do not authorize writes. Full walker/lazy-schema
and generic expression-index parity is unclaimed.
[Committed scope evidence](research/card-u-reconciliation/README.md#committed-functional-scope).
Generated REAL follow-up evidence remains candidate-qualified, not new MAIN credit.

Index self-reference follows StringToId → ResolveSelfReference → skip COLLATE →
column/expression classification. Only root STRING or immediate COLLATE operand
STRING becomes an identifier; NULL does not, boolean column names take precedence,
parenthesis wrappers are representation-only, nested COLLATE is retained. Unknown
columns are not dropped. [Index admission evidence](research/index-null-repair.md).

Selected persistent ordinary and joined scans separately enroll value supply
from physical expression fields and VIRTUAL definitions. The bound value
must match the source occurrence, resolved tree (including COLLATE), and
stored affinity class. An unmatched expression still computes normally, and
this enrollment never admits a seek. A possible null-extended row branches to
original expression evaluation with indexed lookup disabled. Resolver subtype
demand protects capable function arguments and follows the scalar SELECT's
attached result list (the terminal arm of a compound, not every arm). The
capability check uses lowered function identities (including `json_arrow`),
with independent input and result flags. Live JSONB array/object constructors
set subtype 74 just like their TEXT counterparts; a persisted slot or
serialized record does not carry the expression's subtype.

## Parsing, resolution and SELECT construction

The reviewed G55 checkpoint retains QNUMBER normalized token identity, refusal
of SELECT-bearing structural identity, resolver callback-local diagnostic and
aggregate/window permission boundaries, RHS-before-LHS IN name resolution,
nested aggregate ownership under scalar min/max, and native unsigned transient
name sequencing (Web Crypto supplies random bytes, not stable metadata).
Decoded ephemeral Column tests NullRow first and defaults only missing fields.
Packed IdxInsert borrows through awaited insertion; explicit last-use carrier
release is a bounded TS lifetime adaptation, not native register allocation.
String8 converts before packing; numeric-to-TEXT MakeRecord retains conversion
scratch through publication. Window RANGE validation precedes builtin frame
replacement; LIKE/GLOB size and ESCAPE validation precede NULL propagation.
[Source comparisons, exact tests and remaining limits](research/g55-vdbe-cleanup-reconciliation.md)
remain applicable; this synthesis adds no runtime acceptance.

Pinned Lemon productions, `resolve.c`, `select.c`, `expr.c` own semantic carriers
and lowering. LIMIT expr COMMA expr reverses only its two direct roles; nested
commas do not. Tokens are syntax/span owners, never a second evaluator. Linked
NameContexts preserve source occurrence, resolved aliases, transient names,
affinity/collation and provenance. Source scope resolves before scheduling.
Descriptor-owned lookup and shared SELECT entry/destination must be consumed by
the real callers, not exist beside manual evaluators.
[Finite SELECT seam matrix](research/card-t-a-select-seams.md).

Comparison collation separates `EP_Collate` from the optional selected sequence.
An explicit operand wins even when its walk ends without a sequence; only when
neither operand is explicit may a missing left sequence fall back to the right.
Within a flagged expression, follow one flagged child path, with CAST/unary plus,
vector field zero and deferred-affinity first argument handled by their own
rules. Saved values retain the flag and sequence independently. Scalar IN-list
membership uses the left sequence, although its list contributes flags to the
surrounding expression. IN(SELECT) compares against the prepared result fields;
a width-one scalar SELECT on the left does not inherit its projection collation.
Multi-field SELECT operands use their linked projection's affinity, explicit flag
and optional collation name, including for saved vector registers. A name is not
an acquired sequence: only the selected comparison or key consumer checks its
availability. Plain COLLATE value emission descends to the child, and Mem/Exists
SELECT destinations do not build IN comparison descriptors. A projected IN loop
supplies its own projected key and affinities to the Set producer.
Default BINARY at comparison consumption is distinct from an actual BINARY operand.
Simple CASE saves the base before any WHEN, using the same scalar/vector register
carrier as BETWEEN. Each WHEN compares through ordinary EQ using the original
field semantics; a false or NULL comparison skips its THEN. A linked WHEN SELECT
produces its row before field comparison, whereas a tuple WHEN can defer later
fields until needed. Only base/WHEN operands of simple CASE use vector width;
searched predicates, THEN and ELSE retain their scalar contracts. COLLATE and
unary plus are width one at dispatch and descend only when coded as scalar
values. Resolution links names first; the synthetic EQ selects its path by
saved left width. The compiler tracks immediate versus deferred constant
width diagnostics without moving executable code: an immediate error prevents
init coding, and scalar SELECT width errors do not replace an earlier error.
Vector comparison checks for a pending coding error before checking widths or
producing operands; this does not stop CASE from coding subsequent arms.
WHERE access analysis uses the same flag-first selection as expression emission;
commuted constraints keep original operand precedence, virtual BETWEEN bounds
use their own operand pairs, and vector IN(SELECT) slices use the two linked
field contexts. Scalar IN access uses the left sequence, independently of
IN(SELECT) set-key construction.

Empty `IN ()` / `NOT IN ()` is a Lemon construction action, not empty
subquery membership or a WHERE-only rewrite (`parse.y:1491ff`). The
semantic reduction drops a function-free operand before name resolution.
`EP_HasFunc` follows Expr children and ExprLists, not attached SELECTs;
COLLATE attaches a child without propagating that flag. With the flag set,
the reduction retains the operand under constant-first AND/OR so resolution
and aggregate enrollment still see it. Original children are kept separately
for source spans, result labels and syntax-time parameter slots. An enclosing
AND can consume a parse-time false flag from the empty list, an ordinary
INTEGER reduction or a constructed literal NULL test, producing INTEGER 0
rather than TRUEFALSE. At generated-reduction construction, `IS NOT DISTINCT
FROM` becomes `IS` and `IS DISTINCT FROM` becomes `IS NOT`, as in
`parse.y:1432–1446`. `sqlite3PExprIs` specializes a literal NULL RHS (including
parentheses) to a unary null test; `sqlite3PExprIsNull` may fold that test to
INTEGER after inspecting the left opcode through unary signs. CAST/COLLATE
wrappers and other genuine RHS expressions keep their own resolver and codegen
edges. The semantic reduction is shared by resolution, structural comparison,
WHERE planning and VDBE lowering; original syntax children still own source
spelling and spans. After resolution, value
and branch lowering share the symmetric `sqlite3ExprSimplifiedAndOr` selection:
ordinary unsigned int32 tokens, resolved TRUE/FALSE, and constructed truth
carry flags; signed, wide, dequoted QNUMBER and COLLATE value nodes do not
acquire those flags just because they lower to an equivalent value. Outer ON
masks the flags, without crossing attached SELECTs. Value lowering coerces
the selected operand through shared Mem Boolean logic (including NULL); if
neither operand is selected and one contains a subquery, the subquery-bearing
operand is scheduled second where possible and skipped only on a decisive
value. Ordinary unsimplified operands remain eager in projection. Branch
consumers preserve their own polarity and NULL policy. The physical single-table
WHERE compiler consumes the planner's `sqlite3WhereSplit` conjuncts even on a
full scan; it does not feed the original unsplit AND back to `ExprIfFalse`.
The linked derived aggregate consumer likewise rejects on individual WHERE
terms before its separate FILTER and accumulator work. The mixed physical/module
producer shares row binding across callers but compiles projection and sorter
keys as values, unlike its WHERE and ON predicates.
After LIMIT setup, the physical producer emits ordered, nonvirtual,
prerequisite-free deterministic WHERE base terms before cursor positioning.
False or NULL exits the producer, bypassing any sorter drain. This includes
execution-time parameters, not arbitrary volatile or attached SELECT terms,
and excludes ON-origin terms. The same term identity marks it coded for the
positioned residual and Case 5 factoring paths; it does not change rowid or
index constraint admission, arm-local residuals, or OR deduplication.
The ordinary single-table caller also admits a bounded `select.c`
`propagateConstants` case: raw-AND BINARY rowid equality with an integer literal
fixes other direct rowid comparison operands whose other side is pre-loop
eligible. The founding column remains a cursor operand for access planning;
the fixed use emits an integer with column affinity, not a literal replacement
in the comparison or a rewrite of projections. For a single ungrouped aggregate
with an eligible uncorrelated physical derived input, resolved substitution
places the child WHERE before the parent WHERE before collecting these facts
(`flattenSubquery`). Its physical input can also fix rowid occurrences inside
local deterministic WHERE terms. Prerequisite-free terms keep clause order:
this can reach a deterministic Function before a later guard, but an attached
SELECT does not become a pre-input term. Rejection and seek miss go to input
cleanup and aggregate finalization, not past the NULL aggregate result. FILTER
and accumulator values are unchanged. This does not implement general SELECT
flattening or retained-frame propagation. Separately, the retained INNER JOIN
consumer can supply a bounded `pushDownWhereTerms`/`substExpr` equivalent to an
unordered physical UNION ALL: a direct rowid output in every arm and an upper
comparison with a parameter, without producer WHERE, DISTINCT, LIMIT, or ORDER.
The original ON stays on the consumer. Each arm reads its key once after
rewind and evaluates the numeric-affinity comparison on each positioned row;
false/NULL exhausts that arm (`wherecode.c`, rowid inequality Case 3) before
projection and spool insertion. This uses the shared Mem comparison, not the
integer-only seek-key path. It does not flatten the JOIN into the arms or copy
arbitrary ON terms.
Resolver callbacks run before generic expression descent (`walker.c`,
`resolve.c`). Function lookup, arity and permission checks set a pending
prepare diagnostic before the explicit argument-list walk. Direct lookup may
replace it; an ordinary callback exits on the pending error. Explicit walks
retain their Abort/Prune boundaries, and parentheses add no semantic callback.
This does not change saved execution-error handling.

Result/GROUP classification controls permission to resolve an aggregate in
WHERE. The resolved result walk marks the owning NameContext, not every
SELECT whose syntax contains the call. A constant call in a scalar child
stays local. Aggregate args, aggregate ORDER BY and FILTER use the bindings
from their own expression walk, including linked child SELECTs. The nearest
NameContext whose SrcList binds a reference owns the call; nested-local
sources cannot match those enclosing source identities. With no such
reference the call stays local. This classifies scope, not whether the
linked child has a supported execution destination.
Permission does not enroll a WHERE call in AggInfo. Result/HAVING/ORDER
lowering binds enrolled calls to finalized registers, whereas a WHERE call
or copied result alias reaches scalar codegen without that binding. Report
`TK_AGG_FUNCTION` misuse only if codegen demands the unbound call. Local
aggregate input producers consume the same top-level WHERE split as physical
scans. An ordinary ungrouped aggregate with `INDEXED BY` uses the shared WHERE
positioning loop, even for one source: it reads the selected index and positions
the primary cursor before calling the accumulator. Finalization stays after the
loop. This does not change the separate simple `count(*)`, grouped, or retained
input paths. An unsplit OR can fold away a call, but an AND's later term is still
compiled even if a prior term rejects every row at runtime.

Empty membership is not an index IN term and cannot prove its
original operand non-NULL. Nonempty lists and SELECT RHS retain their lookup.

ORDER permission does not classify SELECT as aggregate. When dispatch uses a
linked lexical plan, it uses the resolver's result/GROUP snapshot, not the
completed aggregate-use map that also includes ORDER. The syntactic dispatch
fallback likewise excludes ORDER. In the single physical rowid-table producer,
the planner can publish whole-list satisfaction for a selected EQ/IS rowid
point seek with independent RHS and no index directive. This is separate from
matching physical ORDER columns. Key collation is still checked, even if the
sorter is eliminated. A surviving key uses ordinary expression demand: a folded
Boolean may not emit an aggregate call; a demanded unbound call fails prepare,
even with LIMIT 0. This proof does not generalize to cost estimates, ranges,
unique-index shortcuts or JOIN scheduling.

ORDER BY result substitution consumes the resolver's result-column map when
available. Where used without that map, the shared reduction classifier follows
`sqlite3ExprIsInteger(..., 0)` after stripping outer COLLATE.
A lowered INTEGER value does not establish ordinal identity: TRUEFALSE stays
an expression key, while a constructed INTEGER 0 is an out-of-range ordinal.
Mapped substitution preserves ORDER COLLATE. Ordinal identity is not a proof
that the chosen producer delivers the requested order. Specialized literal
routes intersect reduction identity with their existing lowered-literal gate
(peeling COLLATE only where the caller already did). The ordered UNION ALL
prefix probe sends only non-bigint-literal shapes to its legacy name or
structural match. That comparison distinguishes constructed TRUEFALSE from
an equal-valued INTEGER even inside larger expressions. A bare constructed
TRUEFALSE can match an identical TRUEFALSE result without becoming an ordinal.
This is not compound ORDER resolution and does not supply its native
unmatched-term diagnostic. In particular, the
repeated immutable view's insertion-order fill and duplicate readers do not
implement a consumer comparator before LIMIT/OFFSET. This gate does not fix
inherited bare/explicit ORDER behavior or the fallback view reader. See
`select-repeated-view-parent-builder.test.mjs` for route coverage, not parity.
Recursive queue keys are result
fields, not independent expressions; the bounded queue lookup does not yet
implement the full compound resolver's expression matching across arms. The
ordinary physical derived UNION ALL prefix keeps its literal-ordinal admission.
Within that route, restriction 17h compares each resolved EList slot in the
terminal arm against every prior arm using raw expression affinity. The eligible
flattened ORDER feeds the ordered ALL merge directly. Otherwise the child owns
its bound and either written arm order or its own compound merge key. The
merge takes the first available CollSeq from the prepared ELists, including
columns generated by star expansion; an uncollated literal supplies none. A separate
consumer sorter uses the projection's CollSeq after child delivery. See
`select-derived-compound-affinity.test.mjs` for row and finalized-program controls.

The function production attaches OVER before adding argument ORDER BY
(`parse.y:1306–1314`). Window DISTINCT is a construction error, not a
resolver check. Argument ORDER BY on a nonempty OVER call supersedes that
attachment error; FILTER without OVER remains an ordinary aggregate case.
Initial public prepare and saved-SQL reprepare both use that same reduction,
before selecting or lowering CTEs. Neither scans the SELECT for independent
DISTINCT and OVER descendants: they can belong to different calls. Reprepare
compiles before replacing the existing VDBE program on the same handle.

The generated WINDOW list reductions (`parse.y:1985–1998`) carry the first
member through unchanged. Each comma append chains against the preceding list
before linking, so a bad base or override fails before source resolution.
Window names retain token spelling, including quotes, like the native
`sqlite3DbStrNDup` carriers used by `windowFind`. The immutable predecessor
links preserve native lookup order; SELECT exposes
its own list in declaration order. No declaration expression prewalk runs for
ordinary SELECT (`resolve.c:2029ff`). As in `resolve.c:1333–1362`, successful
arguments gate `window.c:sqlite3WindowUpdate`: direct named OVER copies the
matched fields without following its base, whereas inline OVER chains against
the completed list. Both check effective RANGE before rejecting special
builtin FILTER or coercing the frame. PARTITION, ORDER and FILTER are separate
walks with the consuming function's permissions. A recorded update error does
not skip those calls: a direct name/function callback can replace it, while
an ordinary operator can abort its own walk before descending. This follows
native expression callbacks, not just Lemon signatures: affirmative LIKE-family
and PTR forms share the function callback with native argument order; NOT LIKE
and NOT IN preserve their outer NOT. The shared IS/IS NOT callback resolves a
bare RHS identifier under parentheses/COLLATE before ordinary descent, even
with no prior error (`resolve.c:1429–1484`, `walker.c:65–85`). A bound RHS leaf
is not looked up twice; an unbound TRUE/FALSE literal takes the TK_TRUTH left
walk, while an ordinary comparison still uses the default exit/child order.
Derived sources expose the transient Table's column names, not the result
aliases verbatim. `select.c:sqlite3ColumnsFromExprList` assigns `column<N>`
to a missing or ASCII case-insensitive TRUE/FALSE name before uniquifying it.
The resolver and compiler share that step for SELECT-derived sources and
CTE/view column lists; physical columns and standalone result aliases are
unchanged. A bare RHS can therefore take the literal fallback where a
physical column of the same spelling would bind.
ISNULL and IN(subquery) retain their explicit child visits. The
prior-argument-error branch still visits FILTER for a classified aggregate.
TS reuses immutable Lemon expressions instead of duplicating C ExprLists;
NameContext records successful Window occurrences and grouping consumes those
links after binding, without repeating update or validation. Failed resolution
still precedes Program/public handle creation. This does not extend runtime
Window or percentile admission.

`integer-literal.ts` translates util.c conversion statuses and expr.c codeInteger
negFlag. Hex SQL tokens carry signed64 bit identity, distinct from decimal overflow
or decimal-text CAST. Grouped probes propagate SQLite diagnostics rather than
masking them as unsupported. [Integer evidence](research/sqlf-0001-grouped.md),
[signed-hex evidence](research/signed-hex.md),
[WhereLevel emission evidence](research/where-level-g30.md).

`expression-compiler.ts` owns recursive expression bytecode emission: value
registers, predicate polarity/NULL policy, vector operands and absolute branch
targets. Producers supply their register allocator and parameter builder, and
retain linked SELECT destinations via a callback. Reduction lowering and
binding still belong to the enclosing compiler; the syntax adapter is consulted
only where the emitter already needs a reduction (including the finite scalar
fallback). `program.ts` is the type-only instruction and Program contract.
`select-union-all.ts` owns complete unordered `multiSelect` scheduling on
that builder: arm resolution and dispatch, local linked scan IDs, guarded
retained fill with independent readers, and common destination and stop
patching. For admitted unordered ordinary table aggregate ALL, `resolve.ts`
expands each arm right to left: bind FROM/index sources and process wildcards,
then walk the arm’s SELECT-bearing expressions before advancing to `pPrior`.
Expansion does not bind child column references. A separate right-to-left
resolution pass resolves LIMIT and arm expressions with immediate expanded
adjacent-width checks. It returns plans in publication order. The retained coroutine and bounded
Output consume those plans with live scan IDs and one set of compound bounds.
The accumulator finalizes and tests HAVING before OFFSET; a qualified offset
skip does not evaluate the result expressions. Retained transient compound sources
prepare the linked child before looking up the parent projection, even for unordered
arms and zero bounds. The table identity carries the first-arm exports, terminal
metadata plan and matched ORDER slots to admitted consumers; it is not proof of
physical scan eligibility. The ordinary physical Output adapter and the
single-compound FROM prefix keep their expanded-width and name checks, then
pass positioned arm emitters to the same TK_ALL walk. Output skips qualifying
unsorted, non-DISTINCT rows before projection; the unordered FROM prefix yields
to a shared consumer in the same builder. Ordered/flattened sorting keeps its
separate drain. `vdbe.ts` supplies compile-time per-arm adapters and caller
bindings (including positioned sources and saved AggInfo).
`select-ordered-union-all.ts` owns the finite ordered ALL producer: it isolates
and flattens arms, checks the identity ORDER prefix, and composes arm emission
and destination delivery on the live builder. It supplies arm dispatch to the
shared coroutine merge or emits the existing typed sorter and drain directly.
A caller-supplied builder keeps its enclosing continuation and finalization.
For linked physical ordered ALL, the merge passes each leaf's resolved ORDER
slots to the table producer. As in `select.c:multiSelectByMerge` and
`sqlite3Select`'s `sqlite3WhereIsOrdered` check, a one-row rowid seek can
satisfy that order with no sorter. Each arm still yields to the descending or
ascending merge as resolved; the merge ORDER is not a promise of sorter I/O
or asynchronous insertion. An expression key that the selected scan cannot
supply still needs order storage before that arm yields. The ordered scalar ALL
regression checks direct supply through DONE, zero-bound bypass, and suspension
inside a real TS insertion after reservation. The latter checks pending misuse,
cancellation, byte refunds, the saved error and reset/replay; it does not assert
a corresponding native async lifecycle.
Compound ORDER resolves outstanding terms against prepared written-index arms:
ordinal and alias matches need no expression probe; other terms bind only a
copy against the existing sources and result expressions. The physical derived
resolver retains the matched slots and written-index plans when literal sorter
admission declines. A prepared transient parent binds the first arm's exports
while descriptors still come from the terminal result. The ordinary prefix does
not emit aggregate arms: the bounded ordered aggregate owner consumes the same
prepared arms and delivers its sorted rows to the parent's coroutine. For mixed
prepared compounds, classify each written arm and send ordinary row loops and
aggregate accumulators to the common sorter, using the matched ORDER slot and
compound collation rather than matching again. The table and merge owners
still consume the single ORDER decision for all-ordinary compounds. An
unordered set coroutine below an alternative-collation sorter does not inherit
the parent's key.
Neither compound emitter imports the VM. `vdbe.ts` still hosts shared merge
mechanics, distinct scalar/set and narrow compound routes, per-arm lowering,
and statement execution.

Tuple widths survive resolution and lowering; scalar consumers remain width one.
BETWEEN and scalar simple CASE share saved-register semantics: evaluate the
base once, retain affinity and independent collation provenance, and copy the
saved value for each comparison. BETWEEN uses GE/LE under synthetic AND; simple
CASE uses ordinary EQ and rejects false or NULL before demanding the THEN.
A matching THEN skips all later WHENs and the ELSE. Predicate polarity/NULL
policy belongs to branch consumers, not a global boolean mode. CASE base and
result arms retain value boundaries. Explicit COLLATE encountered by the generic
predicate compiler also codes its child as a value, then lets the caller branch.
In contrast, WHERE clause construction splits top-level AND through COLLATE and
likelihood hints and removes wrappers from each term root before predicate coding.
This does not remove COLLATE nested inside an unsplit term. Splitting alone does
not determine execution order: pre-loop eligibility, source readiness, join
provenance and correlated SELECT usage are separate. A LEFT ON rejection goes
to the match loop without marking a match; a residual WHERE rejection also
applies to the null-extended row. A retained input cannot consume an access
bound or a fixed-column rewrite merely because its consumer sees the same
column name after positioning.
Resolved bare TRUE/FALSE retains keyword provenance after column lookup; IS tests
numeric truth rather than integer equality, including through RHS COLLATE wrappers
as in resolve.c TK_IS. Numeric literals, CAST and unary + remain ordinary operands.
Shared Not/Not plus IS lowering
preserves one left evaluation (a bounded OP_IsTrue representation adaptation).
[Physical CASE/boolean evidence](research/sqlf0006-physical.md).
[Vector and caller evidence](research/where-predicate-repair.md),
[row BETWEEN evidence](research/row-between-repair.md).

## WHERE, joins and physical indexes

`whereexpr.c`, `where.c`, `wherecode.c`, `whereInt.h` map to shared term analysis,
loop candidates/path solver and WhereLevel emission. Candidate generation,
ordered insertion and bounded path slots retain separate setup/run/output and
sorted/unsorted costs; lazy exploration closes suspended iterators on stop/error.
Planner accounting and represented cost selection do not imply complete C cost
parity. Necessary OR bounds compare the resolved operands produced by the parser;
WHERE does not repeat singleton-IN constancy or width decisions. Constructed and
resolved truth opcodes compare by exact retained spelling, after column binding
identity, not by truth value. Budget, truth state and coded term identities are invocation-owned. OR exploration
retains OK/DONE separately: ignored child DONE may leave OK with empty costs;
zero-arm failure may continue later parents, actual arm DONE stops discovery,
and publication DONE clears the caller set. Nested evidence must count outer
clause proposals, not visible SQL arms. Full recursive restoration is unproved.
Alias/ordinal ORDER resolution precedes immutable handoff. Expanded stars can
supply an exact live source/column identity from a direct result slot without
an expression reduction. A merged or computed slot is not that proof; even an
explicit FULL USING reference with a representative column use remains coalesced.
The resolver supplies the effective ORDER collation separately from slot identity;
an unavailable collation cannot become a BINARY proof. Only a complete selected-path
proof can remove sorting. Bounded consumed order proofs include a final ordered
producer after exact rowid-singleton
predecessors, and complete outer IPK order followed by an inner rowid singleton
or LEFT NullRow. Statistical nOut0 is not uniqueness. Partial proofs, arbitrary
fanout and the broader solver domain remain uncertified; no claim that every
such path is rejected. [Attribution](research/card-s-i/original225-residual-attribution.md).
Canonical NOTNULL carries one column-use identity; partial proof does not omit a
different conjunct. [OR/source decisions](research/card-s-f-or/verification.md).
The advanced-index controls count each reached surviving conjunct, not each
visited row: an earlier false or NULL branch may skip later tests. For rowid
access, `DeferredSeek` and persistent-index `Rowid` (SQLite `IdxRowid`) share
`CursorRecord.indexRowid`: read the complete selected index payload, then check
header size and the integer tail starting at the last header byte, and decode
from payload end. This is not a `Column` read and does not validate intervening
fields. Persistent read-only `OP_Column` instead uses `CursorRecord.column`:
serials 10 and 11 advance the header without consuming payload bytes and
produce NULL. Header and payload bounds and exact consumption at header end
still apply. Strict field consumers reject even a preceding reserved tag
already traversed by `Column`; storage decoders and comparison are unchanged.
Bounded varints replace C's padded reads. The read-only index cursor
already owns the selected position; moves and null-extension retire its cache,
and an absent index row yields NULL for `Rowid`. `DeferredSeek` saves the target
without moving; an uncovered `Column` materializes it via the rowid cursor's
`tablePosition`. Observe that operation,
not the `tableSeek` facade or the deferred opcode itself. Neither observation
establishes that a positioned index supplies a later expression value.
For ORDER BY, the selected rowid-table index may prove expression order by
resolved source occurrence and structural identity against its own physical
key field, with a separate effective collation check and consistent traversal
direction. A candidate's matching key is not a path proof. Ordinary SELECT
retains its prefix/IN guards; linked scalar SELECT accepts the complete proof
for a single unbounded persistent scan, preserving residual and first-row
delivery. Non-default NULL placement is proved on the first unfixed field
of an unbounded expression-index scan, with no equality prefix and with a
producer that can emit the two passes. The proof continues through any
requested physical suffix with exact identity, collation and common traversal
(including the actual rowid tail); incomplete matches retain the sort. Both
producers seek into the first partition and restart once at the edge of the
same cursor; the second pass
checks its NULL boundary before each row. Pass state initializes at the scan
entry, including linked re-entry. Other non-default shapes retain their sort.
A surviving sort is a separate SELECT payload boundary.
Non-rowid NOTNULL outside outer ON produces linked TERM_VNULL (`x > NULL`)
with parent dependencies and zero RHS prerequisites. Range callers suppress the
ordinary SQL-NULL guard for this virtual bound. Prefix emission uses Rewind/Last
for zero keys and falls through an already positioned prefix when all constraints
are skip columns; WhereEnd owns restart/exit patching.

Physical-ready INNER/CROSS sources position before dependent module argv/Filter.
`positionedSources` is not lexical membership. ON records match/hit before non-ON
WHERE; LEFT synthetic and unmatched RIGHT/FULL rows pass the same ready residual
body. Later-source dependencies, including nested scalar/EXISTS children, wait
for positioning. Levels left of a later RIGHT retain suppression. Ordinary
execution admission is distinct from selected planner access.

Fresh RHS predicate collection stops at the first virtual or scalar-slice term
unless it is the exact whole-row exception. It then skips unready and ON terms.
For represented equal-width tuple `=`/`IS` tuple, the private translation keeps
the disabled whole in its original slot (`WO_ROWVAL`) and appends independently
analyzed scalar WHERE slices. The copied singleton rebuilds its own slices.
Vector SELECT-IN fields are separate virtual constraints, not that exception. A
mixed comparison requires field references to one SELECT result range per
evaluation, not independent SELECTs. Pinned prepare traces confirm the revised
commutation order for ordinary OR-to-IN and first-ready automatic-index collation.
OR-derived terms are published during their original's reverse-analysis visit:
with tuple then OR, the derived IN precedes the slices; swapping the originals
puts the slices first. Both stop terms preserve the same copied originals.
Joined code generation matches selected predicates across analyses by original
conjunct occurrence and slice field, with ON ownership and readiness preserved.
Expression shape is not proof that a sibling predicate was tested. The joined
caller retains lexical parameter slots before either the seek or the residual
emits its variables, so physical selection order cannot change binding identity.

For `ON 0` with `(r.a,r.b) IS ('Alpha',1) AND r.b>0`, the reviewed base reaches
`wr_c` with canonical lookups, while the private singleton selects and positions
on the complete physical PK, matching native EXPLAIN's access shape. Typed rows
agree in all three encodings. After nulling the preceding readers, the copied singleton evaluates its eligible
pre-loop guards on each entry, before opening fresh selected readers or
positioning. False or NULL takes the singleton's empty tail. The borrowed RHS
reader is used without reopening or closing it, including when a fresh OR arm
positions on the canonical primary key. Secondary OR arms still acquire their
own reader. Earlier LIMIT exits do not activate the drain; matched ON and
membership remain separate.

Current `planWhereInvocation` admits one RIGHT barrier with at most three physical
rowid sources, or two physical tables with a WR RHS, without source USING. Other
RIGHT/FULL layouts return null path and zero candidates/paths from that invocation;
this is an optimization boundary, **not** a blanket execution prohibition.
Repeated rowid barriers and represented mixed USING/NATURAL execution retain
their independently qualified evidence. WR RIGHT/FULL uses complete typed physical
PK match keys and independent drain readers. Broader shapes, including WR-LHS
with a rowid RHS, retain fallback. RIGHT USING resets the earlier FULL coalesce
identity as pinned resolve.c does.

Selected rowid OR uses shared RowSetTest/Gosub/Return and full residual truth;
persistent WR OR uses typed PK dedup in represented ordinary/INNER/simple scalar
and safe LEFT consumers. Readiness/ON factoring restrictions do not exclude all
LEFT joins. Do not conflate local capacity/resource controls with exhaustive
optimizer/liveness acceptance. [WR finite matrix](research/card-s-i/acceptance-matrix.md).

### Joined literal IN on a selected ordinary index

For the represented `m_abc` join, `y.a=x.a` supplies the first equality
key and `y.b IN (1,3)` drives the second, with one composite seek per value.
A same-field `y.a IN (1,3)` remains residual on the `a=?` seek; it does not
supply another key. The [joined-IN companion](CONFORMANCE.md#joined-ordinary-index-in-companion)
checks the distinction against pinned native SQLite and a `NOT INDEXED` control.
This does not extend partial/expression-index admission or frozen case credit.

### Selected SELECT-IN LOOP

Selected scalar/vector SELECT-IN uses `where-in-producer.ts` and
`where-in-loop.ts` through `vdbe.ts:compileSelectedInRhs`. As in
`wherecode.c:removeUnindexableInClauseTerms`/`codeEqualityTerm`, project selected
fields before constructing KeyInfo or proving uniqueness; one positioned RHS
tuple supplies its mapped fields, each with a NULL skip, before LHS seek and
owning-level restart. Direction combines loop reversal and physical index DESC;
inside-out advance/exhaustion and LEFT IfNotOpen bypass remain caller-owned.

Uncorrelated RHS uses Once; correlated RHS rebuilds an ephemeral UNIQUE SRT_Set
without Once. Simple uncorrelated single-table projections can instead reuse
rowid/IPK or a compatible unique nonpartial index: scalar single-column or vector
exact-width distinct fields with matching affinity/collation. WHERE, compound,
DISTINCT, GROUP/HAVING, LIMIT, Window and derived RHS cannot use that direct-storage
shortcut; they do not thereby become globally admitted fallback shapes. The
fallback invokes the original resolved SELECT through the shared destination and
retains its own admission checks and parameter/binding ownership. Represented
ordinary, joined and recursive-OR equality consumers share this owner, not all
planner/caller combinations or residual-IN parity.
[Selected-IN evidence](research/selected-select-in-delivery.md).

### Automatic indexes and Bloom filters

Runtime callers exist: bounded physical INNER/LEFT automatic covering descriptors
and standalone persistent equality Bloom filters use Once/build, packed keys,
affinity, Filter/seek and shared covering Column/NullRow. CandidateOptions opt-in
and bounded caller enrollment remain explicit. Deeper-ready independent builds
can pull down; dependent sources stay local. Local outer/IN build eligibility is
not permission for grouped pull-down. Physical builds coexist with retained
producer readers through callable fill/independent reader ownership. Coroutine
conversion and generalized consumers remain incomplete. Native RIGHT match-set
Bloom is separate from standalone selection. [Admission evidence](research/where-autoindex-admission.md),
[executable boundaries](research/where-autoindex-boundary.md).

`OP_MustBeInt` applies NUMERIC affinity to the owning Mem, then tests INTEGER.
Losslessly integral REAL/numeric TEXT, including whitespace/decimal/exponent,
are admitted; REAL signed64 endpoints are excluded by IntegerAffinity. Nonzero P2
is no-match; zero is datatype mismatch. This is not a standalone text parser,
scalar LIMIT normalization or WindowCheck. Relocation preserves zero sentinel.
The direct VM fixture uses the producer's UTF-8 byte `String8` carrier so numeric
TEXT reaches this conversion in each database encoding. It checks both the
no-match branch and mismatch/error identity; NULL and BLOB remain separate inputs.

### Optional STAT4 loading and selectivity consumers

Index-owned optional raw samples/counts feed represented scalar literal equality,
IS/NULL, known prefixes, literal-list IN and ordinary ranges. Connection-owned
reservations include metadata/Mem and conservative extraction high-water capacity;
release all slots on failure. Reprepare uses low-slot/shared-high masks and
preserves bindings on failure/reset. Shared lazy record decoding and builder-local
sample counting feed bounded skipscan; no generic eager sample evaluator.
Vectors/function/subquery probes and broader estimation remain gaps.
[Consumer evidence boundary](research/merge-provenance/g56-doc-layers.md) preserves attributed text only: the former `card-s-h/CONSUMER_SKIPRANGE.md` target is absent from the exact export and has not been independently revalidated here.
[skipscan coverage](research/card-s-g/COVERAGE.md#current-bounded-contract-and-review).

### Bounded LIKE/GLOB prefix ranges

Standalone selected rowid indexes admit infix literal/bound TEXT prefix pairs on
first field or after scalar equality. isLikeOrGlob byte scanning, escape/successor,
numeric safety and collation gates feed shared costs/path selection. Database-
encoded String8 TEXT/BLOB passes rebuild equality keys; NULL/exhaustion follows
shared WhereEnd/repeat ownership. Residual LIKE/GLOB stays on both passes, unlike
native conditional disableTerm: extra scalar work, not a platform necessity or
native work parity. Joined/IN/skipscan/WR and STAT4 prefix estimates remain
optimization gaps. Native-FIRST controls are in
`test/conformance/like-prefix-*.test.mjs` and their pinned receipts.

## ORDER, DISTINCT, compounds and VALUES

`select.c:selectInnerLoop`, `pushOntoSorter`, `generateSortTail`,
`computeLimitRegisters`, `multiSelect`, `multiSelectByMerge` own delivery.

`select-bounds.ts` emits the local SELECT count, zero guard, OFFSET validation,
combined count and separate sorter capacity. Its Mem/Exists path emits the
`expr.c` numeric `X<>0` guard; Set uses the raw count. The binding in `vdbe.ts`
supplies the caller's register allocator, instruction buffer and expression
codegen, retaining parameter numbering and any nested SELECT compiler. Physical,
retained, aggregate, recursive, compound and scalar producers place the block,
choose shared/prepared counters or local emission, and patch the zero target.
Direct scalar-guard callers still supply their own default and OFFSET plumbing.
The VM still performs integer admission, overflow-to-unlimited capacity and
branch/counter execution. Literal LIMIT still uses the translated
`MustBeInt`/`IfNot` sequence rather than SQLite's literal fast path.

`select-delivery.ts:createSelectDelivery` emits positioned multi-source SELECT
row delivery on `SelectProgramBuilder` and the caller's shared
`emitSelectDestination` callback (no new runtime cycle through the public
error class). The `compileInnerTableSelect` caller positions rows, builds sort
keys, owns cursor setup, picks local/shared/prepared bounds, and supplies WHERE's
continuation and compound stop sites. `select-projection.ts` emits the positioned
result range and selected-source snapshots using caller-bound column locations,
expression compilation, and the same allocation state. It owns direct
Rowid/Column (including defaults and separate REAL affinity), merged-column
branches and expression fallback. The caller still selects which sources and
fields to snapshot and when to consume the row. Unsorted ALL can skip projection
on OFFSET; DISTINCT rejects duplicates into the caller's actual WHERE advance.
Sorted delivery inserts without publishing, checks OFFSET before reloading the
payload, and advances with `SorterNext`. Inline local stops are reported for RIGHT
interior validation; deferred compound stops are patched by the enclosing
producer. The caller places the producer exit before its own cleanup or Halt.

`select-physical-delivery.ts` owns ordinary physical scan-row emission and drain.
`compileTableSelectProducer` still owns setup, bounds, residual tests and the
zero-target fixup, supplies projection and destination emission, and places WHERE
advance and covering rewrites between `emitPhysicalScanRow` and
`emitPhysicalSortTail`. The row phase can reserve an `admittedSlot` before
payload-only work. The drain skips OFFSET before `SorterData`; empty, zero,
LIMIT and exhausted exits converge on local sorter close. Cancellation uses VM
error cleanup. Keep the two delivery protocols distinct.

Sorter/ephemeral keys retain full typed comparison and payload; DISTINCT is
NULL/numeric-equal set membership. ORDER resolves aliases/ordinals and structural
or admitted source expressions with complete collation/direction/NULL flags.
Equal complete ORDER keys have no public deterministic tie-order promise.
For ordinary scalar derived SELECTs, expansion supplies transient names and
column descriptors before resolving producer ORDER. The legacy flatten and
retained LIMIT callers transfer the prepared key without interpreting the
ordinal or rechecking aliases in the consumer. The single-source scalar sorter
uses the resolver's result slot or bound source column; a same-named consumer
alias cannot capture a transferred key. Before either legacy caller removes
the transient source, the resolver binds consumer uses with that source still
in its NameContext. Substitution transfers the selected slot by occurrence,
including expanded and explicit direct columns across child SELECTs. When a
producer slot is a computed expression, its resolved column leaves retain their
producer occurrence when copied; the child scope does not resolve them anew. A matching
qualifier alone does not stop lookup; only a matching column or an ambiguity
stops the outward walk. A bounded source with OFFSET is retained, not opened
as a persistent table. The legacy retained
sorter carries the saved predicate's resolved producer fields alongside the
projection. After OFFSET, nested correlation reads those drain registers;
the filter does not feed the sorter or change its bound. The positioned scan
uses the same resolved references but keeps its own cursor and LIMIT edges.
For ordinary physical SELECT, prepare the prospective ORDER comparator even
on complete rowid/index order proofs. Those proofs cancel cursor demand; a
demanded cursor opens before LIMIT and access positioning. When the ordinary
producer fills a retained result table for a mixed-module aggregate, it opens
that insertion-order table after the demanded sorter (or proof elision), but
before LIMIT. Ordinary derived flattening and immutable-view substitution carry
the same pending open through to that phase. Ordinary flattening selects a
resolved FROM ordinal before transfer. For the represented later LEFT operand,
unused child ORDER may be removed after binding; the splice replaces only that
operand and preserves its incoming ON and null-extension. The child LIMIT
control retains its producer. When a non-CTE materialized child publishes a
live row estimate, the enclosing WHERE uses it for both scan and automatic-index
costs on that resolved occurrence. This neither changes retention nor supplies
an estimate for producer paths that do not publish one. A separate retained
child producer still receives an already-open destination. Retained payload remains eager.
A false pre-scan guard reaches the empty sort tail; zero LIMIT exits without
the scan or tail. In mixed JSON RIGHT/FULL, lexical CTE expansion preserves
ordinary derived producers by FROM ordinal. Binding and installation walk the
same ordered producer list, applying CTE naming and reuse only at CTE items.
Multiple uses retain separate readers of shared CTE storage. An unspliced FROM operand has
no pager root. Its resolved export keeps the same reader through matching,
NULL extension and the unmatched scan. The shared WHERE producer calls its
fill at positioning; AggInfo requests that scan after its LIMIT gate. This
uses the retained SELECT path rather than approximating post-resolution
flattening by rewriting names or discarding a USING export.
For a local LIMIT and eligible non-DISTINCT destination, compute ORDER values
(including result-owned keys) before testing admission. A losing key skips
result-only expressions; an admitted row still loads them even if later
discarded by OFFSET. OFFSET precedes payload reload in the drain.

For ordered ordinary physical scalar Mem, linked and width-adapted callers
share scalar preparation and this producer's ORDER phase. Open the demanded
sorter before the normalized scalar bounds and scan; a complete order proof
needs no sorter. Only a demanded physical sorter stores decoded ORDER record
fields: they have SQLite serial-value types and no live Mem subtype. Selected
index traversal bypasses that record boundary, including the supported
single-loop NULL partition when the full selected proof also covers any ORDER
suffix. Terminal-only UNION ALL binds ORDER result slots and comparators at
its physical coroutine leaves before access selection, with separate copies
of the merge capacity; a singleton peer has no sort demand. A bounded sorted
physical coroutine arm evaluates ORDER keys before admitting its remaining
payload. Mem retains eager insertion payload, not Output's key-only admission,
and skips OFFSET records before reloading payload. Ordinary physical
Exists resolves ORDER and result expressions, but drops runtime ORDER, DISTINCT
and projection demand, applying OFFSET to eligible scan rows. Inline scalar
completion releases its own scan and sort slots and clears rowid OR RowSet
registers before the caller continues. The unmatched RIGHT drain contributes
its distinct acquisitions to that same exit: the shared continuation can stop
without returning to the drain loop. In the ordinary rowid witness, the
matched-side traversal and the fresh drain seek use separate reader slots even
when they select the same secondary root. Both slots close at scalar completion,
including at exhaustion; the RHS table slot is borrowed by the drain and
closed once by its scalar owner. Statement halt/reset/error cleanup still handles
interrupted execution. Local completion does not close enclosing, positioned,
retained or Once-cached access state.

Unlike SQLite's bounded ephemeral B-tree versus unbounded sorter, the ordinary
physical path shares a typed, in-memory sorter for both. Its bounded mode
compares the candidate to the worst retained entry with the same ORDER flags
and insertion-sequence tie break; it retains at most LIMIT+OFFSET entries
and commits replacement atomically after payload evaluation. This preserves
the admission/positioning boundary without temporary file I/O in the browser;
it does not duplicate native record packing, allocation, spill or work costs.
For implicit aggregates, build prospective output ORDER KeyInfo and initialize
its cursor before the local LIMIT gate. A local LIMIT (including scalar Mem's
implicit limit) uses the typed ephemeral index; unbounded output uses the sorter.
Finalization then delivers directly without evaluating an ORDER value or
inserting/draining a key. Exists removes ORDER before prospective setup; that
is distinct from dropping key demand after setup. The scalar retained-source
aggregate uses the same prospective setup for its consumer, separate from the
producer’s own ORDER/LIMIT and from the destination Set. The local gate
normalizes explicit LIMIT for Mem/Exists before admitting OFFSET, regardless
of ORDER. Set retains row-count admission; caller-owned gates are reused.

The physical single-table compound path dispatches the linked compound before
lowering AggInfo. The public and retained paths share linked name resolution:
root LIMIT/OFFSET bind in the terminal arm before its EList, followed by prior
arms with adjacent width checks and then compound ORDER slot binding. Each
grouped arm runs its own GROUP/HAVING and delivers finalized results to the
merge arm sorter, or to the shared destination for unordered ALL. Sequential
ALL and a mixed set/ALL tail use the same positioned delivery for ordinary arms:
WHERE (or grouped HAVING) first, OFFSET before a non-DISTINCT projection,
and LIMIT debit after publication. DISTINCT still projects before its offset
check. Merge ORDER slots and bounds belong to the compound; the enclosing
GROUP still owns equality and
independently decides whether it needs an output sort. See the
[SELECT source map](SQLITE_SOURCE_MAP.md) and `derived-order-limit-aggregate.test.mjs`.

For ordinary single-source physical compounds, linked preparation expands
sources before binding right to left, checking each bound EList against
`pNext`. Bounded ALL and plain, bounded, and ordered set admission inspect
the written-index plans without rebinding. Ordered ALL merge uses the same
plans for projection metadata and merge keys, assigning live reader cursors
at leaf emission; mixed grouped ALL uses them before shared publication and
arm-local aggregate lowering. If the ordered ALL identity-prefix probe declines,
table admission reuses the already bound ELists. ORDER matching stays with its
lowering owner; this does not change the merge/sorter admission split.
LIMIT 0 does not bypass preparation, and parameter slots and written emission
remain independent of bind order. See `compound-output-resolution.test.mjs`.

The ordinary physical UNION ALL derived-FROM prefix uses the same adjacent
arm walk in `resolve.ts`. Expansion visits the whole child before binding;
`resolveSelectStep` resolves the terminal bounds and arms right-to-left, with
an immediate expanded-width check against `pNext`, then binds compound ORDER.
Only then does the parent bind its projection against leftmost exports. The
terminal plan still supplies descriptors. Plans are indexed in written order:
name-walk direction changes neither parameter slots nor the coroutine/sorter
execution schedule. The retained physical/zero-source UNION ALL coroutine
also consumes these linked ELists: exposed names come from the first arm,
lineage from the terminal arm, and live scan cursors from the delivery builder.
See `compound-derived-resolution.test.mjs` and
`compound-output-resolution.test.mjs`.

The enclosing physical expression caller delegates aggregate Exists to the
linked SELECT destination, just as for Mem. WHERE positions input rows; the
implicit group still finalizes on empty input. HAVING and output OFFSET admit
the finalized row before Exists publishes true. Nested cursor IDs are reserved
in the parent but the child opens its scan after its gate. For a single retained
limited FROM producer feeding an implicit aggregate, the same linked path also
serves Set and Exists. Set projects the admitted aggregate into membership
storage and probes with ordinary affinity and NULL rules. Resolved ORDER can
make the SELECT correlated without a runtime read of its outer keys: only local
ORDER columns can enroll as bare accumulator cells for Set/Mem. Exists drops
output ORDER before AggInfo analysis, not before name resolution. This is not
general admission of derived, grouped or compound expression subqueries.

LIMIT/OFFSET use VM registers. LIMIT coercion first; zero skips OFFSET coercion
and producers, negative LIMIT is unlimited, negative OFFSET zero. Scalar/EXISTS
normalize SELECT-owned FIRST semantics separately. Positive ordered retention
is LIMIT+OFFSET. [LIMIT source adjudication](research/card-u-rule-correction/README.md).
Compound expanded stars validate actual widths before emission. ORDER matching
retains resolved cursor/column identity through wrapped expressions, not stripped
qualifier text. [G44 evidence](research/g44-compound-evidence.md).

Ordinary retained table parents evaluate their complete resolved EList through
positioned source rows, including direct projections; output-name indices are
not an expression representation. Scalar retained FROM consumers preserve the
linked plan/outer binding through FIRST/LIMIT, offset and coroutine production.
Child physical loops use the shared cursor frontier, never an independent cursor
zero that could rewind a suspended enclosing reader (select.c tags0482/0488;
expr.c sqlite3CodeSubselect). Ordinary single-table retained LIMIT sources now
compose parent WHERE, complete EList and multi-term ORDER through the existing
positioned SELECT consumer before legacy flattening/admission. Child first/next,
parent filtering, sorter drain and LIMIT/OFFSET remain separate owning phases;
no WHERE planner or VM opcode implementation is replaced. Non-result ORDER
expressions use the same positioned linked subquery emitter as predicates and
projection (select.c pushOntoSorter/expr.c sqlite3CodeSubselect), including physical
callers; raw source-free scalar fallback is not a correlated row binding.
Other specialized
admission boundaries remain. CF05 controls:
`test/select/retained-parent-expression.test.mjs`.

VALUES retains and validates every row even when scalar/EXISTS stops early.
For linked expression producers, the `insert.c` eligibility gates partition the
rows into coroutine spans and fallback rows. At compound linkage, `parse.y`
wraps a right arm with an internal prior chain in a generated FROM SELECT.
Its column derives affinity from the inner prepared terms and CollSeq from
its leftmost term; it does not export an explicit COLLATE operand. A sole
coroutine publishes its seed-column semantics, while a standalone terminal
fallback row contributes its raw EList. Every row still executes with its own
expressions and bindings.
Scalar execution takes the first accepted row; declared type and origin are a
separate metadata path. Ordinary Exists can skip projection, but a prepared
VALUES coroutine evaluates the row it yields before Exists can stop.
[Linked VALUES evidence](research/linked-values.md).

Represented single-source full-row table arms retain WHERE/projection and shared
destinations. Unordered ALL scans sequentially; ordered and unordered non-ALL
full-row table arms use per-arm sorters and same-VM A/B merge. EXCEPT/INTERSECT
empty A does not evaluate B; UNION/ALL positions B. Maximal identical UNION/ALL
suffixes split as upstream; only ALL copies independent LIMIT+OFFSET capacities.
Mixed operators stay left-associated; membership is not truncated. Bounded
retained JOIN/recursive arms retain their own admission, not arbitrary composition.
[Full-row merge evidence](research/card-j-d-b-a-c-filtered/MERGE.md),
[JOIN contracts](research/join-retained-compound-contracts-evidence.md),
[expanded widths](research/compound-expanded-width-evidence.md).

### Aggregate expression IN ownership

Aggregate output IN now passes its linked RHS plan and finalized AggInfo binding
to `compileWideSubquery`, the shared SELECT/Set owner, rather than emitting a
second physical scan in `compileAggregateSubquery`. This follows expr.c's
sqlite3CodeRhsOfIN → sqlite3Select/SRT_Set edge. Comparison affinity and binary
collation belong to the shared descriptors; correlated OpenEphemeral/rebuild
remains inside each invocation, uncorrelated initialization inside Once. Packed
InSet's empty-first/probe/nullable fallback remains a representation adaptation,
not a new evaluator or nullable-cache repair. See [finite source and behavioral
evidence](research/aggregate-in-owner.md). This does not close the unidentified
historical correlated-IN witness or the specialized SELECT owner backlog.

### Physical DISTINCT IN admission

Ordinary physical projection and linked nested/retained callers now send finite
unordered single-arm DISTINCT IN to the same compileWideSubquery → SELECT/Set
owner as non-DISTINCT IN. DISTINCT blocks direct-index optimization, not generic
SRT_Set production. The producer retains DISTINCT equality before OFFSET/LIMIT
and final comparison-affinity insertion; correlation retains rebuild versus Once.
Only the two displaced IN admission exclusions are removed. Finite single-arm
nonaggregate physical scalar DISTINCT, ordered or unordered, now also uses shared
SELECT/Mem preparation, including finalized grouped callers. Ordered production
uses DISTINCT membership before sorter insertion, then drain/OFFSET before Mem
publication; projection storage remains separate from initialized NULL.
Compound/derived residual preparation stays live.
[Mem contract and residual map](research/physical-distinct-mem-owner.md).
[IN caller/source/evidence map](research/physical-distinct-in-owner.md).

### Surviving finite materialization adaptation

The source-free scalar Mem homogeneous ordered ALL/UNION/EXCEPT/INTERSECT callers and
unordered homogeneous non-ALL callers now use the existing same-VM
per-arm coroutine merge (including VALUES arms), with scalar LIMIT/OFFSET and
enclosing expression binding. Its former global eager sorter is bypassed for
this admitted branch; non-ALL without ORDER BY uses the merge owner's synthetic
ascending key, matching select.c multiSelect. Homogeneous source-free non-ALL
Exists callers also use this owner: explicit ORDER is discarded before synthetic
set ordering, false initialization/normalized LIMIT stays caller-owned, and shared
Exists output sets true. Source-free ALL/VALUES Exists drops ORDER before branch
selection and streams sequentially into the shared Exists destination, with false
initialization inside Once and scalar-normalized LIMIT/OFFSET; skipped rows do not
evaluate unused projections. Homogeneous source-free non-ALL and ordered ALL IN callers now compose
this producer into the shared Set destination: full RHS LIMIT/OFFSET, comparison affinity and binary-comparison KeyInfo from the prepared RHS output
(rightmost arm unless ORDER COLLATE conversion produces transient columns), Once before final set initialization, and
existing NULL/empty/three-valued InSet lookup. Unlike Exists, Set retains explicit
ORDER (including selection by LIMIT). The final typed RHS set is legitimate storage.
Unordered ALL/VALUES IN also keeps final Set initialization and sequential production
inside the same Once (omitted for correlated callers), using the prepared rightmost
RHS descriptor for comparison affinity and binary collation and shared Set affinity
insertion. It does not sort or force unordered ALL through merge. Physical-table
projection callers of source-free compound IN and nested resolved callers of
plain VALUES IN use the same linked SRT_Set owner. For nested VALUES IN, each
resolved row EList receives the positioned enclosing bindings; the enclosing
scalar Mem first-row limit does not limit Set production. The shared Set
consumer uses the linked prepared field: coroutine and wrapped VALUES outputs
carry implicit column CollSeq, while an unwrapped raw fallback keeps its EList
semantics. A single retained, source-free finite VALUES FROM producer can feed
ordinary Output or an IN RHS through the common positioned EList. Unordered ALL
streams written rows; ORDER uses the shared keyed merge and applies child
LIMIT/OFFSET before the parent sees a row. UNION removes duplicate result keys
before child delivery, not by inserting every candidate into the parent's Set.
A different explicit ORDER collation sorts surviving rows without changing
UNION identity. The positioned EList can compute a parent projection or feed
the shared IN Set; it is not a list of copied columns or a scalar first-row
destination. The linked transient field determines affinity independently of
the coroutine payload. Normal producer exit and an early consumer exit both
release private sorter cursors without requiring another pull. Only this
positioned FROM source can use the multi-column or multi-term ordered UNION
extension; the ordinary scalar compound prepare fence remains in place for
standalone output and direct expression destinations.
The shared WHERE invocation evaluates eligible deterministic, local-source-free
base terms before the first retained pull or fill. False or NULL takes the
empty-input tail, leaving the Set probe or next compound arm to its caller.
Row-dependent terms still require a positioned row; this does not prune compile-time
validation of the child or change LIMIT/OFFSET ownership. The retained FROM
expansion takes its export names from the leftmost generated VALUES projection:
a raw qualified identifier exports its final component; a packed VALUES span
exports ordinal names. Neither lookup nor the public result label supplies those
names. The linked resolver checks packed VALUES arity, then resolves the terminal
bound in an empty context and binds ELists right-to-left with adjacent width
checks. For a FROM child of an expression SELECT, the child sees the enclosing
NameContext, not the containing SELECT's local sources (`resolve.c:1940–1964`).
The ordinary FROM descriptor walk uses the same enclosing frame for retained and
flattened sources. The linked retained physical producer carries its prepared
columns into emission and uses the caller's positioned outer binding; a correlated
fill must not use the uncorrelated `Once` guard (`select.c:8114`). Both scalar
callers use the same bounded ordinary FROM admission: a locally bound child
can use the same prepared producer without being treated as correlated. Name
visibility alone does not admit every retained shape. Type enrichment follows
binding, and scalar metadata uses the prepared result slot for expanded `*`.
The resolver binds compound ORDER slots
left-to-right before parent projection lookup; the merge uses the same slot rule.
For this Set route, the live scalar or vector LHS follows RHS production and
uses its enclosing expression compiler, including for nested IN under scalar
operators or in vector fields. The RHS Once skips production, not LHS evaluation
on the current row. A bare SELECT operand still yields one contiguous result range.
Ordered merge consumes
linked arm descriptors and shared caller limits rather than re-resolving arms
without their outer context.
IN comparison descriptors in scalar and wide callers share the prepared compound
output helper: non-ALL ORDER COLLATE conversion supplies transient-column affinity
and derived collation, without retaining explicit RHS COLLATE precedence across
that SELECT boundary. It consumes already linked arm contexts (including outer
NameContexts), not schema-only re-resolution of correlated result expressions.
Unconverted ALL keeps its original RHS semantics.
Mixed source-free expression compounds consume the shared recursive prior
producer: each operator keeps its own left-associated merge group, while unordered
ALL streams subsequent arms into the same destination with shared LIMIT/OFFSET.
Linked arm plans retain outer NameContexts. Coroutine destinations are honored by
both literal and linked-arm callers. Physical outer scalar/EXISTS consumers with
source-free compound arms now delegate through compileWideSubquery to this same
linked producer, with Mem/Exists initialization, correlation/Once and normalized
scalar limit ownership retained there. Source-free WHERE arms use the same linked
producer: singleton filtering runs before each destination (including coroutine
Yield); WHERE alone no longer selects the independent table/CTE ALL owner.
Linked ordinary single-table physical RHS arms also use these callbacks through
compileResolvedTableProducer. Nonderived/non-DISTINCT/nongroup/nonwindow joined
UNION ALL arms now share this linked preparation and destination owner too,
including nested, retained and finalized grouped Mem callers. Unordered ALL
passes shared LIMIT/OFFSET through sequential arm scans: a qualified skipped row
jumps to that scan's continuation before EList; only accepted delivery spends
count. Physical arms exit through local cleanup before the compound tests count.
Exists retains projection-free delivery. Schema is carried
through nested/retained emitters, along with saved/positioned/AggInfo identities.
[Branch/caller/retirement and test evidence](research/compound-scalar-mem-owner.md).
The producer allocates independent readers and passes outer
expression bindings into its existing WhereBegin/full-row producer. This reuses
the represented full-row table contract, not the legacy token-bound fixed-cursor
single-table fast path; access-plan choices and work schedules of those two live
callers are not asserted identical. Mixed source-free/ordinary single-table RHS
arms compose those same per-arm producers, including singleton WHERE before
projection/Yield and shared limits/destinations. Outside that simple route, unordered physical-only UNION ALL with one ordinary
source per arm and at least one aggregate/grouped arm uses `compileCteUnionAll`
with the linked plans, destination and bound already prepared by
`compileWideSubquery`. This is the same complete-arm builder contract as the
retained route, without a retained fill. Aggregate finalization and HAVING
precede OFFSET; an OFFSET-skipped candidate does not evaluate its EList or spend
LIMIT. Mem and Exists share the stop across all arms. DISTINCT, window and
unrelated derived shapes retain their separate admission boundaries. See [ALL migration evidence](research/scalar-ordered-all-merge.md)
and [set caller/encoding boundary](research/scalar-ordered-distinct-merge.md).
For finite source-free scalar VALUES to Mem, `expr.c` installs the implicit
one-row limit. `select.c:multiSelectValues` then emits only the leftmost EList
of the all-linked chain. Both scalar entry paths share the VALUES producer's
first-row emission; row widths, name resolution and positional parameter
identity still cover the whole input. The resolver preserves the omission
boundary across descendant SELECT frames, including derived sources and compound
arms: it resolves names and validates producer structure without consuming
scalar/IN widths in skipped projection trees. The selected EList still reaches
lowering (and its consumer and aggregate checks); selected descendants outside
this omission boundary keep their existing admission checks. A prepared coroutine
span anywhere in the chain or a local window prevents this elision. For packed
VALUES with a local window, the `multiSelectValues` bailout hands execution to
unordered `multiSelect`: retained per-row plans execute in written order and
share the destination's bound, with continuation checks before later spans.
Only the row owning a local window is sent to window lowering. The terminal
result descriptors remain a separate metadata path. `resolveSelectStep` walks
names from the last EList; scalar/IN consumer widths are checked after name
resolution, except for projections not consumed by `SRT_Exists`. See
[linked VALUES evidence](research/linked-values.md).
Other finite scalar/VALUES destinations and literal-parent set routes still eagerly
materialize typed sorter/set storage. Pinned multiSelectByMerge uses same-VM A/B
coroutine registers/PC/Yield/EndCoroutine, which TS now has. Former no-native-stack
or missing-coroutine rationale is historical and insufficient. Finite typed rows,
multiplicity, metadata, ordering and LIMIT evidence does not establish equal
intermediate errors, work, storage or suspension schedules. This remains an
**unresolved source-alignment/ownership gap**, not an approved exception or
browser necessity. [Finite disposition](record:///status.md?card=card-t&v=96)
is not all-compound parity, a materialization ban or a refactor authorization here.

For an admitted scalar aggregate over a bounded derived SELECT, the linked
expression destination owns the scalar LIMIT and initial NULL. The shared
aggregate SELECT compiler feeds AggInfo from the retained child's coroutine
(`select.c` flattening restriction (9) and tag 0482). Each request either
positions one row for reduction or reports exhaustion before finalization.
The child keeps its own ORDER/LIMIT/OFFSET and is not entered when the scalar
LIMIT suppresses demand. Independently, the aggregate consumer applies
`where.c:7023–7037` before requesting input: deterministic base WHERE terms
with no local source dependency can end the scan on false or NULL. The
aggregate still finalizes over empty input. Remaining terms run per row; an
input that already owns WHERE is not filtered again. For eligible simple table
producers, `select.c` tag 0440 precedes coroutine setup: the consumer's resolved
source-column demand and the child's ORDER BY slots keep values live. As in
SQLite's `SrcItem.colUsed`, demand for any zero-based ordinal at or above 63
sets the shared TOPBIT, keeping every slot in that range live. Lower slots are
tracked individually. Other slots emit NULL in the same row positions after
validation of the original projection and retention of parameter identity. A
request for rows can thus reach the scan and reduction without evaluating every
result expression. This is separate from the explicit MATERIALIZED fill/read
route and leaves the unbounded expression shortcut unchanged.

For ordinary ordered singleton and eligible join readers, `select.c` tag 0230
precedes flattening and retained-result masking. A resolved, unbounded physical
child whose order is not required can be spliced into its FROM position. Resolve
the original ORDER first and retain its parameter slots. A bounded child's ORDER
still determines its input rows. A source at or before a NATURAL or USING join
stays on the retained path: re-resolving a splice would bind join keys against
physical columns instead of the original exports. The FROM parser also keeps
original derived exports in that prefix. `resolveJoinColumns` binds each equality
in FROM order over declared exports (excluding hidden columns for NATURAL).
The first eligible left export wins unless the SrcList contains RIGHT/FULL:
then additional matches must belong to prior USING keys and form an ordered
coalesce with deferred affinity. The positioned join reads those exact operands
before recording a match. The mixed table/JSON adapter uses the same resolved
column binder for equality, selecting cursor or module register placement without
losing expression affinity or the schema default of a missing trailing field.
For explicit hidden `USING(json)` or `USING(root)`, the resolved equality is
also an input to module planning. The eligible orientation competes with the
positional equalities before Filter. Selected argv and predicate omission are
separate: within the translated constraint inventory, a selected constraint
at index 16 or later still supplies argv but remains a predicate. Eligible
visible comparisons, including unary IS NULL, count toward that index.
Unary IS NULL has no RHS to commute or pass as argv. Hidden `json` reads expose
admitted JSONB as BLOB and text-parsed input as TEXT, including text in a BLOB;
this conversion does not change the argument supplied to Filter. The fixed-prefix
projection adapter consumes a plan only when it positions that prefix first.
The RIGHT/FULL unmatched pass plans the copied module against the NULL prefix
and eligible WHERE terms, not against the matched pass's argument registers.
For a two-source table/JSON join, a linked prefix comparison that rejects the
NULL-extended row can reduce RIGHT to INNER or FULL to LEFT. The effective
join flags and ON origin apply before WHERE planning; the original linked
columns, USING exports and metadata remain unchanged. A string literal fixed
by BINARY equality on a TEXT prefix column can supply the selected input;
the founding equality and competing positional arguments still filter rows.
This is not general fixed-column propagation. For the materialized CTE prefix
and a JSON hidden USING term, the shared WHERE producer can position Filter
before the prefix automatic index. Candidate and build eligibility use the
same effective join flags as argument planning; the fill remains owned by the
selected prefix level. The ordered path solver also credits a compatible,
ready scalar equality on an ORDER column even when it is a residual rather
than an access key. An empty prefix scan can therefore reject all rows before
Filter; a fixed hidden input may still legitimately reach Filter first.
For a retained leading plain column projection over a rowid table joined to
JSON, both the scalar and aggregate consumers fill a statement-local table
from the resolved child through the positioned producer. Its cursor positions
refer to the child's exports, not the physical table behind the child; the
fill preserves repeated rows and does not change module-argument planning.
The scalar reader fills after its bounds gate; the aggregate reader calls
its once-per-execution fill at the positioned scan, after the AggInfo LIMIT
zero bypass. Neither evaluates the child when the parent LIMIT is zero.
Ordinary unqualified name lookup and star visibility
remain separate. On a represented explicit
LEFT join, child WHERE moves into match processing (`EP_OuterON`), and
substituted non-column expressions use the replacement cursor's `IfNullRow`
guard before evaluating the expression.

For a retained bounded table arm of ordered UNION ALL, `select.c` flattening
restriction (19) keeps the child LIMIT ahead of the parent WHERE. The ordered
composer passes its resolved arm and live destination to the same positioned
producer as ordinary retained SELECT. A transient descriptor carries source
identity and provenance, not a b-tree root. The positioned producer maps that
source to the child coroutine's result registers or the materialized reader
(`select.c` tags 0482/0488, `where.c` coroutine column rewrite). The parent
filters yielded rows before publishing them to the arm destination. For an
ordinary retained child, the expanded resolved EList supplies both the transient
descriptor and the producer payload. Resolve the current SELECT projection,
including exposed names supplied by immutable view substitution, rather than
rebuilding it from the stored arm. The expression's resolved column still
supplies physical lineage. Unused-slot suppression clears evaluation
in place (as in `disableUnusedSubqueryResultColumns`), without re-expanding a
shared star syntax node or renumbering ORDER dependencies. `resolveOrderGroupBy`
records aliases and positions first, then the last identical linked expression
in the original EList. Pruning keeps that specific slot alive. Equal-valued
slots are not interchangeable evidence for a parent's GROUP prefix; only the
order actually delivered by the producer supplies that proof. Sort keys use their
own registers; the sort tail delivers the payload by ordinal to the coroutine
window. A narrow scalar saved-predicate adapter remains separate: when it
cannot substitute an admitted uncorrelated retained row, the positioned parent
reads the yielded slots before writing its scalar destination.
For an isolated FROM term whose explicit derived SELECT or immutable view
body joins ordinary physical tables, use the same flatten/retain decision.
`flattenOrdinaryDerived` applies unused child ORDER removal and the
`flattenSubquery` ORDER/LIMIT fences before `spliceResolvedSource` transfers
the child SrcItems, bound ON/WHERE expressions and exports. Each child
occurrence gets a fresh alias for re-resolution; it is not identified by the
physical table name. A transferred ORDER alias or ordinal is resolved in the
child EList first. If LIMIT must stay ahead of the consumer filter, or child
ORDER must stay ahead of a complex EList, the isolated ordinary consumer
uses the positioned retained producer. The latter case does not require LIMIT:
`fromClauseTermCanBeCoroutine` condition (1a) reaches tag 0482 via
`installResolvedTableSources`. Complexity follows
`EP_HasFunc|EP_Subquery` on the generated expression edges, not a syntax-tree
search: LIKE constructs a function, while a COLLATE wrapper does not
propagate its child's flags. Each physical
input keeps its own cursor; Yield supplies the retained EList, not an
ephemeral fill. The positioned ordered-ALL adapter retains its separate
LIMIT-child gate when its parent filter precludes flattening. The joined-body
lane does not newly admit a LEFT-RHS joined substitution, outer-join or
USING/NATURAL body, or recursive/window/CTE bodies. See `joined-immutable-view.test.mjs` for
three-encoding route, metadata and public suspension/reset controls.

For the singular physical LIMIT child with a parent filter, the ordered ALL
adapter feeds those rows through `vdbe.ts:emitScalarCompoundMerge` to
`select-compound-merge.ts:emitCompoundMerge`, the shared `multiSelectByMerge`
instruction generator. Public compound output, linked and prepared expression
subqueries (Set, Mem and Exists), and retained coroutine callers use the same
adapter where admitted. The adapter binds ORDER and equality collations, leaf
producers and their diagnostics, and bounds to the enclosing parameter namespace.
The SELECT generator owns arm coroutines and sorter handoff, comparison/key
permutation, duplicate suppression, advance/EOF targets, sorter-close emission,
and the wrapper and sequential-tail continuations. Runtime opcode dispatch and
cursor/Mem cleanup remain in `vdbe.ts`. Source-free singleton arms with a
coroutine-capable delivery callback yield without leaf storage. Admitted physical
leaves, including non-ALL set operators, receive the complete resolved merge
ORDER before WHERE planning. Appended set-operator keys index each leaf’s
expanded result list, including mixed star and explicit expressions; they
need no new parser tokens or parameter bindings. Explicit ORDER terms keep
their resolver identity. A selected rowid equality seek or a fully ordered
scan can supply the required order directly; absent proof the leaf retains
its sorter.
Retained fill ownership is separate. As in `select.c:multiSelectByMerge` and
`pushOntoSorter`, only ALL copies a bound into its sorted arms. Non-ALL
publication compares the previous result for duplicate suppression before
OFFSET, independently of merge competition. Retained
and ordinary peers (including direct VALUES and SELECT over VALUES) deliver
EList rows to their own sorter destinations. Each destination
carries merge keys and arm-local capacity into the existing bounded insert.
This bounds fill independently of publication. The caller demands A then B,
advances the smaller key (A on equality),
and drains the survivor. The shared output routine skips OFFSET before
publication and debits LIMIT after publication. Ordinary scan completion and
the merge exit release their respective cursors, including when the enclosing
producer continues. Direct multi-VALUES keeps its own EList/yield schedule
and never uses the source-free singleton shortcut. `nexprlist` contributes
ordinal `columnN` names, not SELECT result-span names. A SELECT wrapper can
be the right peer; bare right-hand VALUES cannot carry compound ORDER BY.
Public names and retained declaration/origin are resolved separately from
merge affinity and collation. For retained VALUES type information, the
post-name SELECT walk checks the explicit collation selected by the first
prepared output, by the generated compound RHS wrapper's own FROM projection,
and by each packed seed. The wrapper's check follows its inner spans and
precedes the preceding outer arm's walk. Other raw projections that do not
supply a FROM collation and packed write payloads are not collation
lookup sites in this walk. This is independent of LIMIT and does not change
producer admission. The positioned VALUES merge resolves ORDER terms
in each arm's context: a prepared VALUES coroutine exposes generated column
names to ORDER lookup, but a raw singleton VALUES EList does not. When the
compound is itself retained, the resolver and live lowering also use the
prepared ELists for exposed column affinity (`insert.c` `sqlite3MultiValues`,
`select.c` `sqlite3SubqueryColumnTypes`). A generated column keeps its seed
expression's resolved affinity, including NONE for a bare literal. NONE permits
an affine IN operand on the other side to supply key affinity, whereas actual
BLOB (including a derived-column datatype conflict) is an affine operand. The
same comparison affinity is used to populate the Set and probe it.
Later coroutine payload rows do not set that affinity. Raw singleton and linked
fallback expressions keep their own affinity (NONE for a bare literal) and
datatype contributions. This does not change merge KeyInfo. Public declaration
and origin follow the terminal prepared EList through `columnTypeImpl`: a
raw terminal row contributes its own expression; a packed terminal span
contributes its seed, including when reached through a wrapped RHS. The
positioned parent evaluates its EList over the child coroutine, including
computed projections.
For a positioned, noncompound finite VALUES FROM child of IN or a bounded
scalar SELECT, the resolved occurrence carries all linked row ELists in
addition to the terminal metadata plan. The FROM correlation flag propagates
to the consuming SELECT; the WHERE mask and physical column demand separately
track captured outer sources and columns. An indexed join supplies the current
outer reader to the selected Set producer, just as projection supplies it to
the membership producer. Both reopen the Set and restart the child coroutine
per invocation; selected IN iterates the Set for seeks instead of emitting the
projected IN probe.

For the ordinary unsorted, nondistinct single-column scalar consumer, the same
linked coroutine feeds SRT_Mem instead of SRT_Set. The enclosing builder owns
its result register, initializes it to NULL each correlated invocation, and
normalizes LIMIT to zero or one while keeping OFFSET. WHERE qualifies each
pulled row; OFFSET skips the consumer EList, not the child pull. Delivery copies
the first eligible typed value (even NULL) and exits the producer loop without
pulling later VALUES rows. Exhaustion leaves the initialized NULL; a subsequent
invocation restarts rather than resuming the suspended child. Correlated EXISTS,
ordered scalar consumers, ordered compound correlation and other unsupported
retained shapes do not inherit this admission. The focused lifecycle and planner
controls are project regressions, not new upstream compatibility credit.
Mixed specialized arms (such as GROUP companions),
retained view/CTE carriers and ineligible retained shapes still have their
existing dispatch and do not establish general ordered-ALL merge coverage.

For retained rowid-table fills, the ordinary SELECT producer acquires its
required ORDER cursor, opens the result table, then emits its local LIMIT/OFFSET
gates. A complete order proof omits the sorter, not the result-table open.
The pending open survives same-producer flattening and view substitution; a
real retained LIMIT child starts only after its caller's destination is open.
Compound result-table acquisition is a separate `multiSelect` decision.
In retained joined ordered ALL, the arm emits its independent CTE fill
subroutine before arm ORDER setup, and WHERE calls that subroutine when it
positions the retained reader. The merge's coroutine is not the fill's
rowid-table destination.

For the bounded retained joined-first, scalar-tail ordered ALL, the same
positioned producer reads the child with the ordinary parent EList and
SelectDest. This avoids a column-index-only projection: resolved expressions
use the live coroutine row, with normal resolution errors before emission.
`sqlite3GenerateColumnNames` and `columnTypeImpl` answer different questions:
leftmost arm names label the retained source, but a column reference into the
linked subquery gets public declaration/origin from its current (terminal)
EList. A literal terminal expression provides none; an attributed physical
terminal column need not have the same origin as the first arm. The transient
column still carries execution affinity/collation independently.

That retained collector applies compound OFFSET before publication and debits
LIMIT afterward via the shared bounds carrier. It is not the joined-first
fallback reached after the ordered and ALL composers decline.

The physical and bounded MATERIALIZED joined witnesses in
`select-derived-joined-fallback-owner.test.mjs` use the ordered ALL A/B merge.
For the physical shape, the linked WHERE plan can prove complete order on
A's rowid/IPK scan. A then yields positioned rows directly, without opening a
sorter. An explicit non-default NULL placement does not require a separate
partition on a persistent rowid scan of a non-null-extended occurrence; the
selected direction still applies. This is not a proof for nullable indexed
keys or transient readers.
For the bounded retained shape, an ordinal DESC is a compound result key, not
an instruction to reverse a physical scan. Classify it before the physical
scan guard. CTE expansion updates both views of each derived source occurrence
once, so metadata resolution and producer emission see the same lexical use.
The retained arm keeps its resolved WHERE plan and callable CTE fill inside A;
WHERE positions the fill's reader before producing rows into A's sorter.
Source-free B yields directly. The shared merge initializes the arms, selects
A on equal keys, and drains the surviving arm on EOF. The enclosing FROM
coroutine reads the merged row through its own EList and applies its own
bounds. Finalized-program checks identify the fill, reader and branch targets;
execution checks separately count A-only sorter admissions before first output
and verify that a zero enclosing limit does not start either arm.

`select-joined-union-all.ts` owns that narrower fallback: one joined left
result, source-free scalar tails, a legacy ordinal `1`, and no compound
LIMIT/OFFSET. It resolves the left against the caller's cursor base and
hands the live builder and destination to `emitCompoundMerge`. The joined
leaf feeds its own sorter; each scalar tail yields without a sorter. The
merge publishes to the caller's `SelectDest` and closes the arm sorter on
completion; the standalone wrapper adds one Halt. The compile-time adapters still bind reduction decoding,
expression lowering and joined row production in `vdbe.ts`; the shared
legacy ordinal gate is in `select-order.ts`. The joined producer passes the
resolved left-arm plan and sorter destination to the retained FROM owner
when needed. Like `select.c` tag-select-0488 and `where.c`'s fill call,
materialization installs a callable fill and a reader for the same source:
`OpenEphemeral`/`Insert`, then `Gosub` before the reader's `Rewind`,
`Column`, and `Next`. A transient descriptor is not a physical page to open.
The ordinary mixed table/MATERIALIZED SELECT also uses this producer for
its own destination and SQL bounds. An aggregate reading an explicit
MATERIALIZED CTE also uses this fill installer, with shared WHERE supplying
positioned rows to AggInfo. WHERE owns the predicates; the aggregate owns its
output ORDER and LIMIT/OFFSET. The producer’s own ORDER and bounds remain inside
the fill. Without the explicit fence, eligible inputs still take the coroutine
route. Physical-only joined arms still use
the ordinary physical scan adapter. Standalone public compilation
normally passes a builder and appends its own Halt. The no-owner dispatch
through positioned VALUES cannot admit this fallback: its required filtered
single-source retained LIMIT arm fits neither the joined first arm nor the
source-free tails.

Pinned `select.c:2989–2992` dispatches ordered compounds to
`multiSelectByMerge`; `selectInnerLoop` and `generateSortTail` own per-arm row
and sorter delivery. The fallback now constructs the shared arm-merge schedule
instead of a single eager drain. This changes the generated control flow, not
the VM opcode handlers, and does not establish general scheduling, resource or
sorter parity.

## Aggregate expression EXISTS ownership

The aggregate expression callback delegates its represented physical EXISTS
children to `compileWideSubquery` with the linked plan and AggInfo `resultLocation`.
Shared SELECT owns local cursors, conditional Once/false initialization,
scalar-normalized LIMIT/OFFSET, non-evaluation of EList and first-row exit.
The displaced private loops and correlation-key semijoin are removed: the latter
ignored child LIMIT/OFFSET in aggregate FILTER. SQLite's `existsToJoin` is a
parent-WHERE optimization with a no-child-LIMIT restriction, not authority for
that substitution. Existing admission restrictions (including ORDER) remain;
this does not certify every EXISTS composition. See
[finite repair evidence](research/aggregate-exists-owner.md).

## Ordinary ordered physical EXISTS composition

Ordinary non-DISTINCT/nonderived ordered physical EXISTS now shares
compileWideSubquery's correlation/Once/false/normalized LIMIT/OFFSET preparation.
Physical SELECT drops irrelevant order keys for Exists (pinned select.c
 tag-select-0100), preserves WHERE/OFFSET and stops at the first accepted row.
The grouped saved-output caller delegates this same ordinary chain; other finite
admission guards remain. Mem/IN sorting is unchanged. Live DISTINCT/
derived/compound residual preparation is not dead or certified.
[Source comparison and finite controls](research/ordinary-ordered-exists-owner.md).

## Ordinary zero-source singleton SELECT emission

`compileScalarSelect` opens `beginSingletonSelect` in `select-singleton.ts`
for the ordinary single-candidate body. Public Output and delegated zero-source
WHERE use this path, as do admitted `compileWideSubquery` Mem/Exists/Set children
and unordered compound arms. Earlier special-producer selection, linked bindings
(including saved locations), original parameter slots, expression and bounds
lowering, and Program metadata stay with the adapters.

The singleton owner compiles EList first for register allocation and diagnostics,
then emits the setup that executes bounds and WHERE before entering EList. Its
ordered projections share one pending width diagnostic. Name resolution links
and validates child producers without enforcing their scalar destination width.
At target coding, a scalar SELECT width error only fills an empty diagnostic,
while an inline scalar tuple can replace it. Temporary operands take the
`sqlite3ExprCodeTemp` diagnostic path: main-body errors prevent deferred-constant
coding. Executable operand factoring and runtime NULL-guard order are unchanged.
These are EList boundaries, not statement-wide prepare state across clauses and
producers. An entered scalar or linked-vector SELECT on the represented singleton
and physical projection routes can borrow the enclosing EList state. A pending
main-body error prevents entry to the next linked SELECT, but does not stop
inline field coding in an already-entered vector comparison. The singleton owner
uses prepared child bounds or a borrowed arm OFFSET where supplied. Ordinary
OFFSET skips EList; for DISTINCT UNIQUE on this route, EList runs before OFFSET
but excluded rows do not reach delivery. Exists omits EList and copies, not
resolution, parameter slots or the result-range allocation. The emitter stages
and delivers the row and patches exits to the caller's continuation when borrowing
a builder, or to its own Halt when standalone.

The retained no-FROM expression fallback shares a local candidate schedule
between Mem/Exists and the IN RHS Set producer. Bounds and WHERE gate EList;
ordinary OFFSET also gates EList, but DISTINCT UNIQUE OFFSET gates only Copy
into initialized Mem or insertion into Set. Exists has no EList demand. Set
uses raw LIMIT admission and probes the same cursor after the producer exit;
Mem/Exists use normalized scalar LIMIT. This does not change linked physical
DISTINCT preparation or widen destination admission. See
[source-free evidence](research/source-free-scalar-owner.md).

## Ordinary ordered physical scalar/Mem composition

Ordinary non-DISTINCT physical ordered scalar children now dispatch from
`resolvedScalarSubqueryEmitter` to `compileWideSubquery` before residual local
cursor/Once/NULL/LIMIT assembly. The shared CodeSubselect-shaped owner preserves
linked correlation, outer saved/positioned bindings and finalized aggregateOutput,
normalizes scalar LIMIT with retained OFFSET, and passes Mem to the existing
physical SELECT/createSelectDelivery sorter and first-row tail. No second sorter
or result cache is introduced. Residual DISTINCT, derived and compound
branches retain their existing preparation; ordinary source-free single-arm
children now share the singleton owner described above. Ordinary physical ordered Exists now
uses the shared owner as described above. This residual code
is not dead merely because ordinary ordered callers no longer execute it.
[Finite source/behavior evidence](research/ordinary-ordered-mem-owner.md).

## Aggregate lexical scalar/Mem ownership

The lexical aggregate scalar branch delegates to `compileWideSubquery`
with its linked child plan and finalized AggInfo register callback. Shared SELECT
owns local cursors, predicate/EList binding, NULL initialization, normalized scalar
LIMIT and first-row Mem exit; only outer aggregate values and saved/group locations
remain aggregate-owned. The shared binding carries `aggregateOutput`, and the
producer classifier uses the linked `aggregateSelect` flag (SQLite's
`SF_Aggregate`), not function syntax or the presence of that callback. A SELECT
with only deeper uses can own and finalize the aggregate over its entire input
before the nested ordinary SELECT tests its LIMIT, positions its first row and
reads the finalized register. Mixed local/outer aggregates still
reject. Existing no-OFFSET/single-physical-source admission is unchanged; the
ordered branch retains its composite-expression/literal-LIMIT1 guard and delegates
sorting/top-N/first-row selection to the same SELECT owner. Local aggregate-only
children already delegate through the ordinary emitter to shared SELECT/AggInfo;
the displaced private binder/Once/scan/AggStep/AggFinal fallback is removed.
Rejected shapes retain the finite guard rather than another accumulator owner.
For an ungrouped aggregate, `cacheBare` enrolls only columns marked by the
current AggInfo's source binding (`expr.c:7454–7471`). Projection, HAVING,
unmatched ORDER expressions and nested discovery share that test. Saving a local
representative before advancing input is distinct from reading an inherited
position or saved/group value. Those inherited bindings and their null-row
guards survive finalization, even when no local input row qualified for capture.
Finalized aggregateOutput is preserved through ordinary delegated scalar and
physical nested bindings, including farther NameContext owners; the recursive
AggInfo enrollment matches the function's recorded depth. ORDER BY
construction walks only the direct sortlist spine (parse.y ExprList append), so a
nested SELECT's ORDER terms never leak into its parent's resolver or sorter.
[Branch map and controls](research/aggregate-scalar-mem-owner.md).

## Aggregates and expression subqueries

`select.c` AggInfo and expr.c scalar/Exists/Set destinations own these consumers.
Bound column locations distinguish physical storage ordinal from aggregate
payload/iAgg; rebinding replaces old physical location. Grouped lifting and
saved-register phase must not fall through to physical table access. Aggregate
FILTER skips arguments/step when false; DISTINCT and aggregate ORDER retain
budgeted typed storage and empty-group/null semantics.

On each physical or retained implicit aggregate invocation, `AggReset` clears
saved AggInfo cells to SQL NULL and separately initializes the first-row flag
to integer zero. These writes share one dispatch, but FILTER's min/max magnet
must consume the integer flag even when FILTER skips the first step.

Ordinary physical-table AggInfo takes the first exact match of resolved
aggregate expressions within the owning SELECT. Compare the linked argument
and modifier identities, including parameter slots and full dequoted CAST
tokens, not emitted operations or just type affinity. Numeric literals compare
the parse-produced opcode and dequoted token, except for inline int32 literals,
which compare by value. STAR and empty function calls without DISTINCT denote
the same zero-argument list independently of FILTER. The linked comparison still
requires equal FILTER presence and predicates; real OVER and local ORDER are
outside this zero-argument normalization. Labels and binds retain their original
syntax. ORDER first uses resolved
alias/ordinal, then the last exactly matching result expression. The analysis
walk enrolls results, unmatched ORDER, then HAVING, independently of whether
an ORDER key is needed. Nested expression SELECTs enter at the visited edge;
this is not a claim of full FROM-function, retained or compound walk parity.

Singleton IN and multirow VALUES share the parse-time mode-1 constancy walk.
Visited truth IDs become semantic TRUEFALSE nodes even if a later child aborts.
An eligible singleton gets EQ/UPLUS first. Otherwise, a surviving bare SELECT
(with transparent parentheses removed for opcode inspection) transfers its
Select into the same RHS carrier as direct IN SELECT. This precedes linked
resolution: membership width is checked against the linked LHS, and the same
SELECT affinity/collation and selected/residual producers apply. Preserve IN
polarity and original syntax children for labels. Other singleton expressions
retain visited edits; true lists and semantic wrappers such as COLLATE do not
transfer. Truth tokens retained for display are not inputs to column lookup.
An explicit `+TRUE` still resolves against the schema first.

Postfix NULL predicates that survive literal construction have one resolved
operand, as in `parse.y`'s `sqlite3PExprIsNull`. TS reuses scalar IS/IS NOT
lowering with a synthetic NULL on the right. Resolved binding and finalized
AggInfo lowering visit the real left operand (including aggregate functions),
not the synthetic NULL. Nonfolded infix `IS [NOT] NULL` retains its actual
parsed right operand in the TS carrier. Literal construction happens before
resolution, as described in the expression section above; empty-IN folding
is separate.

Aggregate row-value operands retain each resolved vector field. AggInfo visits
all fields in result, HAVING and unmatched ORDER BY expressions before emitting
accumulator work, even when a later field will be skipped at run time. Implicit
aggregation captures bare field columns while input is positioned and substitutes
saved registers with the original column affinity and collation. Grouped rows
keep the existing sorter payload and representative-row ownership. The shared
scalar emitter still evaluates fields in comparison order and skips unneeded
fields, including scalar JSON calls.

Linked scalar/vector/EXISTS/IN uses retained SELECT identity, context-specific
width and shared destinations. Empty-clause NameContexts still reject invalid
names. Correlation resets conditional Once/NULL state; EXISTS does not execute
EList. CodeIN probes exact non-NULL keys before NULL fallback; scalar fallback
uses its first sorted row, vector fallback preserves field NULL semantics.
Avoid eager evaluation of skipped CASE/COALESCE/EXISTS expressions.
[Current seam matrix](research/card-t-a-select-seams.md),
[shared-subquery reconciliation](research/card-u-reconciliation/README.md).

## Derived sources, views and CTEs

`select.c` retained producers, resolve.c contexts and shared SELECT destinations
own these paths. Coroutine eligibility/flatten restrictions preserve producer
ORDER/LIMIT independently of consumer sorting; aliases/ordinals resolve through
parent EList before transient names. Derived hidden ORDER keys retain demanded
producer fields, not visible projection alone. Retained VALUES is a coroutine
producer, not persistent Btree scanning of a transient table.

In ordinary FROM planning, `resolve.ts:attachViewSources` attaches the stored
SELECT to each view occurrence (including a view beside a physical table),
without changing the catalog or overriding an existing derived/CTE owner.
The occurrence keeps the outer alias and binds against the view's exported
columns; the producer binds in an isolated frame. The resolved view descriptor
is not a physical table. Eligible singleton flattening expands stars from the
resolved result slots of both SELECTs before substitution. A nested singleton
first substitutes the inner occurrence against its own exports; the outer
reference still addresses the original view's export ordinal. Retained inputs
install the ordinary coroutine or materialization reader before WHERE opens
physical sources. The open loop skips an installed coroutine by resolved
occurrence identity (also for the recursive CTE consumer), while unowned
transient sources remain prepare-time errors. In joined WHERE lowering,
`where.c:7243–7318` also probes eligible physical table opens from the third
chosen level onward, before any producer demand. Each selected level opens
its table and probes it before opening its selected index: a taken branch
skips that index and later physical readers. A covering WITHOUT ROWID
secondary has no separate primary reader to probe. Joined rowid access uses
resolved occurrence demand (including USING and transferred ORDER BY) to
classify a selected secondary. When it owns all reads, there is no primary
open, probe, or deferred seek, and LEFT null extension belongs to the index
reader. Nullable position follows that resolved occurrence through correlated
SELECT and aggregate bindings, independent of where the child reads local,
saved or sorter column values. Thus a nested `IfNullRow` still tests the same
reader that receives `NullRow`, as in the pinned WHERE loop-body rewrite. A
required primary reader (including a Bloom build or a RIGHT
join/prefix) still opens and follows the ordinary probe rules. Opaque row
consumers retain primary supply. A LEFT boundary changes the
halt domain, as does leaving a RIGHT subroutine; neither is a reason to exit
the entire loop nest. `IfEmpty` reaches the shared WHERE exit without reading
a record or positioning a row iterator. This is separate from costing a
coroutine: ordinary physical FROM bodies publish their signed SELECT output
LogEst after live code generation. The 0482 installer stores it on the resolved
occurrence's coroutine alongside its entry and registers, before the parent
WHERE solve. The estimate uses the selected WHERE output bounded by SELECT's
initial estimate and any proven positive integer LIMIT. A represented singleton
rowid or complete nonpartial unique-key shortcut supplies LogEst 1 and bypasses
the ordinary post-solve DISTINCT discount. This publication does not change the
selected access path or its raw rows. Binding a LIMIT at execution does not
supply a compile-time estimate; SQLite's bound-value case belongs to automatic
reprepare, not the current retained-program reset. The installer does not update
the table descriptor, count runtime rows, or publish from validation. Unrepresented estimates stay
unpublished. Singleton physical SELECT producers, including
ordinary coroutine bodies, can offer the DISTINCT result keys to WHERE when
there is no explicit ordering. A selected adjacency proof changes delivery to
comparison with the previous projected key (including NULL equality), not
scan direction: the implicit DISTINCTBY path keeps forward traversal. The
previous key is reset on each entry and tested before OFFSET/LIMIT; otherwise
delivery retains the set of seen keys. See the M32 audit entry for the
remaining profile and DISTINCT access gaps.

These controls cover joins against views with a single physical input. For
an isolated ordinary consumer, a stored body that joins ordinary physical
inputs with INNER/CROSS can also flatten when eligible. When the child's
ORDER must precede a complex consumer result, the positioned coroutine can
retain the child even without LIMIT. That joined-body route does not extend
to LEFT-RHS joined substitution, outer-join or USING/NATURAL bodies, or
CTE, recursive, or window bodies. The positioned ordered-ALL adapter still
requires a LIMIT child when its parent filter precludes flattening.

An admitted compound arm retains the same occurrence ownership through
`multiSelect` or `multiSelectByMerge`. The arm's transient descriptor carries
exports and lineage; its rows come from the retained-source installer, not
from `OpenRead` on the descriptor's root-page placeholder.

At a persisted view boundary, expand the stored SELECT's ordinary WITH in a
fresh lexical scope. The attached occurrence carries those CTE source links to
the retained producer and to view-column resolution; caller declarations do not
participate. The catalog definition remains unchanged. This is scope preparation,
not a different flattening, materialization, or recursive producer policy.

For an already-admitted flattened single-source immutable view, a direct
qualified projection keeps the exposed column's canonical display name (unless
explicitly aliased). This is the name after transient fallback and collision
handling, including for explicit view column lists. The substituted expression
still supplies the binding and physical origin. The preserved display name is
not an alias or an ORDER BY lookup key.

Explicit MATERIALIZED noncompound source-free SELECT/VALUES and single physical/
aggregate producers use linked WHERE/expressions, LEFT completion and final
ORDER/OFFSET/LIMIT; repeated CteUse aliases share Once fill with independent OpenDup
readers. Window/set fallback still rejects outer WHERE after resolution rather
than dropping it. `select-materialized-cte.ts` owns this bounded fallback’s
admission, logical-slot adaptation, CteUse identity, fill and reader loops. VDBE
retains branch dispatch and binds the existing child producers. `select.c`
0488 emits a bypass and a fill-local Once/Return; 0484 calls that recorded fill
before opening each CteUse duplicate. The original reader has a separate
`where.c` Once/Gosub immediately before positioning. A distinct inner reader
need not fill if the outer loop is empty; a repeated CteUse can already be
filled during setup. The adjacent 0486 self-join view branch is not this route.
For reached window fills with a live ordinary WHERE input, the producer publishes
its selected input LogEst (including the proven rowid shortcut result) capped by
a recognized positive output LIMIT. OFFSET and LIMIT 0 remain runtime demand
controls, and LogEst 0 means one estimated row. The fill carries that population
through CteUse reuse. When all reader populations are known, the shared WHERE
analysis, candidate insertion and solver select from supported transient scans
with the resolved source prerequisites. The selected levels drive demand, rewind,
Next and exhaustion; bindings and setup still follow source identity. Other
producer branches without a published population retain their previous schedule.
This reader does not lower transient automatic indexes; scan controls do not
qualify native plans using automatic indexes or Bloom filters.
The ordinary MATERIALIZED fill uses `SRT_EphemTab`/`SRT_Table`: open without
KeyInfo, pack each result, generate its integer rowid, then insert without a
payload-key comparison or destination sort. Duplicate readers share the owned
records but position independently. Dense generated rowids permit in-memory
append and direct scan positions; this is not a writable pager B-tree. Logical
private limits charge the packed record and eight bytes per rowid, with
separate transient MakeRecord charges, not native page/resource minima. For the
unordered MATERIALIZED compound fallback, resolve
logical columns from the left arm with its own FROM, result aliases and WHERE.
Apply explicit CTE names after arm resolution; they name the transient table's
columns and do not become aliases inside the body. Preserve independent
transient affinity/collation. Public lineage
instead follows the attached terminal EList by ordinal in its own bound source
context (`columnTypeImpl`), not the fill descriptor. A retained physical
one- or two-column producer uses one backing row range per CteUse fill,
independent duplicate readers and a bound positional projection into the shared
compound destination. Neither arm predicates nor aggregate reader ownership
move. [Containment](research/cf01-containment.md),
[retained composition](research/retained-constant-composition.md).

For unordered scalar/EXISTS UNION ALL with an explicit MATERIALIZED source,
`compileWideSubquery` supplies the initialized expression destination and row
budget to `compileCteUnionAll`. Each linked arm retains its own producer:
aggregate finalization and HAVING precede delivery, and only a delivered row
consumes the shared stop. The CteUse fill has its own Once guard, separate from
the scalar result cache when the consumer is correlated.
Linked arm source IDs belong to resolution, not the VM. Complete ALL assigns
local scans by source identity in the caller's builder, alongside retained
backing, fill and reader allocation. The rightmost metadata carrier does not
claim a scan cursor. Correlated reads keep their enclosing cursor or AggInfo
binding; they are not remapped as arm-local sources.

An ORDER/LIMIT child retained by flatten restriction9 feeds the installed
transient AggInfo identity without a second flatten. Shared builder cursor
allocation separates child, DISTINCT/order and suspended outer cursors; Mem/Exists
compound output resumes the enclosing destination, never child ResultRow.
Physical GROUP input captures each demanded row identity in its own occurrence's
payload slot, not a declared column ordinal. Joined producers provide the same
positioned locations for GROUP keys and payload reads that they use for row
projection: a covering rowid tail stays on the index, and a null-extended
reader produces NULL before insertion. Retained register inputs keep their
advertised layouts. Drain reads the sorted slots in direct mode and copies
representatives separately under the accumulator's existing hit/first-row gate.

GROUP adjacency alone does not prove ORDER. Grouped aggregate ORDER uses the
linked, substituted ORDER comparator independently of its key register. GROUP
ordinal substitution also keeps the clause's root COLLATE, so GROUP equality
and the positional proof consume the same resolved key. Linked identity compares
COLLATE operators by token and operand before comparing column bindings; equal
comparators alone do not make differently wrapped expressions equal. Final
sort elision requires positional GROUP/ORDER equivalence and either the actual
GROUP sorter or a certified retained-child ordered prefix. The retained
physical coroutine and compound coroutine report the resolved payload slots
from the ORDER list that survives child compilation, not arbitrary adjacency.
A set-operator root may synthesize or extend that list; an unordered UNION ALL
tail has no such proof. Root ORDER terms must bind against the linked result
lists even when aggregate-input preparation can omit the order. The binding
checks expanded widths, ordinals, aliases and expression matches without
constructing an unused comparator. As in `wherePathMatchSubqueryOB` in GROUP mode, the parent
matches column nodes of that source against the leading slots without comparing
collation, DESC or BIGNULL. The child keeps its own comparator and direction;
GROUP equality still uses the parent key. GROUP copies DESC on equal arity,
not BIGNULL. GROUP sorters precede LIMIT, so lowering LIMIT does not lower their
entry admission.
Final parameter inventory publishes after deferred producer emission.
[Derived aggregate evidence](research/retained-aggregate-delivery.md),
[GROUP evidence](research/retained-group-delivery.md).

Recursive producers retain lazy queue/dedup/LIMIT ownership. Their ordinary
single-reference step resolves against the shared transient Current schema and
feeds the existing SELECT WHERE/EList/destination owner from a positioned register
row (pinned wherecode.c Case 6: no Rewind/Next on Current). Body ORDER/LIMIT remain
queue-owned; the removed private spelling binder is not a second evaluator.
See [finite CF04 evidence and remaining callers](research/cf04-current-step.md).
The ordinary enclosing single-recursive-source consumer now receives the body
through the existing coroutine source carrier and resolved table SELECT producer;
WHERE/EList/DISTINCT/sort/outer LIMIT belong to that consumer, not the Queue loop.
In the bounded recursive `c JOIN json_each(c.js)` companion, shared WHERE
lowers the dependent JSON argument against the yielded row. This does not
require the ordinary mixed-module adapter's retained cursor or admit its explicit
derived `LIMIT` inputs. See [CTE/module evidence](research/cte-module-owner/README.md).
The displaced joined-literal projection/bindOutput loop is removed. Specialized
compound/group/window/multiple-recursive consumers retain their separate owners.
See [enclosing consumer evidence](research/cf04-enclosing-consumer.md).
A declaration joined
to physical tables or repeated aliases uses bounded retained insertion-order input
with independent readers feeding shared WHERE/AggInfo. This is a bounded physical
specialization; other retained routes keep their separate admission. Same-operator
UNION/ALL recursive/physical compounds use shared full-row merge where admitted;
mixed/grouped/window neighbors are not implied. Recursive-term aggregates/windows
remain unsupported, not permanently excluded.

## Windows and private storage

The [SQLF-0005 exact-case evidence](research/sqlf0005-window-vector.md) maps
Window terminal projection through shared CASE/vector lowering; its durable
three-encoding regression is independently accepted in O21/c58, not a new runtime
contract or general Window compatibility claim.

`window.c:sqlite3WindowRewrite`, `sqlite3WindowCodeStep` and select.c input
coroutines own the pipeline. Rewrite preserves original outer aggregate depth,
result/order identity and lifted sourceRow snapshots; grouped input supplies
AggInfo payload, not raw retained rows. For a physical single-table grouped
coroutine, the GROUP sorter can certify unchanged finalized payload columns
and its `KeyInfo`. A complete partition+order match (column identity, encoding,
collation, direction, and NULL placement) lets the Window loop resume that
coroutine directly after frame initialization, as in `select.c:8394ff/8634ff`.
HAVING still gates the producer's Yield; EOF still enters the Window tail flush.
No proof is inferred for expressions, adjacent grouping, or retained inputs.
DISTINCT belongs to outer result tuple
before ORDER/OFFSET/LIMIT, never input dedup before window evaluation.
[Original DISTINCT evidence](research/sqlf0003-window-distinct.md).
For a linked Window EXISTS destination, ignore the enclosing ORDER/DISTINCT
and omit EList evaluation at delivery. Keep linked resolution and binding slots,
terminal lifting, and the initial compatible Window chain. Later chains only
contain surviving Window occurrences. The producer uses its own ORDER keys;
the outer ORDER must not steer its input scan. Unsorted/non-DISTINCT OFFSET skips a ready
row before projection; DISTINCT counts unique tuples and sorter delivery counts
sorted rows. [Pinned destination controls](research/window-exists-destination.md).

Window producer sort keys are copies, separate from peer and argument payload.
Inline integer conversion changes only the copied key. Enclosing ORDER uses the
resolved result expression for aliases and ordinals, not the clause spelling.
Both prefix checks compare the effective key with normalized DESC/BIGNULL flags;
a retained sorter copies result-owned keys from their already evaluated result
slots and otherwise evaluates the ORDER expression. Each term keeps its effective
collation and flags, and the sorter keeps the complete result payload. Result-owned
terms with an outer COLLATE override retain the sorter. Across distinct layers,
only final-coroutine direct-column prefixes on unpartitioned cumulative delivery
schedules qualify. [Source comparison and controls](research/window-owner-reconciliation.md#a11-follow-up-on-g91).

Physical/JSON each/tree and metadata module singleton/joined inputs use the same
Window rewrite and WHERE coroutine where admitted, including represented LEFT/
correlated routes. Independent rowid is lifted separately from visible fields.
No arbitrary virtual-module or recursive-window composition is promised.
[Direct JSON Window](research/direct-json-window/README.md),
[mixed JSON Window](research/mixed-json-window/README.md).
Cached frame/EXCLUDE scheduling retains its bounded source rationale and resource
controls; it is not complete native allocation or work-count parity.
Registered frame paths retain pending input/end-peer ownership and independent
current/start/end positions; EOF precedes inverse and deletion precedes Next.
RANGE uses typed Mem int64/overflow and storage-class/collation comparison,
PRECEDING precompare and BIGNULL before DESC, not Number coercion.

The shared sourceRow handoff defaults to complete payload/identity snapshots for
ordinary AggInfo consumers. Only the window caller requests
`sourceRowPolicy: 'modules'`: physical input reads positioned cursors and retains
rewritten terminals without an unused full-row register copy; JSON/metadata still
receive module snapshots and independent identity. This follows
`window.c:selectWindowRewriteExprCb`, not a global module-only producer filter.
Live Mem accounting and halt-time context release remain enabled. Compatible
cache-required value/EXCLUDE routes remain retained; these are logical accounting
evidence, not universal native minima.
[Caller-policy and accounting correction](research/card-s-i/window-owner-correction.md).

For represented whole-partition frames, explicit EXCLUDE NO OTHERS is a
per-output application-cursor scan, not the implicit frame's one reusable
AggValue snapshot. `window.c:windowReturnOneRow` selects `windowFullScan` even
for `TK_NO`; only peer filtering is absent. The browser VM uses Rewind/Next
instead of a rowid range seek here because the insertion-order ephemeral cache
contains exactly the current partition and both bounds include it all. The
application and output aliases share storage but not position. Finalize into
scratch and copy the results before yielding a ready row; on partition change
finish the old cache before inserting the pending input. The common destination
still applies OFFSET/projection and sorter-owned counts. The owner and native
checks are listed in [conformance](CONFORMANCE.md#whole-partition-exclude-owner).

For the explicit cumulative ROWS prefix (unbounded preceding through current
row), the same application phase seeks rowid 1 and stops before stepping a
rowid greater than the pending output row's inclusive bound. The cache has no
prefix deletions, so exact seek to 1 in the browser's insertion-order cache is
equivalent to native SeekGE at that bound; it is not a general SeekGE substitute.
Sort lookahead can already be in the cache. Normal, partition-change and EOF
returns finalize before exposing the row, using separate application payload
registers. Implicit prefixes retain their sliding snapshot schedule.

For the admitted unpartitioned `ROWS` `EXCLUDE CURRENT ROW` application
with a current or preceding start and a current or following end selected by
`scannedRowsLayer`, normal returns wait only for the following offset after
sorter insertion; EOF serves the short tail. The translated start advance
retires one cache row after handoff when it cannot enter the next frame, and
EOF stops without another advance after the last pending output. The interval
of retained insertion rowids stays contiguous. As in the prefix, an exact
seek in the private array replaces B-tree SeekGE only for this invariant;
it charges visited records and does not promise native seek cost. The scan
compares rowids before reading payload, skips the current identity, and
Finalizes even an empty application before publishing. This bounds the
application cache, not the preceding sorter or all explicit EXCLUDE paths.

Explicit `NO OTHERS` bounded ROWS through current row (and the represented
preceding-to-following sibling) uses the same bounded return
without the identity filter. The caller waits for initial positioning and the
end offset, flushes the pending tail at partition change or EOF as applicable,
and retires spent starts after handoff. Ordered `GROUPS CURRENT ROW` through
`CURRENT ROW` closes a peer group on lookahead or EOF; its contiguous rowid
interval is derived from the group count. Each output seeks and finalizes
independently, even for equal peers. The normal caller retires the completed
start group after its last output. Neither path substitutes the implicit
incremental/peer-shared AggValue result for the explicit application.

Explicit ROWS suffixes ending at unbounded following use a partition flush,
not a streaming snapshot. The flush freezes the last insertion rowid and
applies the bounded frame independently before each handoff. CURRENT and
PRECEDING retire the spent start only if another output remains; PRECEDING
first consumes its offset. FOLLOWING derives the equivalent start from the
output rowid and checked offset in the contiguous cache, using a start past
end for the empty tail. This replaces native start-cursor counting without
another retained structure or an offset-sized host loop. The application seek
remains interruptible and charged. A known positive FOLLOWING offset retires
the returned row after handoff, including in that tail. When the flush is
exhausted, the shared row cache is cleared before the next partition or
before signaling producer EOF to the outer destination.

Explicit finite ROWS with two PRECEDING or two FOLLOWING bounds and
`EXCLUDE NO OTHERS` use the same application scan, but can return during
input as well as on flush. FOLLOWING gates return by its end offset;
PRECEDING gates the application end and can return an empty leading frame.
Checked distances between contiguous insertion rowids encode the native
positional countdowns without extra retained state or an offset-sized
walk in the browser VM. The seek/scan remains charged and suspendable.
FOLLOWING compares distances before adding offsets and clamps the flush
end. PRECEDING retires the spent start only on the normal path; known-positive
FOLLOWING retires the returned row after handoff. Rollover and EOF drain
before clearing the shared cache. Implicit versions remain incremental.

Packed KeyInfo selects the private BLOBKEY arena, not all legacy cursors.
The multipage VM collation fixture loads packed group and probe TEXT through
`String8`. It checks actual group spellings and resident bytes, forward/reverse
prefix bounds, and reset. The same case/space variants collapse under NOCASE or
RTRIM but split under BINARY. A missing prefix returns no rows. Packed seek and
bound comparisons use KeyInfo plus the key-register affinity, not the projected
integer suffix; the cursor owns its comparison snapshots across awaits.
MakeRecord owns its serialized snapshot and conditionally reserves conversion
scratch before mutation; no-conversion values incur no conversion allowance.
Actual numeric scanning/stringification and UTF translation scratch remains
admitted through packing. Insert can then overlap the live source register,
packed snapshot and logical copy, independently of conversion scratch. Packed
Set temporaries refund after awaited IdxInsert,
including errors. These are conservative logical-byte bounds, not native heap
or output-buffer reuse parity. Borrowed overflow copies retain acquire/checkpoint/
copy/unref order and synchronous revocation checks; no raw buffer is exported
or borrow extended across a new await.
[Conditional admission](research/card-m-conditional-conversion-admission.md),
[copy boundary](research/card-s-i/private-blobkey-copy-capability.md).

## Functions, text and JSON

`func.c`, `date.c`, `json.c`, `vdbemem.c`, `utf.c` own scalar/aggregate coercion,
NULL/error ordering and encoding. Preserve ASCII built-in case/collation behavior,
integer overflow and INTEGER/REAL distinctions; ordinary JS String/Number is not a
generic SQL conversion. LIKE/GLOB infix reduction permutes RHS pattern, LHS value,
optional ESCAPE consistently in ordinary/joined/aggregate/window binding; explicit
function argument order does not change.
[Pattern source/caller evidence](research/card-p-b-c-pattern-count-diagnosis.md).

For `func.c` min/max, NULL and non-improving inputs do not replace the best.
The improving value is copied before releasing the old best. `xValue` copies
without clearing the aggregate; `xFinal` copies before destroying it. Charge
these live TS `Mem` owners (including argument and any downstream copies), not
native allocator capacity or the net size change. Same-budget result moves
transfer the charge; failed copies leave cleanup to the owning context and VM.

Math wrappers use valueNumericTypeCopy/applyNumericAffinity(...,0), not generic
NUMERIC affinity: decimal/exponent TEXT takes REAL rounding, integer-looking TEXT
INTEGER, prefix-only TEXT/BLOB rejects. Binary log's X retains valueDouble after
base/domain checks. Finite host libm last-bit limits remain; accepted cases are not
all-host bit equivalence. Date environment samples lazily per VDBE step entry,
not reset or async continuation; current-time UTC/iJD admission and constant Once
remain separate. [Provider evidence](research/card-q-a-a-provider-admission.md),
[provider corrections](research/card-q-a-b-provider-r1-r2.md).

JSON text/JSONB share native-shaped document ownership, byte spans, labels,
numeric semantic production and reached-malformed checks. Document admission
precedes path coercion/errors; NULL path does not mask malformed document. Path
SQL-to-TEXT conversion has C-string termination; document bytes do not acquire
that rule. `->` returns JSON-subtyped TEXT; `->>` ordinary SQL values.
[Scalar admission](research/card-r-b-scalar-admission.md),
[arrows](research/card-r-b-arrow.md).

The shared JSON aggregate producer mirrors `jsonArrayCompute` and
`jsonObjectCompute` for both xValue and xFinal. Completed TEXT and binary
object results receive subtype 74. Binary array results with allocated context
bypass that tag, even after inverse removes the last element; the no-context
empty array receives subtype 74. The tag is applied to the completed `Mem`
without changing conversion, snapshot or retained-buffer ownership. Consumers
admit JSONB by its bytes; for TEXT, subtype controls structural embedding.

Runtime JsonTableColumn laziness is authoritative under WHERE, CASE, COALESCE,
EXISTS and grouped rebinding: static demand cannot evaluate skipped expressions.
JSON each/tree cursors preserve hidden json/root, visible fields and independent
rowid, snapshots and per-row source ownership. Mixed physical/JSON USING/NATURAL,
RIGHT/FULL, reverse source order and windows follow actual current enrollment,
not obsolete blanket gates from a physical-left-only capture. Module constraints
and join readiness remain explicit; this is not arbitrary virtual-table parity.

JSON5 lexing distinguishes value-name admission, labels, whitespace/comments,
quoted TEXT5 rendering and raw byte error offsets. Shared JSONB validation keeps
parent bounds, depth and reached header/tag checks; contextual array insertion
errors and semantic lookup failure have distinct owners. Root-parent discovery
follows candidate/payload identity. Some historical evidence links are unavailable
in this exact export; that is not evidence of source parity or a new blocker on
unrelated bounded work.

Merge-patch uses editable JSONB scan/splice/delta/header relationships, not a
parallel host-object evaluator. `json_pretty` arities 1/2 return subtype-0 TEXT,
retain TEXT/TEXTJ/TEXT5 spellings, chunked output budgets and consumed-position
scanner checkpoints; synchronous host allocation is not interruptible. JSON
aggregate object labels use SQL-TEXT then first-zero UTF8 byte prefix, never
re-decode that prefix through JS strings. NULL labels do not eagerly admit values;
step/inverse accounting is symmetric. [Merge-patch](research/card-r-b-mergepatch.md).
JSON COLLATE UNMATCHED and broader malformed/resource acceptance remain gaps.

## Read-only metadata PRAGMA (bounded consumers)

Pinned pragma.c declarations and shared MetadataFilter/Next implement
pragma_database_list, table_info, table_xinfo, index_list, index_info, index_xinfo
and foreign_key_list. Database_list accepts no arguments/hidden fields; others
have hidden arg/schema. Hidden values use native value-text/NUL-prefix conversion;
only selected hidden EQ constraints omit residuals. Generic loops, linked scalar/
EXISTS, covering, aggregate and single/joined Window consumers retain their actual
bounded enrollment. Module cursor identity starts at BigInt 1 per occurrence and
is independent of cid/seq/physical/JSON identity; real columns win name resolution.
Resident main/temp filenames are empty, not Fetch URLs. Star widths precede mixed
ORDER ordinal resolution and result metadata. Hidden declared types may be empty.

Table_info/xinfo accept omitted, parenthesized and equals arguments; temp is empty,
absent database errors. Views derive types/names without execution, retaining
none-vs-BLOB affinity and no inherited PK/notnull/default flags. Index/FK metadata
uses linked catalog order, key/suffix ordinals and sentinels, not fabricated rows.
Unknown nonregistered pragmas are no-op prepares; known untranslated ones remain
unsupported. No write or extension capability is added.
[Identity](research/card-e-n-pragma-red/IDENTITY.md),
[declarations/consumer evidence](research/card-e-n-pragma-red/REPAIR.md),
[view derivation](research/card-e-n-pragma-red/VIEW.md).

## Remaining debt and bounded handoff

Functional composition gaps, translated VM/safety foundations, optimization-only
coverage and rare breadth remain separate in PLAN. SQLF intake/open assertions,
A/CF findings, R1–R7/freeze/publication gates and historical reds retain their
individual disposition. Installed-candidate/browser evidence is artifact-bound;
publication is owner-controlled. This guide does not certify 1.0, erase historical
failures, adopt unrelated staged/work changes or green the whole reconciliation
set. See the [audit](reviews/translation-fidelity-2026-09-14.md) and
[conformance evidence](CONFORMANCE.md).
