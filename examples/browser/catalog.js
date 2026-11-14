import { open } from '../../dist/index.js';

// Exact evidence representation; never used to compute expected answers.
function typed(statement, i) {
  const type = statement.columnType(i), value = statement.column(i);
  if (type === 'null') return { type };
  if (type === 'integer') return { type, value: String(value) };
  if (type === 'real') {
    const bytes = new Uint8Array(8); new DataView(bytes.buffer).setFloat64(0, value);
    return { type, ieee754be: hex(bytes) };
  }
  return type === 'blob' ? { type, hex: hex(value) }
    : { type, utf8Hex: hex(new TextEncoder().encode(value)) };
}
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

// One owned connection; each handle is finalized before close, even after errors.
// A saved step failure is reported by reset after cleanup. It does not prevent
// subsequent rebind/reuse. Operation errors remain primary over cleanup errors.
export async function catalog(scale, { signal, mode = 'normal', fixtureDirectory = 'catalog', verifyErrors = false } = {}) {
  const result = { scale: scale.id, cases: [], events: [], error: null, secondary: [] };
  let db, statement;
  let primary;
  const fail = error => { if (!result.error) { primary = error; result.error = { kind: error.kind, message: String(error) }; } else if (error !== primary) result.secondary.push(String(error)); };
  const start = performance.now();
  try {
    db = await open(new URL(`${fixtureDirectory}/${scale.fixture}`, import.meta.url), {
      timeoutMs: 10000, fetchOptions: { credentials: 'omit' },
      limits: { maxFileBytes: 1048576, maxRows: 1000, maxWorkUnits: 10000000 },
    });
    result.events.push('opened');
    if (verifyErrors) {
      for (const expected of scale.nativeErrors) {
        let unexpected;
        try { unexpected = db.prepare(expected.sql).statement; }
        catch (error) {
          if (error.kind !== 'sqlite' || error.code !== expected.resultCode || error.message !== expected.message) throw error;
          result.events.push('native-error:prepare');
          continue;
        }
        unexpected?.finalize();
        throw new Error(`Expected native prepare error: ${expected.sql}`);
      }
    }
    for (const c of scale.cases) {
      statement = db.prepare(c.sql).statement;
      const actual = { id: c.id, metadata: Array.from({ length: statement.columnCount }, (_, i) => statement.columnMetadata(i)), runs: [] };
      try {
        for (const run of c.runs) {
          statement.reset(); statement.clearBindings();
          run.bindings.forEach((v, i) => statement.bind(i + 1, BigInt(v)));
          if (mode !== 'normal') {
            try {
              await statement.step(mode === 'cap' ? { maxWorkUnits: 0 } : { signal });
              throw new Error('Expected controlled step failure');
            } catch (error) {
              const expected = mode === 'cap' ? 'limit' : 'cancelled';
              result.events.push(`control:${error.kind}`);
              if (error.kind !== expected) throw error;
              try { statement.reset(); } catch (saved) { if (saved.kind !== error.kind) throw saved; }
              result.events.push('reset-after-error');
              // Reset retained the bound values; normal execution must work.
            }
          }
          const rows = [];
          while (await statement.step({ timeoutMs: 10000 }) === 'row') rows.push(actual.metadata.map((_, i) => typed(statement, i)));
          actual.runs.push({ bindings: run.bindings, rows });
        }
      } catch (error) {
        fail(error);
        throw error;
      } finally {
        const owned = statement; statement = undefined;
        try { owned.finalize(); result.events.push('finalized'); }
        catch (error) { fail(error); }
      }
      result.cases.push(actual);
    }
  } catch (error) { fail(error); }
  finally {
    if (statement) { try { statement.finalize(); result.events.push('finalized'); } catch (error) { fail(error); } }
    if (db) { try { db.close(); result.events.push('closed'); } catch (error) { fail(error); } }
  }
  result.durationMs = performance.now() - start;
  return result;
}
