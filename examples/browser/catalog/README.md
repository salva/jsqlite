# Two-scale physical CATALOG batch

`test/demo/catalog-capture.py <pinned-native-library>` generates physical Album/Track
fixtures and exact typed, full positional metadata expectations using only pinned
native SQLite, development-only. It refuses existing output fixtures. Run in a
fresh owned source export containing digest-bound `../chinook.sqlite`. Keep parent
[Chinook MIT notice](../CHINOOK-LICENSE.md) with copies. Original rows come from
Chinook; two original duplicate-name tracks and an unmatched album exercise ties
and LEFT. No stored views, runtime native backend or TS-derived answers.

Small: first20 albums plus controls,21 Album/206 Track rows,28672bytes.
Larger: all347 source albums/3503 tracks plus controls,348/3505 rows,225280bytes.
The complete original catalog is a finite useful larger boundary, not a performance
promise. Both use UTF8/4096 pages and physical artist/album indexes. The generator
embeds input/generator/fixture digests in expected.json. REAL IEEE754 bits and
INTEGER decimal text remain distinct; metadata includes name/declaredType/database/
table/origin, preserving duplicate names positionally.

The main static app's CATALOG controls execute artist/album filters, deterministic
page0/page1 (name/AlbumId/TrackId tie keys), changed artist, count/duration aggregate,
unmatched LEFT, duplicate named typed prices/durations and empty/reset/rebind.
Controls also deliberately impose zero work budget or an already-aborted signal
on actual prepared steps, then reset (including saved-error reporting) and execute
successfully on the same handle. This establishes already-visible cancellation,
not mid-operation timer cancellation or a termination/performance guarantee.
Every batch owns one connection; handles finalize before close, operation errors
remain primary over independent cleanup errors. Subsequent normal app use is tested.

`node test/demo/browser.test.mjs` uses actual HTTP Fetch and visible controls for
original smoke plus both scales; configure browser paths as in parent README.
`JSQLITE_DEMO_ROOT` selects an emitted/installed serving root without rebuilding.
`node test/demo/catalog.test.mjs` is an additional Node HTTP prepared regression,
not independent browser credit. `test/demo/catalog-gap.py <root>` preserves the
original two-smoke structural RED diagnosis and checks the completed batch shape.

Author evidence is [G46 CATALOG](../../../docs/research/card-v-c-g46-catalog.md).
Independent assessment and global R5/R1–R7 release acceptance remain separate.
