# WITHOUT ROWID layout fixtures

`probe-*` are byte-for-byte copies of the Review97 witnesses, not rebuilt
substitutes. The hashes, native `index_xinfo` values and decoded storage tuples
are asserted in `test/schema/wr-primary-layout.test.mjs`. The original SQL
controls (same bytes in each encoding) are:

| SQL | Pinned native SQLite 3.53.4 observation |
| --- | --- |
| `SELECT a FROM wr INDEXED BY wr_c` | INTEGER 1; only secondary root 5 opened |
| `SELECT b FROM wr INDEXED BY wr_c` | Prepare: `no such collation sequence: LastMissing`; with the two named collations registered: roots 4 and 5, suffix maps to primary lookup, INTEGER 2 |
| `SELECT v FROM generated` | INTEGER 20, not a stored slot |
| `SELECT a,b,s,c FROM generated` | INTEGER 2, TEXT `z`, INTEGER 40, INTEGER 3 |

The first three SQL paths need caller repairs and are not credited by this
schema-only candidate. Test the last through ordinary public SELECT; test the
schema independently through actual records, graph identity and `index_xinfo`.

`suffix-*` were created with pinned SQLite
3.53.4 (SourceID in `reference/sqlite/manifest.json`), one fresh file per
encoding. Set `PRAGMA encoding` before the following DDL and data, then reopen
read-only for observations:

```sql
CREATE TABLE t(a TEXT COLLATE NoCase,b TEXT COLLATE RTrim,c TEXT,
  PRIMARY KEY(a DESC,b DESC), UNIQUE(c,a COLLATE Binary)) WITHOUT ROWID;
CREATE INDEX e ON t(c,a COLLATE Binary);
CREATE INDEX folded ON t(c,a COLLATE nOcAsE);
INSERT INTO t VALUES('A','y','d'),('a','z','d');
PRAGMA index_xinfo(t);
PRAGMA index_xinfo(sqlite_autoindex_t_2);
PRAGMA index_xinfo(e);
PRAGMA index_xinfo(folded);
SELECT a,b,c FROM t INDEXED BY sqlite_autoindex_t_2;
```

Pinned `EXPLAIN` of the last query opens roots 2 and 3 and reads secondary
slots 1 (`a` using `Binary`) and 3 (`b`) before `NotFound`. Slot 2 is another
copy of `a` required by suffix deduplication, not the fetch source. For the same
projection forced to `e` or `folded`, native opens only root 4 or 5 respectively.
The structural tests check the slot mapping independently of whether a caller
actually fetches from the primary.

`keyinfo-*` use the same pinned SQLite source and encodings. They distinguish
implicit declarations before WR PK promotion from explicit indexes created
later. Set `PRAGMA encoding` before creating the schema:

```sql
CREATE TABLE t(a TEXT PRIMARY KEY,b TEXT NOT NULL UNIQUE,c TEXT UNIQUE,
  d TEXT UNIQUE NOT NULL,e TEXT UNIQUE,f TEXT,UNIQUE(a,f)) WITHOUT ROWID;
CREATE UNIQUE INDEX ua ON t(a COLLATE NOCASE);
CREATE UNIQUE INDEX ub ON t(b);
CREATE UNIQUE INDEX uc ON t(c);
CREATE INDEX nb ON t(b);
INSERT INTO t VALUES('a','b','c','d','e','f');
```

Reopen read-only. `EXPLAIN SELECT a FROM t INDEXED BY <name>` exposes
`OpenRead` P4 `k(N,...)`: the secondary autoindexes 2–6 have N=1,2,1,2,2;
`ua`, `ub`, `uc`, `nb` have N=1,1,2,2. Each secondary record has two fields.
The primary's N=1 and record width is six. The index on `(a,f)` does not
become unique-not-null merely because WR converts `a` to NOT NULL; `f` is
nullable. An explicit index on `a COLLATE NOCASE` sees the completed NOT NULL
PK and retains a separate BINARY PK suffix.
