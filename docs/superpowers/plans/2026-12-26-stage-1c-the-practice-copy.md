# Stage 1c: the practice copy from Linear Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A complete copy of chosen Linear teams in a database of its own, with a report that shows on both sides what is there and what is missing.

**Architecture:** Two steps that know nothing of each other. *Fetching* saves every record that Linear returns, whole and unchanged. *Translating* turns those records into Nonlinear's own, without the internet. So a mistake in translating never means fetching again, and what Nonlinear can't show yet is still there when a later stage can. The copy is served and shown with the "second folder" of stage 1b.

**Tech Stack:** Rust, ureq with rustls, keyring, Linear's GraphQL API. The window as in 1b.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 2.9, 2.12 (1c), 2.14 and 2.15. Read it with this plan, and `docs/superpowers/plans/2026-12-26-stage-1b-the-window.md`, whose Tasks 3, 4, 14 and 17 it builds on.

**In plain words, for the owner:** you make a key in Linear that can only read, paste it into Nonlinear, and choose a team. Nonlinear copies everything into a separate practice board with its own colored bar. Your agents can look at it but can't touch it, and Linear itself is never changed. At the end you get a report: how many issues, comments and files are in Linear, how many arrived, and anything that is missing. Every practice run is a rehearsal for the day you really move.

## Decided by the owner

Linear's terms, section 2.2(g), read on 2026-12-26 at `linear.app/terms`, say that a customer won't "use or access the Service to build or support … products or services competitive to the Service". The owner was shown this and decided on 2026-12-26 to go on: Nonlinear is a thing of its own, has much that Linear doesn't have, and isn't sold. No lawyer was asked, and the clause doesn't mention selling. Should Linear ever object, only this plan and the move of an existing project depend on it: its own export (a CSV file, by its page without comments, history and files) is the other way.

What keeps to that: only the owner's own data is copied, with the owner's own key, which can only read. Features are built from public help pages and our own drawings, never from Linear's app, artwork or text.

## Global Constraints

Those of 1b, and:

- **Nothing is ever written to Linear.** Every request is a `query`. A test looks through every request that the program can make, and refuses any other kind.
- **The key** is typed into the app's window by the owner, goes into the Mac's Keychain and nowhere else: not into a log, a file, the database, a preference or a message. No agent ever sees it, and no agent asks for it.
- **The copy is never mixed with the real work.** Its own folder, its own database, its own port, its own window and bar.
- **No real data in the repository:** not in tests, notes, pull requests or pictures. Tests use invented records. Notes give numbers only.
- **What can't be shown is kept,** whole, and named in the report. Nothing is dropped without a line.
- Limits as Linear's pages had them on 2026-12-25: 2,500 requests and 3,000,000 points an hour for one person, 10,000 points for one query, pages of 50, at most 250. Read `linear.app/developers/rate-limiting` and `/pagination` again before building.
- New pinned versions: keyring `4.2` (MIT or Apache-2.0). ureq gets the feature `rustls` for this crate only.

## Review Focus

1. **The internet goes away in the middle.** It goes on where it stopped, and nothing is there twice. Pinned in Task 2.
2. **An issue with more comments than fit into one answer** (Linear nests lists inside lists). All of them arrive. Pinned in Task 2.
3. **Somebody works in Linear during the copy.** The report says what changed meanwhile, and doesn't call it missing. Pinned in Task 6.
4. **Text that means something only in Linear:** mentions, links to its issues, pictures that need a key to load. They work in the copy, or say what they were. Pinned in Task 4.
5. **Two people, or a person and an agent, with the same name.** Nobody's words are given to somebody else. Pinned in Task 4.

## Decisions made in this plan

- **Raw first.** Every record is kept as the JSON that came, in a table `linear_raw` of the same database that it is translated into, also on the day of the real move. Cycles, milestones, documents, initiatives, templates, views and customers aren't shown before their stage, but they are there.
- **People stay people.** The import never adds crew and never guesses. The owner says "this person is me" and, if they want, "this one is agent X". Everybody else stays a name on what they wrote.
- **Whose text is outside text?** What the owner's own Linear account wrote isn't. Everything else is, and agents see it marked, as the design asks for imported text.
- **Statuses go by Linear's type,** which is fixed: `triage`, `backlog`, `unstarted` → To do, `started` → In progress, `completed` → Done, `canceled`, `duplicate`. If a team has several of type `started`, the owner says which one is In review and which is Needs a check. The names stay the team's own.
- **Label groups for type and area:** the owner picks them. A group named "Type" or "Area" is suggested.
- **Linear's history becomes lines to read,** not events of our own: they can't be undone and no rule goes by them.
- **An "attachment" in Linear is a link.** Links get a small table of their own and show on the issue page. Real files are in the texts, at `uploads.linear.app`. They are fetched and become Nonlinear's files.
- **Archived issues come too, and Linear's trash doesn't,** but it is counted.
- **Agents look with `non --practice`.** It reads and changes nothing, whoever they are.
- **Running it again starts from nothing,** in a new folder. The one before stays until the new one is complete, and goes to the Mac's trash after a yes.

## File Structure

```
crates/linear/src/             everything that knows Linear; nothing else does
  key.rs                        the Keychain
  ask.rs                        one request: limits, waiting, trying again
  queries/*.graphql             one file for each kind of record
  fetch.rs                      all pages of everything, into linear_raw
  files.rs                      files behind links to uploads.linear.app
  translate.rs people.rs text.rs   raw records into Nonlinear's own
  report.rs                     both sides, counted
crates/core/src/{imported,links}.rs, migrations/0002_imported.sql
crates/server/src/practice.rs  starting, following and stopping a copy
web/src/screens/practice/      the steps, the progress and the report
docs/notes/linear-trial.md, docs/notes/stage-1c-results.md
```

## What can run side by side

Task 1 first. Then 2 and 3 beside each other, 4 after 3 (with invented records, so it doesn't wait for 2), 5 beside 4, 6 after 2 and 4, 7 last. **1c needs 1b's Tasks 3, 4, 14 and 17, and no other.** So it can begin while the last screens of 1b are still being built, and it is independent of stages 2 to 4.

---

### Task 1: A trial with the real API

**Files:** Create: `docs/notes/linear-trial.md`. The trial's code stays in the scratch folder.

- [ ] **Step 1: Read this plan against the code as it is by then,** and correct it.
- [ ] **Step 2 (owner):** In Linear, under Settings, Security & access, make a personal API key with the permission `Read` only, for one team. Put it into the Keychain with the command that the agent gives, typed by the owner in their own Terminal, so that it never passes through a chat.
- [ ] **Step 3: Find out,** and write down without names or contents:

| Question | If not |
|---|---|
| Is a key with `Read` refused for a mutation? (Send one that would change nothing.) | The rule in our own code stays the only guard; say so |
| Do trashed issues come with `includeArchived: true`? | Count them apart through `trashed` |
| Can this key fetch a file from `uploads.linear.app`? With and without `Bearer`? | Ask for signed links (`public-file-urls-expire-in`), else list the files as missing |
| How many points do the queries of Task 2 cost (`X-Complexity`)? | Smaller pages |
| Does a page hold when records change while going through (order `createdAt`)? | Count and compare IDs at the end, which Task 6 does anyway |
| How long are the longest description, comment and history? | Limits of the core, raised for imports only |
| Does the Keychain ask again after the app was built anew? | A sentence in the window |

- [ ] **Step 4: Commit the notes.** `git commit -m "docs: record what Linear's API does with a read-only key"`

---

### Task 2: Fetching

**Files:**
- Create: `crates/linear/src/{key,ask,fetch,files}.rs`, `crates/linear/src/queries/`
- Test: `crates/linear/tests/{ask,fetch}.rs`, with a stand-in for Linear that answers from invented records

**Interfaces — Produces:**

```rust
pub enum Kind { Team, State, Label, User, Project, ProjectStatus, Milestone, Cycle, Issue, Relation, Comment, Link, History,
                Document, ProjectUpdate, Initiative, Template, View, Customer, Reaction }
pub trait Raw { fn keep(&self, kind: Kind, id: &str, json: &Value) -> Result<(), Error>;      // the same id again replaces it
                fn mark(&self, kind: Kind, cursor: Option<&str>) -> Result<(), Error>;        // how far it has come
                fn marks(&self) -> Result<BTreeMap<Kind, Mark>, Error>; }
pub struct Linear { /* key, address, clock */ }
impl Linear {
    pub fn who(&self) -> Result<Who, Error>;                       // the account's name and the teams this key can see
    pub fn fetch(&self, teams: &[String], raw: &dyn Raw, tell: &dyn Fn(Progress), stop: &Stop) -> Result<Fetched, Error>;
    pub fn file(&self, url: &str, to: &mut dyn Write) -> Result<u64, Error>;
}
```

- [ ] **Step 1: Write the failing tests:**

```rust
nothing_but_queries_is_ever_sent()                  // every file in queries/ parsed, and every request of a whole run
every_page_is_followed_by_its_marker()              // 1, 250, 251 and 1,000 records; never by a count
archived_records_are_asked_for()                    // for each kind that has the argument
an_issue_with_300_comments_has_300()                // more than one nested page; the same for history, relations, links, labels
a_break_goes_on_where_it_stopped()                  // the stand-in dies at 30 random moments: at the end the same as without
a_limit_is_waited_for()                             // 429 with Retry-After, RATELIMITED in a 200, and a time that isn't given
a_query_that_is_too_big_is_halved()                 // the error for complexity: half the page, down to 10
an_answer_that_is_half_an_error_isnt_kept()         // GraphQL can send data and errors together
the_key_goes_to_linear_and_nowhere_else()           // no redirect, no proxy, two addresses only: api.linear.app, uploads.linear.app
the_key_is_in_no_log_and_no_error()
a_key_that_was_taken_away_says_so()                 // and a key for another team
stopping_stops_within_two_seconds()
```

- [ ] **Step 2: Run them.** `cargo test -p nonlinear-linear`. Expected: they don't compile.
- [ ] **Step 3: Implement.** One request at a time. A query stays under 8,000 points by its own sum (0.1 for each field, 1 for each object, a list times its `first`), and `X-Complexity` corrects the sum. Issues come 50 at a time with the first page of what hangs on them; longer lists are followed for that issue alone. History has no query of its own, only `Issue.history`. The key is sent as `Authorization: <key>`.
- [ ] **Step 4: Run the tests.** Expected: 12 passed.
- [ ] **Step 5: Commit.** `git commit -m "linear: fetch every record of a team, whole"`

---

### Task 3: Tables for what is imported

**Files:** Create: `crates/core/src/{imported,links}.rs`, `crates/core/src/migrations/0002_imported.sql`. Modify: `views.rs`, `history.rs`. Test: `crates/core/tests/imported.rs`

This is the first change of the tables after the first real use, so it is also the first real test of 1b's Task 20.

```sql
CREATE TABLE linear_raw(kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, fetched_at INTEGER NOT NULL, PRIMARY KEY(kind, id)) STRICT;
CREATE TABLE linear_marks(kind TEXT PRIMARY KEY, cursor TEXT, done INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE imported_ids(kind TEXT NOT NULL, theirs TEXT NOT NULL, ours INTEGER NOT NULL, PRIMARY KEY(kind, theirs)) STRICT;
CREATE TABLE imported_history(id INTEGER PRIMARY KEY, issue_id INTEGER NOT NULL REFERENCES issues, at INTEGER NOT NULL,
  who TEXT NOT NULL, what TEXT NOT NULL, before TEXT, after TEXT) STRICT;
CREATE TABLE people(id INTEGER PRIMARY KEY, source TEXT NOT NULL, theirs TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(source, theirs)) STRICT;
CREATE TABLE links(id INTEGER PRIMARY KEY AUTOINCREMENT, issue_id INTEGER NOT NULL REFERENCES issues, url TEXT NOT NULL, title TEXT NOT NULL,
  subtitle TEXT, author TEXT NOT NULL, outside INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, trashed_at INTEGER, UNIQUE(issue_id, url)) STRICT;
```

**Interfaces — Produces:** authors written as `person:<id>` beside `owner`, `system` and `crew:<id>`; `Store::add_link`, `Store::import(&self, ctx: &Ctx, batch: Batch) -> Result<Imported, CoreError>`, one change with one event `import.batch`; `Op::Links`, `Window: AddLink`.

- [ ] **Step 1: Write the failing tests:** a database from 1b with real shapes upgrades and says the same afterward; a person's name shows wherever an author does, and is never taken for a crew member with that name; importing the same batch twice changes nothing; a record that has changed since is brought up to date, by its ID in Linear; importing one team into a database that holds others leaves those exactly as they were; a batch that breaks a rule is refused whole and names the record; imported history shows in the timeline at its own time and has no Undo; numbers: the next issue gets the highest number plus one, also counting archived ones; an old ID (`previousIdentifiers`) finds its issue; links can be added and trashed by hand; dates before 1970 and in the future are kept.
- [ ] **Step 2: Implement.** Import has limits of its own for sizes, from Task 1. It keeps the original times.
- [ ] **Step 3: Commit.** `git commit -m "core: keep what was imported and where it came from"`

---

### Task 4: Translating

**Files:** Create: `crates/linear/src/{translate,people,text}.rs`. Test: `crates/linear/tests/translate.rs` with invented records in `crates/linear/tests/records/`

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
| identifier, number, previous identifiers | the same ID; old ones as `issue_aliases` |
| priority 0 to 4, estimate, due date, parent, sort order | the same |
| labels and their groups; `singleSelect` | labels, groups, pick one. A label for all teams goes to each team that uses it |
| assignee | owner of the issue: the owner, a crew member the owner named, or a name in the text |
| delegate (an agent) | the same; never a claim. Claims are made on the day of the real move |
| relations `blocks`, `related`, `duplicate`, `similar` | blocks, related, duplicate, related |
| comments, with threads | comments in order; a reply says whose words it answers; the thread's ID stays in the raw record |
| attachments | links |
| projects: name, description, content, lead, dates, status, priority, labels | project: name, goal, lead, dates, state, priority, labels. "How to work here" stays empty. The long text is kept only, until stage 7 has pages |
| files in texts | files on the issue, and the link in the text points to them |

- [ ] **Step 1: Write the failing tests:** one for each row of the table; and:

```rust
translating_twice_gives_the_same_database()          // byte for byte, apart from times of our own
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

---

### Task 5: The copy's own place

**Files:** Create: `crates/server/src/practice.rs`. Modify: `crates/server/src/look.rs`, `crates/non/src/{args,client}.rs`, `help.txt`. Test: `crates/server/tests/practice.rs`, `crates/non/tests/practice.rs`

**Interfaces — Produces:** folder `Practice` beside the real data folder, with `CopyKind::Practice { since }`; `WindowOp::{LinearKey(KeyOp), PracticeStart(Choices), PracticeProgress, PracticeStop, PracticeOpen, PracticeThrowAway}`; `non --practice <reading command>`.

- [ ] **Step 1: Write the failing tests:** the owner can try things in it, and agents can't change anything, whatever key they have; `non --practice claim` exits 1 with "This is the practice copy. Work on the real board: leave out --practice."; both run at once and never mix (the same issue ID in both, changed in one); a new run leaves the old copy usable until it is complete; closing the app during a run and opening it again goes on; the real folder's backups don't hold the copy; a full disk stops the run with its words, and the copy so far stays; the key field gives its text to the Keychain only (search memory dumps aside: files, logs, database, preferences).
- [ ] **Step 2: Implement** with `look::open` from 1b.
- [ ] **Step 3: Commit.** `git commit -m "server, non: give the practice copy a place of its own"`

---

### Task 6: The report

**Files:** Create: `crates/linear/src/report.rs`, `crates/linear/tests/report.rs`

**Interfaces — Produces:** `report::compare(&Linear, raw, &Store) -> Result<Report, Error>`; `Report { lines: Vec<Line { kind, linear, fetched, here, kept_only }>, missing: Vec<Missing { kind, id, name, why }>, changed_meanwhile: Vec<String>, odd: Vec<Odd>, files: (u32, u64), took: Duration }`; as Markdown too.

- [ ] **Step 1: Write the failing tests:** Linear's side is counted anew after the copy, by going through IDs only (250 at a time), and never taken from what was fetched; for issues it is also compared with `Team.issueCount(includeArchived: true)`; one comment taken out of the raw store is found and named; one that was made in Linear during the run is in `changed_meanwhile`; one that Nonlinear refused is in `missing` with its reason; the trash is counted apart; a kind that isn't shown yet has its number under "kept"; two runs without a change give the same report.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Commit.** `git commit -m "linear: count both sides and name what is missing"`

---

### Task 7: The window, and the first real run

**Files:** Create: `web/src/screens/practice/`, `web/tests/practice.spec.ts`, `docs/notes/stage-1c-results.md`

- [ ] **Step 1: Draw it,** and get the owner's yes: the key, the teams, the choices with suggestions, progress with what is happening and how long it may take, the report, "Compare 20", "Run again".
- [ ] **Step 2: Write the failing browser tests** against the stand-in: the whole way with the keyboard; the key field never shows or gives back what was typed, and "Forget the key" takes it out of the Keychain; a run that is interrupted; running again warns that whatever was tried out will be lost; **Compare 20** picks 20 issues by chance, shows each in the copy with a link that opens it in Linear in the browser, and keeps "Right" or "Wrong" with a note.
- [ ] **Step 3: Implement.**
- [ ] **Step 4 (owner): The first real run,** one team. An agent may read the counts in the report. It doesn't copy issue texts into the repository, a pull request or a message.
- [ ] **Step 5 (owner): Compare 20.** Each "Wrong" becomes an issue, is fixed in the translation, and the translation runs again from the raw records, without asking Linear.
- [ ] **Step 6: Try one agent** with `non --practice next` and `brief` on it: is a brief from imported text any good? What would have to be tidied before the real move?
- [ ] **Step 7: Write the results,** numbers only: equal counts for each kind, how long it took, how many requests, what is kept only, what was wrong.
- [ ] **Step 8: Commit.** `git commit -m "web, docs: add the practice copy and what the first run showed"`

**It works when** the report shows equal numbers for each kind in the chosen team, or names every difference, and 20 issues picked by chance match by eye.

---

## What this plan leaves for later

The real move, for each team, after stage 3: pausing claims, copying once more into the real database with this same code, turning running work into claims, open questions, and the old command. Showing cycles, milestones, documents and the rest, which stage 7 and 9 read from `linear_raw` without asking Linear again. Importers for other trackers (9e), which get a `Raw` and a translation of their own.
