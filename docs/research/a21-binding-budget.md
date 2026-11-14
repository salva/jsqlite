# A21 / API-06: binding-budget adjudication

Input: actual G43 `eb7944e8bfa5b2ed79809316943897b8d4497085`, tree
`f88213f83b8c71768e4e2f3160590e6aaee089e6`. Source manifest5597 SHA256
`27886df82bfac7d938645ededcd6dd52d0b2c3cc69c425dcf8f5f2e030f11df8`.
Original coordinator disposition: `/home/salva/review-inputs/jsqlite-alignment-20261111/jsqlite2-review-20261111/API-06-binding-byte-limits.md`;
alignment packet ANALYSIS/SAIVAGE-HANDOFF under adjacent
`jsqlite-astra-alignment-20261111-AQI3ow`. The disposition supersedes the original
PASS-API bypass interpretation. This is a contract ambiguity, not a proved bypass.

## Source adjudication

G43 `src/internal/vdbe.ts:10172` builds the replacement Mem without a limits
argument, catches errors as misuse, then moves it into the parameter. Invalid
replacement conversion leaves the previous binding intact. `clearBindings` sets
all parameters NULL; reset retains them. Binding admission is synchronous.
`mem.ts:857–869` validates Unicode scalars, encodes source UTF8 and destination
bytes, marks FromBind, and gives the result owned storage. Its optional maxLength
checks are dormant for public bind. BLOB is copied without transcoding; strings
and primitive scalar JS values cannot be mutated by their caller.

Pinned SQLite3.53.4 `vdbeapi.c:bindText` first calls vdbeUnbind (releasing the
previous parameter), then SetText/SetStr, then converts text to database encoding
on success. BLOB receives DB encoding metadata without conversion. In
`vdbemem.c:sqlite3VdbeMemSetStr`, iLimit comes from connection
SQLITE_LIMIT_LENGTH, or SQLITE_MAX_LENGTH without a connection. Oversize input
is rejected before SQLITE_TRANSIENT allocation/copy and owned input is disposed
as specified. ChangeEncoding has its own resulting-value length checks. Native
therefore has a binding ceiling, not just a result budget; the public TS API does
not currently expose its equivalent. The public caller's replacement/error order
also is not a claim of exact native error-path parity.

Ownership is not a byte budget. TEXT creates source/destination encoding buffers
and owned Mem bytes during bind; BLOB creates owned bytes. Safe-length checks do
not establish a configured finite input ceiling or peak allocation bound.
Step work/cancellation/result checks occur too late to control this allocation.
The correction removes an unsupported promise at its semantic owner, docs/api.md,
without silently repurposing maxResultBytes, adding an option, or changing runtime
behavior. This records a limitation rather than justifying an algorithm
substitution; broader native input-limit parity remains unimplemented. Existing
file/SQL/execution/result controls and product safety requirements are unchanged.

## Focused evidence

`test/a21-contract.py` preserves the red source/contract predicates: public caller
omits limits, Mem defaults to {}, maxResultBytes remains result-only. Its
`--baseline` mode recognizes the original unconditional promise; normal mode
requires the corrected explicit boundary. `test/select/a21-binding-budget.test.mjs`
uses bounded inputs through public APIs for all three encodings: maxResultBytes1
accepts eight-byte input producing INTEGER8; reset retains, clear nulls, rebind
works; BLOB caller mutation and returned-copy mutation do not change retained
binding bytes. No stored-view/CTE/join or refused reproducer is involved.

Isolated compiler was copied from G43 export only after checking version5.9.3 and
all132 inventory hashes. No ancestor compiler, npx, install or engine change.
`node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` passes;
`node --experimental-strip-types --test --test-concurrency=1 --test-timeout=100000 test/select/a21-binding-budget.test.mjs test/select/a16-column-blob.test.mjs`
passes6/6, no skips (proc-28c0aa79811a, about3.2s). Existing A16 uses pinned native
byte goldens; this node did not recapture native output or run package/browser
qualification. No broad compatibility or independent approval claim.

This candidate changes A21 only; A17 and other A/CF/SQLF/R qualifications remain
unchanged. Root combines applicability promotion. Delivery identities and terminal
checks are in the card status, not claims of earlier acceptance.
