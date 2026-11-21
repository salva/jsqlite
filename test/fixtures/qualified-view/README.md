# Ordinary qualified immutable view fixture

Created with manifest SQLite 3.53.4 (`SQLITE_ENABLE_COLUMN_METADATA`). For each
fresh file, set `PRAGMA encoding` to its filename stem, then execute:

```sql
CREATE TABLE a(x INTEGER);
INSERT INTO a VALUES (19),(7);
CREATE VIEW ordinary(exposed) AS SELECT x FROM a;
```

The distinct scan and ascending order make ORDER BY checks discriminating.
The exposed name differs from the integer base column's origin; there are no
indexes, transient-name fallback cases, multiple sources or retained producers.
