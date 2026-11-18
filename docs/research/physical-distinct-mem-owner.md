# Physical DISTINCT Mem preparation

Parent: ea585eb0cc537fb104ed9ab231fe98bace8e328c (tree 1e887981).
This migration corrects source/control ownership; baseline sampled rows agree.
Tests-first controls additionally exposed finalized grouped caller admission
failure, not a wrong-result claim.

## Contract and caller map

Pinned expr.c sqlite3CodeSubselect (3880–3978) owns correlation-qualified Once,
NULL-initialized SRT_Mem and scalar LIMIT 1/X<>0 preserving OFFSET. DISTINCT plus
OFFSET requires projection storage separate from destination, so excluded rows
cannot overwrite the initialized NULL. resolve.c1396–1417 carries outer
NameContext correlation. select.c selectInnerLoop1293 runs codeDistinct before
OFFSET; duplicate continuation must not consume OFFSET or publish Mem.

Physical projection compileExpressionSubquery already delegates scalar children
to resolvedScalarSubqueryEmitter. Its compileJoinSubquery now routes unordered,
single-arm, nonaggregate physical DISTINCT through compileWideSubquery rather
than falling through to private cursor/result/Once/limit assembly. The same
edge covers nested/retained consumers. Finalized grouped compileAggregateSubquery
now delegates this finite partition too; delegatedScalar retains resultLocation
and lexical aggregateOutput. This removes the scalar DISTINCT exclusion, not
all guards. No private evaluator, cache, new representation or PC relocation.

compileWideSubquery allocates initialized result registers independently of
SELECT projection registers, local cursor identities and linked outer binding;
aggregateOutput, positionedSources and saved locations remain carried. Its
Once encloses initialization and production only for uncorrelated plans. It
prepares scalar count, OFFSET and capacity before SELECT. compileInnerTableSelect
opens DISTINCT KeyInfo; WHERE/EList feed createSelectDelivery Found/IdxInsert,
continuation, OFFSET, Mem and count/exit. Empty Rewind, rejected WHERE and LIMIT0
leave initialized NULL. Shared labels own first/next/exits. Generation errors
propagate; runtime reset/finalize sticky-error owners are unchanged.

## Retirement and finite residual boundary

The private preparation path is no longer reached by this unordered physical
partition. Its assembly is still live for ordered DISTINCT and compound/derived
consumers: deleting it wholesale would delete unreplaced owners. ORDER requires
sorter/drain and compound requires per-arm destination/limit composition; these
are separate live obligations, not newly excluded product scope. Ordinary
IN/Exists/singleton owners are preserved. This bounded migration does not claim
full SELECT/expression source fidelity or complete T/R1–R7 closure.

## Evidence

New physical-distinct-mem-owner.test.mjs uses the existing independent duplicate
fixture/native helper. Native precedes public TS per encoding. Baseline33:
30 pass/3 fail (all finalized grouped prepare refusals); candidate33 passes.
Typed rows/five metadata fields/reset/repeat, bound LIMIT/OFFSET clear/rebind,
NULL survival, duplicate NOCASE offset, correlation, nested/retained/grouped,
ordinary scalar/Exists/IN neighbors, overflow before OFFSET and LIMIT0 suppression
are compared in UTF8/UTF16le/UTF16be. Error controls check reset rethrow and sticky
finalize. Author compiler and combined473 pass. Exact commands/process identities,
failed attempts, packet applicability and remaining obligations are in card-t-c
status; matching tests do not independently establish source fidelity.
