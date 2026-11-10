-- Migration 0006: Add admin login history

CREATE TABLE IF NOT EXISTS admin_login_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    username TEXT NOT NULL,
    success INTEGER NOT NULL DEFAULT 0,
    country TEXT NOT NULL DEFAULT 'Unknown',
    city TEXT NOT NULL DEFAULT 'Unknown',
    browser TEXT NOT NULL DEFAULT 'Unknown',
    device TEXT NOT NULL DEFAULT 'Unknown',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_login_events_admin_created
ON admin_login_events(admin_id, created_at DESC);