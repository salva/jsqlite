# CF04 positioned Current step — finite author evidence

Base: 10728be06b9f99c6cd3113eb0eaf4bee99d19c3e, pinned SQLite 3.53.4.
This is not whole-CF04 acceptance or root qualification.

## Causal comparison

`select.c:generateWithRecursiveQuery` 2700–2828 removes body LIMIT/OFFSET and
ORDER from the step, installs Current, compiles setup via SELECT→Queue, shifts
one queued row into Current, checks body OFFSET/output/count, then calls
`sqlite3Select(p,&destQueue)` before the next queue iteration. `wherecode.c`
2575–2580 Case 6 explicitly avoids Rewind/Next on recursive pseudo-cursors.
`resolve.c` linked NameContext owns qualified columns and nested expression
references. Current as registers is a browser-safe representation, not grounds
for replacing resolved expressions with a spelling-based recursive walker.

Base `compileRecursiveCteSelect` manually bound WHERE/EList and enqueued each
arm. Original R0/R1 matched native, but that was a structural divergence.
Native-first preimplementation `recursive-current.test.mjs` additionally exposed
`n IN (1,2)`: base returned INTEGER 1 only, native 1,2,3, initial/reset in all
three encodings. The private bind walker did not traverse `in-list`; shared
resolved-expression lowering does. No IN-specific patch or changed expectation.

The replacement resolves each detached step against one shared transient Current
schema, preserving table identity across consumer and step arms. It passes a
positioned row to `compileInnerTableSelect`: sourceLocation maps semantic columns
to Current registers; opening/positioning/advancing a physical Current cursor is
suppressed, while ordinary WHERE scheduling, scalar expression emitter, EList and
SELECT delivery own predicate rejection and Queue insertion. Selected access
capabilities cannot replace Current positioning. The singleton continuation exits
without advancing Current; the recursive enclosing owner alone shifts Queue.
The displaced private bind/WHERE/EList/enqueue loop is removed. Existing setup,
history, priority and body/outer limit machinery are unchanged.

## Finite verification

`recursive-current.test.mjs`: 12 native-first SQL per encoding, same pinned fixture,
typed rows, five metadata fields, initial/reset: original R0/R1, empty/physical/
scalar/multirow seeds, UNION history, UNION ALL, alias, body versus outer limits,
priority, CASE/NULL, IN list, multiple step arms, physical enclosing JOIN and
correlated scalar projection. Public bind/reset/rebind/clear and prepare-time
aggregate/window/multiple-reference/invalid qualifier controls are additional
public assertions, not claimed native binding/error-message parity.

Run with explicit `SQLF_NATIVE_LIBRARY` and Node24 `--experimental-strip-types
--test --test-concurrency=1 --test-timeout=80000`, 100s/file. Source must also pass
the admitted TS5.9.3 typegate. Exact commands/results, input authentication and
packet identities are recorded in [[card:card-t-c]] status (not inferred here).

Remaining specialized enclosing compound/group/window/multiple-recursive owners
remain separate. Ordinary enclosing consumer assembly has subsequently migrated
to resolved SELECT/coroutine ownership; see [successor evidence](cf04-enclosing-consumer.md).
Retained/literal/derived/group/window/compound consumers, expression-owned WITH
and correlated-IN lifecycle remain original T/C/D obligations. No generic
multi-source recursive admission, universal scheduling/cancellation or runtime
resource parity is asserted. Independent assessment/adoption is separate.
