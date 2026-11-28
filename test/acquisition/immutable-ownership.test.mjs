import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { JSQLiteError, open } from "../../src/index.ts";
import { openBtreeDatabase } from "../../src/internal/btree.ts";

const fixtures = new URL("../fixtures/", import.meta.url);
const { generationId } = JSON.parse(await readFile(new URL("CURRENT.json", fixtures), "utf8"));
const empty = await readFile(new URL(`generations/${generationId}/generated/empty.db`, fixtures));
const multi = await readFile(new URL("btree-count-small.db", fixtures));

class AliasingBytes extends Uint8Array {
  slice() { return this.subarray(); }
}

for (const [name, allocate] of [
  ["plain Uint8Array", n => new Uint8Array(n)],
  ["Buffer", n => Buffer.alloc(n)],
  ["non-copying Uint8Array subtype", n => new AliasingBytes(n)],
]) {
  test(`immutable page owner isolates caller mutation: ${name}`, () => {
    const parent = allocate(empty.length + 14);
    const bytes = parent.subarray(7, 7 + empty.length);
    bytes.set(empty);
    const db = openBtreeDatabase(bytes);
    try {
      assert.equal(db.pageBytes(1)[100], 0x0d);
      parent[107] = 0;
      assert.equal(bytes[100], 0, "caller view must actually change");
      assert.equal(db.pageBytes(1)[100], 0x0d, "resident page must not change");
    } finally {
      db.close();
    }
  });
}

test("header admission uses actual geometry except for a valid count, and permits one-page encoding zero", async () => {
  assert.equal(empty.readUInt32BE(56), 0);
  assert.equal(multi.length / multi.readUInt16BE(16), 5);
  const openBytes = bytes => open(`data:application/octet-stream;base64,${bytes.toString("base64")}`);
  const inspect = (bytes, pages, encoding) => {
    const db = openBtreeDatabase(bytes);
    try {
      assert.equal(db.pageCount, pages);
      assert.equal(db.encoding, encoding);
    } finally {
      db.close();
    }
  };
  for (const [count, validFor] of [[0, 5], [4, 4], [5, 5]]) {
    const bytes = Buffer.from(multi);
    bytes.writeUInt32BE(5, 24);
    bytes.writeUInt32BE(count, 28);
    bytes.writeUInt32BE(validFor, 92);
    inspect(bytes, 5, "utf-8");
    (await openBytes(bytes)).close();
  }
  inspect(empty, 1, "utf-8");
  (await openBytes(empty)).close();
  for (const count of [4, 6]) {
    const bytes = Buffer.from(multi);
    bytes.writeUInt32BE(5, 24);
    bytes.writeUInt32BE(count, 28);
    bytes.writeUInt32BE(5, 92);
    await assert.rejects(openBytes(bytes), e => e instanceof JSQLiteError && e.kind === "sqlite" && /page count/.test(e.message));
  }
  const noEncoding = Buffer.from(multi);
  noEncoding.writeUInt32BE(0, 56);
  await assert.rejects(openBytes(noEncoding), e => e instanceof JSQLiteError && e.kind === "sqlite" && /text encoding/.test(e.message));
});
