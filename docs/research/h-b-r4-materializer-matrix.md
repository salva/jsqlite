# H-B finite materializer R4 qualification — G67

Bounded author evidence only. Base G67 `9c417a058bf891d47a26027b4cd9d6e0c8b523df`, tree `dc9fd72365f44ff2e16a13c0357c8b193c865908`; manifest SHA256 `d874b0c500a5b60a1f658762177365efd126b2522d9ea3cd25b4152941989b4a`. Authentication: work:///cards/card-h-b/materializer-r4-red/authentication.json; original5672 members verified before owned copy. No runtime changes.

## Finite representative matrix

Default public limits unless stated. `r4-family-lifecycle.test.mjs` uses exact native SQL/sourceID/fixture hash admission, full typed normal rows and replay, then actual original-owner insertion completed before abort/control checkpoint. Each row independently checks saved step error, reset and finalize error dispositions, ownedBytes0/chargedBytes==refundedBytes, and SELECT7 reuse. No synthetic work/quota in these new controls. Hooking is private observation of public execution, not a native cancellation parity claim.

| Representative SQL | Physical fixture/profile | Pinned source → actual TS owner | Normal/native; actual failure/lifecycle |
|---|---|---|---|
| `SELECT y FROM t1 ORDER BY y DESC` | current generated expr-relational.db, default | vdbe.c SorterInsert→VDBE SorterInsert→SorterCursor.insert |32 typed native rows; completed sorter insertion then real checkpoint cancellation; both lifecycle dispositions/accounting/reuse |
| `SELECT DISTINCT y%2 FROM t1` | same | select.c DISTINCT / vdbe.c Found/IdxInsert→EphemeralIndexCursor.insert |2 typed native rows; actual populated DISTINCT owner abort; both dispositions/accounting/reuse |
| `SELECT y,count(*) FROM t1 GROUP BY y ORDER BY y` | same | select.c grouping / vdbe.c SorterInsert→SorterCursor.insert |10 typed native rows; actual GROUP input sorter insertion abort; both dispositions/accounting/reuse |
| `WITH c AS MATERIALIZED (SELECT a AS n FROM t1 LIMIT 2) SELECT n FROM c` | current generated subquery-utf8.db, default | select.c materialize/Once/OpenDup / vdbe.c Insert→retained EphemeralIndexCursor.insert |2 typed native rows; actual retained input insertion abort; both dispositions/accounting/reuse; ordinary physical t1, no view |
| `SELECT a, sum(d) OVER (ORDER BY d ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) FROM t1` | aggregate-window/w2rows.db, default | window.c sqlite3WindowCodeStep OP_Insert2932→TS window MakeRecord/NewRowid/Insert→EphemeralIndexCursor.insert |6 typed native rows; populated buffer abort, saved reset/finalize identity, balanced release and native replay/reuse in r4-window-midwork.test.mjs |
| `SELECT id FROM t INDEXED BY t_ab WHERE a IN(SELECT v FROM rhs)` | fresh existing selected-IN capture, UTF-8/UTF-16le/UTF-16be; default | wherecode.c codeINTerm/vdbe.c next_tail→PrivateKeyVmCursor.next after real LHS indexSeeks>0 |20 INTEGER native rows each, exact SQL now freshly captured; ID multiset comparison deliberately ignores order. Actual movement cancellation/deadline, saved error/reset replay, added cancellation-finalize disposition and fresh statement reuse; ownedBytes0/balanced charged/refunded after failure/reset/finalize |

Generated fixture generation: `g-fee22cf861600cad6529c65e4a6561aeedca2a0405e64643575b7752aa9d2fd0`. expr-relational SHA `0e45488e476dd1b28660784a2ef340a1016df645393130a609657b25fc6eabf1`; subquery-utf8 SHA `8bd51f684d531f99f7869ea5d9dd3d1f99488c24887055137f2dfe8f399a873c`; window SHA `9be6541f939fac46565265dc282bd158a4e5c4a908d8f8a2f0645e07af24e64e`. Selected-IN exact receipts bind their own fixture hashes; tests verify them. No refused inputs/adoption.

## Admission and cap controls are separate

Existing GROUP entry0/key0/bytes0/work0, selected-IN bytes0 before index seeks, and window preabort/timeout0 are admission witnesses, not mid-work/late-cap. Existing window entries1/key1/bytes8 are genuine nonzero caps but do not prove frame-buffer attribution versus input sorter. Existing GROUP suspend helper adds checkpoints; its passing cancellation is companion evidence, superseded for natural insertion owner proof by the new test above. Existing injected primary-vs-cleanup failure remains injected, not a genuine cap. Bounded matrix uses actual mid-work abort (the allowed alternative to cap); no late-cap quota manufacture needed. Native allocation/work limits are not equated to TS limits.

Existing physical MATERIALIZED linked-consumer helper covers actual retained fill suspension, reset/rebind and observed shared budget refunds across three encodings. New ordinary physical retained row supplies exact normal/native and finalize identity closure without claiming arbitrary linked-consumer or all-encoding native qualification.

## Reproducible evidence

`r4-window-native.py LIB OUT [FIXTURE SQL]` authenticates native SHA **before CDLL**, checks pinned sourceID, opens physical fixture read-only, captures typed cells and checks DONE/finalize/close. Unexpected BLOB rejects in these integer fixtures. Native SHA `f25939901729cede1f66585999ca74c7ae9be57e298b87a5485ea5558d60cbcf`; sourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`. It is an oracle helper, never a runtime backend.

Owned receipts: work:///cards/card-h-b/materializer-r4-green/window-native/native.json; family-native/{sorter,distinct,group,retained,selected-UTF-8,selected-UTF-16le,selected-UTF-16be}/native.json; selected-in-native/ retains the earlier existing recipe captures. These are new owned captures, not C4 historical fixtures.

- Accepted H-B status39: prior32pass/1fail missing SELECT_IN_NATIVE_DIR; status40: actual window repair39/39/typecheck and fresh selected-IN3/3. Earlier schema92 is unrelated preserved evidence.
- proc-b2d8d769b8df failed initial window insertionOrder hypothesis; source trace showed ordinary cursor; corrected observation passed. No runtime patch.
- proc-1b7c940c3b02 exit0: exact four native captures and4/4 new family controls.
- proc-8804d08e7ecf exit1: exact selected-IN captures succeeded; all3 tests failed because new finalize branch's existing finally finalized a second time. This is harness misuse, not engine regression. Track terminal finalization and omit second call; no runtime relaxation.
- proc-39db6d6307f8 exit0: **43/43**, zero fail/skip/cancel across nine files, explicit owned TS5.9.3 typecheck passes. Current source tests, including receipt admission assertions, are exercised. Full work:///cards/card-h-b/processes/proc-39db6d6307f8/stdout.log. Use R4_WINDOW_NATIVE_DIR, R4_FAMILY_NATIVE_DIR, SELECT_IN_NATIVE_DIR pointing to owned receipts above; `timeout -k 3s 100s node --experimental-strip-types --test --test-concurrency=1 --test-timeout=80000` on r4-family-lifecycle, r4-window-midwork, aggregate-window-private-controls, aggregate-group-lifecycle, selected-select-in-lifecycle, materialized-cte-linked-consumer, vdbe-private-continuation, vdbe-host-admission, task-scheduler. Then explicit owned compiler `tsc --noEmit`.

All native prerequisites≤180s, per-file80s/outer100s, nine files≤600s; no npm/install/publication/campaignrestart/root or peer mutation. Resources retained, no disposal claim. Independent same H-D adjudication on stable combined delta remains downstream, not author approval. Wider frames/functions/encodings, all materializers, genuine N/M/W/V/S dependencies and wholeR4/release remain outside this finite proof. No scope removal, evaluator substitution or runtime rewrite.
