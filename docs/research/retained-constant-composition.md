# Retained constant SELECT composition — bounded G23 repair

Base: G23 commit `38aa53d7ea8aabdd22b1e5550ac3e3ca1a5867bb`, tree
`2fbb3e2f11564e60126f3a714324ba451319483a`. Author evidence only.

## Source ownership and displaced path

`compileCteDerivedSources` now selects `compileResolvedTableProducer` before manual
projection, ON/WHERE and ORDER admissions when all FROM occurrences are explicitly
MATERIALIZED represented noncompound producers (source-free SELECT/VALUES or one
physical source, no nested derived/CTE/window child), with a nongrouped/nonwindow,
noncompound, non-DISTINCT outer SELECT. Child aggregate/group production retains
its existing owner. Other shapes retain their existing admission boundaries.

| Pinned owner | Live TypeScript route |
|---|---|
| select.c:8053–8140 CteUse/fill/OpenDup | compileResolvedTableProducer shared materializations map; callable Once fill, separate OpenDup reader per occurrence |
| sqlite3Select child destination | compileChild uses compileScalarSelect for source-free children, existing table/aggregate producers otherwise |
| expr.c:364,424ff affinity/collation | transientSourceTable + expanded linked descriptor -> ordinary expression lowering |
| wherecode.c:1538,2781 / where.c:7677ff | compileInnerTableSelect existing WhereLevel match/NullRow completion |
| select.c pushOntoSorter/selectInnerLoop/generateSortTail | existing shared createSelectDelivery candidate collection versus final drain budget |

For the enrolled slice the old spelling-based direct projection, BINARY ON/WHERE,
manual ephemeral nested iteration, BINARY sort and pre-sort LIMIT decisions are no
longer executed. They are not deleted globally: compound/window fallback consumers
still depend on them and are outside this bounded replacement. No new comparator,
LEFT engine, evaluator, sort algorithm or algorithm substitution was introduced.
MATERIALIZED CTE results retain their pruning fence. Repeated use identity keys the
fill; OpenDup is installed only after invoking that fill and has separate positioning.

## Native-first evidence and reproduction

`retained-constant-composition.json` contains 17 whole SQL witnesses with pinned
native typed rows and all five metadata fields. Original eight comprise seven G23
wrong-successful witnesses and unlimited-order control; extras cover empty and
multiple LEFT matches, ON false versus WHERE, inherited RTRIM, repeated aliases,
descending/ties, negative limit/offset and LIMIT0 skipped fill error.
The JSON is small authored fixture data, not a compatibility percentage.

Native library: SQLite3.53.4 SourceID from reference manifest, W fresh consumed .so
SHA256 `0d9bd04d435fc9eb0e382e0365e8a1cd944c704d835de681ed9bd18b802c0223`.
Task-local ctypes runner validates runtime version/SourceID, COLUMN_METADATA and
MATH_FUNCTIONS and rejects OMIT_JSON/UTF16/FLOATING_POINT/AUTORESET. Native and public
fixtures use committed subquery databases in all three encodings, two reset cycles.
Raw captures/runner/profile and exact original red inputs remain under
`/work/jsqlite2/.saivage/work/cards/card-t-c/g23-a1-a6-red/`.
This library has earlier independent CF03 qualification, not a fresh build here.

Focused verification on the repaired source:

```
timeout 100s node --experimental-strip-types --test \
 test/conformance/retained-constant-composition.test.mjs \
 test/conformance/materialized-cte-filter-containment.test.mjs \
 test/conformance/materialized-cte-linked-consumer.test.mjs \
 test/conformance/cte-expression-compound.test.mjs \
 test/conformance/select-vdbe-owner-boundary.test.mjs
# 33/33 pass (proc-376c47ae1d73)
timeout 100s node /work/jsqlite2/.saivage/work/cards/card-t-c/beta8-c1-tooling/node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
# exit0 in same set -e command
```

New test consumes native expectations through public API in all encodings, checks
17 cases, metadata, typed rows and reset; also uses existing instrumented real-fill
cancellation helper for source-free fill with ORDER/LIMIT, verifies positive held
live state, refund, sticky cancel/reset and rebind. Existing linked test retains
physical-fill cancellation/resource/error controls. Instrumentation forces yield;
this is not natural timing or exhaustive resource-fault equivalence.

First focused regression attempt found three stale temporary-unsupported assertions
for repeated aggregate readers WHERE: admission now succeeds correctly. Test's
assert.throws leaked its newly published statement and close masked that assertion.
Changed only that assertion to executed empty-row control with finalize; original
window/set temporary guards remain. Original reproducer passed before that update.
No full suite, browser, package, release, independent fidelity approval, error-reset
native parity or complete retained SELECT composition is claimed. See current card
status for delivery hashes and remaining parent review obligations.
