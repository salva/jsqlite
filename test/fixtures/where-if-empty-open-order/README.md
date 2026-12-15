# Pre-demand `IfEmpty` physical-open order

Fixtures generated with the pinned SQLite 3.53.4 source (`bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`), default metadata/math oracle. Set `PRAGMA encoding` to the filename stem on a fresh DB, then execute:

```sql
CREATE TABLE a(x INT);
INSERT INTO a VALUES(1),(1),(2);
CREATE TABLE b(x INT);
CREATE TABLE w(k INT PRIMARY KEY, x INT, y TEXT) WITHOUT ROWID;
CREATE INDEX wx ON w(x);
INSERT INTO w VALUES(1,1,'alpha'),(2,2,'beta');
CREATE VIEW v AS SELECT DISTINCT x FROM a;
```

Pinned `EXPLAIN` for the statements in `where-if-empty.test.mjs`: the outer program opens `a` (2), `b` (3), probes 3, then opens `wx` (5) in the four-input case. The three-input covering query opens 2 and 5, with no probe. The noncovering query opens 2 and the WR primary (4), probes 4, then opens 5. All three use a coroutine for `v`.
