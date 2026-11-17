# Aggregate lexical scalar/Mem owner

## Ordered successor on a714898062055660d959d47926ab7e062a40ad99

The ordered composite/literal-LIMIT1 callback now enters the same linked shared
SELECT handoff, preserving finalized `aggregateOutput` and saved/group locations.
Removed its private cursor/sorter allocation, binder, Once/NULL/capacity assembly,
OpenRead/Rewind/predicate/Next/top-N insertion and first SorterData return. SELECT
owns these transitions; outer AggInfo owns values. The ordinary emitter delegation
and finite single-source/no-OFFSET/composite/literal1 guard remain unchanged.
Mixed local/outer aggregate production still refuses before emission.

C status847 records native-first RED: three lexical queries across three encodings
failed prepare at scalar lowering (nine failures); ordinary ordered and completed
no-ORDER controls passed. The ordered binder omitted aggregateOutput. Passing
rows alone would not close the independently evidenced private SELECT ownership.
Pinned expr.c3841–3990 chooses Once by correlation, initializes NULL, normalizes
scalar LIMIT and invokes SELECT/SRT_Mem. select.c1422–1440 pushes ordered Mem into
pushOntoSorter (keys/sequence/capacity), generateSortTail1673ff/1844ff consumes the
first sorted row and shared limit. Shared TS compileWideSubquery →
compileInnerTableSelect already provides these owners; no alternate evaluator.

An added group ORDER caller exposed another causal-chain defect: parse.ts used
recursive findAll(sortlist), promoting child ORDER terms into the parent and
resolving r.v against outer_rows. Native succeeded; TS failed prepare. parse.y927–934
appends only direct ExprList items. Reuse the existing direct-spine sortlist helper,
removing the descendant search/token-position sort. Representative aggregate and
ordinary nested ORDER callers include direction, NULL flags and OFFSET controls.
This is producer construction repair, not a resolver error bypass.

`aggregate-ordered-scalar-owner.test.mjs` keeps the original five queries and adds
REAL/text/NOCASE, HAVING/group ORDER, ordinary LIMIT0/negative, nested physical
ORDER, guards and reset/rebind/clear:45 tests over UTF8/UTF16le/UTF16be. Oracle
captures precede public TS execution; compare typed rows/five metadata fields and
reset. Bound lifecycle uses native equivalent literals, not binding-API parity.
Ordered lexical zero/negative/bound limits and OFFSET remain honest refusals;
ordinary neighbors exercise those supported boundaries. Tiny independently
authored fixture is unchanged; no historical-IN witness claim. Final command,
compiler/batch totals, revision and export identities are in C status.

## Prior completed no-ORDER increment (historical applicability)

Input a44bc377d647934fab3e699140bd7ef79de3bf9c,
tree464a326d5b4fc318a12fc0c50f001d899a06b6b6. This is source-ownership
repair, not a newly demonstrated wrong-result fix. C status844 retains RED.

## Actual branch and ownership

`compileAggregateSelect` output/HAVING/group ORDER compilers reach
`compileAggregateSubquery`. Ordinary local scalar functions delegate through
`resolvedScalarSubqueryEmitter`; IN/EXISTS already share SELECT. The remaining
one-result/one-physical-source/no-OFFSET admission discovers lexical aggregate
registers from linked aggregateUses depth. Its no-ORDER hasLexicalOutput branch
now passes the linked child to compileWideSubquery with aggregateOutput and
resultLocation. This removes its private local cursor allocation, predicate/EList
binding, Null/limit skip, OpenRead/Rewind/reject/Next, Copy and first-row Goto
patching. No new evaluator, caching or relocation machinery is introduced.

Pinned expr.c3841–3990 initializes SRT_Mem NULL inside eligible Once and normalizes
LIMIT to zero/one before sqlite3Select; select.c1418–1445 uses Mem/shared limit
exit. resolve.c1355–1385 assigns function ownership to a NameContext, not the
nearest raw SELECT syntax. Shared childBinding therefore preserves aggregateOutput
while mapping local sources to SELECT cursors and outer sources to finalized
saved/group locations. Producer classification treats linked functions all owned
outside the child as scalar register inputs, not a child aggregation request.
Mixed local/outer aggregate use still refuses before production. Correlation
already recorded in the linked plan controls Once; outer-dependent values are
not cached across groups. Empty Rewind, predicate rejection, next and first-row
limit exits now belong to shared SELECT. LIMIT0 skips production after NULL init;
negative LIMIT normalizes to one. No new admission or browser exception claimed.

## Controls and boundaries

Independently authored SQL uses the existing tiny fixture recipe (NULL, integers,
REAL, text, BLOB), not a historical witness or refused corpus reconstruction.
Initial12 SQL plus bound cycles passed native-first on authenticated a44bc in
three encodings (39 tests). Candidate adds retained outer, group ORDER callback,
REAL result, NOCASE and ordinary FILTER neighbors:17 SQL plus one lifecycle
control per encoding (54 tests). Compare typed rows, all five metadata fields,
reset; bound rebind/clear cycles compare native equivalent literals, not native
binding API parity. Existing ordered/OFFSET, ordinary empty/local aggregate and
IN/EXISTS/recursive/expression neighbors retain their owners. Detailed command,
authentication and export evidence belongs to C status.

Live residuals: final aggregate-only AggStep/AggFinal/Once fallback, ordinary scalar emitter specializations,
plus broader R63/R1 producer chains. These are not deleted or certified here.
Mixed lexical guard, original OFFSET refusal and outer input versus saved/group
location distinctions remain. This bounded author evidence is not independent
acceptance or whole-VM/error/resource equivalence; T owns independent assessment,
root/G adoption/release. Historical missing correlated-IN locator remains open.
