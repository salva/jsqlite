# Review78 implicit aggregate output ORDER

Run `npm run build` then `node test/conformance/review78-implicit-order/probe.mjs`.
Retained-source controls distinguish the scalar aggregate’s early output
ORDER open from the derived producer’s limiter and IN Set insertion.
`ret-*` and `wide-*` cover both local gate owners: `LIMIT 'bad'` normalizes
for Mem/Exists, not Set, with or without ORDER. OFFSET 1 suppresses the sole
row; an overflowing OFFSET distinguishes live evaluation from a zero gate
that skips it. Outer-table `caller-*-param` cases reset and rebind.
`correlated-exists-offset-param` and `corr-*` cover the separate enclosing
caller: OFFSET admits aggregate output rather than input rows. The witness
binds `(2,3)`, drains and resets, then binds `(4,1)`, drains and finalizes
(INTEGER 0 then 1). Neighbors cover filtered input, HAVING, grouping, reentry,
ORDER resolution, LIMIT/OFFSET diagnostics and ordinary Exists/Set.
The probe opens the ordinary immutable Review77 UTF-8 fixture through the built
public package and compares typed values, all five metadata fields, statement
parameters, errors and reset/reuse/finalize with pinned C API outcomes. The
resource assertions are JS-only; they do not assert native budget equivalence.

Recapture with `python3 -B test/conformance/review78-implicit-order/capture.py
/path/to/pinned/libsqlite3-oracle.so /path/to/output.json`. The capture checks
`reference/sqlite/manifest.json` version and SourceID and fixture SHA-256 before
using SQLite read-only. No host fallback. The golden is the compact serialization
of that output. Do not regenerate it using the TS implementation.
