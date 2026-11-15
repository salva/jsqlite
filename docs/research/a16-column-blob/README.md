# A16 numeric columnBlob caller correction (G42+A15)

Input: exact G42 archive imported into isolated a15-candidate, retained A15
commit b33a24c56a833d2a444ff7c88f68bcba688bd9ce. A16 changes only the public
columnBlob caller plus regression/evidence/docs; no F renderer replacement.

Pinned vdbeapi.c sqlite3_column_blob delegates to sqlite3_value_blob, which
returns resident MEM_Str/MEM_Blob bytes (expanding zero blobs) and otherwise calls
sqlite3_value_text. vdbemem.c sqlite3VdbeMemStringify owns numeric rendering.
TS now branches on original storage class: NULL returns null; TEXT/BLOB copy
resident bytes; numeric copies Mem, calls existing stringify UTF8, copies bytes,
then releases temporary Mem. Original value/type and row lifetime are untouched.
Public accessors intentionally do not expose SQLite's invalidatable pointers.
No number renderer or core algorithm is introduced.

Native-first original SELECT1.0/1e20/1e-7 gave REAL and UTF8 hex
312e30/312e30652b3230/312e30652d3037 in all encodings, while TS returned JS String
bytes (9 mismatches; accepted status23, proc-e3243fe24b15). Unchanged reproducer
at card-work a16-red/public.mjs now exits0 with9 correct byte results and matching
metadata/type (proc-649474d88d7c). Original red evidence is preserved.

`capture.py LIB` independently obtains compact public sqlite3 oracle results;
checks sourceID 2026-07-24 19:02:57
bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc.
`native.json` stores exact metadata/type/blob bytes for signed64 endpoints,
integral REAL, negative zero, exponents/boundaries, NULL, connection-encoded bound
Unicode TEXT and binary BLOB in three encodings. Reproduce:
`python3 docs/research/a16-column-blob/capture.py "$SAIVAGE_CARD_WORK_ROOT/parameter-reprepare-native/stat4.so"`.
Tests: test/select/a16-column-blob.test.mjs compares those results, accessor order,
initial values/types, copy mutation, bounds/no-row, reset/reuse and copied bytes
surviving DONE/finalize/close. Native capture uses bind_text64 for UTF16 resident
TEXT, matching public bind's connection encoding.

Historical attempt qualification: initial fixture filename typo failed before
runtime; initial Unicode SQL literal oracle exposed UTF8-only scalar production
in UTF16 databases. A16 intentionally isolated its accessor correction using
connection-encoded bound TEXT. The subsequent [producer correction](../utf16-literal/README.md)
replaces that old TS-only literal expectation with pinned native parity, using
String8's existing database-encoding conversion rather than changing columnBlob.
Prior accessor reencoded all TEXT into UTF8; corrected caller preserves actual
resident bytes as sqlite3_value_blob does. Neither bounded matrix certifies all
encoding or numeric rendering behavior.

First corrected native-bound matrix passed3/3 (proc-a6fe5f8e7811). Final combined
qualification and exact commit identity are recorded in card-h-b status; A15's
41 affected tests remain mandatory, with local TypeScript5.9.3 and no ancestor/npx
fallback. No browser, full-package or root integration/release action here.
