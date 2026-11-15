# A15 / API-04 prepare controls

## Input and retained red

Isolated from G42 `6423e3967349e5543e01bbe095652f4320bea314`, tree
`298267bf8562515c515ce0411085a02bb388add8`, delivered by card-g
`a12-a14-integration/committed.tar` (SHA256
`23c9ce88e8f5979fdbcc5cfcb19d9a61a8d1203baaceb5e1d176702055ec2477`).
Local repository baseline is an archive import, not a claim of original Git ancestry.
Original `a15-red.mjs` is retained unchanged. It imports this candidate's source,
uses the real empty.db fixture and public open/prepare/step/finalize/close.
Before correction, SELECT1 and empty input each bypassed preabort, zero, negative,
NaN and Infinity controls: ten bypasses, exit1. After correction: zero bypasses,
expected cancelled/timeout/misuse kinds, reuse ROW, exit0.
Accepted red evidence: card-h-b status20, process proc-1e2ee8c5f32c.

## Owning path and comparison

Pinned SQLite 3.53.4 prepare.c sqlite3Prepare keeps ppStmt NULL while parsing,
finalizes pVdbe on error and publishes only on success (lines798–830).
resolve.c lookupName/resolveSelectStep still own SQL name/SELECT resolution;
vdbe.c OP_Init remains execution initialization, not public prepare validation.
Existing TS optional schema/compiler callbacks were the only control checks;
no-FROM and empty paths did not necessarily call them. The repair validates once,
shares one clock/signal/timeout context and checks at entry, parser return,
existing schema/compiler checkpoints and both sides of VM construction. Late
failure finalizes the unregistered VM and preserves the primary control error.
Reprepare retains its existing step-owned context and does not capture prepare's
expired deadline. No SQL-text exceptions or parallel evaluator were introduced.

Native has no public timeoutMs option: these tests assert the project API's
browser adaptation, not invented native cancellation equivalence. Synchronous
JS cannot dispatch new event-loop abort callbacks inside parsing. Parser work
limits remain; elapsed checks observe overruns after parsing. No async prepare,
new scheduler or claim of hard realtime bounding is introduced.

## Focused evidence

`test/acquisition/a15-prepare-controls.test.mjs` covers source-free, empty,
physical sqlite_schema, malformed SQL, invalid/zero/positive/omitted durations,
abort-v-timeout and validation precedence, exact cancellation cause, typed errors,
reuse/reset/finalize/close, elapsed publication rejection and Date fallback.
Running the test on preserved exact G42 confirms missing-exception failures
(proc-972df71049a9; full baseline-regressions.log in card work).

Candidate owns its Git repository and local TypeScript5.9.3 installation;
real compiler path `/work/jsqlite2/a15-candidate/node_modules/typescript/bin/tsc`.
No npx/ancestor compiler or G8 mutation. `node node_modules/typescript/bin/tsc
-p tsconfig.json` passed. Five-file focused chain (new test, STAT4 prepare,
parameter reprepare, frontier and first-select) passed40/40,zero skips
(proc-7f07f658722b); the initial seven-test and unchanged red script passed
(proc-1933cf63099a). No whole-suite or browser/E2E compatibility claim.
Final rerun after adding post-VM-allocation rejection coverage passed41/41,
zero skips, plus TypeScript5.9.3 typecheck, unchanged reproducer (zero bypasses),
package boundary, conformance accounting and diff check: proc-1992ea6ba656.

Historical missing-oracle failures and skipped companions remain unwaived at
those historical revisions; unrelated joins/CTEs/views are not repaired here.
