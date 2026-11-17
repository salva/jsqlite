# Aggregate lexical scalar/Mem owner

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

Live residuals: subsequent private ORDER/top-N/literal-LIMIT1 fallback and final
aggregate-only AggStep/AggFinal/Once fallback, ordinary scalar emitter specializations,
plus broader R63/R1 producer chains. These are not deleted or certified here.
Mixed lexical guard, original OFFSET refusal and outer input versus saved/group
location distinctions remain. This bounded author evidence is not independent
acceptance or whole-VM/error/resource equivalence; T owns independent assessment,
root/G adoption/release. Historical missing correlated-IN locator remains open.
