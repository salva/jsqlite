-- Generate using pinned SQLite 3.53.4 with PRAGMA encoding set first.
PRAGMA page_size=512;
CREATE TABLE o(id INTEGER PRIMARY KEY);
INSERT INTO o VALUES(1),(2);
CREATE TABLE mixed(id INTEGER PRIMARY KEY,a TEXT);
INSERT INTO mixed VALUES(1,NULL),(2,'[0]'),(3,NULL),(4,'[1]');
CREATE INDEX mixed_asc ON mixed(json(a) ASC);
CREATE INDEX mixed_desc ON mixed(json(a) DESC);
CREATE TABLE onlynull(id INTEGER PRIMARY KEY,a TEXT);
INSERT INTO onlynull VALUES(1,NULL),(2,NULL);
CREATE INDEX onlynull_asc ON onlynull(json(a) ASC);
CREATE INDEX onlynull_desc ON onlynull(json(a) DESC);
CREATE TABLE onlyvalue(id INTEGER PRIMARY KEY,a TEXT);
INSERT INTO onlyvalue VALUES(1,'[0]'),(2,'[1]');
CREATE INDEX onlyvalue_asc ON onlyvalue(json(a) ASC);
CREATE INDEX onlyvalue_desc ON onlyvalue(json(a) DESC);
CREATE TABLE empty(id INTEGER PRIMARY KEY,a TEXT);
CREATE INDEX empty_asc ON empty(json(a) ASC);
CREATE INDEX empty_desc ON empty(json(a) DESC);
