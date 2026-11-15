# G44 ordinary compound correction

## Input and scope

Input is the authenticated G44 archive attributed to commit
`7e6bc7e024932b0adef456680a402a635a8f6446`, tree
`4ba1ef9c1809570960ad99c870c25a98b50455c8` (archive SHA256
`5fd78fff23ea26e651f44a3152fc79e7c75767e07455d143467df355aeecdad4`).
The isolated repository imports that archive; its import commit is not the upstream
Git identity. Status149 retains authentication and original external-packet evidence.
This patch covers ordinary physical A9 and A10 only. Named-CTE A9, stored-view
producers, SQLF357, R1–R7 and root combined/package/browser acceptance remain open.

Original A9 `SELECT * FROM t1 UNION ALL SELECT a,b FROM t1` is a correct negative:
t1 has three columns. The false rejection is star versus a,b,c; star versus a is
also now rejected at prepare, not admitted to an untyped step crash. Original A10
literal b.x ordering must yield INTEGER [3,1] under LIMIT1, not [1,3]. Independent
pinned native receipts were retained in status149; this revision additionally
captures pinned native results with `g44-compound-capture.py`.

## Source ownership

`resolve.c:resolveSelectStep` expands before arity comparison;
`select.c:multiSelect` asserts equal expanded ELists. Ordinary physical ALL now
enters the existing expanded full-row owner before raw width checks or emission.
No alternate evaluator, SQL rewrite or new parser is involved.

`resolve.c:resolveOrderByTermToExprList` resolves the term in each arm NameContext,
suppresses arm-local resolution errors, and compares against its result EList.
`expr.c:sqlite3ExprCompare` compares iTable and iColumn. The merge resolver now
requires a resolved probe; both the full-row preflight and actual coroutine merge
supply it. Direct results compare cursor/column identity; recursive expression
comparison consumes resolved columnUses (cursor, column, lexical depth). Alias
and ordinal precedence remain first. Resolved source wrappers are not object
identities: cursor IDs are the stable within-context source occurrence identity.
No exceptional algorithm substitution is introduced.

## Reproduction and validation

Run from candidate root, explicit `/work/jsqlite2/node_modules/.bin/tsc` 5.9.3;
no install, npx or ancestor compiler discovery. Commands use timeout100s per file,
serial node tests. Capture command:

```
python3 docs/research/g44-compound-capture.py "$PWD" "$SAIVAGE_CARD_WORK_ROOT/g44-compound-native" /work/jsqlite2/.saivage/work/cards/card-j-d-b-a-c/oracle-build/build/libsqlite3-oracle.so
node --experimental-strip-types --test --test-concurrency=1 test/conformance/g44-compound.test.mjs
```

Committed native receipt verifies manifest sourceID. Host Python SQLite creates
only the small identity fixture; all expectations come from pinned native opened
read-only. 31 queries × three encodings = 93 exact native/public comparisons,
including prepare errors, typed rows, all five metadata fields, two reset cycles,
star/qualified-star/explicit controls, reverse star arm, duplicate names/aliases,
ordinals, recursive binary/unary/call/cast expressions and ORDER/LIMIT/OFFSET.
No conformance-credit promotion is made for these companions.

Evidence URLs below are process captures under
`work:///cards/card-j-d-b-a-c/processes/` (append ID `/stdout.log`, or stderr).

- `proc-d2107fc5b06a`: unchanged imported baseline plus new test/receipt: 0/6,
  original false arity rejection and wrong A10 subset reproduced.
- `proc-0a27f09ee427`, `proc-fe6dabc14352`, `proc-be98c34d71a6`: first attempt
  fixed width but 3/6 failed identity. Diagnostic `proc-2495e94d5332` showed
  preflight resolved b.x to slot1 while actual scalar merge re-resolved to slot0.
  Corrected both consumers and source identity representation; no debug output remains.
- `proc-1a72fe6da29a`: initial typecheck failed missing type import; replaced
  with existing resolver ReturnType. Subsequent checks pass.
- `proc-51080f295b50`: typecheck, new6, historical expanded3, relational lifecycle18,
  parser33+generator2; public compound22/22 and firstSELECT8/8 passed.
- `proc-32a503d8ee14`: typecheck/new6 plus aggregate3, collation6, expanded3,
  filtered1/full-row lifecycle2 passed; multi-output2 failed missing environment
  fixture prerequisite, so later commands in that batch did not run.
- `proc-67567b484dd3`: private-key2, ALL26, unsupported4, resource1, retained
  contracts13, joined ORDER3, BLOB encoding3 passed. Subsequent expressions command
  used a nonexistent filename and failed (no expression credit from that command).
- `proc-629805c7b03f`: generated owned multi-output fixtures with existing pinned
  generator, multi-output2 passed; expressions40/40 and opcodes passed. Cross-encoding
  expression test failed: expected UTF8 hex4100f09f9880c3a9, actual UTF16LE
  hex410000003dd800dee900. `proc-a959b8f88a7d` reproduces the identical failure
  on unchanged imported baseline. These invocations remain failures; the required
  runner's stale contract is corrected separately below.
- `proc-db268ebf0354`: final runtime build, focused6/6 (93 queries), public
  compounds22/22, firstSELECT8/8, whitespace check passed.

These are author checks, not independent approval, root integration, or whole-beta
compatibility. Package-boundary/browser gates have not been freshly run here.

## Required cross-encoding runner correction

Successor to 041266fc5a03fc400116de48bd35a216526d143f changes only this evidence
and `test/conformance/run-expression-cross-encoding-ts.mjs`. Runtime/accessor and
A9/A10 focused test/receipt remain identical. Original red (also freshly reproduced
in proc-6f69c53761c3) expected UTF8 after binding TEXT in UTF16LE. That assertion
and `boundTextUtf8Hex` summary contradicted the guide/API resident-byte contract.
Pinned vdbeapi.c sqlite3_value_blob returns resident MEM_Str/MEM_Blob bytes;
[A16](a16-column-blob/README.md) native capture binds UTF16 with bind_text64.
No runtime rollback, skipped check or product guarantee change is warranted.

The same runner now checks explicit UTF8/UTF16LE/UTF16BE resident bytes for
`A\0😀é`: 4100f09f9880c3a9 / 410000003dd800dee900 / 00410000d83dde0000e9.
It retains physical TEXT read conversion, initial TEXT and columnText assertions,
and additionally checks type/text after columnBlob. Version2 result schema reports
`boundTextResidentHex` per encoding rather than a false universal UTF8 summary.

proc-4810262adb55: explicit tsc5.9.3 typecheck, corrected required runner3/3,
focused compound6/6, A16 accessor3/3 and UTF16 literal/bound/physical3/3, diff check
all pass. Commands: timeout100s per invocation, serial Node strip-types tests,
no install/npx. Exact committed archive verification and delivery identities are
in the owning card status; earlier failed invocations are not retroactively green.

Original external packet locators (read again in proc-79999c7b798c; not a complete
independent reconciliation): under
`/home/salva/review-inputs/jsqlite-alignment-20261111/`,
`jsqlite-astra-alignment-20261111-AQI3ow/{expanded-cases.json,expanded-native.json,expanded-public.json,expanded-probe.mjs,native-profile.json}`;
`jsqlite2-review-20261111/{SQL-02-compound-order-source-identity.md,PASS-SQL.md,validation/sql-coordinator.jsonl,validation/sql-pinned-native.json}`.
PASS-SQL explicitly uses supplemental host3.46.1 on snapshot363eaa5e; separate
pinned-native receipt records positional [3,1] for literal A10 across three encodings.
Residual generic-caller reachability and independent original-packet reconciliation
remain reviewer obligations, not author acceptance supplied by this test repair.
