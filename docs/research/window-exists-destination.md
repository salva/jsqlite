# Linked Window expression destination and producer order

The repair is based on `018821ec11cf053a4119691cfb3748db9ad42675`, a ledger-only child of the runtime reproducer base `c95239f334a34f58258cb200d78c31a1ae5efdfd`.

The Window producer prepares a row before its outer consumer sees it.
In pinned 3.53.4, `expr.c:3923–3967` initializes Exists and normalizes the
scalar one-row limit without discarding OFFSET. `select.c:7633–7659` drops
ignorable ORDER/DISTINCT; `window.c:993–1048` still lifts terminals and appends
partition/order/argument inputs. The ready-row Gosub (`select.c:8320–8360`)
uses `selectInnerLoop`: direct OFFSET at 1172 precedes EList; Exists bypasses
EList at 1202 and sets the result at 1412. The TypeScript linked plan is already
resolved before the shared destination is known, so it keeps resolution and
metadata while suppressing outer ordering before rewrite and projection at
emission. The initial `pWin` compatible chain is already linked (`window.c:1332–1345`);
keep that chain intact even for ORDER-only members. The recursive rewrites only
receive later Window occurrences that survive the EList walk (`window.c:1015–1048`).
This is not a claim of broad name-resolution/error-order parity. Sorted and
DISTINCT value-consuming paths are not moved to pre-projection OFFSET. The linked
caller checks representation before publishing its enclosing program. Parentheses
in binding reuse the already lowered tree; only alias substitution needs a
different reduction.

Run `node --test test/conformance/window-exists.test.mjs`. The tracked JSON was
produced with `python3 test/conformance/window-exists-native.py /path/libsqlite3.so`;
compare stdout byte-for-byte. The driver verifies library hash, source ID and
compile options and opens the same three header-checked STAT4 files read-only.
There are 27 pinned inputs × three encodings: 22 typed-result/error comparisons
and one traversal control execute three times on the same handle, and four
inputs fail prepare. The TS-only compound prepare refusal and harness parent add
one node each per encoding (87 test nodes total). Replacement is checked by
native statement status and TS program identity (not just rebinding). Typed
multisets preserve NULL, INTEGER and counts.

`id+row_number() OVER ()`, `id IN (1,2)`, outer `ORDER BY id DESC LIMIT 1 OFFSET 1`
returned native INTEGER 2 versus TS INTEGER 3 on the runtime base and partial
repair. Without Window ORDER BY, SQL does not fix the rank assignment. The
source discrepancy was that the outer DESC steered the TS physical input scan
through the inherited resolved ORDER list despite the input SELECT carrying no
ORDER. `window.c:995–1015` owns the producer sort (PARTITION/Window ORDER only);
only that downstream sort may shape this input, not the outer order. The WHERE
caller now honors the input SELECT's absent order. Compare the actual producer
control with outer DESC, ASC, and no ORDER: native EXPLAIN retains its IN-key
iteration (`wherecode.c:930,1709`); TS retains the same producer scan and changes
only the outer sorter's presence/delivery order. No implicit Window ordering or
native iterator parity is asserted. The explicit Window `ORDER BY id` neighbor
checks deterministic sorted Mem delivery. No arbitrary Window frame, compound,
or release qualification is claimed.
