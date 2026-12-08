-- Task reminders: one row per device that allowed notifications, and an index of tasks asking for one.
CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs (user_id);
CREATE TABLE IF NOT EXISTS reminders (user_id TEXT NOT NULL, task_id TEXT NOT NULL, list_id TEXT NOT NULL, at INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, task_id, at));
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (sent, at);
