# Bounded acquisition correction A12–A14

## Revision and source boundary

Author candidate on authenticated G41 commit
`34c38fd1bcab7dadcb60d4bcbcf1b5517e87a11c`, tree
`1f8b1c328c24c64e9905a85e79ca922db2071eab`; admitted manifest SHA256
`2bce0af880771a7d03f4cab78ad6233661697861e9b5fcb2a9fc7c4d0aaca710`.
The originally supplied concatenated path was absent. Instead of using mutable
candidate bytes, all 5,582 archived members were authenticated and exported in
owned isolation; relocated candidate rechecked against the manifest before
packaging. Authentication and exact process evidence: [[card:card-d-b]] status.

Pinned SQLite 3.53.4 source ID is
`2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`.
`main.c:openDatabase` → `sqlite3BtreeOpen` → `pager.c:sqlite3PagerOpen`
uses native VFS opening; the immutable branch around pager.c:5033 forces readonly,
no-lock/temp-like pager state. It does not implement Fetch or HTTP framing.
The browser/read-only adaptation acquires a complete resident decoded file into
the existing immutable validator; it does not substitute storage or seek logic.
The actual tradeoff is whole-file residency, bounded by decoded maxFileBytes,
not native incremental VFS I/O. Content decoding and cooperative JS deadlines
are transport boundary semantics, not a reason to replace native query machinery.

## Reproduction and correction

External handoff API-01/02/03 (A12/13/14) was checked against this export rather
than inferred from revision-bound audit text. The preserved tests were authored
and run before production repair: 10 attempted, 7 passed, three exact failures:
valid gzip rejected by length comparison; unread oversized response had no server
close after 1000ms; timeoutMs:0 data URL published success.
Red output: `work:///cards/card-d-b/processes/proc-03324f2cb84a/stdout.log`.

- **A12:** compare declared length only for non-CORS identity responses; encoded
  Content-Length does not count decoded Fetch bytes. CORS can hide encoding even
  when exposing length, so its wire framing stays with Fetch. Streaming decoded
  caps remain unconditional. Real HTTP identity/gzip, uncompressed gzip with
  encoded length exceeding decoded cap, decoded overflow, identity/gzip HTTP
  truncation and missing body are exercised.
- **A13:** failure selects primary error before cleanup, aborts the owned
  controller, cancels either the reader or unread response body, then releases
  the reader lock. Unpublished validated storage is closed on failure. Tests
  observe real server close within a bounded 1000ms for unread oversize, HTTP
  failure and partial cap failure; simulated cancellation failure cannot mask
  the HTTP primary. This is not proof of permanent leaks on the old revision.
- **A14:** entry-relative elapsed time is checked at admission, after Request
  construction, Fetch/read completion, assembly and before publication. A
  first-observed control error is latched: caller abort wins when both conditions
  are observable; later cleanup abort does not change a selected timeout. Timers
  wake pending I/O but do not alone authorize success. Tests include zero,
  preabort, delayed body, Request-construction delay, microtask-only stream delay,
  abort at response checkpoint and timeout-before-cleanup-abort. No hard-real-time
  scheduling guarantee is made. Prepare/accessor A15/A16 are unchanged.

## Commands and evidence

Serial command, 100s tool bound / 80s per-file bound:

```sh
node --experimental-strip-types --test --test-concurrency=1 --test-timeout=80000 \
  test/acquisition/a12-a14-red.test.mjs \
  test/acquisition/a12-a14-boundaries.test.mjs test/acquisition/open-http.test.mjs
node "$SAIVAGE_CARD_WORK_ROOT/acquisition-tooling/typescript/bin/tsc" -p tsconfig.json
python3 test/package-boundary.test.py
```

Chained execution exit 0, 24/24 tests, isolated TypeScript noEmit and package
boundary pass: `work:///cards/card-d-b/processes/proc-b711bb8ade5a/stdout.log`.
Compiler 5.9.3 was authenticated against all 132 inventory hashes (inventory
SHA256 `97b72903f1c6935fa0689125905acc5e7df3246b19714866f3fcdcda0d4b150c`)
and copied to owned tooling before use; no ancestor/compiler/install fallback.
Evidence: `work:///cards/card-d-b/processes/proc-70d1479ce8f5/stdout.log`.

One supplemental hypothesis was rejected: a gzip stream cut to 20 bytes but
advertised as a complete 20-byte HTTP entity would necessarily fail in Fetch's
decoder. This Node Fetch instead exposed incomplete decoded SQLite bytes,
producing `sqlite`, not `transport` (23/24 in
`work:///cards/card-d-b/processes/proc-4424d41a137c/stdout.log`). The corrected
truncation witness declares the full compressed entity length and interrupts
HTTP, testing actual transport truncation. No synthetic decoder/CRC layer was
added to the runtime, which cannot recover encoded bytes from Fetch. Complete
Fetch acquisition is not whole-file or compressed-stream integrity attestation.

The seven controls that passed on G41 remain controls, not newly corrected bugs.
Fetch defaults and Request inheritance are unchanged. Mocked CORS-hidden-encoding
and signal/defaults assertions supplement real HTTP; they are not a browser/CORS
E2E or independent acceptance claim. No SQL compatibility credit, broad mixed
suite, publication, release or refused view/CTE/join probe is implied. Prior
storage/seek acceptance, W/M dependency and G8 unknown-loss qualifications persist.
