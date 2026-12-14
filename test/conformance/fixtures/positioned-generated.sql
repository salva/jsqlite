-- SQLite 3.53.4 development oracle. Set PRAGMA encoding before running.
-- positioned-g-blob: use g without an INTEGER declaration.
-- positioned-generated: use g INTEGER (typed affinity negative).
PRAGMA page_size=512;
CREATE TABLE t(a INTEGER,g GENERATED ALWAYS AS (a+1) VIRTUAL);
INSERT INTO t(a) VALUES(2),(4),(NULL);
CREATE INDEX ix ON t(g,a+2);
