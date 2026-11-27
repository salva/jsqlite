# Ordinary physical-table AggInfo controls

`cases.json` lists the SQL. Both implementations open the checked-in standalone
database read-only. `native.py` also creates it if absent; its DDL and inserts
are the fixture recipe. `native.json` is the compact pinned SQLite 3.53.4 C API
and EXPLAIN capture. An optional second path retains the full EXPLAIN capture
outside the checkout. Regenerate with the pinned oracle, not a system `sqlite3`:

```sh
ORACLE_WORK_ROOT=/path/to/private/oracle-work sh tools/oracle/build.sh
PYTHONDONTWRITEBYTECODE=1 python3 test/conformance/review77-agginfo/native.py \
  /path/to/private/oracle-work/build/libsqlite3-oracle.so
node --experimental-strip-types --test test/conformance/review77-agginfo/probe.mjs
```

The probe checks public typed rows, metadata, parameter names, rebind/reset,
diagnostic phases, finalize and close. Separately it checks step and final slot
ownership in the production `compileSelect` program and representative register
consumers. The main reproducer returns the same REAL value on the base: its extra
step/final pair is the failure, not a numeric mismatch. `order-match-modifier`
independently detects wrongly treating a different FILTER expression as a result
reference. The unmatched `sum` ORDER control must retain its own producer even
though a single-row result needs no runtime sort key.

The `quoted-*` controls distinguish string fallback from unquoted boolean
keywords and bound quoted columns. `lexical-deep*` pins depth-first slot order
in both operand orders and proves that a repeated enclosing call shares one
finalized register across both operands. The TS probe traces those registers
through the nested arithmetic and into the public result row.

The `like-*` traversal controls distinguish infix from direct-call spelling,
including ESCAPE and NOT. The competing-failure pair asserts the public
first step error (bad JSON path, not malformed JSON), both drains, reset,
finalize and close before comparing the programs. The consumer checks trace
finalized pattern/input/escape registers through the scalar function and result,
and verify that the additional enclosing result shares the pattern's slot.
The joined and retained-arm controls exercise the same ordered binding contract
in other callers. `unary-plus-chain` traces the first and third outputs to the
same finalized slot while the bare column keeps its own slot. The grouped guard
still distinguishes a single plus from the bare operand in both groups.

The `polarity-*` cases distinguish positive and negative list IN, singleton
IN and BETWEEN in both projection orders. Qualified spellings and equivalent
explicit NOT wrappers share slots; two NOT wrappers remain distinct from zero
even when their outputs agree. The enclosing scalar reads a different finalized
register than the projection. The grouped ORDER control checks separate key and
payload sources at both group exits, with a tie-break that exposes using the
projection as the key.

The `singleton-*` cases compare native EQ/UPLUS shape to singleton IN, including
negation, synthetic versus explicit plus, collation, binds, deterministic and
slow-changing functions, and JSON pointer operators. Bare equality, nonconstant
RHS, DQS fallback, and SELECT-bearing expressions are nonmatches. The grouped
case follows the finalized projection into both emitted ORDER key paths. The
admitted enclosing case follows the same slot past the scalar child's OpenRead.

The `order-duplicate-*` controls distinguish last exact result matching from
first alias matching and explicit ordinals. The equal typed rows still use one
aggregate slot. Native sorter drain identifies which output comes from key field
0; TS traces which finalized payload cell supplies key 0 at both group exits.
The tests do not require identical sorter record layouts.

The `cast-*` cases compare complete dequoted type tokens. A comment containing
`INT` can change the storage class of a sum; both projection orders must retain
separate producers. An identical span reuses the first slot, but a different
span with the same affinity does not. Whole-token dequoting can make different
spellings share a slot. The enclosing `typeof` reads the second finalized slot
after child entry; grouped ORDER either consumes an independent final or uses
the last exact projection, at both group transition and EOF.
