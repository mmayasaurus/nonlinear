-- The current session begins at a normal, searchable note in the same chat.
-- No provider name for a conversation is part of the handoff.
ALTER TABLE chats ADD COLUMN boundary INTEGER;
ALTER TABLE chats ADD COLUMN refresh TEXT;
ALTER TABLE chat_said ADD COLUMN handoff TEXT;
-- Kept out of the handoff, search and export. Restore never revives a provider session.
ALTER TABLE chat_said ADD COLUMN previous TEXT;
