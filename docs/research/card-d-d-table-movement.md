# R3-DE-1 table movement correction

Input: `6dfdf037e357218080b82f048987fc46565d3b80` plus `e6c80290`
and `ea9e246269786d829990d93e3f7efba734f00a24`. Independent finding:
[[card:card-d-e]] status v48; author reproduction: [[card:card-d-d]] status v16.
These are revision-bound evidence, not whole-product approval.

## Owning path

Pinned SQLite 3.53.4 `btree.c` moveToRoot5554, moveToChild5454,
First5688, btreeLast5749, TableMoveto5800ff, Next6384 and Previous6476
retain BtCursor ancestry. Table interior separators are routing keys, not rows.
First/Last descend a boundary; Next/Previous advance within a leaf or climb
until a sibling exists, then descend its opposite boundary. TableMoveto probes
keys and leaves the selected path positioned. The GE/LE internal consumer
contract adjusts its comparison-sign result with this same movement primitive.

`btree.ts` now owns that flow in tablePage/tableBoundary/tablePosition/tableMove.
TableCursor retains page/cell/ancestry across seek and movement, not recursive
readTable descriptors. The unused whole-tree routine and old independent
recursive seek are removed. Payload reconstruction, index machinery and forward
TableScanCursor remain separate unchanged foundations. Immutable resident bytes
and object references adapt pager lifetime, not the traversal algorithm.

Child reads retain type/geometry/depth/cycle checks and reject empty children;
only page1 may have the zero-cell interior virtual root. The old sparse synthetic
test had empty interior root2 and children4/5, which upstream rejects; it now
asserts corruption instead of certifying fallback acceptance. Valid sparse rowid
GE/LE and movement are tested on the real fixture. Failed table reads invalidate
position/borrow generation at the read-only cursor boundary. Existing VDBE
Rewind/Last/Seek/Next/Prev callers consume the same stable surface and already
invalidate their demand record state; no SQL-text special case or VM patch needed.

## Reproducer and checks

`test/storage/table-active-path.test.mjs` deterministically mutates the fixture,
not a retained binary: root2's left child76 gets page type255. Pinned readonly
native `SELECT id FROM storage_values NOT INDEXED ORDER BY id DESC LIMIT 1`
returns INTEGER9223372036854775807, fullscanSteps0/sortOperations0/vmSteps11.
TS formerly returned code11 via readTable; after correction the public result
matches. Mirrored right-subtree damage, first/last, seek→movement, selected empty/
wrong-kind/cycle/depth, clear, EOF, leaf transitions, borrow and owner close are
covered. The original witness remains retained at the v16 location.

In the exact archive plus scoped source/test delta:

- Before production edit: focused new tests **0/2** (unexpected page type),
  `work:///cards/card-d-d/processes/proc-54cec0f9fe8c/stdout.log`.
- First repair batch **40/41**: only obsolete synthetic sparse acceptance failed
  empty-child validation, `proc-4f62f9f7e464/stdout.log`.
- Expanded batch initially **363/364**: new test double-called closeDeferred;
  fixed test cleanup (not runtime), `proc-8d9fcee236a3/stdout.log`.
- Final serial batch **364/364**, zero skips, `proc-13c07b32e487/stdout.log`:
  storage table-active-path/btree-reader/record-primitives/skipscan-prefix-seek;
  conformance without-rowid-primary/seek-rowid-numeric/packed-record-consumption;
  schema catalog-init/public-catalog/public-catalog-lifecycle.
  `SKIPSCAN_NATIVE_ROOT` uses the authenticated C-b retained input.
- Full eight sizes × three encodings matrix **24/24** (192 native-compared
  queries repeated after reset,384 public executions), plus package-boundary
  exit0: `proc-8675e670d819/stdout.log`. Uses retained r3-cross-product fixtures
  and native capture; test asserts each hash, no regenerated TS expectations.
- Explicit authenticated compiler `tsc -p .../input/tsconfig.json` exit0 with
  explicit PASS marker: `proc-e1e0b27e4fce/stdout.log`.

All abbreviated process links above are under `work:///cards/card-d-d/processes/`.
Node tests used serial concurrency, file timeout80000ms; regression batch600s,
matrix100s and compiler/package prerequisites180s, kill grace3s.
The earlier combined command's final exit does not alone establish tsc success;
the explicit standalone PASS does. Full npm-dependent distributable qualification
remains parent/root-owned and was not run. Author checks are not independent
acceptance. Historical input/mode failures and prior bounded matrix conclusions
remain applicable to their original configurations (status v15/v16).
