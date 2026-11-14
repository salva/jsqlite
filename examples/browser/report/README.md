# Application report

Purpose-authored employee/sales physical databases: 12/192 employees, 19/289
sales including a nullable orphan, 4096-byte pages, 16/40 KiB, UTF-8/UTF-16le/
UTF-16be. IDs begin at 9007199254740993; names/teams include NOCASE ties and
multibyte text. NULL amounts/managers, empty matches, repeated bindings, duplicate
team names and stable final order keys exercise finite useful branches.

Seven prepared reports, four bindings each. No stored view, runtime evaluator,
SQL-string admission whitelist or native backend. `expected.json` contains complete
native ordered typed cells, five positional metadata fields, exact prepare errors,
SourceID, library/profile/generator and fixture provenance. The ordinary CTE has
one grouped physical producer and an outer ORDER/LIMIT consumer; this is not
multisource stored-view qualification or arbitrary SQL composition credit.

Regenerate into a **fresh** directory using the pinned native oracle library:

```sh
python3 test/demo/report-capture.py /absolute/pinned/libsqlite3-oracle.so /absolute/fresh/output
```

For an already built, isolated served tree (with `dist/` and this app), Node24:

```sh
JSQLITE_DEMO_ROOT=/absolute/tree node test/demo/report.test.mjs
JSQLITE_DEMO_ROOT=/absolute/tree node test/demo/report-midwork.test.mjs
JSQLITE_DEMO_ROOT=/absolute/tree node test/demo/report-browser.test.mjs
python3 test/demo/report-gap.py /absolute/tree
```

The browser test uses development-only Playwright (default
`/opt/saivage-jsqlite2/node_modules/playwright/index.mjs`, override
`JSQLITE_PLAYWRIGHT`; optional `JSQLITE_CHROMIUM`). No Playwright dependency is
loaded by the app. Serve the complete tree via loopback HTTP as in the parent
README. Do not invoke root installation/build commands in the incident-affected
shared checkout; qualification used authenticated owned copies, not root tools.

Normal/cap/preabort/normal UI runs exercise reset/clear/rebind, retained bindings
after controlled errors, finalize-before-close and app reuse. The separate midwork
control overrides only the public random() entropy boundary, aborting after its
correlated physical child executes. Native `random() IS NOT NULL` supplies the
independent rows; entropy is never an expected result cell. No compiler/opcode
instrumentation or timer race. It checks saved error identity, reset/rebind/reuse.
This narrow author evidence does not close global R4midwork or independent review.

[Exact author evidence and carrier](../../../docs/research/card-v-c-g49-report.md).
The app remains experimental, read-only, local assets only, with the parent
README's security and compatibility limitations; no publication or release claim.
