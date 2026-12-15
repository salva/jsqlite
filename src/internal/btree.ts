import { decodeVarint, type DatabaseEncoding } from "./record.ts";
import { ComparisonError, compareRecordKey, UnpackedRecordKey, type KeyInfo } from "./comparison.ts";
import type { Mem } from "./mem.ts";
import type { PrivateStateControl } from "./private-state.ts";
import { ImmutableStorage, StorageClosedError, StorageCorruptError, storageOwner, type StorageOwnerCarrier } from "./storage.ts";

/** Read-only translation of the pinned btree.c page, cell, payload and cursor paths. */
export class BtreeFormatError extends Error {
  constructor(message: string) { super(message); this.name = "BtreeFormatError"; }
}
export class BtreeCursorStateError extends Error {
  constructor(message: string) { super(message); this.name = "BtreeCursorStateError"; }
}
/** A configured traversal ceiling, distinct from programmer RangeError and
 * malformed database input. Public execution maps only this provenance to limit. */
export class BtreeLimitError extends Error {
  readonly limit: "maxBtreeDepth" | "maxOverflowPages";
  constructor(limit: BtreeLimitError["limit"]) {
    super(`${limit} exceeded`); this.name = "BtreeLimitError"; this.limit = limit;
  }
}
export interface BtreeLimits { readonly maxBtreeDepth?: number; readonly maxOverflowPages?: number; }
interface Page { number: number; bytes: Uint8Array; type: number; cells: number[]; rightChild: number | null; }
interface PayloadCell { payloadLength: number; local: Uint8Array; overflowPage: number | null; pageNumber: number; cellOffset: number; }
interface TableEntry extends PayloadCell { rowid: bigint; }
interface TablePosition { page: Page; entry: TableEntry; cellIndex: number; ancestors: readonly IndexAncestor[]; }
interface IndexEntry extends PayloadCell {}
interface IndexAncestor { pageNumber: number; childIndex: number; page: Page; }
interface IndexPosition {
  page: Page;
  entry: IndexEntry;
  pageNumber: number;
  cellIndex: number;
  ancestors: readonly IndexAncestor[];
}

function corrupt(message: string): never { throw new BtreeFormatError(message); }

// btree.c:moveToRoot/moveToChild, after initialization and kind checking.
function admitTreePage(page: Page, depth: number): Page {
  if (!page.cells.length && (depth !== 0 || (page.rightChild !== null && page.number !== 1))) {
    corrupt("empty b-tree child or interior root");
  }
  return page;
}
function be16(bytes: Uint8Array, at: number): number {
  if (at < 0 || at + 2 > bytes.byteLength) corrupt("truncated u16");
  return bytes[at]! * 256 + bytes[at + 1]!;
}
function be32(bytes: Uint8Array, at: number): number {
  if (at < 0 || at + 4 > bytes.byteLength) corrupt("truncated u32");
  return bytes[at]! * 0x1000000 + bytes[at + 1]! * 0x10000 + bytes[at + 2]! * 256 + bytes[at + 3]!;
}
function limit(value: number | undefined, fallback: number, name: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 1) throw new RangeError(`${name} must be a positive safe integer`);
  return result;
}

export class BtreeDatabase {
  readonly #storage: ImmutableStorage;
  reserveSchemaTemporary(bytes: number): () => void { return this.#storage.reserveSchemaTemporary(bytes); }
  readonly pageSize: number;
  readonly pageCount: number;
  readonly usableSize: number;
  readonly encoding: DatabaseEncoding;
  readonly maxBtreeDepth: number;
  readonly maxOverflowPages: number;

  constructor(storage: ImmutableStorage, limits: BtreeLimits = {}) {
    try { storage.assertOpen(); }
    catch (error) {
      if (error instanceof StorageClosedError) throw new BtreeCursorStateError(error.message);
      throw error;
    }
    this.#storage = storage;
    this.pageSize = storage.pageSize;
    this.usableSize = storage.usableSize;
    this.pageCount = storage.pageCount;
    this.encoding = storage.encoding === 2 ? "utf-16le" : storage.encoding === 3 ? "utf-16be" : "utf-8";
    this.maxBtreeDepth = limit(limits.maxBtreeDepth, 64, "maxBtreeDepth");
    this.maxOverflowPages = limit(limits.maxOverflowPages, this.pageCount, "maxOverflowPages");
  }
  close(): void { this.#storage.close(); }
  assertOpen(): void {
    try { this.#storage.assertOpen(); }
    catch (error) { if (error instanceof StorageClosedError) throw new BtreeCursorStateError(error.message); throw error; }
  }

  tableCursor(root: number): TableCursor { this.assertOpen(); return new TableCursor(this, root); }
  /** Forward-only table scan used by the VDBE. Opening does not recursively
   * materialize the whole tree; first/next resume depth-first traversal. */
  tableScanCursor(root: number): TableScanCursor { return new TableScanCursor(this, this.iterateTable(root, 0, new Set())); }
  indexCursor(root: number): IndexCursor { this.assertOpen(); return new IndexCursor(this, root); }

  // btree.c:sqlite3BtreeIsEmpty uses moveToRoot, not a cursor's first
  // record. The immutable VM reader has no saved page position to restore.
  isEmpty(root: number, kind: "table" | "index"): boolean {
    const allowed = kind === "table" ? [0x05, 0x0d] : [0x02, 0x0a];
    const page = admitTreePage(this.page(root, allowed), 0);
    if (page.cells.length !== 0) return false;
    if (page.rightChild === null) return true;
    // Page 1 may be a virtual root with a single child. As in
    // moveToChild, an empty child is corruption rather than SQLITE_EMPTY.
    if (this.maxBtreeDepth <= 1) throw new BtreeLimitError("maxBtreeDepth");
    admitTreePage(this.page(page.rightChild, allowed), 1);
    return false;
  }

  /** btree.c:sqlite3BtreeCount. A private descent stack preserves any live
   * row cursors. Only table leaves and all index pages contribute cells. */
  async countEntries(root: number, kind: "table" | "index", control: Pick<PrivateStateControl, "checkpoint">): Promise<bigint> {
    this.assertOpen();
    const allowed = kind === "table" ? [0x05, 0x0d] : [0x02, 0x0a];
    const pending: { page: Page; depth: number; nextChild: number }[] = [];
    const seen = new Set<number>();
    let pgno = root, depth = 0, count = 0n;
    for (;;) {
      if (depth >= this.maxBtreeDepth) throw new BtreeLimitError("maxBtreeDepth");
      if (seen.has(pgno)) corrupt("repeated b-tree page in count");
      seen.add(pgno);
      await control.checkpoint(1); // page entry and header geometry
      const geometry = this.#pageGeometry(pgno, allowed);
      let next = geometry.next();
      while (!next.done) {
        await control.checkpoint(1); // bounded batch of cell-pointer validation
        this.assertOpen();
        next = geometry.next();
      }
      const page = admitTreePage(next.value, depth);
      const leaf = page.rightChild === null;
      if (leaf || kind === "index") {
        count += BigInt(page.cells.length);
        if (count > 0x7fff_ffff_ffff_ffffn) corrupt("b-tree count exceeds signed 64-bit range");
      }
      if (!leaf) pending.push({ page, depth, nextChild: 0 });
      const parent = pending.at(-1);
      if (!parent) return count;

      await control.checkpoint(1); // one child edge, including the final right edge
      this.assertOpen();
      const index = parent.nextChild++;
      depth = parent.depth + 1;
      if (index === parent.page.cells.length) {
        // No more siblings after this descent; drop the exhausted frame now.
        pgno = parent.page.rightChild!;
        pending.pop();
      } else {
        const at = parent.page.cells[index]!;
        if (at + 4 > this.usableSize) corrupt("truncated b-tree interior child link");
        pgno = be32(parent.page.bytes, at);
      }
    }
  }

  pageBytes(pgno: number): Uint8Array {
    this.assertOpen();
    if (!Number.isSafeInteger(pgno) || pgno < 1 || pgno > this.pageCount) corrupt("page number outside database");
    const start = (pgno - 1) * this.pageSize;
    try { return this.#storage.read(start, this.pageSize); }
    catch (error) { if (error instanceof StorageCorruptError) corrupt(error.message); throw error; }
  }
  page(pgno: number, allowed: readonly number[]): Page {
    const geometry = this.#pageGeometry(pgno, allowed);
    let next = geometry.next();
    while (!next.done) next = geometry.next();
    return next.value;
  }
  // The same geometry checks serve synchronous cursor reads and the
  // interruptible count; yield before each bounded pointer batch.
  *#pageGeometry(pgno: number, allowed: readonly number[]): Generator<void, Page> {
    const bytes = this.pageBytes(pgno);
    const h = pgno === 1 ? 100 : 0;
    if (h + 8 > this.usableSize) corrupt("truncated b-tree header");
    const type = bytes[h]!;
    if (!allowed.includes(type)) corrupt("unexpected b-tree page type");
    const interior = type === 0x02 || type === 0x05;
    const hs = interior ? 12 : 8;
    const count = be16(bytes, h + 3);
    const pointerEnd = h + hs + count * 2;
    if (pointerEnd > this.usableSize) corrupt("cell pointer array exceeds page");
    const rawContent = be16(bytes, h + 5);
    const content = rawContent === 0 && this.pageSize === 65536 ? 65536 : rawContent;
    if (content < pointerEnd || content > this.usableSize) corrupt("invalid cell content boundary");
    const cells: number[] = [];
    const seen = new Set<number>();
    for (let i = 0; i < count; i++) {
      if (i % 64 === 0) yield;
      const cell = be16(bytes, h + hs + i * 2);
      if (cell < content || cell >= this.usableSize || seen.has(cell)) corrupt("invalid or duplicate cell pointer");
      seen.add(cell); cells.push(cell);
    }
    const rightChild = interior ? be32(bytes, h + 8) : null;
    if (rightChild !== null && (rightChild < 1 || rightChild > this.pageCount)) corrupt("invalid right child");
    return { number: pgno, bytes, type, cells, rightChild };
  }
  #payloadCell(page: Page, start: number, tableLeaf: boolean): PayloadCell & { rowid?: bigint } {
    let at = start;
    if (page.type === 0x02) at += 4;
    let payload;
    try { payload = decodeVarint(page.bytes, at, this.usableSize); } catch { return corrupt("truncated payload varint"); }
    at += payload.length;
    let rowid: bigint | undefined;
    if (tableLeaf) {
      let key;
      try { key = decodeVarint(page.bytes, at, this.usableSize); } catch { return corrupt("truncated rowid varint"); }
      at += key.length; rowid = BigInt.asIntN(64, key.value);
    }
    if (payload.value > BigInt(Number.MAX_SAFE_INTEGER)) corrupt("payload too large");
    const nPayload = Number(payload.value);
    const minLocal = Math.floor(((this.usableSize - 12) * 32) / 255) - 23;
    const maxLocal = tableLeaf ? this.usableSize - 35 : Math.floor(((this.usableSize - 12) * 64) / 255) - 23;
    let local = nPayload;
    if (local > maxLocal) {
      local = minLocal + ((local - minLocal) % (this.usableSize - 4));
      if (local > maxLocal) local = minLocal;
    }
    const overflow = nPayload > local;
    if (at + local + (overflow ? 4 : 0) > this.usableSize) corrupt("cell exceeds usable page");
    const base = { payloadLength: nPayload, local: page.bytes.subarray(at, at + local), overflowPage: overflow ? be32(page.bytes, at + local) : null, pageNumber: page.number, cellOffset: start };
    if (base.overflowPage !== null && (base.overflowPage < 2 || base.overflowPage > this.pageCount)) corrupt("invalid overflow page");
    return rowid === undefined ? base : { ...base, rowid };
  }
  /** Table BtCursor retains page/cell and ancestry, never a whole-tree list. */
  tableBoundary(root: number, last: boolean, ancestors: readonly IndexAncestor[] = []): TablePosition | null {
    const page = this.tablePage(root, ancestors);
    if (page.type === 0x0d) return page.cells.length ? this.tableAt(page, last ? page.cells.length - 1 : 0, ancestors) : null;
    const childIndex = last ? page.cells.length : 0;
    return this.tableBoundary(this.tableChild(page, childIndex), last, [...ancestors, {pageNumber: page.number, childIndex, page}]);
  }
  private tablePage(pgno: number, ancestors: readonly IndexAncestor[]): Page {
    this.assertOpen();
    if (ancestors.length >= this.maxBtreeDepth) throw new BtreeLimitError("maxBtreeDepth");
    if (ancestors.some(a => a.pageNumber === pgno)) corrupt("b-tree cycle");
    return admitTreePage(this.page(pgno, [0x05, 0x0d]), ancestors.length);
  }
  private tableChild(page: Page, index: number): number {
    return index < page.cells.length ? be32(page.bytes, page.cells[index]!) : page.rightChild!;
  }
  private tableAt(page: Page, cellIndex: number, ancestors: readonly IndexAncestor[]): TablePosition {
    return {page, cellIndex, ancestors, entry: this.#payloadCell(page, page.cells[cellIndex]!, true) as TableEntry};
  }
  tableMove(position: TablePosition, reverse: boolean): TablePosition | null {
    this.assertOpen();
    const adjacent = position.cellIndex + (reverse ? -1 : 1);
    if (adjacent >= 0 && adjacent < position.page.cells.length) return this.tableAt(position.page, adjacent, position.ancestors);
    for (let depth = position.ancestors.length - 1; depth >= 0; depth--) {
      const parent = position.ancestors[depth]!;
      const childIndex = parent.childIndex + (reverse ? -1 : 1);
      if (childIndex >= 0 && childIndex <= parent.page.cells.length)
        return this.tableBoundary(this.tableChild(parent.page, childIndex), reverse,
          [...position.ancestors.slice(0, depth), {...parent, childIndex}]);
    }
    return null;
  }
  tablePosition(root: number, key: bigint, bias: "ge" | "le"): {position: TablePosition | null; exact: boolean} {
    let ancestors: readonly IndexAncestor[] = [], pgno = root;
    for (;;) {
      const page = this.tablePage(pgno, ancestors);
      let lo = 0, hi = page.cells.length;
      // sqlite3BtreeTableMoveto binary-searches separators/leaf keys.
      while (lo < hi) {
        const mid = (lo + hi) >>> 1, offset = page.cells[mid]!;
        let rowid: bigint;
        if (page.type === 0x0d) rowid = this.tableAt(page, mid, ancestors).entry.rowid;
        else {
          try { rowid = BigInt.asIntN(64, decodeVarint(page.bytes, offset + 4, this.usableSize).value); }
          catch { return corrupt("truncated table interior key"); }
        }
        if (rowid < key) lo = mid + 1; else hi = mid;
      }
      if (page.type === 0x05) {
        ancestors = [...ancestors, {pageNumber: page.number, childIndex: lo, page}];
        pgno = this.tableChild(page, lo); continue;
      }
      if (!page.cells.length) return {position: null, exact: false};
      const position = this.tableAt(page, Math.min(lo, page.cells.length - 1), ancestors);
      const exact = position.entry.rowid === key;
      // Consumers request GE/LE instead of Moveto's comparison sign. Adjust
      // the returned leaf using native movement and the retained ancestry.
      if (bias === "ge" && position.entry.rowid < key) return {position: this.tableMove(position, false), exact};
      if (bias === "le" && position.entry.rowid > key) return {position: this.tableMove(position, true), exact};
      return {position, exact};
    }
  }
  tableSeek(root: number, key: bigint, bias: "ge" | "le"): { entry: TableEntry | null; exact: boolean } {
    const result = this.tablePosition(root, key, bias);
    return {entry: result.position?.entry ?? null, exact: result.exact};
  }
  indexSeek(root: number, compareCurrentToTarget: (payload: Uint8Array) => number, bias: "ge" | "le", current: IndexPosition | null = null, exactMatch = false):
    { position: IndexPosition | null; exact: boolean } {
    this.assertOpen();
    // BtCursor.apPage/pPage: retain initialized pages only on this cursor path.
    const retained = new Map(current?.ancestors.map(a => [a.pageNumber, a.page]));
    if (current) retained.set(current.pageNumber, current.page);
    const descend = (pgno: number, depth: number, path: Set<number>, ancestors: readonly IndexAncestor[]):
      { position: IndexPosition | null; exact: boolean } => {
      if (depth >= this.maxBtreeDepth) throw new BtreeLimitError("maxBtreeDepth");
      if (path.has(pgno)) corrupt("b-tree cycle");
      path.add(pgno);
      try {
        const page = admitTreePage(retained.get(pgno) ?? this.page(pgno, [0x02, 0x0a]), depth);
        // btree.c sqlite3BtreeIndexMoveto parses the probed cell, not
        // every payload on the page. Retain pointer validation in page(),
        // but decode payload headers only for binary-search probes/results.
        const cells = page.cells;
        const at = (cellIndex: number): IndexPosition =>
          ({ entry: this.#payloadCell(page, cells[cellIndex]!, false), page, pageNumber: pgno, cellIndex, ancestors });
        let lo = 0, hi = cells.length;
        // Seek opcodes compare an unpacked prefix, not necessarily a unique
        // full key. An equal interior separator is a real index entry but is
        // not the boundary: equal prefixes may also live in its child. Match
        // vdbe.c SeekGE/SeekLE default_rc bias through IndexMoveto descent.
        while (lo < hi) {
          const mid = (lo + hi) >>> 1, comparison = compareCurrentToTarget(this.payload(this.#payloadCell(page, cells[mid]!, false)));
          // IndexMoveto default_rc0 returns the matched interior/leaf cell
          // immediately. Boundary seeks must still descend equal prefixes.
          if (exactMatch && comparison === 0) return { position: at(mid), exact: true };
          if (comparison < 0 || (comparison === 0 && bias === "le")) lo = mid + 1; else hi = mid;
        }
        const result = (cellIndex: number) => {
          const position = at(cellIndex);
          return { position, exact: compareCurrentToTarget(this.payload(position.entry)) === 0 };
        };
        if (page.type === 0x0a) {
          const index = bias === "ge" ? lo : lo - 1;
          return index >= 0 && index < cells.length ? result(index) : { position: null, exact: false };
        }
        const child = lo < cells.length ? be32(page.bytes, page.cells[lo]!) : page.rightChild!;
        const nested = descend(child, depth + 1, path, [...ancestors, { pageNumber: pgno, childIndex: lo, page }]);
        if (nested.position !== null) return nested;
        if (bias === "ge" && lo < cells.length) return result(lo);
        if (bias === "le" && lo > 0) return result(lo - 1);
        return { position: null, exact: false };
      } finally { path.delete(pgno); }
    };
    // btree.c:cursorOnLastPage / sqlite3BtreeIndexMoveto. Only the
    // rightmost leaf can bypass the root, and prefix boundary semantics
    // require a strictly smaller first key (an equal prefix may precede it).
    if (current && current.ancestors.every(ancestor =>
      ancestor.childIndex === ancestor.page.cells.length)) {
      const page = current.page;
      if (page.type === 0x0a && page.cells.length > 0 && current.ancestors.length > 0 &&
          compareCurrentToTarget(this.payload(this.#payloadCell(page, page.cells[0]!, false))) < 0) {
        return descend(current.pageNumber, current.ancestors.length,
          new Set(current.ancestors.map(ancestor => ancestor.pageNumber)), current.ancestors);
      }
    }
    return descend(root, 0, new Set(), []);
  }
  indexBoundary(root: number, direction: "first" | "last"): IndexPosition | null {
    return this.#indexBoundary(root, direction, [], new Set());
  }
  #indexBoundary(pgno: number, direction: "first" | "last", ancestors: readonly IndexAncestor[], path: Set<number>): IndexPosition | null {
    if (ancestors.length >= this.maxBtreeDepth) throw new BtreeLimitError("maxBtreeDepth");
    if (path.has(pgno)) corrupt("b-tree cycle");
    path.add(pgno);
    try {
      const page = admitTreePage(this.page(pgno, [0x02, 0x0a]), ancestors.length);
      if (page.type === 0x0a) {
        if (page.cells.length === 0) return null;
        const cellIndex = direction === "first" ? 0 : page.cells.length - 1;
        return { entry: this.#payloadCell(page, page.cells[cellIndex]!, false), page, pageNumber: pgno, cellIndex, ancestors };
      }
      const childIndex = direction === "first" ? 0 : page.cells.length;
      const child = childIndex < page.cells.length ? be32(page.bytes, page.cells[childIndex]!) : page.rightChild!;
      return this.#indexBoundary(child, direction, [...ancestors, { pageNumber: pgno, childIndex, page }], path);
    } finally { path.delete(pgno); }
  }
  indexMove(position: IndexPosition, direction: "next" | "previous"): IndexPosition | null {
    this.assertOpen();
    const page = position.page;
    if (position.cellIndex < 0 || position.cellIndex >= page.cells.length
        || page.cells[position.cellIndex] !== position.entry.cellOffset) corrupt("index cursor position changed");
    const at = (owner: Page, cellIndex: number, ancestors: readonly IndexAncestor[]): IndexPosition => ({
      entry: this.#payloadCell(owner, owner.cells[cellIndex]!, false), page: owner, pageNumber: owner.number, cellIndex, ancestors,
    });
    if (page.type === 0x02) {
      const childIndex = direction === "next" ? position.cellIndex + 1 : position.cellIndex;
      const child = childIndex < page.cells.length ? be32(page.bytes, page.cells[childIndex]!) : page.rightChild!;
      return this.#indexBoundary(child, direction === "next" ? "first" : "last",
        [...position.ancestors, { pageNumber: page.number, childIndex, page }],
        new Set([page.number, ...position.ancestors.map((entry) => entry.pageNumber)]));
    }
    const adjacent = direction === "next" ? position.cellIndex + 1 : position.cellIndex - 1;
    if (adjacent >= 0 && adjacent < page.cells.length) return at(page, adjacent, position.ancestors);
    for (let depth = position.ancestors.length - 1; depth >= 0; depth--) {
      const ancestor = position.ancestors[depth]!;
      const parent = ancestor.page;
      if (direction === "next" && ancestor.childIndex < parent.cells.length)
        return at(parent, ancestor.childIndex, position.ancestors.slice(0, depth));
      if (direction === "previous" && ancestor.childIndex > 0)
        return at(parent, ancestor.childIndex - 1, position.ancestors.slice(0, depth));
    }
    return null;
  }
  private *iterateTable(pgno: number, depth: number, path: Set<number>): Generator<TableEntry> {
    if (depth >= this.maxBtreeDepth) throw new BtreeLimitError("maxBtreeDepth");
    if (path.has(pgno)) corrupt("b-tree cycle"); path.add(pgno);
    try {
      const page = admitTreePage(this.page(pgno, [0x05, 0x0d]), depth);
      if (page.type === 0x0d) {
        for (const offset of page.cells) yield this.#payloadCell(page, offset, true) as TableEntry;
      } else {
        for (const offset of page.cells) {
          if (offset + 4 > this.usableSize) corrupt("truncated table interior cell");
          yield* this.iterateTable(be32(page.bytes, offset), depth + 1, path);
        }
        yield* this.iterateTable(page.rightChild!, depth + 1, path);
      }
    } finally { path.delete(pgno); }
  }
  overflowPages(cell: PayloadCell): number[] {
    const pages: number[] = []; const seen = new Set<number>(); let pgno = cell.overflowPage;
    let remaining = cell.payloadLength - cell.local.byteLength;
    while (remaining > 0) {
      if (pgno === null || pgno < 2 || pgno > this.pageCount || seen.has(pgno)) corrupt("invalid or cyclic overflow chain");
      if (pages.length >= this.maxOverflowPages) throw new BtreeLimitError("maxOverflowPages");
      pages.push(pgno); seen.add(pgno);
      const page = this.pageBytes(pgno); remaining -= Math.min(remaining, this.usableSize - 4);
      const next = be32(page, 0); pgno = next === 0 ? null : next;
    }
    if (pgno !== null) corrupt("overflow chain continues beyond payload");
    return pages;
  }
  payload(cell: PayloadCell, check?: (units:number)=>void): Uint8Array {
    check?.(1);
    const result = new Uint8Array(cell.payloadLength);
    for(let offset=0;offset<cell.local.length;offset+=4096){const end=Math.min(offset+4096,cell.local.length);check?.(end-offset);result.set(cell.local.subarray(offset,end),offset);}
    let at = cell.local.byteLength;
    const chunks = this.payloadChunks(cell);
    chunks.next(); // local bytes already copied above
    try {
      while (at < result.byteLength) {
        check?.(1);
        const chunk = chunks.next();
        if (chunk.done) corrupt("truncated overflow chain");
        for(let offset=0;offset<chunk.value.length;offset+=4096){const end=Math.min(offset+4096,chunk.value.length);check?.(end-offset);result.set(chunk.value.subarray(offset,end),at+offset);}
        at += chunk.value.length;
      }
      chunks.next(); // validate the final next pointer, including local-only cells
    } finally { chunks.return(undefined); }
    return result;
  }
  /** Incremental payload reconstruction. Every yielded slice performs at most
   * one page read, allowing the async VM to charge and yield between pages. */
  *payloadChunks(cell: PayloadCell): Generator<Uint8Array> {
    yield cell.local;
    const seen = new Set<number>(); let pgno = cell.overflowPage;
    let remaining = cell.payloadLength - cell.local.byteLength;
    while (remaining > 0) {
      if (pgno === null || pgno < 2 || pgno > this.pageCount || seen.has(pgno)) corrupt("invalid or cyclic overflow chain");
      if (seen.size >= this.maxOverflowPages) throw new BtreeLimitError("maxOverflowPages");
      seen.add(pgno);
      const page = this.pageBytes(pgno), amount = Math.min(remaining, this.usableSize - 4);
      yield page.subarray(4, 4 + amount);
      remaining -= amount;
      const next = be32(page, 0); pgno = next === 0 ? null : next;
    }
    if (pgno !== null) corrupt("overflow chain continues beyond payload");
  }
}

class CursorBase<T extends PayloadCell> {
  protected position = -1; protected generation = 0;
  protected readonly database: BtreeDatabase;
  protected entries: readonly T[] = [];
  #fullyLoaded = false;
  readonly #loadEntries: () => readonly T[];
  constructor(database: BtreeDatabase, loadEntries: () => readonly T[]) { this.database = database; this.#loadEntries = loadEntries; }
  protected ensureEntries(): void {
    if (this.#fullyLoaded) return;
    const current = this.position >= 0 ? this.entries[this.position] : undefined;
    this.entries = this.#loadEntries();
    this.#fullyLoaded = true;
    if (current) this.position = this.entries.findIndex((entry) => entry.pageNumber === current.pageNumber
      && entry.cellOffset === current.cellOffset);
  }
  protected setSeekEntry(entry: T | null): void {
    this.entries = entry === null ? [] : [entry]; this.position = entry === null ? -1 : 0; this.#fullyLoaded = false;
  }
  get valid(): boolean { this.database.assertOpen(); return this.position >= 0 && this.position < this.entries.length; }
  first(): boolean { this.ensureEntries(); return this.move(this.entries.length ? 0 : -1); }
  last(): boolean { this.ensureEntries(); return this.move(this.entries.length ? this.entries.length - 1 : -1); }
  // OP_NullRow clears the underlying Btree cursor as well as its decoded row.
  clearPosition(): void { this.position = -1; this.generation++; }
  next(): boolean { this.ensureEntries(); return this.move(this.valid && this.position + 1 < this.entries.length ? this.position + 1 : -1); }
  previous(): boolean { this.ensureEntries(); return this.move(this.valid && this.position > 0 ? this.position - 1 : -1); }
  protected move(position: number): boolean { this.position = position; this.generation++; return this.valid; }
  protected entry(): T { if (!this.valid) throw new BtreeCursorStateError("cursor is not positioned"); return this.entries[this.position]!; }
  payload(check?: (units:number)=>void): Uint8Array { return this.database.payload(this.entry(),check); }
  overflowPages(): number[] { return this.database.overflowPages(this.entry()); }
  borrowPayload(): { bytes(): Uint8Array } {
    const born = this.generation; const value = this.payload();
    return { bytes: () => { this.database.assertOpen(); if (born !== this.generation) throw new BtreeCursorStateError("borrow invalidated by cursor movement"); return value; } };
  }
}
export class TableCursor extends CursorBase<TableEntry> {
  readonly #root: number;
  #tablePosition: TablePosition | null = null;
  constructor(database: BtreeDatabase, root: number) { super(database, () => []); this.#root = root; }
  #set(position: TablePosition | null): boolean {
    this.#tablePosition = position; this.setSeekEntry(position?.entry ?? null); this.generation++; return position !== null;
  }
  #run(action: () => TablePosition | null): boolean {
    // A failed read cannot leave a stale decoded row or borrowed payload live.
    this.database.assertOpen();
    try { return this.#set(action()); } catch (error) { this.#set(null); throw error; }
  }
  override clearPosition(): void { this.#set(null); }
  override first(): boolean { return this.#run(() => this.database.tableBoundary(this.#root, false)); }
  override last(): boolean { return this.#run(() => this.database.tableBoundary(this.#root, true)); }
  override next(): boolean { return this.#run(() => this.#tablePosition ? this.database.tableMove(this.#tablePosition, false) : null); }
  override previous(): boolean { return this.#run(() => this.#tablePosition ? this.database.tableMove(this.#tablePosition, true) : null); }
  get rowid(): bigint { return this.entry().rowid; }
  seek(key: bigint, bias: "ge" | "le"): boolean {
    let exact = false;
    this.#run(() => { const result = this.database.tablePosition(this.#root, key, bias); exact = result.exact; return result.position; });
    return exact;
  }
}
export class TableScanCursor {
  readonly #database: BtreeDatabase;
  readonly #entries: Iterator<TableEntry>;
  #entry: TableEntry | null = null;
  #previousRowid: bigint | null = null;
  #generation = 0;
  constructor(database: BtreeDatabase, entries: Iterator<TableEntry>) { this.#database=database; this.#entries=entries; }
  first(): boolean { if (this.#generation !== 0) throw new BtreeCursorStateError("scan cursor already started"); return this.#advance(); }
  next(): boolean { if (this.#generation === 0) throw new BtreeCursorStateError("scan cursor is not positioned"); return this.#advance(); }
  #advance(): boolean {
    this.#database.assertOpen();
    // Retire the previous row and its borrows before any fallible movement.
    this.#entry = null;
    this.#generation++;
    const result = this.#entries.next();
    if (result.done) return false;
    if (this.#previousRowid !== null && this.#previousRowid >= result.value.rowid) corrupt("unordered table b-tree");
    this.#previousRowid=result.value.rowid; this.#entry=result.value; return true;
  }
  #positionedEntry(): TableEntry {
    this.#database.assertOpen();
    if (!this.#entry) throw new BtreeCursorStateError("cursor is not positioned");
    return this.#entry;
  }
  get rowid(): bigint { return this.#positionedEntry().rowid; }
  payload(): Uint8Array { return this.#database.payload(this.#positionedEntry()); }
  #assertBorrowLive(generation: number): void {
    this.#database.assertOpen();
    if (generation !== this.#generation) throw new BtreeCursorStateError("borrow invalidated by cursor movement");
  }
  payloadChunks(): Iterator<Uint8Array> {
    const entry = this.#positionedEntry();
    return this.#borrowChunks(entry, this.#generation);
  }
  // sqlite3BtreePayload reads synchronously from a valid cursor. This adapter
  // suspends between chunks, so recheck the captured row before each read.
  *#borrowChunks(entry: TableEntry, generation: number): Generator<Uint8Array> {
    const chunks = this.#database.payloadChunks(entry);
    try {
      for (;;) {
        this.#assertBorrowLive(generation);
        const chunk = chunks.next();
        if (chunk.done) return;
        yield chunk.value;
      }
    } finally { chunks.return(undefined); }
  }
  borrowPayload(): { bytes(): Uint8Array } {
    const born = this.#generation, value = this.payload();
    return { bytes: () => { this.#assertBorrowLive(born); return value; } };
  }
}
export class IndexCursor extends CursorBase<IndexEntry> {
  // vdbe.c OP_SeekHit / OP_IfNoHope: physical cursor-owned state.
  seekHit = 0;
  prefixExists(values: readonly Mem[], keyInfo: KeyInfo): boolean {
    const key = new UnpackedRecordKey(values, 0, "seek", keyInfo);
    try { return this.seek(payload => compareRecordKey(payload, key, keyInfo), "ge"); }
    catch(error){
      if(error instanceof ComparisonError && error.reason === "corrupt")corrupt(error.message);
      throw error;
    } finally { key.release(); this.clearPosition(); }
  }
  readonly #root: number;
  #indexPosition: IndexPosition | null = null;
  constructor(database: BtreeDatabase, root: number) { super(database, () => []); this.#root = root; }
  #set(position: IndexPosition | null): boolean {
    this.#indexPosition = position;
    this.setSeekEntry(position?.entry ?? null);
    this.generation++;
    return position !== null;
  }
  // btree.c:sqlite3BtreeClearCursor sets CURSOR_INVALID. Invalidate the
  // physical path as well as decoded position and payload borrow generation.
  override clearPosition(): void { this.#set(null); }
  #run<T>(position: () => T): T {
    this.database.assertOpen();
    try { return position(); } catch (error) { this.#set(null); throw error; }
  }
  // OpenRead for a WITHOUT ROWID table uses an index-shaped cursor.
  isEmpty(): boolean { return !this.valid && this.database.isEmpty(this.#root, 'index'); }
  override first(): boolean { return this.#run(() => this.#set(this.database.indexBoundary(this.#root, "first"))); }
  override last(): boolean { return this.#run(() => this.#set(this.database.indexBoundary(this.#root, "last"))); }
  override next(): boolean {
    return this.#run(() => this.#set(this.#indexPosition === null ? null : this.database.indexMove(this.#indexPosition, "next")));
  }
  override previous(): boolean {
    return this.#run(() => this.#set(this.#indexPosition === null ? null : this.database.indexMove(this.#indexPosition, "previous")));
  }
  /** OP_Found/NotFound default_rc0: any exact matching entry suffices.
   * Misses retain the existing GE boundary; callers must test the result. */
  seekExact(compareCurrentToTarget: (payload: Uint8Array) => number): boolean {
    return this.#run(() => {
      const result = this.database.indexSeek(this.#root, compareCurrentToTarget, "ge", this.#indexPosition, true);
      this.#set(result.position);
      return result.exact;
    });
  }
  seek(compareCurrentToTarget: (payload: Uint8Array) => number, bias: "ge" | "le"): boolean {
    return this.#run(() => {
      const result = this.database.indexSeek(this.#root, compareCurrentToTarget, bias, this.#indexPosition);
      this.#set(result.position);
      return result.exact;
    });
  }
  /** vdbe.c:4935–5025 / btreeIndexMoveto: nField is the supplied prefix.
   * Strict GT/LT bias equal prefixes before descent, without a pre-scan.
   * Input cells transfer to the unpacked key; errors release them too.
   * Return positioning success, not equality as in seek(). */
  /** vdbe.c:OP_SeekScan5093: bounded forward steps before a SeekGE.
   * `found` bypasses seek (range overshoot allowed); `exhausted` takes
   * SeekGE's exit; `seek` falls through. Never changes an invalid cursor.
   * The unpacked prefix has default_rc0, unlike strict seekKey. */
  seekScan(values: readonly Mem[], keyInfo: KeyInfo, steps: number, hasRange: boolean, charge?: () => void, moved?: () => void): "seek" | "found" | "exhausted" {
    const key = new UnpackedRecordKey(values, 0, "seek", keyInfo);
    try {
      if (!this.valid) return "seek";
      let remaining = steps;
      while (true) {
        charge?.();
        const result = compareRecordKey(this.payload(), key, keyInfo);
        if (result > 0 && !hasRange) return "exhausted";
        if (result >= 0) return "found";
        if (remaining <= 0) return "seek";
        remaining--;
        moved?.();
        if (!this.next()) return "exhausted";
      }
    } catch (error) {
      if (error instanceof ComparisonError && error.reason === "corrupt") corrupt(error.message);
      throw error;
    } finally { key.release(); }
  }
  seekKey(values: readonly Mem[], keyInfo: KeyInfo, direction: "ge" | "gt" | "le" | "lt"): boolean {
    const reverse = direction === "le" || direction === "lt";
    const key = new UnpackedRecordKey(values, direction === "gt" || direction === "le" ? -1 : 1, "seek", keyInfo);
    try {
      this.seek(payload => compareRecordKey(payload, key, keyInfo), reverse ? "le" : "ge");
      return this.valid;
    } catch (error) {
      // btreeIndexMoveto owns unpacked-key errCode: malformed record
      // comparison returns SQLITE_CORRUPT through the b-tree boundary.
      if(error instanceof ComparisonError && error.reason === "corrupt")corrupt(error.message);
      throw error;
    } finally { key.release(); }
  }
}
export function openBtreeDatabase(bytes: Uint8Array, limits: BtreeLimits = {}): BtreeDatabase {
  try { return new BtreeDatabase(ImmutableStorage.open(bytes), limits); }
  catch (error) { if (error instanceof StorageCorruptError) corrupt(error.message); throw error; }
}
/** Internal/test later-consumer route; not exported by the package public module. */
export function btreeFromStorage(storage: ImmutableStorage, limits: BtreeLimits = {}): BtreeDatabase { return new BtreeDatabase(storage, limits); }
/** Internal bridge proving a public-open connection and b-tree share one owner. */
export function btreeFromConnection(connection: StorageOwnerCarrier, limits: BtreeLimits = {}): BtreeDatabase {
  return new BtreeDatabase(connection[storageOwner], limits);
}
