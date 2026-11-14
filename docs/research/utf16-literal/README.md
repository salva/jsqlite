# Scalar SQL TEXT production: bounded correction over accepted A15+A16

Input is combined `0e3296e49c57695d58c4981f1b302f35930a73d5`, retaining A15
b33a24c. Archive-import baseline60c84788 is a projection, NOT complete G42 archive
contents or original G42 Git ancestry:2825 shared files match;2209 reference
files and551 logs are omitted; local1103-byte `a15-red.mjs` is added. That harness
is not in the18-path product delta. Do not delete historical G42 files to match
the import. [verify-baseline.py](verify-baseline.py) authenticates full archive,
manifest, projection, and changed pre/postimages and exports the reviewed patch
for application onto actual G42, preserving omitted files. Root must still check
its resulting exact input. Run with `--archive G42.tar --manifest source-manifest.jsonl
--repo . --patch-out /owned/task/combined.patch` (output must not exist).
The script pins the reviewed runtime candidate, not later documentation commits.
Exact source/artifact/export identities and command
receipts are in [[card:card-t-c]] status552 and its repair successor; H status9 /
review9 independently approved the prior batch, explicitly excluding this gap.

## Owning branches, not an accessor workaround

Pinned SQLite3.53.4 expr.c5124 TK_STRING calls sqlite3VdbeLoadString;
vdbeaux.c376 emits OP_String8. vdbe.c1414 first installs UTF8 and changes Mem to
database encoding before OP_String resident output, checking conversion/length
errors. The existing TS String8 path already owns this conversion and optional
LIKE P3/P5 TEXT/BLOB pass. `compileExpressionTree` instead emitted an independent
UTF8-only String opcode. It now emits UTF8 program bytes to String8. The old String
variant/dispatch is removed, so no parallel scalar-literal path remains.
Typecheck identified the other caller, pragma.ts `emit`: pinned vdbeaux.c391
sqlite3VdbeMultiLoad likewise emits OP_String8 for strings. Its caller contract
is migrated with the primitive, not left using an obsolete opcode.

Immutable TS programs convert per dispatch instead of native self-modifying
opcode-cache reuse. This existing adaptation costs repeated conversion, preserves
execution-owned Mem/reset and avoids shared mutable cached payload ownership;
it is not a browser requirement to change the encoding algorithm. Conversion
still uses existing Mem changeEncoding and its accounting/error paths, not a new
renderer. columnBlob, numeric stringify and F machinery are untouched.

Pinned tokenize.c396 CC_QUOTE scans only until delimiter or NUL, handles doubled
quotes, and returns TK_ILLEGAL excluding NUL when unterminated. TS's shared
single/double/backtick quoted scanner now stops on NUL too, preserving the illegal
span and existing parser's native error. This does not reject embedded NUL in
bound TEXT or invent an accepted SQL literal syntax. Other tokenizer constructs
are outside this repair; no universal tokenization compatibility claim.

## Reproduction and finite differential controls

`python3 -B docs/research/utf16-literal/capture.py LIB` asserts pinned SourceID,
uses explicit ctypes signatures and public sqlite3 APIs, creates the same physical
t1 schema/data as tools/oracle/sqlite_fixture.c encoding fixtures, and captures
all18 cases (6 per encoding) without sampling. Successful cases run twice/reset:
nonASCII literal, empty literal, bound nonASCII TEXT, bound NUL TEXT, physical TEXT.
The sixth case is actual NUL inside SQL quotes: exact prepare error, not data.
Native records initial type before columnBlob, bytes before columnText conversion,
complete byte-length-decoded text and all five metadata fields. Native fixture
library hash/qualification is recorded in status552; no fresh native build.

`test/select/utf16-literal.test.mjs` compares those public native results against
existing committed encoding fixtures, with twice/reset, metadata/type/text/rawbytes,
copy mutation, row invalidation, and returned copies after finalize/close. A16's
old TS-only UTF8 assertion now uses the exact native per-encoding literal bytes.
Bound NUL remains accepted data. Physical TEXT provides a control independent of
the corrected literal producer. The exact H SELECT is retained unchanged.

Tests-first proc-7654fce1db71:0/3, native generation completed; UTF8 fails missing
NUL prepare error, UTF16le/be fail byte equality. After owning changes, focused
pair6/6 (proc-a406a232f33f; later no-match discovery command made overall exit1,
not a test failure). Initial typecheck removing String found pragma caller; after
migrating it typecheck0. Original44 affected A15/A16 tests plus new3 **47/47**,
zero fail/cancel/skip (proc-16ae8a21a691). Final receipt/export and unchanged-input
native recapture/type/parser checks belong to repair status, not current contract.
No full-product, browser, package/release or independent review claim. Source-
faithful dispatch and these finite results do not certify all encoding behavior.
