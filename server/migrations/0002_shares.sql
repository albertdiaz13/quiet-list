-- Generated from SCHEMA_2 in server/app.js. Keep the two identical (a test checks).
CREATE TABLE IF NOT EXISTS shares (list_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, member_id TEXT, invite_hash TEXT, invite_expires INTEGER, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS shares_member ON shares (member_id);
CREATE INDEX IF NOT EXISTS shares_owner ON shares (owner_id);
