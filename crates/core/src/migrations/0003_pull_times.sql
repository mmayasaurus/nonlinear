-- Keep GitHub's times beside the local ones used for moves by hand. Nobody can
-- recover them from an older copy, whose pulls all predate the exchange.
ALTER TABLE pull_requests ADD COLUMN github_ready INTEGER;
ALTER TABLE pull_requests ADD COLUMN github_merged INTEGER;
DELETE FROM settings WHERE key IN ('pulls.ahead', 'pulls.after_restore');
INSERT INTO settings SELECT 'pulls.github', '' FROM settings
    WHERE key = 'pulls.restore_event' AND value <> '-1';
