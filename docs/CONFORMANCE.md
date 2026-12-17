# Conformance evidence

This document records bounded evidence; it is not a claim of whole-SQLite compatibility. The product scope is [`SPEC.md`](SPEC.md), sequencing is [`PLAN.md`](PLAN.md), the pinned source identity is [`reference/sqlite/manifest.json`](../reference/sqlite/manifest.json), and protocol/fixture rules are in [`oracle.md`](oracle.md). Counts below always state their denominator. Excluded and local/no-credit companions do not become upstream passes.

## Bounded LIKE/GLOB prefix evidence

`like-prefix-composite{,-red}.test.mjs` and the independent
`cases/like-prefix-composite-native.json` extend this to scalar equality prefixes:
32 physical/SQL direction and empty-pass cases plus nine scalar/control cases and
six independent native binding runs per encoding. Public execution compares
ordered typed rows and five metadata fields twice/reset, same-handle rebind/clear,
unforced bounded work versus NOT INDEXED, and first/second seek cancellation and
fault cleanup with an independent survivor. The generator's `--composite` mode
materializes the added column before capture; omitted trailing ALTER-default
column decoding is a separately observed prerequisite, not covered by these
fixtures. Revision-bound evidence and remaining acceptance: [[card:card-s-c-d-n]].

`like-prefix-native-red.test.mjs` compares manifest-pinned native typed rows and
five metadata fields for 14 queries per encoding, twice/reset, plus bound-pattern
runs on one TS handle with rebind/clear. Independent native bound runs were
separately prepared, not a native same-handle lifecycle capture. Unforced and
forced LIKE/GLOB prefixes require positive selected seeks and <50 index advances;
NOT INDEXED requires >=500 table advances. Escape, incomplete wildcard,
no-prefix, collation mismatch, numeric safety, Unicode and LEFT ON controls are
included. Selected/offpath corrupt-root and post-row cancel/timeout/work-limit
controls check cleanup/reset and independent live-statement survival across all
three encodings. The latter post-row controls do not establish interruption
inside a range seek or the second pass. `like-prefix-branches.test.mjs` adds
32 native-FIRST SQL controls per encoding: LIKE/GLOB, physical ASC/DESC,
forward/reverse SQL order, and mixed, TEXT-only, BLOB-only and empty ranges.
It compares ordered typed rows/five metadata fields twice/reset, requires both
selected seeks even on empty passes, and injects cancellation/fault after actual
first/second seek positioning with sticky error, cleanup, retry and independent
survivor checks. Receipt: `cases/like-prefix-branches-native.json`, produced by
`capture-like-prefix.py` with the oracle library argument followed by `--branches`.
Primitive tests also cover byte bounds and both String8 counter directions.
No new upstream-suite credit or broad optimizer parity is claimed.
Receipt: `test/conformance/cases/like-prefix-native.json`; current boundary:
[guide](TRANSLATION.md#bounded-likeglob-prefix-ranges); revision-bound commands
and remaining acceptance: [[card:card-s-c-d-n]].

## Joined ORDER caller boundary

`joined-order-boundary.test.mjs` compares two finite SQL controls against
manifest-checked native typed ordered rows and five metadata fields, all three
encodings and two executions/reset. The unchanged advanced-index `m` fixtures
supply a nonunique nullable outer prefix (partial1 of2, sorter required) and a
represented outer-rowid/inner-key full2 no-sort positive. Selected index work and
actual sorter counters supplement planner proof assertions. The exact positive
partial-as-full caller mutation must fail public ordered rows; this is not new
upstream-suite credit or proof of broader ORDER shapes. Producer:
`capture-joined-order-boundary.py`; corpus: `cases/joined-order-boundary-native.json`.
Revision-bound commands, identities and sensitivity: [[card:card-s-c-d-e]] status.

## Direct VM TEXT consumers

The MustBeInt, String8/Copy demand and packed-key VM fixtures use the same
UTF-8 byte `String8` payload as compiled literals. The demand fixture checks
TEXT and the existing admission/refund limits, not native allocation sizes.
The multipage collation fixture requires the original suffix order **and** the
matched group and probe as resident TEXT in UTF-8/UTF-16le/UTF-16be. It checks
missing prefixes and distinguishes NOCASE/RTRIM from BINARY for the same
spellings before and after reset. The public literal/bound/physical TEXT oracle
remains a separate control; the private fixtures do not certify every SQL plan.
The [indexed SeekScan VM fixture](../test/storage/skipscan-seekscan-vdbe.test.mjs)
uses that same carrier and checks the positioned comparison receives `Alpha`
TEXT in database encoding, not an untouched NULL register. It retains the
seek/Next, invalidation, exhaustion, reset and work-limit recovery controls.

## MakeRecord internal accounting observer

`make-record-small-budget-cleanup.test.mjs` verifies the separate numeric-affinity
path at cap 81: register 3 and numeric scan allowance 76 are admitted; the
packed reservation of 71 fails with 79 live, before Insert. Both fixtures load
`abc` through the same UTF-8 byte `String8` carrier as compiled literals.
`record-insert-overlap-review.test.mjs` has no conversion allowance: original
81/82 caps and 84 reject at Insert, and 85/86 succeed. It observes register 3,
packed 71 and logical 11. Both observers check the rejection phase, sticky step,
reset/retry and full refunds. `ephemeral-insert-admission.test.mjs` checks
reserve-before-MemCopy, partial-copy/checkpoint rollback, all text encodings and
copied lifetime/close cleanup. Zero-tail controls delegate to real blob production:
key/entry/total rejection never expands or copies,33-byte success is exact,
owned/borrowed inputs detach, huge validated lengths reject without allocation,
and partial-copy/checkpoint rollback preserves a live duplicate position/sequence.
These are local safety/accounting companions,
not native allocator equivalence or new upstream credit. Exact revision-bound
commands and qualifications: [[card:card-f-a-b]] status.

`test/value/record-pack.test.mjs` retains the original147/148 inputs but corrects
the pre-register-ownership148 success expectation: UTF16 packing requires154
logical admitted units (scratch76 + register6 + record72). All encodings,
category transitions,153/154/155 boundaries, reset/error identity and independent
survivor are local accounting companions, not native oracle credit.
`makerecord-controls.test.mjs` adds deterministic admitted conversion/record
cancel/deadline controls across encodings with saved-error identity, refund,
reset/reuse, independent paused survivor and skipped zero-quota path. These
exercise actual VM control checks; they do not claim intra-conversion/native
interrupt timing parity. Existing
Mem production/borrow/copy tests retain their own source/safety distinctions.
Exact delivery checks and independent acceptance still needed are recorded in
[[card:card-f-a-b]] status; no whole integration/browser acceptance follows.

## Source and evidence boundaries

All upstream references below are against SQLite **3.53.4**, source ID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`. [`SQLITE_SOURCE_MAP.md`](SQLITE_SOURCE_MAP.md) maps the relevant C routines and Tcl tests. Native code, generated databases, fixture serving, and the oracle are development evidence only; the shipped runtime does not use native SQLite as a backend.

There are three intentionally separate kinds of evidence:

1. **Native oracle credit**: exact selected upstream assertion IDs observed against the pinned native build.
2. **No-credit companions**: repository assertions for transport fidelity, adaptation, or safety. They are useful regressions but never increase the upstream numerator.
3. **TypeScript/runtime evidence**: only operations actually reached through the public adapter or a clearly labelled internal storage/parser test. A mapped-but-unreached SQL assertion receives zero TS credit.


## Persistent cursor and selected-IN consolidation (author evidence)

The current [WR evidence and source decisions](research/wr-matched-evidence.md#persistent-primitive-consolidation--author-decisions)
cover exact membership, independent cursor positions, probe-demand payload parsing,
Column terminal-header rejection and movement/EOF cache invalidation. Generic
unpack trailing bytes remain a distinct contract. LEFT IN continuation controls
cover both directions, vector NULL guards and EARLYOUT's affinity-sensitive target.
These internal source-owner controls are no-credit companions, not new upstream
SQL assertions. Existing selected IN/range and WR/OR public native fixtures retain
their denominators and forced/unforced access witnesses; passing them does not
establish optimizer parity or entire-delta independent acceptance. Exact candidate
commands/results, failed prerequisites and original HTTP-gate variability are in
[[card:card-s-c-d-e]] [status](record:///status.md?card=card-s-c-d-e).

## Window functions tests-before-port gate ([[card:card-o-a-b]])

This is the immutable historical parser/resolver/rewrite/allocation denominator, not overall current window-runtime accounting; the aggregate and special execution denominators later in this document are separate and supersede its runtime status for represented shapes.

`test/conformance/cases/stage3-window.spec.json` declares a bounded **29-case**
window slice: **10 exact upstream assertions** and **19 source-based/local
no-credit companions**. `stage3-window.json` is the immutable native expectation.
The pinned capture attempted and passed **28/28 executable native cases**; one
private-controls declaration is intentionally source-only. Native upstream credit
is therefore **10/10**, companion observations are **18/18 executable plus 1
source-only with zero credit**, and public TypeScript is exactly **0 attempted, 0
credited, 29 unattempted**. No result claims exhaustiveness across the 17 upstream
window suites.

The slice covers all three database encodings; typed values and metadata;
prepare/step errors; join, grouped aggregate, subquery, ordinary/recursive CTE and
outer ordering compositions; named inheritance, default/offset bounds;
collation/NULL peers; ROWS/RANGE/GROUPS and all EXCLUDE modes; built-ins and
aggregate windows; same/different window sharing and illegal nesting; lifecycle;
and progress cancellation. Private byte/work/row, deadline and yield controls are
preserved as a source-owner declaration but receive no native or TS credit because
the native C API cannot observe those project-private harness controls faithfully.

Run `npm run test:conformance:window` for schema, pinned identity, exact upstream
ID/SQL anchors, **source-derived setup assertions and reset boundaries**, archive
integrity, source-owner, ordering and denominator integrity. The setup validator
reconstructs each credited setup from a pinned setup assertion, hashes its complete
body, and specifically checks that `window1-6.3` follows the `reset_db` boundary
at `window1-6.1`; `window4-4.1` is tied to the complete `window4-4.0` setup.
After `tools/oracle/build.sh`, `npm run test:conformance:window:native` recaptures to the
card work root and byte-compares the immutable artifact. Native success does not
promote any mapped case to TS runtime credit.

## Stage 3 comparison/collation/record-key tests-first evidence

[[card:card-f-b-a]] established a bounded 19-case manifest in
`test/conformance/cases/stage3-comparison-key.json`: 6 literal upstream SQL
assertions, 8 internal runtime-facing vectors, and 5 local safety companions.
`test/conformance/comparison-key-manifest.test.py` is executable coverage of the
tests-first contract: it checks the exact SQLite source ID, literal assertion IDs
and SQL text against the extracted 3.53.4 tests, required C routine anchors, unique
bounded IDs, zero-credit classifications, the closed four-function handoff, and
exact title links for newer executable orientation, incremental-limit, and seek
construction evidence.
The tranche represents storage-class/numeric boundaries, BINARY embedded-NUL,
ASCII-only NOCASE, RTRIM byte-space behavior, cached numeric+TEXT, per-term
DESC/NULL ordering, key-versus-total fields, prefix/defaultRc/eqSeen, record
borrows, malformed headers, and configured limits.

The manifest keeps all 6/6 mapped upstream SQL cases
`unimplemented-temporary`. Its 8 internal vectors are now explicitly
`executable-internal-no-public-sql-credit`; all 5 current malformed/limit/caller-
construction specifications remain local safety with no credit. A separately linked production-orientation regression is executable
internal evidence. All execute through `test/value/comparison.test.mjs`. These
internal passes confer no public SQL credit because resolver/compiler/VDBE/index consumers
have not reached `src/internal/comparison.ts`. The implementation exposes SQLite's
packed-LHS/unpacked-RHS sign directly, keeps `defaultRc` on that RHS, and sets
`eqSeen` only after equal/exhausted comparison. Current-pin `record` versus `seek`
construction replaces unsupported legacy prefix labels: seek admits only a
nonempty prefix through `nKeyField`, while short ordinary RHS comparison is
rejected. The direct pinned comparator lane additionally proves the asymmetric
boundary: intentional short seek RHS reaches `defaultRc`, but equal-prefix packed
LHS header exhaustion reports corruption with `eqSeen` false. Those two cases remain
direct native/internal zero-credit evidence. A distinct declared-serial truncated-
payload vector is deliberately stricter TypeScript untrusted-input safety: the
pinned comparator probe returns `-1`/`eqSeen=false`/`errCode=0` because that path
assumes readable padded/valid b-tree buffers. It is labeled local safety plus a
native source-assumption observation, not parity, and earns no credit. Comparison uses the singular Mem,
preserves input caches, validates borrows, and limits built-ins to BINARY,
ASCII-only NOCASE, and RTRIM. At the historical tests-first mapping checkpoint,
the C-API oracle protocol exposed no internal Mem/key diagnostic and the pinned
oracle binary was unavailable, so that checkpoint claimed no native comparison
result. The later development-only direct comparator harness now supplies the
explicit no-public-credit and source-assumption observations described above; it
does not expand the public oracle protocol or SQL credit. The custom
`add_int_type` helper required by `types3-3.3` remains a future development-only
fixture extension, not a runtime host-function or host-collation facility.

## Stage 3 internal Mem numeric/affinity/CAST evidence

[[card:card-f-a-c]] translates the bounded internal value conversion surface from
SQLite 3.53.4 `util.c:sqlite3Atoi64`/`sqlite3AtoF`,
`vdbe.c:applyNumericAffinity`/`applyAffinity`, and
`vdbemem.c:sqlite3VdbeMemNumerify`/`sqlite3VdbeMemCast`. Direct internal cases in
`test/value/mem-numeric.test.mjs` cover the mapped `cast.test` value classes plus
int64 extrema/overflow classification, numeric prefix versus lossless affinity,
INTEGER/REAL/TEXT/BLOB casts, UTF-16 numeric input, embedded NUL, signed zero, and
infinity. Exact caller-mask regressions additionally verify reusable
INTEGER/REAL/IntReal+TEXT caches, encoding preservation, and deliberate clearing
by TEXT/BLOB versus numeric casts/affinity, including subtype/from-bind behavior.
The focused tests, typecheck and conformance-accounting checks pass (9/9
internal tests; log `work:///cards/card-f-a-c/processes/proc-6e3f33a56353/stdout.log`).
These internal regressions confer **zero public SQL credit**: mapped SQL cases stay
temporary until compiler/VDBE/public statement execution reaches this surface.


### Reproducible assets

The development-only oracle implementation and build/profile checks live under `tools/oracle/` and `test/oracle/`. The protocol requires the exact source identity and mandatory JSON, math, UTF-16, floating-point, column-metadata, and autoreset capabilities described in [`oracle.md`](oracle.md); a missing capability is a failure, not a skip.

`test/fixtures/CURRENT.json` selects an immutable generation by semantic catalog hash. The selected catalog contains eight distinct, hashed, sidecar-free, read-only databases: `empty`, `close`, `bind`, `meta`, `encoding-utf8`, `encoding-utf16le`, `encoding-utf16be`, and `readonly`. Fixture specs and generation tests verify encoding, schema, rows, hashes, source/profile provenance, read-only reopen, integrity, and absence of journal/WAL/SHM sidecars. The runner-owned loopback server in `test/conformance/fixture-server.mjs` serves only validated catalog artifacts so the TS lane exercises the unchanged public Fetch boundary rather than a test-only byte-open API.

### Native oracle result

`test/conformance/cases/stage2-initial.json` is the denominator: **38 exact upstream IDs** and **9 no-credit companions**. The upstream groups are:

- 10 lifecycle assertions, `close.test:close-1.1` through `close-1.4.4` as explicitly enumerated by the manifest;
- 6 UTF-8/UTF-16 prepare, tail, and error assertions from `capi3c.test`;
- 10 binding/name/int64 assertions from `bind.test`;
- 8 metadata/storage-value assertions from `capi3c.test`;
- 3 database-encoding assertions from `enc2.test`; and
- 1 read-only assertion, `readonly.test:readonly-1.2`.

The nine companions cover reset retention, clear-bindings observations, finalize, exact int64 transport, special REAL transport, NULL versus empty TEXT/BLOB, arbitrary blob bytes, and duplicate ordered columns.

The durable observation file `test/conformance/last-native.jsonl` ends with:

```json
{"summary":{"oraclePassed":38,"companionPassedNoCredit":9,"oracleObservations":47,"tsPassed":0,"tsUnimplemented":38,"tsCompanionUnimplementedNoCredit":9,"engine":"unimplemented"}}
```

It contains 58 passing observation records: 38 selected upstream assertions, 9 companions, and 11 fixture-open observations. The summary record is the 59th JSONL line. Thus the credited native result is **38/38**, while companion evidence is **9/9 with zero upstream credit**. This recovery did not rerun the native lane because this card's disposable work root has no built `libsqlite3-oracle.so`; the result above is a checked-in artifact corroborated by the approved Stage 2 record for [[card:card-c]], not a newly observed run.

### Stage 2/3 public harness accounting

`test/conformance/cases/stage2-ts.json` deterministically expands the same manifest to **47** ordered public-operation sequences. `test/conformance/generate-ts-cases.py --check` and `test/conformance/ts-accounting.test.mjs` enforce exact-once IDs, 38/9 classification, a real successful `openFixture`, the exact first failed operation, and the unattempted suffix. The runner does not convert adapter/import/transport/SQLite errors into unsupported observations.

At the completed acquisition/storage milestone recorded by [`PLAN.md`](PLAN.md), [`oracle.md`](oracle.md), and approved [[card:card-d]], all 47 sequences completed real catalog-backed Fetch acquisition and then stopped at operation index 1, public `prepare`, with a genuine temporary-unsupported error. Therefore that recorded milestone had **47/47 acquisition attempts succeed**, **0/38 upstream SQL assertions pass in TS**, and **0/9 companion SQL assertions pass**. Every operation after `prepare` was explicitly unattempted.

That historical result is not silently promoted to parser or execution credit. An
early recovery run failed on the first sequence because then-current parser code
returned a syntax error for `SELECT * FROM t`; this was a harness/parser integration
failure, not acquisition credit. Subsequent parser repairs restored the intended
post-parse temporary-unsupported compiler boundary. That acquisition-era accounting
is historical, not the current execution contract. The current diagnostic lane
asserts operation sequences and declared errors separately, with zero SQL
compatibility credit; see [current diagnostic ownership](#historical-stage2-sequence-diagnostics).

## First prepared SELECT tests-first tranche ([[card:card-h-a]])
`test/conformance/cases/stage3-first-select.json` adds a separate, bounded tranche;
it does not alter or replace the historical Stage 2 denominator of **38 upstream +
9 no-credit companions = 47 sequences**. Its eight literal upstream assertions are
`test/e_expr.test:e_expr-2.1` through `e_expr-2.4`,
`test/select1.test:select1-1.4`, `select1-1.6`, `select1-1.8.1`, and
`select1-3.3`. The manifest records exact source assertion/setup anchors, SQL,
typed native expectations, and an explicit operation-by-operation TS disposition.
The public runner now completes all eight through finalization; none of their
operations are unattempted. **TS credit is 8/8** for these exact upstream
first-SELECT cases. `test/conformance/run-first-select-ts.mjs` emits a distinct
result for each case with every operation's attempted/pass/fail state and an
explicit zero unattempted summary; validation is identity- and assertion-based,
not count-derived. The four boundary/encoding companions remain explicitly
no-credit. Broader SELECT features remain gaps.

Four executable no-credit boundary groups cover (1) sparse/repeated parameter
numbering, names, binding, reset retention, clear-bindings and finalize; (2)
UTF-8/UTF-16le/UTF-16be ordered duplicate columns, metadata and typed values; (3)
int64/REAL/NaN/infinity, NULL, empty/nonempty TEXT/BLOB and copied bind input; and
(4) empty SQL, exact UTF-8 tail, row validity, legacy BUSY close, deferred close
and final cleanup. These native/API observations remain distinct from TS
compatibility credit. In the card's pinned native run all **8/8 upstream
assertions** and **4/4 no-credit groups** passed; this does not claim engine
implementation (`work:///cards/card-h-a/processes/proc-62f4a9867827/stdout.log`).

Canonical integration is fail-closed and reproducible from the repository root:

```sh
npm run test:conformance:accounting
npm run test:conformance:native
```

The accounting command includes `first-select-manifest.test.py`, which validates
source identity, literal assertion/setup anchors, uniqueness, additive counts,
and attempted/unattempted TS accounting. The native command passes the pinned
`$SAIVAGE_CARD_WORK_ROOT/oracle-build/build/libsqlite3-oracle.so` to
`run-first-select-native.py` after the existing native lanes. A missing or
incompatible shared library fails the command; it is never treated as a skip or a
count-derived pass.

## Stage 3: immutable format-3 storage and schema foundation

[`file-format.md`](file-format.md) documents the implemented full-file acquisition,
immutable storage owner, header/page validation, record decoding, overflow
traversal, and known-root table/index b-tree cursor. At the historical
storage-and-schema checkpoint, these primitives supported internal schema discovery
across all three encodings, but not public SQL execution. The current
[API contract](api.md) describes admitted public SQL. The
[`r3-public-matrix`](../test/storage/r3-public-matrix.test.mjs) separately checks
public open, prepare, step, reset and typed reads against captured fixture results;
it does not turn the internal checks below into public SQL conformance credit.

`test/conformance/cases/stage3-storage.json` records **7 source-derived entries** and **7 local safety adaptations**. These are a mapping, not seven public SQL passes. The source-derived entries cover page-size reopen/header observations, integrity after population, the three database encodings, and an uncorrupted multilevel table/index database. The local entries cover larger product-required page sizes, reserved-byte policy, exact int64 rowids, serial classes, multilevel/overflow shapes, malformed geometry/chains, and partially exercised resource limits.

The fixture producer described in [`file-format.md`](file-format.md) creates 18 databases total: the original eight Stage 2 fixtures plus ten storage fixtures (eight page sizes from 512 through 65536 and UTF-16le/UTF-16be 4096-byte companions). Internal TS tests—not public SQL conformance—exercise b-tree movement/seeks, table/index ordering, overflow reconstruction/corruption, all supported page sizes and encodings, depth/cell bounds, owner invalidation, varints, record serial types, exact integers/REAL bits, TEXT/BLOB distinctions, and malformed record safety.

A recovery-time focused run of `node --test test/storage/record-primitives.test.mjs test/storage/btree-reader.test.mjs` passed **15/15** tests. This historical result grants no public SQL/API credit. At that storage-only checkpoint, `maxWorkUnits`, schema discovery, comparison/collations, public value conversion, and SQL execution were gaps.

The first-SELECT evidence below covers a later bounded checkpoint, not the current
execution limit. See the [API contract](api.md) for current admission, including
supported index routes and typed sorter use, and the
[source map](SQLITE_SOURCE_MAP.md#persistent-cursor-demand-and-comparison-primitives)
for record ownership. `maxFileBytes` belongs to separate acquisition coverage.

## Parser foundation evidence ([[card:card-e-b]])

This section is intentionally after the recovered Stage 2/Stage 3 evidence.

`test/parser/tokenizer-parser.test.mjs` preserves exact upstream IDs `test/tokenize.test:tokenize-1.1..1.12` and `tokenize-2.1..2.2`; focused companions cover generated keyword classification, quotes, comments, parameters, blob literals, non-ASCII byte spans, supplementary-character tails, empty SQL, SELECT structure, schema DDL structure, and syntax boundaries. `test/parser/generator.test.mjs` checks two clean generations and checked-in byte identity. These tests are foundation evidence only, not broad SQL execution conformance.

The generated runtime now attaches bounded SELECT and stored CREATE
TABLE/INDEX/VIEW/TRIGGER structures during actual Lemon reductions; complete
semantic compilation, resolver/compiler/VDBE execution, and the still-staged
schema constructs remain uncredited gaps. The 47-case current lane now completes
with every SELECT stopping at temporary unsupported after parsing; parser-local
and schema-local green tests must not be reported as the 38 upstream execution
assertions.

## Commands and recovery-time verification

Run from the repository root:

```sh
npm run typecheck
npm run test:conformance:accounting
npm run test:conformance:ts
node --test test/storage/record-primitives.test.mjs test/storage/btree-reader.test.mjs
npm run test:package-boundary
npm run test:parser
```

Observed during that historical recovery checkpoint (not the current verification
record):

- `typecheck`: passed.
- `test:conformance:accounting`: passed; reported deterministic **38 upstream + 9 companions** and the required real-open/exact-failure accounting rules.
- `test:conformance:ts`: failed as described above; it must not be reported as a passing check.
- focused storage tests: passed **15/15**.
- package boundary: passed; private package with no runtime native/tool/fixture imports.
- Native conformance was not rerun because the required built shared library was absent from this card's work root.

The checked-in manifests and JSONL artifact are the machine-readable authority for historical counts. Unknown prior prose wording and any results not represented by those artifacts or durable card records were not reconstructed as fact.

## Stage 3 internal Mem core evidence

`test/value/mem-core.test.mjs` supplies six internal primitive tests mapped to
pinned 3.53.4 `vdbemem.c` set/copy/move ownership behavior. They cover NaN versus
infinity and integral REAL, NULL/empty, int64/IntReal, explicit byte lengths and
embedded NUL in UTF-8/UTF-16le/UTF-16be, zero-tail BLOB, subtype, full/shallow/move,
borrow invalidation, aggregate cleanup, limits, raw-record adaptation, and copied
public BLOB input/output. Explicit stale-borrow, malformed-lifecycle, lone-
surrogate, and limit checks are local safety companions and receive no upstream
SQL-conformance credit. These tests exercise an internal primitive, not the public
SQL adapter; no SQL execution pass is claimed.

## Stage 3 internal arithmetic and NULL/truth evidence

[[card:card-f-a-d]] directly executes the pinned internal `Mem` primitive port in
`src/internal/vdbe-primitives.ts`. The upstream numerator for this bounded internal
tranche is **7/7** exact assertions: `test/e_expr.test:e_expr-2.3`, `e_expr-2.4`,
and `e_expr-6.1`–`e_expr-6.5`. The same focused suite includes three explicitly
no-credit boundary groups for arithmetic overflow/zero/IEEE behavior, 64-bit
bitwise shifts, and three-valued NULL/truth/branch behavior. The pinned native
oracle independently produced matching typed outputs for 36 representative SQL
expressions; this is development evidence, not a shipped backend.

Verification: `node --experimental-strip-types --test test/value/vdbe-primitives.test.mjs test/value/mem-numeric.test.mjs test/value/mem-core.test.mjs`, `npm run typecheck`,
and `npm run test:conformance:accounting` pass. Exact mappings and credit labels
are in `test/conformance/cases/stage3-vdbe-primitives.json`. Public SQL credit is
still **0/7** because resolver/compiler/VDBE statement execution does not yet call
these primitives; that is temporary unsupported, not a primitive mismatch.

### Mem canonical-cache repair evidence

The correction prompted by `record:///review.md?card=card-f-a&v=3` adds direct
internal tests for INTEGER+TEXT, REAL+TEXT and IntReal+TEXT, reuse of canonical
cache bytes, forced clearing, subtype clearing, and coexistence through full copy,
shallow copy, move, source reset/borrow invalidation and destination reset. It also
tests `changeEncoding` byte lengths and embedded NUL across UTF-8/UTF-16le/be,
SQLite legacy malformed UTF-8 replacement, odd UTF-16 truncation through UTF-8,
and odd-byte preservation on direct UTF-16 endian swap. These are source-mapped
internal tests, not public SQL execution or SQL conformance credit.


## First-SELECT implementation and promotion ([[card:card-h-b]], [[card:card-h-c]], [[card:card-h-d]])

All eight exact upstream first-SELECT assertions now execute through the public
TypeScript compiler/program/VDBE path. `test/conformance/run-first-select-ts.mjs`
checks each declared operation and exact typed result independently, producing
8/8 credit with zero failed or unattempted operations. Native remains a distinct
8/8 oracle lane plus 4/4 no-credit boundary groups; the historical Stage 2 38+9
inventory remains unchanged and does not contribute to this tranche's credit.
The four companion groups remain no-credit even where focused implementation tests
exercise their parameter, value, lifecycle, encoding, metadata, and close behavior.

- The selected Stage 3 expression/core-scalar lane now earns 40/40 TS credit through public prepare/metadata/step/finalize. This does not promote its 12 companions or the ordinary-scalar backlog described in TRANSLATION.

The historical multi-source semantic-foundation lane had **0 runtime credit**.
The 2026-09-17 bounded runtime tranche now passes the admitted pinned/public matrix
**8/8** and focused comma/CROSS/INNER suite **27/27**. The source artifact remains
exactly **47/47 captured** and is not claimed as 47 runtime passes: LEFT/RIGHT/FULL
unmatched execution remains atomically gated. Public companions cover two/three
sources, USING/NATURAL projection, all encodings, reset/rebind, scan order,
cancel/deadline/work/resource cleanup, and the joined compound arm. GROUP/HAVING,
outer joins, frame/window/aggregate execution, and general functions remain downstream.

### Expression bounded-execution companion

`npm run test:conformance:expressions:bounded` is a translated-runtime public-path safety companion, not additional upstream case credit. It verifies exact scalar work admission, checkpoint abort/deadline behavior, connection `maxResultBytes` preflight for replacement growth, parameter and column-origin inputs, saved-error identity, cleanup, and post-reset reuse. Native boundary captures remain oracle-only.

### Relational working-state pre-implementation gate

`stage3-relational-working-state.json` is a schema-v4, native-captured development gate for ORDER BY, DISTINCT, LIMIT/OFFSET, compounds, and private-state cleanup. The TypeScript private-state safety companions additionally assert exact per-record/logical-byte/KeyInfo-term/merge-move charging and exhaustive cleanup-error behavior; these remain no-credit lifecycle evidence. Validate it with `python3 test/conformance/relational-working-state-manifest.test.py`; regenerate only with the pinned metadata-enabled native library and `capture-relational-working-state.py`. The validator requires literal upstream IDs/setup anchors, exact source identity, typed ordered values, operation partitions, and phase-correct errors. `run-relational-working-state-ts.mjs` attempts/passes 3 literal upstream assertions: declared 18, attempted/passed 3, unattempted 15, upstream credit 2, companion credit 0. `up-distinct-3.0` passes but is no-credit pending exact UNIQUE-autoindex fixture parity; credited IDs are `up-limit-1.2.1` and `up-select4-10.3`. Its two additional exact public-API sorter/ephemeral queries are uncredited smoke demonstrations outside the declared denominator. Companion tests and native matches never establish upstream compatibility.

### Aggregate private-byte correction evidence (2026-09-16)

`maxPrivateBytes` is now tested as one execution-wide bound across simultaneous
sorter and ephemeral cursors, rather than as a separate allowance for each cursor.
The internal private-state suite covers cross-kind reservation, atomic failed
reservation/replacement, post-growth rollback, clear, and close. The public
compound lifecycle suite forces two individually admissible 8-byte INTEGER set
entries to overlap under a 12-byte limit and requires a `kind:"limit"` failure,
first-error identity through reset/finalize, deterministic rerun, full cleanup,
and successful later connection admission. These are no-credit resource/lifecycle
companions: they do not change the relational 18-case accounting or the compound
gate's 22 declared/attempted/passed/credited cases.

### Mixed JSON RIGHT/FULL bounded evidence

`json-right-full.test.mjs` compares 408 pinned native SQL/encoding pairs via public
typed cells, five metadata fields and two reset passes, with ordered assertions
where ORDER BY is specified. A further 24 native error cases retain prepare versus
step/reset/finalize distinctions. USING/NATURAL and CASE-after-NULL-prefix
reevaluation supplement the original cases. All four JSON modules,
TEXT/JSONB, both physical/module directions, duplicates, empty/NULL, ON/WHERE,
independent aliases and bounded correlated arguments are represented. Entry
budget failures, reset/rebind and post-unmatched cancellation are separate tests,
not exact internal phase-failure proof. See [source, commands and remaining gaps](research/recursive-join/json-right-full-evidence.md).

### Historical RIGHT/FULL bounded gate (2026-09-17; superseded below)

`test/conformance/multisource-right-full.test.mjs` compares 7/13 RIGHT/FULL-bearing
cases from the immutable pinned 3.53.4 multi-source capture through the public typed
API and adds reset/rebind plus cancellation, deadline/work, and shared private-state
failure checks. The other six remain explicit zero-credit temporary gates; do not
report the 47/47 native capture as TypeScript runtime credit.

### Historical RIGHT/FULL manifest promotion (2026-09-17; scope corrected below)

Public typed execution now credits all 15 bounded RIGHT/FULL-adjacent stage-3 manifest cases: 13 successful result/metadata cases and two pinned prepare diagnostics. Coverage includes terminal and downstream barriers, both unmatched sides, USING/NATURAL and wildcard ownership, WHERE/ON placement, and FULL downstream composition. UTF-16le/be smoke probes supplement the UTF-8 captured matrix. This is not a claim for neighboring aggregate, subquery, generated-column, or WITHOUT ROWID SQL, which retains its documented gates.

### Repeated-barrier correction (2026-09-17, current)

The 15-case promotion above remains the complete pinned **single-barrier** denominator; it is not evidence for repeated RIGHT/FULL barriers. Repeated RIGHT, repeated FULL, and mixed RIGHT/FULL statements are now public prepare-time atomic failures. Focused tests cover representative downstream and WHERE shapes and prove no partially lowered execution is returned. Per-barrier execution remains an explicit next tranche.

## Aggregate GROUP/HAVING bounded runtime evidence

The original [[card:card-l-c]] slice reported **20/32** exact typed-row/metadata
or expected-diagnostic comparisons and **12/32** atomic typed temporary prepare
errors among its 32 applicable cases. Those figures describe that historical
slice, not the current runner.

[`run-aggregate-group-ts.mjs`](../test/conformance/run-aggregate-group-ts.mjs)
uses the [pinned native case matrix](../test/conformance/cases/stage3-aggregate-group.json).
Its execution lane expects all **34** native-prepare-success cases to be admitted,
with zero temporary exclusions in that lane: 33 typed-row/metadata comparisons
and one expected step error (`sum-int64-overflow`, including partial-row and
finalize-code checks). The 34 include the three encoding fixtures, reset/rebind,
and both mixed aggregate-local ORDER BY controls. The runner separately expects
**five** pinned prepare-diagnostic comparisons; those cases do not execute and
are neither admitted executions nor temporary exclusions.

These are runner expectations, not a report of a new run or a statement of
support for forms outside the matrix. The runner's expression-ownership control
is separate from both counts.
`SELECT`-level DISTINCT over admitted grouped output is additional focused public
companion evidence outside that frozen denominator.

`test/conformance/aggregate-group-lifecycle.test.mjs` exercises that companion and
the grouped producer through the public API: typed duplicate removal including
NULL and NOCASE, result ordering, UTF-8/UTF-16le/UTF-16be execution, reset after a
yielded row and after completion, cancellation during cooperative suspension,
deadline and exact work failures, shared entry/key-byte/total-private-byte limits,
exactly-once private cursor cleanup, reset/finalize first-error retention, and
restored connection admission. `test/schema/catalog-init.test.mjs` separately
proves the bounded schema prerequisite used by the encoding fixtures: a NULL-SQL
`sqlite_autoindex_<table>_1` is reconstructed only for an unambiguous
single-column, non-INTEGER PRIMARY KEY on a rowid table. Composite, UNIQUE,
WITHOUT ROWID, later-ordinal, and other implicit-index shapes remain temporary
schema gates; this does not expand aggregate scope.


The persisted-view control is also a bounded regression check for the G7
composition: public Fetch now resolves the view-local declaration with and
without a shadowing caller, while the caller can still read its own declaration.
The original bind-free SQL matches pinned SQLite 3.53.4 on identical fixture
bytes in all three encodings: INTEGER 1, 3, 5, 7, all five metadata fields,
DONE, two resets, finalize and connection reuse/close. This is native/public
companion evidence, not additional upstream assertion credit or recursive coverage.

### Historical 2026-09-18 ordinary WITH composition checkpoint (recursive status superseded below)

At the ordinary-WITH checkpoint, public companion evidence in all three database
encodings covered represented derived-WITH owners, persisted-view WITH owners
without caller-scope capture, mixed table/CTE CROSS JOIN, grouped aggregate, and
bounded UNION ALL composition. Recursive self-reference was recognized before
ordinary lowering and then rejected with the dedicated temporary prepare
diagnostic; that checkpoint credited no recursive queue execution. Expression-
owned nested WITH remained a distinct asserted temporary gap. Native credit at
that checkpoint remained limited to the immutable card-n-a architecture oracle
manifest. The recursive tranche below supersedes only the old recursive admission
status; it does not relabel architecture or ordinary public evidence.

### Bounded recursive CTE conformance (2026-09-18, current)

The represented recursive subset executes iteratively through the VDBE queue
route: FIFO `UNION ALL`, all-history duplicate suppression for `UNION`, priority
ordering, recursive LIMIT/OFFSET, represented validation diagnostics, and bounded
lifecycle/control behavior. Unsupported recursive source/destination compositions
remain atomic temporary gaps; this is not unrestricted recursive-WITH credit.

`stage3-recursive-cte.spec.json` and its capture contain **5 upstream-credit
assertions + 2 no-credit companions**, executed against pinned SQLite 3.53.4 in
UTF-8, UTF-16LE, and UTF-16BE for **21 pinned native encoding executions**. Native
upstream credit and companion evidence remain separate. Public/internal evidence
remains separate from that native denominator. At the current committed integration
checkpoint, the focused CTE plus affected-compound command passed **75/75** tests
(including A2 `sum(x)` and the grouped ordinary CTE/base-table composition in all
three encodings), with zero failures, skips, or cancellations. Those 75 are test-run
observations, not 75 upstream cases and not an additional native denominator. The
parent review separately reported **48 suites / 163 tests**, but that whole-suite
total is regression evidence only and is not relabeled public CTE credit. A2
contributes three public encoding observations; the B3 grouped-composition
discriminator contributes three public encoding observations. Internal
opcode/lifecycle assertions and no-credit companions remain non-native and
non-upstream.

### Window rewrite implementation accounting ([[card:card-o-b-f]], 2026-09-18; historical checkpoint)

The frame-runtime statement in this checkpoint is superseded by the current execution sections below. The immutable `stage3-window` manifest remains unchanged: 29 declared entries, 28 native executions, 10 upstream credits, and all 29 TypeScript entries unattempted/zero-credit. Source-based `test/conformance/window-rewrite.test.mjs` is deliberately outside that credit denominator. It covers rewrite graph/lifting/sort-copy behavior, selective aggregate-depth repair, exact prepare-time ORDER aggregate misuse, and scalar/table atomic publication gates. Frame runtime remains unsupported, so these tests do not promote any manifest case.


At that historical setup-only checkpoint, window setup evidence added by [[card:card-o-b-g]] does not change the immutable denominator: exactly 29 declared entries, 0 TypeScript attempts, and 0 TypeScript credits. The compiler-level source test inspects emitted setup operations, register/cursor identity, compatible sharing, nested ownership, and the existing atomic public gates; it does not execute a frame or manifest case. Its public architecture gate runs two prepare outcomes in each immutable encoding fixture (UTF-8, UTF-16LE, UTF-16BE): exact pre-rewrite `misuse of aggregate: sum()` precedence and temporary unsupported atomic rejection followed by connection reuse. These 6 prepare assertions remain source/architecture evidence outside the execution-credit denominator.

### Aggregate-window execution contract matrix

The frame-execution implementation denominator is
`test/conformance/cases/stage3-aggregate-window.spec.json`, with settled native
expectations in the adjacent `.json`. It declares exactly **44 cases: 25 literal,
hash-bound upstream assertions and 19 no-credit local companions**. Exactly 43 are
native executable and the pinned independently built 3.53.4 library passes 43/43;
the remaining resource-control declaration is source-only because private
byte/entry/key/work/row ceilings, cooperative yield, deadline and injected cleanup
faults are project controls. This paragraph records the preimplementation
allocation; the execution result below supersedes its former zero-attempt status.

`capture-aggregate-window.py` verifies source identity before capture.
Ordinal 16 (`window4-4.1`) also has a shared-entry topology and public
accounting control in `window-grouped-order-owner.test.mjs`: nine raw GROUP
sorter inserts, no surviving-group sorter, and live reset/finalize refunds.
The required DESC, NULL placement and collation sorts are negative controls.
`capture-window-grouped-order.py` captures the representative typed grouped
coroutines (including partition rollover and HAVING before an explicit frame
with outer ORDER) on all three physical encodings, without allocating new
matrix ordinals.
`aggregate-window-contract-manifest.test.py` fails closed on archive identity,
source assertion/setup hashes, class partition, case order and all denominators.
The source-credit partition covers source algorithms; encoding, typed-value,
composition and safety/resource companions remain visibly non-credit. This matrix
supplements rather than relabels the earlier 29-case window graph/rewrite evidence.

The EXCLUDE source-credit slots are pinned `window8.test` cases `2.1.3`, `2.2.3`,
`2.3.3`, and `2.4.3`: ordinary aggregate `min`/`max`/`sum` cases for NO OTHERS,
CURRENT ROW, GROUP, and TIES. They replace the similarly numbered `.2`
`nth_value` cases, which require special value-function state outside this goal.
The denominator is unchanged. Coverage in these four slots is now aggregate
EXCLUDE over UNBOUNDED PRECEDING..CURRENT ROW, not `nth_value` or
unbounded-following EXCLUDE coverage.

### Aggregate-window execution result ([[card:card-o-c-b]], 2026-09-19)

The superseding TypeScript result is **43 executable attempted / 43 passed**, with
**25/25 upstream-source-credit cases passed**. Source-only ordinal 44 is excluded
from that denominator and was validated separately: **1 attempted / 1 passed**, no
source credit, by `aggregate-window-private-controls.test.mjs`. The public runner
checks tagged values, metadata, errors, physical UTF-8/UTF-16LE/UTF-16BE fixtures
and represented compositions. These finite denominators do not claim exhaustive
SQLite window compatibility; the separate special-built-in section below now
supersedes this aggregate-only checkpoint for ranking/value execution. The spec
and captured artifact retain their allocation-time `accounting` and per-case `ts`
fields as historical capture provenance. Their `currentTsAccounting` field is the
fail-closed current result checked by the contract validator; native expectations
and source-credit labels are unchanged.

### Whole-partition EXCLUDE owner

`window-whole-exclude-owner.test.mjs` checks application-cursor loop and
finalization before ready-row handoff, implicit snapshot/delete as a negative
control, per-row resume, and cleanup after cancellation in the application scan.
The separate pinned capture `window-whole-exclude-native.json` covers nine
queries in each physical encoding (27 variants, two executions each), including
partition rollover, shared filtered aggregates, sorted LIMIT/OFFSET and overflow
followed by rebind on the same statement. Replay uses the metadata and typed-cell
checks in `window-extrema-native.test.mjs`. These checks do not extend the
aggregate or special-built-in matrix denominators.

`window-prefix-exclude-owner.test.mjs` checks the explicit cumulative ROWS
prefix's inclusive bound and Final-before-ready in both normal and EOF code,
with an implicit Step/Value/Delete control. A forced host checkpoint inside
application seek checks resume without re-entry and sticky cancellation with
full refund. `window-prefix-exclude-native.json` adds five companion queries
per encoding (15 variants, two executions each), including mixed layers,
partition rollover, filtering, empty input and overflow followed by rebind.

The admitted unpartitioned bounded ROWS `EXCLUDE CURRENT ROW` application
has separate normal/EOF topology checks in `window-first-nth-endpoint-owner.test.mjs`
and a start-retirement control in `window-bounded-lookahead.test.mjs`. The same
host-seek harness checks bounded resume, cancellation and refunds.
`window-bounded-exclude-native.json` adds four queries per physical encoding
(12 variants, two executions each) with two-sided and following bounds, empty
applications, shared filtered aggregates, sort/LIMIT/OFFSET and overflow/rebind.
Explicit bounded ROWS and ordered current-to-current GROUPS `NO OTHERS`
normal/EOF sites and their implicit controls are checked by
`window-current-no-others-owner.test.mjs`. The host-seek harness covers resume,
retirement and cleanup for these callers, including independent applications
for equal peers and the preceding-to-following ROWS sibling (with and without
partition rollover).
`window-current-no-others-native.json` supplies six queries per physical
encoding (18 variants, two executions each) for the current-end callers:
typed results and metadata, partition rollover, peer collation, shared filtered
aggregates, empty input, and overflow with sticky error/reset/rebind.
These companions add no upstream matrix credit.
Fixed-end ROWS suffix topology checks retain the implicit controls. The
seek-checkpoint harness measures moving starts and post-return retirement,
interruption and release. `window-suffix-no-others-native.json` supplies seven
queries per physical encoding (21 variants, twice each), including the
FOLLOWING empty tail, partition rollover, shared filtered aggregates, empty
input and overflow. These also add no upstream matrix credit.

### Special built-in window executable contract ([[card:card-o-d-a]], 2026-09-19)

`test/conformance/cases/stage3-special-window.spec.json` allocates 43 cases before
runtime implementation: 11 exact pinned `window1.test` assertions and 32 no-credit
companions. The immutable native artifact executes 41/41 SQL cases; two companions
are source-only project safety/atomic-rejection contracts. TypeScript accounting is
0 attempted, 0 credited, 43 unattempted. This denominator is additive to, and does
not relabel, the ordinary aggregate-window denominator.

Run `npm run test:conformance:special-window` for archive/source identity, exact
upstream body hashes, registration/arities, allocation and accounting. After
`tools/oracle/build.sh "$SAIVAGE_CARD_WORK_ROOT/oracle-build"`, run
`npm run test:conformance:special-window:native` to recapture and byte-compare typed
rows, metadata, errors, reset/rebind and interruption outcomes. Coverage includes
all 11 special built-ins, frame coercion versus value-frame applicability, all
EXCLUDE forms for value functions, peers/NULL/NOCASE/order policy, parameters and
argument errors, sharing/nesting/compositions, and UTF-8/UTF-16LE/UTF-16BE.

## Special built-in window execution ([[card:card-o-d-b]])

The special-window contract declares 43 cases: 41 executable and two source-only.
`npm run test:conformance:special-window:ts` runs the 41 public cases plus one
accounting test and currently passes **42/42**; source-only declarations receive no
runtime credit. Coverage includes all eleven registered built-ins, arities/frame
coercions, typed INTEGER/REAL/NULL results, validation and diagnostics, peers and
EXCLUDE, callback/direct cursor branches, sharing/nesting, joins/groups/subqueries/
CTEs/recursive and compound producers, UTF-8/UTF-16le/UTF-16be, interruption, and
accounting. The separate aggregate-window plus rewrite gate passes **92/92** and
retains its own 44-declaration denominator (43 executable, 25 source-credit, one
source-only); these denominators are not combined. As with the aggregate artifact,
allocation-time `accounting` and per-case `ts` fields remain historical capture
provenance, while `currentTsAccounting` guards the superseding **41/41 executable
plus 2/2 source-only** result without changing native evidence or promoting
companions to source credit.

## Ordinary scalar tests-first evidence ([[card:card-p-a-a]])

`stage3-ordinary-scalars.spec.json` inventories 50 active in-scope production ordinary-scalar registration rows and declares 37 cases expanded to 59 encoding observations. Fresh manifest-pinned native capture in `stage3-ordinary-scalars.native.json` completes 59/59 typed observations, including one expected step error for multi-character LIKE ESCAPE. This is reference-only and grants **0 TypeScript credit**. This was the tests-first checkpoint before implementation: accounting was 12 genuinely dispatched registration rows and 38 absent (superseded by the current 50/50 accounting below). `python3 test/conformance/ordinary-scalars-manifest.test.py` enforces pinned catalog rows, checked macro semantics/flags, raw and effective scalar arities, exact assertion and setup hashes, nonempty existing source ownership, fixture existence, absent-row/slice case coverage, identity, status counts, and typed outcome presence. It is profile-specific, not a general C preprocessor. The original unsupported runner recorded 114 zero-credit outcomes (38 absent rows × 3 encodings). It now treats those immutable `tsStatus` values as historical baseline metadata, asserts 50 current dispatchable rows, and requires typed success for persisted Fetch rows. Full behavior/slicing/reproduction notes are in [`research/card-p-a-a-ordinary-scalars.md`](research/card-p-a-a-ordinary-scalars.md).

The ordinary-scalar contract separately records raw FuncDef match arity and resolver-selected effective scalar arity. For `min`/`max`, raw `-3` admits 1..1000, while exact one-argument aggregate/window registrations outrank it; ordinary scalar ownership is 2..1000. The native discriminator case covers aggregate, window, and scalar selections. Validator ownership checks require every absent row and source-owned slice to have cases, nonempty source symbols, and verified assertion/setup provenance.

Following independent review `record:///review.md?card=card-p-a&v=3`, the scalar corpus includes two persisted `scalar_values` column cases across each physical UTF-8/UTF-16LE/UTF-16BE fixture (six public executions). Fixtures carry TEXT, embedded-NUL TEXT, BLOB, and NULL values; expected typed rows are manifest data captured directly from those exact hashed physical fixtures with the pinned oracle. Current public executions honestly reject on absent functions and earn zero credit. Fixture hashes and this coverage are validator-required; the validator also executes every persisted case directly against each fixture with the supplied pinned library and compares typed rows. All 50 rows also have exact semantic routine ownership (or explicit compiler owner for inline registrations), propagated into their slice and covering-case provenance and validated.

The corrected persisted-column gate requires the manifest-pinned native library: `python3 test/conformance/ordinary-scalars-manifest.test.py --library "$SAIVAGE_CARD_WORK_ROOT/oracle-build/build/libsqlite3-oracle.so"`. Capture opens the exact hashed fixtures, and validation independently opens them read-only and compares all typed rows. This supersedes the invalid synthetic UTF-16 `CAST(X'410042' AS TEXT)` setup without changing counts or TS credit.

The final coherence rerun used the exact existing library at `/work/jsqlite2/.saivage/work/cards/card-p-a-a/oracle-build/build/libsqlite3-oracle.so`: `python3 test/conformance/ordinary-scalars-manifest.test.py --library /work/jsqlite2/.saivage/work/cards/card-p-a-a/oracle-build/build/libsqlite3-oracle.so`. It reported 50 rows, 37 cases/59 observations, and 12 implemented/38 absent after verifying source ID and executing both persisted cases against every hashed physical fixture. The former argument-less transcript was invalid and is superseded.

### Ordinary scalar implementation evidence ([[card:card-p-b-a-b]])

The immutable denominator remains 50 rows and 37 cases/59 native observations.
At this tranche checkpoint registry accounting was 47 dispatched and three
explicitly unsupported sibling rows (`printf`, `format`, `round`); the integrated
formatting evidence below supersedes it. The public pattern gate adds five
immutable LIKE/GLOB observations and 24 original boundary observations across the three
physical encodings, including BLOB conversion, ESCAPE and saved-error cleanup,
sets/ranges, NULL/NUL, pattern length, work, cancellation, and deadline. The
source-discriminator extension adds 90 cross-encoding assertions for `%`/`_`,
ASCII-only folding, `*`/`?`, class/range/inversion/literal and malformed classes,
Unicode, BLOB and embedded-NUL conversion, ESCAPE wildcards/NUL/NULL, exact arity
and step-error shapes, and adversarial work. Twelve represented column, parameter,
join, subquery and aggregate compositions and nine failure-reset-reuse lifecycles
run through Public Fetch; the separate focused window case covers a LIKE predicate
moved through window rewriting.
`run-ordinary-scalars-owned-ts.mjs` gives this tranche 26-case/44-observation public
Fetch evidence across physical UTF-8/UTF-16LE/UTF-16BE fixtures. It includes owned
projections of parameter/composition/variadic mixed rows and persisted columns;
it never executes or credits sibling rows. Expected failures compare prepare/step
phase, SQLite kind, result/primary/extended codes, and exact message.

The ordinary-scalar public runner also exercises bounded output/work companions without changing the immutable 26-case/44-observation credit count: pre-allocation failures for Unicode quoting/decoding, concatenation, character construction, hex decoding and random/zero BLOBs; adversarial `instr` work; abort/deadline interruption; first saved-error identity; reset/finalize cleanup; and connection reuse. These project-control companions grant no native or formatting-slice credit.

### Ordinary scalar integrated evidence ([[card:card-p-b-c]])

Current registry accounting is 50/50 dispatchable after the source-shaped
`printf`/`format`/`round` translation. The formatting public gate covers aliasing,
registered arities and exact wrong-arity diagnostics, NULL/missing arguments,
parameters, composition, flags, width/precision, integer/REAL boundaries, SQL
escaping, embedded-NUL termination, output limits, saved-error precedence and
cleanup. The immutable denominator remains 50 rows and 37 cases/59 native
observations; formatting and pattern companions do not inflate it. Date/time,
math, JSON, aggregate, and window registries remain separate scopes.

### Formatting non-emitting width discriminator ([[card:card-p-b-b]])

The focused formatter native/public gates distinguish pinned SQL `%n`/`etSIZE`
from emitting conversions: literal/dynamic width is ignored for output, dynamic
width alone consumes an argument, and surrounding literals/neighboring `%d`
retain argument order under a five-byte result ceiling. Emitting hostile width
continues to fail with the typed result limit and statement lifecycle coverage.

### Ordinary math tests-first corpus (SQLite 3.53.4)

`test/conformance/cases/stage3-math.spec.json` is the immutable, profile-specific
contract for the `SQLITE_ENABLE_MATH_FUNCTIONS` block in `src/func.c`. It inventories
30 active `FuncDef` rows (29 names; `log` has arities 1 and 2), including the four
`SQLITE_HAVE_C99_MATH_FUNCS` rows, exact macro-derived flags, user-data, callback
families, aliases, and wrapper branches. Twenty-three selected/source-derived cases yield
69 exact native observations across UTF-8, UTF-16le, and UTF-16be. REAL observations
carry IEEE-754 hex plus C hex-float text, so signed zero and nonfinite values never
pass through JSON numbers. Cases cover parameters, persisted REAL/TEXT/BLOB/NULL
columns, composition, coercion, signed-int64 endpoint preservation and
INTEGER-to-double precision loss, domains/poles, NaN-to-NULL, infinity, precision,
and result storage class. `capture-math.py` pins source/profile and
`math-manifest.test.py` rejects registry or capture drift. `run-math-cases-ts.mjs`
uses only the public API and requires **23/23** TS credit (69/69 observations).
Finite transcendental payloads are observations of this host libm, not a claim that
all supported hosts return identical last bits.
A separate A20 regression captures 44 pow boundary pairs / both aliases through
132 three-encoding public observations with reset, binding, all five metadata
fields and arity controls. It adds no selected upstream-corpus credit to 23/69.
[Reproduction, bounded adaptation and commands](research/a20-pow.md).

## Date/time selected accounting

The date/time slice uses the same exact-result and public-path rules above. Its
current declared denominator is 29/29: 18 body-hashed assertions from pinned
`test/date.test`/`test/timediff1.test` plus 11 exact `src/date.c` source-control
assertions for simultaneous JD/YMD/HMS authority and 24:00 cache invalidation.
Two result-class companions and nine range boundaries are outside that denominator.
The 40 declared cases produce 120 independently captured native observations and
are compared through public Fetch execution under UTF-8, UTF-16LE, and UTF-16BE
with exact SQLite storage classes. Six clock/timezone/resource lifecycle contracts
remain separately reported seam evidence. These bounded counts do not claim full
`date.c` corpus compatibility.

## JSON foundation ([[card:card-r-a]])

`test/conformance/json-foundation.test.mjs` covers public Fetch JSON/JSON5
canonicalization, duplicate labels, exact JSONB bytes, BLOB/nonminimal input,
malformed/truncated/depth branches, NULL/subtype composition, work/result limits
and post-error lifecycle. The scalar, aggregate and table focused files cover
`json_extract`, empty aggregate finals, and the 12 current table-function cases.
Those public Fetch cases cover all four `json_*`/`jsonb_*` each/tree producers,
scalar/root arguments, parameters/reset, visible and hidden columns, JSONB container
storage, expression projection/WHERE, ORDER/LIMIT/OFFSET, left-to-right JSON and
physical-left correlation, and ordinary/grouped aggregate consumers with HAVING.
Native comparison uses the
manifest-verified SQLite 3.53.4 CLI built by `tools/oracle/build.sh`; it is bounded
evidence for these cases, not a claim for later unimplemented JSON consumers.

- JSON scalar public-path coverage: `test/conformance/json-scalar-full.test.mjs`
  covers type/length/error detection, quote/array/object subtype consumption,
  insert/replace/set/remove/patch, append paths, duplicate labels and arrows.
- Scalar review corpus includes non-leading parser positions, duplicate lookup,
  root/sequential edits, array insertion, and public BLOB metadata for JSONB
  constructor/edit/patch rows.
- Public scalar mutation evidence covers leading/middle/trailing NULL-path skips,
  root-removal SQL NULL/stop semantics, `[#-0]`, in-range and out-of-range
  `[#-N]`, array insertion distinctions, and exact JSONB result bytes.

`json-blob-document.test.mjs` pins the 3.53.4 tag-20240123-a distinction through
public Fetch: text-BLOB documents, ambiguous JSONB-looking prefixes, malformed
text, valid JSONB neighbors, NULL, validation flags, extraction/edit, each/tree,
metadata/storage classes, and saved-error lifecycle, while constructors retain the
ordinary-BLOB-value error.

### Persistent-index planner/lowering matrix (W1/W2)

`test/conformance/run-index-planner-ts.mjs` executes all 23 pinned cases through
the public fixture/open/prepare/bind/step API for UTF-8, UTF-16LE, and UTF-16BE.
All 69 executions require exact public rows/errors and every exact/min/max
invariant for the nine production-private counter families exposed only by the
test adapter. `inProbes` is zero outside index-backed IN.
`index-planner-manifest.test.py` validates pinned source identity,
captures, accounting, and credit; five unsupported atomic setup gates remain
explicitly unattempted and receive no credit.

`wr-fresh-where.test.mjs` reuses the hashed three-encoding matched bank to
exercise the internal singleton drain request: `wr_c` run 213 with canonical
supply, and with `payload` demanded, secondary run 225 loses to primary run
215. A named secondary control does not substitute for the unforced choice.
The legacy-sort bank isolates the planner-only coverage flag in subset costing;
cost-only partial descriptors on the matched bank distinguish eligible constant
predicates from collation, column-RHS, NULL, truth and reversed-operand cases.
The left-associated schema AND retains the payload surcharge (225); both
right-associated forms clear it (213). All require full implication for
admission and canonical supply after selection. No changed-predicate index
pages are read: this is source-backed planner evidence, not native execution on
partial-index images. `wr-fresh-select.test.mjs` independently exercises reached
matched and fresh reads on the unchanged images, including exact canonical
positioning, the unforced primary alternative and saved reset errors.
[`wr-fresh-right-or.test.mjs`](../test/conformance/wr-fresh-right-or.test.mjs)
adds a successful fresh secondary hit to that bank without replacing the
acquisition control. Both numeric binds and the NULL control check typed
results and lifecycle, the matched prefix, and separate fresh-arm movement.
The numeric cycles require an exact canonical lookup, separate OR and RIGHT
membership, and projection-dependent field reads before sorting and row
publication. Native results and metadata are the semantic oracle; movement
and field events are observed in TypeScript, not native I/O measurements.

## Advanced-index execution and credit boundary

The advanced harness executes **30 public TypeScript row cases** (10 cases across
UTF-8, UTF-16LE, and UTF-16BE) and credits **24 encoding/case pairs**:
`wr-primary-exact`, `wr-primary-prefix`, `wr-secondary-suffix`,
`index-backed-in`, `composite-equality-two-ranges`,
`multiple-range-neighbor`, `partial-implied`, and `expression-identical` in
all three encodings. The two negative `partial-not-implied` and
`expression-mismatch` pairs are attempted public rows but remain `unattempted`
for *selected-access* credit, zero selected-access credit: their native EQP and
unforced TypeScript path are truthful base scans, not selection of `p_live` or
`e_expr`.

Selected-access eligibility requires the same frozen SQL/bindings and hashed
fixture in each encoding, independently captured pinned native typed rows and EQP,
public typed rows and bounded nine-family accounting, and a physically opened
loaded selected root with its KeyInfo, live equality-key seek and matching
position/iteration (not just a planner label or green rows). The all-encoding
public probes establish this for `partial-implied` (`p_live`, one ge seek,
`deferred-unused`, zero table seeks) and `expression-identical` (`e_expr`, one ge
seek, `deferred-base` table lookup); captured native EQP selects those indexes.
Negative controls establish base-only execution, so they do not earn positive
selected-access credit even though their rows and counters pass. Review-derived
NULL/rebind and corruption probes reinforce the boundary, but are not frozen
native recaptures or extra credit. This bounded selected-access eligibility does
not establish general optimizer parity or add joined selected-IN credit. Admitted
joined selected-IN now executes through the shared selected-loop/producer path;
its separate native/public and lifecycle evidence is mapped in
[the translation guide](TRANSLATION.md) and
[the delivery evidence](research/selected-select-in-delivery.md), outside this
frozen 30-pair denominator.
The frozen `partial-implied` access label is `deferred-unused`, not `covering`:
pinned SQLite emits lazy `OP_DeferredSeek`, but no table record is read and the
observable `tableSeeks`/`tableNext` contract remains exactly zero.
Ordinary-index W1/W2 remains 69/69. The selected rowid-tail compatibility gate
is separate: run `test/conformance/capture-index-rowid.py --library <pinned-lib>
--output-dir <dir>`, then set `INDEX_ROWID_NATIVE_ROOT=<dir>` for
`node --test test/conformance/index-rowid-differential.test.mjs`. It compares
both rowid callers and `NOT INDEXED`, with unchanged fixture bytes per native/TS
pair, five metadata fields and typed step/reset/rebind results in all three
encodings. Short and oversized headers, noninteger and insufficient-width tails,
and preceding-field damage are distinct controls. Separate serial 10 and 11
fixtures match the native read-only NULL when the expression `Column` is
reached. Every execution is compared directly, without divergence allowances.
`record-primitives.test.mjs` also checks mixed strict/Column cache access,
header and payload bounds, exact consumption and strict storage rejection.

The original tests-first snapshot was native-only and recorded advanced public TS
attempted/credited as 0/0; that snapshot is superseded by the boundary above.
The contract still retains **30 separately obtained pinned native captures** for
the same ten cases. Validate source identity, captures, accounting, and credit with
`npm run test:conformance:advanced-index:manifest`; recapture with
`npm run test:conformance:advanced-index:native`. Native captures cover WITHOUT
ROWID primary/secondary layout and lookups, partial implication neighbors,
expression identity neighbors, index-backed IN, and composite/multiple ranges.
Native-only reset/clear/rebind/finalize, resource-limit, statement-status, and
selected-page corruption companions remain evidence outside the 30-public-row
credit denominator and must not be counted as public attempts or credits. The two
corruption companions per encoding require unrelated off-path success before and
after the exact selected `SQLITE_CORRUPT`.

All public executions retain the nine-family private accounting contract.
`residualTests` counts reached rejection tests, not rows. In `expression-mismatch`
the first conjunct runs on three rows and the second on two (zero with a NULL
first binding). The forced nested-COLLATE controls likewise retain both tests
without an equality seek. These counts do not identify the cursor supplying an
expression. Physical rowid movement is checked at `tablePosition`: the exact
expression prefix positions its owning table once (zero on NULL), the forced
mismatch positions ids 1, 3, 2 in index order, and neither the deferred-unused
partial path nor the unforced scan neighbors do point positioning.
`inProbes` increments only for executed index-backed IN probes and is zero on the
four current partial/expression non-IN fallback cases.

`expression-index-order.test.mjs` also checks positioned JSON expression reads
on the first arm of correlated ordered/unordered UNION ALL, direct subtype
readers, the consumed-ORDER and serialized-sort scalar pair, LEFT null-row
recomputation, malformed selected slot (code 11) versus off-path table access,
and eligible versus typed VIRTUAL expression supply. The `positioned-arrow.sql`
fixture also compares live `->`, `jsonb_array` and `jsonb_object` subtype
producers with their stored slots, including demand through `->` and unary plus.
The two VIRTUAL variants use the SQL in `fixtures/positioned-generated.sql`. `run-advanced-index-ts`
checks slot 1 in residuals and projection on forced ordinary/CROSS scans with
no seek on mismatched slot 0, including NULL rebind. These controls do not
change frozen selected-path accounting.

`expression-index-order.test.mjs` uses separate 3.53.4 fixtures in all three
encodings. It checks which physical descriptor opens, paired forward/reverse
movement, full versus partial ORDER proof, and typed scalar and correlated
results across reset. The wrong index, rowid order, different expression,
and mismatched collation retain their sort. Real-sort JSON payload handling
is not certified by these structural controls and the frozen accounting
is unchanged. `expression-index-null-order.test.mjs` adds ASC/DESC physical
keys and ASC NULLS LAST/DESC NULLS FIRST across all three encodings. It
checks same-cursor seek, bounded restart and advance; mixed, single-partition
and empty inputs; ordinary LIMIT/OFFSET and scalar/linked first and reset.
The mixed cases include a compatible physical rowid suffix in both scan
directions and retain sorting for incompatible direction, term identity,
collation, later non-default NULL placement or a range-constrained scan.

The expanded review gate is
`node --experimental-strip-types --test test/conformance/run-advanced-index-ts.test.mjs`.
The historical **18/40 pass, 22 fail** result is superseded by focused current
verification below, not a credit denominator. All-encoding selected/off-path
corruption, lazy DeferredSeek, reset/rebind/limits, join provenance and selected
path order, exact-source/alias and expression-shape identity, NOT-NULL implication
and IIF/CASE boundaries are review-derived probes rather than native recaptures.
The two negative controls remain zero selected-access credit; the six positive
partial/expression encoding pairs meet the criterion above independently of the
whole-suite test count. See the revision-labeled fidelity audit for historical
failure localization and current boundaries.

2026-09-29 partial-proof safety correction: public advanced-index joined same-name nullable-row companion rejects `m.c` as evidence for `p.c IS NOT NULL` in the three fixture encodings, forward/reversed and LEFT joins with reset, comparing unforced to `NOT INDEXED` and rejecting forced unusable `p_live` at prepare. This is a regression outside the frozen 24/30 selected-access accounting; it adds no capture credit or optimizer-wide claim. Source: `where.c:whereUsablePartialIndex` and `expr.c:exprImpliesNotNull` (SQLite 3.53.4).

## Native IN-only composite range and immutable statistics discriminator ([[card:card-s-c-d-c]])

A separate development-only producer, `test/conformance/capture-in-range-stat.py`, validates the manifest source ID before constructing six immutable fixture files (`test/conformance/fixtures/in-range-stat-{utf8,utf16le,utf16be}-{before,after}.db`). Construction writes occur only in development; verification reopens all snapshots with `SQLITE_OPEN_READONLY`. The after snapshots contain native-generated `sqlite_stat1` from `ANALYZE`; this pinned library does **not** enable STAT4 and the schema has no `sqlite_stat4`. Do not attribute a STAT4 choice or extrapolate optimizer parity.

`test/conformance/cases/in-range-stat-native.json` stores SHA-256, typed rows (including INTEGER/REAL/NULL and the UTF-encoded database variants), exact row order, full native EXPLAIN opcodes with arguments, EQP and FULLSCAN_STEP/SORT/VM_STEP for forced `t_ab`, unforced, and `NOT INDEXED` controls. The composite query has **no equality predicate on `a`**: duplicate `1`, REAL `1.0`, NULL and `2` IN RHS, `b>=12 AND b<=15`, `c>0.0`, with a separate NULL/duplicate RHS neighbor. Native selected EQP is `SEARCH t USING INDEX t_ab (a=? AND b>? AND b<?)` in all snapshots; RHS `OpenEphemeral`/four `IdxInsert`/`Rewind`/`Next`, `SeekGE` and `IdxGT` coexist; full-scan control returns identical typed rows but has 303 full-scan steps versus zero for the selected path. This distinguishes indexed IN probes from post-filtered scan results. The statistic-choice neighbor changes from `SEARCH ... t_a (a=?)` pre-ANALYZE to `SEARCH ... COVERING INDEX t_ab (a=? AND b=?)` plus sorter post-ANALYZE, with `t_a='304 76'`, `t_ab='304 76 1'`, `t_b='304 2'` in stat1; the composite selected path itself does **not** change. This proves a selected native path difference, not only a cost-estimate change.

`python3 test/conformance/in-range-stat-native.test.py`, `python3 test/conformance/capture-in-range-stat.py --library <manifest-pinned-lib>` (without `--regenerate`), and `node --test test/conformance/in-range-stat-ts.test.mjs` verify the frozen data and public execution. At the earlier tests-first checkpoint TS rejected selected composite IN and
stat-choice IN at prepare; that is **not current behavior**. The six frozen
stat-choice before/after cases now run unforced through the represented stat1
planner and assert selected t_a/no sorter before versus covering t_ab/two
IN probes and four sorter rows after, with forced alternatives in all three
encodings (`in-range-stat-choice-red.test.mjs`). The frozen composite IN/range
cases also have public selected-index checks in `in-range-stat-ts.test.mjs` and
`in-range-selected-red.test.mjs`; compare the separate `NOT INDEXED` scans as
row controls, not selected credit. Frozen capture is two-field evidence, not a
pinned three-slot native oracle. Source owners: `where.c:whereLoopAddBtreeIndex`
/ `whereInScanEst` / `whereRangeScanEst`, `wherecode.c:codeINTerm` /
`sqlite3WhereCodeOneLoopStart`, `analyze.c:analysisLoader` /
`sqlite3AnalysisLoad`, and selected VDBE cursor reset/end transitions.

2026-09-29 correction to the historical joined selected-IN gate above: one
selected IN prefix with an optional range now executes per-key composite seeks,
including a joined LEFT nullable-row case and reset/rebind. The all-encoding
`in-range-selected-red.test.mjs` and advanced-index joined regression check
rows and access, not general optimizer/statistics parity. A subsequent per-slot
revision extends the tested selected shape to two slots, and three-slot
single-table rebind / joined LEFT selected-seek cases are also covered in each
encoding. Do not infer arbitrary RHS/vector IN admission or a pinned native
three-slot differential capture from these tests.

### Joined ordinary-index IN companion

On the existing UTF-8/UTF-16LE/UTF-16BE fixtures, forced `m_abc` with join
key `y.a=x.a` and `y.b IN (1,3)` must prepare. With `x.id=2` and
`ORDER BY y.id DESC`, it and `NOT INDEXED` return INTEGER `(2,3),(2,1)`
then DONE, with two positional `main.m.id` INTEGER metadata records (both
named `id`). Check fresh and after reset. Pinned native EQP distinguishes
`m_abc (a=? AND b=?)` from `SCAN y` and the same-field `y.a IN (1,3)`
residual (`m_abc (a=?)`). The residual also returns `(2,2)` between the
other rows. Separately, public TS private seeks/probes are exactly 2/2, 0/0,
and 1/0 respectively on each run. These are not SQLite statement counters.

Replay with a pinned SQLite 3.53.4 library built with
`SQLITE_ENABLE_COLUMN_METADATA`:

```sh
python3 -B test/conformance/replay-joined-in-native.py --library /path/to/pinned/libsqlite3.so
node --experimental-strip-types --test --test-name-pattern='joined forced IN-prefix' test/conformance/run-advanced-index-ts.test.mjs
```

This companion adds no frozen credit: the advanced corpus remains 24/30
credited. The independent forced partial-index prepare-rejection control
remains required.

2026-09-29 bounded composite-IN safety evidence: six frozen encoding/state
public selected-vs-`NOT INDEXED` controls with malformed t_ab root return SQLite
code 11 on selected seek without poisoning off-path rows. Six duplicate-RHS
limit checks confirm a selected seek occurs before private RHS comparisons hit
`maxWorkUnits` and the connection remains reusable after finalization. The
finite-array work accounting is a browser-safe safety adaptation, not SQLite
RHS Btree complexity parity.

2026-09-30 selected two-slot IN checks: all six frozen encoding/state fixtures
cover two equality slots, duplicate/NULL RHS, selected/unforced physical seeks,
and LEFT unmatched-once. New-case expected rows were compared against host
SQLite 3.45.1, not independently captured pinned-native behavior. The pinned
fixture's original cases and their immutable oracle remain untouched.

Selected IN RHS order: six UTF-8/16le/16be before/after fixture queries were
independently run against manifest-pinned native SQLite 3.53.4 through read-only
CTypes API, then asserted through TS public selected-index statements with
unsorted duplicate/NULL two-slot RHS and physical seek evidence. Tests also
exercise bounded RHS construction before first seek and post-error reuse.

2026-09-29 [[card:card-s-c-d-f]] stat-choice check: six public pinned
UTF8/16le/be pre/post ANALYZE cases in `in-range-stat-choice-red.test.mjs`
pass typed rows, forced alternatives and selected access/sorter accounting;
`where-plan-analysis.test.mjs`, `without-rowid-primary.test.mjs`, and
`run-advanced-index-ts.test.mjs` pass 98/98 together. The latter's joined
single-field IN expectation was corrected against independent pinned 3.53.4
read-only EXPLAIN (join equality index seek; IN residual); it is not a
multiple-probe credit. Unrepresented STAT4 refinements and additional stat1 formats are not
covered by the six fixture choices; no general planner parity is claimed.

[[card:card-s-c-d-f]] regression checkpoint: the six stat-choice public cases
pass but `in-range-stat-ts.test.mjs` still fails post-ANALYZE unforced composite
selected probes, and `in-range-selected-red.test.mjs` fails three analogous
and six joined two-slot access checks. Native capture uses `t_ab` for the
unforced composite in all snapshots. Treat the earlier tests-first rejection
paragraph as historical, not current execution status.

[[card:card-s-c-d-f]] updated focused checkpoint: the insertion-order
case-2 subset adjustment makes the six frozen stat-choice checks and the
selected composite/paired-range and joined two-slot access assertions pass
in `in-range-stat-choice-red.test.mjs`, `in-range-stat-ts.test.mjs`, and
`in-range-selected-red.test.mjs` (52/52 together). The red checkpoint above
is historical; native path comparison is bounded to these fixtures, not
full `whereLoopInsert` or STAT4 fidelity.


### R1 partial Boolean implication correction (2026-10-02)

`expr.c:exprImpliesNotNull` (6698–6768) distinguishes true-only from non-NULL proof and has no TK_AND/TK_OR cases. `where.c:whereUsablePartialIndex` (3700–3735) consumes that proof before choosing a partial index. The former TS unconditional AND recursion under NOT was unsound: NULL AND false is false, so NOT can be true while the partial predicate column is NULL. Nested AND now yields no proof; top-level conjunct splitting remains in `analyzeWhere`. Query-side OR is **not a direct translation of this switch**: the bounded true-only extension requires both arms independently prove the target and is disabled in every seenNot/non-NULL context. This compensates for absent upstream OR-derived analysis terms in the represented scalar path, rather than installing general OR optimization. If OR is true at least one arm is true; requiring both true-only proofs is sufficient. It cannot establish non-NULL OR operands (NULL OR true is true). Pinned public capture confirms `a=1 AND (c>0 OR c<0)` still admits forced p_live; removing this positive branch would reject a represented valid proof. Index-predicate-side OR remains a separate pinned `sqlite3ExprImpliesExpr` branch.

Verified pinned 3.53.4 native read-only fixture behavior in UTF-8/UTF-16LE/UTF-16BE: `a=1 AND NOT(c>0 AND a=2)` and reversed arms reject forced p_live at prepare and return INTEGER ids 1,2 unforced/NOT INDEXED. Parameter neighbors `[1,1]` and `[NULL,2]` return empty controls. The public regression checks both orders, reset/rebind, NULL, forced preparation rejection, zero unsafe index seeks, damaged partial-root off-path isolation, and a valid c>0 selected neighbor. No output filtering is used to compensate for an incomplete index. Frozen 24/30 selected-access accounting is unchanged; no general optimizer or complete implication claim follows.

## card-k-h-b working-tree checkpoint (independent acceptance pending)
Current integration232/232 components, input_drift=[],30s watchdog; manifest
SHA256 dff51b4a05945ab6e73d74563ff7a22cfbaa015d15155447b5791351498a4615.
Original FULL/FULL and window public native reproducers6/6 across encodings;
new mixed USING public/native9/9, five metadata fields and ordered typed rows.
Existing63 supplemental captures and12 adapted join8 captures are not new
native runs or exact upstream ports. Encoding-split wrappers preserve assertions,
not expand case credit. Commands/hashes, controls, earlier failures and incomplete
source review are in [focused progress](research/card-k-h-b-runtime/progress.md).
No global compatibility or final acceptance inferred from these component counts.


### card-k-h-b continuation checkpoint (working tree, review pending)
Native-FIRST continuation corpus adds21 discriminators (seven x three encodings):
LIMIT0, unmatched-drain OFFSET, scalar/EXISTS stops, compound LIMIT, downstream
LEFT selected-index IN, and RHS selected-index unmatched drain. Public consumers
compare ordered typed duplicate rows and all five metadata fields, repeat after
reset/clearBindings, and reuse the connection. Independent pinned recapture
compares byte-identically; no expected values were revised to fit TypeScript.

The settled-target verifier now shares `reachesOwningReturn`: consecutive Return
opcodes must reach the owning register, with invalid/unsettled targets rejected.
Pinned vdbeaux.c995–1068 is debug verification, not runtime jump rewriting; TS
has no Noop/Explain opcodes. Producer-stop identities and coroutine/Gosub
boundaries remain distinct. Source reread confirms wherecode.c2740–end records
ON matches before interior/downstream WHERE, where.c WhereEnd closes reverse
and drains forward, and selected RHS indexes must be invalidated before drain.
Original window input uses physical cursor bindings across Yield; retained
register producers are not claimed covered by this input-edge change.

Fresh helper-tree evidence: focused122/122 plus typecheck; original gap6/6;
integration232/232 components, all three prerequisites exit0, input_drift=[];
build and Chromium current38+gap2=40/40. Exact commands/artifacts/hashes are in
`docs/research/card-k-h-b-runtime/{progress.md,hashes.json}`. These are internal
checks, not parent independent acceptance or complete owning-path fidelity
approval. Explicit-path/hunk commit review remains pending; inherited bitwise
changes in vdbe.ts/run-advanced-index must not be staged as this card's work.


### card-k-h-b settled delivery checkpoint — 2026-10-05
Post-v27 rerun deliberately froze project inputs throughout integration:
`python3 tools/test/integration.py --jobs 2` proc-f63b10d733c3 exit0,
232/232 components, three prerequisites exit0, input_drift=[], unchanged30s
watchdog. Manifest work:///cards/card-k-h-b/integration-run/manifest.json,
SHA256668a4d4bd49c4290619ff4de73bcdb06253cdf522917d34a6d879f21e171e67e.
Previous drift run remains exit1; this new run resolves that verification question.
Continuation corpus33 native captures (11 x3), public30 admitted success contracts
plus3 declined ordered-physical-derived checks. Those3 are not native-success TS
credit. Direct transient names survive substitution; explicit AS takes priority.
Original repeated FULL/FULL/window6/6, focused165/165 and browser40 passes remain
applicable: runtime/test inputs have not changed since those checks. No universal
aggregate/correlation/derived ORDER or WR composite-key admission is claimed.
Source/control review and exact hashes/commands are in the focused research.
Internal execution evidence is not parent independent fidelity acceptance.

### Reopened R1/R2/R3 delivery correction
Singleton RIGHT/FULL admission is a historical milestone, not the current gate.
Represented repeated execution is implemented pending independent acceptance;
WITHOUT ROWID complete PK tracking is now represented (see
[corrective evidence](research/recursive-join/wr-right-full-evidence.md));
ordered physical-derived compositions and
currently declined aggregate/correlation neighbors remain typed temporary
unsupported. R2 adds distinct store/common-budget simultaneous ownership proof
using the native-FIRST aggregate case in all encodings; not native allocation
parity. Exact-export evidence and inherited prerequisite attribution are in
`docs/research/card-k-h-b-runtime/closure.json`.

R4 right-residual corpus: independently captured pinned native FIRST30 (10 IDs ×3 encodings), ordered typed rows and five metadata fields, repeated reset comparison. Additional3 early-positioning and3 injected first-error/reset/reuse contracts observe TS control, not native work/error injection parity. See focused h-b R4 research; prior integration counts remain historical until rerun.

### Selected rowid OR bounded runtime evidence
Native captures and public selected-plan comparisons are inventoried in
[OR evidence](research/card-s-f-or/verification.md). Captures are not TS passes or
C-cost parity. The separate multi-page browser lane compares 1629 typed rows and
reset in all three encodings; physical trace/page-count tests run internally in
Node. Whole-product compatibility and untested nullable/WR union optimizations
are not implied. Candidate identities and fresh delivery gates are retained in
[[card:card-s-f-c]] status.

### Selected persistent WR Case5 finite evidence

[WR acceptance matrix](research/card-s-i/acceptance-matrix.md) separates selected
ordinary/INNER/simple scalar/finite LEFT consumers from fallback controls and
remaining audit boundaries. Accepted typed page VM owns physical-PK dedup;
rowid RowSet evidence above is not its execution proof. Independent source
capture credits five exact execsql cases (whereI-3.0 and1.2/1.3/2.2/2.3), not
encoding multiples, setup/EQP diagnostics or supplemental authored SQL.
Focused315 and independent d22 checks are finite selected evidence, not an original225 file gate. Actual selected browser6/6 is separate from full46:45pass/1fail window/private-live-rows byte-limit fixture. Parent routes its owning diagnosis; no full-browser waiver.

[Residual attribution](research/card-s-i/original225-residual-attribution.md) replaces the earlier222/3 diagnosis: packaged225/225 and archive224/1 missing generator prerequisite plus separate2/2 retry are distinct. Endpoint/byte/sorter proposals remain provisional, excluded from WR publication. Additive LEFT-order and delegated packed/logical reserve-overlap review tests close finite observation gaps without approving original-owner expectation edits. Full allocator/optimizer parity and whole-product acceptance are unclaimed.

### Bounded STAT4 consumer verification

Loading and bounded equality/prefix/literal-IN/scalar-range/HIGHTRUTH consumers
are delivered, including invalid-prefix scalar range sample counts and close-bound
fallback through `stat4-skipscan.ts`. `skiprange-*.test.mjs` in the same research
family adds all-encoding selected execution, malformed/scalar extraction and
midloop failure/retry controls; `numeric-production.test.mjs` checks the canonical
numeric semantic producer shared by costing and VM lowering. These are finite
assertions, not general optimizer or parameter-plan parity. The [mapped consuming review](research/card-s-h/d-diagnosis/MAPPED_REVIEW.md)
connects producers, caller restoration, cleanup and finite independent committed
evidence. Exact selected Index/PhysicalIndex controls complement public typed
rows/metadata/reset/error and qualitative cursor-work assertions; observed schema
and rebuild checkpoints are swept for primary-error cleanup and same-owner retry.
These establish bounded coverage, not exhaustive native cost/resource compatibility.

`stat4-keystats.test.mjs` compares virtual-prefix/gap/count/error behavior against
`stat4-keystats-oracle.c`, independently compiled with the pinned amalgamation.
The retained captures allow ordinary runs without a native backend; optional
`STAT4_KEY_ORACLE` reruns internal comparisons. Research `public-first.test.mjs`
checks selected private actual cursor work and public typed rows/metadata/reset/
errors across three encodings. These checks do not establish parameter plan parity
or exhaustive caller/resource acceptance. Current extent and residuals:
[guide](TRANSLATION.md#optional-stat4-loading-and-selectivity-consumers);
[revision-bound commands/results](research/card-s-h/c-red/consumer-progress.md).
Finite ordinary and OR/join consuming work/reservation unwind controls and native
success/error frontier controls are retained in
[OR lifecycle evidence](research/card-s-h/c-red/or-unwind-progress.md). Exact
committed candidate integration checks are documented separately in
[isolation evidence](research/card-s-h/c-red/isolation-progress.md); passing these
bounded checks is not by itself independent review acceptance. Sequential overflow
copy/error order and bounded committed input verification are covered separately
in the [d evidence inventory](research/card-s-h/d-diagnosis/README.md).

Input limitation: the three `c-red/*-progress.md` targets immediately above
are absent from the authenticated exact-G55 export. Their retained descriptions
are historical attributions, not independently revalidated commands or fresh
acceptance. The complete source text and layer identities remain in
[merge provenance](research/merge-provenance/g56-doc-layers.md). No claim here
requires inventing those artifacts or expanding this bounded reconciliation into
whole-corpus recovery.


### INNER destination stabilization

INNER direct-result stabilization preserves the original20-unit early-LIMIT regression and adds pinned typed metadata/zero/offset/reset plus exact18-failure/19-completion checks. No new compatibility denominator or broad credit. [Evidence](research/card-k-c-inner-limit/README.md).

### Historical Stage2 sequence diagnostics

`run-ts.mjs` uses each case's `diagnosticExpected` for current operation-sequence
observations; `expected` retains the historical unimplemented baseline, not current
support authority. This lane asserts exact declared error distinctions and sequence
completion but grants **zero compatibility credit** (completion alone does not
compare returned values with the pinned oracle). It reports mismatches as nonpass
with a final attempted/failed/unattempted denominator. Accounting regression also
injects an unmatched expectation to verify fail-closed reporting. See [V1 repair
evidence](research/card-m-packed-independent-review.md#v1-repair--historical-baseline-versus-current-diagnostic-accounting).

## Recursive physical consumer companion evidence

The two common-checkpoint recursive physical join/join+sum shapes now match
pinned native typed rows and full metadata across three encodings, twice after
reset. Five additional companion shapes have 15 native/public observations,
separate from the five credited upstream recursive assertions. Shared join/group,
bind/reset and operation controls are covered by `recursive-cte-join.test.mjs`.
See [source comparison and exact evidence](research/recursive-join/README.md).
Admission regressions in `cte-admission.test.mjs` preserve represented derived
inner-join and distinct multiple-recursive routes; these are separate from the
physical-join specialization. Retained recursive readers additionally support
RIGHT/FULL on either side: [132 native/public typed and metadata comparisons](research/recursive-join/right-full-evidence.md)
include duplicates, empty recursive input, ON/WHERE, aggregate, two RHS aliases,
and independent downstream readers, each reset twice. Mixed value input covers
INTEGER/REAL/NULL/empty TEXT/BLOB. This does not close broader nested WITH
composition, unrepresented joined compound/window inputs or
original225/release obligations. No additional upstream assertion credit is claimed.


## Direct JSON Window input

Single-source JSON each/tree Window inputs now consume the original shared WHERE
coroutine with source-identity register locations and independent rowid, rather
than B-tree Column/Rowid. Existing window rewrite/frame owners remain unchanged.
This is bounded progressive admission, not arbitrary module/window support.
Pinned metadata/typed rows and reset comparisons:60 variants/180 native runs;
no new upstream assertion credit or denominator change. Direct controls include
admission and suspended cancellation/deadline recovery. See
[finite evidence](research/direct-json-window/README.md).

## JSON validation execution controls

`json-validation-progress.test.mjs` retains the million-NULL JSONB witness and exercises real post-admission scheduler suspension for strict validation and binary/TEXT error-position parsing, work/cancel/deadline saved-error/reset/recovery. This is finite author evidence, not full-suite or whole-SQLite credit. [Evidence and limitations](research/card-r-a-json-validation-progress.md).

## Wide compound correction evidence

[Native-first wide96 and resource repair](research/compound-wide-repair.md) adds
no upstream conformance credit. Public compound22 and expressions40 remain their
exact declared/attempted/pass/credited allocations. Relational18 remains3
attempted/pass,15 unattempted,2 upstream credits; native width probes are not
additional upstream credits. Caller162 and focused59 are regression denominators,
not conformance allocations. The retained finite VALUES ordered/bounded ALL and
UNION correction has separate three-encoding native/public regression checks,
including child-versus-parent prepare diagnostics for Output and IN Set. These
checks add no upstream cases or credits to these allocations.

## Bounded recursive JOIN-arm compounds

Same-operator UNION/UNION ALL consumers admit recursive INNER/CROSS/LEFT arms and physical arms through the existing full-row compound merge. One lazy Once-guarded retained recursive producer supplies independent OpenDup readers; Queue/Current retains body controls while the compound owner retains outer ORDER/LIMIT, arity and full-row duplicate semantics. Leftmost setup-expression collation is independent of rightmost metadata provenance. Materialization charges the full requested producer before its first row; this is not streaming or native work/allocation parity. Mixed operators, grouped/window/derived arms and additional recursive declarations remain temporary gaps in this route; RIGHT/FULL and physical producer-term joins remain outside this slice.

`test/conformance/recursive-cte-compound.test.mjs` and [source comparison and finite native/public evidence](research/recursive-join/compound-evidence.md) cover this boundary, without additional upstream assertion credit.

## Positioned retained VALUES scalar companion

`test/conformance/row-vector/retained-values-mem.test.mjs` exercises the public
single-column correlated Mem lane on the three tracked `pairs` encodings.
It checks restart, NULL on no hit, LIMIT/OFFSET and error timing, reset/rebind,
and physical, joined and ON callers. These are project regressions; the
compound, first-SELECT, expression and relational upstream denominators and
credits are unchanged. Unsupported controls carry no credit.

## Reconciliation provenance

Complete pre-reconciliation text, staged/work deltas and exact layer identities are preserved in the [G56 historical archive](research/merge-provenance/g56-doc-layers.md). Historical statements do not override current contracts. Proposal adoption and root dirty-intent disposition remain separate.

## Oracle identity check

The executable accepts the literal pinned SourceID, not a manifest pathname:

```sh
SOURCE_ID=$(python3 -c 'import json; print(json.load(open("reference/sqlite/manifest.json"))["sqliteSourceId"])')
"$SAIVAGE_CARD_WORK_ROOT/oracle-build/build/sqlite-oracle" --self-check "$SOURCE_ID"
```

This checks the already-built development oracle; build instructions remain in
[oracle.md](oracle.md). Execution evidence belongs in the proposal disposition,
not a new compatibility numerator.
