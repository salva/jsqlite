# A20 — bounded pow/libm adaptation

Candidate input: G39/A18 `ff2503a1996190051f8bf1683a0c833c598952d2`, tree
`cdbc9473177cd1500ada440ff41e9c907fb7d976`. Work is isolated in
`/work/jsqlite2/a20-math-candidate`; root and A18 checkout are not modified.

## Source ownership and tradeoff

Pinned SQLite 3.53.4 `src/func.c:math2Func` gates each argument via
sqlite3_value_numeric_type in order, converts both to doubles, invokes user-data
callback and admits sqlite3_result_double. Its pow/power registration rows share
libm pow. Existing registry/lowering/VDBE/FunctionContext/Mem retains this path.
Browser TypeScript uses Math.pow instead of a native libm dependency. On this
pinned native profile, pow(±1,±Infinity) is 1; ECMAScript returns NaN. The shared
Mem conversion is correct to map NaN to NULL, but the callback must adapt this
specific divergence before admission. Both aliases now share a bounded callback
returning 1 only for abs(base)==1 and an infinite exponent. All other inputs
still use Math.pow, with native wrapper conversion and NaN admission unchanged.
This sacrifices no observed boundary behavior and adds no native runtime; it
is not a universal libm replacement or cross-host finite last-bit guarantee.
Numeric-TEXT gating, binary-log asymmetry, endpoints, domains and rounding remain
owned by their existing primitives.

## Native-first evidence and reproducibility

Native library: `/home/salva/review-inputs/jsqlite-sqlancer-20261111/libsqlite3.so`,
SHA256 `ff7977483b0c50a8d3c3af2b4969c804343aa79d1c7a418c243886e04e72736c`.
Capture verifies manifest source ID
`2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`
and enabled COLUMN_METADATA/MATH_FUNCTIONS. Source is the admitted pinned
`reference/sqlite/sqlite-src-3530400/src/func.c`, not a changed pin.

Commands, from candidate:

```
python3 test/conformance/capture-a20-pow.py /home/salva/review-inputs/jsqlite-sqlancer-20261111/libsqlite3.so
node --experimental-strip-types test/conformance/a20-pow.test.mjs
python3 test/conformance/math-manifest.test.py
node --experimental-strip-types test/conformance/run-math-cases-ts.mjs
/work/jsqlite2/node_modules/.bin/tsc -p tsconfig.json
```

Capture preceded implementation. Public test failed REAL1 versus NULL on the
first pair (1,+Infinity): process `proc-8859e4b16212`. After repair all 44 pairs,
both aliases, three encodings (132 observations, each executed twice/reset)
passed. Matrix includes ±1, ±0, ±Infinity crossed with infinite/zero/even/odd/
fractional exponents, numeric TEXT, prefix-only TEXT, BLOB and NULL. REAL IEEE
payloads distinguish signed zero/infinity from NULL. Public Fetch fixtures
exercise five metadata fields, rebind/reset/clear-bindings, and arity errors.
Selected corpus remains 23/69, unchanged; A20 adds regression evidence only.

Process `proc-88f82642f70a` is a fail-fast successful chain of the above public
checks/typecheck plus scalar owned, pattern, printf-format and shared function
cleanup checks and diff check. Pattern includes A18's 180 boundary checks.
Full results are retained in [[card:card-q-b-b]] status, not compatibility claims.

## Admission boundary

A20 is repaired in this bounded author candidate, pending independent review and
parent integration. This does not close parent ledger357OPEN/R1–R7 or full-release
gates. Refused inputs, G37 and HarnessQ34 are untouched. No views/CTEs/joins were
introduced or executed by the new regression. Native work/cancellation equivalence
and arbitrary host finite libm parity are not established by these tests.
