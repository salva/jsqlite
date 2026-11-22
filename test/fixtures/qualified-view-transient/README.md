# Qualified view transient-name fixtures

The three c66 comparison snapshots are read unchanged by the public Fetch tests
and the pinned SQLite 3.53.4 metadata oracle. Each file has its filename encoding
in the database header. Relevant schema and rows:

```sql
CREATE TABLE a(x INTEGER,same TEXT COLLATE NOCASE);
INSERT INTO a VALUES(19,'b');
CREATE TABLE booleans(true INTEGER, false INTEGER);
INSERT INTO booleans VALUES(21,22);
CREATE VIEW v(COLUMN2,"true") AS SELECT x,x FROM a;
CREATE VIEW w AS SELECT x AS "false" FROM a;
CREATE VIEW ordinary(exposed) AS SELECT x FROM a;
```

The explicit list yields `COLUMN2` and `column2:1`; the inferred view yields `column1`.
