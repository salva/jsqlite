# Immutable FROM occurrence fixture

The three databases and typed goldens come from the independent pinned SQLite
3.53.4 capture in `record:///status.md?card=card-m-f-g&v=15` (`joined-view-check`).
`expected.json` records the full native source ID, database SHA-256s, and SQL,
rows, and metadata. The goldens agreed across encodings. The singleton star
and unaliased controls reuse the explicit singleton golden; those equivalences
were separately checked on the same bytes with the pinned native library.

Fixture DDL/data (set `PRAGMA encoding` to the filename's encoding before the
first CREATE, using a fresh database):

```sql
CREATE TABLE a(k INTEGER PRIMARY KEY,t TEXT,r REAL,b BLOB);
CREATE TABLE j(k INTEGER PRIMARY KEY,note TEXT);
INSERT INTO a VALUES(1,'é',1.25,x'00ff'),(2,'漢',-2.5,NULL),(3,'🙂',4.75,x'10');
INSERT INTO j VALUES(1,'uno'),(2,'dos'),(3,'tres');
CREATE VIEW v AS SELECT s.k,s.t,s.r,s.b FROM a AS s WHERE s.k>0;
CREATE VIEW vl AS SELECT s.k,s.t,s.r,s.b FROM a AS s WHERE s.k>0 ORDER BY s.k LIMIT 2;
```

Native `EXPLAIN` identifies flattening (physical opens, no retained-source
setup), a leftmost bounded coroutine, and a bounded materialized right input
behind the CROSS JOIN fence. The regression checks these route distinctions
without freezing instruction addresses or requiring identical opcode streams.
