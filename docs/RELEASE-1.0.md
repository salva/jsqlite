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

## Authority, precedence and evidence

The accepted root [brief v11](record:///brief.md?card=project&v=11) adopts the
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

Current reviewed bounded base: G69 `51cad9a241ccee05e5925e14af2d478268d9f6ca`,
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
| Remaining release boundary | All355 OPEN SQLF IDs, remaining R1–R7, materializer interruption/cap/reuse and native binding-limit/replacement-error gaps survive. X exactA18 and Y exactR3 are scoped qualifications only; broad dependencies, refusal safeguards and owner-controlled publication are unchanged. No count-derived compatibility credit. |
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
and replacement-error parity remain limitations. Independently, all355 OPEN SQLF
IDs/applicable submitted corrections (R-1) and finite R1–R7 qualification (R-2)
remain release blockers; named passes do not close either. Preserve dependencies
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
The 355-open count in the earlier paragraph is historical: current SQLF remains
361 IDs / 354 open, not a failure count. No prior run is rescored or gate moved.

## Structural support matrix

Two independent axes: **available / candidate / unknown** describe implementation
and evidence; **stable / experimental / temporary unsupported** describe release
treatment. The latter below is a **target proposal**, not a claim any row is
already 1.0 stable or that a label implements a guard. Unlisted combinations are
unknown and require honest admission boundaries, not a blanket compatibility claim.

| Source → consumer/destination | Clauses/functions and boundary | Implementation/evidence now | Proposed 1.0 treatment / necessary evidence |
|---|---|---|---|
| Immutable physical rowid tables/indexes → ordinary SELECT/result/sorter | Parameters, filters, deterministic ORDER/LIMIT, joins/LEFT, grouping/HAVING, correlated EXISTS within represented shared owners | Available bounded routes; [API](api.md)/source map, not universal cross-product | Stable mandatory core after catalog/report native, metadata, lifecycle, indexed/scan and budget cases pass; A8/A9/A15/A16/A18–20 applicability still tracked below. |
| Ordinary single-source physical SELECT → demanded bounded ORDER | Eligible non-DISTINCT, non-retained delivery evaluates keys (including result-owned key slots), then admits before evaluating remaining payload; only survivors commit. OFFSET precedes payload reload. Retained/table and DISTINCT delivery stay eager; unbounded or proof-elided ORDER is not this pruning path. | [Review93/94 applicability](#review93-94-applicability): losing payload skipped, retained open and bounds ordered, and local sorter cleanup observed. | Bounded correction only; no partial-ORDER early-out, tie-order, native packing/spill, quota or cancellation parity claim. |
| Multisource positioned SELECT → direct/sorted destination | WHERE owns advance and the innermost DISTINCT rejection continuation. Eligible unsorted ALL can skip projection on OFFSET; publish before LIMIT/Mem/Exists stop. Sorted delivery stays eager, reloads before OFFSET, resumes at `SorterNext` and exits to caller cleanup. | [Review94](#review93-94-applicability) moves emission into `createSelectDelivery`, not ordinary key-first admission or VM execution. | Ownership-only extraction; no new positioned ORDER staging, payload or support acceptance. |
| Ordinary report CTEs / retained producers → ordinary WHERE/join/sort/final delivery | MATERIALIZED fence/Once/OpenDup; independent readers, affinity/collation, ON vs WHERE, ORDER before final LIMIT | Available bounded producers; A1/A6 shared consumer enrollment incorporated via G24, final qualification open | Stable **required report slice** after repair/combined tests. Cannot remove ordinary report CTEs to pass; other unsupported shapes remain explicit, not known wrong outputs. |
| `sqlite_schema`/`sqlite_master`, supported metadata modules → inspection/report SELECT | Five catalog columns, physical rowid/NULL SQL, declared hidden fields; bounded module mixtures | Available bounded catalog/module consumers | Stable inspection slice after actual workload; not host graph-registration APIs, trigger execution, or general virtual-table support. |
| WITHOUT ROWID / generated / STRICT → inspection and represented physical consumers | Composite PK layout, generated ownership and metadata/type rules; overflow TEXT/BLOB | Bounded routes coexist with [uncontained shifted-slot wrong results](#review98-applicability), including nonprojected ORDER and ON; inspection layout is a separate obligation | Stable mandatory inspection still requires qualification across encodings and legal page boundaries. Resolve the shared layout/read contract and verify affected roles; any interim refusal must precede wrong output and distinguish actual physical reads. No support promotion. |
| Known immutable physical B-tree root → internal exact entry count | Count table leaf cells (not separators) and both leaf and interior index entries, including index-form primary storage. Follow every child in order, including the final right child; no live cursor movement, key/record decode or overflow read. | [Review96](#review96-applicability): private stack, reached-page geometry/type and repeated-page/depth checks; checkpoints at page entry, child edges and batches of at most 64 cell pointers. Recheck owner after suspension; return a checked signed-range `bigint` only on completion. | Internal primitive only. No integrity claim for unread payload, SQL Count admission, root selection, VM dispatch, estimate or support promotion. |
| Compound arms → Result/Mem/Exists/derived destinations | ALL vs ordered/set merge, leftmost metadata and arm-local production; expanded widths and key identity | [Review101](#review101-applicability) covers represented unordered retained/physical Mem/Exists. [Reviews102–106](#reviews102-106-applicability) distinguish unordered and ordered compiler moves, bounded aggregate Output/derived Yield admission and diagnostic order, and the retained ordered-arm positioning/bounds repair. The eager sorter and separate joined descriptor/projection gaps remain; no general CF03/A9/A10 or caller migration closure | Stable only frozen required combinations after corrections; advanced rows experimental or temporary unsupported with tested structural gates. |
| Window producers → direct/retained/nested consumers | Exact call identity, key identity/frame schedules, aggregate-before-window ordering | Available bounded routes; A7 incorporated via G25; A2's witnessed Window EXISTS defects and physical producer-order ownership corrected on b21 (review65); wider A2/frame, scheduling and consumer composition remain open. A11 retains bounded source acceptance, not combined qualification; earlier separate author output remains unadopted | Advanced experimental/temporary unsupported until corrected and qualified; promoted analytics need finite native/resource workload. No experimental known-wrong-result exception. |
| Recursive CTE Queue/Current → setup/step/outer destinations | History/priority, body vs outer limits, ordinary SELECT setup/step enrollment | Bounded A4 setup accepted; CF04 STEP/outer integration remains | Advanced experimental/temporary unsupported boundaries pending required submitted correction; keep genuine queue algorithm, not generic materialization replacement. |
| JSON/module/derived/aggregate sources → enclosing expression/AggInfo consumers | Lexical identity, source-position enrollment, retained expression locations | Available bounded combinations; CF05/06 migration/caller evidence incomplete | Freeze only source-backed rows. Other combinations remain explicit; source-based owner corrections before submitted-issue closure. |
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

**Pre-freeze separation remains open.** [PLAN item 2](PLAN.md#current-finite-jsqlite-10-delivery) requires substantial SELECT emission out of `vdbe.ts`, with execution left in the VM. [Review101 expression extraction](#review101-applicability) and the [unordered and ordered ALL moves](#reviews102-106-applicability) now have distinct compiler owners; significant ordinary, joined/derived, aggregate and other per-arm generation remains VM-hosted. The [T144 private successor](record:///status.md?card=card-t&v=144) is neither accepted nor landed; its paired `String8` OR observer failure is a separate structural coverage issue, not a demonstrated SQL regression or closure of existing OR defects. Preserve positioned nonflattenable ORDER staging and genuine DISTINCT LIMIT child under parent ORDER, retained membership and repeated views, Window/derived losing payload, scalar-derived reader errors, scalar ordered ALL/VALUES, grouped KeyInfo, simple count and held Mem work with their owners. The bounds, positioned delivery and [Review101 expression extraction](#review101-applicability) do not close the wider separation requirement or any final R1–R7 gate.

<a id="review101-applicability"></a>

**Review101: cumulative compound correction, then separate expression extraction.** [Root Review101](record:///review.md?card=project&v=101) accepts the cumulative semantic input `d66a4c5611f0c0d178f4a011f9c0d647098f943a` (tree `7662272cd5f6a97f4e18a8808ff79bb2623c5681`) and its sole extraction child `2697b426df93ba3a2d1aa218d42aacb5b24b1d5c` (tree `f01e2c396f1157a48cb1be8986c8d101543c1b44`). Neither semantic intermediate suffices. Private/author wording in the [fidelity audit](reviews/translation-fidelity-2026-09-14.md) describes historical stages, not current rejection or independent approval.

- **Replaced failures, not rescored history.** [T-Y v2](record:///status.md?card=card-t-y&v=2) records `cte-expression-compound` 0/3 at prepare on `b1e89d4d141c36423486a64110aa47d6f36317b7` and initial unselected extraction `b31cb34cc127448500f77609a41e7516758e711f`; native returned INTEGER 4. The retained repair `d0b8fadfc706b69967389516cf7d89abe50f496b` reached 3/3 but left physical CF03 (`compound-aggregate-destinations`) 0/3 at scalar prepare on both base and repair, masking EXISTS and the rest of the tail ([T-Y v3](record:///status.md?card=card-t-y&v=3)). `c01c6587af380b4a6a2b868832951984971d9cce` reached CF03 3/3 and moved eligible unsorted OFFSET before projection, but both intermediates still returned INTEGER 2 instead of 3 at OFFSET 1 after false HAVING ([T-Y v4](record:///status.md?card=card-t-y&v=4)). The cumulative correction replaces those outcomes on the new input, not the original reds or their masked tails.
- **Shared delivery and scan ownership.** The rightmost metadata carrier is not the emitted RHS scan. `compileCteUnionAll` allocates actual linked local sources by identity in the caller's builder alongside retained backing/fill/OpenDup, adapting SQLite's shared `Parse.nTab` without changing VM lookup precedence. Observed backing/fill/reader/RHS `0/1/5/16` include iteration and `Rowid`, not just opens; positioned and saved aggregate outer bindings remain caller-owned. Finalize and test HAVING before OFFSET; an OFFSET-skipped unsorted candidate skips projection, and only delivered output spends the shared stop. EXISTS elides projection; demanded malformed JSON can still error at step with sticky reset.
- **Reached semantic evidence.** [T-Y v5](record:///status.md?card=card-t-y&v=5) binds the cumulative tree to 390/390 paired schedules on pinned SQLite 3.53.4 with identical fixtures/bindings across three encodings: 378 prepares with five ordered metadata fields, 12 prepare errors, 756 execution/reset cycles including 78 step/reset errors. OFFSET 0–4 gives `1,3,5,7,NULL`. The 66/66, 12-file batch reaches the original CF03 and retained tails (each 3/3), including real retained insertion with instrumented suspension, cancellation/sticky reset, refund, rebind/reuse, early reset and later skip/error/limit recovery. This replaces bounded masked fill evidence, not general MATERIALIZED topology or native scheduler/resource qualification.
- **Separate extraction, inherited observer debt.** The [expression ownership map](SQLITE_SOURCE_MAP.md#expression-bytecode-ownership) locates live recursive emission in `expression-compiler.ts` and the separate `program.ts` contracts. Prepare/reprepare still enters `compileSelect`; callers own binding, allocation, reduction, predicate/ON context and linked destinations. `VdbeStatement` onward is byte-identical; the emitted expression module has no VM/facade runtime dependency and `program.js` has no runtime imports. Type coupling and live SELECT generators in `vdbe.ts` remain. [T-Y v7](record:///status.md?card=card-t-y&v=7) records 39 finalized Program pairs (13 callers × three encodings, not closure/state equivalence), fresh public agreement with all 390 parent schedules (native comparison reused, not rerun), reached retained controls and type/build/emitted import. The affected suite was **135 pass, 2 fail, 0 skip in 21 files**. Unchanged BETWEEN is 3 pass/2 fail on both inputs: it expects `Binary op:'AND'` rather than `Boolean kind:'and'`. The positive tail is masked, the first five negatives can fail for the wrong reason, the sixth throws on the absent operation, and the last four are unreached. Separate saved-left/GE/LE/AND/publication and no-eager-fallback checks with ten discriminating cloned-Program negatives do not pass the original observer. Its owner must align the test, not change emission to satisfy it.
- **Remaining obligations.** No general width/linked-scope, Window, ordered/Set/KeyInfo, derived or retained-materialization closure. Preserve the private ordinary emitter/OR observer, scalar Mem, public Count and WR schema holds. [Review98 execution effects](#review98-applicability) and [Review100 inspection effects](record:///review.md?card=project&v=100) remain uncontained; no metadata-only substitute for shared layout/WHERE/SELECT repair. No SQLF rescore, support promotion or R1–R7 closure: structural/semantic accounting, real acquisition/lifecycle, both installed workload scales (including ordinary CTE ORDER/LIMIT), final tar/channel/ESM/Chromium Fetch and independent frozen identity/evidence decision remain required.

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
- **Separate handbacks to [[card:card-t]] / [[card:card-t-c]].** Joined retained-column rows agree but descriptor `[a,INTEGER,main,t1,a]` differs from native `[a,null,null,null,null]`: trace first-arm descriptor ownership. Outer `d.a+0` refuses at prepare before composer: trace retained projection admission separately. Computed inner-arm merge proves neither. Independently, TS eager global sort diverges from pinned `multiSelectByMerge` (per-arm ordering as needed, coroutine demand). Source-merge alignment and qualification of demand, error order, suspension and finite private work remain release-required. Browser/async wording is not justification and this is not an additional demonstrated wrong row. See [guide](TRANSLATION.md), [source map](SQLITE_SOURCE_MAP.md#sort-compound-and-aggregates) and [fidelity audit](reviews/translation-fidelity-2026-09-14.md).
- **No broad credit.** Keep linked width/scope, wider retained/materialized topology, ordered/Set/KeyInfo, Window and unqualified producer/destination combinations open. No support promotion, SQLF rescore or final gate closure.

<a id="review96-applicability"></a>

**Review96 storage applicability.** [Root Review96](record:///review.md?card=project&v=96) accepts `3c604acf312aa606e940b06650fc32cd90ed45ce` / tree `239cf27736beaa694e9dfd3d645afd59da959317`. The [internal walk](TRANSLATION.md#immutable-storage-and-schema) follows pinned `sqlite3BtreeCount` using a private stack. Reached controls distinguish visitation (including interior index cells and the final subtree) from matching cardinality alone, and cover unread malformed payload, bad links, repeated pages/depth, interruption, close before completion and unchanged live row/borrow. Pinned SQLite 3.53.4 exact `OP_Count` (`P3=0`) returned 2,003 on roots 2 (table) and 3 (index) at 512 and 65,536 bytes; forced small-root index controls were scans, not exact Count. This is native reference and internal TS storage evidence, not a reached public TS opcode.

- **Reached empty pages:** shared admission after geometry/kind validation covers positioned and forward table reads, index seek and movement, and count. Empty leaf roots and page 1's virtual interior root remain valid; an empty reached child or ordinary empty interior root is corruption, not EOF or separator fallback. Exact interior index hits need not read unrelated children. Same-byte controls observe table prefixes 0/9/0/0 and index prefixes 0/27/0/0 for first leaf, next leaf, first interior and root damage, with step corruption 11 retained by reset/finalize. This extends, not replaces, the revision-bound R3-DE-1 active-path Last evidence.
- **Immutable residency:** common storage copies just the supplied byte view after validation, including offset Buffer and non-copying subtype inputs; not the whole backing buffer or a polymorphic `slice()`. Mutation of offset backing during suspended count still yielded 2,003. No public Fetch alias finding or acquisition policy change.
- **Position and payload lifetime:** failed movement/seek clears stale position and borrow accessors; table scan invalidates the old row before movement work. Suspended payload reads check owner and captured generation through completion and release their iterator. Ordinary BUSY close differs from deferred close, where an existing statement remains usable until last finalize. Owned copies survive; already returned raw views are not revocable. VM positioning dispatch and record assembly remain separate.

**Qualification.** Exact-tree review binds the independently replayed inputs to the landing: 172/172 affected and 147/147 consumer checks overlap; typecheck, fixture/package/build and emitted import are source-bound. The fixture sweep (30 catalog databases and 18 Stage 3 inputs) covers all eight sizes and three encodings, not a public count cross-product or new record-owner qualification. No landing rerun, final HTTP matrix, installed/browser artifact or R3/R4 completion credit; older installed evidence stays artifact-bound.

**Public Count remains open.** Keep resolved `isSimpleCount` eligibility and aggregate fallback, source/WHERE selection of actual root and table/index kind, and reached VM exact `OP_Count` (not an estimate) distinct from storage. Require emitted and reached access, typed result and metadata, success-only publication, cleanup and reuse. [T145](record:///status.md?card=card-t&v=145) retains the unselected private successor: [T-V v1](record:///status.md?card=card-t-v&v=1) independently checked 102 paired cases on v3 but was blocked; the later [author v6](record:///status.md?card=card-t-u&v=6) checks 50 cases plus eight prepare-error controls per encoding on `84ee8c613a0ceb2c6b1046696d445ce36330b61f` / tree `96292a346bc7331d3355e0557b0a9ce6ab55fe27`, including bounded derived/CTE source transfer. The latter needs independent aligned qualification and neither result transfers to integration or qualifies installed Chromium.

- **Selected cursor / KeyInfo:** on the corrected private layout, covering `SELECT a` through `wr_c` should not demand primary KeyInfo; v3 rejected it on `firstmissing`. Noncovering `SELECT b` does demand primary and native reports `LastMissing`. Return to WHERE ownership for selected-cursor demand and native field order/diagnostic spelling; keep covering, noncovering and Count separate.
- **VIRTUAL slots:** on primary storage, native returns INTEGER 20, shared base returned TEXT `z`, and v3 rejects with a secondary PK mapping error; private stored-only slots now match. Do not restore fictitious VIRTUAL slots. WHERE must distinguish positioned primary/dependency slots, secondary-provided values and required primary fetch before ordinary SELECT lowers the generated expression.
- **Masked lifecycle:** joined WITHOUT ROWID is 17 pass/5 fail on base/v2/v3: prepare work cap masks step latch/reset/finalize, and UTF-8 `hex('zz')` expectations mask UTF-16 cancellation/deadline/reset/reuse (`7A7A`/`7A007A00`/`007A007A`). Return those controls to the joined conformance owner; no suffix credit. The historical 0/3 wide retained-compound admission red remains on its original input; [Review101](#review101-applicability) reaches that bounded retained-fill control on the corrected line. The separate explicit MATERIALIZED topology gap remains a retained-producer handback, not a Count regression.

<a id="review98-applicability"></a>

**Review98: uncontained WITHOUT ROWID (WR) wrong results.** [Root Review98](record:///review.md?card=project&v=98) accepts the diagnosis and hold, not a fix or guard. On the [Review97 base](record:///review.md?card=project&v=97) (`8b8ab9ff9d31bbc10b114e33dbefdec1aa50932c`, tree `ddde60669ef83b95e45ca47ce35bd21a01e37ca1`; Review96 runtime), the primary field vector includes a nonexistent VIRTUAL payload slot and assigns BINARY to auxiliary fields. Pinned SQLite omits VIRTUAL from the physical vector and preserves declared stored-field collations. Logical `[v,a,b,s,c]` and physical `[a,b,s,c]` must stay distinct. [T-W v3](record:///status.md?card=card-t-w&v=3) records 57 paired comparisons, not 57 passes: pinned SQLite 3.53.4 versus public TS on the same fixture bytes in all three encodings, with typed rows, five metadata fields and drain/reset/finalize controls. Mocked Fetch is not installed qualification.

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
| CF03 | Destination-dependent compound mini-compilers | T/J: [Review101](#review101-applicability) replaces the bounded physical aggregate Mem/Exists prepare failure and reaches its tail. [Reviews102–106](#reviews102-106-applicability) add bounded scheduler/caller evidence, not closure. Migrate remaining affected Mem/Exists/table/derived/set/ordered callers and retire superseded gates/arm loops; source-owned algorithms retained. [Evidence](research/card-t-c-cf03.md). |
| CF04 | Manual recursive setup/step vs ordinary SELECT Queue/Current composition | N/T: G23 bounded setup accepted; STEP/enclosing consumer ownership still open. Source setup/step call edges and history/priority/body-vs-outer limits remain required. [Evidence](research/recursive-join/a4-evidence.md). |
| CF05 | Partial lexical preparation/retained expression consumption, **not blanket missing deep correlation** | T/N/J: NameContext/With identity and enclosing consumers, shared producer enrollment; preserve existing working deep references; expression-owned WITH and retained boundaries need exact disposition. |
| CF06 | AggInfo module-position/count source enrollment | T/R/M: source-position/input/group contract through actual JSON/metadata/derived consumers; existing bounded fixes not generic completion. |
| ALG/OWN | Submitted simplification/semantic-owner/algorithm concerns in translation-first and quality reports; compound materialization rationale | T and original semantic owners, root coordinates S/J/N/O as affected: reconcile submitted sections against current source/callers; retire superseded shape dispatch/walkers/manual relocation where replacement lands. Missing machinery is not platform necessity. Keep genuine upstream dispatch/queue/merge and legitimate representation adaptations; no metric quota/global rewrite. Record per-concern repair, duplicate, or candidate-bound legitimate-adaptation rationale. |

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
| Catalog browser | Chinook Album/Track, parameterized artist/album filters, deterministic pagination with tie keys, count/duration, unmatched LEFT, duplicates, typed/empty results, reset/rebind | W/V with SQL owners: small/larger fixtures, exact independent typed answers, finite settings, cancellation/cap-failure and successful app reuse on final installed distribution. |
| Application report | Nullable foreign keys, self aliases, collation, exact large integer IDs, grouped HAVING, correlated EXISTS, **ordinary CTE ORDER/LIMIT**, indexed and scan controls | T/S/J/N + W/V: concrete small/larger app cases and expectations; A1/A6 integration does not itself qualify the report bundle. |
| Inspection/interchange | Catalog/supported metadata modules, composite WR keys, generated/STRICT, overflow TEXT/BLOB/mixed values, all encodings | E/R/M + storage owners, W/V: small/larger bounded fixture matrix; eight legal page sizes with UTF-16 companions as required by R3; actual acquisition/control cases, no full-file integrity certificate. |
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

This usable draft identifies requirements and unfilled evidence; it is not the
final frozen release receipt. G integrates exact reviewed documentation preserving
shared updates (especially pending A1/A6 guide/API/map changes), then existing
owners complete their rows and root freezes final candidate/evidence. Never replace
newer shared guidance wholesale with this G23-based patch. No whole-document cleanup
is a prerequisite. After finite gates and submitted corrections pass, prepare exact
version1.0 handoff/quickstart/demo/limitations and residual ownership. Broader
read-only scope and unsubmitted nonblocking optimization work continue afterward.
