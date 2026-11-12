# Predicate rejection caller repair (c04faa35 follow-up)

Authority: [[card:card-i-c]] accepted status50, [[card:card-i-b]] accepted status23.
Base `c04faa35513ab519606ac3aef5e4f1b750b09837`, tree
`b331dff10fd024de5b2db4c0f89a61ad107fb8f5`; own nonhardlinked checkout
`/work/jsqlite2/i-b-between-repair`. Earlier CASE finding remains independently
resolved; this is a separate WHERE/NULL caller correction, not SQLF closure.

## Source comparison and scope

Pinned SQLite 3.53.4 `expr.c:sqlite3ExprIfFalse` AND rejects each term with
caller JUMPIFNULL; OR tests its first term via ExprIfTrue with inverted NULL
policy. ExprIfTrue is dual; NOT switches functions without changing JUMPIFNULL.
`exprCodeBetween` eagerly saves its complete left carrier and delegates GE/LE
synthetic AND to that caller. `TK_CASE` searched WHEN rejects false-or-NULL;
value operands, THEN/ELSE and function arguments remain value-coded.
`select-program.ts:emitSelectDestination` WHERE/FILTER callbacks are consumed by
IfNot, so both require false-or-NULL, not value evaluation.

On the base, scalar WHERE passed legacy `true` but AND lowering derived its NULL
continuation only from explicit polarity strings. Its consuming IfNot rejects
NULL; the mismatched producer evaluated the overflow RHS. Other rejection
callers omitted context entirely. The scalar-table residual had a separate
AND/OR emitter with the same gap. Joined branch lowering already tracked
polarity but did not convey it to expression leaves (notably BETWEEN).

`vdbe.ts` removes ambiguous boolean-true context, supplies explicit false-or-NULL
at rejection consumers (WHERE/ON/HAVING/FILTER including child/compound/module
paths), passes actual polarity/NULL policy at joined branch leaves, and replaces
the scalar-table duplicate AND/OR emitter with the shared expression owner.
CASE/value defaults, eager saved lhs fields, projected upper errors, register
lifecycle and comparison provenance remain unchanged. This is caller contract
repair, not an exceptional algorithm substitution or full specialized branch
translation. No public API change or wider compatibility claim.

## Reproduction and attempts

Original native-first independent reproducer: 9 executions, 3 matches/6
mismatches on base (status23). NULL AND and vector NULL BETWEEN in WHERE should
produce no rows/reset0; NOT NULL control must error. Current unchanged reproducer
passes **9/9**, including all three required-error controls (`proc-6904dd5e2d65`).

First expanded implementation: 57/63 (`proc-9ce86d2b9ba7`). It exposed two owner
omissions: joined NOT leaf was incorrectly forced false-or-NULL rather than its
actual true-or-NULL polarity, and scalar-table residual still used its independent
boolean emitter. Correcting those owners yields **63/63**, zero credit
(`proc-a39d56cbcb33`). No expectations were weakened. These 21 queries cover
original red, negative polarity, nested OR, value/function/CASE boundaries,
eager lhs errors, scalar/Exists/Set children, UNION ALL, LEFT ON, table WHERE,
HAVING and FILTER. Compact goldens preserve each complete native outcome once
only after asserting equality across encodings. Dedicated tests repeat successful
execution/reset and exact saved error identity.

## Reproducible checks and evidence

From own checkout, native **before** public:

```sh
python3 docs/research/where-predicate-native.py /work/jsqlite2/.saivage/work/cards/card-i-a/oracle-build/build/libsqlite3-oracle.so "$PWD" > "$SAIVAGE_CARD_WORK_ROOT/where-predicate-green/native.json"
# Preserve an existing different generated-manual-public.mjs before this command.
node --experimental-strip-types docs/research/manual-between-public.mjs "$PWD" "$SAIVAGE_CARD_WORK_ROOT/where-predicate-green/native.json"
node --experimental-strip-types --test test/conformance/row-vector/*.test.mjs test/conformance/expression-subquery-composition.test.mjs test/conformance/expression-subquery-chinook.test.mjs
npm run test:conformance:expressions:bounded
npm run test:package-boundary
npm run typecheck
```

Native oracle reused read-only, SHA256
`1a9ad3868522f193bb0b2c1fd6bea8da6e569636facd48e14e926bcfc26c022b`;
source ID asserted by capture: `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`.
No fresh native build. Native63 captured `proc-dfd2a4634a98`; public63 and initial
focused10/type `proc-a39d56cbcb33`. Expanded focused **229/229**, bounded resources,
package boundary, type/diff all pass (`proc-6904dd5e2d65`). Vector123/123,
canonical40/40 credit40, fresh native/public CASE69/69 pass (`proc-645e2aa18a0a`).

Package build initially failed ENOENT local node_modules/typescript/lib
(`proc-d1963cf95db4`), not a product assertion. `npm ci --ignore-scripts` installed
lockfile dependencies locally (one package), then `npm run build && npm run
test:package` passed (`proc-a134416fb824`): 61 runtime modules/124 files, isolated
browser-global VM (not GUI browser). Tarball SHA256
`6a7e6c8a00959bce1c4c1f604cd86cca8a0bafc09f6a5779be100de43ac41e4f`.
No dependency/config changes committed; no publication.

Primary captures remain card-owned `where-predicate-green/` (native/public,
reproducer, CASE, focused, vector/expressions and retained runners); command
results are referenced above. No full-suite acceptance, complete native branch
parity, resource-count parity, independent approval or milestone closure is
claimed. Carrier/root/peer inputs and unresolved G8/W238/G32 gates unchanged.
Exact resulting commit/tree and independent handoff belong in current card status.
