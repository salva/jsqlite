# Exact right-nested IN-left stale gate adjudication

Owner [[card:card-m-f-k]]. Bounded test correction, no runtime admission change.

The raw348 w244 manifest at `work:///cards/card-w/approved-2b35-closure/final348/integration-run/manifest.json` is SHA d9903849ef0d98e0f0b37014f945814b77e26e301d91ea16d69433b0fc102baf, head2b35a51b. Exact079.log shows three Missing expected exception failures, not wrong results. Fresh current HEAD5304e816 archive reproduces27/30; native-first independent pinned library capture verifies original exact fixture hashes, metadata, typed cells and two reset runs. Positive existing peer test overlay on committed runtime passes30/30. This does not prove full348 green.

## Owning path comparison

Pinned `expr.c:sqlite3CodeRhsOfIN` bypasses Once for EP_VarSelect; `sqlite3ExprCodeIN` owns packed key comparison/NULL fallback. e17d3a12 integrates linked joined membership and parent binding through `compileWideSubquery`, whose `plan.correlated` omits Once, whose KeyInfo derives comparison affinity/collation, and whose enclosing shared builder publishes Set records. No-FROM RHS resolves `z.k` through the linked joined binding frontier, not SQL text. RIGHT unmatched pass waits for downstream LEFT positioning before evaluating this WHERE dependency. Existing right-nested positioning/error tests remain intact. Shared packed record budget/admission/refunds and awaited insertion ownership are unchanged (28a conversion-admission lineage, not new credit here).

At the historical checkpoint, a separate ordered physical compound was used as the adjacent temporary-refusal control. That check was intended to prevent emitting only the terminal arm; it is superseded on the exact route below, not on all compounds.

## Ordered physical RHS follow-up (U78)

The exact `3 IN(SELECT z.k FROM c UNION ALL SELECT k FROM c ORDER BY 1)` under the same RIGHT→LEFT continuation now prepares and runs through the existing linked SELECT producer. `expr.c:sqlite3CodeRhsOfIN` delegates to SELECT/SRT_Set; `select.c:multiSelectByMerge` sends both ordered arms through the common Set. In TS, `resolvedScalarSubqueryEmitter` passes the positioned binding and linked arms through `compileWideSubquery` and `compileScalarSelect` to `emitScalarCompoundMerge`. The first physical reader projects outer `z.k` through its sorter; the second reads local `k` in index order. The Set is rebuilt per outer row, before membership and projection. See [the source map](../../SQLITE_SOURCE_MAP.md#membership-callback-and-module-ownership) and [paired diagnosis](record:///status.md?card=card-t-c&v=1385). This is not a claim of opcode identity or generalized compound support.

The original prepare/reuse witness now checks five metadata fields and typed rows through DONE on first execution and replay, followed by the same `in-left` query on the same connection and explicit close. Exact rows alone cannot rule out a terminal-arm-only lowering. The split-contributors control adds `WHERE k=3 AND b.k=1` to the second arm, making each arm contribute a different outer row and testing the correlated WHERE binding. `ORDER BY 1 DESC LIMIT 1` makes ordering observable. Adding `GROUP BY k` to the terminal arm remains a temporary prepare refusal and runs before the successful queries on the same connection. No runtime or admission change.

The current capture command is `python3 docs/research/right-nested-in/capture.py <pinned-library> <output-json>`. It adds nine pinned observations (three SQL × three encodings) and preserves all 21 previous case records. The library used for this follow-up has SHA-256 `c615101a323bb2325c779685ff185667cd956aec223affff747a30ff4ec57449`; the manifest source ID and exact fixture digests are checked. Current `native.json` SHA-256: `37378de583a52e610957c30c01f21f93076a85bf5c3eea3263bb14c194fe00bd`.

## Historical native inventory

`capture.py <pinned-library>` asserts manifest sourceID and reads the existing three repeated-right fixtures read-only with exact SHA validation; no setup/image mutation. Seven exact SQL × three encodings: original, NOT IN, NULL LHS, empty RHS, empty NOT IN, correlated empty producer, and ON-ready dependency. `native.json` SHA47eddac324ad15db39c99563c2d09fdf2f01cee22cff97632abe7a21b205b414 records full five-field metadata, INTEGER/REAL/NULL/text/blob typed cells, DONE101 and two reset runs. Public Fetch tests compare these independent answers, never regenerate expected values from TS.

Capture command: `python3 docs/research/right-nested-in/capture.py .saivage/work/cards/card-w/approved-2b35-closure/native-build-check/oracle-build/build/libsqlite3-oracle.so` (proc-fb1a9fea032d). Library SHA8d3a57c33418e6273e85046b7a8b664ad47827660658dfacef0136416c9f48f3. Original native-first receipt proc-fa71518ab950, exact archive red proc-90d5783ce369, positive-only overlay proc-b97b8de98dd1 preserved in card status.

## Scoped verification and delivery

Exact committed runtime with only scoped test/native overlays: proc-06da5fb872d3 fail-fast typecheck0 and346/346 no skips across right-nested, repeated-right-full, right-residual, multisource-right-full, joined-in, packed-errors, packed-membership, packed-public-resource and lifecycle. Covers correlated rebuild/uncorrelated Once, NULL/empty/negation, typed collation/affinity, RIGHT extension/frontier, reset and diagnostics, entry/byte/work/result admission, refunds and actual live cancellation. This is affected evidence, not inherited full348/global/browser/compatibility credit. Final committed archive rerun and exact delivery/index hashes are in status.

Include only right-nested test, this README, native capture script/data, and narrow source-map evidence link. Exclude all peer runtime/docs/test changes and staged deletions; preserve root s264390ea/f9715c86/5304e816 and JSON5ed008/source225. Independent d review is an explicit outstanding following-owner obligation; none is fabricated here. Other raw348 failures remain separately attributed by exact manifest; no full-feature expansion or repeated-right prerequisite repair was needed.
