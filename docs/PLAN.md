# JSQLite2 Translation Roadmap

Status: owner-directed initial sequence; the project Planner owns concrete
decomposition and evidence-based updates. [SPEC.md](SPEC.md) is the product
contract. This plan does not authorize expanding its read-only exclusions.
Stage 0, the **NONFUNCTIONAL contract work of Stage 1**, and the bounded Stage 2
native-oracle/fixture/harness milestone are complete. Stage 2 evidence is limited
to the exact 38 upstream IDs plus 9 no-credit companions in the machine manifest;
the TS harness invokes the singular public adapter. Stage 3 has progressed beyond the original first-SELECT tranche: the current
engine includes represented joins, compounds, aggregates, subqueries/views,
ordinary/recursive CTEs, windows, ordinary/math/date-time/JSON functions and
selected WHERE/index routes. Accepted bounded t/s and prior r/o/k outcomes are
retained; these do not establish complete SQLite compatibility or all cross-feature
compositions. Current admission and ownership are in [api.md](api.md),
[TRANSLATION.md](TRANSLATION.md) and [SQLITE_SOURCE_MAP.md](SQLITE_SOURCE_MAP.md).
The original first-SELECT checkpoint is historical evidence, preserved in
[card-u history](research/card-u-history/README.md), not a current ceiling.
Remaining progressive read-only work continues under SPEC; this bounded docs
handoff is not an architecture reopening or whole-project completion gate.
The root Planner directs goals and sequencing, not an exhaustive leaf-task
inventory.


## Current validation policy (owner update)

**Match development checks to the change.** Cite existing results by reference
for the portions whose relevant inputs and acceptance criteria still match.
Check the actual delta and affected dependencies (including callers, fixtures,
oracle/profile, and build or artifact inputs as applicable). Run focused checks
for changed behavior, unresolved gaps in the assigned scope, or uncertain
applicability; for docs-only changes, check the text, references and affected
contracts rather than rerunning unrelated suites. Record what was checked, what
is carried and why, and what remains failed, unrun or unresolved. Carried results
are not fresh runs or additional coverage.

This does not replace required fresh checks or independent pre-landing judgment
of the exact private candidate on its integration base. Follow the delivery
sequence below: the original owner lands the independently verified delta by
guarded expected-tip fast-forward and verifies the landed tip separately. All
final qualification and acceptance gates, including
R1–R7 and actual installed-artifact checks, still apply. Readiness is not
publication authority.

For subsequent validation runs, performance is not an acceptance objective for
this stage. Execute test files serially with a 100-second (100000ms) per-file
watchdog, batches of at most80 files, and an independent600-second batch ceiling.
These supersede earlier current60-second wording below; historical60-second
failures remain failures on their original inputs. Explicit outer process limits
must allow100 seconds plus termination grace, not silently enforce60 seconds.
Partition long RIGHT/FULL nullable-OR cases by database encoding, preserving each
original400×400 fixture, SQL/native expectations, storage classes, all five
metadata fields, two executions/reset and finalize/database/server cleanup plus
all correctness/resource assertions. Preserve UTF-8/UTF-16le/UTF-16be coverage.
This is test orchestration, not an API timeout, performance promise or permission
to weaken actual cancellation/deadline/resource guarantees. No SPEC change.

## Current finite JSQLite 1.0 delivery

Deliver the owner-adopted boundary in [SPEC](SPEC.md#adopted-jsqlite-10-release-boundary)
and the [release ledger/support matrix](RELEASE-1.0.md). Do not restart accepted
bounded work or turn historical beta sequencing into another terminal gate.

**Checkout priority and delivery.** Use the original `project:///jsqlite-integration`
`refs/heads/integration` as the sole integration path. Read its exact tip and
work in a private clone; a private replay, carrier or alternate checkout is not
another integration line. The original semantic owner delivers the independently
verified delta by guarded expected-tip fast-forward in the original checkout.
Verify the landed tip separately; if the expected tip or required access is
unavailable, reconcile or report the exact conflict rather than rerouting or
repeating an uncertain operation. The Planner sequences work; existing owners
make ordinary engineering decisions autonomously without routine owner sign-off.
Independent verification, actual dependency and safety gates, explicit owner
scope decisions and operator-controlled publication remain distinct.

**Keep delivery linear, including docs-only changes.** When a candidate is
selected for verification and expected-tip delivery, keep its integration parent
stable until it lands or the Planner explicitly defers it. Queue independent
plan, ledger and documentation updates behind that delivery, then refresh them
against the newly accepted tip. If a docs-only change is a prerequisite for the
candidate, land it before selecting the candidate's verification base. Work on
one actionable item at a time, including private preparation. Finish partially
completed work first through its original owner. Resolve real prerequisites and
verify delivery or acceptance; retire work only with evidence of supersession. If
it cannot advance, record the exact blocker, responsible owner and resume
condition before selecting another item. Keep unrelated work queued. If a concrete
priority requires changing the order, state the reason and recheck only the affected
overlap and evidence before delivery.

1. Existing semantic owners reconcile/correct the finite submitted A1–A21,
   CF01–CF06, algorithm/ownership inventory and owner-adopted
   [frozen SQLF packet](research/sqlf-intake.md). Triage/reduce SQLF candidates
   in bounded semantic-owner slices against current integrated source and the
   qualified pinned oracle; fix confirmed applicable defects before1.0 and
   retain explicit non-defect dispositions. No campaign restart or all-corpus
   research prerequisite. Preserve qualifications, failures
   and candidate identities. Guards are interim, not closure of applicable issues.
   The [November source-fidelity findings](RELEASE-1.0.md#november-source-fidelity-findings)
   enroll existing-owner repair obligations before 1.0, including evidenced
   deviations found incidentally in older code. A recent-fix audit is an entry
   point, not an exclusion boundary; historical observations retain their
   attribution and require candidate-bound closure.
   Record bounded corrections and applicable independent evidence in the ledger.
2. **Before freezing 1.0, separate SELECT bytecode generation from VM execution.**
   The bounded [grouped `ORDER BY` correction](RELEASE-1.0.md#landed-grouped-order-correction)
   has landed and passed independent L Review16; this removes the sequencing
   prerequisite, not the extraction obligation. Have the SELECT/VDBE owner
   extract behavior-preserving slices along pinned SQLite's `select.c`/`vdbe.c`
   boundary. Build on `select-compiler.ts` and `select-program.ts`; leave dispatch
   and execution state in `vdbe.ts`. Put shared instruction/program contracts in
   a neutral module where needed to avoid compiler/VM import cycles. Move
   substantial SELECT emission out of `vdbe.ts`, not just its entry points, so a
   contributor or LLM can locate and read a coherent compiler slice without
   searching unrelated VM code. Use upstream ownership rather than a line-count
   quota. Update the translation guide and source map with the resulting entry
   points. Check each extraction with type/build, focused affected conformance
   tests and existing bytecode assertions; reuse applicable evidence and keep
   semantic fixes separate from the moves. The Planner sequences decomposition;
   delivery follows checkout priority above. Final installed R1–R7 qualification
   is unchanged.
3. Freeze structural support rows, small/larger catalog/report/inspection cases,
   typed expectations, app budgets and source/artifact identities. W/V and subsystem
   owners supply R1–R7 evidence with explicit reuse/applicability accounting.
4. Validate the combined candidate and actual installed artifact, including real
   Chromium/Fetch, lifecycle/control and native semantic seams. Independent
   acceptance and root readiness identify exact scope/residuals; publication remains
   separately controlled. Broad read-only translation continues after 1.0.

G26 is accepted bounded integration, **not** a 1.0 pass. G24 A1/A6 and independently
reviewed G25 A7 are incorporated; this does not adopt the earlier separate author
window output or close the SQLF packet. Exact identities, current applicability
gaps and outstanding obligations are in the ledger and linked intake evidence.

The owner additionally requires the bounded post-merge cleanup assessment in the
[release acceptance row](RELEASE-1.0.md#mandatory-post-merge-assessment).
The assessment was scheduled **after the settled current SQLF-0006 tranche**;
it extends, not replaces, existing submitted-issue, semantic-ownership and R1–R7
obligations. G64's two-helper KEEP decision does not satisfy this requirement.

The main assessment owner is G. [Root review42](record:///review.md?card=project&v=42)
accepts the mandatory assessment phase as **SATISFIED within its frozen scope**,
closing prior R-3 through G78–80 and retained G72–77 evidence. Stage-1 metadata
and later G80 WORK-content evidence are distinct, as linked in the release row;
neither authorizes cleanup action. Protected/unresolved holds remain conditional
on future selected actions, not another assessment-completion gate.
Bounded non-atomic nofollow metadata assessment permits ordinary root builtin-Git
implicit administrative/configuration reads, without all-writer/ancestor/routing
attestation or the removed confirmation flag. Observed drift, inaccessible or
excluded members remain specific holds while independent rows continue.
Complete finite ledgers may contain protected/uninspected or specifically
unresolved dispositions and next decisions; no zero-dirty or removal quota.
T101 child-DONE accounting and metadata equality are not proof of inactivity.
All targets remain retained; no bytes removed, lossless recovery or all-target
safety is certified. `dist` stays retained; cancelled GC preview stays cancelled.
This amendment authorizes no cleanup mutation, service controls or new runtime
validation tranche; later exact approvals and recovery remain required. The
separate T101 handoff may resume through existing owners; R1–R7, submitted SQLF
and workload requirements remain unchanged.

<a id="functional-first-beta-view"></a>
## Continuing functional prioritization

This is a development prioritization view, **not publication or a compatibility
certificate**. The owner's four categories separate functional priority from
required foundations and optimization:

1. **Common functional gaps:** frequently needed unrepresented read-only SQL and
   compositions, including common schema/expression/SELECT consumers. Temporary
   unsupported is backlog, not a product exclusion.
2. **Required performance/safety foundations:** source-owned storage and VM
   semantics, bounded memory/work, cancellation/responsiveness, cleanup and
   algorithmic foundations needed for safe usable execution. Required storage/VM
   fidelity is not optional optimization or waived by matching sample rows.
3. **Deferred optimization-only work:** additional plan/cost choices and fast
   paths where the represented semantic route already works safely. Broader
   planner/STAT4/vector strategy coverage belongs here only when genuinely an
   optimization, not when needed for semantics or the required foundations.
4. **Rare functional breadth:** less common in-scope SQL forms and compositions,
   broader semantic walkers and other uncommon read-only consumers. These remain
   functional obligations under SPEC, not permanent exclusions.

Represented committed functionality (including bounded generated/STRICT/vector/
WITHOUT ROWID consumers) and revision-specific installed/browser/native evidence
are separate context, not substitutes for these four work categories. Admission
remains semantic and composition-specific; local beta is not registry publication,
all-browser certification or whole-product completion. [Correction provenance](research/card-u-rule-correction/README.md)
retains the superseded category wording without making it current authority.

Current contracts are in [api.md](api.md) and [TRANSLATION.md](TRANSLATION.md).
Exact historical candidate identities and peer proposals are preserved in
[reconciliation evidence](research/card-u-reconciliation/README.md), not promoted
from dirty working bytes. Root owns subsequent roadmap and delivery decisions.

## Historical local package delivery

The earlier bounded browser ESM/declaration distributable was local **alpha.6**, tested
source `a572862f74876f8c29a7ab4697cfb5e9fc842840`, not current HEAD or an
evidence-only successor. [Package identity, acquisition and finite acceptance](research/card-v-a-alpha-six.md)
and the [current quickstart](../README.md#private-local-alpha) distinguish the
immutable artifact's historical README limitation from mutable guidance.
Immediate public alpha.6 publication is **WITHDRAWN/DEFERRED**, not completed;
historical public alpha.5 remains unchanged. This finite local acceptance is not
beta, all-browser certification, full SQLite compatibility or project completion.

## Stage 0: Pin And Orient

Use the verified latest-stable SQLite 3.53.4 full source/test archive selected by
the [reference manifest](../reference/sqlite/manifest.json). Verify the pin and
extract it into a non-runtime reference directory. Begin a small
`docs/SQLITE_SOURCE_MAP.md` linking the API and first subsystem work to upstream
files/routines and tests. Do not make exhaustive corpus classification or a large
approval matrix a prerequisite for the next stage.

Exit: reproducible source identity, usable upstream source/tests, and enough
source orientation to design the public API.

## Stage 1: C-Mapped TypeScript API

First define the read-only SQLite C API equivalent in JS/TS-friendly form.
Document connection and statement handles, open/close, prepare/step/finalize/reset,
binding/clearing, column access and metadata, storage classes, result/error codes,
limits, async acquisition/execution, cancellation, and value ownership. Preserve
64-bit integers, NULL, blobs, ordered columns, and lifecycle semantics. Query
convenience helpers are optional and subordinate to this core.

Exit: `docs/api.md`, TypeScript public declarations or minimal nonfunctional
scaffolding, representative usage examples, and API/type-test expectations
mapped to relevant upstream C routines. No database engine implementation is
needed to finish this stage. Resolve the main contract choices before proceeding;
later evidence may refine the API with matching caller/test updates.
Use the bounded Stage 1 design questions in [TRANSLATION.md](TRANSLATION.md).
Choose internal representations before their actual first consumer needs them,
not every engine structure before any implementation.

## Stage 2: Upstream Tests Before Engine Code

Establish a development-only native SQLite oracle pinned to the same source ID,
fixture generation, and JS/TS test-harness adapters for relevant upstream
Tcl/C/SQL assertions. Native compilation and fixture writes are allowed here,
never as a backend for the shipped runtime.
Document this future oracle in `docs/oracle.md` and actual test evidence in
`docs/CONFORMANCE.md`. Its build profile must record relevant options and support
the specified scope, including math, JSON, and required column metadata; a
convenient default native build must not silently narrow compatibility.

Translate a meaningful first tranche of upstream tests covering the API lifecycle,
binding/value/metadata expectations, and representative file/read-only behavior.
Preserve case IDs, assertion meaning, setup, and expected outcomes. Use the native
oracle to verify the harness and fixtures, including representative UTF-8,
UTF-16le, and UTF-16be databases. Record truthful failing/unimplemented TS cases;
mock success and rewritten expectations are not conformance evidence.

Exit: reproducible oracle identity/build instructions, executable JS/TS harness,
first faithful test tranche, verified reference outcomes, and an explicit
remaining backlog. Do not wait for the whole SQLite suite to be translated.

## Stage 3: Progressive Translation Slices

For each bounded slice: identify upstream routines and dependencies, translate
its relevant tests first, translate the corresponding C structures/algorithms
into TypeScript, and make those tests pass against actual TS execution. Record
exact commands/results and short reasons for necessary language adaptations.
Each child brief should name relevant guide sections and upstream routines, with
needed representation decisions made before their consuming implementation.

Start with source-informed file/storage and schema foundations, then expand
tokenizer/parser, values and expression semantics, name resolution, planner/VDBE,
and SQL breadth in dependency order. A slice may introduce internal scaffolding,
but do not replace upstream algorithms with a new SQLite-like engine or require
unrelated corpus work before delivering bounded tested behavior.

Exit per slice: actual translated implementation, faithful passing tests,
source/test map updates, and explicit unsupported cases. Expand the upstream-test
ports continuously alongside the code; a narrow green slice is not whole-project
acceptance.

## Stage 4: Expand And Validate

Grow coverage toward the complete read-only scope: joins, subqueries, compounds,
CTEs, aggregates, windows, views, functions, collations, index-aware behavior,
error cases, and malformed/resource-limited inputs. Keep regression tests and
browser E2E running through real Fetch-loaded databases. Deliver browser-safe
ESM packaging, public type tests, the small demo, and the remaining specification
documentation as functionality becomes real.

Exit: demonstrated broad read-only coverage, truthful known gaps/exclusions, and
reproducible conformance/browser evidence. Define a denominator whenever claiming
a numerical compatibility percentage; the approximately 99% aspiration is not a
numerical acceptance gate and does not justify invented completion.

At meaningful milestones, recheck the official stable release. Adopt any new
baseline deliberately with source, tests, and oracle updated together, not through
silent floating downloads. Keep stages practical: API first, an initial test
pipeline second, then repeated tests-before-translation cycles.

## G56 original-layer provenance

[Preserved original-input evidence](research/merge-provenance/g56-doc-layers.md) retains superseded staged and working intent. Historical sequences and predictions are not competing current requirements or new compatibility credit. Root staged-intent adoption/disposal remains owner-controlled.
