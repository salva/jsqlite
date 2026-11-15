# MANUAL-VECTOR / SQLF-0002: G32 NOT BETWEEN research

> Historical G32 rejection and repair handoff. The observations and companion
> `manual-between-results.json` remain unchanged evidence, not expected current
> behavior. Later bounded MANUAL-VECTOR acceptance is recorded in
> [saved-left repair evidence](row-between-repair.md) and
> [the release ledger](../RELEASE-1.0.md). That acceptance supersedes this repair
> handoff, not its failed capture, and does not close grouped SQLF-0002.

## Accepted bounded classification

**Supported**, as assessed in `record:///status.md?card=card-i-a&v=26`:
the original MANUAL-VECTOR witness is an in-scope G32 rejection, with a
source-owned BETWEEN saved-left lowering correction required. This report
retains that classification; it does not promote it to policy, implementation
approval, SQLF closure, or parent/project acceptance.

Assessment authenticated the own clone's exact HEAD/tree and empty tracked/index
diffs and inspected compact outcomes (process `proc-8870631a5366`, exit0).
Purpose-owned untracked runners/fixtures remain, so this is not exhaustive
environment authentication. Reporting reuses the accepted runtime captures;
no new native build or public rerun is claimed here.

## Result and provenance

**Confirmed in-scope rejection on exact G32**, not disposed of by the old vector
corpus. Original witness: `SELECT (1,2,3) NOT BETWEEN (0,0,0) AND (2,2,2)`.
Pinned native returns INTEGER 0; G32 public prepare throws SQLite primary/extended
1, `row value misused`, in all three database encodings.

Actual carrier `/work/jsqlite2/g32-consumers-integration` authenticates commit
`ebdb56e7b7882de6cb4db9913e7346631eb9b1b1`, tree
`f1e9f0d79a05a5ef2e42b9fd15df80d7d1586876`; [[card:card-g]] accepted status32
supplies full integration provenance and retained restrictions. An own-Git
`git clone --no-hardlinks --no-checkout` into
`$SAIVAGE_CARD_WORK_ROOT/manual-between-g32`, detached at that commit, was used.
Original carrier was not changed. The earlier root-checkout missing-object
failure was real there but **not a blocker for this actual carrier**.

Read exact G32 `docs/research/sqlf-intake.md` and `sqlf-dispositions.tsv`:
MANUAL-VECTOR is OPEN-current-adjudication, linked to SQLF-0002 and
`HANDOFF.md#first-priorities`. Read external
`/home/salva/review-inputs/jsqlite-sqlancer-20261111/HANDOFF.md`, SHA256
`d410cb17b0cb9e51641495978f0effe6ba093ff6f8d3222a97835aa5f7ec2610`.
Its historical witness is at 363eaa5e; this is a fresh G32 replay, not a campaign
restart. MANUAL-HEX/INITIAL-001 bounded acceptance, collation, peer/runtime and
G8/W238 resource restrictions remain unchanged. No ledger closure is authored.

Native capture asserts SQLite3.53.4 source ID
`2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`.
Reused previously built card-owned library
`$SAIVAGE_CARD_WORK_ROOT/oracle-build/build/libsqlite3-oracle.so`, SHA256
`1a9ad3868522f193bb0b2c1fd6bea8da6e569636facd48e14e926bcfc26c022b`.
No fresh build or hostile-loader authentication claimed. Source manifest identity
unchanged. Native ran **before** public against native-created UTF8/UTF16le/UTF16be
fixtures. All cases are finite no-credit research companions, not new upstream
assertion credit.

## Source-owned diagnosis

Read current guide predicate/expression sections and mutable audit around joined
predicate branches: neither claims full specialized BETWEEN lowering. Read pinned
parse.y BETWEEN production (TK_BETWEEN plus surrounding NOT), expr.c
`exprCodeBetween` (6048), TK_BETWEEN value/true/false callers (5530/6242/6440),
and `codeVectorCompare` (698) with per-field comparison/CollSeq ownership.

C duplicates the left expression, **exprCodeVector** evaluates it into registers,
then **sqlite3ExprToRegister** preserves its semantic/vector carrier. Synthetic
GE and LE expressions share that saved left value; synthetic AND is sent to
sqlite3ExprCodeTarget or the supplied IfTrue/IfFalse branch callback. Temporary
register release and Expr deletion follow code generation. Vector comparisons
therefore retain widths/per-field affinity/collation and ordinary comparison
control rather than consuming a scalar row object.

G32 generated `expressionFromReduction` (vdbe.ts2232) correctly constructs
between/value/lower/upper/negated. But `compileExpression` BETWEEN at2436
immediately `emit(expression.value)` into **one scalar register**, then emits
lower and upper and scalar Binary comparisons with one affinity/collation.
The vector standalone emit guard at2522 throws `row value misused`; the vector
binary comparison path immediately following that guard is never reached by
BETWEEN. Thus ordinary expanded vector GE AND LE succeeds while BETWEEN fails:
the semantic owner is saved-left BETWEEN lowering and its value/predicate
callers, not general parser admission or the comparison primitive's rejection.
Do not delete that legitimate naked-row guard or add SQL-string rewrites.

Repair should share a source-shaped saved expression/vector register carrier
through both comparisons, retaining field semantics, expected widths and child
once-evaluation. Preserve value versus predicate evaluation and NOT polarity;
do not assume comparison-field laziness means BETWEEN left fields are lazy.
Native `(0,abs(INT64_MIN)) BETWEEN (-1,0) AND (1,0)` actually overflows: saved-left
vector production evaluates the fields before comparing. Source-based callback
counts and multi-column child lifetime remain additional repair gates.

## Finite evidence

`manual-between-results.json` contains exact SQL/bindings, native typed rows,
ordered metadata/errors and every public encoding result. **15 cases ×3 =45:
9 matches,36 mismatches,zero credit**; public exit1 correctly reports gaps.
The three matches per encoding are expanded vector GE/LE, legitimate width error,
and scalar BETWEEN, including successful public reset reruns. All selected vector
BETWEEN forms stop at prepare; this is rejection, not executed wrong results.
Native: manual0, positive1, WHERE7, NOT-WHERE empty, NULL neighbor NULL, definite
false with NULL0, NOCASE1, column-affinity1, INTEGER parameters1, REAL/BLOB1;
width mismatch prepare1, lazy-field and upper-error step1 integer overflow.
Successful native reset codes are captured, not native reruns. Public failures
cannot demonstrate parameter execution, reset/lifetime or accounting behind
admission. Other binding classes/rebinding, exact work/timeout/abort, callback
counts and reprepare remain unverified. Public harness compares exact error
phase/codes/message and successful typed rows/full metadata/reset, but this finite
run is not a completeness claim.

## Reproduction and primary evidence

From project root, with authenticated own clone and existing identified library:

```sh
python3 docs/research/manual-between-native.py "$SAIVAGE_CARD_WORK_ROOT/oracle-build/build/libsqlite3-oracle.so" "$SAIVAGE_CARD_WORK_ROOT/manual-between-g32" > "$SAIVAGE_CARD_WORK_ROOT/manual-between-native.json"
node --experimental-strip-types docs/research/manual-between-public.mjs "$SAIVAGE_CARD_WORK_ROOT/manual-between-g32" "$SAIVAGE_CARD_WORK_ROOT/manual-between-native.json" > "$SAIVAGE_CARD_WORK_ROOT/manual-between-public.jsonl"
```

Native generator reuses exact G32 capture helpers, creates purpose-owned neighbor
databases, and pins SQL before capture. Public generator reuses exact G32 public
runner, changing only capture/fixture locators. No dependency install or runtime
patch. Original executed public generator was an equivalent small command edit
in the disposable clone; retained helper makes that adaptation reproducible.

Carrier authentication proc-966876f3e3b4; clone proc-18724938ebc7; native capture
proc-e402a2787138 (0); public proc-139f65cf6a66 (1,45/9/36); typed summary and hashes
proc-845abba24505. Native partial inline output has retained URL
`work:///cards/card-i-a/processes/proc-e402a2787138/stdout.log`.
Complete compact outcomes are committed here, not dependent on log retention.
Prior attempted direct writes into internal work via file tools and invalid tmp
URL were denied; they made no files. Authorized workspace authoring followed by
command-based disposable generation was used instead; no bypass writes to records.

Return this evidence to the original implementation owner for a source-owned
correction and independent review. No runtime fix, release, campaign reset,
publication, conformance credit or parent completion is claimed.
