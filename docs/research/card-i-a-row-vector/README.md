# Row-value/vector baseline — refuted current-admission conclusion

> Historical I-a reassessment, not the current residual inventory. Preserve both
> captures and their dirty-worktree attribution below. Later bounded MANUAL-VECTOR
> saved-left BETWEEN and predicate-caller acceptance is recorded in
> [repair evidence](../row-between-repair.md) and
> [the release ledger](../../RELEASE-1.0.md); it does not close grouped SQLF-0002
> or validate all residuals below. The replaced pre-reassessment README remains
> available at this path in Git revision
> `b192b968863e365ab7329744f293686ea36009af`; it is historical, not current admission authority.

Owner: [[card:card-i-a]]. Accepted assessment:
`record:///status.md?card=card-i-a&v=21`.
Evidence-only report; no runtime repair or independent implementation approval.

## Classification

**Refuted:** the carried-forward claim that current selected vectors fail
admission or lack vector lowering. This is not bounded-inconclusive, and it does
not refute the truth of the historical captures on their recorded inputs.

Historical evidence commits `f31a27e5`/`05565f52` captured a shared dirty worktree at
STRICT HEAD `3376615bca981c8d4fc5a2fb9da9b3dde60a4039`: 123 attempts,
6 scalar-control matches and 117 mismatch/unimplemented, zero credit. The earlier
report is retained in commit `d0bf503d`. Its absent-vector-lowering and admission
claims must not be read as present implementation facts.

## Evidence and provenance

The accepted assessment observed HEAD `363eaa5e` (abbreviated Git identity) and
**63 changed paths among the 3084 recorded path/content hashes**, including
parser, resolver, VDBE, Mem, schema and compiler/program sources. Earlier
unchanged-hash checks applied only at their earlier assessment. Staged index,
untracked/dependency/environment inputs are not exhaustively pinned. Both old
and new observations are shared-worktree evidence, not behavior attributable
solely to either HEAD. Peer changes were preserved; this card authored no repair.

On the changed worktree, the public runner reports **123 matches, 0 mismatch,
zero credit**. Source spot-check finds the vector Expression variant, generated
vector reduction handler, comparison lowering and vector IN handling. These
observations directly contradict the carried-forward current-admission claim.

Manifest validation passes for 41 cases in UTF-8/UTF-16le/UTF-16be databases,
including 22 selected upstream assertions: `rowvalue.test` 1.1/1.3/1.7
 eq/ne/is/isnot, 2.1 lt/gt/le/ge and 5.1–5.6 with exact t1 setup. The remaining
cases are no-credit companions. Spec, typed native capture, runner and validator
are under `test/conformance/row-vector/`; hashed database fixtures are under
`test/fixtures/row-vector/`. Large artifacts are referenced, not copied here.

Accepted native expectations pin SQLite **3.53.4** source ID:
`2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`.
This assessment reused them; it did not perform a new native build/recapture.
They establish legal literal vector IN, selected NULL/mixed-class/affinity/
collation/arity targets and a lazy later-field overflow discriminator. Actual
pinned owners include parse.y TK_VECTOR/row-list-to-Select production,
codeVectorCompare/codeCompare/exprVectorRegister, sqlite3FindInIndex/
sqlite3ExprCodeIN and VDBE comparison/ElseEq/Found control.

Primary assessment evidence:

- Manifest/hash/HEAD check:
  `work:///cards/card-i-a/processes/proc-c038fa1c902d/stdout.log`.
- Complete changed-source summary and public rerun (exit 0):
  `work:///cards/card-i-a/processes/proc-e5e5ad528d6c/stdout.log`.
- Current source spot-check:
  `work:///cards/card-i-a/processes/proc-7415b69a38d5/stdout.log`.

## Inference

The historical corpus remains a useful finite regression target, but cannot
establish current missing admission or multi-column support. The changed public
implementation matches this finite runner's expectations. That is author-side
bounded verification, not a branch-by-branch fidelity review of intervening
implementation, independent approval, compatibility promotion or release proof.
No single intervening commit is credited with the observed behavior.

## Limitations and unresolved questions

The runner's prepare-error phase/extended-code gates are incomplete. Full origin
metadata, callback-count and multi-column single-evaluation proof, additional
binding classes and repeated rebinding, cleanup/private-state ownership,
resource/work/abort/deadline and reprepare guarantees remain unestablished.
Native reset codes are not native reruns. Three database encodings do not imply
three SQL input encodings. The earlier erroring-field probe establishes selected
laziness, not complete evaluation-count behavior.

Vector BETWEEN/CASE, wider arrangements, outer/nested joins, correlated
limit/order/empty cases, more collations/error precedence and vector index/STAT4
optimization remain residuals unless separately evidenced. Passing 123 cases
neither resolves these obligations nor promotes credit. Original 117 gaps were a
combined admission/error-contract count, not 117 independent semantic defects.
The original reused runner's undefined-cap summary error was corrected and rerun;
its enclosing sequential shell success did not erase that initial failure.

## Recommendations and actionable handoff

Do not route already-landed admission work as if still absent. Parent should
inspect intervening implementation ownership and current evidence before routing
shared child-destination changes to [[card:card-m]]/[[card:card-t]]. Retain generated
vector ownership, per-field affinity/CollSeq/NULL/lazy control and register
lifetime relationships; never replace these with a JS array comparator or
parallel evaluator or remove legitimate scalar width guards indiscriminately.
Safe source-shaped scans remain acceptable; optional vector index optimization
is not an admission gate.

Next verification must target callback-count/single-child evaluation, rebind/reset,
exact error/full metadata and reachable resource/reprepare tests, alongside pinned
C versus current TS branch comparisons. Preserve scalar IN/CASE/BETWEEN,
correlation and peer STAT4/doc/bitwise/research/index/schema edits. These are
outstanding implementation/verification handoffs, not waived scope. Parent owns
routing; independent reviewers and parent/project owners retain their acceptance
and credit decisions.

## Reproduction entrypoints

```sh
python3 test/conformance/row-vector/manifest.test.py
node --experimental-strip-types test/conformance/row-vector/public.mjs
```

The runner's exit 0 means evidence collection completed, not compatibility.
Native regeneration instructions and historical provenance remain in the evidence
scripts and commit `d0bf503d`. This final report consumes the accepted refuted
assessment without a new readiness recheck or runtime change.
