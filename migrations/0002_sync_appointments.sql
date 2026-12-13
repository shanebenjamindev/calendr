-- Offline-first: mọi bản ghi có updated_at (do máy đặt, dùng để "ghi sau thắng"),
-- deleted (xoá mềm để đồng bộ việc xoá) và synced_at (thời điểm server nhận, dùng để kéo thay đổi).

ALTER TABLE folders ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE folders ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE folders ADD COLUMN synced_at INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_folders_sync ON folders(user_id, synced_at);

ALTER TABLE notes ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notes ADD COLUMN synced_at INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_notes_sync ON notes(user_id, synced_at);

-- Dữ liệu tạo từ bản cũ (trước offline-first): đánh dấu đã đồng bộ để máy kéo về được ở lần sync đầu (since = 0).
UPDATE folders SET updated_at = created_at, synced_at = created_at;
UPDATE notes SET synced_at = updated_at;

CREATE TABLE appointments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT,
  location TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  remind_min INTEGER,
  remind_at INTEGER,
  push_sent_at INTEGER,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  synced_at INTEGER NOT NULL
);
CREATE INDEX idx_appointments_sync ON appointments(user_id, synced_at);
CREATE INDEX idx_appointments_due ON appointments(remind_at) WHERE push_sent_at IS NULL AND deleted = 0;

CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_push_user ON push_subscriptions(user_id);
