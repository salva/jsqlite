# Finite R4 admission and lifecycle qualification

Input: owned isolated candidate `7c17058157e948b18786472160e5c4af915a6abf`, tree `6b12e9cf7caa8b446d20f881e04c44bb7369ef58`, authenticated G65 archive lineage as detailed in [schema-limit evidence](h-b-r4-schema-limits.md). This red-node supplement changes tests/evidence only, not runtime behavior.

## Finite matrix and current results

| Boundary | Actual assertion / evidence |
|---|---|
| SQL malformed | `SELECT (` direct parser and public prepare reject twice; source-free reuse/close succeeds |
| SQL bytes | max12: `SELECT 123456789` rejects, `SELECT 123` passes |
| SQL parser depth | 32 nested parentheses: max32 rejects directly and publicly, max64 passes |
| SQL expression depth | 24-term sum: max8 rejects, max40 passes |
| Physical schema SQL bytes/expression | Existing r4-parser-limits: max50/100 SQL bytes and max8/40 expression depth; internal cache priming, retry, reset and reuse |
| Physical parser depth | Same-length schema text replacement with 23 nested parentheses; direct parser rejects max16, accepts64; outer SELECT independently parses; public rejection/control twice with source-free reuse |
| Physical malformed | Same-length final closing-parenthesis replacement with `+`; direct syntax rejection, public typed SQLite failure twice, reuse/close |
| Open admission | Pre-abort with cause, invalid -1/NaN/+Infinity/-Infinity, zero and elapsed positive timeout before Fetch; subsequent positive open/step/finalize/close |
| Prepare admission | Existing A15 rerun: scalar/empty/catalog/nonsense, precedence, preabort, invalid/expired timeout, postallocation cleanup and reuse |
| Bind lifecycle | New explicit two complete cycles: bind/copy/ROW/DONE/reset/retention/reset/rebind/reset/clear; retained BLOB copies survive finalization and close |
| Saved errors / overlap / BUSY | Existing first-select tests rerun: saved work/timeout errors through reset and cancel through finalize; synchronous admission; real host-yield overlap matrix; BUSY then deferred-close child execution |
| BLOB types/encodings | A16 and A21 rerun, three encodings each; no invented binding byte ceiling |
| Catalog callers | catalog-init rerun including WR, generated columns, foreign keys, triggers and implicit indexes; not equivalent to missing external index-term/WR identity fixture checks |

`proc-7be057131cf5` exit0: first six-file qualification 40/40. `proc-e31974d1b3d4` exit0: new physical declaration 3/3. Final fail-fast `proc-eac1551edfbb` exit0: reauthenticated132 owned compiler hashes/TS5.9.3 realpath and native hash against C4 receipt, owned explicit `tsc --noEmit`, eight test files **58/58**, zero skip/cancel, `git diff --check`. Output `work:///cards/card-h-b/processes/proc-eac1551edfbb/stdout.log`. No native execution in this supplement. Test invocation: `node --experimental-strip-types --test --test-timeout=80000 test/select/r4-finite-admission.test.mjs test/schema/r4-deep-declaration.test.mjs test/schema/r4-parser-limits.test.mjs test/select/first-select.test.mjs test/select/a21-binding-budget.test.mjs test/select/a16-column-blob.test.mjs test/acquisition/a15-prepare-controls.test.mjs test/schema/catalog-init.test.mjs`. Under100s invocation, eight files, no broad corpus.

Malformed physical bytes are deliberately mutated TS/public robustness inputs, not native oracle output. Nested valid DDL uses a layout-preserving replacement in existing native-valid table fixture; no new native acceptance claim. Direct parser checks establish actual rejection before public tests; earlier depth guesses are not reused.

## Fresh authenticated fixture closure

The initial absence of retained C4 receipts remains a true historical qualification; it does not prohibit fresh capture. Supplied input-owner direction authorizes fresh capture of exactly these two existing families with committed recipes and authenticated C4 library. Inspected both complete helpers: no stored-view/refused producer portion exists. Ran only capture-index-terms.py and capture-wr-declaration.py into owned r4-fresh-schema/index and /wr, after expected library SHA verification and exact HEAD helper-byte verification. New receipt, not a retained C4 set: work:///cards/card-h-b/r4-fresh-schema/authentication.json. Full produced DB/native.json hashes and lengths recorded BEFORE tests in work:///cards/card-h-b/r4-fresh-schema/fixture-receipt.json (35 files:18 index DBs+native.json,15 WR DBs+native.json). Capture proc-4efb556b21ab exit0; each helper verifies pinned sourceID. Helpers SHA b88b41b1ec30147b6d36fa4cea327a92fc02002218faeb73855773e0a413858f and f85755db70fcd138c551f80481da88c26b4778d54b6e36745fa2e6e6d0762b64 respectively. No product native backend, new workload or foreign capture adoption.

Final combined proc-541d1c751b24 exit0: explicit INDEX_FIXTURES/WR_FIXTURES roots above, both affected schema files plus previous eight-file batch, **92/92**, zero skips/cancels, owned TS5.9.3 typecheck and whitespace check. Complete output work:///cards/card-h-b/processes/proc-541d1c751b24/stdout.log. Ten files,80s/file,100s outer timeout; capture180s/helper. Prior missing-env failures apply to their unprovisioned invocations, not this authenticated run. The former blocked conclusion is superseded, not erased retroactively.

No new engine defect reproduced: finite brief4 matrix and affected callers are green. Independent H-d review of exact combined candidate remains downstream; broader materializer R4 and release obligations are not closed.
