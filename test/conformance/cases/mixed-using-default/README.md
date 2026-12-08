# Mixed table/JSON USING with an older short record

Generate each database on an empty path using pinned SQLite 3.53.4 (see `reference/sqlite/manifest.json`). Set `PRAGMA encoding` to the corresponding filename stem and execute, in order:

```sql
CREATE TABLE p(n INTEGER);
INSERT INTO p VALUES(1);
ALTER TABLE p ADD COLUMN key INTEGER DEFAULT 1;
INSERT INTO p VALUES(2,0),(3,7);
```

The first row has no stored `key` field. Keep that distinction: building the final schema first or rebuilding the table removes the short-record discriminator. In `p LEFT JOIN json_each(?1) j USING(key)` this row matches array index 1 when present; when absent the RHS is NULL-extended. The projected `p.key` from unqualified `*` is still 1.
