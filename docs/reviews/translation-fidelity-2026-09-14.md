# Translation fidelity audit — current reading index

Brief189 covers two extra-sort divergences at the shared merge owner. The
specialized source-free expression callback can yield directly without taking
ownership of other arm delivery. Physical ORDER leaves use the selected WHERE
proof, not their source count or compound operator as a proxy. The paired
public controls in `test/select/scalar-ordered-all-merge.test.mjs` distinguish
this from zero demand and from an expression/range leaf that still suspends
in sorter insertion. Expanded result slots, not parser EList positions, own
appended physical leaf keys; the public star regression includes a range
fallback and mixed projections with named and numbered bindings across reset.
Native plan agreement does not imply async or allocator
parity, or extend admission of retained SELECT shapes.

Review78's implicit aggregate output ORDER slice distinguishes prospective
collation/cursor setup from actual key demand. The author controls in
`test/conformance/review78-implicit-order` cover direct final delivery, setup
failure, and genuine insertion/drain separately, including the scalar
retained-source consumer that owns its gate outside `compileAggregateSelect`.
Local LIMIT follows Mem/Exists versus Set, independent of ORDER; controls
exercise OFFSET precedence and caller-owned gates. The separate U38 grouped
ORDER correction ties KeyInfo and positional equivalence to linked expressions
and the actual GROUP producer. The v39 handback exposed that shared column
binding could hide a nested COLLATE operator; linked comparison now checks
wrapper token and operand before binding equality. The focused controls
assert transition/EOF insertion and final drain for unequal wrapper trees,
and direct delivery for exact nested alias/ordinal keys. The retained producer
handback exposed a separate admission error: a matching child result slot was
rejected solely because its emitted comparator differed from parent GROUP
equality. The retained matcher now uses column/source and slot identity, while
the child sort, parent comparison and final ORDER proof remain independent. See the
[source map](../SQLITE_SOURCE_MAP.md) and `grouped-output-order.test.mjs`.
Neither slice settles simple count or native allocation equivalence.

The Review146 ordinary scalar derived producer slice concerns expanded slot
identity, not the grouped or membership comparator. The focused native/public
control and finalized Programs distinguish legacy flatten, retained LIMIT and
linked retained coroutine. The alias-shadow controls also verify that a bare
producer key remains a source-column read, not a copy of the identically named
consumer result. A passing linked retained query is not evidence that the
separate linked flatten path is admitted. Brief87 checks the resolved source
occurrence before substituting: a same-qualifier local source without the named
column falls through; a local column or reached ambiguity does not. The native
and public controls test both expanded and explicit projections. The Program
control distinguishes the child read of the outer producer cursor from a read
of the locally bound cursor. Copying an admitted computed slot also preserves
its resolved producer column leaves: otherwise the same child can capture the
column again when the copied expression is resolved. Brief86's post-LIMIT register-edge check remains
separate: the forced sorter drains a
predicate-only field into a register read by the linked child, without an
exhausted source-cursor read or a Once guard on the correlated predicate.
Brief162 (Root488 successor candidate) separates the earlier resolution loss
from that positioning problem: FROM resolution must skip the containing
SrcList but preserve enclosing frames. The bounded retained physical scalar
control reads a linked child per outer row, including NULL, with native column
origin after star expansion. Both scalar callers now retain the prepared
ordinary FROM child for the tested local-shadowing shape, without substituting
a correlation flag for admission. A right-hand CROSS JOIN control executes a
correlated ephemeral fill (including an empty refill); a STAT4 control observes
saved-SQL program replacement with the linked child intact. These controls do
not qualify every retained materialization or derived SELECT shape.
The OFFSET-retained producer and legacy positioned scan remain separate
continuations; this is not general flattening or sorter parity. Brief89's
retained-slot control distinguishes the expanded result descriptor, the sort
key, and the payload ordinal. Rebuilding syntax after slot selection repeated
the star expansion even though the transient descriptor was already fixed.
The prepared payload now retains each ordinal through pruning and sort-tail
delivery. The retained view controls also distinguish the exposed projection
from the stored view arm: the descriptor and payload use the current projection,
while origin metadata follows the bound column. These controls compare prepare
metadata, not the separately unresolved view execution path. The computed-slot
scalar predicate control exercises a live positioned
reader when the legacy substitution adapter cannot represent the retained row.

The retained scalar UNION ALL slice is distinct from implicit ORDER. The
expression owner initializes Mem/Exists and LIMIT, then hands the linked
arms to the unordered retained compound producer. An independent CteUse
Once guards the real fill, while HAVING bypasses publication and the shared
stop. The expression compound and retained scalar owner controls distinguish
actual fill/refund, suppressed output, and skipped right-arm execution.

The ordinary physical bounded ORDER slice is separate. On U31 the array already
bounded storage, but its admission came after result evaluation. The pinned
losing-NULL-key overflow witness now reaches a key-only admission branch;
replacement, admitted/ORDER-key errors, DISTINCT, and OFFSET remain observable.
Demanded open now precedes LIMIT/scan and a false guard reaches the empty
tail. In the affected retained mixed-module aggregate, the ordinary producer
opens the real result table between ORDER setup and LIMIT, retaining eager
payload. The same order is reached after flattening a filtered derived source
or substituting an immutable view. Complete order proofs still remove sorter
work, not result-table allocation. A retained LIMIT child continues to use
its own producer and the already-open destination. See the
[ordinary physical ORDER map](../SQLITE_SOURCE_MAP.md#ordinary-physical-order-with-local-limit).
No native spill/quota equivalence or partial-ORDER early-out claim follows.

For the source-free expression fallback, the DISTINCT UNIQUE candidate still
evaluates EList before OFFSET, even when no Copy into Mem or insertion into Set
follows. This is a separate demand-order correction in the fallback callers,
not a change to the physical sorter drain or SELECT destination admission.
The public regression pairs normalized Mem and raw Set bounds with the linked
physical-outer controls.

At Review103, ordered ordinary physical Mem could bypass sorter setup on a
bound error and reload OFFSET-skipped payload; DISTINCT Exists could probe
unpublished result registers and count too few rows, or be refused by the
saved aggregate caller. The linked and width paths now share ordinary SELECT
staging after scalar initialization. Exists drops DISTINCT with ORDER and
projection demand after resolution. Mem keeps eager insertion, gates tail
payload on OFFSET, and uses the common scalar completion. Exact-input review
found two omissions despite typed parity and balanced Halt: rowid OR RowSets
were refunded on re-entry or Halt, and the unmatched RIGHT drain's distinct
secondary slot survived to Halt. Both now join producer completion before
caller continuation, without re-owning the RHS alias. In the ordinary rowid
witness, two acquisitions of root 4 are expected: the matched-side scan and the
fresh seek move distinct readers, each removed from its slot before the caller
publishes a row. The regression checks this on correlated re-entry and reset
instead of equating one root with one reader. Error fallback remains
statement-scoped. See the
[scalar source map](../SQLITE_SOURCE_MAP.md#ordinary-ordered-physical-scalar-mem).
For ordinary physical ORDER, a demanded sorter snapshots decoded record
fields rather than live Mem; full selected traversal (including the supported
NULL partition with a compatible suffix) adds no record boundary.
Terminal-only ordered ALL gives an eligible physical arm the merge's ORDER
slots and its own capacity before deciding whether it needs a sorter. Bounded
physical coroutine arms test keys before evaluating result-only payload; this
is not the eager scalar Mem path. The distinction is observable through JSON
subtype, rejected result expressions and per-arm cursor ownership.

The separate enclosing physical aggregate Exists slice replaces first-input
presence with linked SELECT output admission. Its bind/reset and filtered,
HAVING, grouped and bad-limiter controls distinguish the caller defect from
the two local gates. The inner read follows its call-local gate and Exists
still resolves, but does not set up or evaluate, output ORDER.

The retained-source Set/Exists repair extends that linked delegation to the
limited FROM producer, without moving either LIMIT gate. Reached execution
also distinguished local bare-column accumulation for Set from spurious outer
ORDER reads, and exposed Exists ORDER analysis running after the point where
SQLite drops the clause. The Review78 physical enclosure controls keep name
resolution, correlation, aggregate analysis and output delivery separate.
The correlated Mem reentry controls distinguish empty-input saved-cell clearing
from first-row capture when FILTER skips min/max. The shared reset nulls saved
cells without making the first-row flag nullable; a separate integer-zero
initialization within the same opcode preserves the existing work checkpoints.

[L-B.] Review18 items 2–3, private candidate on `6b845eb9`: the min/max
failure combined obsolete cap numbers with omitted concurrent `Mem` owners.
Replacement and final-copy boundaries now charge those owners directly. The
ORDER failure was structural despite equal sampled rows: the original linked
EList ordinal is assigned before demand pruning and used for child delivery.
GROUP equality, GROUP delivery and final ORDER remain separate. See
[L-B status](record:///status.md?card=card-l-b) for paired checks and remaining
obligations; this is not an integration or independent-verification claim.

Finite ordered and unordered physical DISTINCT Mem preparation now shares
CodeSubselect/SELECT ownership, including finalized grouped callers. Baseline
grouped admission refusals are distinct from matching sampled rows and structural
repair. Ordered delivery reuses SELECT's DISTINCT/sorter/drain contract.
Nonderived/non-DISTINCT/nongroup/nonwindow joined UNION ALL Mem preparation now
also shares CodeSubselect/SELECT, including nested/retained/finalized grouped
callers. Tests-first grouped/IN admission refusals, interim OFFSET/schema/Exists
regressions and final593 author checks are revision-bound evidence, not blanket
compatibility. The review48 F1 repair replaces G87's projected-row suspension
for this unordered ALL path: qualified OFFSET precedes EList and delivery spends
the common count. Native-first overflow and continuation controls distinguish
this from a row-only OFFSET check. Other compound/derived preparation stays live.
[Compound source/caller/retirement evidence](../research/compound-scalar-mem-owner.md).
[Source/caller/retirement evidence](../research/physical-distinct-mem-owner.md).

This mutable finding index is not a compatibility certificate. SPEC remains scope
authority; the [guide](../TRANSLATION.md) and [map](../SQLITE_SOURCE_MAP.md) own
current contracts and consumers. The complete revision-labeled audit is preserved
in the [G56 historical archive](../research/merge-provenance/g56-doc-layers.md).
Predictions, author-green runs, failures and independent dispositions retain their
original applicability; none is a fresh execution.

## Current dispositions and open obligations

- **Selected rowid-tail correction — landed after the private G7 candidate.** The immutable
  positioned index keeps its existing cache invalidation; `DeferredSeek` and
  persistent-index `Rowid` now use the same complete-payload integer-tail read
  (`vdbe.c:6708ff`, `vdbeaux.c:sqlite3VdbeIdxRowid`). This removes the premature
  `Column` walk, not its checks when actually reached. Both selected callers,
  off-path scans, tail errors and overflow-before-header order have separate
  tests. Its separate read-only `OP_Column` successor maps zero-width serial
  10/11 to NULL after bounds and consumption checks. Only the persistent
  Column dispatch opts in; the cache retains the first reserved ordinal so
  later strict reads still reject, and storage and comparison are unchanged.
  The native differential covers both tags without allowances. The private
  candidate wording was historical: see the [independent landed judgment](record:///status.md?card=card-s-b-a-a-b-a-a-d&v=4)
  for the indexed correction and the [whole-goal qualification](record:///review.md?card=card-s-b-a-a-b&v=14)
  for the separate persisted ordinary WITH-view regression already present at G7.

- **Observer and ORDER history.** Review239 accepted the linked SELECT enclosing
  scope correction at `cf683f29`. Review240 accepted the advanced-index observer
  and contract correction at its sole child `27b7797f`: reached surviving
  conjuncts and physical deferred rowid movement, not selected expression-slot
  reuse or VIRTUAL definition enrollment. Review241 then accepted
  the represented selected-loop ORDER proof, including compatible suffixes
  for the supported explicit-NULL two-pass scan, genuine sorter-record
  serialization, and bounded scalar/terminal UNION ALL delivery. Incomplete
  ORDER proofs still require sorting. Review241 did not accept positioned
  expression supply or retained-destination sequencing.

- **Positioned expression supply — private successor, pending acceptance.**
  The linked correlated UNION ALL repair supplies the first arm from the
  selected slot and retains the terminal arm's subtype demand. Both scalar
  lowering routes keep the linked resolver frame. Ordinary and CROSS scans
  use slot 1 for the matching residual and projection without admitting a
  seek on mismatched slot 0. Eligible VIRTUAL definitions supply a slot;
  the typed-affinity negative and LEFT null-extension fallback recompute.
  Subtype-sensitive readers recompute `->`, `jsonb_array`, and `jsonb_object`
  where needed; ordinary consumers can still read their plain stored values.
  Staged ALL packs that already-plain indexed payload, while the independent
  scalar sort verifies subtype loss from a live value on serialization. Both
  routes still verify real sorter insertion and reload.

- **L31 ungrouped aggregate input.** The positioned-arrow `NOT INDEXED`
  witness binds both aggregate calls before lowering its scalar readers. The
  `INDEXED BY` counterpart now uses shared WHERE positioning rather than the
  single-table rewind fallback. Neither access selection nor aggregate binding
  tags JSONB results. The separate runtime correction in the shared aggregate
  producer matches `json.c:4850–4884,5062`: binary objects and no-context binary
  arrays are tagged, while binary arrays with context are not. Exact paired
  replay covers the positioned inputs and unchanged direct BLOB bytes; public
  window controls distinguish no context from an array emptied by inverse.

- **Ordinary FROM splice coverage.** The observer now invokes the ordinal-taking
  helper without a compatibility export. A later explicit-ON LEFT witness
  distinguishes a physical child reader from a retained child with LIMIT,
  checks the null-extension cursor, and replays typed rows and origin metadata
  in all three encodings. This exercises an existing route, not broader
  flattening admission or retained-destination sequencing. Reaching the full
  observer also exposes expression/WHERE proof failures and a stale scalar
  width phase assertion; they are not splice regressions. The retained LIMIT
  control exposed a separate plan difference: ordinary materialized children
  now pass their compiled row estimate to WHERE before parent loop selection,
  without changing acquisition order. The LIMIT 1/16 regression distinguishes
  scan from automatic index while checking identical typed public behavior.

- **Open boundaries.** The positioned controls do not establish general
  constant/init factoring, alias/VALUES or reused-plan coverage, or the
  excluded RIGHT/drain and OR paths. Separately, SELECT delivery still owes
  retained-destination initialization in native order (`SorterOpen` before
  `OpenEphemeral`, then bounds validation), including reuse and downstream
  checks. This is not a reopening of Review241's accepted genuine sorter
  records. Frozen selected-path credit remains 24/30.

- Private WR selected-reader correction separates KeyInfo demand, Case 4
  primary positioning and per-use payload. All-encoding RIGHT controls now
  exercise matched selected VIRTUAL supply on the bounded two-table RIGHT
  route with WR RHS, including own ON before match tracking and a separate
  fresh scan. Two WR tables now enter `where-plan.ts:boundedWrRight` and
  the same barrier-ordered B-tree builder. WR `NOT INDEXED` retains persistent
  secondary candidates; a canonical fixture still chooses the primary in both
  phases. In a separate qualified `wr_c` RIGHT/FULL control the matched and copied fresh phases
  both select the secondary. The fresh WHERE
  producer selects a `wr_c` scan without the planner's index-only flag
  and with zero missing-column cost on copied demand; adding `payload` makes
  the unforced primary win. Schema-wide coverage stays visible to subset
  costing. The partial-scan cost mask follows the stored AND's right branch and
  tests only the immediate left, independently of implication and canonical
  supply. The copied RHS requests this contract; reached public controls distinguish
  fresh secondary positioning from an unforced primary scan in all three encodings.
  A composite witness checks NOCASE text plus integer PK identity
  independently of primary positioning. Ordinary and joined
  Case 5 share physical-slot translation and common WR guard rebinding.
  Per-arm residuals and PK reads still use the positioned secondary where
  available; mixed-arm common entry keeps primary SELF and payload.
  Wider joined verification remains separate. The joined lifecycle witness on
  the C53 item 4 reserve separates cap-one catalog rejection from cap-one
  execution and uses pinned native HEX bytes per encoding. Those corrections
  reach reset, finalize, cancellation, deadline and reuse checks without a VM
  change; they do not extend SQL shape support or imply native quota parity.
  See [WR caller mapping](../SQLITE_SOURCE_MAP.md)
  and the [selected-reader](../../test/conformance/wr-selected-readers.test.mjs)
  and [Case 5 controls](../../test/conformance/or-wr-boundary.test.mjs).
  On the Review195 private row-value draft, a represented tuple `IS` makes the
  fresh singleton seek the complete physical PK, with the same typed result as
  the base. The draft also verifies OR-derived term insertion relative to
  tuple slices in both original orders. The corrected draft distinguishes
  independently bound joined conjuncts from selected slices and retains lexical
  parameter slots across seeks and residuals. The combined SELECT repair runs
  copied-singleton guards after prior NULL extension but before fresh access,
  without reopening the borrowed RHS reader, including when a fresh Case 5
  primary arm positions that reader. Secondary arms still acquire a separate
  reader. Mixed SELECT field representation remains a separate producer gap;
  see the [fresh WHERE mapping](../SQLITE_SOURCE_MAP.md).
  The [numeric fresh hit regression](../../test/conformance/wr-fresh-right-or.test.mjs)
  now distinguishes a successful secondary range and mapped canonical lookup
  from acquisition alone. It verifies separate OR and RIGHT membership and
  uncovered supply before sorter insertion. NULL isolates the matched prefix
  and primary arm; it does not exercise a failed exact lookup or fault ordering.

- The private aggregate-window owner repair for `window4-4.1` consumes the
  ordinary GROUP sorter's certified output directly via the grouped coroutine.
  Previously the Window layer drained every surviving group into a second
  charged sorter despite identical result rows. The shared-entry control in
  `window-grouped-order-owner.test.mjs` covers the correction and retains the
  sorter when direction, collation or NULL placement differ. This is author
  evidence for the admitted coroutine route, not for the distinct surviving-group
  materialization route or combined release acceptance.

- Source-free mixed expression compounds reach the shared recursive prior
  producer, including unordered trailing ALL. The latter streams after the prior
  merge group into the common destination; its displaced eager prefix set loop
  is removed. Linked and literal arm callbacks honor coroutine destinations.
  Physical outer scalar/EXISTS source-free compounds now use the linked shared
  producer and its scalar destination/limit owner, including source-free WHERE
  predicates before destination consumption (WHERE alone no longer chooses the
  table/CTE ALL producer). Linked ordinary single-table physical RHS compounds now
  compose the existing resolved full-row producer and common merge destinations;
  its outer binding handoff is retained with independent reader allocation.
  Mixed source-free/ordinary table RHS arms now compose those same linked callbacks
  (C811 author evidence); singleton predicates precede destination/coroutine Yield.
  DISTINCT/group/window/derived RHS and other consuming
  owners remain open beyond the finite unordered single-arm physical DISTINCT IN
  caller repair ([source/behavior evidence](../research/physical-distinct-in-owner.md)). See
  [bounded author evidence](../research/scalar-ordered-distinct-merge.md).

- In the physical joined-first ordered ALL route, a complete rowid/IPK
  order proof gives A's coroutine the positioned payload directly. Explicit
  non-default NULL placement on a persistent, non-null-extended rowid scan
  still permits the requested scan direction (`wherePathSatisfiesOrderBy`);
  the merge's comparison retains that placement for the scalar B arm. The
  genuine sorted physical control unloads through a local row and copies to
  A's destination before yielding. This does not resolve retained sorter
  acquisition order.

- The bounded retained joined-first ordered ALL caller now uses positioned
  SELECT for both direct and computed outer projections. Public provenance
  follows the terminal EList, not the first joined arm's physical descriptor.
  The three-encoding retained ordered ALL tests distinguish this from the
  already admitted computed inner arm and from attributed physical columns.
  The provenance repair did not change the schedule. In the linked retained
  arm, the ordinary SELECT producer now emits the independent CTE fill before
  its ORDER setup, with invocation still at WHERE positioning. The sorter
  drains into the A coroutine payload; it and the physical reader are released
  at merge completion. This is a layout/ownership correction, not a claim that
  the fill executes before sorter acquisition. The subsequent filtered
  singular physical LIMIT-child slice replaces the reached global sorter with
  shared coroutine merge and arm-local ordering; both textual orders now reach
  comparison before publication. Public samples of the original witness had
  agreed already. Bounded positioned merges now pass each arm's independent
  capacity through ordinary EList delivery, so physical and module peers no
  longer fill unbounded before publication. The positioned adapter also admits
  direct VALUES and a SELECT over VALUES into separate bounded arms. The
  direct VALUES public name is ordinal, not the result span; legal reverse
  preserves the left SELECT’s provenance. For a retained compound, the shared
  resolver now exposes prepared VALUES terms to `sqlite3SubqueryColumnTypes`
  affinity selection, independently of public provenance and merge KeyInfo.
  The controls distinguish actual BLOB affinity from NONE on unaffined seeds,
  raw singletons and linked fallbacks in all three encodings. See also the
  `sqlite3SubqueryColumnTypes` and `sqlite3CodeRhsOfIN` source-map entry.
  The transient FROM path now prepares unordered and ordered child compounds
  before parent lookup, following resolve.c's expanded adjacent checks and final
  ORDER lookup. The focused Output regression distinguishes recursive and retained
  materialized callers by actual prepare and finish counts. Mixed physical and
  zero-source unordered ALL also reuses the linked plans for metadata and
  delivery instead of binding a detached terminal arm. These controls do not
  certify the residual delivery schedules.
  A literal RHS VALUES with ORDER BY
  is a prepare refusal, not a reverse merge. Residual collectors, including specialized mixed
  arms and other retained shapes, are not evidence of merge fidelity. In the
  separate joined-first/scalar-tail fallback, `select-joined-union-all.ts`
  retains admission and resolution but passes its arm adapters to the shared
  A/B merge: A sorts joined rows, B yields a singleton directly, and the merge
  closes its sorter at completion. The live row adapter uses
  the shared retained-source producer instead of physically opening a transient
  descriptor; its fill precedes WHERE positioning. The physical and bounded
  MATERIALIZED joined witnesses now both reach the existing A/B merge. The
  retained WHERE plan feeds only A's sorter; B yields directly. The enclosing
  bounded ordinal DESC caller now distinguishes compound ordering from physical
  scan direction. Lexical CTE lowering keeps the primary derived occurrence and
  the indexed source list aligned, so descriptor resolution sees the same CTE
  use as emission. Finalized
  fill/reader, destination and branch relationships are checked separately from
  sorter admissions at execution and typed native/public lifecycle controls.
  This does not qualify the remaining collector shapes.

- The separate bounded MATERIALIZED fallback now constructs the first fill,
  CteUse duplicate readers and outer delivery in `select-materialized-cte.ts`.
  Shared resolver and child producer adapters preserve diagnostic order and
  the enclosing destination (including the mixed JSON aggregate’s ephemeral
  input). First fills are bypassed at setup (0488); duplicates call the
  recorded fill before OpenDup (0484), while original readers use a separate
  where.c guard at positioning. Reached window producers now publish the live
  selected input estimate and positive LIMIT cap; the transient scan path is
  selected in shared WHERE and controls reader entry and back edges. An empty
  selected outer reader no longer demands its inner fill, while CROSS retains
  source prerequisites. Finalized control and pinned execution are checked
  separately. Transient automatic indexes and other producers' estimates are
  not qualified by these controls.
  The ordinary MATERIALIZED fill now uses an integer-key table without payload
  ordering or deduplication. Repeated aliases share packed records, not scan
  positions. Joined SELECTs and ordinary aggregate consumers use the shared
  resolved-source installer in `vdbe.ts`, not this fallback. The aggregate
  takes positioned rows from WHERE after fill rather than consuming yields.
  The three-encoding public control checks actual inserts before first position,
  shared backing with independent readers, skipped fills, reset and producer
  errors before reduction. Other materializers,
  including repeated immutable views, recursive/window storage and private
  merge, are not qualified by this repair.

- M32 ordinary stored-view coroutine: joined WHERE now emits the pre-demand
  `IfEmpty` branch at an eligible physical open in the outer halt domain
  (`where.c:7243–7318`). The default pinned oracle and TypeScript both bypass
  all producer demand on the empty witness (including after reset). Selected
  index opens follow their own level's table open/probe, not a bulk pre-open
  before all table readers. Controls distinguish a skipped later index, a
  covering WITHOUT ROWID secondary (no table probe), and a noncovering one
  (primary probe before secondary open). L1 extended this to rowid secondaries:
  the rowid planner previously received full-table supply instead of resolved
  demand, causing a primary open and probe even when the index owned every
  read. Clean and selectively unreadable primary roots distinguish covering
  and noncovering projections, residual demand, and LEFT null extension in
  `where-if-empty.test.mjs`. The L2 valid-file regression exposed a second
  boundary: AggInfo carried outer column locations but lost the enclosing
  occurrence's `IfNullRow` reader. Nested SELECT/aggregate bindings now
  inherit position separately from local and saved values, matching the
  pinned WHERE rewrite (`where.c:7789–7863`), without reopening the primary
  (`covering-left-null-owner.test.mjs`). This does not repair planning parity.
  The f406 GROUP follow-up fixes a separate AggInfo payload omission: physical
  rowid has its own sorted slot, fed by the positioned reader before grouping.
  `grouped-positioned-identity.test.mjs` separates that input from the saved
  representative and exercises covering LEFT, table LEFT and fresh RIGHT drain.
  The unrestricted lexical max witness now follows the linked SELECT owner:
  the enclosing producer completes its accumulator before the consuming Mem
  SELECT applies its local limit and nullable-row guard. The three-encoding
  `select-linked-aggregate-owner.test.mjs` checks both values and phase order.
  A separate preexisting mismatch in the local aggregate was masked by nonempty
  input: projection saved the positioned ancestor in the child's accumulator.
  Current-owner enrollment now leaves it positioned through child finalization,
  while retaining local bare capture, ancestor saved values and nullable guards.
  The same test distinguishes typed results from the source of the projection
  read, including the nonempty case where the old result alone agreed.
  The ordinary physical FROM installer now publishes the signed final
  SELECT estimate (`select.c:8296,8068`) on the live coroutine occurrence.
  The singleton unique-index shortcut also bypasses the DISTINCT discount
  (`where.c:6351–6428`): a WITHOUT ROWID primary-key point lookup publishes
  1, not −30. The source-gate controls distinguish EQ/IS on the complete key
  from a nonunique secondary equality and an IN list; no access path is forced.
  On M32, the DISTINCT body publishes 19 − 30 = −11, selecting the producer
  first in the parent solve at 225/209 (cost/output LogEst). The
  implicit DISTINCT-order solver and previous-key delivery now run in both
  singleton physical compiler routes (`where.c:7044–7052, 6187–6209`;
  `select.c:codeDistinct`). The selected implicit DISTINCTBY path does not
  publish a reverse traversal; the DESC-key controls distinguish forward
  implicit scans in both routes from the reverse scan with explicit ORDER.
  The witness selects the table at 46 in TS with
  loaded STAT4, as does the pinned STAT4 build after considering the index.
  The default native build omits the STAT4 scan discount (`where.c:4167–4171`)
  and selects roots 2/7 at 46 versus table at 47. Runtime/oracle profile
  alignment remains a separate obligation; the product does not disable
  STAT4 for this query. The original parent order now agrees independently
  of that child access difference; the nonempty control exercises the child
  on both executions. The previous-key path does not implement native `where.c:7560–7589`
  stat1-gated duplicate prefix skip-ahead, nor the general UNIQUE/explicit
  ORDER BY/multi-loop DISTINCT proofs.
  See the focused `where-if-empty` and `where-distinct-access` controls.

- An admitted scalar aggregate over a bounded derived SELECT now uses the
  linked expression destination and shared aggregate coroutine input. Public
  controls distinguish child limit exhaustion, zero scalar demand, output
  OFFSET after reduction, and streaming error order from MATERIALIZED fill.
  The aggregate consumer now tests eligible WHERE terms before the first
  producer request; false/NULL reach empty-input completion without evaluating
  the child. Row-dependent and volatile terms stay in the consumer loop.
  The simple table coroutine uses the ordinary retained-result mask
  (`select.c` tag 0440): requested rows still reach reduction, while the mask
  preserves consumer and ORDER BY demand, including SQLite's shared TOPBIT
  for zero-based result ordinals 63 and above. Lower slots remain independent.
  Original projection validation and parameter identity precede published code. DISTINCT and other
  excluded shapes are not masked by this change.
  This does not migrate the unbounded inline expression shortcut. Eligible
  ordinary singleton and join readers apply tag 0230 before retained demand.
  The original child ORDER is resolved before an inessential ORDER is dropped;
  child LIMIT still keeps ORDER live. Sources at or before NATURAL or USING
  retain their export descriptors for key binding; the splice does not transfer
  this join domain. The retained resolver binds the first eligible left export,
  or an ordered prior-USING coalesce when the SrcList contains RIGHT/FULL.
  The match program consumes those bindings rather than looking the names up again.
  The mixed table/JSON caller lowers them as ordinary resolved column expressions,
  not as raw storage reads: this preserves default values in older short records
  during matching as well as in expanded star projection. The leading plain
  derived rowid projection in the mixed JSON join uses its resolved child plan
  and a per-execution table destination in both scalar and aggregate consumers.
  The aggregate scan calls the retained fill after the LIMIT gate; the zero
  bound, first-step child error and successful reset/rebind controls use all
  three encoded images alongside the filtered and altered-export witnesses.
  For mixed JSON RIGHT/FULL, both the SELECT caller and the direct AggInfo
  caller install unspliced operands through the shared retained-source owner.
  Ordinary derived and MATERIALIZED CTE terms coexist in either FROM order;
  CTE aliases share materialization by declaration use, not by source name,
  and each occurrence keeps its own reader.
  The matched scan and unmatched pass share that reader; no persistent open
  targets the transient descriptor. The three-encoding regression exposes
  both unmatched sides and also exercises a retained RHS, a shared SELECT
  destination, and the AggInfo LIMIT-before-demand gate.
  The positioned hidden USING tests selected inputs and copied RHS scans.
  Bounded prefix null-rejection fixes the tested RIGHT/FULL error ordering,
  and a fixed TEXT literal can supply the selected hidden input while competing
  terms remain predicates. Reached traces distinguish the early fixed-input
  Filter from a prefix scan that rejects all rows before Filter. Legacy text
  BLOB and JSONB controls distinguish hidden output types; the range and unary
  IS NULL controls cover the constraint-index cutoff independently of argv
  selection. General hidden USING selection and native flattening are not qualified.
  The explicit LEFT splice preserves child predicate
  match ownership and guards substituted computations on NULL extension.

- The bounded ordinary table aggregate ALL admission repair exercises the
  existing retained coroutine and top-level Output destinations. It covers
  FROM/index and wildcard expansion, including nested scalar SELECT expansion
  before `pPrior` and ahead of (not as part of) column resolution, expanded
  adjacent width/diagnostic precedence and finalized HAVING before OFFSET and
  projection, not expression-linked SELECT/VALUES diagnostic reconciliation
  or ordered/set/positioned consumers. See the
  [public three-encoding controls](../../test/conformance/aggregate-union-admission.test.mjs).

- Physical-table projection compound IN now reaches the shared linked SRT_Set
  caller instead of the scalar-only guard. Ordered merge retains resolved outer
  arm context and caller limits. Scalar and wide IN consumers now share prepared
  ORDER COLLATE conversion descriptors (transient derived affinity/collation),
  repairing the physical caller's reproduced raw-RHS descriptor divergence.
  Descriptor derivation also retains linked outer arm contexts; schema-only
  re-resolution caused the C789 correlated-conversion regression, now covered by
  nine SQL controls across three encodings (author evidence, not acceptance).
  This is a bounded caller transfer, not table-arm
  compound or whole-layer certification; evidence and retained failures in
  [caller research](../research/scalar-ordered-distinct-merge.md).

- [SQLF-0005 original query4](../research/sqlf0005-window-vector.md) is already
  green on G69; durable three-encoding regression/export is independently accepted by
  O21/c58. No runtime repair or cause claim;361 rows retained, OPEN356→355.

- R3-DE-1 found TableCursor Last and seek→movement eagerly read unrelated
  subtrees despite valid-file matrix passes. The storage-owner correction replaces
  descriptor materialization with selected ancestry and rejects empty reached
  children in positioned TableCursor. That historical correction did not cover
  the separate forward table scan or index cursor. Historical synthetic sparse
  acceptance was not native-valid.
  [Correction/evidence](../research/card-d-d-table-movement.md); bounded affected
  acceptance is established by [reviewer50](record:///status.md?card=card-d-e&v=50),
  [Y4](record:///status.md?card=card-y&v=4) and
  [root review34](record:///review.md?card=project&v=34) at G65 c7947b1c.
  Y4's installed storage tar qualifies that G65 runtime, not G67 or all R3.
  Original reds and failed-input/guard chronology remain.

- The finite R4 parser-limit persistence/schema/reprepare correction accepted
  at H65c8771/[review11](record:///review.md?card=card-h&v=11) is integrated in
  G67 9c417a05 and qualified by [Y6](record:///status.md?card=card-y&v=6) and
  [root review35](record:///review.md?card=project&v=35), not awaiting integration.
  [Finite matrix](../research/h-b-r4-finite-matrix.md) preserves original failures.
  Y6's exact successor artifact does not qualify every R3/R4 family or final1.0.

- [H review12](record:///review.md?card=card-h&v=12) accepts named materializer
  representatives: sorter, DISTINCT, GROUP input sorter, physical retained CTE,
  populated Window frame and selected-IN movement. Actual owner midwork abort,
  saved reset/finalize errors, balanced logical release and replay/reuse are
  distinct from preabort/zero-cap admission. See the [outcome matrix](../RELEASE-1.0.md#finite-r4-materializer-outcomes)
  and [source/receipt evidence](../research/h-b-r4-materializer-matrix.md).
  Integrated G68 4d6e0a0c/tree01a6daaf is accepted by
  [root review36](record:///review.md?card=project&v=36); original sevenpath
  overlay163eaaed was not a complete product tree. Runtime is unchanged from
  G67, retaining exact Y6 applicability, not a new browser/materializer run.
  Wider frames/functions/encodings, compound/recursive routes, cross-compositions,
  late-cap attribution and native resource/allocation parity remain unqualified;
  native binding-limit and R1–R7 obligations remain open.

- Selected-IN scalar/vector, correlated rebuild and bounded direct RHS-index
  reuse exist in G55's shared producer/loop and `compileSelectedInRhs` consumers.
  Former blanket absence claims are superseded, not global planner acceptance;
  see the [current admission](../TRANSLATION.md#selected-select-in-loop).
  Brief176 corrects the earlier singleton-list producer at `parse.y:1514–1526`:
  the constant/nonvector branch stays first, then a surviving bare SELECT
  transfers to ordinary membership before resolution. The parser retains
  original label tokens; selected and residual consumers share the existing
  linked width and comparison semantics, without admitting wrapped SELECTs
  as bare SELECTs or extending planner eligibility.
- On the integration baseline `7b6ae679`, represented ordinary literal-list
  `m_abc` joins already support the selected `a` equality plus `b IN (1,3)`
  path. The earlier atomic-rejection allowance is stale for that shape.
  The [joined-IN companion](../CONFORMANCE.md#joined-ordinary-index-in-companion)
  distinguishes its two-field native EQP from same-field residual IN and
  checks typed rows, metadata, and exact private TS access across reset. This
  is bounded differential evidence, not new frozen credit or broad planner
  fidelity; the independent partial/expression gates are unchanged.
- Keep sourceRow snapshot policy caller-owned: physical/module payload and
  identity by default for AggInfo, modules-only for the window caller. The
  global module-only filter broke mixed JSON/metadata physical aggregate consumers.
  Live Mem charges remain; cache85-byte boundary and done-time context release
  are finite logical-accounting evidence. The
  [owner correction](../research/card-s-i/window-owner-correction.md) does not
  certify whole-window, installed/browser or full-matrix acceptance. The
  [historical carrier companion](../research/merge-provenance/window-carrier-work-note.md)
  records the earlier submitted carrier, not replacement current policy.

- The [explicit EXCLUDE comparison](../TRANSLATION.md#windows-and-private-storage)
  separates explicit `TK_NO` application scans from implicit snapshot drains.
  Whole-extent and cumulative ROWS scans share finalization, but the prefix
  must stop at the inclusive output row even with lookahead already cached.
  The bytecode and typed native controls cover these schedules and their
  partition boundary/EOF callers. The bounded unpartitioned ROWS CURRENT ROW
  exclusion now shares that destructive application contract; it gates normal
  returns on the following offset and retires spent start rows after handoff.
  Bounded ROWS `NO OTHERS` now uses that return as well, and ordered current
  GROUPS `NO OTHERS` finalizes independently for each peer output. Explicit
  suffix ROWS through unbounded following finishes the partition end before
  seeking from the moving start and finalizing each output. On flush
  exhaustion the shared frame cache clears before producer EOF, not at
  statement teardown; a descending outer ORDER BY control checks the live
  cache at the first published row. The finite same-direction ROWS
  `NO OTHERS` paths likewise use independent applications for normal and
  flush returns rather than the implicit inverse/snapshot owner. Typed
  native, topology, and interruption controls cover the represented paths.
  Other explicit
  schedules, surviving-group materialization, and independent compatibility
  acceptance are not established by these comparisons.
- The [A11 G91 follow-up](../research/window-owner-reconciliation.md#a11-follow-up-on-g91)
  distinguishes passing original public witnesses from divergent emitted key
  values and prefix flags. Independent c60 also found wrong row order when a
  result alias shadowed a producer column. The successor uses effective
  result keys before prefix proof in both layer counts, with native row-order,
  collation and child-key controls. Independent c61 found a separate retained-
  sorter error after resolution: distinct evaluations for key and payload.
  The repair copies the projected slot into each result-owned key, verified
  by emitted registers and a pinned sorted-projection invariant. Author
  repair evidence is not independent or combined acceptance.

- Window DISTINCT was still a resolver check on the initial sole-G93
  replacement. Move it to the function reduction (`sqlite3WindowAttach`),
  retaining the subsequent `sqlite3ExprAddFunctionOrderBy` error for a
  nonempty OVER call. This restores construction timing even when an
  earlier SELECT expression would otherwise fail name resolution. The linked
  public caller correction removes the inherited independent descendant scans:
  they could pair a nested aggregate's DISTINCT with an outer OVER before the
  resolver ran. Both initial prepare and saved-SQL reprepare now rely on the
  occurrence-local construction rule, with public CTE and expiring Window
  controls in `window-prepare-ownership.test.mjs`.

- c68 found that both G93 and a63 chained every WINDOW declaration in the
  resolver after source lookup. That rejected valid first declarations and
  let missing sources mask real append errors. `parse.y:1985–1998` carries
  the first member through and chains only appends against predecessors.
  The repair moves that operation to the generated reductions. Direct named
  OVER still copies fields without following a base; inline OVER uses the
  shared chain operation against the completed list. Ordinary resolution
  walks only the effective expressions at use. The parser and three-encoding
  public controls cover both masked errors and successful typed rows.

- A separate resolver finding, reproduced on G93 (`8dc6c607`), concerned prepare diagnostic
  precedence, not A11 sorter ownership. The repair moves effective Window
  update and list resolution to the consuming function; the original nested
  FILTER test and the composite-expression abort control distinguish those
  branches. The callback distinction also applies to parser-lowered function
  forms and explicit IS/IN child visits. A generic Lemon-operator cutoff
  would hide applicable child diagnostics; an IS path limited to prior errors
  would also miss RHS-first lookup for valid aggregate FILTER. The shared
  callback binds the RHS leaf before the cutoff and preserves ordinary
  fallback and literal-vs-column truth handling. Correct binding requires the
  transient producer to expose `column<N>` for truth-like result names
  (`select.c:2287–2291`), before collision handling. Keeping the original
  alias there incorrectly bound the RHS and retained the prior FILTER error.
  The bounded qualified-view caller then carries the computed exposed name
  through the existing G93 pre-substitution display field. Retaining only the
  substituted expression would report the physical name for explicit-list
  collisions and inferred fallback alike. The same three-encoding metadata
  test retains ordinary view, alias, origin and lifecycle controls. See the
  [current source map](../SQLITE_SOURCE_MAP.md). These checks do not establish
  percentile execution, broader view admission, or Window29 credit.

- Preserve accepted bounded t/s/r/o/k outcomes and subsequent submitted corrections;
  no blanket first-SELECT, window, multi-source or JSON-unavailable gate remains.
- Binding has no public input-byte ceiling; maxResultBytes is result-only. Native
  input-limit and replacement-error parity remain gaps (A21).
- Metadata identity, generic loops, database_list joins and represented Window
  consumers supersede restoration-era blanket gates. Seven finite declarations
  do not imply generic virtual-table/planner parity. Finite metadata acceptance
  at `404b6d00` (tree `f2bdce253622`) remains distinct from JSON restoration at
  `c31af30db11d64c3d6245873899a3fd78e2406f8`; original independent-review
  attribution survives in the historical archive. Neither closes broader
  lifecycle, integration or release obligations.
- The separate finite ordered table-containing ALL producer is composed in
  `select-ordered-union-all.ts`, using the same destination for merge or sorter
  output on the live builder. This extraction neither migrates the shared
  scalar/set mechanics below nor repairs retained metadata or admission.
- The source-free scalar Mem homogeneous ordered ALL/UNION/EXCEPT/INTERSECT and
  unordered non-ALL callers, plus homogeneous source-free non-ALL Exists callers,
  are migrated to existing per-arm coroutine merge. Exists drops explicit ORDER
  before synthetic set ordering and retains caller-owned false/limit/cache.
  ALL/VALUES Exists drops ORDER before dispatch and streams sequentially into
  shared Exists output, with false initialization inside Once and normalized
  scalar limits; this route no longer owns an eager ORDER sorter.
  Homogeneous source-free non-ALL and ordered ALL IN use the same producer into shared Set,
  preserving full RHS LIMIT/ORDER, prepared-output affinity/KeyInfo (including
  ORDER COLLATE transient-column conversion) and existing InSet NULL lookup;
  final set storage is not a defect. Unordered ALL/VALUES IN shares one Once
  around final Set initialization and sequential production. Prepared RHS
  affinity and CollSeq come from the terminal prepared EList. The Brief41
  producer replacement retains the parse-time FROM wrapper on a compound RHS
  with an internal prior chain; the previous C923 candidate exposed a raw tail
  COLLATE through it. Ordinary compound equality still selects the first
  available CollSeq over prepared arms, independently of the caller's Set key.
  Correlated callers omit Once. It remains sequential, not a forced merge.
  [ALL evidence](../research/scalar-ordered-all-merge.md),
  [set branch evidence](../research/scalar-ordered-distinct-merge.md).
  Other identified eager compound routes remain an unresolved source-alignment/
  ownership gap, not an approved exception or platform necessity. See the guide's
  surviving finite materialization section and card-t status96. Pinned merge uses
  same-VM coroutine registers/PC, already available in TS. The reached ordered
  merge graph is now generated by `select-compound-merge.ts`, with caller-side
  resolution and leaf compilation still bound in `vdbe.ts`. This moves branch
  ownership only; it does not close the eager routes or change admission.
- SQLF-0001 has exact-fixture acceptance; [T review62](record:///review.md?card=card-t&v=62)
  accepts SQLF-0004's original three encoding members as already fixed on G68 by
  exact-DISTINCT production, preserving historical native153/TS1. The
  [regression/evidence](../research/sqlf0004-all.md) supports only that ID;
  all361 rows remain, mandatory OPEN357→356. SQLF-0002/0003/0010 stay OPEN;
  SQLF-0003 partial and89/117 evidence-only do not imply group closure.
  Roadmap/release obligations remain.
- The private Brief44 CF03 repair uses complete linked physical aggregate ALL
  producers for Mem/Exists and preserves the separate retained v930 commit.
  The original CF03 and new Program controls cover this bounded shape, not
  linked VALUES diagnostics, general compound composition or landing.
- Brief45 corrects the inherited retained/physical collision in the private
  chain: the complete ALL owner allocates live scan cursors in the caller's
  builder while preserving enclosing expression bindings. Its value and Program
  controls are author evidence, not independent qualification.
- Brief46's private candidate on ledger tip `7617b8b1` moves the complete
  unordered ALL schedulers and shared stops into `select-union-all.ts`.
  Per-arm compilation, ordered and narrow compound routes, and statement
  execution remain in the VM module. The extraction itself did not repair
  the bounded top-level or derived ungrouped aggregate ALL admission gaps;
  see the separate bounded semantic repair above. Brief150 on J39 addresses
  the still-reached physical callers: the physical Output owner and ordinary
  compound FROM prefix keep preflight but dispatch into the common TK_ALL
  walk. The former shares positioned OFFSET delivery; the latter yields to a
  live consumer rather than owning a second unordered schedule. The J39
  adapters already emitted into a live builder; this is not evidence that
  they previously relocated completed child programs. Brief151 corrects two
  inherited prepare divergences in the FROM prefix: the shared resolver checks
  expanded width at each adjacent link before visiting the next prior arm, and
  missing-name diagnostics preserve written qualification. Child preparation
  remains ahead of parent lookup, including on LIMIT 0. This does not close
  the affinity, flattening or general compound ORDER lowering findings.
  Brief152 corrects the inherited ordinary unordered physical Output prepare
  divergence at both entries. Brief153 extends expanded adjacent preparation
  to physical set admission, ordered ALL merge projection, and mixed grouped
  ALL publication. The affected callers consume written-index bound plans,
  including when the ordered ALL prefix probe declines to the table owner;
  Brief154 addresses the remaining duplicate ORDER matching at that fallback:
  the matcher uses copied probes over prepared arms and merge consumes the
  table owner's decision. Brief155 carries that decision and the same resolved
  arms from physical derived preparation into coroutine delivery when the
  literal prefix declines. Brief156 separates first-arm transient lookup from
  terminal origin metadata and declines ordinary prefix emission for aggregate
  arms, reusing the bounded aggregate sorter and coroutine. The prepared mixed
  path follows the same per-arm dispatch even when only a later arm aggregates;
  ordinary arms use the ordinary row owner and share the prepared sorter key.
  Expression delivery and named aggregate ordering remain separate admission gaps. The alternative-
  collation sorter still retains an unordered set child. Broader ordered,
  joined, retained, and aggregate shapes remain separate.
- Author-green VALUES, substitution and Window/CF03/CF04 evidence alone is not
  combined independent acceptance. Historical reds, timeouts, unrun inputs,
  package/browser gaps, refusal/resource facts and pending release gates survive.
- The 018821ec-based [Window destination and producer-order repair](../research/window-exists-destination.md)
  is separate author evidence: 27 inputs per encoding, with 22 comparable runtime
  cases and one traversal control executed three times, and four prepare errors.
  This does not rescore earlier matrices or close Window/compound composition,
  no-order scan parity, or release gates.

Use each archived named finding with its exact revision and current source before
asserting closure or persistence. No new upstream credit, integration acceptance
or publication follows from this index.

## Reconciliation provenance

Complete pre-reconciliation text, staged/work deltas and exact layer identities are preserved in the [G56 historical archive](../research/merge-provenance/g56-doc-layers.md). Historical statements do not override current contracts. Proposal adoption and root dirty-intent disposition remain separate.
