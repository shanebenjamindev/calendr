-- Lịch hẹn có thể gắn với một ghi chú (ghi chú cuộc hẹn, checklist cần mang theo...).
ALTER TABLE appointments ADD COLUMN note_id TEXT;
