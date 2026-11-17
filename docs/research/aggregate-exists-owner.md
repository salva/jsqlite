# Aggregate EXISTS: finite shared producer repair

Input ddf0e2491ec185e8f70f224999b5f873b9d93fcc, tree
2e15adfe1fbacdae6b6eb2a157834b5e3bb9e400. Accepted C status841 preserves
native-first RED and complete source evidence, distinct from historical IN witness.

## Cause and owning edge

`SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a LIMIT 0)) FROM outer_rows o`
returned INTEGER1 instead of pinned-native INTEGER0 on the independent tiny
correlated-in-fixture.py database, in all three encodings and after reset.
`LIMIT 1 OFFSET 9` independently reproduced the omission. Aggregate emitSteps
compiled FILTER via compileAggregateSubquery; its equality semijoin returned
InSet before child limits. Fixing count/filter or adding a LIMIT-only guard would
leave the evidenced private-production ownership gap.

Pinned expr.c3841–3990 sqlite3CodeSubselect initializes false inside optional Once,
normalizes scalar LIMIT retaining zero/OFFSET and calls sqlite3Select. Correlation
is marked by resolve.c1399–1415; selectInnerLoop skips EList evaluation for
SRT_Exists at1202, sets true at1412 and shared LIMIT exits. select.c7326
existsToJoin is parent-WHERE-only, requires no child LIMIT and single nonaggregate
physical source. It does not justify the removed FILTER/output semijoin.

The actual callback now delegates to compileWideSubquery with retained linked
plan, shared builder/parameters/schema/environment and resultLocation. SELECT
allocates local cursors, binds outer saved/group or input locations, initializes
false inside Once for uncorrelated children (reinitializes correlated calls),
checks zero before iteration, applies OFFSET before destination and exits after
the first accepted row. Rewind empty and next/reject patches belong to the existing
SELECT owner. Both private walkers and join-key/correlation-key sets are removed;
no new evaluator, cache or S-owned WHERE implementation is added. This exchanges
private key caching for the existing correlated SELECT path, not an algorithmic
browser exception. Existing typed storage/budgets/lifecycle remain shared.

Existing caller admission is intentionally retained, including rejection of ORDER,
DISTINCT/GROUP/HAVING/compound/VALUES and unsupported join forms. Do not infer
support expansion from the wider shared owner's capabilities. Ordinary scalar
fallbacks and broader R63/R1 producer migrations remain separate obligations.

## Controls

aggregate-exists-owner.test.mjs retains the original eight queries unchanged and
uses the existing independent deterministic tiny fixture recipe, with explicit
pinned native oracle. Additional controls cover empty correlated groups, negative
limits/offsets, two-table equality join with/without LIMIT0 (displaced join-set
path), NOCASE, retained outer input and early exit before a later predicate error.
All compare typed rows, five metadata fields and reset for each encoding. Bound
LIMIT/OFFSET cycles exercise reset/rebind/clear against native equivalent literal
clauses, not native binding-API parity. Existing ORDER refusal remains unchanged.
Detailed commands/results and packet identities belong to C status, not this map.
No historical witness closure, independent acceptance or release is asserted.
