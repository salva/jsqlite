# Ordinary ordered physical scalar/Mem ownership

Base: 5ae54fae83efc3f10ab522b8948f2bde7c149efd,
 tree600a91b250415220539ef57fb23b3482eb83fe84. Accepted structural RED:
record:///status.md?card=card-t-c&v=854. This is composition ownership repair,
not an invented wrong-result claim. Seven new SQL controls passed 121/121 with
existing controls on the unchanged runtime before migration (proc-35dd6feb0c74).

## Source comparison and representation

Pinned expr.c3888–3965 CodeSubselect emits Once only for invariant children,
initializes NULL, normalizes scalar LIMIT to one or X<>0 while keeping OFFSET,
then invokes SELECT and returns on generation error. select.c1422–1439 SRT_Mem
routes ordered payload to sorter; generateSortTail1734ff and1844ff handles
OFFSET and Mem publication/limit exit. TS uses ordinary builder registers and
linked source identity, not runtime native code or WASM.

The old ordinary ordered physical branch reached residual localCursors,
Once/NULL/computeScalarLimitRegisters/count/OFFSET/capacity and exit patching in
resolvedScalarSubqueryEmitter4340–4406. Its sorter already belonged to physical
SELECT. It now dispatches before that assembly to compileWideSubquery, which
owns those same preparation transitions and childBinding (aggregateOutput and
positionedSources included). It delegates to the same compileInnerTableSelect
KeyInfo/createSelectDelivery insertion/drain. Empty input leaves initialized NULL;
sort tail applies OFFSET before Mem publication and first-row termination.
Correlated executions rebuild; invariant children retain Once within execution.

A shared prelude cannot be deleted globally: DISTINCT, source-free, derived,
compound and Exists residual branches still consume it. No new private assembly
was added, and no dead ordinary-specific sorter exists to remove. The migration
removes the ordinary ordered caller's use of that residual preparation, not the
live residual machinery. The source regression asserts dispatch precedes it.
Earlier nonordered/aggregate/wide/compound routes and finite guards are unchanged.

Factory callers at base: window-filter884, output1753, retained3813, arm4362,
positioned4507, physical/join4777, argument7867, module7936, compound8405,
physical8458, aggregate callback9301. They retain original bindings/linked plans;
this does not certify every caller combination or transfer subsystem ownership.

## Controls and boundaries

The independent tiny fixture has NULL/INTEGER/REAL/text/BLOB input in all three
encodings. Added SQL exercises correlation, rejected/empty rows, explicit NULL
ordering, NOCASE, OFFSET beyond end, zero and negative limits, deterministic
rowid tie breakers, joined physical and retained-parent contexts. Existing
aggregate-depth, IN/EXISTS and lexical refusal controls remain intact.
An additional native C binding sequence and public TS sequence each prepare one
statement, reset/clear/rebind integer LIMIT/OFFSET values, compare typed rows and
five metadata fields twice/reset. The helper's optional bindings preserve its
existing unbound output contract. This establishes that finite int64 binding
sequence, not every native binding type/error API.

No product admission or public ordering guarantee changes: explicit ORDER BY is
still necessary. Source-free/DISTINCT/derived/compound/Exists preparation,
broader retained/literal/group/window/recursive/WITH/manual relocation and
historical-IN provenance remain open under their original owners. Refused inputs
were not used. Exact final commands/outcomes/export remain in the card status;
author evidence is not independent approval, adoption or release qualification.
