# Physical inspection / exact typed interchange

The static page's inspection panel runs twelve prepared physical-table/metadata
cases per fixture, with all seven supported metadata modules, sqlite_schema,
composite WITHOUT ROWID declaration versus physical PK order, generated
VIRTUAL/STORED columns in STRICT, overflow TEXT/BLOB and mixed storage classes.
SQL, bindings, five ordered public metadata fields, exact typed native rows and
actual results/errors/cleanup are visible. No view, CTE or join is involved.

Small has 8 rows each in wr/strict_values/child; larger has 128 (16x), plus six
mixed rows at each scale. Both include first/last/empty/repeated range bindings.
The larger fixture exercises more overflow chains/physical pages while bounded
selected rows keep interactive output useful; it is not a benchmark or full-file
integrity certificate. All six fixtures use page4096 and UTF8/UTF16le/UTF16be.
WR payloads contain repeated non-ASCII text and 1280-byte BLOBs; expected results
retain all bytes. INTEGER decimal, REAL IEEE754 big-endian bits, NULL, UTF8 TEXT
bytes and BLOB bytes are distinct. Generated values include >2^53 integers.

Generate independently into a **new, nonexistent** owned directory:

```
python3 test/demo/inspection-capture.py /path/to/pinned/libsqlite3-oracle.so /path/to/new-inspection-output
```

Uses the existing multisource native capture ABI/typed encoder, not Python's
sqlite or TS answers. Receipt includes source ID, library/generator SHA256,
compile options and all fixture hashes/lengths. Generation time and the native
disk database_list filename depend on the capture location/time; compare fixture
hashes and semantic cases, not those incidental receipt fields. database_list's
browser resident-memory filename expectation is independently captured from
native :memory:, with the disk answer retained separately. Native metadata is
not rewritten. Errors preserve native prepare code/message; app asserts typed
sqlite classification plus exact code/message. Other app resource-control errors
use public typed classification, not a fabricated native AbortSignal equivalent.

Run the public ESM/HTTP focused test after building, and the actual app browser
regression using the commands in [demo README](../README.md):

```
node test/demo/inspection.test.mjs
python3 test/demo/inspection-gap.py .
```

The page offers normal, deliberate maxWorkUnits0 and preaborted-step controls.
Each handle resets/clearBindings/rebinds, cap/preabort resets and reuses the same
handle successfully, finalizes before close, and a later app run works. Bounds:
10s open/step, 1MiB file,1000rows,10000000work, default VM scheduling. **This
preabort is not genuine midwork cancellation; global R4midwork remains open.**
No full page-size sweep, general composition/performance/browser certification,
R1–R7 closure, 1.0 readiness or publication is implied. [Author evidence](../../../docs/research/card-v-c-g47-inspection.md).
