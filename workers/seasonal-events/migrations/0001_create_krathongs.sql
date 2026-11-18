CREATE TABLE IF NOT EXISTS krathongs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('banana-leaf', 'lotus')),
  prayer TEXT NOT NULL CHECK (length(prayer) BETWEEN 1 AND 120),
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_krathongs_created_at
  ON krathongs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_krathongs_ip_created_at
  ON krathongs(ip_hash, created_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_krathongs_cleanup
AFTER INSERT ON krathongs
BEGIN
  DELETE FROM krathongs
  WHERE datetime(created_at) < datetime('now', '-1 day');
END;
