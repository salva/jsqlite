# Ordinary ordered physical EXISTS owner

Base: 39e715d08071ed931da919ec91460cb2473c5853. This is a bounded author
migration, not whole-engine or release qualification. Original structural RED and
command captures are retained in [[card:card-t-c]] accepted status857.

## Dispatch and first divergence

Ordinary unordered EXISTS already reached compileWideSubquery. One-column
ordered physical EXISTS instead fell through the ordered Mem-only dispatch and
built private local cursors, Once, false, normalized LIMIT/OFFSET/capacity and
exit patches before calling compileInnerTableSelect. This duplicated preparation
ownership even where example results agreed. The new precisely partitioned route
uses the existing shared owner, without a new evaluator or cache.

Pinned expr.c3880–3968 CodeSubselect guards uncorrelated execution, initializes
Integer0, normalizes LIMIT to one or X<>0 with OFFSET retained, calls SELECT and
returns on generation error before closing Once. compileWideSubquery retains
those owners and linked childBinding aggregateOutput/positionedSources; physical
SELECT owns WHERE positioning and first accepted row. select.c1166ff applies
OFFSET before SRT_Exists1412ff writes Integer1 and normalized LIMIT terminates.
Empty/rejected input and zero limits retain initialized false. No catch/retry or
resource-lifecycle substitution is introduced.

Native-first controls exposed a behavioral divergence along that chain:
`SELECT o.a,EXISTS(SELECT abs(-9223372036854775808) FROM rhs r
ORDER BY abs(-9223372036854775808)) FROM outer_rows o ORDER BY o.a`.
Pinned native returns INTEGER1 for every outer row; TS raised integer overflow.
The producer suppressed EList but still compiled/evaluated order keys. Pinned
select.c7637–7653 tag-select-0100 drops superfluous ORDER BY for IgnorableDistinct
(SRT_Exists), before SELECT preparation; sqliteInt.h3733–3747 defines this
contract. Physical SELECT now suppresses orderTerms for Exists, not only one SQL
shape. Mem/IN ordering is unchanged. The linked resolved tree remains intact.

A grouped saved-output ordered EXISTS control additionally reached a private
aggregate callback admission guard and failed prepare, while native returned
false after OFFSET1. That caller now delegates this same nonaggregate physical
ordered chain to the ordinary emitter, preserving finalized/saved outer bindings.
Its other finite guards remain. This is an evidenced affected-caller correction,
not a rewrite of aggregate production.

## Controls and boundaries

aggregate-exists-owner.test.mjs preserves both failures plus correlation, Once,
empty/reject/NULL, zero/negative/nonzero LIMIT and OFFSET beyond end/negative,
joined physical, retained saved parent, nested scalar and grouped outputs,
NOCASE and error-bearing order aliases. Native executes first on identical tiny
independently authored database bytes/SQL across UTF8/UTF16le/UTF16be. Public TS
compares typed rows, five metadata fields and twice/reset. New bound controls use
identical SQL/int64 sequences with native same-statement reset/clear/rebind;
older equivalent-literal controls retain their limited provenance. Source routing
assertion is structural evidence, not runtime branch coverage.

Baseline first eight controls:75 tests,69 pass,6 fail (overflow and admission
failure across three encodings). First repair compiler and78/78 passed. Final
combined totals and exact commit/export identities are recorded in card status.

Factory caller map at base:884 window filter,1753 finalized window,3813 retained
saved row,4366 compound arm,4511 positioned row,4781 physical/join binding,7871
argument,7940 module,8409 compound arm,8462 physical scalar,9305 aggregate delegate.
These are binding/dispatch references, not coverage or ownership transfer.
No globally dead residual preparation was removed: DISTINCT/source-free/derived/
compound paths remain live. Wider scalar/retained/window/recursive/WITH/manual
relocation migrations, missing historical-IN input and root qualification remain
open. No refused corpus reconstruction, root adoption or resource cleanup.
