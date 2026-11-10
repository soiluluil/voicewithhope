-- Migration 0005: Add missing application indexe

CREATE INDEX IF NOT EXISTS idx_broadcasts_status_schedule
ON broadcasts(status, scheduled_at);

CREATE INDEX IF NOT EXISTS idx_donations_status_created
ON donation_transactions(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_post_supports_post_created
ON post_supports(post_id, created_at DESC);