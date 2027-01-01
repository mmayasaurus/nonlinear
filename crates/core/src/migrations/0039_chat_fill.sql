-- The last context reading belongs to one session. Usage belongs to the
-- answer, even after switching models. Neither contains text from the chat.
ALTER TABLE chats ADD COLUMN fill TEXT;
ALTER TABLE chat_said ADD COLUMN turn_use TEXT;
