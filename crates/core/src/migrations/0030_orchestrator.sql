
-- A project keeps its conversation when the role changes. Ordinary chats have neither column.
ALTER TABLE chats ADD COLUMN lead_project INTEGER REFERENCES projects;
ALTER TABLE chats ADD COLUMN lead_crew INTEGER REFERENCES crew;
CREATE INDEX chats_of_lead ON chats(lead_project, lead_crew, id DESC) WHERE trashed_at IS NULL;

-- These settings go with one project's choice of orchestrator, never with the crew member.
ALTER TABLE project_roles ADD COLUMN face TEXT;
ALTER TABLE project_roles ADD COLUMN model TEXT;
ALTER TABLE project_roles ADD COLUMN tuning TEXT NOT NULL DEFAULT '{}';

-- An answer can leave one proposal. It goes with the answer when the owner
-- empties the trash. A decision stays made even after its effects are undone.
CREATE TABLE chat_offers(
    answer INTEGER PRIMARY KEY REFERENCES chat_said ON DELETE CASCADE,
    chat_id INTEGER NOT NULL REFERENCES chats,
    offered_at INTEGER NOT NULL,
    proposal TEXT NOT NULL,
    issue_id INTEGER REFERENCES issues,
    issue_event INTEGER,
    choice_event INTEGER REFERENCES events,
    state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open', 'taken', 'left', 'over')),
    taken TEXT,
    CHECK((state = 'taken') = (taken IS NOT NULL))
) STRICT;
CREATE INDEX chat_offers_by_chat ON chat_offers(chat_id, answer);
CREATE INDEX chat_offers_open ON chat_offers(issue_id) WHERE state = 'open';

-- Questions in this conversation stay private. The answer is an ordinary owner
-- message in the same chat. Both go with the chat when its trash is emptied.
-- Imported notes stay outside text on retries and when a different model reads the chat.
ALTER TABLE chat_said ADD COLUMN plan_notes INTEGER NOT NULL DEFAULT 0 CHECK(plan_notes IN (0, 1));
ALTER TABLE chat_said ADD COLUMN plan_question TEXT;
ALTER TABLE chat_said ADD COLUMN plan_reply INTEGER REFERENCES chat_said;
