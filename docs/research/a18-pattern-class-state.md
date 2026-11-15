# A18 initial-`]` GLOB class-state repair

Input: commit `13039ff9372127eb700f136ff1403ae3df7f407b`, tree
`dfd7b471688919e409a665eb11888cc019f42b59`. Isolated delivery workspace:
`/work/jsqlite2/a18-pattern-candidate`. Author evidence, not independent acceptance.

Pinned `func.c:patternCompare` initializes `prior_c=0`, consumes optional `^`,
then consumes an initial literal `]` without setting `prior_c`. Only the ordinary
class loop establishes a range endpoint; consuming a range clears it again.
TS already followed the remaining loop/closing-bracket/seen-XOR-invert branches,
but seeded `prior` with `]`. Removing that assignment corrects both membership
and inversion without changing caller lowering, wildcard search, or limits.
No new algorithm substitution is introduced; this repair does not independently
validate the pre-existing work-list adaptation or all malformed UTF behavior.

## Reproduction and commands

Before repair the nine-case direct primitive check exited 1 with four mismatches:
`[]-z]` accepted `a` and rejected `-`; `[^]-z]` did the inverse. Native-first
source-ID-pinned C API evidence for the positive class is retained at
`work:///cards/card-p-b-a-c/processes/proc-84818304f391/stdout.log`.
Fresh external-candidate red evidence:
`work:///cards/card-p-b-a-c/processes/proc-6dc2194314ee/stdout.log` and `stderr.log`.

After repair, from the isolated workspace:

```
python3 test/conformance/pattern-class-state-native.py "$SAIVAGE_CARD_WORK_ROOT/a18-native/build/libsqlite3-oracle.so"
node --experimental-strip-types test/conformance/run-ordinary-scalars-pattern-ts.mjs
node --experimental-strip-types test/conformance/pattern-class-state.test.mjs
node --experimental-strip-types --test test/conformance/run-ordinary-scalars-format-ts.mjs test/select/real-column-affinity.test.mjs test/value/mem-core.test.mjs test/value/mem-numeric.test.mjs
node --experimental-strip-types test/conformance/run-ordinary-scalars-owned-ts.mjs
npm run typecheck
git diff --check
```

All passed. Native script asserts the manifest source ID and obtains 156 typed
C API scalar/infix results across UTF-8/UTF-16le/UTF-16be before the TS run.
Shared compact cases include initial-], positive/inverted membership, literal
hyphens, ordinary ranges, initial-] followed by a later legitimate range,
unclosed sets, Unicode endpoints, wildcard continuation, empty input and NULL.
Public Fetch runner passes 5 stored observations, 180 boundaries, 90 source
discriminators, 33 compositions and 9 lifecycle checks. New boundary rows assert
column count, INTEGER/NULL storage and value, completion, and reset/rebind of
both scalar and infix statements in every encoding; existing checks retain
ESCAPE errors/cleanup identity, length/work/deadline/cancellation and callers.
Primitive reproducer passes 24 non-NULL rows. C4/formatter/REAL/Mem suite passes
21 tests; ordinary owned runner passes 44 observations/26 cases; typecheck passes.

Exact captures: `work:///cards/card-p-b-a-c/processes/proc-a1163fdb7472/stdout.log`
(native then public); `work:///cards/card-p-b-a-c/processes/proc-ee07fc261c0b/stdout.log`
(primitive and diff check); `work:///cards/card-p-b-a-c/processes/proc-05524cad80a6/stdout.log`
(C4, owned scalars, typecheck). Captures are retained task evidence, not permanent
package inputs. No stored-view tests or M/E activation occurred. This bounded
repair does not resolve broader SQLF/R1–R7 failures or claim universal fidelity.
Earlier refused internal-path edits remain unaccepted; their effects/evidence
are not erased by success on this separately provisioned input.
