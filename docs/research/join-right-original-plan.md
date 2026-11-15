# Original nullable WR RIGHT: production-owner adjudication

> Historical K-a diagnostic on the exact input below, not current runtime or
> release qualification. Its negative access-path finding and original gate
> timeout remain evidence; neither is superseded merely by retaining this file
> in a newer integration. Current contracts belong to
> [the guide](../TRANSLATION.md) and [release ledger](../RELEASE-1.0.md).

Diagnostic architecture addendum for [[card:card-k-a]], not runtime acceptance. Full preceding [s49](record:///status.md?card=card-s&v=49) and [c30](record:///status.md?card=card-s-c&v=30) were read.

## Decision and scope

**No missed translated equality access is demonstrated by the original workload. Fresh pinned native chooses the same quadratic matched scan and exact authoritative positioning.** Do not reopen implementation on n equality seek, outer OR union, primary alias or NotFound elimination. No runtime/test/index/fixture/reference changes or experimental adoption occurred. This materially different source-owner hypothesis was investigated and rejected, not substituted with another evaluator. It does not establish impossibility of meeting the unchanged gate.

Input: `/work/jsqlite2/integration-delivery` HEAD1301e6108174ff4694ff0cdaeccb78067c2a7150, production b54a680c after981967ea. Unrelated modified capture pyc preserved; actual index empty. No whole-tree cleanliness/hash claim.

```sql
SELECT u.x,w.n FROM u RIGHT JOIN w
ON (w.a=1 OR w.b=2) AND w.n=u.x
```

Original helper remains HTTP400×400, all3enc/two executions/reset, typed native bags/five metadata, file60. No ceiling/assertion/workload weakened.

## Actual schema, equality and candidate ownership

Fresh native sqlite_schema:

```sql
CREATE TABLE w(n INTEGER,k TEXT COLLATE NOCASE,v REAL,a INTEGER,b INTEGER,
 PRIMARY KEY(k DESC,n)) WITHOUT ROWID; -- root2
CREATE INDEX wa ON w(a,k); -- root3
CREATE INDEX wb ON w(b); -- root4
CREATE TABLE u(x INTEGER PRIMARY KEY); -- root5
```

400 rows each, no STAT1. n is available but **not a leading index prefix**. Primary physical order `(k DESC NOCASE,n)` maps semantic columns `(1,0)`; wa carries `(a,k,n)`, wb `(b,k,n)`. Complete identity is `(k,n)`, not n alone or SQL declaration order. Equality is ready at w but k/a/b leading fields are not constrained by that equality. No supported skip-scan argument is established without STAT1.

Pinned select.c sqlite3SetJoinExpr412–454 marks ON with EP_OuterON/iJoin before WHERE analysis; resolve.c resolveExprStep retains provenance while resolving w.n to semantic column0 and u.x to true IPK, not aliases. whereexpr.c exprAnalyze1187–1259 adds join dependency to prereqAll, extraRight=x-1, duplicates/commutes column equality retaining marks. Original useful orientation w.n=u.x needs u; commuted u.x=w.n needs w and cannot drive first loop. where.c whereLoopAddAll4975–5008 mPrereq/mPrior/JT_LTORJ/first-past-RIGHT preserves source barrier.

Actual TS analysis on allenc: OR term right/all=2/2, n equality1/3, commuted IPK2/3; outerOn=true/joinOwner1 throughout. Existing synthetic join:left carrier represents RHS outer ON, not SQL reversal. planWhere bounded RIGHT admission permits only owning RHS driveability and retains ON residuals. A provenance refactor needs callers/error/null tests, not changing an enum alone. Relevant current guide580ff/audit1ff and SPEC/PLAN/API/source-map were consulted; this negative result does not promote their finite author evidence to acceptance.

**Native does not prefer OR arms here:** where.c whereLoopAddOr4835 explicitly returns for JT_RIGHT (RIGHT/FULL), as TS btreeLoops does. wa/wb selectivity does not prove an omitted legal native candidate. Enabling Case5 would be a new algorithm/control-flow design, not translating native's selected path.

Native EQP on allenc: SCAN u216, SCAN w215, RIGHT-JOIN w, drain SCAN w215. Actual TS path on allenc: u table-scan run216/out200/prereq0; w sqlite_autoindex_w_1 index nEq0 run215/out180/prereq1, combined cost415/unsorted413/output380 (LogEst, not actual row counts). No missed n-leading candidate and no source reorder can be inferred.

## Exact execution comparison

Native EXPLAIN: cursor0 u/root5, separate authoritative1 and selected2 w/root2. Rewind0 at7; Rewind2 at8; Column2 fields0/1 at9–10; NotFound1→31 at11; OR12–17; equality18–20; complete `(k,n)` match insertion21–26 **before** shared body27–31; Next2 at32 repeated400 per u, Next0 at34 repeated400. NullRow0/2 at35–36; fresh drain4/root2 at37; Rewind4 at38; complete PK39–40; exact NotFound1 at41; native Bloom/Found44–45 then shared Gosub46. wherecode.c2170–2186 disables covering-only omission for WHERE_RIGHT_JOIN and emits this complete-PK NotFound. Separate same-root readers/exact misses/fresh drain are not redundant. Native Bloom is a negative-membership accelerator, not a replacement join.

Fresh disposable HTTP public execution instrumented existing IndexCursor methods without product edits: UTF8 one execution400 rows, first401/next160400/seekExact160800,6976ms. Subsequent diagnostic all-six returned identical counts UTF8 passes0/1 and LE passes0/1 (8160/7760/11323/19426ms), then timed out60 before BE completion, exit124. **Not a passing original gate:** instrumentation counted rows, not helper typed/metadata assertions. Native EXPLAIN proves160000 matched candidate visits/NotFound plus400 drain NotFound, not equal total Btree method counts. Earlier5944 residual counts are historical, not freshly instrumented residuals. No speedup or teardown diagnosis follows; intermittent35s/original60s failures remain unresolved.

## Source identity and primary evidence

Pin SQLite3.53.4 SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`, manifest archive authority preserved. Fresh library sourceid asserted before preparing; O0 column-metadata library SHA256 b71d7d7a505c6ee42f81b432db3e2ed8ec133e3128674caa73a03cbc112ad944, not native performance comparison.

All3 exact schema/count/EQP/EXPLAIN/native400 rows: `work:///cards/card-k-a/join-diagnostic/native.json`. Actual TS analysis/candidates/path: `work:///cards/card-k-a/join-diagnostic/plan.jsonl` (shared references explicitly marked). Scripts native.py/plan.mjs/summary.mjs/counts.mjs/sixcounts.mjs in same purpose-named command-work child. Fixture SHA256 matches existing native.json:

- UTF8 6d23490dc51b65b541ddd04bb1415dc072e69cd2cf98faa87e8a8a462b2b0566
- LE 2ad3c8ad9affdaba86464bc8a842033b4589213baf7fa0ba5a2e26011a789c3b
- BE 056427f02f8bd62ea7c7630dd699813f98d23435b523ab5fb1c4150dc95b147c

Commands: timeout80 sh tools/oracle/build.sh exited124; generated amalgamation retained; timeout80 cc -O0 -fPIC -shared -DSQLITE_ENABLE_COLUMN_METADATA .../sqlite3.c -lm -o .../native.so succeeded. timeout60 python3 .../native.py .../native.so succeeded allenc. Initial plan serialization failed circular JSON (wrapper exit0 printed status1), corrected explicit shared-reference serialization succeeded. Single counts succeeded, all-six timeout124 unresolved. Initial rg unavailable, corrected grep; rejected tmp/internal write URLs changed nothing. No source test suite run or runtime certification claimed.

Raw stdout.log/stderr.log under `work:///cards/card-k-a/processes/`: native proc-f284b1f8cb31; EXPLAIN/terms proc-7c7b0bad19c8; source/terms proc-2f3d542727b9; single counts proc-fe3de3d87665; all-six proc-02d4a2021898; build timeout proc-1bd003681d9c; successful compile proc-07b725321abd. All launched jobs terminal; no unrelated resource/caches cleanup or release certified.

## Alternatives, invariants and handoff

Recommended: return this negative access-gap finding to ROOT/[[card:card-k]]/[[card:card-s]]. Next implementation reentry needs materially new measured source-based primitive/lowering divergence; quadratic native work alone supplies none. Removing an introduced mechanism is simpler than another planner only if exact producer/consumer evidence proves redundancy preserving first errors/accounting/identity. Same-root NotFound and drain are explicitly not redundant; local-payload-copy benefit remains unproved. No datatype/cache microtune or unchanged retry is proposed.

Hash/materialized equality join or outer OR union could theoretically change work but lacks concrete browser/read-only rationale versus chosen pinned path; not proposed. No fixture/index changes, reduced400/encodings/resets, higher watchdog, parallel evaluator or whole-planner rewrite. Keep match-before-WHERE, complete typed/collated PK, independent reader positions, fresh drain/shared continuation, one execution-wide private budget, sticky errors and cleanup.

Tests-first prerequisites for any later justified intervention: original six-execution public gate plus native plan; stale exact PK misses; separate same-root positions; empty/NULL; hit-before-WHERE rejection; complete collated identity; fresh drain/reset/cancel/error/private-budget recovery. Distinguish ready-but-nonprefix n from a true indexed prefix in separate existing fixtures, never changing this original. Owning correction remains with s through ROOT, not this independent design investigation.

Changed proposal file: this evidence addendum only. Existing architecture identity proposal remains separate. Component review must assess prefix/provenance/actual paths and qualifications; system review must assess next-owner boundaries and preserved resource/compound contracts. Both required anew. Diagnostic completion is not implementation acceptance or beta.5 completion.
