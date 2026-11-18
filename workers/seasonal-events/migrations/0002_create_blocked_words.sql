CREATE TABLE IF NOT EXISTS blocked_words (
  word TEXT PRIMARY KEY,
  category TEXT NOT NULL DEFAULT 'profanity',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_blocked_words_enabled
  ON blocked_words(enabled);

INSERT OR IGNORE INTO blocked_words (word) VALUES
  ('ควย'),
  ('เหี้ย'),
  ('เย็ด'),
  ('เยด'),
  ('สัส'),
  ('แม่ง'),
  ('ระยำ'),
  ('จัญไร'),
  ('ชิบหาย'),
  ('ฉิบหาย'),
  ('ส้นตีน'),
  ('ตอแหล'),
  ('กะหรี่'),
  ('ดอกทอง'),
  ('หน้าหี'),
  ('อีห่า'),
  ('ไอ้ห่า'),
  ('พ่อมึง'),
  ('พ่อง'),
  ('fuck'),
  ('fucking'),
  ('shit'),
  ('bullshit'),
  ('bitch'),
  ('bastard'),
  ('asshole'),
  ('dick'),
  ('pussy'),
  ('motherfucker'),
  ('slut'),
  ('whore');
