 
-- Voice With Hope: missing application tables
-- Migration 0003

CREATE TABLE IF NOT EXISTS admin_session_controls (
    admin_id INTEGER PRIMARY KEY,
    revoked_before REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL,
    target_url TEXT NOT NULL,
    placement TEXT NOT NULL DEFAULT 'home',
    active INTEGER NOT NULL DEFAULT 1,
    impressions INTEGER NOT NULL DEFAULT 0,
    clicks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS donation_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    provider_payment_id TEXT NOT NULL UNIQUE,
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    donor_name TEXT NOT NULL DEFAULT '',
    display_name_public INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    verified_at TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS homepage_image_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_url TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    changed_by TEXT DEFAULT 'Super Admin'
);

CREATE TABLE IF NOT EXISTS post_supports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    supporter_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(post_id, supporter_hash),
    FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS protected_security_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    username TEXT NOT NULL,
    event TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ads_placement_active
ON ads(placement, active);

CREATE INDEX IF NOT EXISTS idx_donations_status
ON donation_transactions(status);

CREATE INDEX IF NOT EXISTS idx_security_events_created
ON protected_security_events(created_at);
