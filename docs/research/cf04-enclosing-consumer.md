# CF04 enclosing consumer ownership repair

Base: 9ae80b6fca43fc572a4c04017c7809e3ef8bd6bc (C833). Author evidence,
not independent approval or root adoption. Original D307 source finding is retained
in its accepted record; the original step witness remains in recursive-current.

## Source/control correction

Pinned select.c generateWithRecursiveQuery2700–2828 owns body Queue/Current,
body OFFSET/count and recursive SELECT→Queue. The enclosing SELECT is a different
owner. select.c8053–8074 tag-select-0482 installs a coroutine source and compiles
that source into SRT_Coroutine before the enclosing WHERE/EList/sort/LIMIT.
wherecode.c Case6 still forbids physical Current rewind/advance.

compileRecursiveCteSelect now delegates non-producer calls to
compileRecursiveConsumer before emitting body code. That consumer shares one
prepareRecursiveSource plan/transient schema with its queue producer, reserves
resolved cursor identities, emits the existing coroutine protocol, and passes
that source carrier to compileResolvedTableProducer. The latter already handles
literal retained children and delegates WHERE/EList/DISTINCT/ORDER/LIMIT to
compileInnerTableSelect. No private bindOutput, joinedDerived projection assembly,
consumer limit counters or manual EList evaluator survives in the queue owner.
The producer now delivers Current directly to its destination, not outer EList.

First/next: existing InitCoroutine skips producer definition; parent source init
and Yield enter/resume Queue. Each shift produces one body row; predicate rejection
continues via the parent's next Yield, not a physical Current Next. Empty Queue
reaches EndCoroutine and the enclosing Yield's exit. Body OFFSET skips output but
still runs recursive step; body count terminates Queue. Outer filtering/sort/count
are computed by the existing SELECT owner independently. Sort blocks before
output when necessary; LIMIT0 skips producer execution. Current step still uses
positionedRows/resolved scalar lowering and Queue/history/priority destinations.

vdbe.c1174–1244 InitCoroutine/Yield/EndCoroutine and vdbeaux.c's coroutine
construction remain the execution/construction contracts. This repair emits their
existing TS opcodes; it changes no VM PC/register/budget/suspension/reset cleanup.
No finished Program copying, forced materialization or new evaluator is added.

Specialized aggregate/group/window/compound/multiple-recursive owners remain
separate and explicitly admitted or refused; this does not remove their guards
or certify arbitrary recursive joins. Physical joins already use their retained
owner. WHERE planning stays root/S-owned.

## Tests-before-implementation and final checks

Expanded recursive-current first reproduced prepare refusal in all encodings on
the unchanged9ae80 runtime (D proc-b2b2e31f5549); pinned native executed first.
After repair proc-5c9c44c9023b typegate and expanded3/3 passed. Final additional
priority/empty/zero-limit controls and shared-plan identity are included in
proc-68e7c543b4ee: actual TS5.9.3 typegate and68/68 tests, zero failures/cancellations.
Twenty SQL per encoding compare typed initial/reset rows and five metadata fields
with freshly executed pinned native. Original twelve cases remain unmodified;
eight added cases exercise enclosing predicate/correlated projection, ordering,
DISTINCT, body/outer limits, empty seed, predicate false, LIMIT0 and literal join.
Public binding/errors and general lifecycle controls are not native bind/error
text/private scheduling parity. Exact commands/input hashes/packet are in D status.

Remaining chain: specialized consumers, expression-owned WITH, correlated-IN,
R63 and compiler/VM ownership cleanup. No whole-engine/release claim.

## C composition evidence

C authenticated clean9ae80's full5715 tracked membership/bytes, D's increment
SHA a910fce50e90bdbe5451ee6c67d0dad003112ef45c988e438b04202b346633c9,
and the admitted132-file TS5.9.3 compiler before invocation. Tests alone
reproduced native success/public prepare refusal in all three encodings
(proc-7a5dcc311549). C then composed the increment: all seven D postimages
and5709 unaffected tracked files matched exactly before fresh verification.
proc-a59ac1b13858 passed the actual typegate and eight-file68-test batch,
including fresh20SQL×3 native-first typed rows/five metadata/initial-reset.
This is C author/composition evidence, not independent combined acceptance:
C authored the positioned step and D authored this enclosing successor.
True nonauthor assessment through T/G remains required. Exact candidate and
cumulative10728 export identities are in C's status and delivery packet.
