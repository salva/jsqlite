# Joined rowid secondary controls

Generated with pinned SQLite 3.53.4 (SourceID `2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc`, default no-STAT4 oracle library SHA-256 `fdb2674173e3500281b40628924a0c861ec7b3f305ad586118f074a9dfea9e31`). For each new database set `PRAGMA encoding` to the filename's encoding before running:

```sql
CREATE TABLE a(x INT);
INSERT INTO a VALUES(1),(1),(2);
CREATE VIEW v AS SELECT DISTINCT x FROM a;
CREATE TABLE b(x INT,y INT);
CREATE INDEX bx ON b(x);
INSERT INTO b VALUES(1,10),(2,20);
```

Root pages are `a=2`, `b=3`, `bx=4`. The test changes only the page-type byte of root 3 on an in-memory copy, leaving `bx` untouched. This distinguishes a root that must not be read from one that must fail on access; it does not suppress corruption on visited pages.
