-- Ads Manager extension. Additive only: existing ads and placement values are preserved.
ALTER TABLE ads ADD COLUMN placements_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE ads ADD COLUMN cta_text TEXT NOT NULL DEFAULT 'Visit website';
UPDATE ads SET placements_json='["home"]' WHERE placements_json='[]' AND placement='home';
UPDATE ads SET placements_json='["news"]' WHERE placements_json='[]' AND placement='news';
UPDATE ads SET placements_json='["stories"]' WHERE placements_json='[]' AND placement='stories';
