CREATE TABLE IF NOT EXISTS unanswered (
  key TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  reason TEXT NOT NULL,
  context TEXT,
  channel TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
