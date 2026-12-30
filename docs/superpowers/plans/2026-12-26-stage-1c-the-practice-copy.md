# Stage 1c: "Practice", with a copy from Linear. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A complete copy of chosen Linear teams in a database of its own, with a report that shows on both sides what is there and what is missing.

**Architecture:** Two steps that know nothing of each other. *Fetching* saves every record that Linear returns, whole and unchanged. *Translating* turns those records into Nonlinear's own, without the internet. So a mistake in translating never means fetching again, and what Nonlinear can't show yet is still there when a later stage can. The copy is served and shown with the "second folder" of stage 1b.

**Tech Stack:** Rust, ureq with the Mac's own TLS, the Mac's Keychain through `Safe` (`crates/server/src/safe.rs`), Linear's GraphQL API. The window as in 1b.

**Held against the code and Linear's public pages on 2026-12-26, in the evening.** What is said about Linear here was read, not tried: nobody has signed in or sent a request. The sources are at the end.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.9, 2.12 (1c), 2.14 and 2.15. Read it with this plan, and `docs/superpowers/plans/2026-12-26-stage-1b-the-window.md`, whose Tasks 3, 4, 14 and 17 it builds on.

**In plain words, for the owner:** you make a key in Linear that can only read, paste it into Nonlinear, and choose a team. Nonlinear copies everything into a separate practice board with its own colored bar. Your agents can look at it but can't touch it, unless you let them, and Linear itself is never changed. At the end you get a report: how many issues, comments and files are in Linear, how many arrived, and anything that is missing. Every trial run is a rehearsal for the day you really move.

## Decided by the owner

Linear's terms, section 2.2(g), read on 2026-12-26 at `linear.app/terms`, say that a customer won't use the service to build or support products that compete with it. The owner was shown this and decided on 2026-12-26 to go on: Nonlinear is a thing of its own, has much that Linear doesn't have, and isn't sold. No lawyer was asked, and the clause doesn't mention selling. Should Linear ever object, only this plan and the move of an existing project depend on it: its own export (a CSV file, by its page without comments, history and files) is the other way.

What keeps to that: only the owner's own data is copied, with the owner's own key, which can only read. Features are built from public help pages and our own drawings, never from Linear's app, artwork or text.

## Global Constraints

Those of 1b, and:

- **Nothing is ever written to Linear.** Every request is a `query`. A test looks through every request that the program can make, and refuses any other kind.
- **The key** is typed by the owner into the Mac's own window for a secret (`Desk::ask_secret`), goes into the Mac's Keychain and nowhere else: not into a log, a file, the database, a preference or a message. No agent ever sees it, and no agent asks for it.
- **The copy is never mixed with the real work.** Its own folder, its own database, its own port, its own window and bar.
- **No real data in the repository:** not in tests, notes, pull requests or pictures. Tests use invented records. Notes give numbers only.
- **What can't be shown is kept,** whole, and named in the report. Nothing is dropped without a line.
- **Limits,** as Linear's pages have them on 2026-12-26: 2,500 requests and 3,000,000 points an hour for one person, 10,000 points for one query, pages of 50, at most 250. The Business plan has twice that by the hour, Enterprise five times. **All keys of one person share it,** so a copy also takes from what the owner's other programs ask Linear for, and they take from the copy.
- **What a query costs:** 0.1 for each property, 1 for each object, and a list counts its `first` times, or 50 times if it has none. So every list in a query says its `first`.
- **TLS comes from the Mac:** ureq's feature `native-tls-no-default`, with `TlsProvider::NativeTls` and `RootCerts::PlatformVerifier` set on the agent, and ureq pinned to `=3.6.0`, because ureq calls that feature unstable. Its usual `rustls` brings `webpki-roots` under CDLA-Permissive-2.0, which `deny.toml` doesn't allow. The plan of stage 2 chose the same. Cargo gives a feature to everything that is built together, so the server and the app get it too. Only an agent that is told to use TLS does, and those that talk to this Mac aren't. `non` stays without: a test looks at `cargo tree -p nonlinear-non -e features`.
- **The Keychain** is reached through `Safe` in `crates/server/src/safe.rs`, as for every other key. `crates/linear/src/key.rs` still has a way of its own, `Keychain`, with `keyring-core` `1.1` and `apple-native-keyring-store` `1.0`. No program ever used it, so no key was saved by it and none has to be moved. Task 4 takes it out, with both packages.
- For tests only: `graphql-parser` `0.4` (MIT or Apache-2.0), so that the made-up Linear reads a query and doesn't guess.

## Review Focus

1. **The internet goes away in the middle.** It goes on where it stopped, and nothing is there twice. Pinned in Task 2.
2. **An issue with more history, links or relations than fit into one answer** (Linear nests lists inside lists). All of them arrive. Pinned in Task 2.
3. **Somebody works in Linear during the copy.** The report says what changed meanwhile, and doesn't call it missing. Pinned in Task 6.
4. **Text that means something only in Linear:** mentions, links to its issues, pictures that need a key to load. They work in the copy, or say what they were. Pinned in Task 4.
5. **Two people, or a person and an agent, with the same name.** Nobody's words are given to somebody else. Pinned in Task 4.

## Decisions made in this plan

- **Raw first.** Every record is kept as the JSON that came, in the table `import_raw` in the same database as its translation, under the source `linear`, also on the day of the real move. Each page that is kept is one change with one event, `import.page`, with the kind and the number of records in it and nothing else. Cycles, milestones, documents, initiatives, templates, views and customers aren't shown before their stage, but they are there.
- **People stay people.** The import never adds crew and never guesses. The owner says "this person is me" and, if they want, "this one is agent X". Everybody else stays a name on what they wrote. In Linear an author is a user, somebody outside (`ExternalUser`), a program (`ActorBot`), or nobody any more, if the account was deleted. A program often has no number, so it goes by its kind and name.
- **A new practice copy knows the crew.** Its database starts empty, so before the first page is fetched it gets the crew's names, families and portraits, the owner's name and the look of the window from the board that it was started from. No claims, no work, no keys.
- **A project can have several teams, here and there.** It stays one project. The first copied team that it names leads it (`projects.team_id`), and the others stand in `project_teams`, which the core makes before the last task of 1b. An issue may be in a project of any of its teams, and in no other one. If that table isn't there yet when this is built, Task 3 makes it: the table, and `in_this_team` in `crates/core/src/projects.rs`, which today knows only the team that leads.
- **Whose text is outside text?** What the owner's own Linear account wrote isn't, if no program wrote it for them (`botActor`, `externalUser`) and, for a description, if nobody else changed it since (`descriptionUpdatedBy` in its history). Everything else is, and agents see it marked, as the design asks for imported text.
- **Statuses go by Linear's type,** which is one of seven: `triage`, `backlog`, `unstarted` → `todo`, `started` → `progress`, `completed` → `done`, `canceled`, `duplicate`. If a team has several of type `started`, the owner says which one is `review` and which is `needs_check`. The names stay the team's own. A kind that the team doesn't have gets our usual status, with a number behind its name if that is taken: names are there once in a team.
- **Label groups for type and area:** the owner picks them. A group named "Type" or "Area" is suggested.
- **Linear's history becomes lines to read,** not events of our own: they can't be undone and no rule goes by them.
- **An "attachment" in Linear is a link.** Links get a small table of their own and show on the issue page. Real files are in the texts, at `uploads.linear.app`. They are fetched and become Nonlinear's files.
- **Archived issues come too, and Linear's trash doesn't,** but it is counted. What is in Linear's trash is archived as well, and says `trashed: true`. Linear keeps it for 30 days. Its numbers count for the next number, because Linear may still bring such an issue back.
- **At first agents look with `non --practice`.** It reads and changes nothing, whoever they are. It goes with the key that can only look, whoever types it, and the copy makes no keys for the crew at all. So `list`, `areas`, `view`, `comments`, `search` and `brief` work in it. `next` and `mine` don't: they are for an agent on shift, and nobody can sign on there. The server refuses everybody but its own window as well. `non` sends no name along: an agent's name usually comes from its environment, and the copy knows no such key.
- **"Agents may work in it, too": No** / Yes, in the settings of the practice copy, always in sight: "What they do there is gone when you copy again, and one may take it for the real board." With "Yes" the copy makes keys for the crew, `non --practice` also changes things and signs on there, and every answer begins with "Practice". It is chosen again after each new copy, and "No" ends the keys at once.
- **Where it is:** a folder beside the data folder, with its name and " Practice" behind it, so `Nonlinear Practice` beside `Nonlinear`. One function in `crates/wire` says where, for the app and for `non`.
- **Running it again starts from nothing,** in a folder " Practice, unfinished" beside it. The one before stays until the new one is complete, and goes to the Mac's trash after a yes. The swap closes the old one's server first: a server whose folder moves ends by itself and says that something is wrong.
- **It makes no backups of its own and never asks for a second backup folder.** It can always be made anew.
- **The key for a trial never goes into the Keychain.** An item that the command `security` made can be read by that command again, and so by every agent on this Mac, unless its rights are set otherwise. The trial asks for the key in the owner's own Terminal, without showing it, and forgets it when it ends.

## File Structure

```
crates/linear/src/             everything that knows Linear; nothing else does
  key.rs                        `Secret` and `Keys`, which the server hands in; one in memory for tests
  ask.rs                        one request: limits, waiting, trying again
  queries/*.graphql             one file for each kind of record
  fetch.rs                      all pages of everything, into import_raw
  files.rs                      files behind links to uploads.linear.app
  translate.rs people.rs text.rs   raw records into Nonlinear's own
  report.rs                     both sides, counted
  stand_in/                     the made-up Linear, only with the feature `testing`
crates/core/src/{imported,links}.rs, and the tables: see Task 3
crates/wire/src/practice.rs    where the copy is, and what the window and the server say about it
crates/server/src/practice.rs  starting, following and stopping a copy
web/src/screens/practice/      the steps, the progress and the report
docs/notes/linear-trial.md, docs/notes/stage-1c-results.md
```

## What can run side by side

```
drawings (7, Step 1) ────────────────────────────────┐
1 trial (owner) ···· corrects 2, 4 and 6             │
2 fetching ─────────────┬──────────── 6 report ──────┤
3 tables ── 4 translating ┘                          ├─▶ 7 the window ─▶ the first real run (owner)
3 tables ── 5 the copy's own place ──────────────────┘
```

- **At once:** 2 and the drawings of 7. 2 needs nothing but `main`, because the made-up Linear answers as the documentation says. The trial needs ten minutes of the owner, and only corrects numbers and the few things that the documentation leaves open. So nobody waits for it, but **the first real run does.**
- **3 waits for 1b's Task 5** (undo and trash, branch `window-undo`), which changes the same tables and empties the trash, **and for whoever has `0001_init.sql` open.**
- 4 after 3. It needs the kinds of 2, which 2 commits first. 6 after 2 and 4.
- **5 waits for step 4 of 4** (the key, which itself waits for nothing) **and for the server's part of 1b's Task 17** (`look.rs`, which nobody has begun). What `non` does and who may do what can be built before that.
- **7 waits for 1b's Task 8** (the store and the frame of the window) and for 5 and 6.
- 1c doesn't depend on stages 2 to 4. Stage 3's Task 11, the real move, takes `fetch`, `translate`, `compare`, `Store::import` and `Choices` from here: their names stay.

---

### Task 1: A trial with the real API

**Files:** Create: `docs/notes/linear-trial.md`. The trial's code stays in the scratch folder.

- [x] **Step 1: Read this plan against the code as it is by then,** and correct it. Done on 2026-12-26. Whoever builds later than that looks again at what 1b changed since.
- [ ] **Step 2: Write the trial** as one small program that asks for the key in the Terminal without showing it, holds it in memory only, sends queries, and writes a file with numbers and yes or no. No names, no texts, no addresses of files. It is tried against the made-up Linear of Task 2 first. An agent reads the program line by line before the owner starts it.
- [ ] **Step 3 (owner):** In Linear, under Settings > Account > Security & Access, make a personal API key with the permission `Read` only, for one team. Start the trial in your own Terminal and paste the key when it asks. Take the key away in Linear afterward.
- [ ] **Step 4: Find out,** and write down without names or contents:

| Question | What the documentation says | If not |
|---|---|---|
| Is a key with `Read` refused for a mutation? | A key can be limited to `Read`. What a refusal looks like isn't said. **It isn't tried by sending one:** nothing is ever written to Linear | The rule in our own code stays the only guard that we know works; say so |
| Which lists can a key for one team read: `projects`, `users`, `documents`, `initiatives`, `customViews`, `templates`, `customers`? | Only that a key can be limited to teams | A refused list is a line in the report, "this key can't see …", never an empty one |
| Do trashed issues come with `includeArchived: true`? | They are archived, and `trashed` says so | Say in the report that they can't be counted |
| Does `comments` for a team also bring the comments of archived issues, and replies? | Not said | Take them through `Issue.comments`, which brings replies |
| Can this key fetch a file from `uploads.linear.app`, without `Bearer`? Does the answer lead on to another address? | The same header as for the API, so without `Bearer` for a personal key. Whether it leads on isn't said | Follow one step, without the key, to an `https` address only; else list the files as missing |
| What do the queries of Task 2 cost (`X-Complexity`)? | The rule, not the sums | Smaller pages |
| Does a page hold when records change while going through? | "Newest first", and what a marker is, but not what happens then | The second count compares IDs anyway (Task 6) |
| How many issues have more than 15 entries of history, 10 relations or 10 links? | It can't say | Each of them costs one more request, so for some teams 2,500 requests are the limit, not the points: other sizes of pages |
| What does the error say when a query costs too much? | "Your query will always get rejected", without a code | Halve the page after any refusal that isn't about the key or the limit |
| How long are the longest description, comment and history? | Not said | Limits of the core, raised for imports only |
| How long is the team's key? | Not said. Ours takes 1 to 7 letters or digits and starts with a letter | The owner picks another prefix, and the old IDs become aliases |

Whether the Keychain asks again after the app was built anew is tried in Task 5, with the app for tests and an invented key.

- [ ] **Step 5: Commit the notes.** `git commit -m "docs: record what Linear's API does with a read-only key"`

---

### Task 2: Fetching

**Files:**
- Create: `crates/linear/src/{key,ask,fetch,files}.rs`, `crates/linear/src/queries/`
- Test: `crates/linear/tests/{ask,fetch}.rs`, with a stand-in for Linear that answers from invented records

**Interfaces — Produces:**

```rust
pub enum Kind { Team, State, Label, User, ExternalUser, Project, ProjectStatus, ProjectLabel, Milestone, Cycle, Issue, Relation, Comment,
                Link, History, Document, ProjectUpdate, Initiative, InitiativeProject, Template, View, Customer, CustomerNeed, ProjectLink, ProjectRelation, InitiativeUpdate, InitiativeLabel }   // reactions come inside of what they are on
pub trait Raw: RawRead { fn keep(&self, page: &Page) -> Result<(), Error>;      // records and how far it has come, in one change: all or nothing
                fn marks(&self) -> Result<BTreeMap<(Kind, String), Mark>, Error>; }      // by kind and by what it is `of`
pub struct Page { pub kind: Kind, pub of: Option<String>, pub records: Vec<(String, Value)>, pub cursor: Option<String>, pub done: bool }  // See Page::of in kinds.rs for the owner of each marker.
pub struct Linear { /* key, addresses, clock */ }
impl Linear {
    pub fn who(&self, stop: &Stop) -> Result<Who, Error>;                       // the account's name and the teams this key can see
    pub fn fetch(&self, teams: &[String], raw: &dyn Raw, tell: &dyn Fn(Progress), stop: &Stop) -> Result<Fetched, Error>;
    pub fn file(&self, url: &str, to: &mut dyn Write, stop: &Stop) -> Result<u64, Error>;
}
```

- [ ] **Step 1: Write the failing tests:**

```rust
nothing_but_queries_is_ever_sent()                  // every file in queries/ parsed, and every request of a whole run
every_page_is_followed_by_its_marker()              // 1, 250, 251 and 1,000 records; never by a count
archived_records_are_asked_for()                    // for each kind that has the argument; and people whose account is off (`includeDisabled`)
an_issue_with_300_of_everything_has_300()           // history, relations both ways, links, comments: more than one nested page
a_break_goes_on_where_it_stopped()                  // the stand-in dies at 30 random moments: at the end the same as without
a_limit_is_waited_for()                             // 429 with Retry-After in seconds; RATELIMITED with another status; no time given: X-RateLimit-…-Reset, else a minute
every_list_says_how_many()                          // `first` on each, and no query of ours costs more than 8,000 by the documented rule
a_query_that_is_too_big_is_halved()                 // the made-up Linear refuses above 10,000: half the page, down to 5
an_answer_that_is_half_an_error_isnt_kept()         // GraphQL can send data and errors together
the_key_goes_to_linear_and_nowhere_else()           // no redirect, no proxy, two addresses only: api.linear.app, uploads.linear.app, https, by the host of the parsed address
the_key_is_in_no_log_and_no_error()
a_key_that_was_taken_away_says_so()                 // and a key for another team
stopping_stops_within_two_seconds()
```

- [ ] **Step 2: Run them.** `cargo test -p nonlinear-linear`. Expected: they don't compile.
- [ ] **Step 3: Implement.** One request at a time. The queries were written out on 2026-12-26 and held against Linear's public schema: each field is there. Their sums by the documented rule, to be corrected by `X-Complexity`:

| Query | Page | Points |
|---|---|---|
| Issues with what hangs on them: `relations(first: 10)`, `inverseRelations(first: 10)`, `attachments(first: 10)`; labels as `labelIds`, reactions as `reactionData` | 44 | 7,917 |
| History, which has no list of its own: `issues { id history(first: 15) }` | 32 | 7,227 |
| Comments: `comments(filter: { issue: { team: … } })`, with `parentId` and `issueId` | 250 | 2,177 |

A list that has more is followed for that issue alone, 100 at a time. 5,000 issues with 20,000 comments are about 320 requests and 2,000,000 points, before the longer lists, and counting them again (Task 6) is about 100 requests and 600,000 points. Together that is nearly all that Linear gives in an hour. So a big team can take longer than an hour, and the window says so before it starts. `attachments` has no filter for a team, and `issueRelations` has none at all, so both hang on the issue. `templates` comes whole, without pages. Answers come newest first, so what is made meanwhile should come before the first page and move none. That isn't promised anywhere: the trial looks, and Task 6 counts by IDs. The key is sent as `Authorization: <key>`, without `Bearer`. An address other than Linear's own can only be given with the feature `testing`, which no finished app has.
- [ ] **Step 4: Run the tests.** Expected: 13 passed.
- [ ] **Step 5: Commit.** `git commit -m "linear: fetch every record of a team, whole"`

---

### Task 3: Tables for what is imported

**Files:** Create: `crates/core/src/{imported,links}.rs`. Modify: the tables, `projects.rs` (`in_this_team`, unless 1b has done it), `views.rs`, `history.rs`, `changes.rs`, `brief_parts.rs`, `search.rs`, and what 1b's Task 5 brings: `emptying.rs`, `trash_list.rs`, `undo_rules.rs`. Test: `crates/core/tests/imported.rs`

**Where the tables go:** the first lines of `0001_init.sql` decide. While they say that nothing is released yet, the tables go into that file, and only one open task at a time may change it. Once 1b's Task 20 has closed it, they go into a new file with the next free number, and that is then the first real upgrade. The practice copy is always a new database, so for 1c itself both are the same.

```sql
CREATE TABLE import_raw(source TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, fetched_at INTEGER NOT NULL,
  PRIMARY KEY(source, kind, id)) STRICT;                      -- source: 'linear' here. 9e's other trackers and files use the same two tables
CREATE TABLE import_marks(source TEXT NOT NULL, kind TEXT NOT NULL, of TEXT NOT NULL DEFAULT '', cursor TEXT, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(source, kind, of)) STRICT;
CREATE TABLE imported_ids(source TEXT NOT NULL, kind TEXT NOT NULL, theirs TEXT NOT NULL, team_id INTEGER NOT NULL REFERENCES teams, ours INTEGER NOT NULL,
  PRIMARY KEY(source, kind, theirs, team_id)) STRICT;                 -- team_id: what is there once for each team, such as a label. A project of several teams has the one that leads
CREATE INDEX imported_from ON imported_ids(kind, ours);
CREATE TABLE imported_history(id INTEGER PRIMARY KEY, issue_id INTEGER NOT NULL REFERENCES issues, at INTEGER NOT NULL,
  who TEXT NOT NULL, what TEXT NOT NULL, before TEXT, after TEXT, outside INTEGER NOT NULL DEFAULT 1, source TEXT NOT NULL, theirs TEXT NOT NULL) STRICT;
CREATE INDEX imported_history_by_issue ON imported_history(issue_id);
CREATE UNIQUE INDEX imported_history_once ON imported_history(source, issue_id, theirs, what);
CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, theirs TEXT NOT NULL, name TEXT NOT NULL,
  UNIQUE(source, theirs)) STRICT;                              -- theirs: user:<id>, external:<id> or bot:<type>:<name>
CREATE TABLE links(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues, url TEXT NOT NULL, title TEXT NOT NULL,
  subtitle TEXT, author TEXT NOT NULL, outside INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, trashed_at INTEGER, emptied_at INTEGER) STRICT;
CREATE UNIQUE INDEX one_link ON links(issue_id, url) WHERE emptied_at IS NULL;
```

**Interfaces — Produces:** authors written as `person:<id>` beside `owner`, `system` and `crew:<id>`; `Store::add_link`, `Store::import(&self, ctx: &Ctx, batch: Batch) -> Result<Imported, CoreError>`, one change with one event `import.batch`; `Op::Links`, `Window: AddLink`.

- [ ] **Step 1: Write the failing tests:** an issue may be in a project of any of its teams and in no other one, also after the project has lost a team that has issues in it (they stay, and it is said); if it is a new file: a database from 1b with real shapes upgrades and says the same afterward; an issue that is emptied from the trash leaves no word of it in the raw record, the links or the imported history; nothing imported can be undone, and the history says so; a person's name shows wherever an author does, and is never taken for a crew member with that name; importing the same batch twice changes nothing; a record that has changed since is brought up to date, by its ID in Linear; importing one team into a database that holds others leaves those exactly as they were; a batch that breaks a rule is refused whole and names the record; imported history shows in the timeline at its own time and has no Undo; numbers: the next issue gets the highest number plus one, also counting archived ones; an old ID (`previousIdentifiers`) finds its issue; links can be added and trashed by hand; dates before 1970 and in the future are kept.
- [ ] **Step 2: Implement.** Import has limits of its own for sizes, from Task 1. It keeps the original times.
- [ ] **Step 3: Commit.** `git commit -m "core: keep what was imported and where it came from"`

---

### Task 4: Translating

**Files:** Create: `crates/linear/src/{translate,people,text}.rs`, `crates/server/src/linear_key.rs`. Modify: `crates/linear/src/{key,lib}.rs`, `Cargo.toml` and `crates/linear/Cargo.toml` (`keyring-core` and `apple-native-keyring-store` go, `zeroize` comes), `crates/server/Cargo.toml` (`nonlinear-linear`), `crates/core/src/store.rs` (the word). `crates/linear/tests/ask.rs` (it uses `Keychain::memory()`). Test: `crates/linear/tests/translate.rs` with invented records in `crates/linear/tests/records/`, `crates/server/tests/linear_key.rs`

**Interfaces — Produces:**

```rust
pub struct Choices { pub me: Option<PersonId>, pub crew: BTreeMap<PersonId, String>, pub started: BTreeMap<String, StatusKind>,
                     pub type_group: Option<String>, pub area_group: Option<String> }
pub fn suggest(raw: &dyn RawRead) -> Choices;                                  // what the window shows first
// PersonId: Linear's own number for a person, so two with one name can be two crew members. The window shows name and e-mail beside it.
// The value is the crew member's name: it is there once (1a), and our numbers differ between two databases.
pub fn translate(raw: &dyn RawRead, choices: &Choices, into: &Store, tell: &dyn Fn(Progress)) -> Result<Translated, Error>;
pub struct Translated { pub made: BTreeMap<Kind, u32>, pub kept_only: BTreeMap<Kind, u32>, pub odd: Vec<Odd> }  // Odd: what, where, why
```

| Linear | Nonlinear |
|---|---|
| identifier, number, `previousIdentifiers` | the same ID; old ones as `issue_aliases` |
| priority 0 to 4, estimate, due date, parent, sort order | the same |
| labels (`isGroup`, `parent`) and `groupType` of the group: `singleSelect`, or none, which means the same; `multiSelect` | labels, groups, pick one. A label for all teams stays one for every team (`team_id` empty). One of a parent team goes to each copied team that uses it |
| assignee | owner of the issue: the owner or a crew member the owner named. Anybody else is a line in the imported history, "assigned to …" |
| delegate (an agent) | the same; never a claim. Claims are made on the day of the real move |
| relations `blocks`, `related`, `duplicate`, and the old `similar` | blocks, related, duplicate, related. `issue` is the one that blocks, or the one that is a duplicate |
| comments, with threads (`parentId`) and `quotedText` | comments in order; a reply says whose words it answers; the thread's ID stays in the raw record |
| attachments | links |
| projects: name, description, content, lead, `startDate`, `targetDate`, `status.type`, priority, labels | project: name, goal, lead, dates, state, priority, labels, and all its copied teams, once. `backlog` and `planned` are `planned`, the others have our names. Only a crew member can be the lead here; anybody else is named in `odd`. "How to work here" stays empty. The long text is kept only, until stage 7 has pages |
| files in texts | files on the issue, and the link in the text points to them |

- [ ] **Step 1: Write the failing tests:** one for each row of the table; and:

```rust
translating_twice_gives_the_same_database()          // byte for byte, apart from times of our own
a_project_of_two_teams_is_one_project()              // with both teams and the issues of both; a new run finds it again; copied for one team alone it has that one, and the report names the other
a_status_name_that_we_use_too_is_there_once()        // Linear's "Done" and ours
a_title_that_we_wouldnt_take_is_made_one()           // line breaks, tabs, hidden characters: out, and in `odd`; the raw record has it as it was
an_agent_behind_the_owners_account_is_outside()      // botActor, and a description that somebody else changed
a_child_before_its_parent_and_a_circle_of_parents()  // the first works, the second is in `odd`
a_relation_to_an_issue_of_another_team_is_a_link()   // with its ID and title, and in `odd`
a_mention_is_the_name_and_an_issue_link_is_ours()    // also a link to an issue that wasn't copied
a_picture_in_a_text_is_shown_and_one_that_is_gone_says_so()
two_people_with_one_name_stay_two()                  // each given to another crew member, and each one's issues and comments with them
a_field_that_linear_added_since_is_in_odd()          // unknown keys are named once for each kind
no_text_is_changed_but_links_and_mentions()          // proptest: everything else is there letter for letter
```

- [ ] **Step 2: Implement.** In the order teams, statuses, labels, people, projects, issues, parents, relations, comments, links, history, files. In batches of 200.
- [ ] **Step 3: Commit.** `git commit -m "linear: turn what was fetched into issues of our own"`
- [ ] **Step 4: The key for Linear goes to the place for keys,** in a pull request of its own. It waits for nothing of this task, and Task 5 needs it. `Keychain` in `key.rs` goes, with its two packages. The server gives `crates/linear` its `Keys` over the one `Safe` that it made with `safe_for`. `Secret` in `key.rs` overwrites what it holds. **The name of the item** is made as `safe.rs` says: a random word, `key.` and 16 hex letters, which `settings` keeps under `linear.key`, beside `safe.word`, the word of the database that `Safe` puts in front by itself. It is saved without a line in the history, as that one is. Both are those of the everyday database, never of the practice copy: a new run replaces the copy, and a `Safe` for the copy would only be in memory. **Tests first,** with `InMemory`: `the_key_is_saved_read_and_forgotten_through_safe`; `its_name_says_nothing_and_stays_after_a_start`; `a_new_run_of_the_copy_keeps_the_key`; `crates_linear_knows_no_keychain` (its source and `cargo tree -p nonlinear-linear`). **Commit.** `git commit -m "server, linear: keep the key for Linear where all keys are"`

---

### Task 5: The copy's own place

**Files:** Create: `crates/server/src/practice.rs`, `crates/wire/src/practice.rs`. Modify: `crates/server/src/{look,call,window,keyring,jobs,desk}.rs`, `crates/app/src/desk.rs`, `crates/non/src/{args,client}.rs`, `help.txt`. Test: `crates/server/tests/practice.rs`, `crates/non/tests/practice.rs`

**What is there already:** `CopyKind::Practice { since }` in `crates/wire/src/rows.rs`. It gets no owner's key (`keyring.rs`). Everything else still treats it like the everyday board: agents get keys that can change things, and it makes backups each hour.

**There is one "Practice",** in this window and this database, and what it is filled with is a choice: a copy from Linear, or made-up issues (stage 13, Task 11). Filling it anew asks first, because what was tried out in it is gone then. The bar on top says "Practice" and which of the two it is.

**Interfaces — Produces:** `wire::practice_folder(data: &Path) -> PathBuf`, with `CopyKind::Practice { since, filled: PracticeFrom }` and `enum PracticeFrom { Linear, MadeUp }`; `WindowOp::{AskLinearKey, LinearKey, ForgetLinearKey, PracticeLook, PracticeStart { teams }, PracticeChoose(Choices), PracticeProgress, PracticeStop, PracticeOpen, PracticeThrowAway}`: the choices can only be made once the raw records are there, so the copy waits for them in between; `Desk::put_in_trash(&self, path: &Path) -> Result<(), String>`; `non --practice <reading command>`. No call takes the key: `AskLinearKey` opens `Desk::ask_secret`, which is written down in Task 5 of the [plan for API keys](2026-12-27-api-keys-and-cloud-agents.md). This task needs it first, so it is made here, as it is written there: the Mac's own window with its field for passwords, and `Secret`, which can't be printed.

- [ ] **Step 1: Write the failing tests:** the owner can try things in it, and agents can't change anything at first, whatever key they have; with "Agents may work in it, too" they can, each under its own name and only in the copy, and not a second after it says "No"; `non --practice claim` exits 1 with "This is the practice copy. Work on the real board: leave out --practice."; both run at once and never mix (the same issue ID in both, changed in one); a new run leaves the old copy usable until it is complete; closing the app during a run and opening it again goes on; the real folder's backups don't hold the copy; a full disk stops the run with its words, and the copy so far stays; the Mac's window for the key gives its text to the Keychain only (look for it in files, logs, database, preferences and every answer, also after a call that can't be read); a build for tests can't reach the everyday key in the Keychain; the copy's own window can't start another copy; it makes no backup by itself and asks for no second folder.
- [ ] **Step 2: Implement** with `look::open` from 1b.
- [ ] **Step 3: Commit.** `git commit -m "server, non: give the practice copy a place of its own"`

---

### Task 6: The report

**Files:** Create: `crates/linear/src/report.rs`, `crates/linear/tests/report.rs`

**Interfaces — Produces:** `report::compare(&Linear, raw, &Store) -> Result<Report, Error>`; `Report { lines: Vec<Line { kind, linear, fetched, here, kept_only }>, missing: Vec<Missing { kind, id, name, why }>, changed_meanwhile: Vec<String>, odd: Vec<Odd>, files: (u32, u64), took: Duration }`; as Markdown too.

- [ ] **Step 1: Write the failing tests:** Linear's side is counted anew after the copy, by going through IDs only, and never taken from what was fetched; comments are counted on another way than they were fetched, through `Issue.comments` (130 issues with 50 each are 7,451 points; whoever has more is followed), so that a list that leaves some out is found; for issues it is also compared with `Team.issueCount(includeArchived: true)`; one comment taken out of the raw store is found and named; one that was made in Linear during the run is in `changed_meanwhile`; one that Nonlinear refused is in `missing` with its reason; the trash is counted apart; a kind that isn't shown yet has its number under "kept"; two runs without a change give the same report.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Commit.** `git commit -m "linear: count both sides and name what is missing"`

---

### Task 7: The window, and the first real run

**Files:** Create: `web/src/screens/practice/`, `web/tests/practice.spec.ts`, `docs/notes/stage-1c-results.md`

**The walk `linear`,** in the form of [stage 2](2026-12-26-stage-2-the-phone.md)'s Task 10b, chapter `OldThings`. If that part isn't there yet, the page shows the same steps as one plain list, and `walk_of` says `Owed("1c")`. `Connection` gets `Tracker(TrackerKind)` with Linear; stage 3 adds GitHub's issues, and 9e the others.

| Step | Looked at by | Most likely goes wrong, and what to try first |
|---|---|---|
| 1. Make a key at Linear: Settings, Account, Security & Access. Only the right to read | You say so | Personal keys are turned off in this workspace. Whoever runs it can allow them |
| 2. "Paste the key…" opens the Mac's own window for it | Linear says whose it is and which workspace it opens. Nonlinear only ever reads with it. It never tries a change | Linear doesn't accept the key. Copy the whole key again or make a new read-only key |
| 3. Choose the teams | The list has them, with how many issues each has | A team is missing, because the key was made for some teams only. Make one for all, or choose it there |
| 4. Say who is who, and what statuses mean | The choices, filled in with a suggestion | |
| 5. Nothing to do: the copy, then both sides are counted | The report | The hour's allowance at Linear is used up. It goes on by itself, and the page says when |

**Taking it away** ("Forget the key") takes the key out of the Keychain. The practice copy stays until it is thrown away, and at Linear the key stays until it is removed there, with the button to that page.

- [ ] **Step 1: Draw it,** and get the owner's yes. Drawn and approved is only the bar (`BarPractice`). Not drawn: where it is found in Preferences or the menu, the key, the teams, the choices with suggestions, progress with what is happening and how long it may take, the report, "Compare 20", "Run again".
- [ ] **Step 2: Write the failing browser tests** against the stand-in: the whole way with the keyboard; the page has no field for the key and never gets back what was typed, and "Forget the key" takes it out of the Keychain; a run that is interrupted; running again warns that whatever was tried out will be lost; **Compare 20** picks 20 issues by chance, shows each in the copy with a link that opens it in Linear in the browser, and keeps "Right" or "Wrong" with a note.
- [ ] **Step 3: Implement.**
- [ ] **Step 4 (owner): The first real run,** one team. An agent may read the counts in the report. It doesn't copy issue texts into the repository, a pull request or a message.
- [ ] **Step 5 (owner): Compare 20.** Each "Wrong" becomes an issue, is fixed in the translation, and the translation runs again from the raw records, without asking Linear.
- [ ] **Step 6: Try one agent** with `non --practice list` and `brief` on it: is a brief from imported text any good? What would have to be tidied before the real move?
- [ ] **Step 7: Write the results,** numbers only: equal counts for each kind, how long it took, how many requests, what is kept only, what was wrong.
- [ ] **Step 8: Commit.** `git commit -m "web, docs: add the practice copy and what the first run showed"`

**It works when** the report shows equal numbers for each kind in the chosen team, or names every difference, and 20 issues picked by chance match by eye.

---

## What this plan leaves for later

The real move, for each team, after stage 3: pausing claims, copying once more into the real database with this same code, turning running work into claims, open questions, and the old command. Showing cycles, milestones, documents and the rest, which stage 7 and 9 read from `import_raw` without asking Linear again. Importers for other trackers (9e), which use the same tables, with a `Raw` and a translation of their own.

## Sources

Linear's public pages, read on 2026-12-26 without signing in: `linear.app/developers/` with `graphql`, `rate-limiting`, `pagination`, `filtering`, `file-storage-authentication`, `oauth-2-0-authentication` and `deprecations`; `linear.app/docs/` with `api-and-webhooks`, `security-and-access`, `delete-archive-issues`, `exporting-data`, `sub-teams`; `linear.app/terms`; and the public schema, `packages/sdk/src/schema.graphql` in `github.com/linear/linear`, which says for each field what it means. Linear's API has no versions: whoever builds reads them again. Packages: `docs.rs` and `crates.io` for `ureq`, `keyring`, `keyring-core`, `apple-native-keyring-store` and `graphql-parser`, the same day.
