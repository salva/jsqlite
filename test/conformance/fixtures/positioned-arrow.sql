-- Generate with SQLite 3.53.4 in a fresh file; set PRAGMA encoding before schema creation.
PRAGMA page_size=512;
CREATE TABLE t(a TEXT);
INSERT INTO t VALUES ('[1]'),('[2]');
CREATE INDEX ix ON t(a -> 0);
CREATE INDEX iy ON t(json(a));
CREATE INDEX iz ON t(jsonb_array(a),jsonb_object('k',a));
