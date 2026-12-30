-- This file was released. Never change it, not even a comment: add a new numbered file instead.
--
-- Chats with AI models: which there are, what was said in them, the files that went along, and how
-- each model is set. As in the first file: numbers that stand in other places too are never given
-- out again, trashed_at hides a chat, and emptied_at says that only its row is left.
--
-- No list of what a column may hold is written down here where a later stage can add to it (a
-- program, who said something, how far a message has come). The core's own types decide that.
--
-- The owner's own models, and what runs them.
-- mac_engines: kind is splash, llama_cpp, ollama, lm_studio or address. address: where the owner
-- said that it is or answers. listens: which program answered there when it was added. gone_at: it
-- was taken off the list. Its row stays, because its models and their chats name it.
CREATE TABLE mac_engines(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, name TEXT NOT NULL,
  address TEXT, listens TEXT, added_at INTEGER NOT NULL, gone_at INTEGER) STRICT;
INSERT INTO mac_engines(id, kind, name, added_at) VALUES(1, 'splash', 'Splash', 0);
-- folder or file: where its files are. hub: or the name that it has where such models are fetched
-- from. their_name: or what an engine that runs already calls it. helper: a second file that it
-- starts with. start: how it is started, as JSON. usual: how a new chat with it is set.
-- last_start_secs: how long its last start took.
CREATE TABLE mac_models(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, folder TEXT, hub TEXT,
  helper TEXT, start TEXT NOT NULL DEFAULT '{}', usual TEXT NOT NULL DEFAULT '{}', last_start_secs INTEGER,
  added_at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER,
  engine INTEGER NOT NULL DEFAULT 1 REFERENCES mac_engines, their_name TEXT, file TEXT) STRICT;
-- What they used, by day. what: chat, helper or crew. In no number of an account.
CREATE TABLE own_tokens(day TEXT NOT NULL, mac_model INTEGER NOT NULL REFERENCES mac_models,
  what TEXT NOT NULL, input INTEGER NOT NULL, output INTEGER NOT NULL,
  PRIMARY KEY(day, mac_model, what)) STRICT;
-- A chat is on an account (a program, and the number of the account or nothing for the usual
-- sign-in) or with a model of this Mac.
-- named: the owner gave it its name. Until then it is called by its first words.
-- their_id: what the program calls its own copy of the conversation.
-- copies: every program that ever had such a copy, as JSON. Another model can answer later, and
-- the copy of the one before stays where it is.
CREATE TABLE chats(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '',
  named INTEGER NOT NULL DEFAULT 0, program TEXT, account INTEGER, mac_model INTEGER REFERENCES mac_models,
  model TEXT NOT NULL, tuning TEXT NOT NULL DEFAULT '{}', instructions TEXT NOT NULL DEFAULT '',
  their_id TEXT, copies TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, used_at INTEGER NOT NULL, trashed_at INTEGER,
  emptied_at INTEGER,
  CHECK(emptied_at IS NOT NULL OR (program IS NULL) <> (mac_model IS NULL)),
  CHECK(account IS NULL OR program IS NOT NULL)) STRICT;
-- The list of chats, whichever was used last first. It is asked for after every message.
CREATE INDEX chats_by_use ON chats(used_at DESC, id DESC) WHERE trashed_at IS NULL;
-- What was said. said_by: owner, model or note. state: whole, waits, coming, stopped or failed.
-- failed: why. model: who answered. answers: the message that an answer is to. The words stand
-- last, so that the rest is read without them.
CREATE TABLE chat_said(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL REFERENCES chats,
  said_by TEXT NOT NULL, state TEXT NOT NULL, failed TEXT, model TEXT, answers INTEGER,
  at INTEGER NOT NULL, words TEXT NOT NULL DEFAULT '') STRICT;
CREATE INDEX chat_said_by_chat ON chat_said(chat_id, id);     -- the end of a chat, and backward from there
-- What a start looks for: the answers that were coming. The query asks with the same words.
CREATE INDEX chat_said_coming ON chat_said(id) WHERE state = 'coming';
CREATE TABLE chat_files(id INTEGER PRIMARY KEY AUTOINCREMENT, said_id INTEGER NOT NULL REFERENCES chat_said,
  name TEXT NOT NULL, sha TEXT NOT NULL, size INTEGER NOT NULL) STRICT;
CREATE INDEX chat_files_by_said ON chat_files(said_id);
CREATE INDEX chat_files_by_sha ON chat_files(sha);            -- whether a file is still needed
-- How a new chat with a model on an account is set. For one of this Mac that is in mac_models.
CREATE TABLE tuning_usual(program TEXT NOT NULL, model TEXT NOT NULL, tuning TEXT NOT NULL,
  updated_at INTEGER NOT NULL, PRIMARY KEY(program, model)) STRICT;
-- What chats are found by. A table of its own, because `search` is what agents ask, and nothing
-- that an agent can start ever names this one. One row for each message, and one for a chat's name.
CREATE VIRTUAL TABLE search_chats USING fts5(chat UNINDEXED, words, tokenize = 'porter unicode61');
-- Who put each thing in the trash, now with chats. Whichever table file comes last has to name
-- every kind, because `trash_list.rs` asks with the same list.
DROP INDEX trashings;
CREATE INDEX trashings ON events(kind) WHERE kind IN ('attachment.trash', 'brain.trash', 'chat.trash',
  'comment.trash', 'issue.trash', 'label.trash', 'link.trash', 'project.trash', 'team.trash');

-- An upload is proof for its sender even if somebody attaches the same bytes
-- to a chat while the sender is still writing the issue.
CREATE TABLE file_senders(sha TEXT NOT NULL, sender TEXT NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY(sha, sender)) STRICT;
CREATE INDEX sent_at ON file_senders(at);
