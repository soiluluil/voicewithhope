-- Persistent Worker login throttling; the key is an HMAC of the client address.
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  address_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
