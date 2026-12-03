# Ordinary WITHOUT ROWID primary SELECT fixtures

SQLite 3.53.4, SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`, `ENABLE_COLUMN_METADATA`. Captured with oracle library SHA-256 `e86690dfda8ca219951e490180830c6de48cbe5344a1578c89e578040b02cb19`. The public test reads exactly these native images. `native.json` retains the typed rows and all five metadata fields common to the three read-only native captures (checked before deduplication). Native results were replayed after reset before finalizing.

For each encoding, set `PRAGMA encoding` on a fresh SQLite database before running the corresponding DDL:

```sql
-- <encoding>-exact.db (original RED image, only v/stored/star)
CREATE TABLE generated(v AS (a*10) VIRTUAL, a PRIMARY KEY,
  b COLLATE NoCase,s AS (a*20) STORED COLLATE RTrim,c) WITHOUT ROWID;
INSERT INTO generated(a,b,c) VALUES(2,'z',3);

-- <encoding>.db (other cases)
CREATE TABLE p(v INTEGER AS (coalesce(s,99)) VIRTUAL,a INTEGER PRIMARY KEY,
  s INTEGER AS (a*20) STORED) STRICT, WITHOUT ROWID;
INSERT INTO p(a) VALUES (2),(7);
CREATE TABLE l(a INTEGER PRIMARY KEY);
INSERT INTO l VALUES(2),(3);
```

`joined-cases.json` and `joined-native.json` cover matched and null-extended LEFT
rows, ON/WHERE predicates, generated sorter keys, correlated projection, a scalar
owning a sorted join, and two occurrences of the same primary root. The expression
`coalesce(s,99)` distinguishes a real null-extension guard from simply evaluating
on NULL dependencies. Native returns INTEGER 40 for the matching row and NULL,
not 99, for the miss. Recapture from the existing images (read-only) with
`python3 tools/oracle/capture-wr-generated-primary-joined.py /path/to/libsqlite3-oracle.so`.
The joined capture used library SHA-256
`fcda0addb68dfacbbef3cafadeaa3a6b83e5e174211d9c3613d130704888e9a6`
with the same pinned SourceID and metadata option. It checks encoding agreement
and reset/replay before emitting one typed golden.
