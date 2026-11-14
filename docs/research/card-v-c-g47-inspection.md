# G47 physical inspection/interchange author evidence

Baseline G47 commit `1b7bcbc6d28fefdb38e0e59f187a274f936a22f3`, tree
`cd8191a832d913f8c52fb8dc7bbfa19bf83c629d`, parentG46; archive
`753afed5e9f0f4e4baef76bdb3488ee091115b8581567c99fbd28854062b0591`,
5614-file manifest `f0414b4edc95013c0a593ae3c1b098b790c17ab5fcbf5286500b2f9670b8e3f2`.
`proc-f4b55c71b5e0` authenticated complete owned candidate export and pinned
native library; no dirty-root overlay. Original structural RED and documentation
inspection are retained in `record:///status.md?card=card-v-c&v=23`.

## Implementation and provenance

Shared prepared consumer `examples/browser/catalog.js` now accepts an explicit
fixture directory and optional native prepare-error assertions; original catalog
defaults/controls/queries/expected data remain unchanged. Inspection UI passes the
inspection directory and captured errors. One connection, one handle at a time,
reset/clearBindings/rebind, operation-primary errors, finalize-before-close.
No engine code, semantic substitution, runtime native, query server, WASM,
telemetry, live fixtures or independent evaluator added. Public ESM uses actual
HTTP Fetch. All expected SQL values originate in independently executed pinned
native calls, never TS/host-sqlite answers.

Inspected current guide558/562 and776ff, audit146/730 and source map1945ff,
existing WR declaration capture and public catalog test. Read pinned
`pragma.c:pragmaVtabFilter` (2977ff: clear cursor, hidden arguments, prepare,
first Next), `prepare.c:sqlite3InitCallback` (95ff: catalog declaration ownership)
and `build.c:convertToWithoutRowidTable` (2354ff: logical PK identity). Evidence
`proc-f99bd8cea383`; no owner discrepancy found or engine repair needed. Existing
accepted seven-family/WR restoration remains bounded, not a new whole-path claim.

Fresh native generator reuses `capture-multisource-select.py` ABI/typed encoding.
Library3.53.4 SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`,
SHA256 `f25939901729cede1f66585999ca74c7ae9be57e298b87a5485ea5558d60cbcf`.
Generator `12741f80d70a88d40066dd2766189ae2a6e757fd75d03fe0a9f5dd192d0fa7b5`;
receipt `b2d1089c4c4c7f8e895a1043b40dcc15c7d57c5bbbcb25131139707d31112f3a`.
Full39 native compile options in receipt, not historical-profile inference.
`database_list` retains native disk answer separately; matching browser resident
filename comes from separately executed native :memory: query. No metadata
normalization or invented pathname equivalence. Prepare error code/message and
all five ordered metadata fields retained. Fixtures are purpose-authored, no
Chinook license changes. Six databases/complete selected values are intentional
static app inputs, not full logs/exploratory captures.

## Finite workload

page4096,8 versus128 rows each in WR/STRICT/child (plus6 mixed). Larger16x
populated physical rows/overflow chains; selected edge ranges yield bounded
interactive output. Each fixture has12 statements/20 executions, including
sqlite_schema, all7 metadata modules, extra WR table_xinfo, typed WR overflow,
generated STRICT and mixed values. WR declaration label/ordinal differs from
physical ordinal-desc/label; index_xinfo exposes key/suffix relationships.
Generated integers above2^53, int64 endpoints, integral REAL7.0, NULL, Unicode
and exact BLOB bytes distinguish storage classes. First/last/empty/repeat
bindings test handle positioning and reuse. Full selected TEXT/BLOB bytes remain
in native expectations; no truncated goldens. All3 encodings are separate native
files. This single page-size workload does not qualify R3 full sweep.

| Encoding | Small bytes/hash | Larger bytes/hash |
|---|---|---|
| UTF8 |57344 / fb4f1619e85aeb190b9af472ac7bc0a1fe0a5f10764da621c74f6c085e1a89eb|667648 / 9d1cb00539cef14aabea1677de56af753f9cd68d6faf03aca57d79590c12f77c|
| UTF16le |57344 / abd3ab9937a3c204f0867ae1148952abcfe28190627cd8e4fe386685df7a87e1|667648 / dcd3a91c9cbbd53c93a41a260715f9d78860e5a0b64482e8453e56b67f879370|
| UTF16be |57344 / 21fed568297c6cb2488e4462f51034deac0c617811c19ac3d90b1e7da71f0f07|667648 / 73e1584a12d93eab5b1ac0c71e2ee03c6d0d53379c1f94bcbd3e3c5ccac7c0f8|

## Commands/results

Owned work root `work:///cards/card-v-c/inspection-g47/` contains authenticated
candidate, native-1/native-2, compiler inventory, installed consumer/inventory.
No root index/ref manipulation. Commands below obey100s/file/≤3s kill grace;
no campaign/suite cap or prerequisite budget inflation.

- `proc-f4b55c71b5e0` exit0: complete export verification then
  `python3 test/demo/inspection-capture.py <library> <owned>/native-1`.
- `proc-9a2808fd2b27` exit0: copy admitted compiler; actual resolved owned
  TS5.9.3/version/all132 hashes verified **before invocation**, then isolated
  `node node_modules/typescript/lib/tsc.js -p tsconfig.json` typecheck. No ancestor,
  npx/install compiler fallback or G8/W238 mutation.
- `proc-7f6dae0c62c6` exit1: first HTTP test failed import because plain tsconfig
  is noEmit; no SQL attempted. Read build config, corrected command rather than
  relaxing test. `proc-5623abcc3ea3` exit0:
  `tsc -p tsconfig.build.json && JSQLITE_DEMO_ROOT=<candidate>
  JSQLITE_INSPECTION_FIXTURES=<native-1> timeout -k 3s 100s node
  test/demo/inspection.test.mjs`. All72 statement families/120 executions, typed
  rows/fullmetadata and12 native prepare errors passed over actual HTTP Fetch.
- `proc-061e807497d1` exit0: authenticate d tar
  `ec73f224e3e1c01700201e5308f9232fcb102cd15893ca4216cbb1c0b933fa48`;
  **all61 runtime JS files equal fresh G47 emit**, then fresh owned
  `npm install --offline --ignore-scripts --no-audit --no-fund --cache ./cache
  ./jsqlite2-0.0.0-local-translated.tgz`. This qualifies unchanged runtime, not
  fresh package-owner channel/declaration/full package gates.
- `proc-9a5485161128`: verified all124 installed package members against tar,
  copied entire installed dist for serving, saved complete inventory. An optional
  `/root/.cache/ms-playwright` candidate listing failed PermissionError; not a
  setup-pass claim, no retry or privilege bypass. Default admitted Playwright
  browser launch nevertheless succeeded independently. Actual browser command
  `JSQLITE_DEMO_ROOT=<installed> timeout -k 3s 100s node
  <installed>/test/demo/browser.test.mjs` passed; complete stdout retained at
  `work:///cards/card-v-c/processes/proc-9a5485161128/stdout.log`.
  Chromium148.0.7778.96, Node24.18.0, Linux, loopback HTTP Fetch; non-origin
  browser requests blocked, no pageerrors. Original smoke/error/cleanup and
  unchanged catalog controls passed as regressions, not a new catalog workload.
  Inspection all6 fixtures normal/cap/preabort/normal: exact independent native
  rows/fullmetadata/errors,12 finalized handles then close per batch; cap/preabort
  each20 typed errors/resets followed by same-handle success and later app reuse.
  Observed inspection batch times108.2–210.4ms including acquisition/cleanup,
  not comparative performance guarantees. Limits10s open/step,1MiB file,1000rows,
  10000000work, default VM scheduling. **Preaborted step entry is not genuine
  midwork cancellation; global R4midwork remains open.**
- `proc-1107b9205161` exit0: structural reproducer passes; complete post-use
  installed/served/test/app inventory unchanged; fresh native-2 author
  regeneration matches all6 fixture hashes, every typed run/metadata field and
  exact errors. Independent assessor regeneration remains required, not replaced
  by author regeneration. Generation timing/disk filename differ legitimately.

The original gap check is retained in `test/demo/inspection-gap.py`; actual app
and browser assertions are needed in addition to its shape check. Initial
apply_patch tool reported no file changes for an Add File patch; authored file
was subsequently written using selected write, not a shell bypass.

## Acceptance boundary

One author patch/old-new path manifest/combined-input inventory supplied through
[[card:card-v-c]] status. Standalone carrier is not integrated ancestry. Same
[[card:card-v-d]] independently regenerates/assesses once; root integrates later.
No independent acceptance, ordinary CTE/R1–R7/rootSQLF357/global readiness,
full-page sweep, midwork cancellation, other-browser coverage or publication
claimed. Prior refusal/accounting/unknown-effects restrictions remain as in
accepted card status23; this batch neither retries refused bytes nor certifies
historical recovery. API/guide/source-map semantics unchanged, so no contract or
whole-document rewrite is needed.
