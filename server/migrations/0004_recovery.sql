-- Recovery codes: a salted hash per account, so a forgotten password can be reset without an email service.
CREATE TABLE IF NOT EXISTS recovery (user_id TEXT PRIMARY KEY, code_hash TEXT NOT NULL, salt TEXT NOT NULL, created INTEGER NOT NULL);
