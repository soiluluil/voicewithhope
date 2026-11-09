-- Voice With Hope D1 schema. Apply to a NEW D1 database first.
-- Import existing SQLite data only after backup verification and schema mapping.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS posts (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, category TEXT NOT NULL,
 summary TEXT NOT NULL, body TEXT NOT NULL, image_url TEXT DEFAULT '',
 published INTEGER DEFAULT 1, created_at TEXT NOT NULL, images_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS issues (
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, region TEXT NOT NULL,
 category TEXT NOT NULL, description TEXT NOT NULL, status TEXT DEFAULT 'pending',
 votes INTEGER DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS votes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL,
 voter_hash TEXT NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(issue_id,voter_hash), FOREIGN KEY(issue_id) REFERENCES issues(id)
);
CREATE TABLE IF NOT EXISTS subscribers (
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, region TEXT DEFAULT '',
 created_at TEXT NOT NULL, email_opt_in INTEGER NOT NULL DEFAULT 0, unsubscribe_token TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS admins (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'editor', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login TEXT
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, username TEXT, action TEXT NOT NULL,
 details TEXT DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS analytics_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, page TEXT NOT NULL,
 source TEXT NOT NULL DEFAULT 'direct', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at);
CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS security_state (key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS newsletter_delivery_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, recipient_count INTEGER NOT NULL,
 success_count INTEGER NOT NULL, failed_count INTEGER NOT NULL, created_at TEXT NOT NULL
);

-- Broadcasts: metadata and platform embed configuration only; never store stream secrets in public rows.
CREATE TABLE IF NOT EXISTS broadcasts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 thumbnail_url TEXT NOT NULL DEFAULT '',
 mode TEXT NOT NULL CHECK(mode IN ('external','direct')),
 provider TEXT NOT NULL DEFAULT '',
 embed_url TEXT NOT NULL DEFAULT '',
 playback_url TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','live','ended','archived')),
 scheduled_at TEXT,
 started_at TEXT,
 ended_at TEXT,
 recording_url TEXT NOT NULL DEFAULT '',
 chat_enabled INTEGER NOT NULL DEFAULT 0,
 viewer_count INTEGER NOT NULL DEFAULT 0,
 created_by INTEGER,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_broadcast_status ON broadcasts(status, scheduled_at);
CREATE TABLE IF NOT EXISTS broadcast_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 broadcast_id INTEGER NOT NULL,
 event_type TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 FOREIGN KEY(broadcast_id) REFERENCES broadcasts(id)
);
CREATE TABLE IF NOT EXISTS broadcast_chat_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 broadcast_id INTEGER NOT NULL,
 display_name TEXT NOT NULL,
 message TEXT NOT NULL,
 created_at TEXT NOT NULL,
 moderated INTEGER NOT NULL DEFAULT 0,
 FOREIGN KEY(broadcast_id) REFERENCES broadcasts(id)
);
