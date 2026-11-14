# G30 WhereLevel emission reconciliation

This is observer maintenance for G30 `2032b887bc1749388940e40a4059aa8d8b621baa`,
not a runtime repair or reversal of the independently accepted MANUAL-HEX change.
The full-program equality boundary is unchanged. The original beta8 representation
acceptance remains revision-bound; it did not prohibit later source-faithful
literal lowering.

## Source decision and exhaustive delta rule

Pinned SQLite 3.53.4 `expr.c:4330 codeInteger` applies negFlag **before** Integer /
Int64 emission. Its rc3 positive overflow, rc2 overflow and negative minimum branch
chooses codeReal or a hex preparation error. `sqlite3ExprCodeTarget` TK_INTEGER,
TK_FLOAT and TK_UMINUS (5273) select codeInteger/codeReal for direct literals;
nonliteral minus emits subtraction from zero. TS `expressionFromReduction` consumes
an innermost integer minus before `compileExpressionTree` emits the typed literal;
legacy token lowering uses the same helper. REAL literal/nonliteral unary paths
are not changed by this observer patch. No algorithm substitution is introduced.

`migrate-where-level-g30.py` derives the new baseline from the OLD baseline, not
from current compiler output, then asserts exhaustive equality with a separately
captured current program before writing. It recognizes exactly the old right
barrier's positive1 r9, zero r11, Subtract r11/r9→r10. Replacing these by Integer−1
r9 removes two ops and two allocations. Subsequent register operands12..16 become
10..14, and old negative-result r10 becomes9. Cursors, counts, constants, flags,
collations and all other operands remain unchanged. Addresses at/after old13
shift by−2. The two IfPos→Return and Gosub→body control-target records shift both
index and target by−2. Registers17→15, ops54→52.

The serializer uses one global seen Map across all nine witnesses. The removed
two op objects reduce later object IDs by two; bigint wrappers are produced by
the replacer and are not themselves added to seen. Therefore multislot-IN,
selected-prefix, selected-borrow and two-filter-borrow change ONLY $ref labels
(from202 onward,−2). Their target objects, sharing topology, registers and ops are
unchanged. Reordered-inner, left-barrier, prefix and auto-bloom are byte-identical.
These rules account for every changed field; unexpected deltas abort migration.

## Control ownership comparison

Pinned `whereInt.h:WhereLevel` separates selected pWLoop/iFrom, LEFT match state,
IN continuation and pRJ. `wherecode.c:filterPullDown`1391–1437 temporarily replaces
addrBrk with initiating addrNxt, consumes regFilter, then restores addrBrk.
TS levels retain these selected owners; later Filter exits borrow the initiating
exit only while emitted, then seek exits retain their own continuation. The two
filter witness still asserts both Filters precede seeks, share the borrowed exit,
and the second seek restores a distinct exit. No changes to those operands occur.
`where.c:sqlite3WhereEnd`7534ff resolves/replaces RIGHT continuation before Return;
TS right-barrier preserves BeginSubrtn/Return register5, match cursor33/key3,
matched and unmatched entry and LEFT null-row state6/7. Only instruction addresses
and later temporary registers move. LEFT NullRow and RIGHT unmatched drainage
are not replaced by a generic exit. IN-before-prefix restart and reverse normal
unwind versus forward RIGHT drain remain unchanged, as the exact other witnesses
prove. No runtime topology repair or SQL-specific workaround is needed.

The observer now injects faults into its same equality boundary for a Gosub target,
register allocation, Binary destination, shared physical object reference and
borrowed Filter exit. Each must be rejected; no normalization is added to runtime
comparison. Capture still refuses overwrite and is not itself acceptance.

## Finite evidence

Author commands, actual failures, capture/oracle identities, exact delivery commit
and export hashes are in [[card:card-s-b-a-a-b-a-a-a]] status. Fresh native signedhex
59SQL×3enc compares byte-identically to retained capture before public typed/five
metadata/reset/error checks. Fresh ordinary WHERE native/public69 and coroutine
lifecycle supplement all nine full programs. These are finite author evidence,
not nonauthor acceptance, whole-goal verification or a compatibility percentage.
