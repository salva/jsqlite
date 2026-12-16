# Public API contract

Status: implemented browser-safe read-only API with bounded progressive SQL
admission. [SPEC](SPEC.md) owns the product target; temporary implementation gaps
are not exclusions. Public declarations are authored in `src/index.ts` and emitted
to `dist/index.d.ts`. The contracts below describe represented producer branches,
not arbitrary cross-feature composition. Historical contracts and runs remain in
[card-u history](research/card-u-history/README.md) and the
[complete reconciliation archive](research/merge-provenance/g56-doc-layers.md).

## Expression and linked-result semantics

On represented selected persistent scans, a matching expression can be read
from the index instead of evaluated against the table. Index records do not
preserve JSON subtype. A subtype-sensitive consumer can require recomputation;
for a compound scalar subquery this requirement attaches to its terminal
result list, not all UNION ALL arms. A value read from a serialized sort
record likewise does not retain subtype. These rules do not change result
storage classes or add a public index-selection interface.

Registered ordinary scalar names can use identifier quoting; lookup uses the
decoded name, while an unaliased result label retains the expression's original
spelling. In represented scalar arithmetic and comparisons, SQLite's nullable
operand guard can skip evaluation of a subquery; a skipped subquery cannot raise
an execution error. `IS`/`IS NOT`, row-value comparisons, and the synthesized
comparisons in simple CASE and BETWEEN have separate rules. In particular, a
NULL saved operand does not by itself suppress an entered bound or WHEN
subquery. Only the selected CASE/IF result expression is evaluated. Explicit
`COLLATE` on a WHEN condition can require computing the condition as a value
before testing it. In represented WHERE and ON paths, top-level conjuncts are
instead tested separately, so a failed term can skip a later erroring term.
Projection and ORDER BY expressions in mixed table/module queries are values,
not predicates; a false AND operand does not necessarily skip the other operand.
An aggregate FILTER is a separate condition, not part of the SELECT's WHERE.

Represented ordinary single-reference recursive steps use linked resolution and
positioned Current registers through the shared SELECT WHERE/EList/Queue owner.
Qualified names are resolved, not stripped to final spelling. Recursive
aggregate/window/multiple-reference restrictions remain in force. This does not
extend generic recursive FROM admission. Ordinary enclosing single-source
consumers use the resolved coroutine/table SELECT owner for WHERE, projection,
DISTINCT, ORDER and outer LIMIT/OFFSET, independently of body queue limits;
specialized compound/group/window/multiple-source owners remain separate. See
[finite step evidence](research/cf04-current-step.md) and
[enclosing consumer evidence](research/cf04-enclosing-consumer.md).

Represented row-value `BETWEEN`/`NOT BETWEEN` uses ordinary field comparison
semantics (including NULL, affinity and COLLATE), saves the left once, and
rejects incompatible widths. CASE/WHERE consume the same structured expression;
this is not general row projection or universal vector composition admission.
[Bounded source/native evidence](research/row-between-repair.md).

Simple CASE can save a tuple or a linked SELECT row and compare it with each
WHEN using ordinary row equality. It saves the base once, retains field
comparison semantics and skips THEN on false or NULL. THEN and ELSE remain
scalar. In represented physical SELECTs, a correlated comparison or CASE can
read outer columns even if they are referenced only inside the linked SELECT;
index coverage is checked against those reads as well.

SQL INTEGER hex literals use SQLite signed64 bit identity (for example,
`0xffffffff9b0a1fae` is INTEGER -1693835346). Oversized hex and unary negation
of minimum signed64 hex fail preparation with SQLite errors; decimal overflow
and decimal-text CAST retain their distinct conversion semantics. Bind values
are storage values, not SQL-token hex spellings. [Bounded native/source evidence](research/signed-hex.md).

Represented scalar/EXISTS/IN expression children containing multirow VALUES retain
enclosing resolved column bindings per row. Preparation resolves names and checks
row widths across the whole VALUES list even when the destination stops early.
For a finite source-free scalar VALUES list with only linked rows, the implicit
scalar limit generates only the first projection; it does not remove parameter
slots in the remaining SQL. Names, function signatures and producer row widths
are still validated in skipped rows and their nested SELECTs. Scalar and IN
consumer width checks do not run inside those skipped projection trees. This
shortcut does not apply to prepared VALUES coroutine spans or window-bearing VALUES.
For window-bearing VALUES, the general compound path schedules the rows in SQL
order and applies the destination's bound before entering the next row. A local
window belongs to its own row, not to the result metadata for the whole list.
Names are resolved before execution, even for an arm the scalar bound will skip.
An EXISTS destination for the window-bearing chain does not consume scalar or
IN operand widths inside its unused projections.
EXISTS can skip a raw row's
projection, but a prepared VALUES coroutine evaluates its payload before yielding
presence. Scalar values come from the first accepted row; declared type and origin
are separate from the prepared affinity and collation used by comparisons and IN.
A generated compound RHS column uses derived-column semantics, not the explicit
COLLATE or affinity of its last VALUES row. A single retained source-free finite
VALUES/UNION ALL/UNION child can feed the positioned parent SELECT. Child ORDER,
LIMIT and OFFSET act before the parent projection or IN insertion; UNION identity
is computed on the child result keys, before parent Set affinity. Child bound,
result-width and compound ORDER result-term validation still precede parent
projection resolution even when the parent will never pull a row. In the admitted
unordered ordinary-table UNION ALL paths, a qualifying row skipped by OFFSET
need not evaluate its projection (unless needed for DISTINCT), and an exhausted
LIMIT suppresses execution of later arms, not their prepare-time validation.
For admitted single-source physical Output, preparation checks adjacent widths
from right to left, after wildcard expansion and each term's name resolution.
This includes ordinary UNION ALL, the physical set and ordered ALL merge paths,
and mixed grouped ALL. Named ORDER BY in the physical table fallback uses the
same prepared arms and passes the matched result slots to merge without a second
ORDER match. LIMIT 0 does not bypass preparation; delivery order and
parameter numbering are unchanged.
For an isolated ordinary consumer of an explicit derived table or immutable
view, a body joining physical tables with INNER/CROSS can supply projected
columns from each joined input. When a child LIMIT must precede the consumer
filter, the retained child delivers rows before that filter rather than
moving it below the LIMIT. A child ORDER that must precede a function or scalar
SELECT in the consumer projection can also retain the child without LIMIT.
This does not imply support for arbitrary joined view bodies or enclosing join
combinations.

For the ordinary table compound FROM prefix, child expansion, the right-to-left
name walk with adjacent width checks, and child ORDER binding precede lookup of
the outer projection. When the literal prefix declines, the coroutine uses the
same prepared arms and matched ORDER slots. Nested transient compounds also
check each expanded adjacent width before parent projection lookup, whether or
not the child has ORDER BY or LIMIT 0. A missing-column diagnostic retains written qualification
rather than inserting the transient alias. This prepare order does not change
written UNION ALL delivery order or positional parameter numbering. Retained
unordered UNION ALL with ordinary table and constant arms uses the same
first-arm names and terminal-arm origin rules.
After name
resolution, preparation checks explicit collations selected by the retained
FROM column type information, including a generated compound RHS wrapper's
own FROM projection, even with `LIMIT 0`. A missing name wins
before that check; a missing selected collation wins before the unsupported
correlation diagnostic. FROM expansion
uses the leftmost projection: a raw `VALUES(p.id)` projection exports `id`, while
a packed constant VALUES span exports `column1` for the first field. This naming
rule does not authorize evaluating a VALUES FROM child against an enclosing row.
The declaration and origin of a direct reference to the retained column follow
the terminal prepared projection, not the first row or the row returned by LIMIT.
The containing SELECT can still use supported correlated expressions. Set production
must still exhaust the rows demanded by its RHS before probing, including reached
errors. A positioned IN RHS over a single finite noncompound VALUES FROM
source can read an enclosing positioned row. It rebuilds the Set for each
invocation, rather than sharing a previous row's membership. An unsorted,
nondistinct single-column scalar subquery over the same positioned source
returns the first qualifying value (including NULL), or NULL if no row remains
after LIMIT/OFFSET. The scalar path stops pulling at that row; OFFSET can skip
its projection but still needs to pull the child row. This does not admit
correlated retained EXISTS, ordered scalar consumers, correlated retained
compounds, INTERSECT/EXCEPT in this positioned path, or general retained
compound producers. The wider ordered
UNION merge admission is local to that positioned FROM input; the existing
standalone and direct-expression prepare restrictions are unchanged.
[Bounded source/native evidence](research/linked-values.md); this is not arbitrary
compound/window composition or whole-product acceptance.

A singleton IN list whose only expression is a SELECT in transparent parentheses
uses the same membership rules as a direct `IN (SELECT ...)`, including RHS
width, affinity and collation. `NOT IN` retains its polarity. A list with
multiple items or a wrapper that changes the SELECT expression, such as
`COLLATE`, does not undergo that transfer. Result labels retain the SQL spelling.

Represented ordinary table-containing unordered UNION ALL scalar/EXISTS children
compose aggregate arms through the shared SELECT destination owner, including
empty groups/HAVING and normalized child LIMIT/OFFSET. Preparation validates
later arms even when execution stops at the first accepted row. Retained
single-source GROUP/aggregate producers also feed scalar FIRST and EXISTS,
including zero-source GROUP BY. Empty scalar results are NULL; EXISTS reports
INTEGER presence independently of projection values. Producer GROUP/HAVING/order
and LIMIT/OFFSET retain ownership. GROUP private entry admission precedes output
LIMIT; reducing LIMIT does not promise less grouping storage. Composed consumers
share limits, saved errors, reset/rebind, cancellation and reservation refunds.
For admitted lexical scalar expressions, aggregates belong to the SELECT whose
input they reference, even if the call is written in a deeper SELECT. The owning
SELECT finalizes over its input before the consuming scalar SELECT applies its
own first-row limit; an empty consumer still yields NULL.
An admitted scalar aggregate over a bounded derived SELECT consumes the
child's ordered and bounded rows before scalar delivery. A zero scalar LIMIT
can skip that input altogether; an output OFFSET can suppress delivery even
after reduction. A deterministic WHERE term independent of the child row may
also skip input on false or NULL, but still yields the empty-input aggregate
result when there is no GROUP BY. Neither changes the child's own LIMIT or OFFSET.
For eligible simple derived producers, a requested row need not evaluate unused
result expressions. A slot referenced by the consumer or by the child's ORDER BY
remains live. Demand from either source for a zero-based ordinal at or above 63
keeps all slots in that range live. Pruned slots still undergo prepare-time
validation.
The admitted unordered ALL destination schedules include top-level rows,
scalar values, presence, and derived coroutine rows. LIMIT zero and exhaustion
of the shared bound can skip later arm execution, not later arm validation.
Bounded unordered ordinary single-table UNION ALL arms with a local ungrouped
aggregate are represented for top-level Output and a single retained derived
source. Within that path, FROM/index and wildcard expansion visits nested SELECT
expressions before advancing to the preceding arm; child column resolution still
follows the owning name-resolution context. Physical single-table compounds in
this path also support arm-local GROUP BY (and HAVING via the grouped SELECT
producer), including ordered ALL and set merges. Compound ORDER and bounds
apply to the combined stream, not the input rows of a grouped arm. For unsorted
ALL, a skipped ordinary non-DISTINCT row does not evaluate its projection;
grouped rows still evaluate HAVING before OFFSET. Public and retained grouped
compounds resolve root LIMIT/OFFSET names before arm result names and resolve
compound ORDER against the linked result lists. This does not admit arbitrary
joined or derived-source grouped compound arms.
The separate finite ordered ALL producer shares a live builder for standalone
rows and admitted retained coroutine rows. It binds its leaf producers to the
same SELECT merge emitter used by admitted UNION, EXCEPT and INTERSECT callers.
This ownership does not widen ORDER
resolution or general retained projection admission. For the filtered
retained LIMIT case, a direct VALUES peer has ordinal `columnN` names if
leftmost. A SELECT over VALUES can be the right peer; bare RHS VALUES
followed by ORDER BY is a syntax error. Public declaration and origin still
follow the resolved result expressions, not the sorter keys.
In a physical enclosing SELECT, a single retained limited FROM producer can
feed an implicit aggregate for IN or EXISTS. The producer LIMIT is independent
of consumer LIMIT/OFFSET. IN uses the finalized value and ordinary membership
rules; EXISTS tests admitted output even when the aggregate input is empty.
Resolved output ORDER is not sorted for this implicit group; EXISTS still
validates ORDER names before dropping it.
In the ordinary scalar derived SELECT path, qualified-star results expose the
prepared column names and metadata. Producer ORDER ordinals count the expanded
columns, and the retained LIMIT applies before a saved outer filter, including
qualified references to retained fields inside a nested predicate. In admitted
ordinary retained queries, a computed field beside an expanded star keeps its
prepared position through sorting and yields the computed value, not a key or
neighboring field. For the retained immutable-view projection, derived column
names come from the exposed projection, while origin metadata can still name
the underlying table columns. Each scope
checks for a matching column, not just a matching qualifier: a local match wins,
ambiguity is an error, and zero matches allow lookup in the enclosing scope. This
does not widen linked flatten or arbitrary derived expression admission.
Arbitrary derived expression projections and unrepresented compound/window/
recursive compositions remain typed temporary errors, not partially delivered
results. [CF03 evidence](research/card-t-c-cf03.md) and
[GROUP inventory](research/retained-group-delivery.md) bound these contracts.

Physical/JSON Window inputs now enter the shared Window rewrite before scalar
module projection, retaining positioned sourceRow payload and independent rowid.
Finite typed/full-metadata and lifecycle author evidence, source comparison and
remaining acceptance gates: [mixed Window correction](research/mixed-json-window/README.md).

## Read-only metadata PRAGMA (bounded consumers)

`index_xinfo` lists physical fields of a WITHOUT ROWID index. For the primary
index this omits VIRTUAL columns and includes non-key stored columns in
declaration order. `table_xinfo` still describes logical columns, including
VIRTUAL columns. `index_xinfo` preserves collation spelling and reports suffix
directions from the physical layout, not from the logical PK alone. Legacy
schema formats below 4 do not honor index DESC declarations. This does not
guarantee that a query using the index is executable.

The seven admitted metadata modules expose independent cursor `rowid`, `_rowid_`
and `oid` aliases (first row 1), not visible cid/seq. Real physical columns retain
name-resolution precedence. Singleton, linked scalar, representative joins,
aggregates and single-module window inputs carry the real identity through the
existing VM owners. Hidden arguments use SQLite value-text/NUL-prefix conversion;
only selected hidden-EQ constraints are omitted from residual WHERE/ON checks.
This finite contract does not admit arbitrary module compositions or claim
exhaustive lifecycle/error/budget parity. [Identity evidence](research/card-e-n-pragma-red/IDENTITY.md).


Bounded SELECT consumers admit `pragma_database_list`, `pragma_table_info`, `pragma_table_xinfo`, `pragma_index_list`, `pragma_index_info`, `pragma_index_xinfo` and `pragma_foreign_key_list` through genuine module declarations and shared MetadataFilter/Next. `pragma_database_list` has no hidden columns and accepts zero arguments; the other six declare hidden `arg`/`schema`. Resident main/temp filenames are empty strings, never Fetch URLs. Canonical visible-star expansion precedes mixed-source ORDER ordinals/aliases and result metadata. This is finite module admission, not general virtual-table planner parity; represented generic loops and independent identities use the current metadata cursor owner; unrepresented compositions remain temporary unsupported. Other pragma functions remain unadmitted.

`PRAGMA [main.]table_info` and `table_xinfo` accept omitted, parenthesized or `=` table-name arguments through pinned Lemon command semantics. Immutable catalog columns lower to ordinary VDBE literal loads/ResultRow, preserving logical declaration order, compact visible cid, generated hidden 2/3, PK ordinal and retained default span. Explicit temp is empty; absent databases error. Views derive names and types at prepare through the existing stored-view SELECT expansion/resolution owner, without executing rows. View columns do not inherit base PK, notnull, defaults or generated hidden flags; explicit names, duplicate-name disambiguation, nested/circular views and NONE versus BLOB affinity follow the same source graph. `index_list`, `index_info`, `index_xinfo` and `foreign_key_list` consume the same linked catalog graph: linked index order/origin/partial flags, logical column ordinals versus physical suffix fields, expression/rowid sentinels, key bits/collations/direction, and reverse-declaration FK order/actions. WITHOUT ROWID table names may denote their PK index.  `database_list` reports the resident immutable memory snapshot as main with empty filename (not the Fetch URL or native-oracle path); explicit temp PRAGMA preparation opens an empty temp metadata state, subsequently listed with empty filename. Unknown names absent from the pinned pragma registry prepare as zero-column no-ops, even with arguments; known untranslated names remain unsupported. No mutating or extension operation is enabled. This is bounded common metadata coverage, not arbitrary PRAGMA support. Source/verification and outstanding coverage: [card-e-n repair evidence](research/card-e-n-pragma-red/REPAIR.md) and [VIEW derivation](research/card-e-n-pragma-red/VIEW.md).

`SELECT` admits bounded `pragma_table_info`, `pragma_table_xinfo`, `pragma_index_list`, `pragma_index_info`, `pragma_index_xinfo`, `pragma_foreign_key_list` and `pragma_database_list` sources: sole-source projection/filter/order, positional or usable hidden `arg`/`schema` equality arguments, and physical-table/catalog-left INNER or LEFT correlation. A shared real Table/Column/view metadata producer feeds statement-owned Filter/Next cursors and ordinary expression, predicate and ResultRow owners, without nested public prepares. Ready outer INNER WHERE/ON terms run before correlated Filter; LEFT ON and NULL completion stay separate from WHERE. Visible types are absent; hidden argument columns retain native empty declared types. Runtime schema errors and reset/finalize follow the common VM lifecycle. Explicit temp is empty. Metadata rowid aliases follow the bounded identity contract above; linked resolved-expression consumers retain generated outer-column dependencies and positioned storage bindings. Bounded physical-left INNER/LEFT scalar metadata consumers now use the shared resolved WHERE producer, including generated VIRTUAL/STORED Filter arguments, generated schema arguments, projection and predicates. Generated expressions retain SELF dependency identity, physical storage positioning and NullRow-before-evaluation. Aggregate consume callbacks enroll positioned source payloads and independent rowids through the same resolved WHERE producer before AggInfo consumption; bounded count/sum and grouped/HAVING consumers retain generated argument and storage lowering. This is not arbitrary generated-column/metadata composition support. Attached schemas and unrepresented compositions remain temporarily unsupported. The non-Window, non-consume two-source physical-left metadata shortcut rejects DISTINCT/LIMIT and RIGHT or WITHOUT ROWID physical input; this is not a blanket rejection of Window or AggInfo consumers, which dispatch through their shared owners first. Database_list has no hidden arguments; represented joins use generic metadata loops, and filenames remain empty text. Mixed metadata stars include visible fields only. Their canonical expanded result list precedes ORDER ordinal/alias resolution and also owns projection, output metadata and destination width. Ordered mixed metadata joins reuse the shared SELECT sorter/destination after Filter/Next and LEFT completion; the metadata cursor remains the row-state owner. Bounded sole-source and physical-left metadata GROUP/HAVING consumers retain the module NameContext descriptor through AggInfo and feed the existing group sorter from that same producer, not a catalog OpenRead. The scan selects hidden EQ inputs before Filter and evaluates residual WHERE once before aggregate input; the aggregate consumer does not repeat that predicate. See [GROUP source comparison and finite evidence](research/card-e-n-pragma-red/TVF-GROUP.md). See [ordered-join source comparison and finite evidence](research/card-e-n-pragma-red/TVF-ORDER.md). This is not generic virtual-table admission. See [TVF source and finite verification](research/card-e-n-pragma-red/TVF.md) and [independent assessment](research/card-e-n-pragma-red/independent-tvf-assessment.md).


## Import and values

`npm run build` emits browser-resolvable named ESM and declarations. Install a
local `npm pack` tarball to consume the package import below; in an unbundled
browser, serve the complete `dist/` tree and import its `index.js` URL. The
private `0.0.0-local-translated` package is experimental local output, not release
acceptance. See [local build instructions](../README.md#local-browser-esm-build).

```ts
import { open, JSQLiteError } from "jsqlite2";
import type {
  Connection, Statement, SqliteValue, SqliteStorageClass,
} from "jsqlite2";
```

`SqliteValue` is `null | bigint | number | string | Uint8Array`:

| SQLite storage class | JavaScript value |
|---|---|
| NULL | `null` |
| INTEGER | signed 64-bit `bigint` |
| REAL | IEEE-754 `number` |
| TEXT | `string` |
| BLOB | `Uint8Array` |

INTEGER accepts only `-9223372036854775808n..9223372036854775807n`. A value outside
that interval is JS `misuse`, not `SQLITE_RANGE` (which is used for an invalid bind
index). REAL and INTEGER stay distinct even when a REAL is integral. Binding NaN
binds SQL NULL; positive and negative infinity remain REAL, following
`sqlite3VdbeMemSetDouble` (`src/vdbemem.c`).

Bound JS strings must be well-formed UTF-16: each surrogate must belong to a valid
pair. A lone high or low surrogate is `misuse` with no SQLite code. This is an
explicit JS-boundary adaptation, separate from SQL preparation, because the C API
receives bytes while `SqliteValue` receives a JS string; silently applying
`TextEncoder` replacement would bind a different value. The binding adapter
strictly encodes Unicode scalars as UTF-8, including four bytes for a supplementary
scalar, then follows `src/vdbeapi.c:bindText`/`sqlite3_bind_text`: the Mem value
enters as copied UTF-8 and is translated immediately to the connection database
encoding (UTF-8, UTF-16le, or UTF-16be) by the SQLite-derived UTF routines. Embedded
NUL is ordinary data because the adapter always supplies an explicit byte length;
it does not terminate the value. UTF-16 lengths are bytes, not JS code units;
encoding does not use WHATWG replacement semantics.

Binding currently has **no configurable byte ceiling**. `maxResultBytes` limits
scalar results, not bound inputs: an eight-byte parameter can produce an INTEGER
length with `maxResultBytes: 1`. Binding is synchronous: TEXT validation/encoding
and owned byte copies, and BLOB copying, occur before step-time work,
cancellation and result checks. These controls do not bound binding allocation
or time. Applications must bound parameter sizes before `bind`; host OOM is not
a recoverability guarantee. Unlike native `SQLITE_LIMIT_LENGTH`, the current API
supplies no binding length option. Internal Mem operations can check source UTF-8
and translated logical lengths when given a limit, but public binding supplies
none. This is an explicit input-budget limitation, not native length-limit
parity; configured file, SQL, execution and result controls remain unchanged.

Inputs are copied when bound. Every returned BLOB is a fresh copy owned by the
caller; strings and scalar values are JS values. Thus subsequent conversion, step,
reset, finalize, or close cannot mutate a value already returned to the caller.

## Opening and residency

```ts
open(source: string | URL | Request, options?: OpenOptions): Promise<Connection>
```

`open` is the only acquisition boundary. It fetches and validates one immutable
main-database snapshot, then retains the complete file in bounded in-memory byte
storage for the connection lifetime. It follows redirects as Fetch does and does
not fetch WAL, journals, attached databases, or any SQL-selected URL. Success means
all bytes are resident; there are no hidden asynchronous page reads. Consequently
`prepare`, binding, metadata access, reset, finalize, and close are synchronous;
`step` is asynchronous so execution can yield between bounded work chunks.

The implementation constructs a new `Request` using caller `fetchOptions` and the
operation signal, but defaults to `credentials: "omit"`, `cache: "default"`, and
`redirect: "follow"`. Caller options may override these defaults, including
credentials. `fetchOptions.signal` is excluded to avoid two competing signals;
use `OpenOptions.signal`. A supplied `Request` contributes its URL and options,
then explicit `fetchOptions` override them; the API still forces the operation
signal. Transport, HTTP (non-2xx), CORS, unavailable/opaque body, premature EOF,
and body-stream failures are `transport`, not SQLite errors. HTTP success does not
imply a valid database.

`maxFileBytes` bounds decoded Fetch body bytes while streaming, before retaining
excess data. Declared Content-Length is used for early rejection and final length
comparison only for non-CORS identity representations. Encoded Content-Length does
not measure decoded bytes; CORS may hide Content-Encoding, so Fetch owns wire
framing checks there. Complete body acquisition and format validation are not
whole-file integrity verification. `maxResultBytes` (default 1,000,000,000) bounds each scalar TEXT/BLOB result; see stepping below. Unsupported reserved bytes,
recovery-requiring snapshots, malformed headers/pages, or unsupported storage
features fail explicitly as documented under errors. The eventual engine must
support the SPEC's UTF-8, UTF-16le, and UTF-16be database encodings.

`prepare` validates timeout options before parsing (invalid duration: `misuse`),
checks abort before elapsed timeout at entry, after parsing, at schema/compiler
checkpoints and before publication, including empty SQL. A failed prepare leaves
no registered handle; its connection remains reusable. Synchronous construction
cannot observe newly queued event-loop aborts until JavaScript returns; elapsed
checks are cooperative, not preemption. Lifecycle misuse precedes option checks.

`signal` is observed before and during streaming and bounded work. `timeoutMs` is
a finite nonnegative duration measured from operation entry. Zero permits only
already-completed checks. Aborting wins over timeout if abort is already observable;
otherwise the first observed condition wins. Timeout does not abort the caller's
controller. Open failure owns and releases partial buffers and exposes no
connection. Open uses elapsed-time checkpoints at admission, after Request
construction and Fetch/read completion, during assembly and before publication;
this is not a hard-real-time scheduling guarantee. Its owned controller is aborted
on failure, and unread bodies/readers are explicitly cancelled without replacing
the selected primary error. An already-selected timeout is not changed by an
abort arriving during cleanup. Fetch failure does not abort the caller's controller.

## Immutable catalog SELECT

Public `SELECT` from `main.sqlite_schema` or `sqlite_master` reads the physical
root-page1 catalog through ordinary SELECT execution. The columns are `type TEXT`,
`name TEXT`, `tbl_name TEXT`, `rootpage INT`, `sql TEXT`, in that order; physical
rowid and NULL SQL (including implicit indexes) are preserved. Origin metadata
uses canonical `sqlite_master`. Preferred/legacy column qualifiers are equivalent
unless an explicit alias hides them. Qualified `*` follows canonical Table/alias
matching, so `sqlite_schema.*` is not an alias for `sqlite_master.*`.
Aggregate IN and scalar subqueries use the same catalog identity, including
represented aggregate arguments and scalar count(*) consumers.
Represented filters, aggregates, joins and compounds retain their usual admission
boundaries. The existing flattened derived outer-ORDER boundary remains temporary
unsupported. This adds no host metadata/registration API or writes/PRAGMA mutation.
[Evidence and remaining consumers](research/card-e-m-public-catalog.md).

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
Scalar and EXISTS also support unordered UNION ALL over single-source ordinary
physical SELECT arms with represented aggregation or GROUP BY/HAVING, without
DISTINCT or windows. All arms are prepared; execution can skip a later arm once
the destination is satisfied. EXISTS does not evaluate unused result expressions.
The represented single-source MATERIALIZED scalar/EXISTS ALL route also mixes
retained and physical arms: HAVING filters candidates before shared OFFSET and
LIMIT are applied. A correlated arm can read the enclosing row independently
of its own scan.
Specialized linked scalar/IN/EXISTS retain their arity and shape gates; ordered/set table subqueries are not blanket-admitted.
[Linked contracts and accounting](research/join-retained-compound-contracts-evidence.md)
records finite native/error/invocation, live-key, rollback and cleanup controls.


## Connection and preparation

A connection owns its statements. Operations on one connection are serialized:
while `open` or `step` is pending, starting another stateful connection/statement
operation throws `JSQLiteError(kind: "misuse")`; accessors for the current row of
the stepping statement are also unavailable until its promise settles. Separate
connections may overlap. This deterministic rejection avoids races rather than
silently queueing them.

```ts
const { statement, tail, tailOffset } = db.prepare(sql, options);
```

`prepare` compiles at most the first statement. Empty, whitespace-only, and
comment-only SQL succeeds with `statement === null`. `tailOffset` is the exact
number of UTF-8 bytes consumed, and `tail` is the exact unconsumed JS-string suffix.
The implementation must map the parser boundary back to a Unicode scalar boundary;
it never splits a surrogate pair or returns a replacement-normalized suffix.
Malformed unpaired JS surrogates are `misuse`, because they have no lossless UTF-8
encoding. SQL parse/compile failure returns no handle and throws a `sqlite` error.
`maxSqlBytes` applies to encoded bytes. Public prepare flags are omitted until a
read-only-relevant behavior is implemented; this is the v2 retained-SQL model,
including future bounded automatic reprepare.

Parameter indexes are one-based and column indexes zero-based. `parameterName(i)`
returns the original marker (`:x`, `@x`, `$x`, or numbered form) or null;
`parameterIndex(name)` returns zero if absent. Unbound parameters are NULL.
Parameters still occupy their original SQLite slots if expression construction
removes them from execution (for example, `:x IN ()`).
`bind(number|string, value)` resolves names exactly and rejects absent names or
out-of-range indexes. Binding is allowed only before execution or after reset.
`reset()` rewinds and invalidates the row but retains bindings. Repeating reset
without an intervening step is valid and leaves the statement prepared with the
same bindings. `clearBindings()` sets every parameter to NULL and does not reset
execution.

## Stepping, bounded work, and rows

```ts
await statement.step(options) // "row" | "done"
```

`"row"` and `"done"` are control outcomes, never exceptions. Execution runs in
bounded chunks and yields to the host between chunks, preserving VM state. It
uses bounded host task delivery (MessageChannel with periodic timer turns, or
timer fallback), not microtask-only suspension. Pending task resources are released
before resumption; this is not a hard real-time or background-tab latency guarantee.
VM task admission is immediate on first execution/reset, then uses 4ms
admission-start spacing (including pending task time); deterministic work/control
checks still run when a host task is suppressed. Regressed/nonfinite clocks admit
conservatively. This is an overhead/observation tradeoff, not native scheduling or
maximum-latency parity. See [source rationale and bounded evidence](research/card-t-d-vm-admission-disposition.md). It
checks the effective signal, deadline, and work budget between chunks and within
bounded traversal/recursion loops. Statement operation options may only tighten,
never relax, connection limits. `maxWorkUnits` is an implementation-defined stable
unit counter intended as a safety bound, not elapsed time or a compatibility/performance
promise. The VM, input decoding, scalar traversal/result copying, private comparisons,
controlled endpoint lookups and exact B-tree Count charge deterministic bounded
work at their owning checkpoints. Exact Count on an eligible physical SELECT
publishes no partial row on refusal or traversal error; a successful result is
an INTEGER delivered through the usual LIMIT/OFFSET and row lifecycle.
Detailed unit inventories are implementation evidence, not native
performance parity. A cached whole-partition frame with explicit `EXCLUDE NO
OTHERS` may rescan the retained partition before each row handoff; neither
`LIMIT` nor `OFFSET` guarantees that preceding frame work is skipped. An
explicit cumulative ROWS prefix similarly scans the retained inclusive prefix,
not the future rows or a reusable aggregate snapshot. The represented
unpartitioned bounded ROWS `EXCLUDE CURRENT ROW` path uses following-offset
lookahead in its application cache, retires rows once no later frame can use
them, and still may require the preceding input sort. Explicit `NO OTHERS`
for represented bounded ROWS also applies its frame per output; ordered
current-to-current GROUPS applies it independently for each peer output.
Equal peers do not share an explicit aggregate snapshot. Represented explicit
ROWS suffixes ending at unbounded following retain the partition for the
flush and apply an independently finalized frame to each output, including
empty FOLLOWING tails. The shared frame-row cache is cleared when the
producer finishes the flush, before any outer ORDER BY drain. These frames
remain subject to the same private-state and work limits; they are not the
implicit inverse/snapshot path. The represented finite ROWS pairs with both
bounds PRECEDING or both FOLLOWING and explicit `EXCLUDE NO OTHERS` likewise
finalize an independent application per output, including empty frames,
but can return during input once the schedule permits. This does not add
other frame combinations.
`maxResultBytes` bounds one TEXT/BLOB result connection-wide
and cannot be relaxed per operation; output-growing functions preflight bounds
where possible and verify encoded output. Exceeding it is `kind: "limit"` with
message `string or blob too big`. Overflow reconstruction yields per page;
signal/deadline/work checks bracket those reads while PC and cursor remain on the
current row. Other configured bounds include SQL/file bytes, rows, parser/expression depth,
b-tree depth, and overflow-page traversal.

Cancellation, timeout, limit, or corruption failure halts the run and rejects the
promise with the matching `JSQLiteError`. Lazy b-tree/record format corruption is
reported as `kind: "sqlite"`, code/extendedCode `SQLITE_CORRUPT` (11); configured
b-tree depth and overflow-page ceilings are `kind: "limit"`. Unrelated internal
`RangeError` is not treated as a resource ceiling. The row is invalidated. The statement remains owned and
must be reset or finalized; `reset()` performs cleanup and then rethrows the saved
execution error. For a represented RIGHT/FULL fresh scan, an eligible WHERE
entry guard can fail after matched rows have been delivered but before fresh
positioning. An earlier LIMIT exit can leave that entry unevaluated. Since checks
occur only at bounded checkpoints, deadlines are not
hard real-time deadlines. Asynchronous `step` allows same-agent abort delivery;
synchronous methods can observe only a signal/deadline already visible during
their bounded synchronous call.

Column access is valid only after `"row"` and until the next step attempt, reset,
finalize, or connection destruction. `columnCount` is prepared result width;
access without a current row is misuse. `columnMetadata(i)` preserves position and
returns a fresh immutable record, so duplicate display names are not collapsed.
`name` is always present. `declaredType`, `database`, `table`, and `origin` are null
where SQLite metadata is unavailable (including expressions as applicable).
For represented retained ordered UNION ALL and explicitly MATERIALIZED unordered
UNION ALL sources, the exposed left-arm or explicit column name does not imply
that arm's origin: declaration and origin follow the linked terminal expression
by position. A direct physical column or a retained physical passthrough can
still report physical origin. An explicit compound CTE column list names the
columns visible to consumers, not aliases used in the body predicates.
For retained rowid-table SELECT fills, required ORDER state precedes the
result-table open and local LIMIT/OFFSET validation. A proven order requires
no sorter. An independent retained input in a joined merge arm keeps its own
fill cursor and is invoked by that arm's scan, not by merge publication.

For retained joined UNION ALL with a MATERIALIZED input in the first arm and
an expression-only tail, the exposed name still comes from the first arm;
a tail parameter supplies no declared type or physical origin. The enclosing
LIMIT/OFFSET applies to the merged rows, not independently to each arm. The
bounded single-key ordinal shape supports ascending and descending compound
order, including explicit collation and NULL placement. In the represented
physical joined-first shape, a fully ordered rowid scan can stream the first
arm; the merge still honors explicit NULL placement for the scalar tail.
For the represented retained ordered UNION ALL, the exposed execution affinity
follows the prepared arm ELists. An unaffined seed remains NONE; a generated
column still contributes its column datatype mask. When a later affine arm
conflicts with earlier or later datatype contributions, the exposed column can
have BLOB comparison affinity even when public provenance reports `INTEGER`.
Raw singleton VALUES expressions contribute their own affinity and datatype.
An available declared type may legitimately be the empty string, including hidden
JSON table columns; do not normalize it to null. Origin fields require the translated equivalent of SQLite column
metadata support.

Ordinary physical projection and linked nested/retained callers also admit
single-arm unordered DISTINCT IN through shared SELECT/Set production (not
arbitrary DISTINCT RHS composition). DISTINCT equality is consumed before child
OFFSET/LIMIT and final IN comparison affinity. Correlated calls rebuild; ordinary
reset/clear/rebind and sticky execution errors retain the public lifecycle.
[Finite controls and remaining owner boundaries](research/physical-distinct-in-owner.md).

Represented unordered scalar and EXISTS UNION ALL subqueries over an explicit
MATERIALIZED CTE support single-source arms, including ungrouped aggregate
arms with HAVING. A suppressed row does not exhaust the scalar limit; the
next arm can supply the result. This does not extend admission to ordered or
set-operator compounds, grouped/window arms, or retained compound IN.

For represented linked scalar/vector/EXISTS/IN subqueries, expanded result width
and original field metadata are retained through the shared producer. Aggregate
output IN callers use the same linked SELECT/Set producer and comparison descriptors,
with outer references reading finalized group state; correlated RHS storage rebuilds
per invocation and uncorrelated Once state is reset on statement reset.
An ordinary derived FROM term in an expression SELECT can refer to an enclosing
SELECT, not to the containing SELECT's sibling FROM terms. In the covered
physical routes, a local binding still shadows an enclosing alias, a correlated
LIMIT/OFFSET producer runs per outer row, and scalar column metadata follows the
child's prepared result slot. Retained materialization rebuilds correlated rows
rather than reusing the previous fill. This is not lateral FROM support or
general correlated derived-shape admission.
EXISTS is
INTEGER0/1 and does not evaluate an unused projection, but still resolves it.
Represented linked Window EXISTS children do not evaluate outer projection or
irrelevant outer ordering. Linked validation and parameter slots are retained;
the initial compatible Window chain and reachable later producers still run
unless the bounds short circuit them. Direct unsorted, non-DISTINCT Window deliveries apply
OFFSET before projection, including scalar and IN destinations.
[Bounded Window destination evidence](research/window-exists-destination.md).
Represented aggregate FILTER/output physical EXISTS children use the linked
shared producer: LIMIT zero and exhausting OFFSET remain false, including across
reset/rebind. Ordinary non-DISTINCT/nonderived nonaggregate physical ordered
EXISTS also uses this preparation owner, including grouped saved-output callers;
irrelevant ordering and unused projections are not evaluated. Other aggregate-child
admission restrictions remain; this is not general EXISTS composition certification.
[Bounded source and behavior evidence](research/ordinary-ordered-exists-owner.md).
Scalar empty results are NULL. Ordinary source-free single-arm scalar/EXISTS
children preserve enclosing references through nested and saved output locations;
WHERE rejection skips unused projection evaluation. Non-DISTINCT OFFSET skips it
as well. For source-free DISTINCT scalar and IN RHS children, a qualifying row
still evaluates the projection before OFFSET suppresses the scalar copy or Set
insertion. EXISTS does not evaluate the projection. Scalar and EXISTS normalize
LIMIT to a zero/nonzero test; IN retains integer row-count admission.
Single-arm nonaggregate physical DISTINCT Mem uses shared initialized
NULL/scalar-limit preparation (including finalized grouped callers), with separate
projection/destination storage and DISTINCT membership before OFFSET. Ordered
rows insert distinct payloads into the sorter, then drain/OFFSET before publishing
Mem. Nonderived/non-DISTINCT/nongroup/nonwindow joined UNION ALL scalar arms
share that preparation, including nested/retained/finalized grouped consumers;
unordered ALL uses shared LIMIT/OFFSET across arms. A qualified row skipped by
unordered OFFSET in this partition does not evaluate the result expressions.
Ordered ALL retains arm sorting and final merge; evaluated projection errors
still propagate. IN retains full count and Exists skips unused projections.
Other compound and derived preparation remains a live translation obligation; see
[compound boundaries/evidence](research/compound-scalar-mem-owner.md) and
[the DISTINCT contract](research/physical-distinct-mem-owner.md).
DISTINCT singleton Mem evaluates EList before OFFSET, while EXISTS drops
DISTINCT/ORDER and does not evaluate EList. Singleton
ORDER terms are resolved but need no sorting or key evaluation. See
[source-free producer evidence](research/source-free-scalar-owner.md).
LIMIT/OFFSET names do not bind local or outer
columns, including through a nested clause SELECT; independent clause SELECT
sources remain valid. Represented source-free and ordinary table/joined EXISTS
producers skip unused projection evaluation, but preserve predicate/clause errors
and full name resolution. Mem/IN still evaluate their projection. Unsupported unimplemented composition is a typed temporary error before
statement publication, not a partial terminal-arm result. This bounded contract
does not promise general ordered/aggregate/window compound composition or PRAGMA
full_column_names support. See the [current branch and boundary map](research/card-t-shared-subquery-owner-decision.md).


`columnType(i)` returns the row cell's **initial** storage class and is stable for
that row even after typed conversion. This is a deliberate deterministic adaptation:
`sqlite3_column_type` after a converting C accessor is undefined. `column(i)`
returns that initial-class public value. Typed accessors implement SQLite's
`sqlite3_column_int64/double/text/blob` conversion behavior but are nullable:
`columnInteger`, `columnReal`, `columnText`, and `columnBlob` return `null` for SQL
NULL. `columnBlob` returns copied resident TEXT/BLOB bytes, or SQLite-rendered
UTF8 numeric bytes, without changing initial storage class/value. Bound TEXT is
connection-encoded, as are scalar SQL TEXT literals. An actual NUL inside a quoted
SQL token is not valid literal syntax; bind TEXT to supply embedded NUL data.
See [accessor evidence](research/a16-column-blob/README.md) and
[finite literal parity](research/utf16-literal/README.md).
Empty TEXT is `""`; empty BLOB is a zero-length `Uint8Array`, never null.
This avoids C's ambiguous zero-length BLOB pointer. Out-of-range indexes are
`sqlite`/`SQLITE_RANGE`; unsupported conversion cannot be approximated.

## Lifecycle and cleanup

Statements begin prepared, can move through running/current-row/done, can be reset
for reuse, and end finalized. `finalize()` always invalidates the row, releases
bindings/resources, and destroys the handle, even when it throws a saved execution
error. `reset()` likewise completes cleanup before reporting the prior error, but
keeps the statement and its bindings. A second reset without another step is
valid (and has no prior execution error to rethrow); this follows the explicit
`sqlite3_reset` repeat contract in `src/sqlite.h.in` and `src/vdbeapi.c`.
Calling `finalize()` a second time is `misuse`; this explicit non-idempotence
prevents accidental suppression of meaningful errors. Every other operation on a
finalized statement is misuse.

`close()` maps legacy `sqlite3_close`: if statements remain, it throws a
`sqlite` error with primary code `SQLITE_BUSY` and leaves the connection open and
usable. It never cascade-finalizes. With no dependents it releases resident bytes
and closes. `closeDeferred()` maps `sqlite3_close_v2`: it immediately marks the
connection zombie, rejects prepare and all other new connection operations, but
existing statements remain usable; finalizing the last statement performs deferred
connection cleanup. There are intentionally no public `closed` flags: zombie
admission and completed destruction are different states, and every invalid use
is reported by the operations themselves rather than compressed into a boolean.
Repeating either close or using a fully closed connection is misuse (rather than
C's null-pointer OK adaptation). If statement cleanup reports
an earlier execution error, cleanup still completes; that earlier error is thrown,
while successful zombie deletion is not a competing error. Across explicit nested
cleanup, the first operation/execution error remains primary, otherwise a finalize
error is primary, otherwise a close error is primary. Any later finalize/close
failure is a secondary diagnostic (attached as `cause`/aggregate information by
helpers, or handled separately by the caller) and never prevents the remaining
cleanup attempt. This follows
`connectionIsBusy`, `sqlite3Close`, and `sqlite3LeaveMutexAndCloseZombie`
(`src/main.c`) plus reset/finalize cleanup (`src/vdbeapi.c`, `src/vdbeaux.c`).

GC is a leak backstop only. Applications must finalize statements and close their
connection. No finalizer timing or error reporting is part of the API.

## Errors

All library-detected failures are `JSQLiteError` with one `kind`:

- `sqlite`: SQL, binding-index, schema, database-format/corruption, and other
  SQLite-observable failures. `code` and `extendedCode` contain numeric SQLite
  primary/extended result codes.
- `transport`: Fetch/HTTP/CORS/body failures; `cause` may retain the host error.
- `cancelled`, `timeout`, `limit`: operation controls, not fabricated SQLite codes.
- `misuse`: JS API validation, illegal overlap/lifetime/index representation, or
  out-of-range bigint. (A SQLite-origin invalid bind/column index remains sqlite.)
- `unsupported`: behavior is unavailable. The `UnsupportedClassification` value is the stable typed discriminator: `"temporary"` for an untranslated in-scope feature
  and `"permanent"` for a SPEC exclusion. It is present exactly for this kind, so
  callers never parse messages to distinguish the two.
- `internal`: an impossible translated-engine state, never converted to NULL/success.

The complete permanent set is: mutating SQL/transactions/savepoints/database
rewriting/WAL checkpointing/vacuum/schema changes; runtime C, native code, WASM,
Emscripten, `sql.js`, `wa-sqlite`, or an embedded SQLite binary; externally loaded
extensions and host-registered functions/collations/authorizers/progress handlers/
application virtual tables; SQLite CLI, shell dot commands, Tcl harness, server,
network protocol, or `sql.js` API compatibility; and browser-runtime WAL/journal
recovery or sidecar application. Everything else unavailable inside broad
read-only scope is `unsupported`/`"temporary"`, never silently reclassified as a
permanent boundary.

For non-`sqlite` kinds, `code` and `extendedCode` are null. For every kind except
`unsupported`, `unsupportedClassification` is null. Errors preserve cleanup:
prepare failure leaks no statement; step failure invalidates its row; reset and
finalize report prior execution errors only after required cleanup. When cleanup
also detects an internal failure, the saved execution error is primary and cleanup
failure is attached as `cause`/aggregate diagnostic rather than replacing it.
No promise is made to catch host process termination or all host OOM failures.

Numeric constants are intentionally not declared in Stage 1; when implementation
adds them they must be sourced from the pin, not invented. Consumers may inspect
numeric codes and error kind without parsing messages.

## Limits and ownership summary

`WorkLimits` defaults are implementation constants that must be finite, documented,
and tested before runtime support is claimed. The implemented parser uses
`maxSqlBytes` (16 MiB), `maxParserDepth` (2500), `maxExpressionDepth` (1000), and
bounded parser work. For submitted SQL, `prepare` without an explicit work cap
uses the larger of 1,024 and the connection's `maxWorkUnits`; an explicit
prepare cap uses the smaller of the requested and connection caps instead.
That effective prepare cap also bounds the separate checked schema-load and
statement-construction work. Parsing catalog declarations during schema
initialization uses the unmodified connection limits. Thus a connection with
`maxWorkUnits: 0` can prepare a simple source-free statement but reject a
schema-backed statement before publishing a handle. To test or bound execution
separately, prepare under sufficient connection limits and tighten the budget
with `step({maxWorkUnits})`. This cannot relax the connection's execution cap.

Private sorter and ephemeral-index work charges one unit per inserted record,
copied logical byte, visited `KeyInfo` comparison term, and merge move, in
addition to the enclosing VDBE opcode. Cancellation, deadline, and work checks
bracket bounded growth and
run at each comparison/move charge; failed post-growth admission rolls the entry
back. `maxRows` counts
`"row"` outcomes across one execution until reset, and `maxResultBytes` bounds only public/scalar result values. Private sorter/ephemeral state is independently bounded by `maxPrivateEntries` (default 100,000), `maxPrivateKeyBytes` (default 16 MiB), and `maxPrivateBytes` (default 256 MiB), fixed immutably when a statement Program is prepared. Retained derived ORDER/LIMIT aggregate children share the enclosing statement parameter inventory, work control and cleanup lifecycle; they do not receive independent allowances. `maxPrivateBytes` is one aggregate execution-wide budget shared by every simultaneously live sorter and ephemeral cursor in that statement; it is not a per-cursor allowance. Reset, failure, and finalize release all reservations before later connection work is admitted. An empty bounded ORDER cursor can consume private setup bytes before its local LIMIT is evaluated, including for a scalar aggregate consuming retained derived rows, even when no ORDER records are inserted. Entry limits apply to records, not cursor creation. Limits must cover parser
recursion, expression depth, page/b-tree/overflow traversal, and query loops as
required by SPEC. The selected defaults above are current implementation contracts, not native allocator equivalence.

The connection exclusively owns resident database bytes and statements; a
statement owns binding copies and VM state; callers own values returned by column
methods. No public API exposes borrowed pages, pointers, mutable row arrays, native
destructors, or object-keyed rows.

## Current SQL admission

Ordinary physical compound SELECT validates expanded `*`/`alias.*` widths at
prepare, rejecting mismatches before stepping. Compound ORDER matching preserves
resolved source occurrence/column identity (including wrapped expressions), with
result aliases and ordinals retaining precedence. This correction does not admit
additional CTE/view producers or imply whole-product compatibility.
[G44 focused evidence](research/g44-compound-evidence.md).

A prepared physical compound derived table exposes its first arm's column names;
column origin metadata remains tied to the terminal arm. In the ordinary
physical UNION ALL prefix, a bounded child can absorb the consumer's literal
ordinal ORDER only if the resolved affinity of every corresponding output
agrees across all arms (including outputs the consumer does not project).
When retained, the child applies its own ORDER and LIMIT/OFFSET before the
consumer sorts with its own collations. Without an explicit child ORDER
collation, the child merge uses the first available collation for the result
slot across the arms, including columns supplied by `*`. The bounded ordered
aggregate ALL producer also serves direct column projections, in addition to
`*`, with the existing literal `ORDER BY 1` shape. Prepared physical compounds
can mix ordinary and aggregate arms in either order. Named aggregate ordering
and the retained expression destination in this path still report temporary
unsupported; a valid name does not imply expression delivery is admitted.

An ordinary derived child retained for its own LIMIT can supply its compiled
row estimate to the parent planner. This can change the choice of scan versus
automatic index without changing the child's LIMIT, row types, origin metadata,
or reset/replay behavior.

Explicitly MATERIALIZED noncompound source-free SELECT/VALUES and single
physical/aggregate CTE producers support linked WHERE/expression consumers,
including LEFT completion and final ORDER/OFFSET/LIMIT. An ordinary aggregate
reading such a CTE consumes the filled table, not a row stream: a demanded fill
must finish before its rows are read or reduced. A producer error can therefore
precede a consumer expression error; a skipped reader need not start a fill.
Producer and consumer ORDER and bounds remain separate. Repeated aliases share
materialization with independent reader positions. Window/set fallback consumers
still reject outer WHERE with `temporary` unsupported after name resolution,
rather than omitting it. In the bounded window-fill fallback, known child estimates
feed scan-level selection. An empty selected outer reader need not demand the inner
fill; CROSS JOIN preserves source order for the two-reader case. Setup reuse for
repeated aliases can still demand a fill before positioning. General retained-source
composition is not yet complete.
[Boundaries and source-based controls](research/retained-constant-composition.md).

Admission follows parsed/resolved graph branches and is atomic at prepare unless a
registered runtime boundary is explicitly stated. Feature names alone do not
promise arbitrary composition. The current [translation guide](TRANSLATION.md)
and [source map](SQLITE_SOURCE_MAP.md) describe semantic owners and limitations;
[CONFORMANCE](CONFORMANCE.md) retains allocated case evidence, not corpus-wide
compatibility credit.

- No-FROM expressions, structured VALUES, ordinary rowid-table projections,
  filters and selected index/WITHOUT ROWID access execute. The ordinary
  single-source WITHOUT ROWID primary reader supports STORED and VIRTUAL
  values in projection, retained predicates, sort keys, and positioned scalar
  correlation. Joined selected-primary LEFT access also supports those reads
  on matched and null-extended rows. Selected WITHOUT ROWID Case 5 controls
  cover common-reader and mixed-arm generated projection and ORDER, including
  LEFT null extension. The bounded two-physical-table RIGHT path with a
  WITHOUT ROWID RHS has separate matched and fresh generated readers.
  For persistent B-tree access, `NOT INDEXED` excludes ordinary indexes on
  rowid tables; it does not force the primary reader on WITHOUT ROWID tables.
  `INDEXED BY` requires the named index. The selected path can cover the
  required reads or use the complete primary key to fetch from primary storage.
  The ordinary ungrouped aggregate loop uses the named index to position its
  input before evaluating aggregate arguments; the separately optimized simple
  `count(*)` retains its dedicated B-tree count selection.
  Matched and fresh RIGHT/FULL phases need not choose the same reader. Neither
  a zero lookup cost estimate nor planner index-only coverage removes canonical
  positioning for the shared continuation; no plan or diagnostic API is exposed.
  Multi-source comma, CROSS, INNER and LEFT joins are present. Ordinary rowid RIGHT/FULL barriers,
  including repeated/mixed barriers, downstream ordinary joins and represented
  USING/NATURAL metadata, execute through per-level match/continuation owners.
  Up to three physical rowid tables with exactly one RIGHT/FULL barrier without USING/NATURAL
  additionally admit matched persistent-index access through the shared WHERE
  caller. Repeated barriers, wider/WR/module matched planning retain fallback; no public selection,
  ordering or work-count promise follows from this bounded optimization
  ([source and evidence](research/right-matched-evidence.md)).
  Mixed physical/JSON RIGHT/FULL also uses that owner with independent module
  row identities and register-backed prefix NULL extension. Represented retained
  SELECT operands keep their own reader through both matched and unmatched passes;
  the same positioning path supplies bounded aggregate input. Forward references
  in outer-join table-function arguments reject at prepare with SQLite errors;
  preceding-source arguments remain legal. Malformed JSON errors arise at step,
  and reset reports the saved error after cleanup. Finite native tests
  cover all four JSON modules and both directions, not arbitrary correlation or
  virtual-table planning ([evidence](research/recursive-join/json-right-full-evidence.md)).
  Original window input on the represented joined route consumes that same
  SELECT/WHERE producer rather than a separate raw scan. This is bounded
  progressive admission, not arbitrary aggregate/window/correlation composition
  support; declined compositions retain typed temporary unsupported failures.
  Joined WITHOUT ROWID
  comma/CROSS/INNER/LEFT sources use primary-index storage and represented
  secondary access. Represented persistent WITHOUT ROWID selected OR uses typed
  primary-key dedup in shared ordinary/INNER/simple scalar producers; represented
  LEFT nullable-side OR also retains selected execution and null extension.
  Arm residuals and identity use their positioned readers; mixed secondary arms
  retain a canonical primary shared body.
  Nullable ON/USING factoring exclusions do not prohibit LEFT admission. This
  Case 5 slice does not change forced or `NOT INDEXED` OR-arm admission,
  expand aggregate admission, or promise optimizer parity. WITHOUT ROWID RIGHT/FULL uses complete typed primary
  keys for per-barrier match tracking and unmatched output; built-in PK collation,
  sort order and database encoding are retained. Two-physical-table RIGHT/FULL
  with a WITHOUT ROWID RHS also supports represented selected matched index access with complete
  physical PK extraction and independently positioned selected/primary/drain
  cursors. The fresh copied RHS may independently select a secondary or the
  primary, with canonical supply in either case and no replay of its own ON.
  Missing secondary PK references continue rather than exposing a neighbouring
  primary row. Record fields are decoded on demand, with cache invalidation before
  physical movement (including EOF), null-extension and reuse; demanded terminal
  header/payload disagreement reports corruption before publishing the field.
  Unvisited payload corruption is not promised eager detection. A selected
  persistent rowid index's rowid read checks the complete selected payload and
  integer tail; it does not demand other index fields. Persistent read-only
  `Column` treats zero-width serial tags 10 and 11 as NULL, without skipping
  header, payload or consumption checks. Storage decoders and comparison do
  not inherit that behavior. A deferred rowid target does not itself move the
  table cursor. WR-LHS/multiple-WR selected
  layouts remain fallback. This does not imply arbitrary
  joined aggregate/window/compound admission.
- ORDER BY supports multiple terms, alias/ordinal/identical-result/source-expression
  precedence, built-in collation, ASC/DESC and NULLS FIRST/LAST. DISTINCT uses
  complete projected keys. Equal complete ORDER keys have no public deterministic
  order guarantee. Unproved index order uses a typed sorter rather than guessed
  planner equivalence.
- LIMIT/OFFSET accepts INTEGER, integral REAL and losslessly integral numeric TEXT (including whitespace, decimal and exponent forms through NUMERIC affinity) at
  first step, otherwise SQLite code 20. Negative LIMIT is unlimited; negative
  OFFSET is zero. SELECT coerces LIMIT first; LIMIT-zero bypasses OFFSET
  evaluation/coercion and producers, including compounds. Positive ordered LIMIT
  bounds sorter retention by LIMIT+OFFSET. In the ordinary physical
  non-DISTINCT sorted output path, a key that cannot enter the bounded sorter
  does not evaluate result-only expressions. ORDER-key expressions and payload
  of admitted candidates still run, even when an admitted row is later dropped
  by OFFSET. Proof-elided ORDER and unbounded ORDER are not this pruning path.
  Retained result tables in the physical producer do not defer payload this way,
  including when an admitted derived source or view is flattened into that producer.
  Eligible ordinary physical arms of terminal ordered UNION ALL apply the
  bounded-key test within each coroutine arm when a real sort is needed.
  Ordinary physical ORDER staging preserves the values represented in sorter
  records, not transient expression metadata such as JSON subtype. A selected
  traversal that satisfies ORDER without sorting adds no such record boundary.
  Ordinary ordered physical scalar subqueries normalize LIMIT to one for a
  nonzero value and zero otherwise (NULL still fails the integer gate). Mem
  retains eager candidate payload. Ordinary physical Exists validates names
  in ORDER and projection at prepare, but does not evaluate those expressions
  or apply DISTINCT at step; OFFSET counts eligible input rows. On normal
  scalar completion, producer-owned scan slots and rowid OR reservations are
  released before the enclosing row can be published. An execution error
  still uses statement cleanup.
  A single retained finite VALUES FROM input, including source-free unordered
  UNION ALL arms, can feed a computed parent projection or an IN subquery.
  An eligible WHERE term independent of the local FROM rows can skip the input
  when false or NULL, without skipping prepare-time validation.
  IN consumes all qualifying rows within its own LIMIT/OFFSET before probing;
  it does not inherit the scalar first-row limit. The supported live scalar and
  row-value operands can themselves contain IN expressions and are evaluated
  against the current row after RHS production.
- Scalar/VALUES UNION ALL, UNION, INTERSECT and EXCEPT, represented multi-output ordinary table arms with retained WHERE/projections
  and direct-table arms and selected aggregate/CTE compounds execute with compound-wide ORDER/
  LIMIT/OFFSET. Width and compound ORDER errors are prepare errors. Result COLLATE
  expressions retain SQL collation but expose expression names (unless aliased)
  and null physical type/origin metadata. [Wide evidence](research/compound-wide-repair.md). Broader arms,
  arbitrary-expression set compositions and retained producer combinations remain
  bounded by their actual admission branches. Finite materialized routes do not
  imply native intermediate-error/work/suspension schedule equivalence.
- Core count/sum/total/avg/min/max/group_concat/string_agg and represented JSON
  aggregates support bounded grouped/ungrouped input, WHERE/GROUP/HAVING,
  argument DISTINCT/FILTER/local ORDER and result ORDER/DISTINCT/LIMIT. Selected
  joins, derived inputs, linked scalar/EXISTS/IN consumers and CTE/recursive
  consumers are admitted; this is not full aggregate analyzer coverage.
- Bounded flattened, coroutine and materialized FROM-derived sources and immutable
  views execute through one Statement and shared limits. View names/collation/
  origin and independent materialized reader positions are retained. Child and
  outer LIMIT are distinct. In represented ordinary singleton and join shapes,
  an outer ORDER or join can make an unbounded child's ORDER unnecessary. The
  original ORDER still participates in prepare-time validation and binding. For
  an eligible later LEFT operand with an explicit ON, the physical child can
  replace just that FROM position; it still has an independent reader and is
  null-extended on a miss. Adding a child LIMIT retains the child producer.
  A source participating in NATURAL or USING key binding keeps its derived exports
  on the retained route. In represented joins the first eligible left export
  supplies the comparison, with prior-USING coalescing or prepare-time ambiguity
  when the FROM list contains RIGHT/FULL. Represented table/JSON USING comparisons
  read schema defaults for missing trailing table fields. For a leading retained
  plain column projection over a rowid table, the JSON join reads the child's
  exported columns, including aliases, rather than the underlying table's columns.
  A zero parent LIMIT skips that input, including for an aggregate result.
  This does not resolve an independently
  ambiguous unqualified projection. A flattened explicit LEFT child still produces NULL for
  unmatched projected values. Arbitrary view bodies or planner identity are not
  promised. Scalar, EXISTS, IN/NOT IN and selected correlated expression-subquery
  compositions preserve empty/NULL and parent-phase semantics; deeper/transient
  relationships remain temporary unsupported.
- Ordinary WITH has represented flatten/coroutine/materialized and repeated-source
  routes. In the represented persisted view route, the view's own ordinary
  WITH resolves independently of identically named caller declarations.
  Represented ordinary `AS MATERIALIZED` tables preserve typed values
  and duplicates, and repeated aliases have independent reader positions. This
  storage does not guarantee SQL result order without outer `ORDER BY`.
  Recursive WITH has iterative Queue/Current, duplicate and queue-order
  behavior, body LIMIT/OFFSET separate from the outer consumer, and selected
  aggregate/window consumers. Bounded physical setup SELECTs feed the existing
  queue through the ordinary table producer; source-free GROUP/HAVING setup
  uses the ordinary aggregate producer with that same queue destination.
  Recursive-step shape restrictions remain unchanged. [Setup boundary/evidence](research/recursive-join/cf04-evidence.md).
  Direct consumers validate table qualifiers and
  alias hiding before execution (including LIMIT 0); a schema-qualified name
  cannot refer to the schema-less recursive Current declaration.
  One recursive declaration joined to physical tables
  or repeated outer aliases supports inner/CROSS and LEFT joins in either source
  order, and ordinary aggregate/GROUP/HAVING consumers; retained input is bounded
  and materialized once before consumer output, with independent alias readers.
  Same-operator UNION/UNION ALL recursive JOIN-arm compounds share existing full-row merge and one lazy retained producer; mixed/grouped/window/derived arms remain temporary gaps in this route. See [bounded source comparison](research/recursive-join/compound-evidence.md).
  Retained recursive readers support RIGHT/FULL on either side, including
  independent aliases of one declaration. Unrepresented joined compound/window
  consumers remain temporary unsupported. See [bounded evidence](research/recursive-join/right-full-evidence.md).
  The represented physical INNER recursive join plus
  row_number window remains supported. The physical-join
  specialization does not preempt represented derived-input or distinct multiple
  recursive declaration routes. Aggregates/windows in the recursive term itself
  are not thereby admitted. Unsupported WITH shapes fail without registering a
  Statement or execution state.
- Ordinary aggregate windows and represented special builtins execute over default
  and explicit ROWS/RANGE/GROUPS frames, bounds and EXCLUDE. Compatible windows,
  named inheritance and selected joins/grouped/derived/ordinary-recursive CTE and
  outer ORDER/LIMIT compositions are present. Unrepresented combinations fail
  with temporary unsupported; no blanket window or multisource rejection remains.
  A grouped coroutine may supply Window order directly when the physical GROUP
  sorter proves the complete key. HAVING still filters finalized groups before
  Window evaluation; any required Window or outer result sort is preserved.
  Endpoint private lookup is controlled async linear traversal; complexity is not
  native Btree complexity, but per-visited-entry work/cancel/deadline checks and
  first-error cleanup remain required.
- Ordinary scalars, translated formatter/round, LIKE/GLOB, date/time and enabled
  math callbacks execute via the internal registry. INTEGER/REAL, encoding,
  embedded NUL, NULL/domain and result limits remain observable. Host registration
  is not exposed. Read-only last_insert_rowid/changes/total_changes return INTEGER
  zero; sqlite_log is a NULL-producing no-op without a host log callback.
- Enabled math uses SQLite numeric-type admission, preserves INTEGER rounding
  inputs and REAL callback results, and maps NaN to NULL. Finite transcendental
  last bits may differ by host libm/ECMAScript Math; no cross-host bit identity
  is guaranteed. Both `pow`/`power` return REAL 1.0 for bases ±1 with either
  infinite exponent, matching pinned libm rather than ECMAScript NaN. Negative
  nonintegral domains still yield NULL. See [A20 boundary evidence](research/a20-pow.md)
  and [combined evidence](research/card-q-a-b-combined-r3.md).
- Date/format arguments follow SQLite SQL-to-TEXT conversion, including carried
  BLOB encoding. Date strings and formats stop at C NUL; pinned modifier branches
  also stop at their own C-string scans. Numeric storage enters raw-date state
  without stringification; invalid/out-of-range date values return NULL.
- Current date/time acquisition is lazy per VM step entry (not across all rows);
  constant-expression Once reuse is separate. UTC-provenance current time avoids
  local conversion. Invalid private clock acquisition yields NULL and may retry
  within the entry; unavailable local conversion errors. Virtual generated date
  calls enforce reached-branch nondeterminism, while clearly nondeterministic
  registrations are rejected during schema resolution. No public clock/provider
  enrollment API is supplied.

## JSON built-ins

JSON scalar inspection, constructors, mutation/merge patch, json/jsonb,
json_valid, json_extract and ->/->> execute through ordinary Statement values.
Canonical JSON is TEXT with private subtype 74. SQLite JSONB is a BLOB
(`Uint8Array`), not PostgreSQL JSONB. Live `jsonb_array` and `jsonb_object`
results also have subtype 74; persisted values have no subtype. Malformed JSON
raises a SQLite error; work,
result-byte, cancellation and deadline limits still apply. Strict `json_valid` JSONB validation and `json_error_position` binary/TEXT scanning cooperatively checkpoint after input admission; superficial flags4 does not perform a deep scan. See [finite execution evidence](research/card-r-a-json-validation-progress.md). `json_pretty` accepts
one or two arguments and returns ordinary TEXT (subtype 0), or NULL for a NULL
document. Omitted/NULL indentation defaults to four spaces; other indentation
values use SQLite text conversion, truncated at the first NUL. Duplicate keys
and member order are preserved; indentation is not required to be whitespace.
Pretty temporary parse/lexical/indent/output state shares the statement private-byte
budget (conservative logical reservations, not exact JavaScript heap bytes). Parser,
string and output checkpoints charge work and allow cooperative cancellation and
deadlines, including escape-dense strings and labels during decoding and strict
classification; byte bounds are checked before output encoding. Reservations release
on success or failure, before reset/finalize.
See [bounded evidence and limitations](research/card-r-f/README.md).

`json_group_array`, `json_group_object`, `jsonb_group_array` and
`jsonb_group_object` are aggregate/window callbacks. The TEXT results and
`jsonb_group_object` results have private subtype 74. `jsonb_group_array`
returns subtype 74 only when no aggregate context was allocated (for example,
when no row passes `FILTER`). It returns subtype 0 after a step, even if a
window inverse subsequently leaves the same empty array bytes. These rules
apply to live callback results, not persisted values.

With no aggregate input the callbacks return the appropriate empty container.
JSON-subtyped TEXT embeds structurally; ordinary TEXT is quoted. Valid SQLite
JSONB embeds based on its binary representation, irrespective of subtype;
BLOB inputs not recognized as JSONB fail. Duplicate object labels and order
follow SQLite. Grouped JSON extraction retains INTEGER versus REAL classes.

Bounded json_each/json_tree/jsonb_each/jsonb_tree accept one or two scalar arguments.
Visible expression projection, WHERE, ORDER/LIMIT, grouped/HAVING, physical-left
and two-source left-to-right JSON correlation are represented. Hidden json/root
are explicit-only (not in *). Direct resolved virtual columns expose the underlying
column name, database main, eponymous table/origin; alias overrides. Computed names
preserve exact SQL expression text and have null source metadata. Visible columns
have null declared type; hidden json/root legitimately have empty declared types.
These are internal built-in sources, not arbitrary external virtual-table modules.

## Source basis and exclusions

Pinned SQLite identity is in [manifest](../reference/sqlite/manifest.json).
`sqlite.h.in`, `main.c`, `prepare.c`, `vdbeapi.c`, `vdbeaux.c`, `vdbemem.c`
own API lifecycle/value contracts; [source map](SQLITE_SOURCE_MAP.md) links
execution owners and source-based tests. Permanent exclusions are only those in
[SPEC](SPEC.md): writes/mutation/recovery, native/Wasm runtime, host extensions,
external modules and other explicitly named environment boundaries. Everything
else unavailable within broad read-only scope remains temporary unsupported.
This consolidation preserves accepted bounded outcomes and adds no compatibility
credit; historical case counts and exact commands remain in linked evidence.

Retained single-source derived SELECTs with represented column ORDER keys may
order by a producer column omitted from the parent projection. Child ORDER/LIMIT
remains independent of parent ORDER/LIMIT. Both sorters charge the same execution
private-byte limit; prepare success does not guarantee sufficient runtime bytes.
When a retained child has several identical projected expressions, an ordinary
ORDER expression uses the last matching child slot; an explicit alias or ordinal
uses the named or numbered slot instead. The parent does not infer a GROUP ordering
from a different slot just because its values compare equal.

Execution private bytes include the live TEXT/BLOB payloads of min/max, including
both best values while replacing one and the best plus result while finalizing.
An exact peak is admissible; exceeding the limit aborts execution, releases its
private state and preserves the primary error through reset.

An index whose schema names an unavailable collation retains structural metadata
but cannot provide executable access. Forced use reports SQLite `no query
solution` (code 1); an unavailable WITHOUT ROWID primary storage collation reports
SQLite `no such collation sequence` (code 1), not an untranslated-feature
classification. This does not add host-registered collation support.

The bounded immutable schema-estimate/WHERE evidence closure is documented in
[width evidence delivery](research/card-s-e-b-evidence-delivery.md). This does not
expand optimizer, STAT4, skipscan or specialized SELECT guarantees.


The represented ordinary-derived projection route preserves transient column
names for unaliased direct columns before flattening; explicit AS takes priority.
A first ordinary derived source with one physical producer can also retain later
joined caller sources through resolved-identity substitution. This bounded route
does not extend joined-star or window admission. Separately, joined retained
DISTINCT, ORDER/LIMIT or GROUP/HAVING/aggregate over one physical producer uses the existing resolved
coroutine/materialization route, completing the child's order, grouping, HAVING
and row limit before the parent join/filter; broader retained derived shapes remain
unsupported rather than flattened.
An ordered physical-derived filter outside the represented producer route still
fails with typed temporary unsupported, including repeated RIGHT/FULL producers.
This is not a general derived ORDER admission (card-k-h-b post-v24 checkpoint).

Unordered UNION ALL with ordinary single-table ungrouped aggregate arms can
use a shared LIMIT/OFFSET at top level and through the retained single-source
derived projection route (including mixed ordinary table arms). Wildcards in
those table arms count at expanded width. Prepare expands sources before
resolving expressions and validates even arms execution will not reach. A row rejected
by HAVING does not consume OFFSET, and an OFFSET-skipped row does not evaluate
its result expressions. This is not wider admission of ordered, DISTINCT,
window, or arbitrary retained parent expressions.

Both ordinary physical and retained grouped ALL use common
bounds and arm-specific GROUP/HAVING. The retained grouped delivery reuses
its prepared linked plans rather than walking detached arms again. The
finite grouped/table ordinal ALL with a bounded parent uses the ordered
merge; the bounded singleton inner ORDER/LIMIT uses a retained scan. Neither
implies general derived ORDER support.

## Schema, vectors and selected consumers

Retained immutable triggers do not authorize write execution. STORED/VIRTUAL
generated definitions resolve before schema publication; joined/coalesced/grouped/
correlated represented consumers retain logical binding, NullRow, aggregate
phase and per-source dependency BUSY lifetime. Selected covering generated reads
consume logical index fields; noncovering reads compute from table. Full NC_GenCol,
lazy-schema, generic index-expression and arbitrary composition parity is not
promised.

STRICT ordinary persisted reads retain INT/INTEGER/REAL/TEXT/BLOB/ANY validation,
PK-before-type error order and STRICT ANY BLOB affinity. STRICT VIRTUAL reads use
the single-column TypeCheck branch. This does not implement write enforcement.
Bounded vectors include typed tuple comparison and tuple-IN execution; scalar
width, linked-source and LIMIT contracts remain intact. Native vector index
strategy completeness is not claimed.

Selected persistent WR OR uses physical PK dedup in shared ordinary/INNER/simple
scalar and represented safe LEFT consumers. WITHOUT ROWID RIGHT/FULL tracking
uses the same complete physical PK identity in matching and drain.
Represented STAT4-sensitive bindings may trigger
bounded reprepare while retaining bindings; no planner/timing/work-count parity
is promised. Ordinary joined direct-column projection retains column metadata,
storage classes and early LIMIT termination.

[Source ownership](TRANSLATION.md), [mapping](SQLITE_SOURCE_MAP.md) and
[committed scope/evidence](research/card-u-reconciliation/README.md#committed-functional-scope)
qualify these statements. Exact historical run counts and approvals are evidence,
not API guarantees. [Functional-first beta categories](PLAN.md#continuing-functional-prioritization)
do not constitute publication or whole-product acceptance.

### Bounded mixed physical/JSON integration

The bounded physical-left/JSON-right CROSS/INNER/LEFT producer rebinds arguments
per outer row; LEFT records ON matches before WHERE and clears every visible
and hidden JSON field for an unmatched row. Rows feed existing AggInfo input
registers/group sorter, including FILTER and aggregate projections, not a
parallel evaluator. This physical-left capture does not establish reverse-route breadth. Represented mixed RIGHT/FULL uses the common barrier owner, including a retained derived input alongside a MATERIALIZED CTE in either FROM order; unrepresented correlations remain temporary unsupported, not a blanket module prohibition. Cursor offsets use encoded container header widths
and retained label encodings; binary input preserves original bounds. COLLATE
keeps direct-column naming but has null declared type and origins, separating
select.c naming from columnType production. [Scoped integration evidence](research/card-r-e-mixed-json-verify.md)
bounds typed public/oracle comparisons and lifecycle schedules; it is not
exhaustive JSON or virtual-table-planning parity. In the positioned hidden
`USING` draft, the producer consumes planner-selected arguments rather than
always using the positional syntax, and the unmatched RIGHT/FULL scan selects
its own arguments. A supported null-rejecting prefix comparison can reduce
RIGHT to INNER or FULL to LEFT. For the tested materialized prefix, a fixed
hidden input can reach Filter before a lookup that finds no rows. A scan
with a ready equality on an ORDER column can instead reject the empty prefix
before Filter. Errors from a reached Filter are not suppressed. Hidden `json` returns TEXT
for text-parsed documents (including legacy text BLOBs), and BLOB for JSONB.
Passing an argument to Filter does not by itself remove its SQL predicate:
eligible visible terms such as unary `IS NULL` count toward the native
constraint-index cutoff for omitting the selected predicate.
This is not expanded admission.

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


The [metadata contract above](#read-only-metadata-pragma-bounded-consumers) also governs index/FK modules; finite native comparison and precise boundaries are retained in [index/FK TVF evidence](research/card-e-n-pragma-red/TVF-INDEX-FK.md).


### Standard declared-type metadata

`columnMetadata().declaredType` uses SQLite canonical standard type names for exact standard declarations after dequote, while custom type spelling is retained; untyped columns and expressions may return null. This does not uppercase arbitrary declared types. [Evidence](research/card-k-c-declared-type/README.md).

## Candidate evidence, not incorporated contract

The generated-REAL candidate would preserve REAL (including integral values) after copied accessors, without changing INTEGER/NUMERIC/ANY affinity or composition admission. It remains pending independent review and is not incorporated into MAIN. [Candidate evidence and boundaries](research/card-t-generated-real/README.md).

## Selected positional skip-scan

Represented stat1 positional skip-scan is supported through the existing ordinary, joined and recursive-OR callers, including represented LEFT ON-OR. This is a bounded access-path contract, not general optimizer equivalence: RIGHT/FULL skipscan, general STAT4 sample-parity, transformed EXISTS producer admission, vectors/subquery-IN and arbitrary cross-feature composition are not established by this slice. There is no public planner, ordering, timing or work-count guarantee. Internal selection and strict-prefix evidence is retained in [source mapping](SQLITE_SOURCE_MAP.md#linked-notnull-range-owner) and [owner research](research/card-s-g/IMPLEMENTATION.md); callers must continue to use explicit ORDER BY for ordered results.


## Joined metadata Window input

Resident physical/metadata joins can feed the shared Window producer, including
representative LEFT empty inputs, hidden arguments, generated outer columns and
filter-before-window. Incompatible Window groups preserve per-peer result values.
This bounded route does not promise arbitrary module planning or change execution
limits. [Finite native/source and lifecycle evidence](research/joined-metadata-window/README.md).

## Direct JSON Window input

Single-source JSON each/tree Window inputs now consume the original shared WHERE
coroutine with source-identity register locations and independent rowid, rather
than B-tree Column/Rowid. Existing window rewrite/frame owners remain unchanged.
This is bounded progressive admission, not arbitrary module/window support.
Pinned metadata/typed rows and reset comparisons:60 variants/180 native runs;
no new upstream assertion credit or denominator change. Direct controls include
admission and suspended cancellation/deadline recovery. See
[finite evidence](research/direct-json-window/README.md).

JSON table functions admit the document before converting their optional root: NULL document returns no rows, malformed document errors before invalid-root errors. Root SQL values convert privately to text in their source encoding; lookup and hidden root stop at the first NUL. Caller bindings are not mutated. [Finite source-based evidence](research/json-table-root/README.md).

Bounded ordinary single-source compound arms admit expanded multi-column projections, including star, with equal-width validation before execution. Full-row set equality and per-column leftmost names/metadata use the shared compound owners. This does not expand joins, nested/CTE/AggInfo admission or storage shapes. [Evidence and remaining verification](research/multi-output-compound-repair.md).

## Reconciliation provenance

In the tested physical GROUP paths, rowid used in a key, aggregate argument,
or bare result retains its source occurrence; a null-extended join supplies
SQL NULL. Covering input can supply the identity without opening that table.
These are read semantics, not an expansion of retained-source rowid admission.

Lexical scalar subqueries consuming an outer aggregate retain local SELECT row
existence: an empty/rejected child or LIMIT0 yields NULL; otherwise the first
accepted row supplies the scalar value. Outer finalized aggregate values are not
re-aggregated over child input. The represented lexical branches use the shared
Mem destination without expanding their existing no-OFFSET/single-source admission;
ordinary local aggregate-only children use shared SELECT/AggInfo reset, step,
finalization (including empty count versus sum) and Mem publication. Retiring the
displaced private scan does not expand admission or change scalar lifetime. For
an admitted ungrouped local aggregate, no qualifying input leaves its own bare
representatives NULL; it does not clear an inherited positioned or saved
column. Inherited null-extension still applies to that column's occurrence.
Ordered lexical composites still require literal LIMIT1. Ordinary ordered scalar
LIMIT0/negative/bound/OFFSET support retains its existing owner and contract.
This handoff requires the outer SELECT to enter AggInfo. In the admitted linked
path, the resolver marks that owner even when its only aggregate use is inside a
nested SELECT; syntax alone does not classify the child as an aggregate.
[Finite control evidence](research/aggregate-scalar-mem-owner.md).

Complete pre-reconciliation text, staged/work deltas and exact layer identities are preserved in the [G56 historical archive](research/merge-provenance/g56-doc-layers.md). Historical statements do not override current contracts. Proposal adoption and root dirty-intent disposition remain separate.
