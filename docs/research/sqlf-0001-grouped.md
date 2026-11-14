# Original grouped SQLF-0001 and grouped integer diagnostics (G35)

Base ffe1ee208f11a4fd4c2c8a150c110c256db2e707/tree774336ff982cda74e6f8e1bdfe729981aed8cd13. This is the original grouped issue, distinct from MANUAL-HEX and its prior finite approval. Original campaign fingerprint56ba8c5333fc673fc56422a4184eda738ac85c838a1a052196ec82512e5ffce8 has exactly3 encoding occurrences of query1/seed7 at historical363eaa5e4ad70b005ddb481e55bcbfacbb84f44b. Full original results each contain one native INTEGER-1693835346 versus TS REAL bits43effffffff36144. Current G35 exact SQL already agrees; adjacent invalid hex exposed a separate diagnostic propagation gap.

## Source and repair

Pinned expr.c4330 `codeInteger` owns signed hex interpretation and overflow diagnostics; TS `integer-literal.ts:codeIntegerValue`, consumed by `expressionFromReduction`, already implements those branches. Pinned select.c `sqlite3Select` grouped branch sorts keys/payload, compares groups, updates/resets accumulators, calls finalization/HAVING then `selectInnerLoop` for result production. TS `compileAggregateSelect` composes the grouped sorter, lowered outputs and destination; successful integer constants use the shared expression owner, not a grouped numeric evaluator.

The divergence was earlier: `simpleGroupShape` probed expression support inside a blanket catch, erasing SQLite integer errors and internal failures; `aggregateShapeSupported` then selected generic unsupported. The repair catches **only typed unsupported** to return false. SQLite diagnostics and internal failures propagate through existing compiler/public error boundaries. No new algorithm, opcode, runtime state or SQL-text special case. Genuine untranslated expressions still decline atomically. This finite correction does not certify the whole grouped compiler or remove its existing unsupported boundaries.

## Original fixtures and reproducibility

`test/fixtures/sqlf-0001/{UTF-8,UTF-16le,UTF-16be}.db` are byte-identical original packet `corpus/final-seed7` files,28672 bytes each, not reduced/recreated substitutes. SHA256 respectively:
- 5366f03fad85ff4c21ed30a0174e4376e1eb39e4c96a1d3af6c5342dac620b7a
- 383053a23add83e3763f5919f258396f855cb5070cf4801e469ec8a80dd50337
- 4de623fa5bd06c4a47e0faf6981c27a67bdeede4b11d650d93bef0be30814f0d

Capture `test/conformance/capture-sqlf-0001.py` derives from existing signed-hex ctypes producer. Qualified retained G16 library SHA0d9bd04d435fc9eb0e382e0365e8a1cd944c704d835de681ed9bd18b802c0223; script checks pinned SourceID. Commands:

```
timeout 100s python3 -B test/conformance/capture-sqlf-0001.py <qualified-library> > <owned-output>
cmp <owned-output> docs/research/sqlf-0001-native.json
timeout 100s node --experimental-strip-types --test --test-concurrency=1 --test-timeout=100000 test/conformance/sqlf-0001-grouped.test.mjs
```

Six SQL×3enc: original grouped signed hex, positive max/signbit/allones, negative minimum-hex and oversized-hex prepare errors. Native successful statements twice/reset, all five metadata and typed rows, finalize/close; native errors once/encoding. Public success twice/reset, five metadata/count/typed complete rows, errors twice/encoding, finalize/close and post-error SELECT1. No BLOB output/binding/full-suite/package/browser coverage claimed. Goldens include every case, not sampled output.

Tests-first proc-49a9f6e98592:0pass/3fail at native diagnostic, after original and positive cases ran. Repair proc-feb4c2bf4c1f:3/3. proc-ba562fda360a fresh native byte-identical, signed-hex and new tests7/7,typecheck/diff-check0. Its nonexistent grouped-scalar-correction filename selected no test; **not credited**. Actual related grouped checks recorded in current card status. [Accepted RED549](record:///status.md?card=card-t-c&v=549) retains full original responses/input manifests/source receipts and failed serialization assertion. Current card status supplies candidate/export identity and final checks. [T Review57](record:///review.md?card=card-t&v=57) independently accepts candidate3308b5fd/tree76ce67ed after nonauthor d243 exact-input native sixSQL×three encodings/public23/23/type and source comparison. This closes only SQLF-0001's three original occurrences. G owns combined integration and qualification; no whole campaign closure implied.
