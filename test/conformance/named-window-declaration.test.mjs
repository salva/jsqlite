import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Pinned SQLite 3.53.4, same fixture bytes and no bindings (O-B-C c68).
for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) {
  test(`named WINDOW construction and consumption: ${encoding}`, async () => {
    const bytes=readFileSync(new URL(`../fixtures/qualified-view-transient/${encoding}.db`,import.meta.url));
    const previous=globalThis.fetch;
    let db;
    try {
      globalThis.fetch=async()=>new Response(bytes);
      db=await open('https://fixture.invalid/named-window-declaration');
      for (const [sql,message] of [
        ['SELECT 1 FROM a WINDOW preceding AS (), w AS (base ORDER BY x)','no such window: base'],
        ['SELECT 1 FROM nonexistent WINDOW preceding AS (), w AS (base ORDER BY x)','no such window: base'],
        ['SELECT missing FROM a WINDOW preceding AS (), w AS (base ORDER BY x)','no such window: base'],
        ['SELECT sum(x) OVER w FROM a WINDOW base AS (ORDER BY x), w AS (base ORDER BY x)','cannot override ORDER BY clause of window: base'],
        ['SELECT missing FROM nonexistent WINDOW base AS (ORDER BY x), w AS (base ORDER BY x)','cannot override ORDER BY clause of window: base'],
        ['SELECT missing FROM a WINDOW w AS (base ORDER BY x)','no such column: missing'],
        ['SELECT sum(x) OVER missing FROM a','no such window: missing'],
        ['SELECT 1 FROM a WINDOW w AS (), chained AS ("w")','no such window: "w"'],
        ['SELECT sum(x) OVER "w" FROM a WINDOW w AS ()','no such window: "w"'],
        ['SELECT sum(x) OVER ("w") FROM a WINDOW w AS ()','no such window: "w"'],
      ]) assert.throws(()=>db.prepare(sql),{message},sql);
      for (const [sql,value] of [
        ['SELECT 1 FROM a WINDOW w AS (base ORDER BY x)',1n],
        ['SELECT sum(x) OVER chained FROM a WINDOW "w" AS (ORDER BY x), chained AS ("W")',19n],
        ['SELECT sum(x) OVER w FROM a WINDOW w AS (base ORDER BY x)',19n],
        ['SELECT sum(x) OVER w FROM a WINDOW w AS (base ORDER BY x), base AS (PARTITION BY x)',19n],
        ['SELECT sum(x) OVER (w) FROM a WINDOW w AS (base ORDER BY x), base AS (PARTITION BY x)',19n],
        ['SELECT sum(x) OVER w FROM a WINDOW w AS (ORDER BY x ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)',19n],
      ]) {
        const {statement}=db.prepare(sql);
        assert.ok(statement,sql);
        try {
          assert.equal(await statement.step(),'row',sql);
          assert.equal(statement.columnType(0),'integer',sql);
          assert.equal(statement.column(0),value,sql);
          assert.equal(await statement.step(),'done',sql);
        } finally { statement.finalize(); }
      }
    } finally {
      globalThis.fetch=previous;
      db?.close(); // Also rejects any leaked statement after failed prepare.
    }
  });
}
