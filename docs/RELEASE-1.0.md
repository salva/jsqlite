# JSQLite 1.0 release ledger and structural support draft

Source-era prerequisite note (O16/c48 F3): correlated expression-child VALUES
retains per-row linked NameContext identity through existing destinations, with
scalar rightmost-EList metadata ownership. [Original author evidence](research/linked-values.md).
The original author-checkout and pending-O wording records that stage, not a new
pending gate for G35 MANUAL-VECTOR, accepted by
[root review20](record:///review.md?card=project&v=20). This bounded acceptance
does not close A2/A3/A11 families, A10, grouped SQLF or whole-product release gates.

**State: OPEN — documentation handoff, not release acceptance.** This is the
finite release worklist for the owner-adopted contract, not an executable support
change, a new audit, or a claim the existing implementation passes. Root freezes
and completes the actual candidate ledger through existing owners. No publication
is authorized. Current policy is in [SPEC](SPEC.md#adopted-jsqlite-10-release-boundary).

## Current disposition at `4d27f199`

**JSQLite 1.0 is NOT READY.** This update applies to T329 integration
`4d27f19930ab64d7bd0bd1a638d4c64939388a63` (tree
`8493a19617fd295cf9f40b3e44a0d8a6b0b870b1`), using
[Root514](record:///status.md?card=project&v=514),
[Root516](record:///status.md?card=project&v=516),
[Root517](record:///status.md?card=project&v=517) and
[T329](record:///status.md?card=card-t&v=329). The U75 crosswalk below is
preserved as historical evidence, including its 16-group count, original
findings and A1–A21/secondary mappings. Use this update for current dispositions;
other entries retain their stated scope.

**14 remaining groups, numbered #3–16 without renumbering:** one evidenced
discrepancy, nine source/ownership obligations, and four verification or custody
obligations. Count by primary owner action, not as a census of runtime bugs.

| # | Class | Remaining obligation |
|---|---|---|
| 3 | Discrepancy | Secondary cleanup diagnostic: source/API gap, not a reproduced simultaneous fault or lost refund. |
| 4 | Ownership | SELECT compiler/VM boundary and publication, including substantial mapped SELECT extraction. |
| 5 | Ownership | Post-expansion widths: named CTE and distinct unordered ALL sites, with ordered companion. |
| 6 | Ownership | Compound ORDER, destinations and demand. Keep the ordered-ALL suspension timeout and masked tail. The separate right-nested panel was **57/60 on both S93 and T329** ([baseline](cardwork:///card-t-c/public/brief183-green.SXqYAn/base-right-nested.tap), [candidate](cardwork:///card-t-c/public/brief183-green.SXqYAn/committed-right-nested.test.mjs.tap)). Cases 58–60 returned from prepare instead of rejecting packed ordered `UNION ALL` in `IN`; subsequent reuse was unreached. On selection, T and the original packed IN/compound admission owner compare contract and source and retain prepare/reuse controls. Neither an established runtime defect nor support evidence; no waiver. |
| 7 | Ownership | Expression operands: remaining collation, affinity, materialization, error and other operand routes. |
| 8 | Ownership | CTE setup/STEP and retained WHERE, including recursive-compound supplemental scans. |
| 9 | Ownership | Linked scope, stored views and retained reuse, including retained-view supplemental failures. |
| 10 | Ownership | Window scheduling and consumers, including mixed/nested frames and cleanup. |
| 11 | Ownership | AggInfo input, GROUP and finalization, including retained-derived scalar/Exists callers. |
| 12 | Ownership | WHERE source fidelity and profile-specific access beyond the bounded #1 closure. |
| 13 | Verification | WR selected-path and storage contract: narrowed below, still open. |
| 14 | Verification | Parser, acquisition, bindings and resource controls. |
| 15 | Verification | Affected panels, fixtures and app applicability: retain the right-nested red and unreached reuse in #6 as the same finding, not another defect or passing coverage. Preserve E58 86/92, parser 98/106, supplemental 1/10 outside 779, and the historical panel/fixture limits below. |
| 16 | Custody | Refusals, partial unaccepted work and unknown effects remain with original owners; no replay, rerouting or adoption. W requires M; X remains exact A18 only. |

**Bounded closures (not counted above).**

- **#1 Ordinary joined IN-prefix contract/test.** Root516/517 accept S93
  `0aca90ca3a4956eabc7182b1068e78650d98c007`. Eight test/spec/doc paths, no
  runtime change. The forced `m_abc` path now requires ordered INTEGER
  `(2,3),(2,1)`, positional metadata and DONE/reset/finalize; TS seeks/probes
  2/2 vs NOT INDEXED 0/0 (residual 1/0). Distinct unproved forced partial
  still rejects with reuse; pinned SQLite 3.53.4 verifies typed cases across
  encodings, not measured native movement. No wider WHERE or WR credit.
- **#2 Unmatched RIGHT reader lifetime.** T329 and independent
  [AZ25](record:///status.md?card=card-t-az&v=25) settle the bounded ordinary
  scalar witness. The old `[4]` hid two legitimate root-4 acquisitions,
  matched and fresh drain, not wrong rows. Exact TS reader objects leave their
  slots before outer publication on both early Exists and OFFSET exhaustion;
  the RHS closes once, membership separately, and DONE clears the enclosing
  state. Independent omission of either release failed all six relevant cases
  at first publication. Landed focused 21/21 child cases across three encodings;
  497/497 neighbors carried, not repeated. Test/docs only; not native close
  timing, active abandonment, WR or the separate #6 red.

**#13 WR narrowed, not closed.** [T327](record:///status.md?card=card-t&v=327)
landed the permanent valid-image fresh RIGHT/OR numeric-hit test: both
projections, mapped two-column exact PK fetch, uncovered slot 3 on the payload
projection, distinct membership and NULL-prefix isolation (no hit, not a miss),
no prepare positioning, typed lifecycle and successful-cycle refunds.
[T328](record:///status.md?card=card-t&v=328) corrects the earlier public-only
payload NULL limit: the pinned [AZ23](record:///status.md?card=card-t-az&v=23)
capture includes payload NULL in all three encodings (18 successful cycles
across the controls); native reach is inferred, not measured I/O. Root514 accepts bounded TF3 declaration/layout and
[S91(1)](record:///status.md?card=card-s&v=91): legal pre-ALTER
short primary returns INTEGER 73 for the absent trailing slot, distinct from
stored NULL and unmatched LEFT NullRow (no canonical seek). Neither is full
combined storage or schema acceptance.

**S91(2) is locally blocked on evidence.** E59/D30/T328/S92 found no applicable
retained pinned same-image pair of a required-primary reader error after a
secondary hit versus a hit genuinely avoiding that primary read. Do not combine
success, direct-scan/secondary failures, pre-acquisition guard errors or work
rejection after a row into that witness. Resume via D/E and original S/T callers
for independent S-C/B/B-B judgment when paired image/SQL/binding provenance,
publication prefix, sticky step and saved error through reset versus direct
finalize, reader release, private refunds and reuse are available. No new fault
construction, dangling-miss inference or demonstrated runtime repair need.

**Separate accounts:** frozen selected access remains **24/30**. SQLF remains
**361 IDs / 351 OPEN** (350 for current adjudication and one partial), not a bug
count. **R1–R7 all OPEN**, separate from the 14. All applicable submitted and
secondary corrections, final installed workloads, real Chromium/Fetch, drift
and independent readiness remain required. No other closures, support promotion,
waivers, freeze or publication.

## Current issue crosswalk at `7b6ae679`

**JSQLite 1.0 is NOT READY.** This index applies to exact integration base
`7b6ae6795a2cc315ef8ccf3c3de59e54ba93f1d9` (tree
`5c4d04a8d686e82a72ed52e5199608b616b553a8`), using
[Root510](record:///status.md?card=project&v=510),
[Root509](record:///status.md?card=project&v=509) and their cited reviews. The
historical entries below retain their original scope, inputs and outcomes;
use this crosswalk for the current disposition where they describe an older hold.

**Provisional count: 16 remaining groups** (3 evidenced discrepancies, 9
source/ownership work groups, 4 verification or custody groups). A group is an
owner-facing handoff by shared seam, not an independent root cause, failed test,
card, submission, SQLF ID or release gate. Count each group once by its primary
remaining action; companion witnesses and cross-owner dependencies are not extra
counts. This is a count of the named obligations, not a census of runtime bugs.

| # | Class | Remaining group and evidence needed |
|---|---|---|
| 1 | Discrepancy | **Ordinary joined IN-prefix contract/test.** Newly confirmed on this base in [v44 §1](record:///status.md?card=card-s-c-b-b&v=44): the forced `m_abc` query emits `(2,3),(2,1)` with two seeks and two probes per encoding; the unindexed control returns the same rows with zero of both. The manifest and validator still say unsupported and the runtime assertion permits rejection. S-C/original IN owners must require the reached path on the authenticated input and retain separate genuine rejection controls. Not wrong rows, joined WR evidence or selected-access credit. The initial DONE-wrapper error was harness-only. |
| 2 | Discrepancy | **Unmatched RIGHT reader lifetime.** Carry the reached root-lifetime difference `[4,4]` vs `[4]` from [T320](record:///status.md?card=card-t&v=320) and [Root509](record:///status.md?card=project&v=509); T/S must settle applicability, acquisition, release and enclosing lifecycle. Distinct from the valid-image WR hit in #13; no wrong rows inferred. |
| 3 | Discrepancy | **Secondary cleanup diagnostic.** Retain the [source/API discrepancy](#open-secondary-cleanup-diagnostic-discrepancy-r1r4r7); proposed `cleanupErrors` is not shipped. Not a reproduced simultaneous fault or lost refund. H/H-B through the legitimate H→G prerequisite, H-D independently, B API and T callers still need exact admission and supported caller checks preserving primary identity and later independent releases. |
| 4 | Ownership | **SELECT compiler/VM boundary and publication.** T and original callers: substantial mapped emission extraction with VM dispatch/state retained; retire superseded dispatch/walkers/relocation, prove preselection decline vs terminal error and publication order. A3 classifier work has no bad-output witness; A5/TF2/C2 share a seam, not a proven polluted successful tape. ALG/OWN and Q6 require per-concern dispositions, not a size quota. |
| 5 | Ownership | **Post-expansion widths.** A9 and Q6/C1: N’s named-CTE site is distinct from J/T’s unordered ALL site (also ALL-02 unordered); retain the related ordered ALL companion and actual mismatch/error and left-arm metadata controls. Do not claim one fix settles both sites. |
| 6 | Ownership | **Compound ORDER, destinations and demand.** J/T/resolver: A10 qualified name vs position and empty-list ORDER identity/REF; CF03/CM retained/legacy Mem/Exists/table/derived/set/VALUES and mixed compound callers, route-specific eager vs merge rationale, ALL-01 preprojection OFFSET with exact Output/Yield witnesses. Keep ordered-ALL suspension timeout and masked tail as verification, not proven nontermination. |
| 7 | Ownership | **Expression operand ownership.** I/T: EXPR-01/02 list collation/materialization and error order, EXPR-03 nullable operand vs IS, EXPR-04 affinity/collation/vector CASE, wider factoring, clause diagnostics, MATCH and JSON pointer/aliases. [Root486](record:///status.md?card=project&v=486) narrows representative nullable operand and CASE paths; match original witnesses before closure. November ALL/EXPR execution outcomes are historical author reports with source corroboration, not a fresh run or new defect count. Singleton SELECT IN is not general list/NOT IN parity. |
| 8 | Ownership | **CTE setup/STEP and retained WHERE.** N/T: A1/A6 share implementation, not witnesses; CF01 broader retained WHERE, A4/CF04 setup does not settle recursive STEP/Queue/Current or enclosing consumers; CF02 bounded qualifier fix needs applicability. Preserve recursive-arm cases, including three supplemental scans (N-C); do not conflate with the named WITH fix or #5. |
| 9 | Ownership | **Linked scope, stored views, and retained reuse.** M/F, T/N/J: CF05 lexical consumers, scalar stored-star, local shadow, FROM classifier, repeated views, refill, derived star/default and remaining ordinary hidden-input admission. Keep six supplemental retained-view failures with M/T, not six established causes. W requires M; stored-view refusal and partial work remain untouched. |
| 10 | Ownership | **Window scheduling and consumers.** O/T: A2/A7/A11 bounded evidence, not mixed/nested frame/materialization, diagnostic and cleanup coverage. Keep the mixed Window prepare finding and b47 prerequisites. TF4 publication-facts design is withdrawn, not a new implementation task; source/scheduling disposition survives. |
| 11 | Ownership | **AggInfo input, GROUP and finalization.** T/L/R/M: CF06 source enrollment, broader linked lexical and retained-derived GROUP inside scalar/Exists, other positioned/metadata/module consumers and resource controls. Do not reopen the reviewed count, lexical or JSONB witnesses or infer broad aggregate parity. |
| 12 | Ownership | **WHERE source fidelity and access profiles.** S/H/T: TF1 WhereLevel ownership (not another observer suite), layout/KeyInfo, implication, collation/REAL, OR/IN/range and outer safety outside accepted cases. Keep native default no-STAT4 child costs `47/46` and roots `2/7` separate from loaded samples/native STAT4 `46/46` and root `2`; no profile transfer. #1 owns the specific ordinary joined-IN claim. |
| 13 | Verification | **WR selected-path and storage contract.** [B17](record:///status.md?card=card-s-c-b&v=17) supersedes positioning-only uncertainty in v44 §2 on valid images: mapped two-column exact PK fetch and uncovered slot 3 reached, both projections agree typed, NULL skips the hit (not a miss; payload NULL control public-only), native reach inferred from ops/results rather than measured I/O. Project→T→T-C: permanent numeric-hit, both projections, NULL isolation, separate membership, no prepare positioning and typed lifecycle/refund on the authenticated combined base. S/E via S-C to B/B-B: applicable short-record fallback, required-primary/off-path precedence and error cleanup, plus TF3 implicit-index declaration/layout applicability. No dangling-miss inference, new fault construction or demonstrated runtime repair need. |
| 14 | Verification | **Parser, acquisition, bindings and resource controls.** Original E/T/B/H/storage owners: preserve A8’s bounded production fix and original `40 vs 33`/fixture-union `18 != 11` accounting, not native metadata/finalize closure. Preserve parser/schema 494/8, not eight bugs. A12–A16 bounded Fetch/open/prepare/encoded-TEXT controls, A21 clarified binding contract (not a bypass): native length/replacement-error, wider lifecycle, parser/materializer bounds and final applicability still needed, not double-counted as #3. |
| 15 | Verification | **Affected panels, fixtures and app applicability.** T/I/J/N/S/O and W/V: preserve CTE 28/6 history separately from 28/31→31/31; historical 627/633, 978/984, E47 261/263 and focused 0/1, other masked/non-runs, selected IN, COMMON_CHECKPOINT_OUTPUT ×2, MULTI_OUTPUT ×2 (stopped before SQL), WIDE_COMPOUND and qualified seed42 (670 unrun). Match exact fixture/oracle/profile and fresh affected or unchanged-input evidence; no blanket pass. Earlier local packages, extracted ESM and browser-global VM do not qualify installed Chromium or final catalog/report/inspection. |
| 16 | Custody | **Refused and unknown effects.** Preserve M/AN and C1304 refusals and partial unaccepted work, Root176/Brief146/G88/P-1/T-AX unknown effects and original resource holds. Transport/descendant state is not a technical verdict. Resume only through authorized original owners on explicit disposition or evidence of applicable supersession; no probing, replay, rerouting or adoption. T319 is separately resolved by T320, not counted here. |

**A1–A21 coverage check.** Residuals are indexed above: A1/A6→8; A2/A7/A11→10;
A3/A5→4; A4→8; A8→14; A9→5; A10→6; A12/A13/A14/A15/A16/A21→14. A17 retains the exact
G43 generated-drift closure and original false success (fresh final drift is R7);
A18 retains the exact X qualification only, with candidate applicability, not
blanket GLOB closure; A19 calendar and A20 `pow`/`power` retain bounded accepted
witnesses, with no broader function or SQLF credit. A17–A20 are not additional
current defect groups. CF01/02/04→8, CF03→6, CF05→9, CF06→11; ALG/OWN and Q6 are
indexed by seam in #4–#12, TF1→12, TF2→4, TF3→13, TF4→10, CM→6. The submitted
inventory and November register remain the source of individual witness identities.

**What narrowed since U72 (new findings and bounded settlements).**

- Preserve the C1245 hidden-input red and C1261’s already settled explicit
  hidden `USING(json)` route. [Root488](record:///status.md?card=project&v=488)
  and [Root490](record:///status.md?card=project&v=490)
  cover represented compound LIMIT (TEXT `Z`, not `a`) and nested derived
  `p.id` binding (`1,1,NULL,1`), not wider ORDER/width/scope. [Root500](record:///status.md?card=project&v=500)
  covers bounded joined-body/view attachment and the G37 demand/estimate seam:
  equal empty output had hidden four producer entries; neither estimate nor guard
  alone sufficed. Combined correction is occurrence-specific, not campaign,
  neighbor or default-profile closure.
- [Root494](record:///status.md?card=project&v=494) and [Root496](record:///status.md?card=project&v=496):
  advanced-index observer corrections, selected expression ORDER/NULL partition
  and positioned expression supply have separate reviews. The represented
  terminal ALL subtype/demand case now produces TEXT `["[0]"]`, not `[[0]]`;
  earlier arms and true-sort controls distinguish recomputation and reload.
  This is not whole WHERE, deferred fault-order proof or increased 24/30 credit.
- [Root507](record:///status.md?card=project&v=507): T319’s interrupted delivery
  was verified by T320 (351/351), no replay. Unmatched LEFT `count(b.rowid)` now
  0 not 1; lexical `max(t.x)+d.v` now 19 not 18, with empty aggregate capture,
  original-slot ORDER, positioned GROUP, extrema/final-copy and refunds bounded
  by the reviews. NOT INDEXED misuse was absent on that baseline; newly isolated
  ignored forced INDEXED BY access was repaired separately. JSONB callback subtype
  repaired all 21 observed divergences (landed 45/45, extended 18/18); populated
  `(0,74)`, no-step `(74,74)`, inverse-emptied array still 0. None establishes
  general aggregate parity. WhereLevel observer change was not a SQL repair or
  execution of the then-unloadable analysis.
- [Root509](record:///status.md?card=project&v=509): actual ordinal splice,
  live retained estimates, DESC NULLS FIRST reverse/order and retained
  sorter→destination→bounds (no physical reads at invalid/zero LIMIT) addressed
  with separate joined ALL fill-before-invocation controls. Stale ASC observer
  was not the DESC defect. Analysis first executed 266/285, same failures as
  import-only baseline. OR terms: 11 of 36 discrepancies were operand-truth
  misses; 15 stale exclusions, seven zero collapses and three width sides were
  adjudicated, not parser fixes. Landed 286/286 did not settle D76’s 6/15; the
  separate surviving singleton SELECT transfer then restored both NOCASE and row
  value witnesses to INTEGER 1 (15/15 across encodings). The 432/432 overlaps
  286/286 and 99/99, not additional coverage.
- [T325](record:///status.md?card=card-t&v=325), [T326](record:///status.md?card=card-t&v=326)
  and [S89](record:///status.md?card=card-s&v=89): MakeRecord/Insert, six VM TEXT
  consumers and the SeekScan discriminator repaired stale String/NULL fixtures,
  not runtime or cap policy. Current controls reach actual TEXT, distinct
  conversion/overlap caps (81/82/84 reject, 85/86 admit for Insert overlap),
  real Copy ownership, positioned SeekScan and recovery. Separate runtime reader
  chain fixes integer-tail validation before DeferredSeek/Rowid publication and
  reached persistent Column reserved 10/11 handling (36/36 comparator, 217/217
  focused); not WR suffix or public dual-fault proof. Initial combined 776/779
  with CTE 28/31 remains historical red, not attributed to the reader fix.
- [N19](record:///status.md?card=card-n&v=19)/[S90](record:///status.md?card=card-s&v=90):
  persisted ordinary WITH regression fixed by shared fresh lexical occurrence for
  retained producer and raw descriptor before the view boundary. Same images,
  pinned SQLite 3.53.4 and Fetch in three encodings give INTEGER 1,3,5,7 not 99,
  with metadata and lifecycle. 779/779 including CTE 31/31 on the sole parent;
  supplemental 1/10 unchanged **outside** that batch, not nine proved bugs.
- [Root510](record:///status.md?card=project&v=510) and [v44](record:///status.md?card=card-s-c-b-b&v=44):
  joined WR’s historical 17/22 and private hold are superseded in scope by the
  verified 22/22 on this base; separate catalog rejection, SQL prepare floor and
  step-cap-one sticky/reset/replay, encoding HEX `7A/7A00/007A`, timer after yield,
  rebind and refund. Tests/docs only, not native budget parity. Landed 142/142
  plus ordinary 69/69 and v44’s distinct terminal batches preserve CTE 31/31
  (retire B16’s CTE blocker) without rerunning 779 or improving frozen selected
  access **24/30**. The new ordinary joined IN contract issue (#1) and WR’s
  still-missing permanent/combined controls (#13) are separate.

**Separate accounts.** Frozen SQLF: **361 IDs / 351 OPEN** (350 for current
adjudication and one partial), not additional known defects. Retain SQLF-0005’s
unmeasured oracle-stop invocation, SQLF-0011’s 24/81 and 57 unrun, 0007 open,
0156/0305 unmeasured and the ledger’s exact ID dispositions. No inference from
related repairs or matching error text. **R1–R7 all OPEN:** submitted/secondary
and structural scope (including substantial compiler separation); pinned typed,
metadata and error evidence; eight storage sizes, encodings and real HTTP;
lifecycle, parser and materializer controls; installed two-scale catalog,
ordinary CTE report and inspection; final channel/tar/static/demo and real
sandboxed web-security-enabled Chromium/Fetch with two owned origins; drift,
complete outcome accounting and independent readiness. These gates are not
added to the 16. No support promotion, waivers, freeze or publication. Known reachable wrong results must be repaired or contained before output even on experimental paths; containment does not close an applicable submitted repair.

## Authority, precedence and evidence

The accepted root [brief v15](record:///brief.md?card=project&v=15) adopts the
full substantive r2 contract at
`/home/salva/review-inputs/jsqlite-alignment-20261111/jsqlite-release-boundaries-astra-20261111-KD8APP/RELEASE-BOUNDARIES.md`, approved in adjacent `REVIEW-r2.md`.
Its historical proposal-only/prerelease headers are superseded: release is **1.0**.
The later owner update also supersedes r2 permission to defer applicable submitted
alignment/architecture issues: **all outstanding applicable submitted corrections
must be completed before 1.0**. Guards contain danger while repair proceeds;
they do not close those corrections. A3/A5 qualifications and A21 ambiguity remain;
this rule does not turn risks into invented bugs. Unrelated unsubmitted debt and
unknown bugs do not create a perfection gate. Legitimate documented adaptations
remain possible under translation-first requirements.

Primary finding inputs (revision-bound, not current failure assertions):

- A1–A21: `SAIVAGE-HANDOFF.md` and `ANALYSIS.md` under
  `/home/salva/review-inputs/jsqlite-alignment-20261111/jsqlite-astra-alignment-20261111-AQI3ow/`.
- CF01–CF06: `FINDINGS.md`, `REPORT.md`, `00-SUBSYSTEM-MAP.md`, `EVIDENCE.md`
  under `/home/salva/review-inputs/jsqlite-select-composition-fidelity-20261027/`.
- Algorithm/simplification concerns: `REPORT-translation-first.md` and
  `EVIDENCE-translation-first.md` under
  `/home/salva/review-inputs/jsqlite-beta8-astra-translation-first-20261027/`;
  contextual maintainability findings in
  `/home/salva/review-inputs/jsqlite-quality-astra-20261025/REPORT.md`.
- Current mutable [audit](reviews/translation-fidelity-2026-09-14.md),
  [source map](SQLITE_SOURCE_MAP.md), [guide](TRANSLATION.md), [API](api.md).
  Earlier predictions must be checked against the selected candidate, not repeated
  as current fact. Full earlier guidance remains in the linked card-u history,
  reconciliation and rule-correction artifacts; this handoff deletes none of it.

## Mandatory post-merge assessment

**Additional owner-required pre-1.0 assessment phase: SATISFIED within frozen scope.**
[Root review42](record:///review.md?card=project&v=42) accepts G78–80 plus unchanged
G72–77 evidence and closes prior R-3. Protected/unresolved holds remain conditional
on future selected actions, not a new assessment gate. This is not cleanup mutation,
lossless recovery or all-target safety approval. It preserves existing A1–A21, CF01–06,
algorithm/semantic-ownership, submitted SQLF and R1–R7 obligations unchanged.
It is not satisfied by G64's two retained helpers and is not a clean-status,
zero-unresolved, deletion or whole-engine re-review gate.

Current assessment authority is `revision-4/PLAN.md` and `revision-4/REVIEW-4.md`
under `/home/salva/review-inputs/jsqlite-postmerge-cleanup-20261116/`.
PLAN SHA256 is `e98fb48b7a309e01bc6c264daeb9b13e9bfa6c82a4522f2fab9e16c11b31d030`;
review SHA256 is `02b79ae5dabf126c169812830533e9c347d3575cb208979ea43690abb74d265e`.
This owner-authorized amendment removes the original broad assessment attestation
conditions and old CLI flag, not future destructive-action prerequisites.
Original `ANALYSIS.md`, `PLAN.md` and `REVIEW-3.md` remain historical provenance
at that parent directory: PLAN SHA256
`a4b19306f9c64dd193270683995606fcfbd37e5fcdb76b794196d437ea0fde61`,
review SHA256 `cc27c98cce494457320dc4ffa188c6e1fbf485fb9102a20aee1d89e8c8ca38db`.

[G72 stage-1 metadata assessment](record:///status.md?card=card-g&v=72) links the actual
external first result `revision-4/ASSESSMENT-1-RESULT.json` and finite ledger
`work:///cards/card-g/shell/postmerge-rev4/five-populations.json`.
Observed:24 literal rows (23 loose plus dist),5664 available HEAD/index union
(2124 same,48 different-or-unmerged,3492 index-deleted),54 eligible markers,
51 registrations and25 refs. These overlap, not a current dirty count or historical
membership proof. In that metadata pass all unstaged content remained unknown;
excluded-member coverage remains unclaimed and historical3545 path identities missing.
No observed sampled drift is not
stability, inactivity, content equality or a coherent snapshot. All targets remain
retained: purposes/consumers/store edges and disposability are unproven.

[G80 WORK-layer assessment](record:///status.md?card=card-g&v=80) supplies the later
cleared content dimension in `work:///cards/card-g/shell/dirty-layer-g80/ledger.json`
and `work:///cards/card-g/shell/dirty-layer-g80/summary.json`: the same5664 frozen
members comprise3327 raw-hashed regular files,2335 protected and2 oversized holds;
actions reconcile as2018 KEEP-active+1309 retain-alternative+2335 protected+2 unknown.
KEEP-active means retain, not executing; retain-alternative preserves distinct layers,
not usefulness. WORK/HEAD has3278 raw matches/49 differences; WORK/index has2020
matches/48 differences/1259 absent index layers/2337 unknown. Of3492 staged deletions,
1259 are physically present regular files and2233 protected/unresolved; zero observed
absent does not establish absence coverage. Closing index agreement covers3329
cleared rows only, not2335 excluded rows, raw-index flags/stat or global stability.
Raw blob and Git executable-mode comparisons are not filter-normalized equality,
semantic correctness, ACL/xattr recovery, staging-intent approval or a coherent snapshot.

[G79 closeout](record:///status.md?card=card-g&v=79) and G80 retain the full frozen
ledger `work:///cards/card-g/shell/topology-links-g77/links.json` (54 markers,
51 registrations,25 refs:130 overlapping accounting rows, not repositories) and
`work:///cards/card-g/shell/loose-final-batch/cumulative-23-ledger.json` (19 static
purpose-assessed+4 protected loose names). [G78](record:///status.md?card=card-g&v=78)
links the B02/R24-only administration evidence; it proves neither protected reverse
routing/liveness nor complete incoming consumers, host aliases or shared stores.
Those remain future-action holds, not reasons to repeat the accepted assessment.

Protected content remains uninspected:2335 G80 rows comprise2214 protected namespace,
113 uncertain-active,4 refusal-related and4 outside clearance. The oversized holds
are `docs/research/card-s-h/skiprange-branches.json` (19831375 bytes) and
`test/conformance/cases/row-width-native.json` (14737868 bytes), each over10MiB;
no reread is required for closeout. Four loose refusal-related names remain protected:
`sqlf0003-g37-confirm.py`, `sqlf0003-g37-public-probe.mjs`, `sqlf0003-g37-tranche.py`,
`sqlf0003-public-probe.mjs`. Unknown aliases are not positively excluded by filename
screening. `dist` remains metadata-only retained, without rebuilding or uniqueness/
inactivity proof; cancelled GC preview stays cancelled.

| Acceptance component | Required bounded disposition / boundary |
|---|---|
| Scheduling / owner | G's frozen assessment phase is SATISFIED per root review42; no further census or consumer/topology campaign is required for retain-only acceptance. T101 integration/qualification resumes separately; its child-DONE alone does not prove external inactivity or close SQLF0006. |
| Root tracked layers | Account for HEAD/index/worktree separately, including deletion preimages, physical reappearance and modes; allowed content equality only where cleared. Historical3,545 dirty paths are not a current path-level census. Preserve missing historical membership as a provenance gap. |
| Nested markers |54 current eligible markers; protected/active/refused roots excluded. Equality to historical54 does not prove identical membership or excluded-member coverage. Marker existence is not candidate Git access or inactivity proof. |
| Registrations |51 current registrations including root; preserve host/guest namespace qualifications. Host-prunable does not mean abandoned; no target access or reason-text disclosure. |
| Branches |25 current local refs/OIDs, retained with purpose/consumer/store questions unresolved; ancestry alone does not authorize removal. |
| Loose files / supplement | All23 literal root loose files; `dist` is a supplemental row, not a24th loose file. Executor helpers are separate. |
| Census completion | Freeze each current round's membership, qualify historical/current deltas, link overlapping path/ref/registration/store identities rather than add counts. Five complete membership ledgers, per-row dispositions, reconciled counts and concrete next decisions suffice; protected/uninspected and specifically unresolved rows are legitimate outcomes. At most one initial census and one closing drift check; later additions remain a separate pending round. |
| Script admission | Revision4 permits bounded non-atomic nofollow descriptor-relative metadata sampling and ordinary implicit administrative/configuration reads by guarded root builtin metadata commands. No all-ancestor/writer/root-Git routing attestation or old confirmation flag. No routing changes, config dump/secret stderr, hooks/helpers, candidate Git, working-byte contents/hashes or protected traversal. Actual chain/output access failure may refuse an invocation; observed drift/unavailable/excluded rows have specific holds while independent rows continue. Operational budgets are bounds, not global snapshot guarantees. |
| Protection / mutation | Preserve `.saivage`, `.saivage-work`, refused material and aliases uninspected, pinned references, dependencies, G70 and active candidates/compiler work, stopped SQLancer and STOP. No controls, campaign restart, root stage/ref change, reset/clean, worktree pruning, branch removal, reflog expiry or GC is authorized here. |
| Later action | Any preservation/removal or worktree/branch/GC operation needs its own exact target/action authorization, current dependency/consumer and writer boundary, and applicable lossless recovery/restore verification. Unknown or prohibited recovery dependencies mean retain/hold that target, not weakened preservation. Migrate actual consumers before removing retained G64 helpers. |

Use the revision-4 bounded batches and existing permitted observations;
no broad runtime scan, candidate-content investigation or speculative cleanup.
The mandatory assessment requirement is satisfied with the above holds; no bytes
removed, target disposable, recovery verified or whole-project readiness is claimed.
Stages3–6 safeguards apply if a future action is selected, not as a new closeout gate.
This docs-only amendment requires no new runtime tests, installation,
artifact freeze or release tranche; later validation is scoped to actual changes.

## Exact baseline and candidate enrollment

**2026-12-08 — Brief47 reconciliation (record-based, no live-tip observation).**
The ledger preimage is the original [U68](record:///status.md?card=card-u&v=68) postimage. [Review227](record:///review.md?card=project&v=227) accepted C1204 as landed and U68 as a private amendment; [U69](record:///status.md?card=card-u&v=69) verifies the separate U68 landing, recognized by [Review228](record:///review.md?card=project&v=228). The Brief45 snapshot below and its corresponding evidence section retain their preparation-time judgments, including the then-pending C1204 review and the then-open materialized/scalar findings. For their later, bounded dispositions and the latest landing recorded by the accepted reviews, see [Reviews228–229](#2026-12-08-brief47-bounded-landed-evidence). No source/tree or installed release candidate is enrolled by this amendment.

At Brief45 preparation, the sole PLAN checkout, `project:///jsqlite-integration`,
was read at `6638bb896212222106ceedcb04853d081fb0f548` / tree
`10c6fa3d96089b2e21c86b057e2177912f2aac1e`. This is the landed C1204
nested DISTINCT/OFFSET delivery, independently qualified by AW13; root judgment
on that delivery is pending. The last root-accepted landing here is [Review226](record:///review.md?card=project&v=226),
its sole parent `35a6ad95229c2dad52c9f2848ba07f43fd2b1537` / tree
`fa7223cfb354ea7d035689751420a9b40025d936`. See [the verified line and evidence boundaries](#integration-reconciliation-reviews224226-and-c1204).
Neither identity is a frozen or installed release candidate.

Historical baseline: [Review222](record:///review.md?card=project&v=222) accepted J33
`30b5aa161ac2f36b7621c038260634ce39db74b7` / tree
`78dc53c3a1f826de46c54e35aea3692b027be6e4`, directly on the J31 Set landing.
C1159 `ee4eaee32d4e237176b42cde8af0da01b9636f79` / tree
`30ae330f7b2665e304d296a67402b0ffa3b6b684` is the historical U61 parent.
The earlier private J33 qualification and the two-source C34 handoff did not establish the landing;
see [landed/private evidence](#landed-evidence-since-review190-not-a-current-ref-observation)
and [C34 applicability](#c34-bounded-local-r4r6-credit-not-a-final-distribution).
Follow [PLAN checkout priority](PLAN.md#current-finite-jsqlite-10-delivery):
independent verification binds the delta and tested tree; the original owner
separately authenticates and delivers against the expected tip. No routine
sign-off for ordinary engineering. See the [landed scope and residuals](#landed-select-scope-and-residuals)
and [WITHOUT ROWID settlement and limits](#without-rowid-prior-private-hold-and-bounded-landed-settlement).

Historical bounded enrollment: G69 `51cad9a241ccee05e5925e14af2d478268d9f6ca`,
tree `969721c210528ad3617f9f4a0f8238b3faa227c5`, actual parent G68.
[Root review37](record:///review.md?card=project&v=37) accepts its finite0004
increment. O21/c58 independently accept the0005 evidence overlay and only-ID
promotion below. The actual integrated successor identity/manifest is in
[[card:card-g]] status and its integration packet, not the author's original
pending-review tree. No final freeze or new runtime/package/browser run.

G43/root review25 and separate B04d099c7/B review4 were earlier adjudication
inputs, preserved in [batch evidence](research/g43-contract-ledger.md).
G26/G23 rows remain historical enrollment provenance, not the current base.

| Identity / evidence | Current value and applicability |
|---|---|
| Historical G68 materializer base | G68 4d6e0a0c/tree01a6daaf above,5676 members; [G68](record:///status.md?card=card-g&v=68), `work:///cards/card-g/g68-materializer-integration/candidate/`. Manifest SHA256 `6cde81e03ffe96ccb252731de5c6c3388470db703a68f40edd60fe742cb592b9`. Exact nine-path H/U union on actual G67 lineage, not root dirty bytes. |
| Historical G67 schemafix base | G67 9c417a05/treedc9fd723,5672 members; [G67](record:///status.md?card=card-g&v=67), `work:///cards/card-g/g67-r4-integration/candidate/`. Manifest SHA256 `d874b0c500a5b60a1f658762177365efd126b2522d9ea3cd25b4152941989b4a`. Integrated H schemafix and U docs. |
| Historical G65 source manifest | G65 c7947b1c/tree691a4b35;5664 members. [G65 receipt](record:///status.md?card=card-g&v=65). Identity, complete manifest and delta: `work:///cards/card-g/g65-r3-integration/identity.json`, `work:///cards/card-g/g65-r3-integration/committed-manifest.json`, `work:///cards/card-g/g65-r3-integration/batch.patch`. Independent reviewer50 manifest SHA256 `1e0f0f0a4a9ce3400d171a410989d12780674e9641c6b50824eb4a63428c611a`. Export: `work:///cards/card-g/g65-r3-integration/input/`. These are committed inputs, not dirty-root bytes. |
| Accepted finite R3 storage evidence | [Reviewer50](record:///status.md?card=card-d-e&v=50), [Y4](record:///status.md?card=card-y&v=4), [root review34](record:///review.md?card=project&v=34) settle R3-DE-1 at G65: active-path table movement,24 page-size/encoding fixtures and384 typed reset executions, selected callers and installed real-HTTP Chromium controls. Not all R3, metadata, transport or release acceptance. |
| Historical exact G65 storage distribution | Y4 tar SHA256 `6111189a278c6b3e38241f4ba40ea081bbd261834a8f9f957b310f56c5858695`;122 emitted/installed files,61 served modules. `work:///cards/card-y/r3-browser/result.json` and `work:///cards/card-y/processes/proc-725baf67961f/stdout.log`. Reuse applies to exact G65 storage runtime only, not changed R4 runtime or final1.0. |
| Integrated finite R4 schema correction | Original H `65c8771291a7ec07aff6a837d1a35c37ba0910fc`, tree `03f3c7f8bd5f81d329dedef16697c8bceb441815`; [H status12](record:///status.md?card=card-h&v=12)/[review11](record:///review.md?card=card-h&v=11). Original archive-import parent was not genuine G65 ancestry; G67 integrates its reviewed12-path union on actual lineage. Immutable parser limits cover persisted schema/cache priming and saved-SQL reprepare. [Finite evidence and original failures](research/h-b-r4-finite-matrix.md); independent92/92, original witness5/5 and frontier20/20 are overlapping finite evidence, not a compatibility total. |
| Qualified G67 successor artifact | Y6 tar SHA256 `5e27e500fd0661abc561f38a26882f2c4bcb4fa64cca04b88b7570a932a22eea`;124 emitted/tar/installed files,62 served modules. [Y6](record:///status.md?card=card-y&v=6)/[root review35](record:///review.md?card=project&v=35); `work:///cards/card-y/g67-successor/result.json`. Real HTTP Chromium148 qualification includes schema/admission/binding controls and storage24/384. Not final1.0, all transport/materializers or changed-runtime workload closure. Y4 tar6111189a remains G65-only. |
| Integrated evidence-only materializer overlay | Original H `163eaaed6301bb222c93003f781c77bf218fedd0`, tree `6571cb2c8afe85848746ffef9830225efe029a03`; [review12](record:///review.md?card=card-h&v=12). Sevenpath carrier was not a full product tree or genuine ancestry. G68 integrates those postimages plus two U documents; [root review36](record:///review.md?card=project&v=36) accepts finite43/43 and eight regenerated receipts, unchanged runtime/Y6 tar closure. Not materializer browser or full R4 qualification. |
| Integrated G69 SQLF-0004 regression/evidence | [T review62](record:///review.md?card=card-t&v=62) accepts eight paths on authenticated G68: test/helper, manifest/three originals, research and source-map link. Carrier2338374 is NOT a product tree/G68 descendant. Existing exact-DISTINCT correction899af5b4 fixes original ALL multiplicity; no new runtime.27 comparisons across three original encodings and combined63/63 support this ID only. G69 integrated it; root review37 accepts this finite increment. |
| Integrated SQLF-0005 evidence and disposition | [Original query4](research/sqlf0005-window-vector.md), three original encodings, already fixed on G69. [O21](record:///status.md?card=card-o&v=21)/[c58](record:///status.md?card=card-o-b-c&v=58) independently accept original carrier3dd2af6a (tree e4d9115149137cd29d6d355cbaaf6dfe2bed1f7e); its pending-review bytes are provenance, not this promoted successor identity. Only0005 changes:361 rows retained, OPEN356→355. No A7 causal claim or runtime repair. |
| Historical G69 release boundary | Then 355 OPEN SQLF IDs (see [updated accounting](#exact-u38-sqlf-dispositions)); R1–R7, materializer interruption/cap/reuse and native binding-limit/replacement-error gaps were unclosed. X exact A18 and Y exact R3 are scoped qualifications only. No count-derived compatibility credit. |
| Historical integrated intake base | G26 `c2ac11587741ea12afb234f4f3bb14e65b45e3ca`, tree `a339e825fc31aa2762a023dd80fe2476c8dc0ae0`; [G26](record:///status.md?card=card-g&v=26). 5516-member manifest SHA256 `5303e51af1e60bbbd7a446490e478bdc787c4e7ea1aa1916f352053ffde67062`. Authenticated intake base, not final qualification. The current integration additionally adopts O15/c45-approved W301 coverage and U5 SQLF documentation; exact combined identity is in [[card:card-g]] status. |
| Historical accepted baseline | G23 `38aa53d7ea8aabdd22b1e5550ac3e3ca1a5867bb`, tree `2fbb3e2f11564e60126f3a714324ba451319483a`; [G23](record:///status.md?card=card-g&v=23), root [status51](record:///status.md?card=project&v=51). Not 1.0 acceptance. |
| Historical G23 source manifest | 5508 members, SHA256 `41241208c4ce31b43c54856827ab769dfd782edf5a1d0109fbd059863a3e05db`; `work:///cards/card-g/t69-integration/source-manifest.json`. |
| Historical G23 tarball | SHA256 `51f87443ef339a6157e72064ef902790813a477036c6c45b56c18e6f45b94c06`, 627801 bytes, 120 members/59 modules; attributed root/W/V evidence, not newly built here or final 1.0 bytes. |
| Incorporated A1/A6 repair; historical author identity | G24 incorporated Review51's finite repair; combined final release gates remain open. Original T70/Review51 candidate `9feddb2248e9207f40c211f959240fe7c343c9a4`, tree `9860dc835b563b9f2a5375bb81a733f4d31e374e`; patch SHA256 `6b65caa7f8a7d2977f7f2278cc32b283817d580e0bbb36201071ce927edeca85`, 5511-member postmanifest `0fb6a91c03102726c16b9fe69d64fd64311f4b10a5902b8289c7ed72bab33bc2`. Original archive enrollment did not preserve G23 Git ancestry. [T70](record:///status.md?card=card-t&v=70). |
| Incorporated independent O A7 repair | G25 `d1109ac0f6e3281ec521f7a5bc9be3bf8a0744e8`, tree `461cc0d4352cee07191818ec43224c1353d91318`, equals accepted O tree. G26 adds reviewed two-path native-prerequisite enrollment, not runtime delta. [G26](record:///status.md?card=card-g&v=26) retains exact finite evidence and gaps; not A2/A11 or SQLF closure. |
| Separate window author effects | `/work/jsqlite2/g23-window-repair`, d234–236 author evidence only; no adoption/integration/independent approval. Do not stack it with the A1/A6 or documentation patches. Root resolves ownership through T/O. |
| Pinned oracle/source | SQLite 3.53.4, API3053004/archive3530400; SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`; [manifest](../reference/sqlite/manifest.json). Archive SHA256 `d18fa15aec74d8c17e1463f861095adc01b5ad190256acb4f91d22f0368d232b`. W reused native library SHA256 `0d9bd04d435fc9eb0e382e0365e8a1cd944c704d835de681ed9bd18b802c0223`; not a new build/authentication here. Record actual options/profile with final expectations. |
| Final 1.0 source/tree, lock/toolchain | **NOT FROZEN**. G freezes combined source; W/V record lock digest, Node/TypeScript/browser/OS/tool versions and build options. |
| Final emitted closure/tar/install/browser | **NOT PRODUCED/QUALIFIED for 1.0**. V binds emitted-module closure, final tar digest, exports/contents, installed ESM and built/installed browser identities; W binds applicable tests. |
| Final fixtures, expectations, inventory | **NOT FROZEN**. Owners record exact fixture/generator/typed-native expectation hashes, case/file inventory, app settings, structural rows, exceptions and per-component reuse. No moving filename alone authenticates evidence. |

## Finite R4 materializer outcomes

[H review12](record:///review.md?card=card-h&v=12) independently accepts these
representatives on complete G67 plus seven reviewed postimages. [Source owners,
exact SQL/fixture hashes and receipts](research/h-b-r4-materializer-matrix.md)
remain revision-bound evidence, not whole-R4 certification.

| Representative / actual owner | Native normal control | Actual failure and lifecycle outcome |
|---|---|---|
| ORDER BY / SorterCursor |32 typed rows | Completed insertion then checkpoint abort; saved step/reset/finalize identity, balanced release, native replay and reuse |
| DISTINCT / EphemeralIndexCursor |2 typed rows | Populated unique owner abort; same saved-error/release/replay/reuse assertions |
| GROUP / input SorterCursor |10 typed rows | Actual input insertion abort, NOT accumulator-state proof; same lifecycle assertions |
| Physical MATERIALIZED CTE / retained EphemeralIndexCursor |2 typed rows | Real retained insertion abort, both dispositions/replay/reuse; ordinary physical table, no stored view |
| Window frame / ordinary EphemeralIndexCursor |6 typed rows | Populated frame buffer abort, not input-sorter/insertionOrder hypothesis; both dispositions/balanced refund/replay/reuse |
| Selected-IN / PrivateKeyVmCursor.next |20 INTEGER IDs each encoding | Observed LHS indexSeeks>0 before movement cancellation/deadline; saved errors/reset/full-ID replay/finalize/fresh exact reuse and balanced release. ID multiset, NOT output-order parity |

Nonauthor43/43 across nine files and eight independently regenerated exact native
receipt objects support these rows ([review12](record:///review.md?card=card-h&v=12));
counts overlap other controls and are not compatibility totals. The integer-focused
fixtures do not certify general TEXT/BLOB rendering or all encodings for every row.
GROUP entry/key/byte/work0, selected-IN bytes0 before seeks and Window
preabort/timeout0 remain **admission**, not midwork. Window nonzero caps do not
attribute failure to frame buffers; injected cleanup/checkpoint controls remain
companion evidence. No late-cap, native allocation/resource parity or synchronous
preemption claim follows from actual owner abort evidence.

Still actionable: wider Window frames/functions/encodings, compound/recursive and
other unqualified routes, materializer cross-compositions, remaining transport,
changed-runtime mandatory workloads and frozen support/outcome/source/tool/oracle/
fixture closure, final1.0 artifact/channel/root readiness. Native binding input-limit
and replacement-error parity remain limitations. Independently, the [open SQLF
register](#exact-u38-sqlf-dispositions), applicable submitted corrections (R-1)
and finite R1–R7 qualification (R-2) remain release obligations; named passes
do not close them. Preserve dependencies
and genuine stored-view refusal8ba723d9, with no workaround or new audit quota.

### R4 evidence reconciliation on f6 (gate still open)

Execution base `f6f1c649a0921d93e06f051575cdb4c16a5eb0c4`, tree
`05daee71f1e1cd6d7a7fa15fa5d564a1a6fe05d4`. Reviews 82, 84, 85 and 86 cover
public TypeScript in Node 24.18 with fixture-backed Fetch, not an installation
or HTTP. Source comparisons explain the reached branches; they are not extra
executions or native threshold parity.

| Mandatory predicate | Accepted observation | Still open / not established here |
|---|---|---|
| Reset/rebind/clear, saved errors and failed finalize | [Review82](record:///review.md?card=project&v=82) / [B-a13](record:///status.md?card=card-b-a&v=13): physical GROUP/HAVING, deterministic live abort at the real sorter checkpoint; row invalidated, retry and first reset throw the saved object, adjacent reset succeeds; retained `7n`/clear/rebind `9n` give 3/0/1 rows. Separate failed finalize reports the primary and retires that handle; fresh grouped work succeeds. Separate pinned native progress-handler run corroborates error/reset/finalize and typed outcomes. | Not accumulator-state, general replacement-failure or browser interruption coverage; no native checkpoint or JS identity equivalence. |
| BUSY, deferred close, overlap, BLOB lifetime | [Review86](record:///review.md?card=project&v=86) / [B-a18](record:///status.md?card=card-b-a&v=18): four predicates on physical `storage-p4096.db`: BUSY preserves admission, deferred close allows two children to retire separately, real host delivery and held scan reject overlap before sibling/fresh work succeeds, and four independent physical BLOB copies survive mutation and DONE/reset/finalize/close. | Refusal alone does not distinguish zombie from closed or prove reclamation; source explains last-child retirement. No new native execution, borrowed-pointer parity, or bound-input-copy observation. |
| SQL bytes, parser stack and expression depth | [Review84](record:///review.md?card=project&v=84) / [B-a16](record:///status.md?card=card-b-a&v=16): six typed limit/positive controls, three submitted SQL and three cold physical-table declarations. Real reread/no publication on rejection; one publication/cache reuse on success; source-free reuse and close. Empty-table DONE does not evaluate DEFAULT. | Well-formed oversized/deep cases only; not malformed submitted/schema inputs, other schema owners or saved-SQL replacement failure. |
| Work/result/private caps, step-entry controls and reuse | [Review85](record:///review.md?card=project&v=85): retained derived ORDER/LIMIT aggregate, three physical encodings; 12 cap cases (private bytes/entries, work, result bytes) and six preabort/zero-deadline step-entry cases. Zero observed terminal occupancy, saved reset, two rebound drains, finalize/fresh work/close. | Negative drains do not assert no prior rows. No file/row cap or open/prepare admission credit, or general private-key coverage. Not the ordinary MATERIALIZED report CTE. |
| Mid-work signal/deadline with private state | Review85 also has six live timer/positive-deadline cases; real yield and successful positive reservation before observed terminal rejection, zero terminal occupancy, saved reset, two typed rebound drains, finalize after replay and close. | No exact interruption site or ordering among yield/reservation/signal, local rollback vs halt attribution, direct failed-state finalize or fresh-statement assertion in this lane. Step-entry cases are not mid-work. |
| Open admission before Fetch — [[card:card-d]] acquisition owner | [Review88](record:///review.md?card=project&v=88) / [D-e64](record:///status.md?card=card-d-e&v=64): exact `ff237ba379d91093e03c87c849ae90f250a137c0` / tree `4511e92d4dd421c2e091e10295be7fd35cec66f7`, Node 24.18.0/Undici 7.28.0 x64, tracked 4096-byte `empty.db`. Instrumented Fetch sees no calls on rejection: `cancelled` preserves the preabort cause and beats zero; negative/NaN/±Infinity give `misuse`, zero and controlled elapsed-positive give `timeout`. Four paired lanes (NaN represents invalid durations) return no handle and each subsequently opens and closes a distinct valid URL. | Not a wire/timer scheduling observation or a prepare control. |
| File cap after Fetch — acquisition owner | Review88, same input: real loopback identity response declares 4096 against cap 4095 but sends one byte (declared gate before reader); separate held response without declared length sends 64 against cap 32 (decoded-byte count before retaining the over-cap chunk). Typed `limit`, null code, `maxFileBytes` diagnostic, no returned connection and server response closed before harness cleanup; each negative is followed by distinct exact-4096-cap open/close. Source preserves the primary through body/reader cancellation. | Fresh acquisition, not reuse of a connection that never existed. No trace of the cancel method, socket/memory reclamation or production latency bound; the earlier injected cancel failure was on HTTP 503, not either cap path. No fresh gzip, broad transport, installed-browser or row-cap credit. [Review76](record:///review.md?card=project&v=76)'s 24/24 remains f2dcc/U26 evidence; equality of loaded path names is not closure identity. |
| Prepare admission and publication — [[card:card-b]] statement construction owner | [Review89](record:///review.md?card=project&v=89) / [B-a20](record:///status.md?card=card-b-a&v=20): same exact ff237ba3 commit/tree, Node 24.18.0, fixture-backed Response, 79-member verified closure. A15 8/8: negative/NaN/±Infinity give `misuse` before preabort, preabort beats zero with original cause, zero alone gives `timeout` (the fallback-clock lane is zero-duration, not live elapsed). Controlled elapsed deadlines after scalar parse and after provisional VM allocation (before registration) return timeout and no statement, then same-connection `SELECT 3` yields INTEGER `3n` and DONE, finalize and legacy close without BUSY. The separate physical deadline after real schema publication returns no statement; retry yields INTEGER `1n` and DONE with one publication total, then finalize/close. | Schema publication is independent of statement publication; not rollback, physical VM postallocation failure, measured reclamation, preemption or malformed-SQL diagnostics. G42 red and G43/G67 outcomes retain their own inputs. |
| Row cap and rewind — enclosing VM `ResultRow`/reset owner | Review89, same input: physical ordered `NOT INDEXED` scan on `storage-p4096.db`, no SQL LIMIT. Default control with bind `0n` reaches typed rows 1–3; `maxRows:2` at that bind publishes exactly `(1n,'key-000001',1.5,NULL)` and `(2n,'key-000002',2.5,NULL)` as INTEGER/TEXT/REAL/NULL, then typed `limit` (both codes null, `maxRows` diagnostic) before a third row, invalidates getters and saves error identity for repeat step and first reset. Same statement, unchanged cap, strict `id>?1` rebound to `9223372036854775806n`: exact max-int/TEXT `max`/REAL `-0`/BLOB `00ff80`, then DONE with no readable row, finalize/close. | No full count, native quota parity, alternate plans/encodings, overlapping budgets, failed finalize, binding cap or installed result. The two exit-1 harness attempts (option nesting, then code expectation) remain recorded and earn no recovery credit. |
| Malformed and replacement paths; historical lifecycle | Earlier [Review35](record:///review.md?card=project&v=35)/[Y6](record:///status.md?card=card-y&v=6) retain G67 bounded admission (including no-Fetch open rejection), malformed submitted/schema, binding cycles and affected reprepare checks. [B9](record:///status.md?card=card-b&v=9) and Y6 retain earlier held-sibling, one-child and bound-copy checks. For representative submitted [`SELECT (`](../test/select/r4-finite-admission.test.mjs), original owner [[card:card-h-b]] under [[card:card-h]]: [H review11](record:///review.md?card=card-h&v=11) and the [G67 receipt](work:///cards/card-y/g67-successor/r4.tap) cover direct parser syntax rejection and two public default-control SQLite-kind rejections with same-connection typed source-free reuse and close. | Review89's malformed A15 lane tests control precedence, not parsing malformed input; Review84's filtered prepare-limit lane uses well-formed SQL. Remaining question: applicability of the existing `R4 malformed` assertion to the current prepare/parser closure, or a missing current-input observation of syntax rejection before statement publication and same-connection reuse. No exhaustive corpus. Malformed persisted/schema, other applicable schema owners and saved-SQL replacement failures remain separate. Matching tests alone do not transfer changed prepare/dispatch closure. |
| Each stable materializing family | [Review36](record:///review.md?card=project&v=36) records the actual earlier G68 runs for the six representatives above. Fresh f6 observations are bounded to the named GROUP and retained-aggregate routes and the report workload below. | Exact-f6 applicability of the earlier ordinary ORDER sorter, DISTINCT, retained insertion, Window frame and selected-IN movement observations remains to be established. No generic compound/recursive or cross-family credit. |

**Separate installed reporting evidence.** [Review83](record:///review.md?card=project&v=83)
qualifies the private f6 report tar only (SHA-256
`413e33ff121ace80167009226cc5b8f4e3b5aba13670e2e59dc1dcf5d9930547`): real
Chromium HTTP with omitted credentials, 24 batches / 672 typed runs (96 grouped
MATERIALIZED CTE), both scales and three encodings, with work-zero/preabort and
normal replay. Six separate installed Node live-signal cases after correlated
physical-child progress observe sticky step/reset error, retained replay,
clear/rebind and cleanup. Neither lane proves direct failed finalize, populated
CTE insertion/refund or browser mid-work cancellation. No catalog, inspection
or final-byte credit. G65 [Review34](record:///review.md?card=project&v=34) and
G67 Review35 retain their own installed R3 storage/transport and bounded control
results, not new f6 evidence; report Fetch does not close eight-size storage,
corruption, framing/gzip/teardown or CORS/default credentials.

**First owner check (proposed, not run):** [[card:card-h-b]], with independent
qualification by [[card:card-h-d]], for cleanup of a populated DISTINCT ephemeral
index on live checkpoint cancellation through public step. Use only the existing
`SELECT DISTINCT y%2 FROM t1` case from
[`r4-family-lifecycle.test.mjs`](../test/conformance/r4-family-lifecycle.test.mjs),
authenticated current `expr-relational.db` (SHA-256
`0e45488e476dd1b28660784a2ef340a1016df645393130a609657b25fc6eabf1`), the pinned
3.53.4 manifest, matching two-row typed native receipt and exact source/test/helper
closure. G68-to-f6 inspection finds unchanged fixture and test but changed
`index.ts`/`vdbe.ts`. Establish whether this query still reaches unordered
DISTINCT Found/IdxInsert → `EphemeralIndexCursor.insert` (pinned
`select.c:codeDistinct` and `vdbe.c:OP_IdxInsert`), rather than a bypass. On an
independently authorized clean input, select just that test: compare typed
baseline, delegate real insertion and cancel at its real checkpoint after
population; check saved step/reset and separate failed finalize, balanced
refund, exact replay and fresh reuse. A changed route or unmatched oracle
requires applicability adjudication, not inherited credit. No full-matrix or
quota cross-product rerun is proposed.

**Diagnostic boundary.** Review86 retains `outcome_unknown` for interrupted
quoted-function and catalog/inspection activations: no result, absence of effects,
access, replay or reuse authority. Separately, accepted
[I-a51](record:///status.md?card=card-i-a&v=51) and
[I-b109](record:///status.md?card=card-i-b&v=109) preserve the exact-f6 quoted
`abs` prepare red versus native INTEGER 1, attributed there to raw-token lowering
after resolution. This is neither a repair nor completion of either activation.
The 355-open count above and the 354-open count at U38 intake are historical.
See the [current SQLF accounting](#exact-u38-sqlf-dispositions) below. No prior
run is rescored or gate moved.

### R4 and workload applicability after U38

- [Review110](record:///review.md?card=project&v=110) / [U39](record:///status.md?card=card-u&v=39): exact U38, one fixture-backed public `SELECT ?1,?2` assertion in two cycles. Bind copies caller BLOB bytes; reset from DONE retains BLOB, reset from ROW then slot-1 rebind leaves slot 2 intact, clear gives two NULLs, and distinct saved output arrays survive finalize and close. No conversion/replacement error ordering, output mutation, other encodings or HTTP credit. Saved-SQL **failed replacement** is separate from ordinary sticky step error: the checked-in [H-B witness](research/card-h-b-reprepare/README.md) and [G67 20/20](record:///review.md?card=project&v=35) remain historical. Identical assertion/fixture blobs do not bridge changed parser/compiler/VM paths. U38 source supports construction-before-swap and saved-primary cleanup, not a new failed-replacement run. Review82 is ordinary GROUP/HAVING step/reset/finalize evidence, not saved-SQL replacement. H/H-B own that qualification; A21 remains open.
- [U43](record:///status.md?card=card-u&v=43): eight G67/G68 native reference answers are reusable only with matched SQL/fixture/oracle. Six runtime materializer verdicts do not transfer to U38 or its successor: ordinary ORDER, DISTINCT, GROUP input sorter, retained CTE, Window frame and selected-IN private-key cursor. Keep the incomplete/failed inputs and harness runs documented in the [matrix](research/h-b-r4-materializer-matrix.md) and U43. Retained UTF-8 ordinary CTE is a proposed focused discriminator, not a completed successor run. Review16 does not cover the separate resource suites.
- [Reviews129–131](record:///review.md?card=project&v=131): reporting evidence on exact U38, including six original images (two sizes × three encodings) and fixture-backed cancellation during correlated EXISTS. Review131 reaches a real VM checkpoint, with cause, no rows, sticky step/reset, retained-bind typed replay, clear/empty path and cleanup. Preserve the initial empty-tail entropy harness failure; no credit for failed tails. This is not populated-materializer refund, direct failed finalize, real HTTP or installed execution. [U40](record:///status.md?card=card-u&v=40), [U41](record:///status.md?card=card-u&v=41) and [U42](record:///status.md?card=card-u&v=42) keep grouped-HAVING LEFT, catalog pagination and physical/inspection findings separate: ties away from a cutoff do not test tie selection at the cutoff; inspection does not establish secondary fetch or FK enforcement. The corrected installed inspection evidence stays on its actual artifact, not a fresh focused run.
- [U44](record:///status.md?card=card-u&v=44) separates exact U38 A12/A13 source predicates from older real HTTP: Review76 Node body/encoding/cap/teardown, Review88 paired declared/decoded cap recovery on ff23, and Review25 installed Chromium controls on G43. Node204 null body and Chromium204 non-null empty stream have different reached phases. Neither gzip cap nor separate held-response cases establish paired held gzip-cap/close/recovery. No fresh real HTTP on U38 or grouped ORDER successor; reuse requires matching reached code, entry initialization, harness, fixture, options and Fetch host. Do not transfer installed results to tree bytes.

No U38 assertion above was rerun on the grouped ORDER successor. Its diff includes
shared resolver and VM changes: compare the reached closure before carrying any
runtime credit forward, even for ordinary physical paths that do not request
GROUP or ORDER. No broad replay or final-artifact claim follows.

### C34: bounded local R4–R6 credit (not a final distribution)

[Review204](record:///review.md?card=project&v=204) reconciles evidence, not a second delivery. [C34 component manifest](cardwork:///card-v-c/public/browser-v5.q62afvwn/handoff/components.json) SHA-256 `c7b0c96913f72ecbb880637d821a9aeca814a5b6542be3529bdc7ed0b33b752e`: 109 authenticated components plus new quickstart, plus manifest. Runtime is the verified installation of the tar produced during private J33 qualification ([D130](record:///status.md?card=card-v-d&v=130), 699,839 bytes, SHA-256 `491604d931bfe9ca0c2a1711218bd42cb4f0aa92e3d3fa2357bf4d1dc31fd281`), with the tar outside `serve/`. App, snapshots, license and expectations separately come from WR184 `3db0a2a0983123cb0c2a946745b879d3db366042` / `6d796a236e8eab7cbd6833fe616ef09b83c5537c`. This is not a combined Git tree or a postlanding install. Review222 accepts the source landing separately. [V Review8](record:///review.md?card=card-v&v=8) accepts the finite local handoff.

- **R4:** [D135](record:///status.md?card=card-v-d&v=135) Python 404 before handle and valid reopen, first failed observer and unread-response correction, two GET/200 responses both announced 1,007,616 bytes: `maxFileBytes=1,007,615` rejected (`limit`: `database exceeds maxFileBytes`), while `maxFileBytes=1,007,616` admitted (same announced length, not distinct framing or a decoded-body cap test), one visible row then cap, saved reset/clear/rebind, zero-work and step-entry preabort recovery, later new-connection app reuse. [D137](record:///status.md?card=card-v-d&v=137) six-case installed lane: timeout 0 distinct from reached active cancellation after browser timer observes outstanding step, overlap misuse, saved error and same-connection reuse. Benign ten-byte HTTP 200 header refusal 11/11 and valid reopen, not SQL parser or touched corruption. Sliding SUM six typed rows at cap 359 is success, not cap failure; JSON/JSON5/JSONB and positional names/decltypes only. No positive-delay expiry, hard preemption, direct failed finalize, full lifecycle harness or broad frame qualification. Keep pending saved-failure/finalize, BUSY/deferred close, copied BLOB, open/prepare preabort and deadline, malformed/deep/oversized SQL/schema, materializer, result/private cap and affected recovery checks. R3 transport/storage scope is separate (including decoded caps, CORS/default credentials and touched pages; explicit `omit` is not that coverage).
- **R5, Python:** D135 records 88 catalog and 480 inspection ordered typed/five-field comparisons including replays at two sizes (catalog UTF-8; inspection all three encodings), 48 expected inspection diagnoses plus 12 separate public-browser diagnosis checks and 35 real clicks. Normal open/step 10 s, basic file 2 MiB, batch file 1 MiB/1,000 rows/10M work. Retain finite failure and reuse controls; no latency bound or compatibility denominator.
- **R5, REPORT:** [Review203](record:///review.md?card=project&v=203) binds G49 plus 17 REPORT postimages via WR184, 18 selected app/helpers and separately installed J33. D100 regenerated six fixtures and native receipt `b3b4a56adde878a7f5c7103a10ac3486a30d59b1ab3166afd41103c9b9778544`; no new native run in composite or old runtime transfer. Preserve rejected 5,641-entry inventory/cache and library hash failure. Two sizes/all three encodings with ordinary grouped MATERIALIZED CTE + ORDER/LIMIT, physical correlated EXISTS and bounds/index controls; not repeated-reader or retained-VALUES EXISTS. Node HTTP profile: 168 typed/five-field API runs, 12 diagnoses; real Chromium UI 24 batches/672 comparisons/48 diagnoses, work cap and entry preabort/reset then new connection. Normal REPORT settings were 10 s open/step, 1 MiB, 1,000 rows and 10M work; API mid-work used defaults (64 MiB/1M rows/10M work) without API timeout. Separate public API abort at reached child `random()` verifies saved error/reset/rebind/reuse, not UI mid-work timing. D135 found 89 prior paths unchanged and additions only; Python verified six REPORT bodies/panels but ran **no REPORT SQL**. Node/Python framing/MIME differ; successful Fetch does not transfer negatives. Credit all three finite lanes only with exact applicable runtime/app/SQL/binds/options/fixtures/oracle/tool/environment; exercise missing or changed seams on the designated distribution, not a repeat of V's accepted handoff.
- **R6:** Exact private tar and actual offline scripts-disabled consumer install, 154 members/75 JS/77 declarations, strict TS 5.9.3 NodeNext named ESM; no hidden query backend in checked closure. Python 3.12.3, Chromium 148.0.7778.96/Linux, Playwright 1.60.0, Node 24.18.0 tooling; 123 exact successful bodies (78 JS), four expected 404s, 15 snapshots; focused 475 GET/200s over real loopback Fetch. Final channel metadata, exports, contents, install instructions and final build/tar/install/served app/runtime/workload binding remain due. Local dry-run is not registry validation; Chromium-first evidence does not narrow the product promise.
- **Actual orchestration:** REPORT four serial 100 s watchdogs plus 3 s grace; focused C34 outer 100 s plus grace with 15 s case/5 s navigation watchdogs; quickstart outer 150 s plus separate diagnostics. Do not equate any of these exits with compliant final orchestration. Keep the existing serial 100 s/file, ≤80 files, independent 600 s/batch and prerequisite/grace contract and report actual final accounting.


### Retained C34/J33 follow-up evidence through Review222

These are separately reviewed checks on the retained installed closure, not a
new build, postlanding install, final artifact or rescore of the C34 runs above.
Reuse requires the applicable runtime/fixture/oracle/caller/options/environment
identities in the cited reviews; preserve their original nonpasses and bounded
replacements.

- **R3 acquisition:** [Review209](record:///review.md?card=project&v=209) separates real Node Fetch identity/gzip successes, announced-length and decoded-body cap rejections before handle publication, response cleanup and recovery. [Review210](record:///review.md?card=project&v=210) reaches caller cancellation and a separate positive *open* deadline during a pending identity-body read; not mid-step expiry. [Review211](record:///review.md?card=project&v=211) distinguishes missing, empty and interrupted HTTP bodies from complete responses and successful recovery. Node evidence does not substitute for the outstanding sandboxed, web-security-enabled Chromium check with a fresh profile and two owned origins for CORS/default credentials.
- **R3 storage:** [Review222](record:///review.md?card=project&v=222) accepts one forced covering/noncovering pair on the prior J33 install and intact WR184 UTF-16BE fixture (fourteen 4 KiB pages). Both position on secondary leaf root 3 and return TEXT `key-0001` and INTEGER `1`, matching pinned typed results through DONE. The four opens use actual loopback GETs in Node, with finalize/close, not reset/rebind or browser transport. Only the noncovering step reorders secondary slots 1 then 0 into the composite key, exact-seeks primary leaf root 2 and separately demands field 3, including the exact 1,280-byte overflow BLOB. Comparison payloads during seek are separate from that field demand. Untapped runs confirm results, not path or timing; storage reads resident bytes, not per-page HTTP. No interior descent, unforced selection, corruption/limit, all-size/encoding or browser credit.
- **R4 admission and lifecycle:** [Review212](record:///review.md?card=project&v=212) qualifies direct failed finalize, ordinary BUSY and deferred close in its two lanes; [Review213](record:///review.md?card=project&v=213) qualifies copied BLOB output ownership; [Review214](record:///review.md?card=project&v=214) qualifies public prepare admission; [Review215](record:///review.md?card=project&v=215) qualifies eight pre-Fetch open rejections and valid reopen/close controls; [Review216](record:///review.md?card=project&v=216) qualifies six SQL/stored-schema parser-bound pairs. None makes D137 a malformed-SQL or direct failed-finalize run.
- **R4 reached work and recovery:** [Review217](record:///review.md?card=project&v=217) bounds sliding-window SUM private bytes; [Review218](record:///review.md?card=project&v=218) bounds public result-value bytes; [Review219](record:///review.md?card=project&v=219) reaches selected-IN persistent seek/advance before dispatch work exhaustion; [Review220](record:///review.md?card=project&v=220) distinguishes grouped concat accumulator growth failure from sorter admission and result limits; [Review221](record:///review.md?card=project&v=221) applies the same one-unit cap at VM dispatch on the unexpired binding and inside the expired saved-SQL planner before replacement installation. Fail cleanup still runs; no current row, stable handle/tail/parameter/full metadata, sibling statement success and sticky step/reset error within each lane. With normal work and no further bind, the same handle returns all 900 expected typed ordered rows through DONE, then reset/finalize/close. This is one complete fixture-backed Node run on one UTF-8 STAT4 image; the intake miss and truncated-stack nonpass stand, and readback was not a rerun. These are bounded lanes, not a refund, quota parity or full lifecycle claim.

### Review16 public workload controls (R4/R5/R7; no gate closure)

Root Reviews153–156 qualify four focused controls, not the normal workload
panels. All used authenticated subsets of Review16
`300f7ce7b18cf7236a6c85fabf7a56bcb4ab2b9c`, tree
`dbfe324d5b15486eaa8dff177d66991477092a46`: 70 `src/` files (tree
`5a547077111f9003983c2f23e0d964c817badf52`), package/lock and original workload
inputs, not an installed distribution. Those tracked inputs are byte-identical
in the private ledger parent U47. Per-path and carrier identities: report
81 files [U48](record:///status.md?card=card-u&v=48), inspection 81 files
[U50](record:///status.md?card=card-u&v=50), catalog 78 files
[U51](record:///status.md?card=card-u&v=51); per-image hashes and harness pins
are in the run receipts below. All originals under `examples/browser/{report,inspection,catalog}/`
use physical 4096-byte pages; the report and inspection images each use UTF-8,
UTF-16le and UTF-16be (tags 1/2/3) at both scales; catalog is UTF-8 only.

| Original inputs and native answers | Accepted public control and receipt |
|---|---|
| **Report:** 16,384 / 40,960 B per encoding. `expected.json` SHA-256 `b3b4a56adde878a7f5c7103a10ac3486a30d59b1ab3166afd41103c9b9778544` ([Review112](record:///review.md?card=project&v=112), `test/demo/report-capture.py`). Grouped/HAVING MATERIALIZED CTE with outer `ORDER BY revenue DESC,employee LIMIT ?2`. | **Same-handle reset** ([Review153](record:///review.md?card=project&v=153)): with `maxRows=3`, INTEGER `(1,6)` yields three exact ordered rows of six, step four throws `limit`, and no row is readable. Repeat step and first reset throw the identical saved object. Clear/rebind `(2,3)` immediately on the same statement and connection: three exact rows then explicit DONE, finalize and close. The changed third row on the small images distinguishes recovery from prefix replay; equal larger prefixes are expected. [Run](work:///cards/card-t-al/processes/proc-b9534b8a5c2b/stdout.log) · [162-event comparison](work:///cards/card-t-al/processes/proc-2ccd8254b697/stdout.log). |
| **Same report inputs**, separate execution. | **Direct failed finalize** ([Review154](record:///review.md?card=project&v=154)): same three-row prefix and fourth-step failure/no row; no reset. Finalize throws the original object, then old-handle step reports a different `misuse: statement is finalized`. Fresh prepare of identical SQL on the same connection at the unchanged cap checks metadata, `(2,3)`, all three rows and DONE, then fresh finalize and normal close (no live registration). [Run](work:///cards/card-t-al/processes/proc-f673f0d41c5d/stdout.log) · [150-event comparison](work:///cards/card-t-al/processes/proc-2ad2a645de5b/stdout.log). |
| **Inspection:** 57,344 / 667,648 B per encoding, WR primary root leaf/interior by scale. `expected.json` SHA-256 `b2d1089c4c4c7f8e895a1043b40dcc15c7d57c5bbbcb25131139707d31112f3a` ([Review127](record:///review.md?card=project&v=127), `test/demo/inspection-capture.py`). | **Mixed to WR reuse** ([Review155](record:///review.md?card=project&v=155)): `maxRows=2`; original `mixed`, INTEGER `1`, publishes two of six rows (signed int64 max/min values), then third-step `limit`, no row, identical repeat-step/reset error. Clear/rebind `7` on that handle for empty DONE and finalize. On the same connection, fresh original `wr` with INTEGER `(1,2)` delivers two typed rows with full overflow TEXT/BLOB (2,880 UTF-8 / 1,280 B per row), then explicit DONE at cap, finalize and close. Empty recovery alone would not demonstrate nonempty delivery. [Run](work:///cards/card-t-ak/processes/proc-69c252d993be/stdout.log) · [150-event comparison](work:///cards/card-t-ak/processes/proc-e9bed0ca5124/stdout.log). |
| **Catalog:** 28,672 / 225,280 B, 7/55 pages. `expected.json` SHA-256 `80d13b1c1b147cda09164345106364b29cd274471f07e412b4c4ce4886136a54` ([Review124](record:///review.md?card=project&v=124), `test/demo/catalog-capture.py`). Original 210-byte Album/Track browse SQL ordered by Name/AlbumId/TrackId. | **Artist rebind** ([Review156](record:///review.md?card=project&v=156)): `maxRows=4`; INTEGER `[1,1,8,0]` publishes four of eight rows (TrackIds `18,12,11,16`), then fifth-step `limit`, no row, identical repeat-step/reset error. On the same statement and connection, clear and fully rebind `[2,1,8,0]`: exact typed rows `2,3,5,4`, explicit DONE, finalize and close. Only artist value changes; no floor/LIMIT sensitivity or split-tie qualification. [Run](work:///cards/card-t-ap/processes/proc-28ac9c939b92/stdout.log) · [82-event comparison](work:///cards/card-t-ap/processes/proc-30ea9c62568d/stdout.log). |

**Settings and closure.** Node 24.18.0 public `src/index.ts`, one checked
fixture-backed GET per image with explicit `omit`, 10 s open/step, 1 MiB file
and 10M work limits. Six serial children per report/inspection control, one
serial file for both catalog images; 100 s/file under independent 600 s batch
ceilings with termination grace. The native typed rows and five-field positional
metadata come from the metadata-enabled [SQLite 3.53.4 profile](../reference/sqlite/manifest.json),
SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`,
library SHA-256 `f25939901729cede1f66585999ca74c7ae9be57e298b87a5485ea5558d60cbcf`;
those answers do not implement or qualify the host cap. Runtime closure includes
public entry/open/prepare and bind/column/registration, schema/storage decoding,
resolver/SELECT/WHERE and VDBE publication/cleanup: report callable `Once`/
ephemeral fill vs outer sort/LIMIT delivery; inspection mixed scan and WR key/
overflow read; catalog joined producer and sorter OFFSET/LIMIT drain. See the
source and caller excerpts in each review. The [API](api.md#lifecycle-and-cleanup)
and [map](SQLITE_SOURCE_MAP.md#sort-compound-and-aggregates) distinguish SQL
bounds from `ResultRow` checking the host count before publishing a row window
and `Halt` allowing DONE at the cap. The failed step saves the primary `limit`
(`statement exceeds maxRows`, null SQLite code); column access then reports
`misuse: no current row`. Reset restores prepared state before reporting the
primary, while finalize releases and deregisters before reporting it. Compare pinned
`vdbe.c:OP_ResultRow`, `vdbeapi.c:sqlite3_reset`/`sqlite3_finalize` and
`vdbeaux.c:sqlite3VdbeReset`; host limits and JS error identity are adaptations.

**Reuse and remaining evidence.** Reuse each receipt only with documented
applicability of its reached API/runtime, lowering/delivery, storage and lifecycle
closure, exact SQL/binds, harness/runner/assertions, physical images, golden and
oracle/profile, settings and environment. Native answers can be reused separately
when those answer inputs match; assess drift and recheck affected/combined seams,
not unchanged panels. These are observed public effects, not internal reprepare,
private-budget refunds, cancellation, capped-tail success, transport/CORS/default
credentials, or coverage of other materializing/WR paths. Keep the normal U38
panels ([inspection](record:///review.md?card=project&v=128),
[report](record:///review.md?card=project&v=129),
[catalog](record:///review.md?card=project&v=133)), the catalog floor/LIMIT/split-tie
[supplement](record:///review.md?card=project&v=126), and [correlated report
cancellation](record:///review.md?card=project&v=131) separate. R4's other lifecycle, parser/schema and
populated materializer controls remain due. R5/R6 still require applicable normal,
supplemental and controlled full two-scale workload evidence on the final installed
bytes, with real HTTP/Fetch and Chromium; historical installed artifacts do not
transfer. R7 still requires candidate freeze identities, drift and outcome/red
accounting, and an independent readiness decision. No support change or shared-tip
claim follows.

### Review16 mid-work cancellation and binding-retaining recovery

These three source-level controls add evidence separate from the four cap
controls above and the correlated U38 result. They used exact Review16
`300f7ce7b18cf7236a6c85fabf7a56bcb4ab2b9c` / tree
`dbfe324d5b15486eaa8dff177d66991477092a46` with the original p4096 images
and corresponding pinned SQLite 3.53.4 typed goldens identified above. Each run
receipt binds the carrier, tracked subset, per-image identities and observer
versions. Public TS on Node 24.18.0, one checked fixture-backed GET per image
with explicit `omit`, 10 s open/step, 1 MiB file limit, 1,000 rows and 10M work;
100 s/file under an independent 600 s batch ceiling with grace. The in-process
inspector verified the live caller and read actual state inside the first step,
removed the breakpoint, requested one abort and resumed without writing VM state.
The goldens govern typed SQL results and positional metadata, not host cancellation.

- **Catalog — joined payload staged in sorter** ([Review158](record:///review.md?card=project&v=158)). U51's 78-file subset, both original UTF-8 browse images, original 210-byte SQL, INTEGER `[1,1,8,0]`. At `private-state.ts:124:18` with `vdbe.ts:10553` on stack, the sorter snapshot already contained eight staged joined records (sample Album 1 / Track 1 and exact title). This is after awaited inserts and before merge/delivery; the first charged key comparison checks the signal before comparing. No completed comparison count is inferred. Binding-retaining replay delivered TrackIds `18,12,11,16,999991,999992,10,1` and DONE; distinct reset/clear/refill `[2,1,8,0]` yielded `2,3,5,4` and DONE. [Observer](work:///cards/card-t-ap/public/review16-catalog-cap/cancel-observe.mjs) · [instrument](work:///cards/card-t-ap/public/review16-catalog-cap/cancel-checkpoint.mjs) · [run](work:///cards/card-t-ap/processes/proc-10a80053c08d/stdout.log) · [120-event comparison](work:///cards/card-t-ap/processes/proc-767a1a38ebda/stdout.log). The initial Python reconciliation failed at syntax before any comparison; only the reader was corrected, not the sole SQL run.
- **Inspection — computed result not yet published** ([Review159](record:///review.md?card=project&v=159)). U50's 81-file subset, both original sizes at UTF-8/16le/16be, `SELECT id,value FROM mixed WHERE id>=?1 ORDER BY id`, INTEGER `1`. At `#checkControl` (`vdbe.ts:11129`, dispatch caller `10320`), pending PC 5 `ResultRow` had width two, registers already contained INTEGER `1` and `9223372036854775807`, and row window was zero. This proves evaluated values before publication, not a cursor/overflow read trace. Replay matched six typed rows/image and metadata before and after the interruption. [Observer/source](work:///cards/card-t-ak/processes/proc-eacf1f5bb9f6/stdout.log) · [qualified run](work:///cards/card-t-ak/processes/proc-a0c41858de94/stdout.log) · [126-event comparison](work:///cards/card-t-ak/processes/proc-06b5223d1faf/stdout.log). The [exit-1 first attempt](work:///cards/card-t-ak/public/review16-cap.mZDPEv1Q/cancel-small-UTF-8.jsonl) opened and prepared small UTF-8, then failed the stale zero-based breakpoint-line assertion (11128 versus 10319). No step, abort or recovery; the other five images were unrun. The qualifying attempt corrected the instrument, not SQL or assertions of public behavior.
- **Ordinary report — retained group before outer sort/output** ([Review160](record:///review.md?card=project&v=160)). U48's 81-file subset, both original sizes at UTF-8/16le/16be, original grouped/HAVING MATERIALIZED CTE with outer `ORDER BY revenue DESC,employee LIMIT ?2`, INTEGER `(1,6)`. At the dispatch caller `vdbe.ts:10320` of `#checkControl`, `AggReset` PC49 was pending after awaited `IdxInsert` PC48. Cursor 33 owned sequence 0 `(SQL NULL, INTEGER 7)` inside the `Once`/`Gosub` fill; cursor 45 (outer sorter) was open but empty, with outer insert downstream, and no `ResultRow` had dispatched. The earlier private-control caller `11147` was skipped: its pause does not prove completed insertion. Earlier group input sorting is not outer sorting. Replay matched six ordered rows/image (including exact large INTEGERs) and positional metadata before and after. [Observer](work:///cards/card-t-al/public/review16-report-cap.6QeZl5ww/control-cte-cancel.mjs) · [qualified run](work:///cards/card-t-al/processes/proc-f8854f517ecf/stdout.log) · [150-event comparison](work:///cards/card-t-al/processes/proc-a8ffff461f62/stdout.log).

  **Report reds retained:** [attempt 1](work:///cards/card-t-al/processes/proc-49c35a5599a0/stdout.log) used `Insert` instead of `IdxInsert` and missed the checkpoint; [attempt 2](work:///cards/card-t-al/processes/proc-204b1ea7bcba/stdout.log) reached the dispatch observation but used an INTEGER getter on a non-INTEGER field before recording the payload; [attempt 3](work:///cards/card-t-al/processes/proc-e2150afe7ac3/stdout.log) recorded `(NULL, INTEGER 7)` but wrongly required an INTEGER employee. Each launched only small UTF-8, produced one uncancelled ROW and exited 1: zero aborts, no asserted sticky/reset/recovery/DONE/finalize/close, five unlaunched images each. Attempt 4 fixed only the observer and did not erase those attempts.

**Public failure and cleanup.** In each qualifying case the first step rejected
with public `JSQLiteError` (`cancelled`, `statement execution was cancelled`,
null primary/extended codes, matching distinctive cause), not ROW or DONE;
column access reported `misuse: no current row`. Signal-free repeat step and
first reset threw the identical saved object. The VM checks the signal before
further work/publication, saves the primary error, halts and releases active
admission. Reset clears execution state and rewinds to prepared before reporting
that error, retaining the bindings. Same statement and connection then recovered
without another reset, clear, bind, prepare or open, through exact typed output
and explicit DONE, with successful finalize after recovery and normal close.
See the [API](api.md#lifecycle-and-cleanup) and [host-control map](SQLITE_SOURCE_MAP.md#vm-host-delivery-control-boundary).
Pinned `vdbe.c:OP_ResultRow`, `vdbeaux.c:sqlite3VdbeReset` and `vdbeapi.c:sqlite3_reset`
map publication/rewind and reporting order, not AbortSignal or JS exception
identity. For the report, pinned `select.c:8100–8139` maps callable ephemeral
fill/return separately from downstream delivery.

**Applicability and gaps.** Match the reached compiler/VM/storage/API and
lifecycle closures (joined sorter/charged comparator, mixed projection/dispatch,
callable fill/private insertion), exact observer and checkpoint caller/location,
SQL/binds, fixture/golden/oracle, settings and environment before reuse. Reassess
affected and combined paths on drift; do not replay settled panels for enrollment.
No generalized interruption latency, private-budget refund amount/timing, direct
finalize of a cancellation-failed handle, real HTTP/CORS/default credentials or
installed browser/workload evidence. The final installed two-scale workloads,
paired gzip teardown/reopen and applicable populated-state refund/lifecycle
controls remain due. No support change, candidate freeze or gate closure.

### Review16 direct disposal and logical refund after CTE cancellation (R4/R7)

[Review162](record:///review.md?card=project&v=162) adds **direct finalize**, not
Review160's reset/reuse or Review154's direct finalize after a cap. On the exact
[U48](record:///status.md?card=card-u&v=48) Review16 81-file subset, both original
report sizes (16,384 and 40,960 bytes) ran in UTF-8/16le/16be under the source
settings above (+5 s grace for both watchdogs). The ordinary MATERIALIZED report
used INTEGER `(1,6)` and the populated fill checkpoint above: `10320 → 11129`
after awaited `IdxInsert` PC48, pending `AggReset` PC49, cursor 33 holding
`(NULL, INTEGER 7)`, outer sorter 45 empty. The observer read state and aborted
the live signal once; it skipped the earlier reversible callback at `11147` and
neither wrote VM data nor injected an exception.

The step rejected with public `JSQLiteError` (`cancelled`, `statement execution
was cancelled`, null SQLite codes, image-specific cause), no ROW/DONE and no
current row. Direct finalize without repeat step or reset threw the identical
object; the next old-handle step was distinct finalized misuse. Fresh same-
connection prepare with INTEGER `(2,3)` matched 18 ordered rows/36 INTEGER BigInt
cells, and matched 120 positional metadata fields in total (two prepares per
image), then explicit DONE, fresh finalize and normal close without more old-handle
cleanup. Fresh prepare tests active-operation release; noncascading close tests
statement deregistration. Cursor/register/bind releases are source-inferred, not
refund measurements. [Six exits and pinned inputs/transcripts](work:///cards/card-t-al/processes/proc-e83408e42ec3/stdout.log) ·
[6 × 24 events](work:///cards/card-t-al/processes/proc-b87ebdeed498/stdout.log).
The three Review160 observer reds above are separate, not cases of direct disposal.

[Review163](record:///review.md?card=project&v=163) measured **only the original
16,384-byte UTF-8 image** (`07696b36a68abdf4e2aa232219292b7b3441713b25e362bf33e441f8e0026b15`),
with the same subset, SQL/binds, checkpoint, settings and [Review112 golden](record:///review.md?card=project&v=112).
The five companions were authenticated, not measured. The observer retained the
actual `#privateBytes` object shared by the CTE cursor and both sorters and matched
its snapshots to `st.privateAccounting()` (owner 2). Used/charged/refunded bytes
were `821/1031/210` live, `0/1031/1031` after step rejection **before** finalize,
and unchanged after direct finalize threw. The live census was cursor 8 bytes
(one reference), producer sorter 788 (19 entries) and Mem 25; outer sorter,
packed records and scratch were zero. The discharge predicate failed live and
passed at both settlements: halt refunded all 821 outstanding logical bytes by
rejection, finalize added no refund. This is not heap/GC or native-allocation parity.
[Qualifying receipt](work:///cards/card-t-al/processes/proc-2ab0edb9dbdb/stdout.log) ·
[27 events](work:///cards/card-t-al/processes/proc-795ee585d0b7/stdout.log) ·
[24 unchanged public events](work:///cards/card-t-al/processes/proc-39f365537b6e/stdout.log).
[Attempt 1](work:///cards/card-t-al/processes/proc-9c1fe6d6ea2b/stdout.log) compared
cursor-only 796 with 821 and pinned the old wrapper: exit 1, zero aborts, an
uncancelled ROW and no settlement. Terminal effects were checked before the
separate corrected attempt. The [first readback error](work:///cards/card-t-al/processes/proc-a0ce221d3240/stderr.log)
required unused golden binds; only the reader was corrected.

**Reuse limits.** These are two bounded source controls. Match the reached
compiler/VM/storage/API and lifecycle closure, exact observer/caller/checkpoint,
SQL/binds, fixtures/golden/oracle, settings and environment; reassess affected
and combined paths on drift, without enrollment replay. Pinned SQLite 3.53.4 is
the typed SQL oracle, not the oracle for JS cancellation, identity or accounting.
No other-image refund, dual-failure, latency, real HTTP/CORS/default credentials,
installed workload/package/Chromium or support credit. Review134's 43/43 physical
materializer matrix remains separate and does not measure this report.

### Open secondary-cleanup diagnostic discrepancy (R1/R4/R7)

[Review164](record:///review.md?card=project&v=164) approves a **design and handback
only**. The [API](api.md#lifecycle-and-cleanup) promises attachment of detected
secondary failures without replacing the saved primary. Review16 `vdbe.ts:11029–11056`
drops the step halt diagnostic and throws the saved error before exposing later
diagnostics; `11152–11166` retains at most one guarded diagnostic, can lose thrown
`null`, and leaves some releases unguarded. An independent release can be skipped
or the primary displaced if a release throws. Neither a simultaneous failure nor
a lost refund was observed in the controls above. The contract is not weakened;
`readonly cleanupErrors?: readonly unknown[]` is **proposed, not shipped**.

Preserve mapped primary identity on failed/sticky step and consuming reset or
direct finalize, including fields and opaque cause. Expose actual secondaries in
detection order as runtime-read-only snapshots, absent without secondaries;
collect occurrences once, without value deduplication or mutating old snapshots.
Capture returned diagnostics and thrown values by presence, not truthiness; with
no execution primary, report the first cleanup failure, retaining its original
value. Attempt later independent releases without retrying detached destructors;
settle normal Halt/exhaustion once and keep cleanup-only completion sticky.
Release active admission and invalidate row before failed-step reporting; rewind
and retain binds on reset; retire/deregister on finalize and attempt applicable
last-zombie disposal before reporting. Audit expired-program replacement and
applicable unpublished-prepare/zombie boundaries without widening the repair.

Original [[card:card-h-b]] under [[card:card-h]] owns VM/registration implementation;
[[card:card-h-d]] independently qualifies lifecycle, [[card:card-b]] owns the
public API, and [[card:card-t]] owns caller/combined applicability. H revision 58
has a real dependency on [[card:card-g]] (G revision 297 failed; G98's scoped
landing does not satisfy it). Resolve H→G legitimately and obtain positive H-B
admission with exact owner-designated readable baseline and supported workspace,
scratch, inputs and toolchain. Historical H-B DONE and AL's subset confer no
author handoff or dependency completion.

Require nonauthor verification on changed bytes: primary-only, primary plus halt
fault, saved primary plus reset fault, and on a separate handle saved primary plus
direct finalize fault. Cover returned/thrown values (including sentinel-like
values), identity/cause, ordered immutable snapshots without sticky duplication,
cleanup-only Halt/exhaustion/reset/finalize, ordinary success and affected callers.
At actual owning releases use a private seam, not a public injection option;
verify later independent cleanup, no duplicate destructor, row invalidation,
READY with retained binds and clean reuse, terminal misuse, ordinary close and
last-zombie disposal on the reached path. Update declarations, documentation and
source mappings with the implementation. Record exact changed source/tree,
harness, inputs/options/commands and reached outcomes, declaration/build and
affected regression checks within PLAN's serial 100 s/file, ≤80 files/batch,
independent 600 s ceiling and grace. This JS contract is not native differential
credit. No runtime patch, fault replay, gate closure or shared advance follows.

### Landed grouped ORDER correction

[L Review16](record:///review.md?card=card-l&v=16) independently accepts the bounded
Stage 3 goal and the grouped ORDER correction. The [owner landing receipt](work:///cards/card-l-b/processes/proc-4e1900251c75/stdout.log)
records the four-commit fast-forward from U38 to
`300f7ce7b18cf7236a6c85fabf7a56bcb4ab2b9c` / tree
`dbfe324d5b15486eaa8dff177d66991477092a46`; the
[independent reconstruction](work:///cards/card-l-e/processes/proc-e78863028559/stdout.log)
verified the exact six-path tree. Preserve Reviews111/113's five historical wrong
orders per encoding (two comparator, three false elision), not bag differences.
The fix separates effective ORDER comparator from value registers, checks linked
COLLATE before binding equality, and requires actual producer slots/order rather
than equal payloads. The [guide](TRANSLATION.md) and [source map](SQLITE_SOURCE_MAP.md)
cover the upstream GROUP-mode slot match and distinct final-delivery recheck.
Exact-tree independent results: 37/37 per encoding including the originals,
315/315 focused TAP, TypeScript 5.9.3 and indexed whitespace; overlapping controls
are not additive. No broad suite, separate GROUP resource suites, real HTTP,
installed/browser, generic Window or release credit. Prior failed custody and
companion-batch failures remain in Review16.

ORDER is no longer awaiting landing. The inherited retained-derived GROUP inside
scalar/EXISTS prepare refusal is still open (T with expression-subquery and
source owners). S/T still own actual WHERE/index order, early sorter setup/removal,
LIMIT and allocation/error order, and simple Count. A9's named-CTE and unordered
ALL width sites stay separately accountable; CF03 and ordered compound width
require their own controls. Review16 removed the sequencing prerequisite, not
substantial SELECT emission extraction. Keep dispatch/state in the VM, shared
contracts neutral, and validate remaining moves with mapped source, guide and
bytecode/conformance/type/build checks. See the [later bounded SELECT slices](#landed-select-scope-and-residuals)
and [WR settlement](#without-rowid-prior-private-hold-and-bounded-landed-settlement).
Other submitted defects, W→M dependency, exact A18-only X and the
stored-view/refusal/unknown-effect holds
survive. **1.0 remains NOT READY; R1–R7 remain open.**

### Historical nested producer prepare failures

See [landed scope and residuals](#landed-select-scope-and-residuals) before acting
on the original handback below. Review171 closes the demonstrated nested-star
prepare/descriptor and saved-predicate binding paths, not Review145's separate
retained-filter comparator or all linked flatten admissions.

[Reviews145](record:///review.md?card=project&v=145) and [146](record:///review.md?card=project&v=146)
accept diagnoses on the landed Review16 baseline above, not fixes. Both expose
consumers assuming a resolved slot has a syntax reduction. They fail at different
prepare stages: neither is a measured wrong row or sorter execution failure.

- **145 — retained-filter comparator.** The [baseline run](work:///cards/card-t-c/processes/proc-a9635b753864/stdout.log)
  was 18/21: all three membership cases (UTF-8, UTF-16le, UTF-16be) throw in
  `compileRetainedFilter → compileResolvedTableProducer → compileChild → compileInnerTableSelect`
  (`vdbe.ts:4843`). Clause reduction succeeded; the first failing consumer lowers
  the selected result expression for comparator semantics, not the key's value
  (copied from its result slot). The exact slot/match form and where reduction
  went missing are not established. The 18 cleanup controls do not reach the
  failed cases' metadata, membership or lifecycle tails. Keep the three separate
  source-observer and nine VM owner-boundary reds. The failure repeats on the
  private [DISTINCT Mem correction](record:///review.md?card=project&v=144);
  it is inherited there, neither caused nor fixed by that correction.
- **146 — nested transient descriptor; observer #6.** On the hashed view-free
  p4096 UTF-8 image against metadata-enabled pinned SQLite 3.53.4 ([Y33](record:///status.md?card=card-t-y&v=33)),
  qualified-star flatten and retained LIMIT/post-filter cases fail in `resolveNested`
  (`resolve.ts:896`): declared-type construction sends an absent reduction to
  `resolvedExpressionMetadata` before either legacy ordinal guard, even without
  ORDER. No Program exists for the failures; invalid ordinal 7 also gets the
  TypeError, not prepare code 1. Direct expansion gives six slots; explicit
  AS-named controls reach both legacy guards but do not prove expanded-width
  handling after repair. Their finalized Programs distinguish `k` key from `id`
  payload and retained LIMIT from the saved outer filter. Keep the stale #6
  spelling assertion's red and the separate #10/#13 reds; the 37/52, 13/36 and
  19/22 agreement counts are from distinct UTF-8 panels, not pooled or UTF-16
  credit. Unaliased binding, legacy `TRUE`, linked flatten admission and
  comparator-affinity parity are separate qualifications, not passes.

**Handback — [[card:card-t]] coordinates [[card:card-t-c]], resolver and physical
ORDER owners.** On an unaffected, independently admitted Review16 base, with
original fixtures/expectations and pinned oracle, preserve original reds and
prove both paths independently on materially corrected bytes: clean prepare for
valid cases, typed membership/rows and specified order, positional metadata,
error phase/code and precedence, and reset/finalize/reuse across all encodings.
For 145 retain the original outer WHERE/ORDER and slot/non-slot controls, inherited
and explicit COLLATE, direction and NULL placement. For 146 carry expanded slot
name/type/origin, affinity/collation and source identity into flatten and retained
consumers. Cover star vs named/unaliased lists, no ORDER, valid 2/invalid 7, alias,
`TRUE`/`2+0`, COLLATE, retained LIMIT-before-filter admit/reject and enclosing
continuation, distinguishing the linked physical route. In finalized Programs
check key versus payload, comparator, bounds and continuation where applicable;
replace #6 with live assertions, not a regex update. Preserve the landed grouped
ORDER correction. Do not fabricate reductions, default lost collation, rebind
against parent width or narrow admission as closure.

These share the resolved-slot contract with [A9 and ALL-02](#november-source-fidelity-findings)
and [Review138's ordered compound width](record:///review.md?card=project&v=138),
not their callers or evidence: Review138 reaches a lexical-width reject in
ordered compound Output; Review146 does not reach either legacy guard. Neither
closes named-CTE width, unordered ALL, CF03 or the retained-derived GROUP
scalar/EXISTS refusal above. Reuse applicable controls without counting another
width failure or crediting a single fix to both diagnoses.

### Historical MATERIALIZED compound CTE findings (R1/R2/R7)

Review171 settles the demonstrated descriptor lineage, arm-local WHERE and
physical width-one/two reader witnesses below, not every fallback WHERE or
reader topology. See [landed scope and residuals](#landed-select-scope-and-residuals)
for current action; retain the original handback as evidence, not a replay queue.

[Review166](record:///review.md?card=project&v=166) and [Review167](record:///review.md?card=project&v=167)
confirm diagnoses only on detached Review16 (`300f7ce7b18cf7236a6c85fabf7a56bcb4ab2b9c`,
tree `dbfe324d5b15486eaa8dff177d66991477092a46`). All witnesses used one view-free
UTF-8 p4096 `storage-p4096.db` (SHA-256 `3cdc53b8de52dc3f0ca055d2b87f7c318df4cd58fe61cd6393c610d9132ff0ec`),
public TS on Node 24.18.0 with fixture Fetch, and read-only pinned SQLite 3.53.4
with `ENABLE_COLUMN_METADATA` ([input/oracle receipt](work:///cards/card-t-y/processes/proc-9dbaa5d55eff/stdout.log)).
These are not UTF-16, HTTP, installed, or broad topology results. Capture success
is not parity; profiles and finalized Programs are not per-PC execution counts.

- **Public descriptor lineage — one release-blocking defect.** The literal-tail
  witness (`SELECT x FROM c UNION ALL SELECT id FROM storage_values WHERE id=3
  UNION ALL SELECT 8` inside `m`) prepares on both: TS publishes
  `(x, INTEGER, main, storage_values, id)`, native `(x, NULL, NULL, NULL, NULL)`.
  The two-position contrast keeps left names `display_a,display_b`; with source-free
  middle `(7,9)` and terminal physical `id+5,k`, TS reports `INTEGER/main/storage_values/id`
  twice, native four NULLs then `TEXT/main/storage_values/k`. Single-arm MATERIALIZED
  `id+5,k` agrees on both descriptors and the sole typed row via the outer linked
  producer, not outer fallback publication. The mixed witnesses agree on typed
  rows in both cycles, DONE/reset/replay/finalize and zero TS cursors at DONE;
  order is not guaranteed. The literal-tail helper initially exited 1 after
  capturing the public tape because its raw compiler call skipped ordinary CTE
  lowering; the corrected [Program readback](work:///cards/card-t-y/processes/proc-5cb8bade991f/stdout.log)
  was not a public rerun and shows the represented fill/delivery chain, not a fill defect.
  Fallback caches first-carrier `compoundArmColumns` at `vdbe.ts:7332` and publishes
  by consumer slot at `7376`. Pinned `select.c:columnTypeImpl` follows the resolved
  cursor to the attached producer's matching EList slot in its own SrcList.
  Repair attached positional lineage, not names, affinity/collation or row type;
  neither blanket nulling nor a global right-arm rule meets the contrast.
- **Wrong-source terminal WHERE — separate prepare defect.** In the [nested original](work:///cards/card-t-y/processes/proc-569001b8514e/stdout.log),
  left `c(a,b)` and terminal physical `WHERE id=3` are arm-local, but the compound
  carrier combines left FROM/EList with terminal WHERE. `7332 → compoundArmColumns:6228 → resolveTransientArm:6293`
  binds `id` against `c`: SQLite-category `1/1 no such column: id`, no handle,
  metadata or fill. Replacing `id+5` with `8` still fails. Native prepares with
  the expected descriptor pair and three typed pairs. Fix owning arm context and
  preserve the predicate, clause ownership and prepare/error order; changing
  published fields alone cannot correct binding.
- **Width-two retained reader — separately reached admission gap.** The [bound-name diagnostic](work:///cards/card-t-y/processes/proc-d03929220d11/stdout.log)
  exposes `c(id,b)`, bypasses the earlier lookup failure and reaches the nonaggregate
  retained-reader guard (`vdbe.ts:7363 → 6260 → select-union-all.ts:149–151`):
  prepare `unsupported`, null codes, `this compound CTE arm is not implemented`.
  Native succeeds with the three typed pairs and descriptor pair. Correct the
  represented width-two producer admission and prove live payload/destination
  ownership; the original never reached this guard, the later width guard was
  unexercised, and arbitrary widths are not qualified.
- **R7 observer red, not product execution.** In [owner-boundary TAP #10](work:///cards/card-t-c/processes/proc-a9635b753864/stdout.log#L3228),
  assertions 99–105 hold; line 106 searches the old `vdbe.ts` anchor moved with
  `compileCteUnionAll`. Line 107 fails the positive physical-arm/ephemeral assertion
  on an empty slice; 108's exclusion is masked and would be vacuous, and 109's
  first/terminal-arm checks are masked (supported only by separate lexical inspection).
  No SQL ran in this test. Original conformance owner to retain the red and document
  a separate replacement testing resolution independently of finalized Program
  ownership and behavior, not a moved regex or fixed PCs. Not scalar-child #10/#13.

**Handback.** [[card:card-t]] coordinates [[card:card-t-c]] for fallback descriptor
publication and live producer admission, with parser/resolver owners for arm-local
binding. Environment owner must independently admit the unaffected original-author
workspace, scratch, toolchain and execution paths outside Brief71/73; diagnosis and
supplier custody confer no access or transfer. On exact corrected bytes require
nonauthor checks of the original literal-tail, two-position, single-arm, nested
(including constant-tail control) and width witnesses in all three encodings.
Check all five fields per position before step, exact typed multisets unless
ordered, applicable phase/code and reset/replay/finalize, plus explicit-name/position
and affected enclosing/shared consumers. Separately verify finalized cursor,
payload, destination and continuation relationships against public behavior.
Preserve naming/disambiguation, affinity/collation and fill ownership. Wider or
colliding names, repeated/empty fills and bind/limit variants are not covered here;
assess affected scope. Update guide/map and ledger on corrected bytes; record
applicable replacements, drift and combined seams against source, harness,
fixture/oracle, options and environment. Do not replay merely to enroll.

Review145's retained-filter ORDER comparator and Review146's pre-ordinal nested-star
descriptor failure above remain distinct, as do A9 named-CTE width, unordered ALL
(ALL-02), CF03 and Review138 ordered compound width. Shared contracts neither merge
these witnesses nor imply shared closure. No SQLF, support or gate change.

### Landed SELECT scope and residuals

The reviews below bind the exact tested artifacts and input identities to
bounded outcomes on the sole integration line. Original delivery is distinct
from independent replay; do not re-land or rerun unchanged work to enroll it.

| Landed increment | Scope and evidence boundary |
|---|---|
| [171](record:///review.md?card=project&v=171) C1055 `6562bffd` | MATERIALIZED CTE positional metadata, arm-local binding and physical width-one/two reader; positioned ordered ALL/VALUES; nested-star prepare, ORDER and outward binding. Y54 includes exact Y53 reuse. Keep the 30 ordered-ALL prepare differences (9 no-positioned-child, 15 retained scalar/EXISTS, six reverse `column1` lookups), original invocation failure and affected test reds. This is not D371 delivery. |
| [172](record:///review.md?card=project&v=172) D375 `e40b5cc4`; [173](record:///review.md?card=project&v=173) C1064 `938c306e` | Direct resolved result slot and effective collation for physical ORDER versus forced sort; separately, retained projection/star payload ordinals and names (`+5,+3` corrected to `-5,-3`). The ORDER proof did not settle wrong projection. Named/repeated-view runtime 0/3 (step/finalize code 11) is not builder 4/4. |
| [174](record:///review.md?card=project&v=174) C1072 `758a0046`; [175](record:///review.md?card=project&v=175) C1080 `603bce66` | Bounded joined-first ordered ALL and live MATERIALIZED fallback fill/duplicate-reader/destination construction moved to SELECT. Preserved behavior is not acceptance of an inherited algorithm as an adaptation or completion of VM separation. |
| [176](record:///review.md?card=project&v=176) C1089 `1efc3db9`; [177](record:///review.md?card=project&v=177) `20c57e46` | Retained joined FROM installs on the caller's plan/builder/params/sorter instead of opening transient root 0. Keep historical step/finalize `11/11` and real storage errors distinct. Observer/docs follow-up proves reached producers use the enclosing destination, not that an unpublished prepare-validation child is spliced into it; it does not change runtime or settle native arm scheduling. |
| [178](record:///review.md?card=project&v=178) C1104 `ebe75e41`; [179](record:///review.md?card=project&v=179) `b92fdd78` | Distinct fill definition, setup reuse (fill before OpenDup) and selected-reader pre-positioning guard. WHERE estimates, not textual order: ordinary JOIN with OFFSET skips overflow; CROSS or removing OFFSET can demand it. Review179 changes only two observer companions: eight complete typed pairs per unordered cycle, retaining duplicates, with independent finalized Program positioning assertions. JS 4/4; native only the selected block across three encodings, not a rerun of 39/39. |
| [186](record:///review.md?card=project&v=186) `6e462ad0c7043e4c0acd3c4e72394596c1236ec9` / `4ce676398e0f1a314fa3e94f5c5506ac0f3159fd` | Combines the privately reviewed [ascending merge](record:///review.md?card=project&v=182) and [enclosing DESC and nested-fill observer](record:///review.md?card=project&v=183) on the landed WR parent. Separate arm demand and enclosing bounds qualify for the represented MATERIALIZED join, with affected WR and exact installed checks; no general physical DESC admission. The private inputs did not land separately. |
| [187](record:///review.md?card=project&v=187) `1229455016dc803ad31da60ecd5b8d031aa4df4e` / `2c0ab8541d53af22a13a15584321d533d5b4542b` | `select-compound-merge.ts` owns live ordered ALL/non-ALL emission; reached Programs and sampled behavior preserved. The corrected observer distinguishes delivery from bookkeeping; the earlier observer red stands. Exact local installed evidence, not general compound fidelity. |
| [188](record:///review.md?card=project&v=188) `096c08fa99ad7a57bb4378cde3047c18542606e3` / `e57ba050b9e1c5b1aab293d2f596794762e7b039` | Settles the represented ordinary MATERIALIZED `SRT_EphemTab` storage discrepancy, not all destinations. No-KeyInfo table, separate packed record and generated integer key, duplicates and independent readers; fill/re-entry, admission, refund and cleanup retain their reviewed boundaries. Affected merge/WR and exact local artifact evidence only. |

**Bounded acceptance:** [Review189](record:///review.md?card=project&v=189) accepts
exact landed [C1159 / T268](record:///status.md?card=card-t&v=268) on the Review188
parent. Positioned result registers and snapshots move into `select-projection.ts`
via `createSelectDelivery`; WHERE positioning, caller binding/setup and VM
dispatch/state remain distinct. The 42 equal finalized Programs, six diagnostic
refusals and exact local installed evidence qualify this extraction, not broader
behavior, support or final gates. The paired WR 31/36 and adjacent 17/18 remain
nonpasses: LEFT parser stops, UTF-16 HEX expectations and the stale synthetic
reload-before-OFFSET observer. Masked and unrun tails are uncredited; correct the
observer through its owner, not the emitter. The installed Verify wrapper's
report-comparison nonpass also stands (same request multiset, not arrival order).

**Still open with T and the producing/caller owners:** unqualified retained,
legacy and alternative destinations and residual eager collectors outside the
reviewed routes; fallback outer WHERE, compound LIMIT/alias, mixed/nested
retained and aggregate/scalar/resolver differences; and substantial mapped compiler
extraction with VM dispatch/state retained. Keep A9/ALL-02/CF03/138, the
retained-filter comparator, linked flatten and unresolved width/reader routes
separate. Carry forward original observer reds (including stale fallback #10,
scalar #10/#13 and 28/29 lexical) and separate substantive/masked failures:
paired WHERE 286/306 including missing native ORDER capture, author WHERE and
compound/window, and the affected VALUES/RIGHT/compound/entry/scalar/VM suites
at their reviewed identities. A passed replacement or equal reached failures
neither tests masked tails nor clears other panels. Preserve original fixture,
oracle, expectations and authorized-owner boundaries; no stored-view reroute.
The inherited retained-derived GROUP inside scalar/EXISTS is not the landed
nested-star route. Keep its separate prepare refusal open.

### Landed evidence since Review190 (not a current-ref observation)

[U61](record:///status.md?card=card-u&v=61) is the three-path documentation settlement of Review190 on C1159, not new runtime evidence. The following reviews identify exact landed commit/tree pairs in sole-parent order from U61 (including the separate PLAN-only step). Credit prelanding checks only by identity of sealed inputs and applicable closure; no postlanding rerun is implied. Local artifacts qualify only their recorded inputs, not the final channel or a later composition.

| Decision / landed input | Applicable result and exclusions |
|---|---|
| [191](record:///review.md?card=project&v=191) `bcf4ed5025901420ecd76ae032d6097f621ed703` / `5708588ba97a3bb2b221fd09e82557852d0e8471` on U61; separate PLAN-only `8363a41edc8f35a7ea9124158c26ceb7d3b39b60` / `0a726efed7a73b8ddf6089e91c2ef28f9dd3e229` | Ordinary physical scan-row and sorter-tail emission moves into the live builder; caller retains ORDER proof, setup, positioning/residuals/bindings, WHERE/OR completion and zero-LIMIT patch; VM executes. Bounded non-DISTINCT admission precedes remaining projection and rejects to actual continuation. Direct OFFSET before publication, LIMIT after; sorted OFFSET before `SorterData`; local normal close vs VM error/cancel cleanup. Not positioned peer or native opcode/spill/quota parity. Aligned 34/34, fallback 45/45, narrow OR-WR 1/1 per lane; 120 pinned receipts/240 executions over three encodings. Keep unaligned observer red, constructor cohorts not unique SQL or compound credit, replacement 19/19 and 203 projections on saved STAT4 expectations. Exact extraction tar `556abaa2f19d904b4e8d98cdd58189ddceb786ae39d4a602dff787e698b42d33`, installed gate 13/13, 154 members, 75 JS/77 declarations, real Chromium Fetch; 230 distinct standard passes/232 runs and adjacent/WR 78/78. [D112](record:///status.md?card=card-v-d&v=112) preserves setup/cap/readback nonpasses; repeat traffic multiset, not order. No installed credit for the PLAN tip; derived 22/31, scalar-child 22/24 and OR 195/198 with masked tails remain historical. |
| [192](record:///review.md?card=project&v=192) `81533ba4fd7f491f6d139a37a6ffde75acef2cbd` / `38c7163ad4077a54e6c2daaaa162a96bf7f754cc` | Test-only selected OR residual observer: common Gosub/Return, post-`SeekRowid` reads and actual String8/equality/false-NULL wiring, separate positioned predicates. Sensitivity mutations do not execute corrupt instructions. Base focused 0/3; corrected full file 198/198 twice, including previously masked cases, with saved native pairs. No engine or install credit; preserve 195/198 and 466/469 on original inputs. |
| [193](record:///review.md?card=project&v=193) `d2f7b56d7ed0fed375fef10bd9c14ce662ede6df` / `fac4474592a866613f6312646fd20ca19b14d895` | STAT4 map/test only: native `sqlite3AnalysisLoad` → `loadStat4`/`loadStatTbl` vs TS Index-owned bounded samples, scalar probe restoration and full second-loop rebuild; not broad estimation parity. Parent 1/2 missing navigation, stale assertion masked; verifier 2/2; initial temporary-index stop not a run. |
| [194](record:///review.md?card=project&v=194) `1ec640b2d70dd1e86b2f6a45c3b904b805a6ed0c` / `790a71c02b3c602f0a2198982d3e245e3e5929c0` | NOT INDEXED suppresses persistent candidates for rowid only; forced/partial/term/order gates retained, OR/auto-index unchanged. Reached WR `gen_c` root 6, exact root-2 fetch and STORED slot, no sorter. 93 native recaptures, focused 135/135; advanced 11/11 static, 30/30 public, 6/7 focused. Installed 18 focused, 229 distinct standard/231 runs, 93 WR and two demos; no corruption or final REPORT. WHERE 266/285 and residual counter expected 3 vs reached 5 remain separate. WR OR veto unproven by the selected witness. |
| [195](record:///review.md?card=project&v=195) `f809b2c8258a5159d27d1e1e78d2cf6199105985` / `a215565dfb8f93951b665a606b0bb96cdffbfade` | Fresh RHS retains ON column demand, not ON replay; separates cost/index-only comparison from canonical positioning. Narrow `wr_c` wins (213 vs 215), full two-slot PK root-2 fetch before continuation; payload flips choice (225 vs 215). Separate full-key matched membership, no stale reader; primary borrows owned cursor. 24 native cycles plus 24 each residual/bounds, focused 15/15 SELECT and 18/18 WHERE. Installed 72 cases/144 runs, 288 canonical-read intervals, 227 distinct standard/229 runs and two demos. Not native I/O or corruption/default/generated fresh credit. |
| [196](record:///review.md?card=project&v=196) `fcb5e9c2b133ae5439b29b21d28bef1b1ef8ad0c` / `78f863de5a55be1b629904960058e9159b7a8858` | Sole combined carrier, not S75/C1172 attempts. Tuple original occurrence/field/ON identity; virtual-or-slice stop except exact whole ROWVAL, separate readiness/origin tests. Borrowed primary fresh range seek, conflicting bindings/recovery; guard after outer limit/invalidation and before fresh positioning, reached overflow and false/NULL/LIMIT controls. Borrowed Case 5 avoids reacquisition by cursor, not root; distinct arm still acquired, no fresh exact probe in its OR suffix. Guard 3/3, WHERE 33/33; differential 36/42, added OR 6/6 and guard/bounds 18/18. Exact local installed 13/13 and demos. Preserve six divergences (three WR prepare/storage, three rowid DONE vs overflow), actual exit 1 despite wrapper: right-nested 57/60, residual 243/246 (malformed JSON/AND-zero), advanced 87/92, WHERE 266/285. Mixed SELECT/tuple and qualified WR OR still due. |
| [197](record:///review.md?card=project&v=197) J22 `ab5368c633ddfd4a746141634bf08a201b16ce02` / `309925105c0d16f4147b396ac3f176003679b179` | Separate validation/metadata/demand; scalar VALUES local-window fallback in written order without frame change. 123/123 recorded keys (duplicates not extra credit). Prepared affinity distinguishes NONE/BLOB; actual Set insertion/probe, native 12/30→21/30, 30/30 recovery. Bare J21 458/459 stale observer, test-only S27 yields 459/459 (construction, not wrong-row repair). Exact installed three-encoding Fetch reproduces nine refusals. CF03 replay not historical aggregate 0/3; O private gates remain. |
| [198](record:///review.md?card=project&v=198) J24 `d01f21843e20fcb6ec1d609d3f9dace003f4b88c` / `aae660b73baab8eabce17fa1eeb515f2abe0cc22` | Exact staged tree applies, not J25 stop/early-pull red. Finite retained VALUES/unordered ALL fill actual Set; positioned Output evaluates parent projection, live LHS follows RHS/Once. Eligible false/NULL skips first pull/fill, not probe/next arm; names still validate, reached overflow sticks. Original panel 21/30→30/30; adjacent 39/45, names/correlation 15/18; installed 153/162 native, 162/162 recorded outcomes with recovery. Six bound/UNION refusals and three lexical mismatches separate. |
| [199](record:///review.md?card=project&v=199) J27 `c4a521f62d9fa679931dc9575d09523f4b63b4dd` / `b373fcb8043ce0a8b309243aaae609ad2f059203` | Exact positioned child identity gates admission, not builder or Output; full UNION identity distinct from sort collation; dedup→OFFSET→emit→LIMIT before parent affinity and Set probe. Adjacent 39/45→45/45; invalid correlation diagnostics remain. Installed 120/135 saved-native vs 135/135 seal outcomes; typed supplement not native. Both inputs exit 1: derived 21/31, compound 13/14. Exclude broader Owner181. SQLF-0005 failed oracle hashing before public run; Relational18 three attempted/passing, two prior credits, 15 unattempted. |
| [200](record:///review.md?card=project&v=200) J29 `042633f69026ba12eae60747d47cd6998c598262` / `2ebc9e4926f2d6963b0491cf334c5f56786667bf` | Leftmost expanded projection exports `id` from `p.id`; terminal lineage separate from name, affinity, CollSeq. Linked contexts and post-bind FROM type-info callbacks govern selected error precedence (1/257 absent CollSeq), not blanket validation. Both invalid witnesses now reject `column1` (six cells); legal correlation still refused on this input. Metadata 6/15→15/15, spans 12/24→24/24, priority 15/81→75/81, wrapper 24/168→120/168. Installed 291/402 distinct native (312/429 raw), 99 correlation and 12 merge nonmatches. Paired derived 21/31→22/31, VDBE 13/21, compound 13/14; tails masked. Exclude Owner190/193; wrong private package root stopped before dispatch, corrected check not P-1 restoration. |
| [201](record:///review.md?card=project&v=201) J31 `4b7cf68bd53d3c0e4cb723b49f90aa128ab268b1` / `6ef5d271417442507f5888953fd2e4d31f970d6b` | Linked bound rows carry prerequisite/reader demand independently of metadata. Correlated Set refills with live binding, no Once; uncorrelated lifetime retained. `0,1,0` and rebind `1,0,0`; invalid twin still prepare 1/1. Source 9/81→72/81; nine Mem/ordered/multisource refusals, fences 15 matches/12 refusals. Selected LOOP is separate, reached UTF-8 rowid/covering WR only, not reached OR/all encodings. Installed 87/108 native, 108 seal/recovery. Structural reds above plus ordered-LIMIT 11/12 (replace obsolete refusal with typed 7,5/reset, no blind refresh), WHERE/foundation 266/285 and 19/20, golden 0/1. |

**J33: private qualification, then exact landing.** [Review202](record:///review.md?card=project&v=202) privately qualified only `30b5aa161ac2f36b7621c038260634ce39db74b7` / `78dc53c3a1f826de46c54e35aea3692b027be6e4` on J31 (eight paths; [Verifier111](record:///status.md?card=card-j-d-b-a-d&v=111)). Linked width-one unsorted nondistinct scalar Mem over one positioned finite noncompound VALUES source: live binding, fresh NULL, OFFSET before projection, first eligible publication exits without draining; isolated validation, no splice/Set/Once. Source 3/33→27/33 and focused 19/19; six retained uncorrelated scalar/EXISTS refusals. Installed 114/138 distinct native; 141 seal executions are not native matches. No new selected LOOP. Companion 62/73 each with missing fixture environment; corrected subset 3/3 only, structural exit 1 at 38/48 both; construction/metadata/grouped/joined cleanup/CollSeq tails remain masked where recorded. Other ordered, multisource and correlation fences remain.

[Owner209](record:///status.md?card=card-j-d-b-a-c&v=209) stopped before preflight; that stop alone did not settle the earlier interruption. Independent operator journal/API correlation later established that the selected earlier route settled without Git dispatch. [Review222](record:///review.md?card=project&v=222) accepts the original resolver’s subsequent one guarded FF of that exact eight-path J33 object from J31, with a separate [read-only postflight](work:///cards/card-j-d-b-a-c/processes/proc-5a0fb92eeb7d/stdout.log). The prior qualification applies by exact identity, not a new execution or install. The paired ordered-LIMIT 11/12 (expected refusal instead prepared, not demonstrated wrong rows), missing-import options failure, and 38/48 structural runs and masked tails are not rescored. The J33 delivery authority is spent; no stable-treatment promotion follows.

Other holds remain separate. G88/P-1 remains uncertain; private guard equality is not restoration. M owns the genuine stored-view refusal and partial unaccepted work; W depends on M; X credit is exact A18 only. These are local holds, not global exhaustion.

### Integration reconciliation: Reviews224–226 and C1204

[Review224](record:///review.md?card=project&v=224) accepts the bounded line below. It read the ref at T-U12 for that review; tree, checkout cleanliness and preservation are findings from the delivery receipts. It neither reran the checks nor accepted a later tip.

| Exact landing (commit / tree) | Scope and evidence boundary |
|---|---|
| U66 `882284069b33e4e77ad30e513348e59b546d295a` / `f6ee4990e6816745d010abbee2bd80977d58c3bc`, on J33 | [Review223](record:///review.md?card=project&v=223) privately qualified the one-file ledger delta; [owner postflight](work:///cards/card-u/processes/proc-dc2053a7a57b/stdout.log) authenticated its separate landing. No runtime or support-treatment change. |
| Z12 `67e089494ed1b70c3e078ec7402f50c23994111d` / `b4b3af10ec5c2cb5c4cb81ee374e84848c947b82`, on U66 | [Y103](record:///status.md?card=card-t-y&v=103) qualified the tree and five-path delta, not the original object; [postflight](work:///cards/card-t-z/processes/proc-357d7abc381b/stdout.log) binds the original. Ordinary single-candidate compilation moves setup/body, staging, destination, count and exit fixups onto the neutral builder. EList compiles first for slots and diagnostics; at runtime bounds/WHERE gate the body, ordinary OFFSET skips projection, DISTINCT UNIQUE evaluates before the delivery gate, and Exists skips values, not resolution or slots. Borrowed builders/arms exit to the caller. 5/5 on each tree, 48 identical finalized Programs and three prepare errors; pinned three-encoding samples are not native opcode or general metadata equivalence. Not Z4/Z7 replay or completion of the compiler split. The nested fallback bypassed this slice. |
| S79 `8f01756005246c8fe367b8b1d35ccf2e18af3341` / `2e87955477b3569a9ad86ff84ee80e0c74c01a70`, on Z12 | [Landed Review17](record:///review.md?card=card-s-b-a-a-b-a-a&v=17) and [postflight](work:///cards/card-s-b-a-a-b-a-a-a/processes/proc-1c900e88291f/stdout.log): two test files, nine physical programs and 117 normalized reference destinations. A live comparator capacity fault 3→2 fails despite serialized equality and fitting requests. Reached observer/lifecycle/fresh-reader 1/1, 9/9, 3/3. No runtime, fixture or schema change; not adoption or rescore of the archived E47 golden. |
| T-U12 `e20a7da1a38b678c0f937ecd3999803e90708974` / `cef8293d5cafc83c3ed28711428bd27a9a2b08a5`, on S79 | [T-V4](record:///status.md?card=card-t-v&v=4) authenticates the original eight-path carrier; [postflight](work:///cards/card-t-u/processes/proc-7a6777690387/stdout.log) binds the landing. New public exact Count after linked producer/consumer resolution, omission of genuinely unused child ORDER and permitted flattening/local `isSimpleCount`; LIMIT/required order/materialization/window/used projection/predicate/correlation/compound fences remain. A bare builtin zero-arg local reduction over one ordinary physical source without GROUP/WHERE/HAVING or retained input chooses only eligible complete roots, with strict width improvement, NOT INDEXED suppression, INDEXED BY validation rather than compulsion, and chosen-only KeyInfo. Statement descriptor, no positioned reader; exact bounded leaf/index-cell traversal through the final right edge without payload, success-only Int64 and shared cleanup. Not ordinary AggInfo acceptance, native timing/allocation parity or credit from obsolete `84ee8c6…`. |

On T-U12, 58 result and 11 prepare cases **per encoding** check typed results and five positional metadata fields, emitted versus reached Count (including LIMIT 0), lifecycle/control/corruption and recovery. Admitted wrappers reach root 5 Count, rather than obtaining the same INTEGER120 by accumulation. WR/catalog 48/48 and serial adjacent 71/71 are bounded and do not resolve the separate caller, lifecycle or compiler gaps below.

**Review225 — retained compound order and linked diagnostics.** [Review225](record:///review.md?card=project&v=225) accepts `351734cc755080b01f61895259e4ef39979d6725` / `76e56ff20d2cf4b0cdcd7c0f5f059b7ca6076571`, on T-U12, from [AW3](record:///status.md?card=card-t-aw&v=3) and [original-owner postflight](work:///cards/card-t-c/processes/proc-a1be2c2303ab/stdout.log). Preserve the historical 0/3 on both S79 and T-U12: child DESC was already delivered, but the parent lost the ordered output slot and grouped in ascending order (`NULL,1,2,3` versus native `3,2,1,NULL`, count 2 each). This is an actual wrong result outside Count admission. The corrected coroutine publishes the actual delivered slots (including applicable permutation, not arm-local tie keys nor an ordered prefix inherited by an unordered ALL tail). GROUP adjacency matches the resolved column/source and leading slot; parent GROUP equality and final ORDER elision need separate proofs. Do not generalize this DESC witness. Resolve linked bounds, right-to-left expanded arm clauses/adjacent widths and root ORDER before any unused ORDER omission. Linked binding does not demand an unused comparator. C1179 remains rejected for unexpected prepare success on unmatched ORDER; 132/165 parent, 150/165 rejected, 165/165 landed, plus 36/36 precedence and 85/85 affected checks. The separate 63/69 contrast still refused two native-valid terminal GROUP arms at prepare in each encoding at Review225 (not wrong-row evidence); see Review226. Preserve the unfiltered 63/79 each adjacent pair and its original-owner adjudication; no waiver of unexecuted tails or generic ORDER closure.

**Review226 — arm-local GROUP delivery.** [Review226](record:///review.md?card=project&v=226) accepts original C1194 on Review225 ([[card:card-t-c]] [postflight](work:///cards/card-t-c/processes/proc-c4b06950ac26/stdout.log), [AW9](record:///status.md?card=card-t-aw&v=9)). In the represented physical single-table paths, each arm keeps its local GROUP/HAVING, finalizes at transition/EOF and feeds completed rows to the real destination (including sorted leaf permutation/capacity). Shared Output/Coroutine bounds and stop targets are not arm capacity; WHERE or HAVING gates the candidate, ordinary skipped projection is not evaluated, DISTINCT key demand precedes OFFSET, and publication precedes debit. Exhaustion skips execution, not linked validation. No arbitrary joined, derived, recursive or window grouped-arm admission. Both former refusals now deliver `3,2,1,NULL` with INTEGER counts 2 (UNION ALL) or 1 (UNION) in all three encodings. 20/20 focused and 330/330 pinned comparisons versus 219/330 parent and 303/330 rejected C1188; AW3 69/69, AW4 33/33 and linked precedence 36/36 are bounded controls. C1188 failed evaluation-order/diagnostic controls. C1191 masked six owner checks; C1194 repairs the owner test and source map, restoring six executed passes without six new SQL fixes. The 26-file affected pair is 179/193 → 182/193, **both exit 1**: eleven common reds (derived rejection, unordered ALL, five grouped/physical ownership assertions, joined ordered ALL, implicit collation, NEEDCOLL and coalesce). Original retained/derived and expression owners distinguish stale assertions from missing ownership; no broad waiver, CF03/CF05 closure or completion of the compiler split.

**C1204 — landed and independently qualified; root judgment pending.** [T294](record:///status.md?card=card-t&v=294), [C1207](record:///status.md?card=card-t-c&v=1207) and the [separate postflight](work:///cards/card-t-c/processes/proc-d3c41a467d50/stdout.log) establish the original guarded delivery at the [Brief45 base](#exact-baseline-and-candidate-enrollment), directly on Review226, with the exact ten-path delta. [AW13](record:///status.md?card=card-t-aw&v=13) qualifies that original object privately; it is not Review226 or root acceptance of the new landing. Preserve [C1198](record:///status.md?card=card-t-c&v=1198) at 69/81: four divergences per encoding (three Mem, one Set), with TS publishing NULL or INTEGER 0 instead of pinned step integer overflow (1/1, no row). The retained no-FROM fallback now gates by bounds and WHERE, stages DISTINCT EList **before** OFFSET gates Mem Copy or Set insertion, keeps ordinary OFFSET before EList and omits EList for Exists. Normalized Mem/Exists LIMIT and raw Set bounds remain separate; Set probes the same cursor after production, and linked physical paths and Z12 ownership are unchanged. This corrects the sampled error order rather than widening admission or closing scalar-child fidelity.

C1201 remains rejected: default standalone runner 1/4 (missing pinned-library provisioning), explicit 4/4. The successor changes two tooling paths relative to C1201, reusing prerequisite dispatch. AW13's exact-object default and explicit executions are **fresh 4/4 each**, default builds once before Node, explicit records its authenticated library with no build, no host fallback. Fresh planning regression and direct controls (15/15), and typecheck/build/package-boundary checks support the limited correction. The **69/81 → 81/81** public replay and **131/143 → 131/143** direct affected pair transfer on authenticated unchanged inputs, not fresh replays; the latter does not exercise the changed runner. Public evidence includes typed cells, five metadata fields, no-row overflow, saved failure/first reset, reuse/rebind/finalize, ordinary OFFSET, zero LIMIT versus invalid OFFSET, WHERE, Exists and physical-outer controls. Twelve common direct failures (one sorter/RIGHT delivery, nine derived/compound, two scalar-child source assertions) are distinct from Review226's eleven. A8 membership stops three separate runner-mediated controls **before Node**; the inherited fixture-union `18 != 11` is a separate harness failure. Preserve all with existing owners, not as twelve new functional regressions or a green harness. Provider interruption is neither a test result nor permission to replay uncertain operations.

**Unchanged residuals and evidence boundaries.** Explicit MATERIALIZED CTE (native ephemeral versus TS coroutine) and bounded scalar aggregate (native coroutine plus ephemeral/AggStep versus TS retained ephemeral/AggStep without coroutine) remain fidelity gaps despite sampled INTEGER120 and intentionally fenced Count. Prove real destination, bounds/order, producer-before-consumption/reuse and lifecycle with the original retained/SelectDest owners. Keep scalar-child 22/24 and masked tails, ordered-LIMIT 11/12 prepare, and ordered UNION ALL RHS-of-IN 57/60 unexpected prepare (not measured drain or wrong rows) with their owners; the latter remains with the original `compileWideSubquery`/[[card:card-m-f-k]] route, separate from the held stored view. Joined WR 17/22 masks three LEFT execution tails at cap-one prepare and two UTF-16 control tails with the UTF-8 `hex('zz')` assumption (`7A7A` / `7A007A00` / `007A007A`); [[card:card-s]] and original control owners were assigned to correct the phase and encoding inputs without weakening assertions before judging the engine; see the private C53 item 4 result below. Preserve E47 261/263 and original focused 0/1 separately from observer replacements. [Window b47](record:///status.md?card=card-o&v=38) is private on U66: parent-entry 10/16, CTE/derived 15/18, A8 40 vs 33 and missing authenticated Window-native/seed42 inputs remain; no blind replay. Substantial mapped SELECT compiler extraction with VM dispatch/state retained, affected combined checks, and all applicable submitted/secondary repairs remain mandatory. No change to support treatments or SQLF dispositions.

[runtime source map](SQLITE_SOURCE_MAP.md) and [living translation guide](TRANSLATION.md) describe the distinct producer, destination and resolution paths; they are not execution receipts. Runtime and owner/independent checks above bind only to their stated inputs. Review224's private package check (76 modules/156 files, tar SHA-256 `12ced31f8f2f703fd409ad5dcf887a5f50da80f80a0554e80dd60322aa0c4d83`) and the later type/build/boundary checks are not a postlanding install or actual browser Fetch. The earlier C34 and retained J33-install evidence stays tied to those artifacts and represented workloads, not to the current source tree. No final channel bytes, final installed two-scale catalog/ordinary CTE report/inspection, or real final browser evidence follows. D/Operations still needs admitted sandboxed, web-security-enabled Chromium for CORS/default credentials. Keep G88/P-1 uncertain effects, AN refusal and M's genuine stored-view refusal with partial unaccepted work and original owners; no retry or reroute. W needs M and X is exact A18 only. **1.0 remains NOT READY; [R1–R7](#r1r7-gate-board-all-open-for-final-10) remain open.** No freeze, publication or authorization of a shared writer follows from this reconciliation.

### 2026-12-08 Brief47: bounded landed evidence

[Review228](record:///review.md?card=project&v=228) and [Review229](record:///review.md?card=project&v=229) supersede the Brief45 materializer and scalar findings **only on the represented paths**. The lineage below is recorded evidence from those reviews and [Root467](record:///status.md?card=project&v=467), not a new inspection of the checkout. All four delivery turns are spent. Review229’s last recorded tip is C1245, not a frozen release candidate.

| Exact landed commit / tree (sole parent) | Accepted basis and recorded delta identity |
|---|---|
| U68 `dea248d40d2f800b74d8e15c42db29a249af1411` / `09f1c7370aaaa55ed0335c72ef4aa7c809287dda` (C1204) | [U68](record:///status.md?card=card-u&v=68) preserves the original one-file qualification and pre/postimages; Review227’s private approval is distinct from [U69’s verified landing](record:///status.md?card=card-u&v=69), recognized in Review228. Full delta SHA-256 `1de637b35f37ed623656948ae826754c5109421efcc5e91328a2fb8ba8d88439`; no runtime or treatment change. |
| C1210 `9e00fa8120fa4ee42927aeba4d126749371a41f3` / `dbc9d90ce508abaff3b50294186139097ca7896d` (U68) | Review228; [T-V6](record:///status.md?card=card-t-v&v=6) and [separate postflight](work:///cards/card-t-c/processes/proc-b6e063da4016/stdout.log). Eight-path delta SHA-256 `2d5d6a4bba2275711e2a51d53aea7a6e817a15c586515bb56c1d6793f0a1accd`. |
| C1227 `ea7e8585116b9a9dd7014d2dd8f96fce4736ae2c` / `3b08a9b7ae8bc9442b84ade4ae95489eacee2dd5` (C1210) | Review229; [T-V12](record:///status.md?card=card-t-v&v=12) and [separate postflight](work:///cards/card-t-c/processes/proc-c5b7b01bb4f0/stdout.log). Ten-path delta SHA-256 `566e49e549b4181e5579915a1e133045c47286faf406b43736ac9e73919f08c9`. C1224 did not land; unrelated nested checkout was left alone, not certified. |
| C1245 `14d9f30999b2c799db50d44f70a2225cc7e1983b` / `e47c4b720b99367a70a28aa4b6aee7d88d01bed0` (C1227) | Review229; [T-V18](record:///status.md?card=card-t-v&v=18) and [separate postflight](work:///cards/card-t-c/processes/proc-6218a9ad8b0a/stdout.log). Seventeen-path delta SHA-256 `ad6957ca2d59bd8012458a0f035623a0004a365920d280ef38716402c6ae6f2e`. [First guard stop](record:///status.md?card=card-t-c&v=1248) was after import, before merge; [fresh target-only turn](record:///status.md?card=card-t-c&v=1251) reused the object. C1237/C1240/C1242 did not land. |

- **C1210 — explicit MATERIALIZED fill before ordinary aggregate consumption.** On demand, the resolved installer uses a shared completed ephemeral fill before positioning and reducing, not the former streaming coroutine. The equal INTEGER 120 samples did not use exact Count. The two-error witness instead distinguishes the paths: U68 reports step `malformed JSON`, while C1210 and pinned SQLite report `integer overflow` before any row; C1210 reaches neither reader positioning nor AggStep on failure. Producer bounds, no-demand controls, alias backing versus position, reset/rebind, and failure cleanup are bounded by Review228. Exact-object native comparisons 39/39 original, 48/48 expanded and 21/21 nearby across three encodings, focused 45/45 and installer assertion 1/1 are separate groups. Authenticated affected author batches 223/235 → 226/238 retain the same twelve reds; not independent reruns or a waiver. No general CTE, exact Count, WHERE, or scalar destination closure.
- **C1227 — bounded scalar aggregate input through shared SELECT lowering.** INTEGER 120 still agrees without exact Count; now the resolved producer yields/resumes separately from reduction, owns its child ORDER/LIMIT/OFFSET and exhausts before finalization and scalar delivery. Independent false/NULL can gate demand while finalizing the empty aggregate; high-ordinal demand combines consumer and effective ORDER before TOPBIT masking, after original projection validation. The NATURAL/USING splice fence conservatively preserves original exports and does not itself fix `natural_middle`. Bounded native checks 63/93 → 93/93; retained-neighbor 84/102 → 93/102 still has three prepare failures per encoding (child-local outer reference, enclosing aggregate scalar, window ORDER child). Focused 6/6 and fixture-complete affected 256/256 → 259/259 do not rescore C1210 or [C1216](record:///status.md?card=card-t-v&v=7) reds. Not a migration of unbounded inline scalar lowering or a replacement for C1210’s fill.
- **C1245 — original export binding and positioned mixed-source reads.** `natural_middle` changes from prepare refusal to the pinned INTEGER pairs `(1,1),(3,3),(7,7)` across encodings. Ordinary INNER/LEFT uses the first eligible original left export; synthesized NATURAL excludes hidden names. RIGHT/FULL retains its prior-USING/coalescing distinctions. Projection and direct AggInfo use the resolved installer: the FROM occurrence and CteUse identity distinguish ordinary-derived fill from CTE backing reuse and independent reader positions. Match checks run on positioned operands before publication; unmatched completion reuses the retained reader or refilters the JSON cursor without reapplying USING. The 33/33 differential includes six restored parities, 24 newly compared masked variants and three unaffected controls; 9/9 identity, focused 12/12 and affected 40/40 are bounded, not a rescore of the wider 1780/1805 author pair. This is not general JOIN, flattening, hidden-input, or derived-star/default qualification.

**Open release-significant defect — explicit hidden `USING(json)` input selection.** On C1245, the malformed MATERIALIZED-text witness gives a native Filter error before any row; TS scans then post-compares the hidden equality and publishes rows native rejects. Review229 assigns this distinct argument-selection defect to [[card:card-t-c]] and the actual virtual-table planner/Filter owner. Require matched SQL/images/binds, prepare/step phase, no premature publication, NATURAL exclusion and nearby positioning, demand and cleanup; a safe rejection is containment, not repair closure. [C1254](record:///status.md?card=card-t-c&v=1254) reports an author-only private successor (`8acb3fc8d5ea9b73466e8a08bd71f54da2deecb9`, tree `760747b509cf977b7a6fee9e759fb0e98cafb959`, on C1245) and claims the scoped no-row step error agrees in all three encodings. That statement records the author claim, not independent qualification, a landing, or closure. No reachable wrong answer may ship, including experimentally.

**Continuing scope.** Preserve E47 261/263 and original focused 0/1 separately from observer changes, historical ordered-LIMIT 11/12 and ordered-IN 57/60 as separate prepare gaps, and joined WR's original 17/22 with budget-one prepare and UTF-16 HEX masks. The private C53 item 4 correction reaches 22/22 by asserting the prepare and step budgets separately and comparing HEX in each database encoding; independent verification and landing are separate. Preserve the metadata LEFT root-0/code-11 failure, mixed Window prepare misuse, derived star/default gaps, ordinary hidden-input refusals, scalar-child and retained prepare gaps, Window b47 prerequisites, A8 40 vs 33 and fixture-union `18 != 11`. Earlier common-red inventories retain their own denominators and owners. Package/build checks are private and object-bound, not final installed or real Chromium evidence. No treatment or SQLF disposition changes. R1/R2 credit is limited to accepted paths and tested outcomes, not promotion. Substantial mapped SELECT emission extraction with VM dispatch/state retained, affected checks, and all applicable submitted and secondary repairs remain mandatory. **1.0 remains NOT READY; R1–R7 remain open.** No new landing, freeze or publication follows; any later ledger landing needs separate actual-tip/overlap reconciliation and selection.

**Current disposition — C1261 landed and accepted for bounded explicit hidden `USING(json)` only.** The open finding above records C1245's historical red: five rows per encoding where pinned SQLite reports step code 1 `malformed JSON` before any row. [Review233](record:///review.md?card=project&v=233) accepts C1261 `ebcbb9ef31b81e1a7bb558a8bdee7a750f45984c` / tree `ff942bbbc16ea2708b42bad58e2a8db3717b05fb`, directly on C1245, as verified in the [separate landed postflight](work:///cards/card-t-c/processes/proc-293f91e4a49c/stdout.log). The witness now errors before publication; the reviewed controls distinguish selected Filter arguments from residual checks, ready-order demand and separate FULL completion. [T-V23](record:///status.md?card=card-t-v&v=23) applies to the landed bytes: 258/258 typed public comparisons across three encodings and 321 matching ordered Filter calls, not new executions or installed-browser evidence. Preserve C1253's partial FULL failure, C1254's author-only result, C1258's rejected comparison, missing `spliceResolvedFirstSource`, eight inherited packed-IN, nested guard and planner nonpasses, and the masked ordered/limited derived prepare tails. Brief146's effects remain unknown. No general join or virtual-table parity, support promotion, or gate closure follows.

### WITHOUT ROWID: prior private hold and bounded landed settlement

[Review207](record:///review.md?card=project&v=207) uses an independent exact U35 export for an archived E47 fixture handoff; the unchanged layout/candidate-admission test’s 1/1 is a separate replacement, not TS public row execution. [Review208](record:///review.md?card=project&v=208) qualifies a separate archived WhereLevel structural observer replacement. Neither rescores the original E47 261/263 or its separate WhereLevel red, approves or lands E47, or qualifies a successor.

[Review180](record:///review.md?card=project&v=180) approves ordinary primary and
shown non-OR LEFT paths only, on private E+T tree
`6f1ab43f08c3f88e7540935097e180495cf50739` replayed directly from `b92fdd78`
with one 43-path carrier. Not author-commit authentication, partial landing or
a new common base. Schema owns stored slots (key first, STORED has a slot,
VIRTUAL does not); callers own actual supplying readers and fetch demand.
Primary VIRTUAL reads the positioned primary; EXISTS needs no payload. LEFT's
`IfNullRow` bypasses expression evaluation against the actually nulled reader.
Public 30/30 and native 14 SQL/image combinations per encoding twice are
bounded, not OR/RIGHT or general module evidence. Retain generated 45/45,
joined 17/22 on both trees (three parser-limit masked LEFT, two UTF-16
cancellation/reuse HEX mismatches), E 132/138, missing fixtures and WhereLevel
golden disagreement. Private package 72 vs 74 is distinct from V's 68 vs 70;
masked checks are not passes.

**Historical admission hold.** S was held on R and F, not K
([Status362](record:///status.md?card=project&v=362)); Review180 did not settle
combined acceptance and did not authorize a bypass or partial delivery.

**Combined semantics, then package clearance.** [Review184](record:///review.md?card=project&v=184)
corrected the reached [Review98](#review98-applicability) and
[Review100](record:///review.md?card=project&v=100) findings together on private
E/S/T tree `aba31e783ed1641cdfc2dbabf869c74c074304cc`, but its independent
package gate failed and landing was not approved then. That exact semantic tree
appears at replay `eedd1d39`; [Review185](record:///review.md?card=project&v=185)
accepts the landed package successor `3db0a2a0983123cb0c2a946745b879d3db366042`
/ `6d796a236e8eab7cbd6833fe616ef09b83c5537c`. Only recipe and build controls
differ from the semantic tree. Independent cold emit/install/serve evidence
preserved all 72 reachable JS and 74 declarations, removing two unreachable
markers. This clears that specific exception, not the historical failure,
V-D's P-1, or final R6; the prior native/serial suites did not run on the new tar.

Keep layout/inspection distinct from the caller's actual supplying cursor/slot
or saved value, first matching PK slot versus collation-sensitive suffix, and
seek width versus record width. Preserve covering versus true fetch and native
KeyInfo demand/error order, NullRow before generated evaluation, OR remapping,
and matched RIGHT membership/ORDER versus fresh unmatched drain. The reviewed
cases do not close wider routes or whole-owner work.

## Structural support matrix

Two independent axes: **available / candidate / unknown** describe implementation
and evidence; **stable / experimental / temporary unsupported** describe release
treatment. The latter below is a **target proposal**, not a claim any row is
already 1.0 stable or that a label implements a guard. Unlisted combinations are
unknown and require honest admission boundaries, not a blanket compatibility claim.

| Source → consumer/destination | Clauses/functions and boundary | Implementation/evidence now | Proposed 1.0 treatment / necessary evidence |
|---|---|---|---|
| Immutable physical rowid tables/indexes → ordinary SELECT/result/sorter | Parameters, filters, deterministic ORDER/LIMIT, joins/LEFT, grouping/HAVING, correlated EXISTS within represented shared owners | Available bounded routes; [API](api.md)/source map, not universal cross-product. Reviews191–196 separate ordinary emission from WHERE ownership, selected OR observation from runtime correction, and bounded tuple/RIGHT paths from wider WHERE; see [landed evidence](#landed-evidence-since-review190-not-a-current-ref-observation) | Stable mandatory core after catalog/report native, metadata, lifecycle, indexed/scan and budget cases pass; A8/A9/A15/A16/A18–20 applicability still tracked below. |
| Ordinary single-source physical SELECT → demanded bounded ORDER | Eligible non-DISTINCT, non-retained delivery evaluates keys (including result-owned key slots), then admits before evaluating remaining payload; only survivors commit. OFFSET precedes payload reload. Retained/table and DISTINCT delivery stay eager; unbounded or proof-elided ORDER is not this pruning path. | [Review93/94 applicability](#review93-94-applicability): losing payload skipped, retained open and bounds ordered, and local sorter cleanup observed. Review191 extracts the ordinary scan row and sorter tail without moving caller setup/proofs, WHERE/OR completion or VM finish/error ownership; see [landed evidence](#landed-evidence-since-review190-not-a-current-ref-observation). | Bounded correction only; no partial-ORDER early-out, tie-order, native packing/spill, quota or cancellation parity claim. |
| Multisource positioned SELECT → direct/sorted destination | WHERE owns advance and the innermost DISTINCT rejection continuation. Eligible unsorted ALL can skip projection on OFFSET; publish before LIMIT/Mem/Exists stop. Sorted delivery inserts eagerly without publishing, checks OFFSET before `SorterData` reloads the payload, resumes at `SorterNext` and exits to caller cleanup. | [Review94](#review93-94-applicability) moves emission into `createSelectDelivery`, not ordinary key-first admission or VM execution. Review191 is the ordinary peer, not a change to this eager positioned path. | Ownership-only extraction; no new positioned ORDER staging, payload or support acceptance. |
| Ordinary report CTEs / retained producers → ordinary WHERE/join/sort/final delivery | MATERIALIZED fence/Once/OpenDup; independent readers, affinity/collation, ON vs WHERE, ORDER before final LIMIT | Available bounded producers; A1/A6 shared consumer enrollment incorporated via G24, Review203 qualifies a one-reader grouped MATERIALIZED fill via the ordinary shared retained-source path, with outer ORDER/LIMIT on the prelanding J33 install + WR184 REPORT assets. No reached repeated-reader OpenDup or retained-VALUES EXISTS; final qualification open, see [C34 applicability](#c34-bounded-local-r4r6-credit-not-a-final-distribution) | Stable **required report slice** after repair/combined tests. Cannot remove ordinary report CTEs to pass; other unsupported shapes remain explicit, not known wrong outputs. |
| `sqlite_schema`/`sqlite_master`, supported metadata modules → inspection/report SELECT | Five catalog columns, physical rowid/NULL SQL, declared hidden fields; bounded module mixtures | Available bounded catalog/module consumers; Review204 reaches two-scale three-encoding C34 inspection on Python/Chromium, see [C34 applicability](#c34-bounded-local-r4r6-credit-not-a-final-distribution) | Stable inspection slice after actual workload; not host graph-registration APIs, trigger execution, or general virtual-table support. |
| WITHOUT ROWID / generated / STRICT → inspection and represented physical consumers | Composite PK layout, generated ownership and metadata/type rules; overflow TEXT/BLOB | Bounded [landed layout/read correction](#without-rowid-prior-private-hold-and-bounded-landed-settlement) on represented inspection, covering/fetch and join routes; [historical wrong results](#review98-applicability) retain their original scope. Reviews194–196 separate NOT INDEXED access, fresh canonical RHS positioning and borrowed drain/OR cursor ownership; see [landed evidence](#landed-evidence-since-review190-not-a-current-ref-observation). C34 inspection and the [Review222 leaf-root witness](#retained-c34j33-follow-up-evidence-through-review222) are bounded evidence only | Stable mandatory inspection still requires qualification across encodings and legal page boundaries. Verify remaining physical read roles; any interim refusal must precede wrong output and distinguish actual physical reads. No support promotion. |
| Known immutable physical B-tree root → internal exact entry count | Count table leaf cells (not separators) and both leaf and interior index entries, including index-form primary storage. Follow every child in order, including the final right child; no live cursor movement, key/record decode or overflow read. | [Review96](#review96-applicability): private stack, reached-page geometry/type and repeated-page/depth checks; checkpoints at page entry, child edges and batches of at most 64 cell pointers. Recheck owner after suspension; return a checked signed-range `bigint` only on completion. | Internal primitive only. No integrity claim for unread payload, SQL Count admission, root selection, VM dispatch, estimate or support promotion. |
| Compound arms → Result/Mem/Exists/derived destinations | ALL vs ordered/set merge, leftmost metadata and arm-local production; expanded widths and key identity | [Review101](#review101-applicability) covers represented unordered retained/physical Mem/Exists. [Reviews102–106](#reviews102-106-applicability) distinguish unordered and ordered compiler moves, bounded aggregate Output/derived Yield admission and diagnostic order, and the retained ordered-arm positioning/bounds repair. [Reviews107–108](#reviews107-108-applicability) correct bounded retained joined-first descriptors/projection and the filtered retained LIMIT arm's merge and per-arm fill; residual collectors and peer combinations remain open. Reviews197–201 add bounded scalar VALUES, positioned Set/Output, prepared names/type-info and correlated Set refill. J33 adds only the separately qualified and landed positioned correlated VALUES scalar-Mem slice (Reviews202/222); no blanket Mem/Exists/ordered/multisource admission or general CF03/A9/A10/caller migration closure; see [landed evidence](#landed-evidence-since-review190-not-a-current-ref-observation) | Stable only frozen required combinations after corrections; advanced rows experimental or temporary unsupported with tested structural gates. |
| Window producers → direct/retained/nested consumers | Exact call identity, key identity/frame schedules, aggregate-before-window ordering | Available bounded routes; A7 incorporated via G25; A2's witnessed Window EXISTS defects and physical producer-order ownership corrected on b21 (review65); wider A2/frame, scheduling and consumer composition remain open. A11 retains bounded source acceptance, not combined qualification; earlier separate author output remains unadopted. J22 scalar-local-window fallback does not qualify frame changes; C34 focused sliding SUM success is not a cap failure or broader frame pass | Advanced experimental/temporary unsupported until corrected and qualified; promoted analytics need finite native/resource workload. No experimental known-wrong-result exception. |
| Recursive CTE Queue/Current → setup/step/outer destinations | History/priority, body vs outer limits, ordinary SELECT setup/step enrollment | Bounded A4 setup accepted; CF04 STEP/outer integration remains | Advanced experimental/temporary unsupported boundaries pending required submitted correction; keep genuine queue algorithm, not generic materialization replacement. |
| JSON/module/derived/aggregate sources → enclosing expression/AggInfo consumers | Lexical identity, source-position enrollment, retained expression locations | Available bounded combinations; J29/J31 distinguish linked execution rows from exported metadata on represented retained VALUES; C34 focused installed JSON/metadata observations do not close CF05/06 migration/caller evidence | Freeze only source-backed rows. Other combinations remain explicit; source-based owner corrections before submitted-issue closure. |
| Implicit aggregate → ordinary Result or represented ordered scalar Mem, including retained-source aggregate | Prospective ORDER comparator/cursor setup precedes the local LIMIT gate: typed ephemeral index when bounded, sorter when unbounded. Finalized single-row delivery does not evaluate, insert or drain ORDER keys. Producer ORDER/LIMIT is separate from consumer setup. | Available for the [Review90 routes](#review90-applicability). Local LIMIT normalization follows Mem/Exists destination, not ORDER presence; retained Set keeps raw row-count admission and caller-owned gates are not duplicated. Demanded insertion/drain is a separate control, not inferred from setup. | No promotion of the proposed core or required report slices. Grouped ORDER proof/KeyInfo, specialized simple count and ordinary demanded bounded scan/open staging remain separate. |
| Positioned physical outer row → correlated aggregate child → Exists | Linked SELECT gates before opening the child scan; zero LIMIT skips OFFSET and the read. Finalization, HAVING and output OFFSET gate publication of true, not the first qualifying input. Discarded ORDER does no runtime work but still resolves. | Available for the [Review90 witness and controls](#review90-applicability): typed INTEGER `0` then `1` on bind/reset, versus `1` then `1` on the setup-only tree. Empty implicit input still finalizes; grouped and rejected-HAVING controls distinguish input from output. | No blanket correlated/derived Exists support or stability designation. See the separately qualified retained-source cases below. |
| Represented ordinary physical ordered child → scalar Mem or Exists (including positioned/saved callers) | Mem normalizes bounds and takes OFFSET before sorter payload reload; Exists resolves names but skips discarded projection, DISTINCT and order. Local completion releases owned OR and unmatched RIGHT state before enclosing publication. | [Review104](#reviews102-106-applicability) qualifies the cumulative physical routes, not the intermediate that retained charged state until Halt. Ordinary bounded Output key-first admission is separate from eager Mem payload. | No tier change or blanket retained/compound/grouped child, RIGHT or automatic-index/Bloom parity. Saved-group caller evidence is not grouped-child admission. |
| Retained physical FROM producer with outer references → aggregate Mem | Retained projection and outer binding; producer vs consumer bounds and ORDER demand. | [T133](record:///status.md?card=card-t&v=133): six exploratory cases fail prepare on `outer_t.c0` on Review90 source. All six remain open after Review92, which neither adopts the [private Mem correction](#review90-applicability) nor addresses these cases through the adjacent reset fix. | Replacement and affected independent qualification remain required. Private runtime matches do not waive prepare diagnostics. |
| Single limited retained physical FROM producer → implicit aggregate Set/Exists | Linked SELECT handles admission before legacy rejection. Producer bounds are independent; Set keeps raw LIMIT, affinity and NULL membership, while Exists admits finalized output and resolves ORDER without enrolling it in AggInfo. | Available for the [eight Review92 replacements](#review92-applicability), including local, outer-only, mixed and explicit outer-function ORDER for both destinations. Distinct from the Review90 physical Exists witness above. | No support promotion or blanket retained-source admission for grouped, DISTINCT, compound or unbounded shapes. No label implements a guard. |
| Reentered implicit aggregate → saved representative value | Clear saved cells independently of the integer first-row flag; empty input must not retain a prior representative, and a first-row max FILTER rejection must not prevent capture. | [Review92](#review92-applicability): `mem-filter-first` returns INTEGER `5`, INTEGER `5`, NULL, NULL on both drains. Separate from the six open retained-producer Mem cases. | Bounded correction, not a broader Mem, grouped or Window qualification. |
| MATCH scalar operators → result (review81) | Infix `MATCH` / `NOT MATCH` in the ordinary source-free, non-FTS context | Native prepares both but emits no row: SQLite 1/1 `unable to use function MATCH in the requested context` at step and saved reset. TS admits the infix forms and takes the LIKE route: INTEGER `1` / `0`, respectively, then DONE. | **Temporary unsupported; release-blocking.** Contain before affected output pending correction; this label is not a shipped guard. [[card:card-p]] with [[card:card-i-b]] to correct shared admission and execution, without FTS or extension expansion. |
| Explicit MATCH scalar calls → result (review81) | `MaTcH('x','x')` and `MaTcH('x')` in the same context | Native has per-connection `MATCH/2`: two arguments prepare and fail before any row at step and saved reset with the same context error; one argument fails at prepare with SQLite 1/1 `wrong number of arguments to function MaTcH()`. TS rejects both at prepare with SQLite 1/1 `no such function: MaTcH`. | **Temporary unsupported; correction mandatory.** Same owners: restore name/arity and context-error parity, including spelling, phase, saved reset and reuse. Verify infix, negation and explicit arities on all three images with LIKE/GLOB controls. |
| JSON scalar operators → result (review81) | Infix `->` and `->>` | Available for the witnessed operands `'{"a":1}'` and `'a'`: both engines return TEXT `1` via `->` and INTEGER `1` via `->>`, with DONE and reset/replay. No JSON representation defect shown here. | Stable target for the bounded infix slice after qualification; preserve both result classes and lifecycle. No support promotion or inference about explicit names or broader JSON combinations. |
| JSON scalar functions → result (review81) | Quoted `"->>"(json,path)` and `"->"(json,path)` | Native registers both at arity two. On the same operands, explicit `"->>"` returns INTEGER `1` then DONE natively; TS rejects at prepare with SQLite 1/1 `no such function: ->>`. Explicit quoted `"->"` is **unverified** in the paired captures. | **Temporary unsupported** for the witnessed failure; no support claim for the unverified form. [[card:card-r]] with [[card:card-i-b]] to correct public lookup/dispatch and qualify both quoted names. |
| JSON internal dispatch names used as public calls (review81) | `json_arrow_sql(json,path)` / `json_arrow(json,path)` | Native rejects both at prepare with SQLite 1/1 `no such function` naming the call; TS admits the internal names via the descriptor catalog, returning INTEGER `1` and TEXT `1`, respectively, then DONE on the same operands. | Not supported public names; remove public admission and verify prepare rejection and reuse, retaining internal dispatch and matching infix behavior. Same JSON/resolver owners; mandatory correction, not an experimental public API. |
| HTTP URL → immutable database / API statement lifecycle | Identity/gzip, decoded caps, early teardown, pre-abort/deadline, BUSY/reset/finalize, private/work/row caps | Available controls, A12–15/A21 candidate applicability unclosed | Stable mandatory acquisition/control contract after R3/R4; labels cannot waive cleanup or error-before-publication. |

<a id="review90-applicability"></a>

**Review90 applicability.** [Root Review90](record:///review.md?card=project&v=90) accepts the two SELECT/VM seams above on source `e947a325b9b81467d073ecded0d1bd9efa1fb30e`, tree `bb44585aa822e8b9df8d31266c633ab421d26176`. The [source map](SQLITE_SOURCE_MAP.md#implicit-aggregate-output-order) and [translation guide](TRANSLATION.md) distinguish SELECT-local setup, destination-specific LIMIT and finalized output admission. Review78 accepted AggInfo identity, not this later ORDER setup. Independent prelanding evidence applies by [exact replayed tree](work:///cards/card-t-k/processes/proc-06eb47976a89/stderr.log) and unchanged test/build/fixture/oracle inputs; the [earlier setup-only red](work:///cards/card-t-k/processes/proc-91a5affd4ba7/stdout.log) stopped at the first added mismatch. The physical witness binds `(2,3)` then `(4,1)` and matches pinned SQLite 3.53.4 with both drains, column `s` and four NULL metadata fields, `?1`/`?2`, reset and finalize. The exact-tree UTF-8 evidence and [landed UTF-16 checks](record:///status.md?card=card-t-k&v=6) (9/9 per LE/BE encoding) are bounded; the UTF-16 public checks are not internal dispatch or real transport evidence. Review90's focused, bind/reset and regression counts overlap. No allocator parity or general SELECT, R2 or stable-materializer qualification follows.

**Private Mem work, not a replacement.** [Review91](record:///review.md?card=project&v=91) accepted the documentation-only ledger at `ae7e152e388d70754830c6ab7158d2c45516d2ac` / tree `f49b1ba70850590e7d057f3bfcc399a000d551ee` and upheld the private Mem hold. The [neighbor comparison](work:///cards/card-t-k/shell/combined/neighbor-delta.log) records the historical 14/132 discrepancies on Review90 source (six Mem, eight Set/Exists). [T133](record:///status.md?card=card-t&v=133) and the [independent diagnosis](record:///status.md?card=card-t-n&v=1) retain private v3 (advertised commit `92d2165122bed6c2f85ccc2859cf1f9f7e4c9254`, independently replayed tree `416ee70b57cc3d07cad998a4451ab9f2135e8493`). The six Mem cases match native privately across all three encodings, but v3 regresses prepare diagnostic precedence for a consumer wildcard with a nested LIMIT or OFFSET: native and Review90 give SQLite `1/1` `no such table: nope`, v3 gives `no such column: missing_bound`. Pre-existing linked/producer nested-bound precedence gaps also remain. No replacement or landing is accepted: original [[card:card-t-m]] reached an accepted RED diagnosis and then failed; [[card:card-t-n]] is blocked pending materially changed input. No inferred later effects, no transfer of private passes and no shared-cause inference for the historical eight Set/Exists discrepancies. The six Mem cases remain held pending supported original-owner access and effect isolation, a materially changed replacement, and independent validation. Do not replay or substitute for held work.

<a id="review92-applicability"></a>

**Review92 applicability.** [Root Review92](record:///review.md?card=project&v=92) accepts the eight Set/Exists replacements and the separate reset/capture correction on `8b248e9583ee89890c1672349fd98ad43084e614` / tree `e778331ba2a347993af876083599d9f51be4d90c`, sole child of the Review91 ledger. The [landed inventory](../test/conformance/review78-implicit-order/cases.json) replaces the eight prior prepare rejections with four INTEGER ones on both drains for every case in each of the three encodings. The [source map](SQLITE_SOURCE_MAP.md#physical-expression-caller-retained-aggregate-set-and-exists) distinguishes Set's local ORDER enrollment and raw gate from Exists' prepare-time resolution and finalized output admission. The neighboring `mem-filter-first` witness changes from four fives on the base and four NULLs on superseded T-O v3 to `[INTEGER 5, INTEGER 5, NULL, NULL]` on both drains: `AggReset` clears data cells but resets `captureSeen` separately to INTEGER zero. This does not replace any of the six held Mem cases. The 14/132 count is historical, not a new full-panel score.

**Evidence scope.** Review92 binds the independent indexed replay to the landed tree and applicable inputs, not a landing rerun or the original carrier's commit identity. Its 24-case panel includes the eight; four separate reentry controls, the 145 Review78 cases plus assertions, and 64/64 affected-file checks are finite, overlapping evidence, not additive release credit. Public comparisons used authenticated UTF-8, UTF-16le and UTF-16be fixtures and pinned SQLite 3.53.4; reached dispatch was UTF-8. Preserve the superseded v3 red and [first private Verify postcheck failure](record:///status.md?card=card-t-p&v=3) (tracked bytecode rewrite), separately from the clean bytecode-disabled rerun. No real HTTP/browser, allocation parity or general SELECT qualification follows.

**Source is not distribution.** Review90 separately accepted the documentation-only R4 ledger at `42f234485525421c628e5c2f8349d4791ddeb252` / tree `7262ad4e670541f33cd1f989edf5b3767b341d99`; its Review88/89 evidence remains on ff23, not reruns or full R4 acceptance. No installed artifact is qualified for the e947 or Review92 runtime bytes. Review83 reporting remains bound to its exact private f6 tar; historical G65/G67 distributions retain their own digests and scopes. No final installed workload, Chromium/Fetch, channel or release credit.

<a id="review93-94-applicability"></a>

**Ordinary ORDER and reached cleanup.** [Root Review93](record:///review.md?card=project&v=93) accepts `2008df1977c26bf4978109e210e56b45f4f3fab1`: the original losing NULL-key row overflowed in output-only `abs(minint)` despite bounded retention; admitted payload and ORDER-owned expressions can still fail, even on rows later skipped by OFFSET. In the [ordinary producer](SQLITE_SOURCE_MAP.md#ordinary-physical-order-with-local-limit), prospective comparator setup is distinct from demand: demanded sorter → actual retained table → LIMIT → physical positioning. Same-producer flattening and view substitution preserve that open; a separate child still gets its table before execution. Complete order proof removes sorter work, not the table. Zero skips OFFSET and scan; bad LIMIT stops before scan. [Root Review94](record:///review.md?card=project&v=94) accepts the test-only observer `a8d01d2dd9f01076d1af5134d6ee1bbae6ef6311`, not a runtime change: ordered LIMIT and exhaustion reach local `PrivateCursorClose` with real byte release; aborted resume releases through error cleanup and reset reports saved cancellation without a second close. The base red expected unordered `Halt`; negative controls distinguish missing local close from balanced terminal cleanup.

**Compiler ownership, not new behavior.** Review93 accepts `611a692ecd5006c6b352f10f23c2488d87ced914`: `select-bounds.ts` emits local LIMIT/OFFSET registers (zero before OFFSET, Mem/Exists normalized, Set raw). Callers retain setup and shared/prepared gates and patch zero targets. Review94 accepts `55347699a040e88154b306f66d1000124f49603b`: multisource `compileTableSelectProducer` → `compileInnerTableSelect` binds the positioned `select-delivery.ts` emitter. RIGHT inline stops and outer-patchable compound stops remain distinct; a sorter-tail stop is not a RIGHT interior exit. Neither move relocates VM dispatch or runtime state. See the [construction map](SQLITE_SOURCE_MAP.md#select-resolution-and-construction) and [translation guide](TRANSLATION.md#parsing-resolution-and-select-construction). The reviews bind sampled finalized programs and typed/error/lifecycle comparisons to their exact inputs, not universal equivalence or installed qualification. Eight unchanged structural nonpasses remain (five compound inventory, one linked scalar dispatch, two scalar/grouped source assertions); masked tails are uncredited. The ordered cleanup observer above accounts separately for the ninth historical red.

**Pre-freeze separation remains open.** [PLAN item 2](PLAN.md#current-finite-jsqlite-10-delivery) requires substantial SELECT emission out of `vdbe.ts`, with execution left in the VM. [Review101 expression extraction](#review101-applicability) and the [unordered and ordered ALL moves](#reviews102-106-applicability) now have distinct compiler owners; significant ordinary, joined/derived, aggregate and other per-arm generation remains VM-hosted. The historical [T144 five-path private carrier](record:///status.md?card=card-t&v=144) `c4d7c675df50ff5c8ad020556bb400d71e77d989` (tree `9dc74abd328f58b1fa14cc23168f8ac3e2589781`, on Review94) was neither accepted nor landed; independent replay authenticated its content, not the original commit object. On both T144 comparison inputs, the positioned CROSS JOIN structural observer failed in all three encodings: it missed the actual `String8` supplying the post-`SeekRowid` equality and `IfNot`. This was a structural coverage failure, not a demonstrated SQL or extraction regression. The positive controls did not reach the masked suffixes, and eight other structural nonpasses remained unchanged. [Review191](record:///review.md?card=project&v=191) records the distinct bounded ordinary emitter landing (`bcf4ed5025901420ecd76ae032d6097f621ed703`); [Review192](record:///review.md?card=project&v=192) records the separate test-only selected-OR observer landing (`81533ba4fd7f491f6d139a37a6ffde75acef2cbd`). Neither lands T144, rescores its historical nonpasses or masked tails, or establishes a wider OR repair. Preserve positioned nonflattenable ORDER staging and genuine DISTINCT LIMIT child under parent ORDER, retained membership and repeated views, Window/derived losing payload, scalar-derived reader errors, scalar ordered ALL/VALUES, grouped KeyInfo, simple count and held Mem work with their owners. The bounds, positioned delivery and [Review101 expression extraction](#review101-applicability) do not close the wider separation requirement or any final R1–R7 gate.

<a id="review101-applicability"></a>

**Review101: cumulative compound correction, then separate expression extraction.** [Root Review101](record:///review.md?card=project&v=101) accepts the cumulative semantic input `d66a4c5611f0c0d178f4a011f9c0d647098f943a` (tree `7662272cd5f6a97f4e18a8808ff79bb2623c5681`) and its sole extraction child `2697b426df93ba3a2d1aa218d42aacb5b24b1d5c` (tree `f01e2c396f1157a48cb1be8986c8d101543c1b44`). Neither semantic intermediate suffices. Private/author wording in the [fidelity audit](reviews/translation-fidelity-2026-09-14.md) describes historical stages, not current rejection or independent approval.

- **Replaced failures, not rescored history.** [T-Y v2](record:///status.md?card=card-t-y&v=2) records `cte-expression-compound` 0/3 at prepare on `b1e89d4d141c36423486a64110aa47d6f36317b7` and initial unselected extraction `b31cb34cc127448500f77609a41e7516758e711f`; native returned INTEGER 4. The retained repair `d0b8fadfc706b69967389516cf7d89abe50f496b` reached 3/3 but left physical CF03 (`compound-aggregate-destinations`) 0/3 at scalar prepare on both base and repair, masking EXISTS and the rest of the tail ([T-Y v3](record:///status.md?card=card-t-y&v=3)). `c01c6587af380b4a6a2b868832951984971d9cce` reached CF03 3/3 and moved eligible unsorted OFFSET before projection, but both intermediates still returned INTEGER 2 instead of 3 at OFFSET 1 after false HAVING ([T-Y v4](record:///status.md?card=card-t-y&v=4)). The cumulative correction replaces those outcomes on the new input, not the original reds or their masked tails.
- **Shared delivery and scan ownership.** The rightmost metadata carrier is not the emitted RHS scan. `compileCteUnionAll` allocates actual linked local sources by identity in the caller's builder alongside retained backing/fill/OpenDup, adapting SQLite's shared `Parse.nTab` without changing VM lookup precedence. Observed backing/fill/reader/RHS `0/1/5/16` include iteration and `Rowid`, not just opens; positioned and saved aggregate outer bindings remain caller-owned. Finalize and test HAVING before OFFSET; an OFFSET-skipped unsorted candidate skips projection, and only delivered output spends the shared stop. EXISTS elides projection; demanded malformed JSON can still error at step with sticky reset.
- **Reached semantic evidence.** [T-Y v5](record:///status.md?card=card-t-y&v=5) binds the cumulative tree to 390/390 paired schedules on pinned SQLite 3.53.4 with identical fixtures/bindings across three encodings: 378 prepares with five ordered metadata fields, 12 prepare errors, 756 execution/reset cycles including 78 step/reset errors. OFFSET 0–4 gives `1,3,5,7,NULL`. The 66/66, 12-file batch reaches the original CF03 and retained tails (each 3/3), including real retained insertion with instrumented suspension, cancellation/sticky reset, refund, rebind/reuse, early reset and later skip/error/limit recovery. This replaces bounded masked fill evidence, not general MATERIALIZED topology or native scheduler/resource qualification.
- **Separate extraction, inherited observer debt.** The [expression ownership map](SQLITE_SOURCE_MAP.md#expression-bytecode-ownership) locates live recursive emission in `expression-compiler.ts` and the separate `program.ts` contracts. Prepare/reprepare still enters `compileSelect`; callers own binding, allocation, reduction, predicate/ON context and linked destinations. `VdbeStatement` onward is byte-identical; the emitted expression module has no VM/facade runtime dependency and `program.js` has no runtime imports. Type coupling and live SELECT generators in `vdbe.ts` remain. [T-Y v7](record:///status.md?card=card-t-y&v=7) records 39 finalized Program pairs (13 callers × three encodings, not closure/state equivalence), fresh public agreement with all 390 parent schedules (native comparison reused, not rerun), reached retained controls and type/build/emitted import. The affected suite was **135 pass, 2 fail, 0 skip in 21 files**. Unchanged BETWEEN is 3 pass/2 fail on both inputs: it expects `Binary op:'AND'` rather than `Boolean kind:'and'`. The positive tail is masked, the first five negatives can fail for the wrong reason, the sixth throws on the absent operation, and the last four are unreached. Separate saved-left/GE/LE/AND/publication and no-eager-fallback checks with ten discriminating cloned-Program negatives do not pass the original observer. Its owner must align the test, not change emission to satisfy it.
- **Remaining obligations.** No general width/linked-scope, Window, ordered/Set/KeyInfo, derived or retained-materialization closure. Keep the [T144 private carrier and its observer red](record:///status.md?card=card-t&v=144) as historical nonpasses and masked evidence, distinct from the bounded [Review191 ordinary emitter landing](record:///review.md?card=project&v=191) and [Review192 test-only selected-OR observer landing](record:///review.md?card=project&v=192). Do not requeue those landed slices or infer wider OR repair or substantial SELECT compiler/VM separation closure. Preserve the scalar Mem, public Count and WR schema holds. [Review98 execution effects](#review98-applicability) and [Review100 inspection effects](record:///review.md?card=project&v=100) remain uncontained; no metadata-only substitute for shared layout/WHERE/SELECT repair. No SQLF rescore, support promotion or R1–R7 closure: structural/semantic accounting, real acquisition/lifecycle, both installed workload scales (including ordinary CTE ORDER/LIMIT), final tar/channel/ESM/Chromium Fetch and independent frozen identity/evidence decision remain required.

<a id="reviews102-106-applicability"></a>

**Reviews102–106: compiler moves and corrections are separate evidence.** [Review102](record:///review.md?card=project&v=102) accepts the Review101 ledger checkpoint `7617b8b1c5a05f3655834e9b8d5ddb42b1c2de66` / tree `e0899390d93336a14051f2282f7cda7481fec9aa` separately from its scheduler child. The linked reviews bind source, fixture, test and pinned SQLite 3.53.4 oracle identities. The named public panels span physical UTF-8/16le/16be images, overlap and are not additive; capture reuse is not a fresh native run. None is final installed artifact or browser evidence.

| Reviewed commit / tree | Bounded applicability | Historical failures and unqualified scope |
| --- | --- | --- |
| [102](record:///review.md?card=project&v=102) `1957e4605fd968084012b81b53aa6b731ca62e1c` / `cd351c281fdc57a3e34749adaa3d8db2706db575` | **Unordered ALL move.** `select-union-all.ts` owns the live arm walk, shared bounds/stops and publication in the caller's builder, preserving real linked scan IDs, retained Once/fill/OpenDup, positioned/saved bindings and projection-free Exists. Reached supplied-builder Output, linked Mem/Exists, derived Yield and reprepare; 51 finalized Program pairs, 12 matching prepare errors, 390 fresh typed schedules per lane on byte-matched reused oracle inputs, and a fresh native scheduling supplement. VM execution unchanged. [T-Y v9](record:///status.md?card=card-t-y&v=9). | Default no-owner builder inspected, not reached. Initial setup/route attempts are not passes. Both lanes refused derived aggregate and bounded aggregate Output before either moved walk. Original suite 172 pass/3 fail per lane: two BETWEEN observer failures and one unconditional ordered-scalar source-contract failure, not proved wrong sorted rows. Hot STAT4 9 discrepant/18 agreeing: unordered bag agrees but first values 1/9 reach FIRST and derived LIMIT 1; S/T adjudication, not proved SQL-defined order or faulty rule. |
| [103](record:///review.md?card=project&v=103) `df181d13187e04651380e73235bd0dcc46d87b54` / `41278ad12614ef28ab7ba6d09c44e6a1a0a030c2` | **Aggregate admission and prepare-order repair.** Represented unordered physical single-table ungrouped aggregate ALL reaches bounded `compileCteUnionAll` Output or retained single-derived `emitDerivedUnionAll` Yield; finalize/HAVING before OFFSET and demanded projection. Expansion descends into each owning arm's SELECT-bearing expressions and FROM children before `pPrior`; aborting source/index lookup can outrank pending wildcard diagnostics. Then resolve bounds in empty context and adjacent widths/arms right-to-left, emit textually. Nested source can beat invalid LIMIT; invalid LIMIT beats inner column with valid FROM; zero still prepares. [165/165 independent public records and route checks](record:///status.md?card=card-t-y&v=12). | `91e8de00` witness; `0672021f` derived 3/3 but Output 0/3; `dc1d8666` 72/72 on its fixture; `6c989964` shallow expansion 117/117 yet 12 independent prepare mismatches; `3430322e` witness-only 141 pass/24 fail. Only final cumulative tip replaces those outcomes. Wider BETWEEN 3/2 and ordered-scalar contract 169/1 remain nonpasses on this input. No blanket ordered/set/DISTINCT, recursive/CTE/VALUES/view, arbitrary derived, scalar or positioned admission. |
| [104](record:///review.md?card=project&v=104) `7ff7575ba4004171da97cc8091d93b3b5b97b096` / `bdf97e4d49e43b0d2a3c9e54a5d705c1ef343390` | **Ordinary physical scalar demand and local cleanup.** Shared dispatch preserves linked/width-adapted and saved/positioned outer bindings. Exists drops discarded DISTINCT/ORDER/projection at runtime, not prepare validation; OFFSET counts eligible inputs (base `(1,0)` vs corrected `(1,1)`), including newly admitted grouped caller controls. Mem opens demanded sorter before bounds/access; proof control needs no sort. OFFSET before `SorterData` does not suppress losing insertion-payload errors. Early or exhausted completion clears local OR RowSet and closes fresh unmatched RIGHT secondary, not borrowed RHS alias; step error still uses statement fallback. [T-R v8](record:///status.md?card=card-t-r&v=8): 150/150, focused lifetime 22/22, owner 3/3, bounded Output 1/1. | `6ddcb10a43d734dffcb22eb19c58d45868355922` returned sampled correct rows but retained 1,080 OR bytes per outer row and extra RIGHT cursor until Halt; omission controls isolate each correction. RIGHT visitor setup failed `Unexpected token 'export'` on parent and tip; no assertions ran. Retained and automatic-index/Bloom exclusions inspected only. No retroactive ordered-scalar contract credit. |
| [105](record:///review.md?card=project&v=105) observer `8262c31cc4f5e2fcd4d00f049fc1146ccc2c0ff9` / `f86458ede3ca7c8b4ec52898c331db081208a630`; child `0fba1630aed427ee57d166bfe8e5b351304067eb` / `d41738beaa65e163196601ce56030739c531be4d` | **Test-only RIGHT restoration, then ordered ALL move.** Locked TS parser selects actual private declaration in Node only. Three positives and six intended negative assertion failures on observer input; positives rerun on extraction child, negatives carry by identical test/declaration. `select-ordered-union-all.ts` owns arm isolation, prefix admission, arm lowering and inherited sorter, delegates merge. Standalone Output owns its Program; supplied builder, coroutine continuation and finalization stay with caller. Reached Output and computed-inner-arm Yield merge: 33 identical finalized records (24 Programs, nine errors/refusals), focused 5/5 + 2/2 + 1/1, byte-checked native capture reuse. [T-Y v16](record:///status.md?card=card-t-y&v=16). | Unlanded extraction sibling `08ab5131cee3429f476f52db49ce625bcc3558fc` is not the child. Separate native panel 24/30 on both inputs, with descriptor and projection gaps below; bounded-derived sorter still failed sticky paging on both. Program equality does not fix any of these. Preserve compound/derived/entry and nested RIGHT reds. Observer restoration is not a RIGHT semantic repair. |
| [106](record:///review.md?card=project&v=106) `426485d4e129ce0478c68b1bf48b3219976b66cb` / `91dc00d053e4c7e3f9a37b8e9e7fb561fd9adaab` | **Retained ordered-arm positioning and drain bounds repair.** Resolved plan, live builder/params and sorter destination enter positioned producer by source identity. Reached child coroutine reads root 2; child LIMIT precedes parent WHERE (binds 0/1/100 → INTEGER `[1,3,20]`/`[3,20]`/`[20]`). Shared LIMIT validation/zero precedes OFFSET and scans/drain (sorter setup can precede); OFFSET skips publication/debit to `SorterNext`; debit follows `ResultRow` or `Copy; Yield`. Zero/empty/exhaustion reach caller continuation, not nested Halt or detached Program. [T-Y v18](record:///status.md?card=card-t-y&v=18): 9/30 parent → 30/30 tip + 6/6 supplements on fresh pinned native replay, typed rows, five descriptors, error/reset/reuse; focused regression/RIGHT visitor 6/6. | Parent `OpenRead root 0` caused Rewind failure on valid images, no rows and sticky step/reset 11, not corruption or proved cursor alias. Position-only negative returns first INTEGER 1 instead of 3; both red controls ×3. Repaired fallback reaches sorter without CompareJump; physical/retained merge controls reach CompareJump on both inputs. Not all reader types reached; direct Output compound-bounds admission unchanged. Not a rescore of Review105's distinct 24/30 panel. |

- **Carry inherited reds.** Review106 samples 19 failures on both inputs: compound 13 pass/1 fail, derived 17/14, entry 61/1, nested RIGHT 57/3. Applicable reuse for other greens does not mean a fresh independent batch. Matching first diagnostics do not clear masked tails. Original SELECT/packed-IN owners must adjudicate three `Missing expected exception` prepares against pinned native. BETWEEN still expects `Binary AND` instead of `Boolean and`; the original observer owner must reach saved-left, GE/LE/AND/publication and ten singly discriminating negatives in the checked-in test, not count scratch discrimination as a pass.
- **Open at the U37 checkpoint (historical).** Joined retained-column rows agree but descriptor `[a,INTEGER,main,t1,a]` differs from native `[a,null,null,null,null]`: trace first-arm descriptor ownership. Outer `d.a+0` refuses at prepare before composer: trace retained projection admission separately. Computed inner-arm merge proves neither. Independently, TS eager global sort diverges from pinned `multiSelectByMerge` (per-arm ordering as needed, coroutine demand). Source-merge alignment and qualification of demand, error order, suspension and finite private work remain release-required. Browser/async wording is not justification and this is not an additional demonstrated wrong row. See [Reviews107–108](#reviews107-108-applicability) for the bounded replacements and current handbacks. See [guide](TRANSLATION.md), [source map](SQLITE_SOURCE_MAP.md#sort-compound-and-aggregates) and [fidelity audit](reviews/translation-fidelity-2026-09-14.md).
- **No broad credit.** Keep linked width/scope, wider retained/materialized topology, ordered/Set/KeyInfo, Window and unqualified producer/destination combinations open. No support promotion, SQLF rescore or final gate closure.

<a id="reviews107-108-applicability"></a>

**Reviews107–108: bounded retained ordered ALL corrections.** These are semantic repairs, not compiler extractions or retroactive credit for the failures recorded at [U37](record:///status.md?card=card-u&v=37). The distinct native panels below use hash-checked UTF-8/UTF-16le/UTF-16be images and metadata-enabled SQLite 3.53.4 ([pin](../reference/sqlite/manifest.json)); do not add their counts or treat them as final artifact evidence.

- **[Review107](record:///review.md?card=project&v=107): naming, provenance and outer projection.** The review accepts the U37 ledger separately from its sole child `fce5e6c28271ca5c86896bb5d78732227028f385` / tree `d48513fc4ce2a72b1a94f2632417eb74199a2a6d`. For the represented retained joined-first ordered ALL with source-free tail, names still come from the leftmost arm; public declaration/origin follow the retained SELECT's terminal EList in its own context. The literal tail now gives `[a,null,null,null,null]`, replacing `[a,INTEGER,main,t1,a]` despite previously matching rows. Renamed/reversed physical-terminal controls distinguish name from origin; execution affinity and collation remain separate. The parent `d.a+0 AS a` now reaches ordinary EList/SelectDest on the live positioned reader, not a projection-index gate or a new evaluator. Output and retained direct/computed controls actually reach merge and caller continuation; the materialized-reader alternative was not shown reached. The distinct Review106 filtered-arm route still reached a global collector without CompareJump on this input. [T-Y20](record:///status.md?card=card-t-y&v=20) records main 24/30 → 30/30 and expanded 24/33 → 33/33, separate provenance and admission negatives, and typed metadata, overflow/reset and reuse controls. This does not qualify joined outer WHERE admission or its affinity behavior.
- **[Review108](record:///review.md?card=project&v=108): demand and capacity.** On Review107's sole child `c9739d5e93268453e1be6a0a826e8dee3754d7df` / tree `4f033d010df17883cb449a9f2fad6c41e8414115`, a structurally eligible filtered, singular retained physical LIMIT child and eligible peer now use arm-local ordering and shared coroutine merge in both tested orders. The root-2 reader still applies the child's LIMIT before the parent filter/EList. Source-free singleton yields without a sorter; merge demands A then B, advances the smaller key (A on ALL equality), drains the survivor, skips OFFSET before publication and debits compound LIMIT afterward. In the nonempty comparison witness, both arm orders reach comparisons before first publication; typed ties and empty-arm drains further distinguish this from Review107's eager collection even when sampled final rows agree. Reached normal and LIMIT exits clean up before enclosing continuation, including tested forward JSON/metadata peers; not all module orders or consumers qualify.
- **Withheld intermediate is not the repair.** `8e5f248a82a39fdc3fdccb8da64933e52290d3a1` / tree `217d47daae8bcf0440dc8d064e193d3289d47eab` reached merge but omitted the ordinary physical peer's sorter fill capacity ([T-Y21](record:///status.md?card=card-t-y&v=21)). The accepted successor threads independent LIMIT or LIMIT+OFFSET registers through both arms' sorter destination into `SorterInsert.topN`/`insertBounded`; bounding drain alone cannot do this. With empty retained arm, LIMIT 1 publishes INTEGER 1 at entry budget 1 in either order; LIMIT 1 OFFSET 1 passes at 2 and fails on first step with saved reset error at 1. DISTINCT has a separate membership charge (pass at 3, fail at 2). Insertion attempts and native EXPLAIN are not occupancy, native runtime counts or allocator parity. [T-Y23](record:///status.md?card=card-t-y&v=23) records 93 matching case/encoding pairs and 261 cycles, focused 6/6 and adjacent scheduler 3/3, plus negatives (Review107 fails all six focused cases; withheld input fails only three capacity cases). Demand/overflow, LIMIT-zero and early stop, suspension, cancellation and reset/rebind evidence applies to these reached paths only. [v985](record:///status.md?card=card-t-c&v=985) recorded outstanding delivery, not a runtime red; only the accepted successor landed ([v986](record:///status.md?card=card-t-c&v=986)).
- **Handbacks from Reviews107–108 to [[card:card-t]] / [[card:card-t-c]].** Grouped and VALUES peers had residual collectors outside those reviews. Three inherited VALUES names differed (`10` vs native `column1`); trace unresolved name ownership separately from collector selection, in both arm orders. Matching values clear neither obligation. Reverse module cases, joined outer WHERE admission/affinity, view/CTE carriers and ineligible retained shapes were outside that qualification. Eighteen unchanged prepare exclusions (including three-/four-arm probes) are not passes. Continue alignment for residual collectors outside the later [landed slices](#landed-select-scope-and-residuals); Review187 moved live ordered merge emission out of `vdbe.ts` without completing substantial compiler separation. See [guide](TRANSLATION.md), [map](SQLITE_SOURCE_MAP.md#sort-compound-and-aggregates) and [audit](reviews/translation-fidelity-2026-09-14.md).
- **Inherited reds remain.** The same 19 first failures are not masked-tail passes. [Separate packed-IN replay](work:///cards/card-t-y/processes/proc-ca5912ad05ea/stdout.log) reaches ordered ALL → Set with matching typed rows and DONE/reset. It establishes that three nested RIGHT temporary-refusal assertions are stale, not that the checked-in suite passes. Replace them through the original owners with a reached positive contract and a genuine adjacent rejection, then reach the tails and lifetime checks; the other sixteen first failures need separate causal decisions. Keep BETWEEN and STAT4 separately assigned. No support-tier, SQLF or R1–R7 credit.

<a id="review96-applicability"></a>

**Review96 storage applicability (historical comparison below).** See [Reviews184–185](#without-rowid-prior-private-hold-and-bounded-landed-settlement) for the later bounded WR correction; it does not qualify public Count. [Root Review96](record:///review.md?card=project&v=96) accepts `3c604acf312aa606e940b06650fc32cd90ed45ce` / tree `239cf27736beaa694e9dfd3d645afd59da959317`. The [internal walk](TRANSLATION.md#immutable-storage-and-schema) follows pinned `sqlite3BtreeCount` using a private stack. Reached controls distinguish visitation (including interior index cells and the final subtree) from matching cardinality alone, and cover unread malformed payload, bad links, repeated pages/depth, interruption, close before completion and unchanged live row/borrow. Pinned SQLite 3.53.4 exact `OP_Count` (`P3=0`) returned 2,003 on roots 2 (table) and 3 (index) at 512 and 65,536 bytes; forced small-root index controls were scans, not exact Count. This is native reference and internal TS storage evidence, not a reached public TS opcode.

- **Reached empty pages:** shared admission after geometry/kind validation covers positioned and forward table reads, index seek and movement, and count. Empty leaf roots and page 1's virtual interior root remain valid; an empty reached child or ordinary empty interior root is corruption, not EOF or separator fallback. Exact interior index hits need not read unrelated children. Same-byte controls observe table prefixes 0/9/0/0 and index prefixes 0/27/0/0 for first leaf, next leaf, first interior and root damage, with step corruption 11 retained by reset/finalize. This extends, not replaces, the revision-bound R3-DE-1 active-path Last evidence.
- **Immutable residency:** common storage copies just the supplied byte view after validation, including offset Buffer and non-copying subtype inputs; not the whole backing buffer or a polymorphic `slice()`. Mutation of offset backing during suspended count still yielded 2,003. No public Fetch alias finding or acquisition policy change.
- **Position and payload lifetime:** failed movement/seek clears stale position and borrow accessors; table scan invalidates the old row before movement work. Suspended payload reads check owner and captured generation through completion and release their iterator. Ordinary BUSY close differs from deferred close, where an existing statement remains usable until last finalize. Owned copies survive; already returned raw views are not revocable. VM positioning dispatch and record assembly remain separate.

**Qualification.** Exact-tree review binds the independently replayed inputs to the landing: 172/172 affected and 147/147 consumer checks overlap; typecheck, fixture/package/build and emitted import are source-bound. The fixture sweep (30 catalog databases and 18 Stage 3 inputs) covers all eight sizes and three encodings, not a public count cross-product or new record-owner qualification. No landing rerun, final HTTP matrix, installed/browser artifact or R3/R4 completion credit; older installed evidence stays artifact-bound.

**Public Count remains open.** Keep resolved `isSimpleCount` eligibility and aggregate fallback, source/WHERE selection of actual root and table/index kind, and reached VM exact `OP_Count` (not an estimate) distinct from storage. Require emitted and reached access, typed result and metadata, success-only publication, cleanup and reuse. [T145](record:///status.md?card=card-t&v=145) retains the unselected private successor: [T-V v1](record:///status.md?card=card-t-v&v=1) independently checked 102 paired cases on v3 but was blocked; the later [author v6](record:///status.md?card=card-t-u&v=6) checks 50 cases plus eight prepare-error controls per encoding on `84ee8c613a0ceb2c6b1046696d445ce36330b61f` / tree `96292a346bc7331d3355e0557b0a9ce6ab55fe27`, including bounded derived/CTE source transfer. The latter needs independent aligned qualification and neither result transfers to integration or qualifies installed Chromium.

- **Selected cursor / KeyInfo:** on the corrected private layout, covering `SELECT a` through `wr_c` should not demand primary KeyInfo; v3 rejected it on `firstmissing`. Noncovering `SELECT b` does demand primary and native reports `LastMissing`. Return to WHERE ownership for selected-cursor demand and native field order/diagnostic spelling; keep covering, noncovering and Count separate.
- **VIRTUAL slots:** on primary storage, native returns INTEGER 20, shared base returned TEXT `z`, and v3 rejects with a secondary PK mapping error; private stored-only slots now match. Do not restore fictitious VIRTUAL slots. WHERE must distinguish positioned primary/dependency slots, secondary-provided values and required primary fetch before ordinary SELECT lowers the generated expression.
- **Masked lifecycle:** joined WITHOUT ROWID is 17 pass/5 fail on base/v2/v3: prepare work cap masks step latch/reset/finalize, and UTF-8 `hex('zz')` expectations mask UTF-16 cancellation/deadline/reset/reuse (`7A7A`/`7A007A00`/`007A007A`). Return those controls to the joined conformance owner; no suffix credit. The historical 0/3 wide retained-compound admission red remains on its original input; [Review101](#review101-applicability) reaches that bounded retained-fill control on the corrected line. The separate explicit MATERIALIZED topology gap remains a retained-producer handback, not a Count regression.

<a id="review98-applicability"></a>

**Review98: historical uncontained WITHOUT ROWID (WR) wrong results.** The bounded combined settlement is in [Reviews184–185](#without-rowid-prior-private-hold-and-bounded-landed-settlement); the original verdict below is unchanged. [Root Review98](record:///review.md?card=project&v=98) accepts the diagnosis and hold, not a fix or guard. On the [Review97 base](record:///review.md?card=project&v=97) (`8b8ab9ff9d31bbc10b114e33dbefdec1aa50932c`, tree `ddde60669ef83b95e45ca47ce35bd21a01e37ca1`; Review96 runtime), the primary field vector includes a nonexistent VIRTUAL payload slot and assigns BINARY to auxiliary fields. Pinned SQLite omits VIRTUAL from the physical vector and preserves declared stored-field collations. Logical `[v,a,b,s,c]` and physical `[a,b,s,c]` must stay distinct. [T-W v3](record:///status.md?card=card-t-w&v=3) records 57 paired comparisons, not 57 passes: pinned SQLite 3.53.4 versus public TS on the same fixture bytes in all three encodings, with typed rows, five metadata fields and drain/reset/finalize controls. Mocked Fetch is not installed qualification.

- **Wrong values, order and matches.** Direct primary `v` is TEXT `z` instead of INTEGER `20`; stored `(a,b,s,c)` is `(2,40,3,NULL)` instead of `(2,'z',40,3)`. Affected reads include residuals, flattened/retained and scalar consumers. In the discriminating RIGHT JOIN forced through `dep_v`, DESC ORDER by either STORED `g.s` or VIRTUAL `g.v` returns PKs `2,6,5` instead of `6,5,2`, with only the PK projected. `ON … AND g.s=40` emits `(NULL,2)` instead of `(2,2)`; the other unmatched rows agree. TS reads primary slot 3 where native reads 2. The shared body serves matching and unmatched drain; the secondary in the drain supplies the PK for positioning, not necessarily payload. Six table seeks and zero index seeks are accounting, not a per-PC execution trace. The earlier agreeing sort did not distinguish the keys.
- **Nearby controls.** PK and no-VIRTUAL STORED controls agree. Actual secondary-supplied `(s,a)` can agree even in OR arms that seek primary, while a true primary `b` read fails; mixed arms can reuse a cursor with different layouts. LEFT matched VIRTUAL reads differ, but null-extended values and discarded EXISTS projections agree. Forced index choice, a seek, nominal cursor identity and syntactic mention do not establish payload provenance. The aggregate probe was already unsupported; no aggregate or Bloom wrong-answer class was demonstrated. Metadata/PRAGMA layout remains separate.
- **Unlanded schema packet.** [E47](record:///status.md?card=card-e&v=47) (`7bc7b97eeec820134d03b2ba735d4b018ae2b572`, tree `a7a571527c15d50ecdb75d8ba28c7762c54c22b8`) corrects stored layout, separates secondary suffix construction from actual PK fetch slots, preserves collation spelling separately from lookup, and separates comparison width from persistent WR secondary seek capacity. Stored reads improve, but VIRTUAL projection becomes a prepare-time secondary-primary mapping error. Covering `SELECT a … INDEXED BY wr_c` should return INTEGER `1` (`main.wr.a`) with only secondary demand; the packet rejects it with `firstmissing`. A true `b` fetch must report native `LastMissing` without those collations (base wrongly returns INTEGER `1`; native with both collations returns INTEGER `2`); the packet also reports `firstmissing`. Neither the packet nor the native registration control changes the public contract.
- **Structural treatment and ownership.** Projection-only refusal misses ORDER and ON; blanket source/syntax refusal loses valid supplied and discarded cases. No adequate guard was demonstrated or installed. This blocks release even on experimental routes; labels, omitted rows or error after wrong output do not contain it. [[card:card-e]] owns the logical/stored mapping, fetch slots and seek width; [[card:card-s]] owns actual per-read primary/secondary/fetch provenance, OR remaps, match/drain/NullRow paths and demanded KeyInfo in native order; [[card:card-t]] owns VIRTUAL evaluation before physical mapping with dependency, NullRow, affinity/STRICT and nested/saved-register semantics. Qualify the exact combined tree with original and nearby direct, nested, covering/fetch, mixed OR, ORDER/ON and RIGHT/LEFT controls, including typed results, metadata, error order and lifecycle across encodings. Update the guide/API/source map against that behavior, not this diagnosis. Preserve actual E/S prerequisites; the joined prepare budget and UTF-16 hex lifecycle gaps remain separate.

**Prior Count evidence is unchanged.** [Review96 storage applicability](#review96-applicability) remains internal exact entry count, not public SQL Count. [Review97](record:///review.md?card=project&v=97) held both private Count trees; Review98 neither selects them nor transfers their positive cases to integration. No SQLF rescore, support promotion, or R1–R7 gate closure.

**Review81 applicability.** [Root review81](record:///review.md?card=project&v=81) accepts only the descriptor-ownership observer (focused file 4/5 before, 5/5 after), at `5a9e55367c49f8eaf7edc4d6ddea9f84b3334400` / tree `80c684b96803a777e7ac674ca929d715b5807ec7`. The [paired captures](record:///status.md?card=card-i-a&v=48) used its runtime-identical parent `1afdb4b93bcb759be70c2f083be99a29cefd395a` and pinned SQLite 3.53.4: 71/78 agreements per physical UTF-8/UTF-16le/UTF-16be image, 213/234 overall, with the same seven discrepancies per image. These are source-free public API probes with Response-backed Fetch, not stored-text, installed-browser, or real HTTP qualification. The observer neither fixes nor offsets either handback; historical 84/89 remains unrescored and SQLF membership and credit are unchanged.

Pinned `parse.y` lowers MATCH/NOT MATCH through function invocation, `func.c`/`main.c` install the invalid-context `MATCH/2` placeholder, and `resolve.c` probes actual arity before name-only lookup. Pinned `json.c` registers the pointer spellings with distinct JSON/SQL extraction modes. TS `resolve.ts` admits MATCH only via the infix path and `vdbe.ts` lowers it with LIKE. Pointer operators have their own admission and lower to dispatch names that `functions.ts` also exposes through public descriptor lookup. Sequence overlapping resolver/lowering changes through [[card:card-i]]; return exact corrected inputs to [[card:card-i-c]] for independent verification. Containment does not substitute for either production correction.

All rows preserve INTEGER/REAL/NULL/TEXT/BLOB and error distinctions, ordered
metadata, UTF-8/UTF-16le/UTF-16be, legal page sizes512–65536, no runtime native/WASM
backend, and explicit permanent exclusions in SPEC. No native work/plan-count or
tie-order promise is added. Temporary unsupported is continuing scope, not exclusion.

## Finite submitted-issue inventory

Owners below are existing root routes, not new assignments/acceptance. Status is
an evidence obligation, not twenty-one presumed current defects. Root/G/W attach
candidate-bound closure for each before 1.0; duplicates share demonstrated repair
only with both witnesses/consumers covered. Concrete obsolete/not-applicable
rationale must identify source branches and candidate. No row is closed merely
because a newer commit exists.

| ID | Submitted concern / current disposition | Existing owner route; remaining evidence |
|---|---|---|
| A1 | CTE joins/affinity/collation: G23 reproduced; bounded Review51 repair incorporated via G24 | T/N (+J), G/W: preserve finite native witnesses/LEFT/ON/WHERE/affinity/metadata/reset evidence in G26; final combined/release and SQLF applicability remain open. |
| A2 | **Open beyond the witnessed Window EXISTS repair.** [Root review65](record:///review.md?card=project&v=65) accepts landed b21 `8e8182d68cced21212e24927aa9c5bd0bc828921` (tree `d986f53be8262d9322d9596fe638ddbb1c5dee90`) for the false projection and later ORDER-only step errors and physical producer-order ownership, not whole-A2 closure | O/T: b21 skips unused outer projection and later Window work reachable only from discarded outer ORDER, while preserving linked validation and parameter slots, required initial/compatible producer work and faults, direct OFFSET/LIMIT delivery, and Mem/Set value consumption. Physical input ordering no longer inherits enclosing delivery ORDER; no unordered rank parity is claimed. [Independent c75](record:///status.md?card=card-o-b-c&v=75) covers the original source-free and correlated OFFSET 0/1 witnesses and neighboring controls across UTF-8/UTF-16le/UTF-16be; see the [source rationale](research/window-exists-destination.md). Wider frame/materialization, scheduling, error/cleanup and consumer composition remain open. Adjacent comparison stays **24/31 on each input**: six CF03 wide compound/CTE admission failures and one table-derived ORDER/LIMIT 2 missing expected prepare refusal (not proof of wrong rows or safe execution). No Window29 or SQLF credit. **History:** [review64](record:///review.md?card=project&v=64) on `c95239f334a34f58258cb200d78c31a1ae5efdfd` (tree `50e6616b12a794970390b43bca5e14820d9f7193`) accepted only the diagnosis and hold. With a non-NULL INTEGER bind, `SELECT EXISTS(SELECT abs(-9223372036854775808)+row_number() OVER ()) AS n WHERE ? IS NOT NULL` prepared with matching metadata in all three encodings but TS raised code 1 `integer overflow` at step before any row; pinned SQLite 3.53.4 returned INTEGER 1 then DONE. The correlated physical OFFSET 0/1 variants also failed, unlike LIMIT 0 and nonfaulting controls ([c73](record:///status.md?card=card-o-b-c&v=73)). The withheld private partial `fc07f08a4d7e833c813c98c0595960842e0c9252` still errored on `SELECT EXISTS(SELECT row_number() OVER () ORDER BY sum(abs(-9223372036854775808)) OVER ())` in the UTF-8 comparison while pinned SQLite returned INTEGER 1 then DONE; replacing `row_number() OVER ()` with `1` correctly overflowed in both runtimes ([b18](record:///status.md?card=card-o-b-b&v=18)). The partial was not adopted. The [G27 author evidence](research/window-owner-reconciliation.md) remains bounded evidence for local SELECT detection and shared Mem/Exists/Set with prepared LIMIT/OFFSET, including physical/correlated, dead CASE and ORDER/LIMIT controls. |
| A3 | Competing function/aggregate classifiers: bounded Window reconciliation; **no bad-output witness** | O/T: rewrite now uses linked aggregateUses/depth rather than name-only classification; min(2,3) positive typed control stays correct. [Author evidence](research/window-owner-reconciliation.md); no unrelated global classifier or compound closure claimed. |
| A4 | Recursive setup GROUP/HAVING: bounded G23 accepted fix, not STEP closure | N/T: preserve positive/false HAVING/Queue native controls; carry applicability into combined candidate. |
| A5 | Map/decline-after-builder-mutation risk and misleading error; **no proven polluted successful bytecode** | T and affected owners: source/caller map and decline/publication controls at touched paths. Actual concerns require correction, not speculative bug claim. |
| A6 | Retained ORDER/LIMIT before sort: G23 reproduced; Review51 repair incorporated via G24 | T/N (+J), G/W: retain separate A6 witnesses despite shared A1 implementation; sort/tie/negative/zero/early-error controls and final combined applicability. |
| A7 | Window enclosing-expression call replacement: independently reviewed O repair incorporated via G25, exact call/FILTER ownership retained | O/T: G26 enrolls the original native14 UTF8/single-execution/INTEGER-REAL-NULL producer; original public tests cover all encodings/reset. O15/c45-approved W301 extends native/public coverage to18 queries ×3 encodings ×3 executions, TEXT/BLOB and six native prepare negatives; preserve A2/A11/combined qualification gaps. Earlier T-d author output was not independently accepted by this incorporation. |
| A8 | Nested comma LIMIT role: bounded G23 accepted production fix | E/T: exact Lemon production, both forms/nested commas/zero-laziness; native metadata/finalize parity still not established by root51 evidence. |
| A9 | Pre-expansion width, **two sites**: named CTE and unordered UNION ALL | N and J/T: reconcile each separately on candidate, star/named width and error controls; one correction does not close both. |
| A10 | Qualified compound ORDER identity, older363eaa snapshot | J/T: current reproduction/source disposition plus named-vs-positional controls, typed order/LIMIT. |
| A11 | Window key identity, bounded sort elision and retained sorter value reuse: bounded source acceptance remains applicable | [Independent acceptance](record:///status.md?card=card-o-b-c&v=63) of a51 (`ce4dcbd83e7cafc82516d830aefb6f739f6b703a`) over G91: copied keys and final-layer prefix controls, plus alias/ordinal keys copied from projected results, checked against pinned SQLite 3.53.4 in three encodings. The accepted rewrite, effective result-key helper and projected-slot sorter lowering are retained at `c95239f334a34f58258cb200d78c31a1ae5efdfd`. [Source rationale](research/window-owner-reconciliation.md#a11-follow-up-on-g91). This is not a new execution check on c952, an A2 disposition, or installed-runtime coverage; combined acceptance open, A10 separate. |
| A12 | Bounded decoded-length correction supported on G42, retained on G43 | [Root review24](record:///review.md?card=project&v=24)/[review25](record:///review.md?card=project&v=25): gzip/identity decoded caps; Fetch framing is not gzip integrity attestation. Final gates open. |
| A13 | Bounded response teardown correction supported on G42, retained on G43 | Root review24/25: primary error before owned abort/cancel and unpublished storage cleanup; not universal host reclamation or proof of permanent historical leak. |
| A14 | Bounded open-deadline publication correction supported on G42, retained on G43 | Root review24/25: entry-relative elapsed checkpoints and unpublished-owner cleanup; cooperative, not hard-real-time/native interruption parity. |
| A15 | Bounded prepare-control correction supported on G43 | Root review25: source-free/empty/schema admission and late-failure finalize before registration; synchronous parsing is not host-task preemption. |
| A16 | Bounded columnBlob and exposed TEXT producer correction supported on G43 | Root review25: existing Mem renderer, resident encoded bytes/copy lifetime, String8 literal/PRAGMA lowering and quoted NUL admission; not universal encoding certification. |
| A17 | Exact TEST-01 final generated-drift finding independently closed on G43 | [Q40](record:///status.md?card=card-q&v=40)/[c78](record:///status.md?card=card-q-a-c&v=78): four committed controls and16 original-family controls (4stable/12drift), source proof; no runner change or SQL compatibility credit. Original false success preserved. |
| A18 | GLOB translation alignment, older snapshot | P: candidate pinned-source algorithm/typed positive/negative/error reconciliation. |
| A19 | Bounded calendar-state/repeated-floor correction supported on G41, retained on G43 | [Root review23](record:///review.md?card=project&v=23), review24/25: successor34c38fd1/tree1f8b1c32; native120/public240 and installed controls attributed. Rejected d16 repeated-floor reds remain; not universal DATE/timezone or metadata parity. |
| A20 | Bounded `pow`/`power` infinite-exponent correction supported on G90 (`0094d7e0`) | [A20 evidence](research/a20-pow.md): both aliases return REAL 1.0 for bases ±1 with either infinite exponent before shared NaN-to-NULL admission. Pinned-native fixture independently reproduced; G90 public check passed 44 pairs / 132 observations across three encodings, with typed conversion and domain controls. No added corpus credit, universal libm parity, or wider SQLF closure. |
| A21 | Binding-budget contract **ambiguity, not proven bypass**; bounded clarification approved | [B review4](record:///review.md?card=card-b&v=4) accepts candidate04d099c7 on G43: no configured binding ceiling; maxResultBytes remains result-only. [Source/evidence](research/a21-binding-budget.md). Native LIMIT_LENGTH and replacement-error parity remain gaps, not waived requirements. |
| CF01 | Outer WHERE omission; earlier guard/repair not global consumer migration | T/N: bounded historical containment preserved; A1/A6 shared enrollment overlaps ordinary consumers but does not close all retained aggregate/window/set/repeated paths. Source and witness closure required. |
| CF02 | Recursive qualifier resolution | N/T: bounded direct fix evidenced in [CF02](research/recursive-join/cf02-evidence.md); candidate applicability, alias/wrong qualifier and phase controls; not reopened merely by CF04. |
| CF03 | Destination-dependent compound mini-compilers | T/J: [Review101](#review101-applicability) replaces the bounded physical aggregate Mem/Exists prepare failure and reaches its tail. [Reviews102–106](#reviews102-106-applicability) add bounded scheduler/caller evidence; [Reviews107–108](#reviews107-108-applicability) repair represented retained descriptor/projection and merge/capacity paths, not the grouped or VALUES collectors or VALUES naming. Reviews197–201 cover bounded retained destinations/affinities, not general compound lowering; J33’s landed scalar Mem slice is noncompound and does not close CF03. Preserve structural reds and masked tails in [landed evidence](#landed-evidence-since-review190-not-a-current-ref-observation). Migrate remaining affected Mem/Exists/table/derived/set/ordered callers and retire superseded gates/arm loops; source-owned algorithms retained. [Evidence](research/card-t-c-cf03.md). |
| CF04 | Manual recursive setup/step vs ordinary SELECT Queue/Current composition | N/T: G23 bounded setup accepted; STEP/enclosing consumer ownership still open. Source setup/step call edges and history/priority/body-vs-outer limits remain required. [Evidence](research/recursive-join/a4-evidence.md). |
| CF05 | Partial lexical preparation/retained expression consumption, **not blanket missing deep correlation** | T/N/J: NameContext/With identity and enclosing consumers, shared producer enrollment; J29 lexical/type-info and J31 correlated Set (not generic correlation), J33 adds only the landed positioned correlated VALUES scalar Mem; preserve existing working deep references; expression-owned WITH and retained boundaries need exact disposition. |
| CF06 | AggInfo module-position/count source enrollment | T/R/M: source-position/input/group contract through actual JSON/metadata/derived consumers; existing bounded fixes not generic completion. |
| ALG/OWN | Submitted simplification/semantic-owner/algorithm concerns in translation-first and quality reports; compound materialization rationale | T and original semantic owners, root coordinates S/J/N/O as affected: reconcile submitted sections against current source/callers; retire superseded shape dispatch/walkers/manual relocation where replacement lands. Missing machinery is not platform necessity. Keep genuine upstream dispatch/queue/merge and legitimate representation adaptations; no metric quota/global rewrite. Record per-concern repair, duplicate, or candidate-bound legitimate-adaptation rationale. |

## November source-fidelity findings

**Open — mandatory owner reconciliation and repair before 1.0.** The November
22–29 audit proposal (`d06ccfce4d9b473de58b12b59122dbb87c696539`) reports six
behavioral findings from a first-parent review of `8dc6c607..fce5e6c2`, with
witnesses on its parent `fce5e6c28271ca5c86896bb5d78732227028f385` against
pinned SQLite 3.53.4. It also reports earlier UTF-8
reproduction at `8dc6c607`, supporting the audit's inherited-behavior attribution,
not a regression attributed to the intervening landings. The proposal is the
historical source for the witness outcomes and controls below. Its Git identity
and the retained diff are established; the individual execution records are
not independently established by that evidence.

ALL-02's unordered witness belongs to A9's existing unordered ALL site; the
ordered witness belongs to the related ordered compound width work with T/J
and the resolver owner. Use one expanded-width contract and reuse applicable
witnesses rather than double-counting A9 or inventing a separate algorithm.
A9's named-CTE width site remains a separate N obligation; compound evidence
does not close it. No SQLF disposition or count changes.

| ID / owner | Historical witness and reported difference | Source seam and required controls |
|---|---|---|
| **ALL-01 — T, unordered compound and scalar delivery** | `SELECT abs(-9223372036854775808) AS v UNION ALL SELECT count(*) FROM orders LIMIT 1 OFFSET 1`: native INTEGER `4`, TS step overflow. `SELECT x FROM (SELECT abs(-9223372036854775808) AS x UNION ALL SELECT 2 LIMIT 1 OFFSET 1)`: native INTEGER `2`, TS step overflow. | `select.c:selectInnerLoop` applies unsorted, non-DISTINCT OFFSET before projection. `select-union-all.ts` delegates the scalar arm to `compileScalarSelect` without a pre-projection skip; its callback applies paging after evaluation. Preserve Output and retained Yield witnesses and the already-correct ordinary all-scalar control. |
| **ALL-02 — T/J with resolver owner, compound result width** | `SELECT * FROM orders UNION ALL SELECT 1,2,3,4 ORDER BY 1` and `SELECT * FROM orders UNION ALL SELECT count(*),2,3,4`: native prepares four columns and yields five rows; TS rejects at prepare with a width error. | SQLite expands the expression list in `select.c` before linked-width checks in `resolve.c`. `select-ordered-union-all.ts` checks raw result counts; `select-union-all.ts` falls back to raw counts without a linked plan. Check real width errors and left-arm metadata as well as both valid expansions. |
| **EXPR-01 — I / expression IN collation** | `SELECT 'A' IN ('a' COLLATE NOCASE,'b') AS v`: native INTEGER `0`, TS `1`; putting `COLLATE NOCASE` on the left gives `1` on both. | `expr.c:sqlite3ExprCodeIN` uses the LHS collation once on the no-index list path; `expression-compiler.ts` chooses binary-comparison collation for each RHS item. Keep the two-item control separate from RHS representation. |
| **EXPR-02 — I / expression IN RHS selection** | `SELECT 1 IN (1,2,abs(-9223372036854775808)) AS v`: native fails at step (code `1`), TS returns INTEGER `1`. Removing `2` returns `1` on both. | SQLite's `expr.c:sqlite3FindInIndex` and RHS generation select an ephemeral RHS here and evaluate it before probing; `expression-compiler.ts` short-circuits in the scalar-list fallback. Distinguish the constant three-item, two-item, and nonconstant three-item branches. |
| **EXPR-03 — I/T / binary operand emission** | `SELECT NULL + (SELECT abs(-9223372036854775808)) AS v` and `SELECT (SELECT abs(-9223372036854775808)) = NULL`: native NULL, TS step overflow. `NULL IS (SELECT abs(-9223372036854775808))` fails at step on both. | `expr.c:exprComputeOperands` can check a nullable operand before starting the subquery. Outside dedicated Boolean handling, `expression-compiler.ts` eagerly emits both operands left to right. Verify both positions and preserve the `IS` exception. |
| **EXPR-04 — I/T / simple CASE equality** | `SELECT CASE CAST('1' AS INTEGER) WHEN '1' THEN 7 ELSE 9 END AS v` and `SELECT CASE 'A' WHEN 'a' COLLATE NOCASE THEN 7 ELSE 9 END AS v`: native INTEGER `7`, TS `9`. `SELECT CASE (1,2) WHEN (1,2) THEN 7 ELSE 9 END AS v`: native `7`, TS prepare rejects with `row value misused`. | `expr.c`'s `TK_CASE` saves the base as a vector and uses the equality branch generator for each WHEN. `expression-compiler.ts` emits a scalar comparison with no comparison affinity and only base collation. Preserve single evaluation and searched-CASE behavior; correct vector admission through the corresponding owner if it rejects before emission. |

The proposal attributes a rerun to the coordinator: 30 paired observations
(10 SQL cases across the three tracked
`test/fixtures/in-list/orders-{utf8,utf16le,utf16be}.db` images) on compiled
`fce5e6c2` against the pinned native build. It reports typed results, five
metadata fields on successful prepare and two execution/reset outcomes, with
all ten differences reported on all three images, plus separate UTF-8
reverse-operand and nearby controls. These run counts, outcomes,
and earlier-snapshot reproduction are reported, not independently verified here.

**Source corroboration, not execution credit.** In the exact private U45 parent
of this enrollment, the ordered compiler still checks raw result counts and
unordered ALL still has a raw-count fallback. The unordered scalar arm delegates
projection to the scalar compiler with paging in its output callback. In the
expression compiler, the scalar-list fallback has per-item binary collation and
short-circuit emission, ordinary binary emission evaluates both operands, and
simple CASE emits scalar equality with base collation and no comparison affinity.
These observations support the listed mechanisms, not the precise reached
branches or outcomes of the historical witnesses (including vector CASE's
prepare rejection). Resolver, ordered ALL, SELECT program and VM changes since
`fce5e6c2` prevent treating the historical panel as current qualification.

Owners must repair applicable divergences, add durable focused differential
controls, and establish candidate-bound closure or document evidence for an
already-correct, duplicate or inapplicable disposition. Historical enrollment
does not require recreating archived logs. No new reproduction, current defect
attribution, or release qualification is claimed.

## Frozen SQL correctness packet (mandatory pre-1.0)

Owner adoption adds the frozen stopped SQLancer packet without replacing any
A1–A21, CF01–06, algorithm/ownership or R1–R7 obligation. The
[SQLF intake](research/sqlf-intake.md) binds exact inputs, practical first bounded
semantic-owner groups and the complete [361-row disposition map](research/sqlf-dispositions.tsv):
all358 automatic groups plus INITIAL-001/manual hex/vector witnesses. The
MANUAL-HEX and INITIAL-001 reductions retain bounded acceptance under
[root review19](record:///review.md?card=project&v=19)
([hex](research/signed-hex.md), [index](research/index-null-repair.md)).
MANUAL-VECTOR is bounded accepted/fixed on G35 under
[root review20](record:///review.md?card=project&v=20):
[exact candidate and evidence](research/row-between-repair.md#bounded-root-disposition-g35).
All361 entries are preserved; U6's mandatory OPEN **359→358** transition is solely
MANUAL-VECTOR. [T Review57](record:///review.md?card=card-t&v=57) separately accepts
exact SQLF-0001's three original occurrences. [T review62](record:///review.md?card=card-t&v=62)
now accepts SQLF-0004's exact three original encoding members as already fixed
on G68 by exact-DISTINCT semantic production (historical native153/TS1 remains RED).
[Candidate-bound regression/evidence](research/sqlf0004-all.md) preserves original
physical bytes, typed empty BLOB multiplicity, five metadata fields and both-engine
reset;27 comparisons plus combined63/63 are finite overlapping evidence, no new
runtime fix. The ID-specific row changes **357→356 mandatory OPEN**; all361 rows
and other dispositions remain. No same-cause or neighboring-ID closure follows.
SQLF-0002/0003/0010 remain OPEN, not proven independent causes. O18's Window
DISTINCT repair settles only three SQLF-0003 occurrences; group206 remains partial
(G35:49 tested=25 provisional matches+24 nonmatches,157 unrun). Later E46
union89/117 at98d2d214 is evidence-only, not group closure; those revision-bound
counts are nonadditive and do not replace current adjudication.

Existing semantic owners triage/reduce against authenticated current integrated
source, relevant accepted fixes and a qualified pinned3.53.4 oracle. Confirmed
in-scope discrepancies/regressions require source-owned corrections and faithful
regressions before1.0. Already-fixed/duplicate, false-positive, build/profile,
nondeterministic, resource-limit and genuine-exclusion dispositions need explicit
candidate-bound evidence and rationale. Preserve original IDs/inputs when splitting
or merging causes; shared error text alone proves neither duplicate nor root cause.

Historical snapshot363eaa is not G26. Discovery compares typed bags and column
names, not order/full metadata; process failures may include adapter cleanup or
unhandled errors. The stopped88-batch receipt has an incomplete final report,
not successful final coverage. No campaign restart, implementation/probes by this
docs delivery, new blanket research gate or compatibility credit is authorized.
R1 tracks every ID's disposition; R2 requires independent typed/native/error/
metadata/encoding regressions for confirmed corrections; R4/R7 retain actual
resource, adapter and incomplete-run accounting. First useful bounded slices may
proceed before whole-register research is complete. Details and provenance remain
in the intake, not duplicated as a run diary here.

### Exact U38 SQLF dispositions

[Reviews119–121](record:///review.md?card=project&v=121) adjudicate nine original
members, not nine register IDs. All are **already correct on U38**
`3148e38149eb586047c486b1dc29f22fadfd9daa` / tree
`9f869915c728a65877945059fdd1fed5cba28f5a`, with pinned SQLite 3.53.4 and original
UTF-8/UTF-16le/UTF-16be inputs. The TSV retains the original representatives,
keys, witness hashes and symptom classifications.

| Entry / decision | Original report lines in encoding order | Historical TS vs native → exact U38 |
|---|---|---|
| SQLF-0107 / [119](record:///review.md?card=project&v=119) | q13, 14/34/54 | One vs nine NULL rows → nine, DISTINCT one, implicit nine; reset and five prepared metadata fields. Preserve failed Request stringification before prepare; corrected fixture Fetch only. |
| SQLF-0008 / [120](record:///review.md?card=project&v=120) | q19, 20/40/60 | Two vs 17 rows → REAL bit-pattern multiplicities 16+1, DISTINCT 1+1, implicit 17; rowid/REAL control and metadata/reset. Preserve failed native device preflight. Narrow real loopback Fetch, not installed/browser. |
| SQLF-0177 / [121](record:///review.md?card=project&v=121) | q5, 6/26/46 | Three vs 20 rows → 17 empty BLOBs, one TEXT, two NULLs; implicit 20, DISTINCT three. Full rowid/typed bag, metadata/replay, fixture Fetch. Preserve preview and device preflight failures. |

The original reds at `363eaa5e4ad70b005ddb481e55bcbfacbb84f44b` stand. No
isolated historical cause, new runtime fix, SQL order, neighboring-ID credit,
structural promotion or fresh successor execution is claimed. **361 IDs / 351
OPEN** (354→351: 350 current-adjudication and one partial). This is an inventory,
not a defect count. SQLF-0011 remains OPEN, **24/81 verified, 57 unrun**.
SQLF-0007 remains OPEN ([T178](record:///status.md?card=card-t&v=178)); the
unmeasured SQLF-0156 q9 and SQLF-0305 receive no disposition change.

## Submitted algorithm/ownership subregister

The translation-first report explicitly supersedes its earlier recommendations.
These are finite submitted concerns, not permission to resurrect withdrawn designs.
Root and original owners attach candidate-bound dispositions to each row:

| Key | Surviving submission and exact correction boundary | Route / status |
|---|---|---|
| TF1 | Report §1 RETAIN: native WhereLevel implementation state, distinct from WhereLoop candidate; continuation stages and borrowed RIGHT/Bloom labels preserved. Replace displaced parallel collections, not a universal exit/iterator framework. | S/root with T callers: bounded current implementation/source map and regression applicability needed; no current absence inferred from old report. |
| TF2 | Report §2 NARROW: selected retained-window errors are terminal; early preselection declines may remain untouched-builder. No producer preflight/admitted IR, rollback of terminal builders or invented contaminated-program witness. | T/O: current decline/publication controls and source/error-order disposition; overlaps A5 but not automatic closure. |
| TF3 | Report §3 NARROW: implicit-index declaration identity through WR root attachment, not generic DDL/trigger caching. Keep raw declaration vs compacted PK layout phases distinct. | E/schema owners via root: current reuse/column identity, index_list/xinfo/read, error/publication and encoding evidence required. |
| TF4 | Report §4 DROP: proposed window publication-facts policy is withdrawn. Preserve native return-row control as source comparison; no mandatory implementation of rejected policy. | O/T: candidate-bound explanation of legitimate scheduling adaptation/remaining submitted ownership concern, not a fabricated new requirement to add publication facts. |
| Q6 | Quality REPORT P1 function classification; P2 admission/emission; P3 per-level continuation; P4 window setup/scheduling; P5 redundant mixed-module binder; VM switch ownership/lower-cost inventory and C1 width/C2 decline leads (§§91–212). These are contextual rankings, not size/count defects. Translation-first TF1–TF4 supersede conflicting remedies. | Root/semantic owners: reconcile each submitted item to accepted fixes/duplicates/current obligations; C1 overlaps A9 but needs exact-site evidence, C2 overlaps A5/TF2. Metrics do not require quotas, arbitrary splitting or global rewrite. |
| CM | Surviving compound eager-materialization rationale and native merge/control comparison | T/J: route-specific rationale and observable error/work/suspension evidence remain open as described below. |

The ALG/OWN row explicitly includes the surviving compound materialization
question recorded in [card-u consolidation](research/card-u-consolidation.md):
pinned `multiSelectByMerge` uses same-VM coroutine registers/PC, as TS now can.
Bounded eager materialization has real storage/early-work/error/suspension tradeoffs;
"no native resumable stack" is historical, not a current platform justification.
Route-specific rationale and native intermediate error/work/suspension comparison
remain owning Planner obligations, not a ban on legitimate materialization or
permission for card-u to refactor runtime. The owners must enumerate the implicated
report sections in their closure evidence; this aggregate row is not blanket closure
of those submitted concerns.

## Mandatory workload bundle and finite evidence to freeze

Each family requires **both small interactive and larger-but-bounded** cases.
Owners choose concrete fixture sizes/case IDs and finite app settings in existing
workload evidence, then bind hashes/inventory here; these values are **not yet
frozen**, and completion cannot be claimed without them. No workload is removed
merely because a current admission path fails.

| Family | Required coverage / expectations | Remaining owner evidence |
|---|---|---|
| Catalog browser | Chinook Album/Track, parameterized artist/album filters, deterministic pagination with tie keys, count/duration, unmatched LEFT, duplicates, typed/empty results, reset/rebind | W/V with SQL owners: small/larger fixtures, exact independent typed answers, finite settings, cancellation/cap-failure and successful app reuse on final installed distribution, reusing only applicable C34 Python/Chromium results. |
| Application report | Nullable foreign keys, self aliases, collation, exact large integer IDs, grouped HAVING, correlated EXISTS, **ordinary CTE ORDER/LIMIT**, indexed and scan controls | T/S/J/N + W/V: concrete small/larger app cases and expectations; A1/A6 integration does not itself qualify the report bundle. Reuse Review203 under its actual Node HTTP profile and exact applicable inputs; C34 Python checked bodies/panels, not REPORT SQL. |
| Inspection/interchange | Catalog/supported metadata modules, composite WR keys, generated/STRICT, overflow TEXT/BLOB/mixed values, all encodings | E/R/M + storage owners, W/V: small/larger bounded fixture matrix; eight legal page sizes with UTF-16 companions as required by R3; actual acquisition/control cases, no full-file integrity certificate. Reuse the applicable finite C34 inspection results, not full R3 or final R5 credit. |
| Advanced promoted rows | Any selected windows/recursive/set/module cross-products | Existing owners freeze exact structural promotion and finite analytics tests; ordinary technical choice, no new generic human gate. Known wrong results contained even if not promoted; applicable submitted repairs still mandatory. |

## R1–R7 gate board (all OPEN for final 1.0)

| Gate | Completion evidence needed / owner |
|---|---|
| R1 Scope/defects | Root + semantic owners: frozen structural rows, all submitted inventory reconciled and outstanding applicable corrections completed with source-based regressions; known reachable wrong-result classes repaired or contained before output. Guards alone cannot close submitted corrections. |
| R2 Semantics | W + owners: every frozen mandatory item has an applicable pass; new/changed seams compare independently obtained pinned-native typed rows, ordered metadata and applicable error phase/code, all encodings, witnesses/nearby controls/enclosing consumers. Timeout/not-run/drift is not pass; order assertions only where SQL defines order. |
| R3 Acquisition/storage | D/B/storage + W: eight-page-size/UTF-16 sweep, table/index/record/extreme-rowid/overflow/WR/schema, touched-corruption/traversal typed negatives/cleanup, real HTTP identity/gzip, missing/truncated body, decoded caps, early teardown, abort/deadline, CORS/default credentials. |
| R4 Lifecycle/controls | B/H/owners + W: two-cycle reset/rebind/clear, saved errors/reset/finalize, BUSY/deferred close/overlap, BLOB lifetime, open/prepare pre-abort/invalid-expired timeout, mid-work abort, row/file/result/work/private caps/reuse. Representative malformed/oversized/deep SQL and schema SQL-byte/parser/expression-depth bounds; each stable materializing family gets controls. No exhaustive security corpus. |
| R5 Useful workloads | W/V + app/SQL owners: full small/larger bundle above on candidate distribution, exact answers, recorded settings/size/time, cancellation/cap failure and reuse. No general performance promise or weakened workload. |
| R6 Distribution/browser | V/W: typecheck, source package and final channel metadata/exports/contents/install instructions, final tar/closure identity, actually installed ESM and real Chromium/Fetch/demo/workloads/static import; no hidden native/WASM/Node backend. Private source assertions remain separate from conditional registry overlay. Chromium qualification is not Chromium-only product scope. Record browser/OS/tool versions, not all-browser certification. |
| R7 Integrity/decision | G/Q/W/V/root: static/generated drift, complete selected-outcome accounting, original reds plus explicit applicable replacements/nonmandatory dispositions, closure/options/environment-based reuse, affected/combined seams, final-runtime-matching installed/browser evidence, ordinary independent acceptance and one root readiness decision. Publication remains separate. |

All seven gates remain open. R1 retains all applicable submitted and secondary
corrections (A3/A5 not presumed functional failures, A21 not a proven bypass),
safe containment even on experimental paths, and substantial mapped SELECT
compiler/VM separation before freeze; the VM still executes. R2 retains typed,
metadata and error outcomes, original structural nonpasses and the unmeasured
SQLF-0005 invocation. R3–R6 reuse only the exact applicable evidence above;
check final changed and missing seams with actual runtime and environment.
R7 records actual run boundaries and red/masked/not-run/replacement accounting,
static/generated drift, frozen identities and a separate independent root
decision. No whole-corpus gate or readiness/publication authorization.

Orchestration remains serial100000ms/file, at most80 files/batch, independent600s
batch ceiling, prerequisite180s plus appropriate termination grace; not an API
performance guarantee. No global rerun is required when finite applicable reuse
can be demonstrated. Source/harness/fixture/oracle/options/environment changes
must be assessed: shared semantic changes require affected closure and modest
combined seams; installed/browser evidence must match final runtime bytes.

Original W293 full575 remains **RED:546 completed-success,2 failures,1 cutoff,
26 not_run**,64 prerequisites completed0. Root51 reports a bounded composite
575=546 unchanged+29 focused, built/installed230 each and147 native/public pairs;
that does not erase the original600.032s overrun, prove all 1.0 gates or automatically
close A17. Preserve each component's replacement and unchanged-input reasoning;
unknown applicability remains a gap. Full detail in G23/root51 and W records.
Other earlier red/cutoff/not-run invocations, analyzer669.934s>600/cumulative1127.984s
and batch1465.786s/incomplete accounting remain unwaived, not reset by this ledger.

**Resource incident retained:** G8/W238 removed Playwright/core/launcher bytes and
retired log remain unknown. Restored manifests are not lossless recovery; quarantined
120-file reconciliation remains unused. Ancestor owner supplies original artifacts
or explicit specific replacement authority. No speculative reinstall/reset/delete;
use isolated explicit tooling. No resource release or cleanup is asserted here.

## Handoff and continuing scope

This draft identifies requirements and unfilled evidence, not a frozen release
receipt. Existing owners complete their rows and deliver independently verified
updates under [PLAN checkout priority](PLAN.md#current-finite-jsqlite-10-delivery).
Preserve newer shared guidance and historical receipts; no whole-document
cleanup is a prerequisite. Root freezes the final candidate and evidence.
After finite gates and submitted corrections pass, prepare the exact 1.0
handoff, quickstart, demo, limitations and residual ownership. Broader read-only
scope and unsubmitted nonblocking optimization work continue afterward.
