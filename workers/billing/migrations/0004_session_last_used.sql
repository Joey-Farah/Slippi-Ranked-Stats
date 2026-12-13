-- When a session last renewed, checked out or opened the portal (Unix ms). A session unused for
-- SESSION_IDLE_MS (src/billing.ts) reads as signed out, so a token lifted from an old backup or a
-- sold PC stops working on its own. NULL marks a session from before this column: it counts as in
-- use and gets stamped on its next call (src/billing.ts), so nobody is signed out for having been
-- active under code that kept no record.
ALTER TABLE sessions ADD COLUMN last_used_at INTEGER;
