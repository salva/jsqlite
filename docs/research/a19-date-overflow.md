# A19 — parsed calendar authority in date modifiers

Input: commit `8d4b7c655dcf07b8ad2997cbbfa7b8cc607b3847`, tree
`a47b3756636705220606af1b65578dca85d13395`. Pinned date.c 3.53.4,
SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`.

## Source comparison

`computeYMD_HMS` returns already-valid calendar and clock components independently;
materializing iJD does not itself invalidate them. Ordinary month/year and
compound YYYY-MM-DD modifiers consume these fields, computeFloor, invalidate and
recompute JD, and then clear calendar caches. Ordinary day/time offsets consume
JD and clear calendar caches. `start of` computes calendar, replaces HMS with
midnight, invalidates JD and retains valid YMD/HMS. TS already uses independent
`sourceYmd/sourceHms`; `apply` now snapshots their effective fields before its
existing invalidation and consumes that snapshot in both calendar modifier paths.
`start of` retains the newly valid state. This is a representation adaptation of
those same branches, not a substituted calendar algorithm. UTC timezone adjustment
continues to discard source calendar authority during parsing when its offset is
nonzero. No parsing via JS Date or output/SQL spelling workaround.

## Reproduction and verification

Accepted red evidence: record:///status.md?card=card-q-a-b&v=64.
The unchanged `run-date-overflow-red-ts.mjs` formerly had12 failing date cells in42
case-executions; after repair proc-47f449434a02 reports42/0, date corpus120 and
seams4. Detailed public JSONL retained at
`work:///cards/card-q-a-b/a19-green-reproducer.jsonl`.

Fresh independent typed capture:

```
python3 test/conformance/capture-date-overflow.py <pinned-libsqlite3-oracle.so> > test/conformance/cases/date-overflow.native.json
node --experimental-strip-types test/conformance/run-date-overflow-ts.mjs
```

Actual library used:
`/work/jsqlite2/.saivage/work/cards/card-w/g16-validation/native-fresh/oracle-build/build/libsqlite3-oracle.so`.
Generator asserts exact version/SourceID; full profile was inspected in native-first
red capture proc-d7b41cf03417. It opens the three original encoding fixtures,
prepares standalone parameterized SELECTs, binds native text/NULL and records
storage classes and exact double bits via sqlite3_column_double (no decimal
normalization). proc-39131795a30a captures84 observations (28×3).
proc-b36d4b72999c passes168 public observations (84×2 bind/reset runs) with exact
four-cell comparison and five-field public metadata stability, zero corpus credit.
Native metadata equivalence is not asserted. Covers numeric/compound calendar,
negative fractional month/year, modifier ordering, floor/ceiling, midnight/24h,
timezone, leap/year boundary, NULL, invalid modifier and range rejection.

Guarded proc-1554ea025fc7 also passes provider3 encodings×2, clock-entry/yield,
Once21×2×3, math69, ordinary44, format, pattern5/180 boundaries/90 source
controls/33 compositions/9 lifecycle, IN63/63 and sum/REAL16 tests. Output:
`work:///cards/card-q-a-b/processes/proc-1554ea025fc7/stdout.log` (terminal tail read).
`git diff --check` passes. No native fallback in product execution.

## Repeated-floor correction (successor to d16cdd6c)

Independent [c74](record:///status.md?card=card-q-a-c&v=74) found that pinned
`parseModifier` floor subtracts nFloor and clears calendar caches but does not
reset nFloor. TS did reset it, making repeated floor incorrectly idempotent.
Accepted owner red [status67](record:///status.md?card=card-q-a-b&v=67) confirmed
two public mismatches. The correction removes only that reset from the shared
floor branch; ceiling reset and ordinary numeric reset/calendar recomputation
remain unchanged. This preserves d16cdd6c's calendar repair, not a new mechanism.

Added12 cases to the original28: repeated/triple floor, start-of overflow,
ceiling before/after floor, and intervening +0days/subsec/start-of/weekday/+0months,
compound offset and leap-year controls. Native-first proc-9e92070c2c3f recaptured
120 observations with the unchanged generator/library above and proved every
original84 receipt remains equal. It printed Feb27 and Feb28 for the two witnesses.
Public expanded runner before repair failed at the first repeated floor
(proc-22a9d3cc18ab exit1: Feb29 instead of Feb27 across all four cells).
After the one-branch correction, guarded serial proc-59e8ecbfbe02 exit0 passes
240 public observations (40×3×2), original42/0, date120, seams4, provider3×2,
provider failure108, entry/yield/subquery/reset, Once21×2×3 and bounded
23/24/abort/deadline/output/reset/reuse. Each Node invocation uses timeout100s
with3s kill grace and --test-timeout=100000; nine commands, no parallel batch.
Primary logs are the named process outputs under work:///cards/card-q-a-b/processes/;
exact commands remain in conversation/tool evidence. Original reproducer unchanged.
This is author verification, not independent acceptance; no new corpus credit or
native metadata equivalence. Prior historical evidence above remains revision-bound.

No candidate-local compiler is present; no ancestor tsc/npx or installation was
used. Typecheck is not claimed. Further independent candidate review and parent
full-product/release verification remain required; these bounded controls are not
exhaustive date compatibility. Prior broad failures and interrupted A20 effects
are not cleared by this fix.
