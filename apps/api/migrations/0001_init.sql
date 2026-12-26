CREATE TABLE sites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domains TEXT NOT NULL,
  public INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);

-- A new random salt each UTC day, destroyed after two. Without it a visitor hash cannot be recomputed.
CREATE TABLE salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);

-- WITHOUT ROWID and no secondary indexes: D1's free tier meters rows written, and each index adds one.
CREATE TABLE hits (
  site TEXT NOT NULL, day TEXT NOT NULL, id TEXT NOT NULL,
  ts INTEGER NOT NULL, seen INTEGER NOT NULL,
  visitor TEXT NOT NULL, session TEXT NOT NULL,
  path TEXT NOT NULL, source TEXT NOT NULL, campaign TEXT NOT NULL,
  country TEXT NOT NULL, device TEXT NOT NULL, browser TEXT NOT NULL, os TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT 0, scroll INTEGER NOT NULL DEFAULT 0,
  lcp INTEGER, inp INTEGER, cls INTEGER, fcp INTEGER, ttfb INTEGER,
  PRIMARY KEY (site, day, id)
) WITHOUT ROWID;

CREATE TABLE events (
  site TEXT NOT NULL, day TEXT NOT NULL, id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  visitor TEXT NOT NULL, session TEXT NOT NULL,
  name TEXT NOT NULL, label TEXT NOT NULL, path TEXT NOT NULL,
  PRIMARY KEY (site, day, id)
) WITHOUT ROWID;

-- The open visit of each visitor, so ingest is one primary key lookup.
CREATE TABLE sessions (
  site TEXT NOT NULL, visitor TEXT NOT NULL,
  session TEXT NOT NULL, last INTEGER NOT NULL, count INTEGER NOT NULL,
  source TEXT NOT NULL, campaign TEXT NOT NULL,
  PRIMARY KEY (site, visitor)
) WITHOUT ROWID;

CREATE TABLE daily (
  site TEXT NOT NULL, day TEXT NOT NULL,
  visitors INTEGER NOT NULL, visits INTEGER NOT NULL, views INTEGER NOT NULL,
  bounces INTEGER NOT NULL, duration INTEGER NOT NULL, events INTEGER NOT NULL,
  PRIMARY KEY (site, day)
) WITHOUT ROWID;

CREATE TABLE daily_dims (
  site TEXT NOT NULL, day TEXT NOT NULL, dim TEXT NOT NULL, key TEXT NOT NULL,
  visitors INTEGER NOT NULL, views INTEGER NOT NULL,
  PRIMARY KEY (site, day, dim, key)
) WITHOUT ROWID;

CREATE TABLE funnels (id TEXT PRIMARY KEY, site TEXT NOT NULL, name TEXT NOT NULL, steps TEXT NOT NULL);
CREATE TABLE notes (id TEXT PRIMARY KEY, site TEXT NOT NULL, day TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE logins (minute INTEGER PRIMARY KEY, failures INTEGER NOT NULL);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
