# WITHOUT ROWID inspection differential

The three images and `native.json` are the original E-H92 inputs and ordered typed capture (identical native capture for each encoding). See [E-H92](record:///status.md?card=card-e-h&v=92) for original evidence and SQLite SourceID. The retained development oracle was SQLite 3.53.4, lib SHA-256 `b8ba542c98b52a3b7a8644f44d1dc0f9eb69488165c482f574753537b9543dea`. This is not a loader or installed build qualification.

Set `PRAGMA encoding` before creating each image. Register `MissingExact` only for fixture creation; reopen read-only without that comparator. The data and DDL are identical across encodings:

```sql
CREATE TABLE g(v AS(a*10) VIRTUAL,a INTEGER,b TEXT COLLATE NoCase,
  s AS(a*20) STORED,c TEXT COLLATE RTrim,m TEXT COLLATE MissingExact,
  PRIMARY KEY(a DESC,b DESC),UNIQUE(c)) WITHOUT ROWID;
CREATE INDEX gx ON g(c);
INSERT INTO g(a,b,c,m) VALUES(2,'z','x','m');
```

Run `node --test test/schema/wr-index-metadata.test.mjs`. It checks the original SQL matrix, hashes, prepared names, typed rows and reset. The matrix retains key-prefix and explicit-index controls. It does not qualify execution of queries needing primary KeyInfo or VIRTUAL lowering.
