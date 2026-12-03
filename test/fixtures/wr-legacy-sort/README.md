# Legacy schema format sort-order controls

These read-only test inputs were generated with the pinned SQLite 3.53.4 source (`bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`). Set `SQLITE_DBCONFIG_LEGACY_FILE_FORMAT` to 1 on a new database before executing the following DDL, with `PRAGMA encoding` set per image. The schema format cookie at byte 44 is 1; the header magic remains `SQLite format 3`.

```sql
CREATE TABLE w(a INT,b INT,PRIMARY KEY(a DESC),UNIQUE(b DESC,a DESC)) WITHOUT ROWID;
CREATE INDEX wi ON w(b DESC);
CREATE TABLE r(a INT);
CREATE INDEX ri ON r(a DESC);
INSERT INTO w VALUES(1,9),(3,9),(2,9);
```

Close the writer and reopen read-only. The native `index_xinfo` rows (direct and TVF), including the explicit WR PK suffix, show ASC despite the stored DESC declarations. The forced range query must still honor its own `ORDER BY a DESC`; the test checks it separately from actual two-field cursor seeks and reset/replay. Image digests and expected rows are in `test/schema/wr-legacy-sort.test.mjs`.
