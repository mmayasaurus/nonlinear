-- Only new entries and replacements have an ending. Never open an old key to fill it in.
ALTER TABLE company_keys ADD COLUMN ends_in TEXT CHECK (ends_in IS NULL OR length(ends_in) = 4);
