-- Migration 0007: add automatic broadcast end times and camera-mode metadata.

ALTER TABLE broadcasts ADD COLUMN ends_at TEXT;

CREATE TABLE IF NOT EXISTS broadcast_camera_config (
    broadcast_id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL,
    FOREIGN KEY (broadcast_id) REFERENCES broadcasts(id) ON DELETE CASCADE
);
