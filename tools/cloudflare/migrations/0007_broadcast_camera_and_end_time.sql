-- Migration 0007: add automatic broadcast end times and camera-mode metadata.
-- The existing broadcasts.mode CHECK constraint is preserved; camera broadcasts
-- are represented by a related row, avoiding a risky rebuild of the live table.
ALTER TABLE broadcasts ADD COLUMN ends_at TEXT;

CREATE TABLE IF NOT EXISTS broadcast_camera_config (
  broadcast_id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL,
  FOREIGN KEY (broadcast_id) REFERENCES broadcasts(id) ON DELETE CASCADE
);
