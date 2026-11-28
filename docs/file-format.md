# SQLite file-format reading design

Status: Stage 3 storage-slice design with acquisition/header/page-source, record primitives, and internal known-root table/index b-tree reading implemented. Later tranches implement bounded schema discovery, generated parsing, resolution, compilation and VDBE execution; their supported SQL surface and evidence are tracked separately in TRANSLATION and the conformance contracts. This storage review grants no general SQL/schema acceptance. Source identity is SQLite 3.53.4 from `reference/sqlite/manifest.json`. Assertions in `test/conformance/cases/stage3-storage.json` remain fixture/backlog evidence and grant no SQL-conformance TS credit.

## Immutable ownership and numeric bounds

`open()` owns one copied, complete file for the connection lifetime, as specified by `api.md`. Acquisition rejects a body over `maxFileBytes`, premature EOF, and lengths not consistent with page geometry before exposing a connection. The storage reader uses immutable `Uint8Array` bytes plus `DataView`; page numbers, byte offsets, payload lengths and cell indexes are JS `number` only after checked integer arithmetic proves `0 <= value <= Number.MAX_SAFE_INTEGER`. SQL integers and rowids are signed `bigint`. A page-number-to-offset calculation is checked as `(pgno-1)*pageSize`, never performed with 32-bit bitwise operators.

The 100-byte database header must have format-3 magic, a power-of-two page size
from 512 through 65536 (header value 1 means 65536), read/write format 1,
reserved byte count 0, and payload fractions 64/32/32. The file must contain
whole pages. The header page count (offset 28) is valid only when nonzero and
the change counter (offset 24) equals the version-valid-for number (offset 92).
A valid header count must equal the count from file length. If the header count
is zero or the counters differ, the reader ignores it and uses the actual file
page count.
Encoding values 1/2/3 mean UTF-8/UTF-16LE/UTF-16BE; value 0 means UTF-8 only for
an actual one-page file. Unsupported clean-snapshot state is `unsupported/temporary`
only when genuinely untranslated; malformed/impossible geometry is SQLite
`SQLITE_CORRUPT` (extended subtype where source establishes one). Fetch/body
failures remain `transport`; `maxFileBytes` and traversal budgets are `limit`;
impossible translator invariants are `internal`.

## Pages, residency, and borrows

The connection owns one `ImmutableStorage` (`src/internal/storage.ts`) that
centralizes format/version/fraction/reserved-byte/page-count/encoding validation,
immutable copied residency, exact page reads and close invalidation. Public Fetch
open maps its typed storage failures to `JSQLiteError`; `BtreeDatabase` consumes
the exact owner held by the returned connection through an internal symbol bridge
(and may be constructed directly only by internal/tests), rather than reloading or
revalidating bytes. Final connection cleanup closes the storage owner and
invalidates page reads, new tree reads, cursor operations and cursor borrows.
Already returned owned payload copies remain valid. `closeDeferred()` with live
statements keeps the owner resident until the last statement is finalized (see
[Lifecycle and cleanup](api.md#lifecycle-and-cleanup)). There is no public
storage accessor.

Because the complete file is resident, Pager/PCache translation is currently a
checked read-only view over one copied byte array, not asynchronous page I/O, a
reference-counted cache, or a journaling cache. `ImmutableStorage.read()`/`page()`
return subarray borrows and reject access after owner close. `BtreeDatabase`
retains the root number when opening a cursor. Seek and first/last descend selected
pages; table/index movement retains active page/cell ancestry and climbs/descends
only the adjacent path, without whole-tree descriptor materialization. Payload assembly is
an owned copy, while its explicit cursor borrow accessor checks both cursor
movement generation and owner liveness. The forward scan also checks both before
each read from its deferred payload-chunk iterator, including after overflow
checkpoints. These checks do not revoke raw byte views already returned.
There is no pager `PageRef`, page-reader reference count, or parsed-page eviction.
Deferred close is connection-owned, not cursor-owned. Public strings and blobs
must be owned values, and internal borrows are limited to their cursor/storage
lifetime.

This adapts `pager.c/h` page acquisition and `pcache.c/h` fetch/release while omitting main-file locks, dirty lists, journal playback and writeback. `btree.c:lockBtree` remains the geometry/header model: page 1 begins its b-tree header at byte 100; other pages at byte 0; usable size is page size minus reserved bytes.

## B-tree pages, cursors, and payload

The internal known-root reader is now implemented in `src/internal/btree.ts` for
format-3 table/index interior and leaf pages. It validates page type/range, cell
count and pointer/content bounds, right-child pointers and touched cell extent.
Tree reads enforce `maxBtreeDepth` and active-path cycle detection. Cursor
construction retains the root number. Seek and boundary positioning retain the
selected page/cell plus ancestry; next/previous use that stack across leaf boundaries.
The forward table scan instead suspends its descent at each row. Row traversal
and physical count apply the same admission rule after page geometry and kind
checks: a reached child must have cells; an empty leaf root is valid, and an
empty interior root may descend through its right link only on page 1.
Successful movement, end of scan, or failed positioning retires the old row
and invalidates cursor borrow accessors. Reading a position or using a borrow
accessor requires a live owner, while `payload()` returns an owned copy.
Index interior records occur between their left and following subtree,
unlike table interior separator keys. Table and caller-supplied index comparators
drive binary boundary seeks without introducing schema/collation approximation.
The implementation is a bounded read primitive rather than a whole-file integrity
checker: freeblock accounting and untouched-page validation remain deferred.

Table interior keys and table-leaf rowids are signed int64 varints represented as `bigint`; page numbers remain checked numbers. Index records use `KeyInfo`/`UnpackedRecord`: preserve field count, encoding, collation, DESC/NULL sort flags, `default_rc` and `eqSeen`. Never substitute JS array/string ordering for `sqlite3VdbeRecordCompare` and `sqlite3MemCompare`.

Local payload follows the exact `btree.c` min/max-local and surplus calculation for page kind and usable size. Overflow page pointers are big-endian u32 page numbers. Implemented traversal checks page range, excludes page 1, detects cycles/duplicates and exact termination, and enforces `maxOverflowPages`; impossible/truncated/repeated chains are corruption, configured exhaustion is a limit. Cancellation/work-unit charging remains for a later execution owner rather than being fabricated in this synchronous internal primitive.

## Records, varints, and text

`src/internal/record.ts` now ports the bounded core of
`util.c:sqlite3GetVarint` and
`vdbeaux.c:sqlite3VdbeSerialTypeLen/sqlite3VdbeSerialGet`. It returns unsigned
varints as exact `bigint`, validates the exclusive read bound, validates record
header and cumulative payload lengths before slicing, and preserves serial types
0..9 as NULL, exact signed `bigint`, REAL `{bits,value,classification}`, and the
integer constants 0/1. Serial 10/11 are explicit format errors. Types >=12 yield
borrowed zero-or-more-byte BLOB or encoding-tagged TEXT slices, preserving empty
TEXT versus empty BLOB. The decoder is internal; byte slices are valid only for
the owning payload's lifetime. The [public value boundary](api.md) converts TEXT
and returns fresh BLOB copies rather than exposing those slices. Focused TS
evidence covers serial classes 0..9, every signed width's extrema and negative
values, exact bigint, raw REAL bits and classes (including signed zero, infinities,
and NaN), all three text encoding tags, empty/nonempty BLOB and TEXT, and
trailing borrow behavior. These
expectations are derived from pinned `sqlite3SmallTypeSizes`,
`sqlite3VdbeSerialGet` evidence tags, and `sqlite3GetVarint`; they are distinct
from the native fixture catalog. Labelled local no-credit safety companions cover
reserved 10/11, malformed/truncated varints and header serials, invalid header
sizes, payload truncation, and non-wrapping huge serial lengths.

TEXT conversion and comparison belong to the Mem/UTF and record-key consumers,
not the raw decoder. See the [source map](SQLITE_SOURCE_MAP.md#persistent-cursor-demand-and-comparison-primitives)
for those owners, and the [API contract](api.md) for admitted public SQL.
The raw decoder retains serial-7 NaN bits. Pinned `vdbeaux.c:serialGet` maps NaN
to `MEM_Null`, and TypeScript Mem conversion likewise produces NULL. Raw NaN
retention is not a public REAL guarantee.

Record header size, serial varints, serial lengths and body sums are checked against
the available payload before access. Unlike upstream `sqlite3GetVarint32`, which
saturates values above uint32 max, the raw reader checks exact values against the
relevant byte bound rather than saturating them.

TEXT starts as `{bytes, encoding}` borrowed from the record. Decode only at the operation boundary that requires text. Port the applicable `utf.c` conversion/invalid-sequence behavior; WHATWG `TextDecoder`, JS lexical comparison and `localeCompare` are not compatibility substitutes. UTF-16 byte counts and endian interpretation remain explicit. Public text is a JS string and public BLOB a fresh `Uint8Array` copy.

## Reproducible coverage

The native fixture producer creates 18 immutable databases: the original eight Stage 2 files plus storage databases at page sizes 512, 1024, 2048, 4096, 8192, 16384, 32768 and 65536, with reserved=0; 4096-byte UTF-16le/UTF-16be companions complete all three encodings. Every storage database contains exact int64-min/max rowids, mixed record storage classes, 2,000 indexed rows (forcing multilevel table/index trees at small sizes), and deterministic text/BLOB overflow payloads. The focused verifier checks header bytes, catalog hashes/source ID, readonly native queries, integrity, exact values/index lookup and four ephemeral malformed companions. It never mutates checked-in fixtures.

Source-derived IDs and explicitly no-credit local safety adaptations are recorded in `test/conformance/cases/stage3-storage.json`. Runtime resource-limit assertions remain named backlog until an implementation can execute them; this document does not claim SQL/storage compatibility.
