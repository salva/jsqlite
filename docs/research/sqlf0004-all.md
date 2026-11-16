# SQLF-0004 — ALL semantic production, bounded G68 regression

## Current boundary and owning path

Pinned SQLite 3.53.4, SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`.
Authenticated G68 input: commit `4d6e0a0c90b0e4d86487869e11087bd6e5c11d5b`,
tree `01a6daaffc0208d9d9c2e75f9e6efc698fbcd15c`, 5676 source members,
manifest SHA256 `6cde81e03ffe96ccb252731de5c6c3388470db703a68f40edd60fe742cb592b9`.
No runtime change is needed: correction `899af5b4a4f2753097e8ab0da657677878c075c1`
already distinguishes exact DISTINCT from ALL. This delivery closes a missing
permanent regression/evidence packet, not a new runtime defect or independent approval.

`parse.y:693–700` returns SF_Distinct, SF_All, or zero. Both `parse.ts:armAction`
and `selectAction` (215/307) compare the exact `distinct ::= DISTINCT` reduction.
The boolean `hasDistinct` is a representation adaptation for this downstream
suppression decision: ALL and absent must both preserve duplicate output; ALL is
not inferred DISTINCT merely because its reduction is nonempty. Source syntax
remains in the reduction/token carriers. Compound arms retain their own boolean.

The production `select-compiler.ts:compileSelectInner` resolves through
`expandAndResolveSelect` and dispatches physical sources to `compileTableSelect`,
not a SQL-text evaluator. The resolved source retains this semantic property.
`vdbe.ts:compileTableSelect` dispatches multiple sources to `compileInnerTableSelect`
(7943–46). In that actual original multi-source route, the optional ephemeral
is allocated at4640; physical source positioning and WHERE residuals govern
reaching projection. `createSelectDelivery` (4354–4410), called at5233–35,
emits Found/IdxInsert only when distinctCursor exists, patches duplicate skips
to producer continuation, otherwise emits ResultRow before source advancement
(5275ff). The formerly cited8153/8459 coordinates belong to the single-source
route, not this original join. `vdbe.ts` ResultRow (10899) exposes typed
registers and suspends until next step, rather than ending the source scan.
Compare pinned `select.c:selectInnerLoop`: load expressions per iteration,
conditional `codeDistinct` skip to iContinue, then SRT_Output/OP_ResultRow.
The original physical cross product therefore emits153 empty BLOB rows, not one.
WHERE0 skips all delivery; DISTINCT suppresses duplicates; reset reinitializes
execution, not parser flags. The compound UNION ALL control exercises armAction
with ALL on one arm and DISTINCT on the other.

## Exact originals and provenance

The three committed 36KiB fixtures are byte-for-byte originals, not manually
reconstructed witnesses: external packet
`/home/salva/review-inputs/jsqlite-sqlancer-20261111/`,
`corpus/campaign-1001-1794414489020597924/{UTF-8,UTF-16le,UTF-16be}.db`.
`test/fixtures/sqlf0004/manifest.json` records each exact SHA256 and original
seed1001/query3 member identity; the test verifies hashes before opening.
This small111KiB total preserves physical encoding/layout for reproducibility;
no exhaustive campaign results or logs are copied. Original SQL:

```sql
SELECT ALL x'' FROM t0, t1 WHERE (CAST(((t0.c2) NOT NULL) AS TEXT))
```

| Original member | Historical363eaa5e | Current G68 author disposition |
|---|---|---|
| seed1001/query3/UTF-8 | native153 / TS1 |153 empty BLOB rows, five metadata fields and reset match pinned native|
| seed1001/query3/UTF-16le | native153 / TS1 |same current match, original physical encoding retained|
| seed1001/query3/UTF-16be | native153 / TS1 |same current match, original physical encoding retained|

Historical failure is revision-bound, not erased. [T review62](record:///review.md?card=card-t&v=62)
independently accepts only these three members as already corrected on G68. The
current ledger's sole SQLF-0004 action changes357→356 OPEN (all361 rows retained);
no other SQLF ID or broader migration closure. Original reviewed research postimage
is preserved in this proposal's preceding commit; coordinate labels above are
clarified against actual G68 multi-source lowering, without changing evidence.

## Reproduce and evidence

```sh
SQLF_NATIVE_LIBRARY=/absolute/path/to/pinned/libsqlite3.so \
  /opt/node-v24.18.0-linux-x64/bin/node --experimental-strip-types \
  --test --test-concurrency=1 --test-timeout=80000 test/select/sqlf0004.test.mjs
```

One named regression executes27 comparisons (9 SQL forms ×3 encodings), each
with original execution and reset in BOTH engines. Native helper uses read-only
open, qualifies version AND SourceID, reads actual BLOB pointers/byte lengths
(including zero-byte blobs), INTEGER/REAL/NULL/TEXT/BLOB distinctions and all five
metadata fields. No system Python sqlite oracle. TS uses public Fetch/open,
prepare/step/columnType/column/columnMetadata/reset, finally finalize/closeDeferred.
Comparison is typed multiset parity, not unordered-row position equality.
Controls: ALL, DISTINCT, absent modifier, WHERE0, NULL, unique physical rowid,
nonempty WHERE, and mixed compound-arm modifiers. Independent native results
are computed during the test, not historical TS goldens. Successful finalize/close
are asserted natively; no native allocation/cleanup-counter equivalence claimed.
No manufactured error-path quota on these all-success inputs.

Author focused run `proc-03794ea1aef8` passed1/1 (27 comparisons,903ms total).
Initial `proc-574dbff2d07b` failed before test execution because fixture-copy cwd
was duplicated; corrected copy destination, no assertion/golden change.
Combined parser/SELECT result and packet identities are recorded in current
[[card:card-t-c]] status. No compiler in the authenticated export; tests-only,
no typecheck or whole-VM certificate. Delivery Git is an explicitly separate
new-path overlay carrier, NOT a fabricated G68 descendant/product commit.
