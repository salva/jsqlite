# CF05 retained-parent expression checkpoint

Input: G83 `5ae54a4cef5d1851a117f38144198e1166652c99`, tree
`d19bd4a6bdbc94abf3be0bc8288db8826245630e`, 5711-file manifest
`33ea04fb0357cd03ab284b8c3fab9f6309b230c171e12354d2a11fff1a731e6a`.
Original evidence: `/home/salva/review-inputs/jsqlite-select-composition-fidelity-20261027/`
CF05 FINDINGS, EVIDENCE and probe; exact fixture hashes are asserted in the test.
Historical details: card-t-c accepted status819/820; this checkpoint is author
evidence, not independent acceptance or root adoption.

## Causal ownership

Original D1 `SELECT (SELECT (SELECT t.a)) FROM (SELECT a FROM t1 LIMIT 2) t`
was rejected by compileDerivedProducer's output-index projection before evaluation.
D0 with physical `t1 t` agreed. resolve.c1939–1977 retains outer NameContext,
1399–1413 marks expression correlation; expr.c3841–3975 owns scalar destination
and FIRST; select.c8053–8145 separates coroutine/materialized production from
parent evaluation. The resolved expression carrier already exists: missing
consumer composition, not a resolver-depth limit.

Ordinary retained table parents now enter compileResolvedTableProducer before
index assembly, including direct projections. Other specialized producer branches
keep their existing gates. Scalar/physical expression callers enter
compileWideSubquery with the linked plan and positioned outer binding; prepared
scalar LIMIT/OFFSET state reaches compileInnerTableSelect. Coroutine versus
materialized source selection and positioned row binding remain existing owners.
No evaluator, new IR or forced materialization is introduced.

The scalar OFFSET page-number failure also reproduces on unchanged G83 in all
three encodings (proc-9172eac0e10c); it was not introduced by the first prototype.
Routing through the resolved producer fixes it. An enclosing physical correlated
control then exhausted maxWorkUnits (proc-ac0d5911f64a): child physical compilation
still hard-coded cursor zero and rewound the suspended caller. Its source emitter
now uses compileInnerTableSelect and a resolver cursor base at the shared frontier.
Both materialization/coroutine initialization and first/next remain their owning
SELECT/WHERE routines, not Btree recovery patches. Empty source, offset past end,
zero limit, nested scalar and restart cases preserve NULL/first-row semantics.

## F1 positioned ORDER expression consumer

Independent T-G v2 rejected f425's broader complete-expression claim: exact
`SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t.a) DESC`
yields native INTEGER3,1 but TS1,3, all encodings/initial/reset; optional WHERE
preserves failure, plain key matches. C reproduction proc-4031b9253341 retained
nine comparisons in `work:///cards/card-t-c/shell/cf05-order-f1-red.json`.
Unlike predicate/projection, non-result ORDER key emission omitted its linked
scalar callback. select.c781 pushOntoSorter uses ordinary sqlite3ExprCodeExprList;
expr.c3841–3978 retains correlation, NULL initialization, Once independence and
FIRST. Passing the existing positioned emitter restores that owner, not sorting
or payload patches. Physical table ORDER key emission had the same omission
(and omitted parameter builder); it now passes its existing scalar emitter too.
The enclosing physical retained-scalar caller also wrongly rejected parent/child
ORDER before the already translated shared producer. Removing those two ORDER
gates preserves its remaining ordinary single-source constraints and linked
binding; specialized admission remains with compileDerivedProducer.

First one-site repair failed expanded physical enclosing control with `this
derived expression subquery shape is not implemented` (proc-fb9916ab886f, three
failures). Correcting the actual caller and physical key consumer passes all
three encodings (proc-c31b8419e463); final verification identities live in current
card status. Regression now adds ORDER-only direct/nested/arithmetic, WHERE,
NULL scalar, independent scalar FIRST/OFFSET, physical keys/enclosing correlation
and public sort-factor bind/reset/rebind/clear. Native binding parity and exact
retained-coroutine cancellation/counter equivalence are not claimed. T-G's six
unordered-child comparisons are neither defects nor passes; no undefined LIMIT
membership repair is attempted. Original D0/D1/D304 controls remain intact.

## Verification

Explicit Node `/opt/node-v24.18.0-linux-x64/bin/node`; admitted compiler all132
hashes verified, version5.9.3. Native3.53.4 library
`/home/salva/review-inputs/jsqlite-sqlancer-20261111/libsqlite3.so`, SHA256
`ff7977483b0c50a8d3c3af2b4969c804343aa79d1c7a418c243886e04e72736c`.
Native helper `test/select/sqlf0004-native.py` SHA256
`3f152bc043ff7261d43026ac66e8987af436141d440d82d4dc702f6546184531`.
Helper/library authenticated before first invocation; native asserts pinned SourceID.

Final proc-79933e86ed83 exit0: `tsc -p tsconfig.json`, then separate explicit
`node --experimental-strip-types --test --test-timeout=80000 test/select/<file>`
for retained-parent-expression (3), expression-select-identity (29),
transient-column-names (2), scalar-ordered-all-merge (9), first-select (12),
sqlf0004 (1), r4-finite-admission (9): **65 pass, zero fail/cancel**.
100s/file,80s/test,600s/batch. Output:
`work:///cards/card-t-c/processes/proc-79933e86ed83/stdout.log`.
The new suite compares eleven SQL controls across UTF-8/UTF-16le/UTF-16be against
fresh native, complete metadata and typed rows initial/reset; additionally tests
bind/reset/rebind/clear and missing-name prepare error in each encoding.
Binding controls assert fixture-derived integers, not native binding parity.
General lifecycle/resource controls pass; no exact private schedule/resource-counter
or cancellation-during-this-specific-coroutine equivalence is claimed.

Interim failures remain historical: physical wrapper initially rejected; then
correlated wrapper maxWorkUnits, fixed at cursor producer; proc-0e433b64511c type
error for missing owner linkedPlan declaration fixed by expressing actual owner
contract (no cast). Initial diagnostic suites were not passing conformance runs.

The D304 independent assessment subsequently established parent ORDER and WHERE
as remaining causal consumers, not unrelated features. The D305 continuation
routes ordinary single-table retained LIMIT parents to the same resolved producer
before legacy pre-flattening rejection. Parent predicates/EList/multi-term ORDER
then use compileInnerTableSelect's existing WHERE loop, emitPositionedSelectRow
and sorter drain; the child keeps its InitCoroutine/Yield/EndCoroutine or callable
materialization owner. No WHERE planner or VM execution primitive changes.
Original D0/D1 remain in the regression alongside ORDER direct/arithmetic/nested
scalar, WHERE, descending multi-term parent order with LIMIT/OFFSET, empty input,
and ordered/filtered child controls. Specialized
retained/compound/group/window paths, expression-owned WITH and correlated-IN
NULL-RHS remain separate R63-1 obligations. No stored views/refused input inspected,
no WHERE-owner migration or whole compiler/runtime/release closure.
