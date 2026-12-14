-- Generate with the SQLite 3.53.4 development oracle. For each new empty
-- expression-index-order-$encoding.db, run PRAGMA encoding='$encoding';
-- before feeding this file ($encoding is UTF-8, UTF-16le or UTF-16be).
PRAGMA page_size=512;
CREATE TABLE j(id INTEGER PRIMARY KEY,a TEXT);
INSERT INTO j VALUES(1,'[1]'),(2,'[0]');
CREATE INDEX j_json ON j(json(a));
CREATE TABLE o(id INTEGER PRIMARY KEY,a TEXT);
INSERT INTO o VALUES(1,'[8]'),(2,'[9]');
CREATE INDEX j_text ON j(a);
