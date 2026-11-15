# Review31 M-1 descriptor/VDBE source adjudication

The exact G54 export (`d9d1724c486faa96f14df21e2a932cc9060a7cf2`, tree
`24217973081ef80ec4edc58a7cd184590ed57b29`) failed the original two internal
program tests at lines453/498: missing MakeRecord rejection, and NULL instead
of `éΩ`. Accepted card-t-d status247 retains the RED command and full receipt
`work:///cards/card-t-d/processes/proc-1d6c6af81624/stdout.log`.

## Source ownership and correction

Pinned SQLite3.53.4 SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`:
`vdbe.c:OP_String8` converts the producer into database encoding;
`OP_MakeRecord` keeps the live inputs separate from output, applies P4 affinity
before sizing/serialization; `OP_IdxInsert` consumes the P2 packed bytes into
the Btree and invalidates cursor cache before checking insertion error;
`OP_Column` reads the selected cursor's record.

Current TS production emitters and dispatch use String8 with UTF8 bytes. The
removed `String` with JS string was still present in all seven string producers
in these three adjacent descriptor tests. JavaScript fixtures bypass opcode
union checking; the unrecognized opcode did not produce TEXT. Packing NULL
therefore explained both symptoms, not a live-input alias or Column decoder
failure. Correct these callers, not the VM, packed cursor, planner or expected
TEXT result. The original failing export/copy and accepted receipt are retained.

String8('é') retains2 database-encoded bytes in each encoding (UTF8 and UTF16
happen to have equal length here). With BLOB6000, filter10128, packed6009+64,
first output threshold is22203. Same-output immutable-array replacement keeps
both packed owners until publication: threshold28276. Exact and one-below
controls retain live Mem6002 and record6073; positive replacement observes
record highwater12146 and one retained output. Native reusable zMalloc does
not imply TS can refund an immutable old array before admitting its replacement.

String8 has already converted, so MakeRecord encoding scratch is0. To keep a
real scratch frontier rather than pretend it converts twice, the separate
scratch case uses P4 numeric affinity on nonnumeric `é`: Mem's numeric scanner
requires72 units, leaves TEXT unchanged, then packing retains6073. Threshold22275
and one-below are checked in all encodings. Replacement FilterInit spends the
released72 while the record remains live. Snapshots assert scratch highwater72,
current scratch0, live Mem6002 and record6073; success/error terminal snapshots
assert total refund. Sticky error and reset/replay controls remain.

The packed publication test still replaces *every* source register after the
second MakeRecord, inserts the retained bytes, rewinds, then checks `éΩ`,2,
all6100 BLOB bytes and rowid9, twice/reset across3enc. It does not accept the
later values, NULL, stale first record or aliasing to current inputs.

## Author verification and bounds

Own isolated import `/work/jsqlite2/t-d-m1-repair`, baseline
`b01ae285e7344736a45023583a052f2ac692a1c3`, is a complete G54 export import,
**not original Git ancestry**. Initial red copy checked all5644 manifest file
lengths/SHA256 before executing. No production source changed.

Node `/opt/node-v24.18.0-linux-x64/bin/node`, serial strip-types test runner,
`timeout 100s`, `--test-concurrency=1 --test-timeout=80000`:
- original focused pattern plus adjacent admission case:3/3;
- full `test/conformance/where-plan-analysis.test.mjs`:285/285,0 fail/cancel/skip,
  14.142s (proc-f624a21f0754; retained card-work `m1-full-test.log`);
- own existing compiler `/work/jsqlite2/.saivage/work/cards/card-t-d/g33-observer-tooling/typescript/bin/tsc`
  reports5.9.3; `--noEmit -p tsconfig.json` passes (proc-520940a770d7).
- diff-check passes.

Intermediate3/3 after producer migration used zero scratch; the final candidate
adds the actual numeric-scan scratch frontier and accounting assertions rather
than dropping scratch coverage. proc-ee4a05ee00cf ran3/3 successfully, then its
optional discovery grep failed; that process exit1 is not credited as a wholly
successful command. Failed optional file discovery in proc-eaff627d845c did not
run additional tests. No dependency install/ancestor-tool lookup occurred.

These are author proofs of corrected internal fixtures, not independent
acceptance. No public SQL path producing an obsolete String opcode was found or
established; no new native differential claim, public guarantee change,
WHERE/planner algorithm change, full SQLF, package/browser or root integration.
Separate nonauthor review and original finite M-1 acceptance remain required.
