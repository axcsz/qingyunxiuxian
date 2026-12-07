-- D1 Cloud Save Schema for 青云问道录
CREATE TABLE IF NOT EXISTS cloud_saves (
  save_key TEXT PRIMARY KEY,
  dao_name TEXT NOT NULL,
  realm_name TEXT NOT NULL,
  payload TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cloud_saves_updated_at ON cloud_saves(updated_at DESC);
