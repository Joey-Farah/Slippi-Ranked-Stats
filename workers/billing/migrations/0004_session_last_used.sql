-- When a session last renewed, checked out or opened the portal (Unix ms). A session unused for
-- SESSION_IDLE_MS (src/billing.ts) reads as signed out, so a token lifted from an old backup or a
-- sold PC stops working on its own. NULL (sessions from before this column) falls back to
-- created_at.
ALTER TABLE sessions ADD COLUMN last_used_at INTEGER;
