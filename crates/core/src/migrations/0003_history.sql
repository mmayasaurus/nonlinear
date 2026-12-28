-- Each group, owner or crew, is already in event order by rowid.
CREATE INDEX history_by ON events(actor = 'owner') WHERE actor <> 'system';
