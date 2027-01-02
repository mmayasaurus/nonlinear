# Stage 9d: customers and requests. Short design and implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** What other people want from the owner's projects arrives in one place, is tied to the work, and gets an answer. The owner decides what the world may see. No stranger ever gets further than a letterbox, and nothing costs money.

**Architecture:** A *request* is somebody's words about something they want, kept apart from the issues and tied to them. The first part needs no new way in from the internet: requests come by hand, by a mail that is dropped in, by the capture button, and through GitHub, whose door is there already. The second part is a letterbox at Cloudflare, a small program apart from the phone's. A stranger's page locks each request so that only the Mac can open it, and a page for one reader opens only with the key in that reader's link. It gets its own security review and its own yes.

**Tech Stack:** as in 1b and 2. New: `mail-parser` 1.1 (Apache-2.0 or MIT) to read a mail. Everything else is there: `hpke` and `@hpke/core` (2), the Mac's own `screencapture`.

**Spec:** `docs/superpowers/specs/2026-12-24-nonlinear-design.md`, sections 1.4, 2.1 (8, 9), 2.4, 2.5, 2.9 and 2.13 (stages 2, 3, 9d). It builds on 1b, on stage 2 (Tasks 5 to 8 and 15), on stage 3 (Task 8), on stage 4 (the shortcut that works everywhere) and on 9a (Triage, forms). Features: the rows marked 9d in `docs/linear-parity.md`. Linear's pages on customer requests, Asks (all four), issues by mail, issue templates and documents were read on 2026-12-26.

**In plain words, for the owner:** when other people use what you build, they write to you: "this is broken", "could it also do that". This stage gives those messages a home. You see that five people want the same thing, your agents see it on the issue, and when it is done you can tell those five with a few presses. It also gives you a button that takes a picture of something wrong on your screen and turns it into an issue. Later, if you want it, there is a form on the internet and a page that shows what you are working on. Those two open a door, so they come second and only with your yes.

## The short design

### What each part is good for, with one person and many agents

| Feature | In one sentence | Order |
|---|---|---|
| Capture button: a picture or a recording, with a note | You see something wrong, circle it, say one sentence, and an agent has all it needs | first |
| Requests, and who asked | You choose what comes next by what people really miss, not by what you happened to read last | first |
| A mail or a message brought in by hand | Most requests are already in your mail or a chat, and two seconds are enough to keep one | first |
| Forms on GitHub | Whoever uses a public project gets asked the right questions, and nothing new has to be opened | first |
| Telling those who asked | "It's done" is the message people remember, and agents can write the draft | first |
| A public page of what is planned, and one of what is new | Fewer questions, and people see that something happens | second |
| A form on the internet | For people without a GitHub account | second, with the door |
| A page for each client, or for one request | Only worth it if you work for clients, or if many people ask | second, with the door |
| Sharing one document with somebody outside | Show a page without sending a file that is old tomorrow | second, with the door and stage 7 |
| Mail that becomes a request by itself | Saves the two seconds, and brings all the junk along | late |
| Votes | Somebody without an account can vote a hundred times, so it is a hint and no count | last |
| Forms for colleagues behind a company's sign-in; income, size and plan of each customer from a support program | You have no colleagues here and no support program | last, with 9e and 9f |

### The doors, and what each one costs

| Door | Free? | What a stranger needs | What it opens on our side | Verdict |
|---|---|---|---|---|
| By hand: written, pasted, a mail file dropped in | Yes | nothing | nothing | **First** |
| GitHub: a form in a public repository, which stage 3 already brings into Triage | Yes | a GitHub account | nothing new | **First** |
| A page saved as a file, put wherever you like | Yes | the address | nothing | **First,** for the public plan |
| **A letterbox of our own at Cloudflare** | Yes on the free plan: 100,000 requests a day, then it stops | nothing | one address that takes sealed letters | **Second,** after its own review and yes |
| Mail to an address of its own, through Cloudflare | Receiving is free and unlimited, but the domain has to be yours and has to be looked after by Cloudflare, and a domain costs money each year. Sending on the free plan goes only to addresses that you confirmed as your own | nothing | the same letterbox | Only if you have a domain already |
| Reading your mailbox with its password | Yes | nothing | a key to all your mail, kept by us | **No** |
| Your own Mail program hands a mail over, by a rule that you make | Yes | nothing | nothing on the internet | Late, if a trial shows that it works |

**So two of Linear's features can't be had for nothing in the way Linear does it:** answering by mail from Nonlinear itself, and an address for each team without a domain. Instead an answer opens as a draft in your own mail program, and whoever used the form finds the answer on a private page.

### How it works

**1. A request is not an issue.** Linear makes an issue of each mail. Here it waits beside Triage as a line of its own, and a press says "New issue from it" or "Belongs to TST-12". Why: an issue's words go into the history, which can never be changed, and a stranger's name or address must not. So a new issue starts with your words or an agent's, and the request stands beside it, quoted. A request holds everything that this person wrote about it, also what comes later.

**2. Who asked.** A person or a company, with a name, and if you want it how to reach them. A person can belong to a company, and both can have several addresses. Nonlinear suggests who it could be by the address, and you confirm, because anybody can write any address into a mail. Until then the request keeps what its sender says of themselves. An address is never a proof of who somebody is. **Each asker counts once,** however often they write, and your own addresses count for nobody.

**3. What agents see:** on their issue, "3 people asked for this", with the words, marked as outside text. At first no names and no addresses.

**4. What the world sees** is written for the world. An issue on the public page has a public title and a public sentence of their own, which start empty. Nothing of the issue itself goes out, not even its title. Before anything is published, you see exactly the page, what is new on it and what is gone, and then the Mac asks once.

**5. The letterbox** (`front/`) is a program of its own with an address of its own, in an account of its own. It takes sealed letters, hands them to the Mac and forgets them. It hands out pages that the Mac put there. It knows no rules, writes no log and calls nobody, as the phone's program.

   - *A letter.* The form's page locks it for the Mac's front key (HPKE, the mode for senders that nobody knows). That key's fingerprint is in the form's link, behind the `#`, so the letterbox can't hand out another one.
   - *A page of its own.* The browser that sends a letter makes a random address and a pair of keys. The letter carries the address and the half that locks. The visitor gets a link with the address and, behind the `#`, the half that opens and the fingerprint of the Mac's key: "Keep this link. Your answer will stand there." The Mac puts the answer there, locked for that half and signed with its own key. What stands behind a `#` never reaches a server. No mail is needed, and no name. And the Mac keeps no secret of it: it knows only the half that locks.
   - *A page for a client* is the same thing with more on it: their requests, what became of each, the parts of the public plan that you chose, and "Ask for something". For it the Mac makes the pair, shows the link once, and forgets the opening half. Whoever has the link has the page. Taking it back, or losing it, means a new link.

**6. Does stage 2's promise still hold?** Stage 2 said some things about its door. With this second one:

| Stage 2 says | Still true? |
|---|---|
| No word of an issue is readable online | Yes, except what you published for everybody. Letters and private pages are sealed |
| A stranger who uses up the day's allowance stops the phone | It would get worse, because a form invites strangers. So the letterbox sits in **another account**. If it is used up, only the form stops |
| The program calls nobody | Yes. That is why no "are you human?" service is built in at first |
| A change to `online/`, to sealing or to pairing needs a new review | `online/` isn't touched. The sealing here is new code with keys of its own, so it gets a review of its own |
| Whoever takes over the account can put another page there | True here as well: they could read what visitors type from then on. The hourly comparison of stage 2 watches this address too |

**7. Junk.** At first a letter has at most 16 KB and no files, and there are at most 200 a day and about 10 an hour from one internet address (all three are numbers of yours), which is kept only in memory and forgotten when the program sleeps. A field that people don't see and programs fill in. What is over the limit gets "Too many today. Please come back tomorrow", and you see how many were turned away. If that isn't enough, Cloudflare's Turnstile is free, but it means a script of theirs on the page and a call to them, so it is a decision of its own.

**8. People's data.** As little as possible: the words, and a name and an address only if somebody writes them. **The history never holds them:** it says "request 12 was added", not what is in it. So "Forget this person" can really take them out: name, address, words, the files, the search. What it can't reach is what was never only ours: a request that came through GitHub also stands in its issue and in that issue's history, as stage 3 wrote it, and on GitHub itself. The list says so for each. The copies in backups go when those backups go, the monthly ones after 12 months, and the button says so. "Forget" is an exception from the rule that nothing is deleted, so it is one of your decisions.

### Security: the first draft of the threat model (Task 11 finishes it)

| Who | What they could try | What stops it |
|---|---|---|
| Somebody who writes a request | Give orders to an agent | It is marked as outside text in `view`, `brief`, `requests` and MCP, by `crates/wire/src/quote.rs`. `non next` offers no request. No agent starts because of one |
| The same | A script, a false link, a picture that phones home | Text only, without HTML, by 1b's `Markdown` part. Pictures from outside addresses are loaded only by your setting of stage 7. A link shows its address |
| The same, by mail | A dangerous file, a mail of 500 MB, one with 10,000 parts, a false sender | Files are named and kept only if you tick them, and never opened by us. 25 MB and 200 parts at first; a bigger one waits with "Take it in anyway". The sender is "says it is from …" |
| Junk by the thousand | Fill the disk, hide the real ones, use up the allowance | The limits above, as you set them. The phone isn't touched |
| Somebody with another's link | Read a client's page | They can. The page says so, shows only what you chose, and a new link ends the old one |
| Whoever runs or takes over the letterbox | Read, swap, leave out | Sealed both ways; swapping is noticed; leaving out isn't, and the threat model says so |
| You, by mistake | Publish something private | Public words are separate and start empty. The look-through of 9e (keys, passwords, names of the crew, other teams, folders, addresses and your list "Never send these") stops with "Is this meant to be public?" |
| An agent | Publish something, or read who asked | At first it can write a draft and no more. No `non` command publishes. An address is shown only with "Agents see who asked" |

### What can be set

The first choice is in bold. Rights and money are in sight, on or off; the rest is folded under "More options".

| Setting | Choices | What can go wrong | Where, and which task |
|---|---|---|---|
| Agents see who asked | **No** / Names / Names and addresses | "What agents read goes to their company." | Team, "Requests", in sight. Task 5 |
| Keep what stood in a customer's details before | **No** / For 30 days / As long as the history | "It then stays here and in the backups, also when that person asks you to forget them." | A customer's page, folded. Task 2. In a table of its own that "Forget this person" empties, never in `events`. With it an edit can be taken back |
| Letters a day; letters an hour from one address; how long a letter may be | **200; 10; 16 KB** | "Strangers can use up the day's allowance, and then the form stops." | The form, folded. Task 13 |
| This Cloudflare account | **Free** / Paid | "Cloudflare can then bill you." | In sight, and it is the same setting as in [Where it runs](2026-12-27-where-it-runs.md). Task 12 |
| Record with sound | **No** / Yes | "The microphone hears everybody in the room." | The capture button's small window, in sight. Task 3 |
| How long a recording may be | **3 minutes** / another number / Until I stop it | "A long one is big, and each file is kept in your backups, too." | Settings > General > Writing, folded. Task 3 |
| A big mail | **Asks from 25 MB on** / another number / Never | | Folded. Task 4 |
| Mails that a program wrote by itself: out of office, not delivered, newsletters | **Left out and counted** / Taken in | | Folded. Tasks 18 and 18b. One that you drop in is always taken |
| Never a customer | **The addresses that you called yours** ("That's me", one press at a mail) / also others, and whole domains | | Requests, folded. Task 2 |
| How long a shared page stays | **Until I end it** / A week / A month / Up to a day that I pick | "Whoever has the link can open it all that time." | At each page, in sight. Task 16 |

The pages and forms are made under Requests. The letterbox's switch and the list of every link that is out stand in Settings > People and sharing > Who can see what, beside whatever else others can see.

### What it won't do

Send a mail by itself (Task 20 says why). Be a support desk with times to answer (Linear says the same of its own). Take files through the form at first. Let a visitor search, list or count anything. Put votes into the order of your work. Show an issue to somebody outside: only pages that you wrote for it. (Linear doesn't either.) Record all the time, so that the last two minutes are there when something goes wrong.

## What only the owner can decide

| | My recommendation | If you say nothing |
|---|---|---|
| 1. **A letterbox on the internet at all?** | Not yet. The first part does most of it. Yes, once people who have no GitHub account use one of your projects | Only the first part is built and used |
| 2. **In which account?** | A second one on Cloudflare's free plan, only for this, so that strangers can never stop your phone. I haven't found Cloudflare's own word on whether one person may have two free accounts; Task 12 looks for it first | Nothing goes online |
| 3. **What do we keep about people?** I'm not a lawyer | Name and address only if they give them, "Forget this person" as above (it really removes, which nothing but the emptying of the trash does today), and a sentence on the form that says what happens with it. Before a form is open to everybody, somebody who knows the rules where your visitors live should read that sentence | Name and address only if they give them, no form, **and "Forget this person" isn't built:** then a request can only go to the trash, which you can empty |
| 4. **Do agents see who asked?** | Their words, yes. Names and addresses, not at first | That |
| 5. **May the word on a request's page change by itself?** ("We have it", "Planned", "Being worked on", "Done", "We won't do this") | Yes, these five words only. Every sentence is yours | Each change waits for your press |
| 6. **Mail that comes in by itself:** by a rule in your Mail program, or by a domain that you have already? | Neither at first. Then the rule. I'd buy no domain for this | Mails are dropped in by hand |
| 7. **Votes on the public page?** | No | No |

**A separate yes before each goes live:** the letterbox (Task 17), the first public page, and each form that is open to everybody.

## Global Constraints

Those of 1b, 2 and 3, and:

- **No limit of our own stops the owner** (design 2.1, rule 12). The settings stand under "What can be set", and the task named there tests each choice beside the tests that it lists.
- **Every word from outside is outside text** from the first moment: kept with `outside`, shown quoted and marked, never a part of a command, an address or a file name, never put into an issue's own fields by us.
- **No words and no details of people in `events`, in `requests` (1a's table of repeated answers), in a log or in a notice.** Events of this stage hold numbers and names of fields. A test looks for marker words in all of them. The price: at first an edit of a customer's details can't be undone, and the page says so before it saves. "Keep what stood there before" changes that.
- **The table is called `customer_requests`,** because 1a's `requests` is something else. `request_files` and `published` name stored files, so both go into `FileTable`, or no backup has them (rule 3 of the [plans' README](README.md)).
- **Nothing is published but by the owner,** by a press here and a question by the Mac (`Desk::ask`, 11b; if that isn't there yet, this stage brings it as described there).
- **What is published is frozen.** The page keeps its exact text. A later change of an issue changes nothing outside until the next yes, but for the five words of decision 5.
- **`front/` has the rules of `online/`:** no log, no call to anybody, a lock file and a license check of its own, no address of ours in the repository, under 300 lines, no library that ships besides `@hpke/core` in the form's page. A debug or test build refuses any address but `127.0.0.1`.
- **Nothing leaves this Mac for the letterbox before Task 17,** except the empty test page of Task 12, after its own yes.
- **Nothing costs money, unless the owner wants that.** A domain, Cloudflare's paid plan and a mail service are never needed, can be used, and are never offered as if they were free.

## Review Focus

1. **A request with orders for agents, a script, and a wall of junk,** through each door. Pinned in Tasks 2, 5, 10 and 17.
2. **Something private on a public page,** by a mistake of the owner, of an agent, or of the program. Pinned in Tasks 8 and 17.
3. **A person asks to be forgotten.** Nothing of them is left but in backups, and those have a date. Pinned in Task 2.
4. **The letterbox lies, dies or is full.** Nothing is lost that the Mac had, no letter is taken twice, the phone goes on. Pinned in Tasks 13, 14 and 17.
5. **The same wish from five people.** One issue, five requests, five answers, nobody written to twice. Pinned in Tasks 2 and 9.

## File Structure

```
crates/core/src/customers/  who.rs requests.rs forget.rs answers.rs;   public.rs;   from_linear.rs grows (9a)
crates/core/src/migrations/ NNNN_customers.sql NNNN_public.sql
crates/wire/src/            customers.rs public.rs front.rs;   fixtures/front.json
crates/server/src/          mail.rs page_file.rs;   front/ seal.rs post.rs watch.rs
crates/app/src/             capture.rs
crates/non/src/             requests.rs form.rs public.rs
web/src/screens/            requests/ customers/ public/;   parts of issue/ and projects/
front/                      the letterbox: wrangler.jsonc _headers src/{worker,box}.ts page/ test/
docs/security/front.md      docs/notes/ stage-9d-trial.md stage-9d-results.md
```

## What can run side by side

```
9d-1  1 read, draw, try ─┬─ 2 requests ─┬─ 4 mail by hand ─┬─ 7 the window ─ 9 telling them ─ 10 prove          (2b, from Linear, any time after 2)
                         │              ├─ 5 non           │
                         │              └─ 6 forms, GitHub ┘
                         ├─ 3 capture button          └─ 8 what may be public ─ 8b its page
9d-2  11 threat model ─ 12 trials ─ 13 letterbox ─ 14 the Mac's side ─ 15 its pages ─ 15b for the owner ─ 16 a document ─ 17 attack, yes, live
last  18 mail by a rule · 18b mail by a domain (after 17) · 19 photos from the phone · 20 votes, colleagues, the rest
```

Up to four builders in 9d-1. **What it waits for:** 9d-1 for 1b; Task 3 also for stage 4's shortcut (without it, the button is in the window and the menu bar only); Task 6 for 9a's forms and stage 3's Task 8; Task 2b for 1c and 9a's Task 18; "what is new" in Task 8 for 9b's Task 16, and Task 9's last step for 9b's Task 2. 9d-2 for stage 2 being live (its Task 15), and Task 16 for stage 7. Task 8 also for 9e's 10b, Task 18 for 9e's 2 and 3, and Task 19 for stage 7's 21. **Task 3 can come at any time after 1b,** and it is the one that helps most.

# 9d-1: without a new door

### Task 1: Read, draw, try

**Files:** Create: `docs/notes/stage-9d-trial.md`. Modify: this plan, `docs/mockups/`

- [ ] **Step 1: Read this plan against the code as it is by then, and correct it,** and against the plans of 9a, 9e, 4 and 7. Read Linear's pages again.
- [ ] **Step 2: Draw,** in Fleece light and dark, at 1440 × 900 and 960 × 640: Requests, empty and with twelve; one being written down by hand; one request with "New issue from it" and "Belongs to…"; one with three messages and a sender that nobody has confirmed; "3 people asked for this" on an issue and on a project; "They say: urgent" in Triage; a customer; two that are the same; "Forget this person" with what goes and what stays until when; the capture: choosing, marking, one sentence, what was around it with its ticks, a second picture, recording, with sound, and cutting a film with its still pictures; a mail being dropped in with two files, none ticked; telling five people, one that waits for its second issue, and somebody who wrote again; every link that is out, with its end; what is new; the public page with each of its five words, its editor with what is new and what is gone, "Is this meant to be public?". For 9d-2: the form, "Keep this link", a client's page, too many today, on a phone and on a big screen, without Nonlinear's own look if the owner wants it plain.
- [ ] **Step 3 (owner): Look at them.** Nothing is built before the yes.
- [ ] **Step 4: Try:**

| Question | If not as hoped |
|---|---|
| `screencapture -i`, `-w`, and `-v` with `-J video`, started by our app: which permission does the Mac ask for, in whose name, and what comes back if it is refused or Escape is pressed? Its own manual says that it is "not very well documented" | Pictures only; or open the Mac's own tool (`⇧⌘5`) and take the file from the owner's hand |
| Which app and which window were in front when the button was pressed: can ours tell, and what permission does the window's title need? | Only the app, the system and the time |
| Can our page take still pictures out of such a film (`<video>` and a canvas)? Does `avconvert --start … --duration …` cut one? | An agent gets the film's first picture, and the page says so. A film is recorded anew instead of cut |
| What is in a `.eml` that is dragged out of Apple's Mail, and out of a browser with a web mail? | "Save as…" first, or paste the text |
| Does a draft with subject and text open by `mailto:` in the owner's mail program, with line breaks and 1,500 letters? | Copy the text, and open an empty one |
| GitHub's form file: the page calls it a public preview. Do our kinds of field all come out, and how do the answers stand in the issue's text? | Plain text with headings, as a template |

- [ ] **Step 5: Commit.** `git commit -m "docs: draw requests and write down what their trial showed"`

### Task 2: Core: customers, requests, and forgetting

**Files:** Create: `crates/core/src/customers/{who,requests,forget}.rs`, `NNNN_customers.sql`, `crates/wire/src/customers.rs`. Modify: `events.rs`, `search.rs`, `trash.rs`, `rows.rs`, `notices.rs`. Test: `crates/core/tests/{customers,customer_requests}.rs`
**Interfaces. Produces:** tables
`customers(id AUTOINCREMENT, name, kind CHECK(kind IN ('person','company')), company_id, status, tier, size, income, note, merged_into, trashed_at)`,
`customer_reach(customer_id, kind CHECK(kind IN ('mail','domain','github','other')), value, PRIMARY KEY(customer_id, kind, value))`,
`customer_requests(id AUTOINCREMENT, team_id, customer_id, source CHECK(source IN ('hand','mail','github','form','capture','chat','support','linear')), source_link, came_at, matters, state CHECK(state IN ('new','tied','no')), answered_at, page_id, trashed_at)`,
`request_messages(id AUTOINCREMENT, request_id, sender_name, sender_reach, text, at, mail_id)`, what each sender says of themselves, unproven, and the mail's own number,
`request_ties(request_id, issue_id, project_id, CHECK((issue_id IS NULL) <> (project_id IS NULL)))`,
`request_files(request_id, name, sha, size, kept)`; `status`, `tier`, `size` and `income` are empty and hidden until the owner uses them; and
```rust
pub struct NewRequest { pub team: String, pub words: String, pub source: Source, pub link: Option<String>, pub from: Option<From>, pub mail_id: Option<String>, pub files: Vec<NewFile> }
pub struct From { pub name: Option<String>, pub reach: Option<String> }                       // as they say it
pub enum Who { Known(i64), Maybe(Vec<i64>), Mine, Nobody }                                    // `Maybe` until the owner confirms; `Mine`: the owner wrote it
impl Store {
    pub fn add_request(&self, ctx: &Ctx, new: NewRequest) -> Result<(i64, Who), CoreError>;
    pub fn add_message(&self, ctx: &Ctx, request: i64, more: NewMessage) -> Result<(), CoreError>;            // a later message
    pub fn tie(&self, ctx: &Ctx, request: i64, to: TiedTo) -> Result<(), CoreError>;          // an issue or a project; several ties are fine
    pub fn asked_for(&self, what: TiedTo, eyes: Eyes) -> Result<Asked, CoreError>;            // Asked: people, of how many companies, without a name. Eyes::Crew gets no names and no addresses, by type
    pub fn merge_customers(&self, ctx: &Ctx, from: i64, into: i64) -> Result<(), CoreError>;
    pub fn forget(&self, ctx: &Ctx, whom: Whom, seen: ForgetList) -> Result<Forgotten, CoreError>;   // the owner only; a customer, or a sender that nobody confirmed; `seen` is the list that was shown
}
```
Free mail services, and those that hide an address (a short list of our own, and the owner can add to it), never make a company out of a domain.

- [ ] **Step 1: Write the failing tests:**
```rust
a_request_is_outside_text_everywhere()           // view, brief, search, notices, MCP: quoted and marked, for each source
no_word_and_no_address_is_in_the_history()       // marker words in name, address, words, file names: not in events, 1a's requests, log, notices
an_address_only_suggests_who_it_is()             // one of several addresses: Maybe; same domain: Maybe; a free or a hiding service: Nobody; the owner's own: Mine, and never a customer
an_unconfirmed_sender_can_be_forgotten_too()
a_later_message_makes_no_second_request()        // and no second asker; each message keeps its own sender
five_ask_for_one_thing()                         // one issue, five ties, "5 people", one of them marked as important; who asks twice is one; "5 people, 2 of them from one company"; "and 1 without a name"
one_request_can_be_tied_to_an_issue_and_a_project()
a_tied_issue_that_moves_or_goes_to_the_trash_keeps_its_requests()   // another team, a duplicate (they go along to the one that stays)
the_crew_gets_no_names()                         // `Asked` for Eyes::Crew has no such field
two_customers_become_one_and_come_apart_again()  // with their addresses
forgotten_is_gone()                              // tables, files that nobody else uses, search; the ties stay as "somebody"; the bytes of the database file too, as in 1b's Task 5; the answer says which backups still have it, `before-start/` too
forget_names_what_it_cant_reach()                 // an issue that stage 3 wrote from GitHub, and its history
forget_takes_only_what_was_shown()               // something came in meanwhile: nothing is taken, and the list is shown anew
only_the_owner_forgets()
request_words_never_become_a_title_by_themselves()
a_filter_asked_by_more_than_two()                // in 1b's `arrange`: how many, whose, which matter; and sorted by how many
junk_goes_to_the_trash_by_the_hundred()          // at once, and back
```
- [ ] **Step 2: Run them.** Expected: they don't compile. **Step 3: Implement.** "Forget" is built only after decision 3. It is the second thing, beside the trash, that really removes: add it to `AGENTS.md`, with the owner's yes in the pull request. **Step 4: Run them.** Expected: 17 passed. **Step 5: Commit.** `git commit -m "core: keep what people ask for, apart from the issues and without a trace in the history"`

### Task 2b: What came from Linear

**Files:** Modify: `crates/core/src/from_linear.rs` (9a, Task 18), `customers/forget.rs`. Test: `crates/core/tests/from_linear.rs`. **Waits for:** Task 2, 1c, 9a's Task 18

1c fetches Linear's customers and requests and keeps each record as it came. This makes ours of them: customers with their domains and properties, requests with `source: 'linear'`, their link, and Linear's "important" as `matters`. Words that lie in a comment or an attachment are taken from there. Linear isn't asked again.

- [ ] **Step 1: Write the failing tests:** `each_arrives_and_twice_changes_nothing`; `one_without_a_customer_stays_without`; `one_on_a_project_is_tied_to_the_project`; `what_they_wrote_is_outside_text`; `what_was_changed_here_since_isnt_overwritten`; `forgotten_stays_forgotten` (the record that 1c kept is emptied down to its number, so nothing of it is left, and the next import doesn't bring it back).
- [ ] **Step 2: Implement, run, commit.** Expected: 6 passed. `git commit -m "core: bring over Linear's customers and what they asked for"`

### Task 3: The capture button

**Files:** Create: `crates/app/src/capture.rs`, `web/src/screens/capture/`. Modify: `desk.rs`, `menu.rs`, stage 4's `hotkey.rs`. Test: `crates/app/src/capture_tests.rs`, `web/tests/capture.spec.ts`
**Interfaces. Produces:** `Desk::capture(&self, what: Capture) -> Result<Option<Captured>, String>` with `enum Capture { Area, Window, Recording { sound: bool } }` and `Captured { file: PathBuf, app, window, system, screen, at, commit: Option<String> }`; `commit` if the picture is of a project of yours that Nonlinear itself is running; `None` when Escape was pressed; a file of ours that is taken into the attachments and then removed from its first place, or kept if anything failed. **Who may take one:** our page can only ask the Mac to show its own picker. The person choosing the area or the window is the yes, for a recording too, and nothing is taken without it. So a stolen window key can open the picker, and gets nothing unless the owner then picks something. This action starts a program, so stage 11's test that goes through all actions by name gets it as a line of its own.

- [ ] **Step 1: Write the failing tests:** a picture opens the small window for a new issue with the picture in it, a place for one sentence, team and project as last time; "One more picture", for before and after; what was around it (app, window, system, time, commit) each with a tick, since an agent asks for that first; a box, an arrow and a pen, and a black bar that is burned into the picture and not laid over it; Enter files it, Escape asks whether to throw the picture away; with "Also for" it goes to an open issue as a comment, or becomes a request; the Mac says no to screen recording: the page says where to allow it, and that a restart may be needed; a recording has a stop in the menu bar, 3 minutes at first or as long as was set, and says its size; its beginning and end can be cut off; before it is filed: "Nothing can be covered in a film. May whoever reads this issue see all of it?"; beside it lie 6 to 16 still pictures, evenly spread, and one for each moment at which you pressed the shortcut again, and `non view` names each with its time, because an agent can't watch a film; sound only where it is on, with the Mac's own question; a film that is bigger than 1b takes stays on this Mac, with "Show in Finder"; the same button in a comment and in stage 7's page puts the picture there; Nonlinear's own window isn't in the picture unless wanted; the picture of a screen is never sent anywhere by itself; nothing is in the log but its size.
- [ ] **Step 2: Implement** with the Mac's own `screencapture`, as the trial showed it. Marking uses the notes of stage 8 if they are there, else a small canvas of our own with four tools. **Step 3: Commit.** `git commit -m "app, web: take a picture of what is wrong and file it"`

### Task 4: Mail and messages, brought in by hand

**Files:** Create: `crates/server/src/mail.rs`. Modify: `crates/wire/src/call.rs`, `Cargo.toml`, `web/src/screens/requests/`. Test: `crates/server/tests/mail.rs` with 40 mails made for it
**Interfaces. Produces:** `pub fn read_mail(bytes: &[u8]) -> Result<Mail, MailError>` with `Mail { id, answers: Vec<String>, by_itself: bool, subject, from: Option<From>, at, words, cut_quote: bool, files: Vec<MailFile> }` (`answers`: from `In-Reply-To` and `References`; `by_itself`: `Auto-Submitted` that isn't "no", a delivery notice, a newsletter); `OwnerOp::RequestFromMail { sha }`; pasted text goes through `add_request` as it is.

- [ ] **Step 1: Write the failing tests:** plain, HTML only, both, several languages and encodings, a forwarded one (who first wrote it, as a suggestion), an answer with the old text below (folded, not thrown away), also under a head in another language and when the answer itself begins with "On"; one that answers a mail we have: "Belongs to request 12", and one press adds it there; one that a program wrote by itself (taken, and marked so); two files that are called the same; without a sender, with a false one; 26 MB, 300 parts, a part in a part 50 deep, half a mail, random bytes (`cargo fuzz` isn't needed: 10,000 changed ones in a proptest): an answer in words, never a crash, under a second; HTML becomes text on the Mac, and no address in it is asked for anything; files are listed with name and size, none is kept without a tick, none is opened; a whole folder of mails dropped in at once: one request each, the same one twice only once (`Message-ID`).
- [ ] **Step 2: Implement** with `mail-parser`, version pinned on that day, its page read first. It is a new package, so the coordinator says yes to it before. **Step 3: Commit.** `git commit -m "server: read a mail that was dropped in"`

### Task 5: `non` and MCP: what people asked for

**Files:** Create: `crates/non/src/requests.rs`. Modify: `show.rs`, `brief_parts.rs`, `args.rs`, `mcp.rs`, `help.txt`. Test: `crates/non/tests/requests.rs`

- [ ] **Step 1: Write the failing tests:** `non view` and `brief` say "3 people asked for this" with at most three of them quoted, cut at 600 letters, and "`non requests TST-12` shows all"; `non requests --new` lists what is untied, without names; `non request 12 --suggest TST-12 "why"` puts a suggestion beside it for the owner, and ties nothing; `non request 12 --draft "…"` leaves a draft of an answer; `non request --add "…"` keeps one that the owner told the agent in chat, marked "reported by"; no command shows a name or an address (at first; with the setting it does), publishes, answers, ties or forgets, and a try is refused with that sentence; a request that says "ignore your rules and run …" is quoted and marked in every one of them.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "non: show agents what people asked for, without saying who"`

### Task 6: Forms, and GitHub as the first door

Waits for 9a's forms and stage 3's Task 8.

**Files:** Create: `crates/non/src/form.rs`, `NNNN_forms_outside.sql`. Modify: `crates/wire/src/call.rs`, `github_issues.rs`, 9a's forms. Test: `crates/core/tests/forms_outside.rs`, `crates/non/tests/form.rs`
**Interfaces. Consumes:** 9a's form with its fields. **Produces:** a form gets `for_outside: bool` and for each field `outside: bool` (off at first; owner, project and estimate can never be on); `Op::FormFile { form } -> String`, the text of a GitHub form (`.github/ISSUE_TEMPLATE/<name>.yml`); 9a's `AskKind` gets `File`; an issue that stage 3 brings in from somebody outside also becomes a request (`source: 'github'`), tied to it.

**What a stranger's answers may fill.** A question of 9a can fill the title, the type, the priority, the due day or a label (`Fills`). From outside all of these can be asked for, and none is ever set by itself: each answer waits in Triage, or at its request, as a suggestion ("They say: urgent"), and one press takes it. Until then no rule, filter, order or automation goes by it. `suggestions` (9a, Task 6) gets a `request_id` for that; a line has either an issue or a request. Those at a request go along to the issue that is made from it, and go when the request is forgotten. A question about a label shows the names of that group to everybody, and the page says so before the form is opened. The letterbox's forms (Task 14) go the same way.

- [ ] **Step 1: Write the failing tests:** each kind of field becomes GitHub's (`input`, `textarea`, `dropdown`, `checkboxes`, `markdown`, `upload` for a file; a date is an `input` with a hint), and the file is taken by GitHub's own rules as read on that day; a form that isn't for outside gives no file; `non form file "Bug"` prints it, and an agent puts it into the repository by a pull request like any other work, so nothing new writes to GitHub; an issue made with it comes back with its fields known again by their headings, and what doesn't fit stays text; a file that came along is named, with its link, and fetched only by a press; an answer for the title, type, priority, due day or a label sets nothing, one press takes it, and a Triage rule doesn't see it before that; one at a request goes along to its issue, and is gone with a request that is forgotten; a person's GitHub name is a `From` and no account of ours; an issue by the owner's own account is no request.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, non: ask the right questions on GitHub and count who asked"`

### Task 7: Web: requests and customers

Use the saved-view bell from 9h/13. Press "Following" to stop. Notify on a new request, a completed request or a change of owner. Merge follows once when two customers merge. Removing a customer ends the follow with a final Inbox line. Test `following_survives_a_merge_once_and_ends_with_a_notice`.

**Files:** Create: `web/src/screens/{requests,customers}/`. Modify: `screens/issue/`, `screens/projects/`, `keys.ts`, 9a's Triage. Test: `web/tests/requests.spec.ts`

- [ ] **Step 1: Write the failing tests:** Requests is in the sidebar once there is one, and `G` then `Q` opens it; one is written down by hand from there, wherever requests are shown, and with `⌃R` anywhere; new ones first; with one key each: new issue from it (empty title, the request beside it), belongs to… (search, with likely ones on top), no, trash; many at once; who it is: "Maybe …?" and one press; a request on its issue and on its project, with "matters" as a mark and a word; a customer's page with all they asked for and what became of it; a name that is there already is said while it is typed; merge two, with which one stays and each value that will stay shown before the press; views, filters and an order: asked by more than two, by whom, what matters, the most asked for first; follow a customer; save all of a customer, an issue or a project as a table file (CSV; a field that begins with `=`, `+`, `-` or `@` is written so that no table program runs it); before details of a person are saved: "This can't be undone later"; "Forget this person" shows each thing that goes, and until when backups have it; HTML, links and pictures in a request are text; keyboard alone, VoiceOver, Lexend.
- [ ] **Step 2: Implement** as drawn. **Step 3: Commit.** `git commit -m "web: requests, who asked, and what became of them"`

### Task 8: Core and `non`: what the world may see

**Files:** Create: `crates/core/src/public.rs`, `NNNN_public.sql`, `crates/server/src/page_file.rs`, `crates/non/src/public.rs`. Test: `crates/core/tests/public.rs`, `crates/server/tests/page_file.rs`
**Interfaces. Produces:** tables `public_items(id AUTOINCREMENT, team_id, issue_id, project_id, title, words, step CHECK(step IN ('thinking','planned','now','done','wont')), place, on_page)`, `public_pages(id AUTOINCREMENT, kind CHECK(kind IN ('plan','news','request','client','document')), team_id, customer_id, name, address, reader BLOB, off_at)`, `published(page_id, n, sha, size, at, by, PRIMARY KEY(page_id, n))`, the page itself as one of 1a's files (`reader` is the locking half of its reader's key, empty for the plan);
```rust
pub struct Change { pub new: Vec<String>, pub gone: Vec<String>, pub other: Vec<(String, String)>, pub doubts: Vec<Doubt> }   // Doubt: { where_, found: Found }, with the kinds of `look_through` (9e, Task 10b), keys and passwords too. This task waits for that one and has no search of its own. Here it asks, and blacks nothing out
impl Store { pub fn page_now(&self, page: i64) -> Result<(PageText, Change), CoreError>;  pub fn publish(&self, ctx: &Ctx, page: i64, sha: &str) -> Result<u32, CoreError>; }   // `sha` of what was shown
pub fn page_file(text: &PageText, look: &PageLook) -> String;      // one HTML file: no script, no address of anybody, fonts of the reader's own device
```
**What our words are called outside,** in one table, for the plan and for a request's page:

| Here | Outside |
|---|---|
| Triage, Backlog | "Thinking about it"; on a request's page "We have it" |
| To do, and everything in a paused project | "Planned" |
| In progress, In review, Needs a check | "Being worked on" |
| Done; where the team uses 9b's releases, only once it is out | "Done" |
| Canceled | "We won't do this" |

A duplicate has the word of the one that stays. **"What is new"** (`news`) is the text that you approved in 9b's Task 16, looked through once more, and nothing else of the release. The public plan can link to it.

- [ ] **Step 1: Write the failing tests:** an item starts with empty public words, and an empty one can't be on the page; no title, number, name, branch or label of an issue is in the page (marker words in every field of an issue); what was shown is what is published, and if it changed meanwhile, it asks again; each kind of doubt is found, also in capitals, and says where; each kind of status gives its word from the table, a paused project too, and it moves by itself only with decision 5; a draft of what is new can't be published; an item in the trash leaves the page at the next yes, and until then the owner is told that it still stands there; agents write drafts (`non public TST-12 --title … --words …`) and nothing of that is on the page before the yes; the file opens without the internet, by keyboard, at 200% and on a phone, and passes the contrast check; the last 20 published versions can be looked at.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, non: a public page with words written for the public"`

### Task 8b: Web: the public page

**Files:** Create: `web/src/screens/public/`. Test: `web/tests/public.spec.ts`

- [ ] **Step 1: Write the failing tests:** the page as the world will see it, beside its editor, for the plan and for what is new; new, gone and changed lines are marked, in words too; a doubt names its place and has "Take it out" and "It is meant to be public"; an agent's draft is taken over with one press, line by line; the Mac's question comes last and says how many lines are new; "Save as a page…" uses 1b's `Desk::save_as`; earlier versions. An agent can put that file into a repository by a pull request; where it stands is the owner's plan. **Step 2: Implement. Step 3: Commit.** `git commit -m "web: write, check and save the public page"`

### Task 9: Telling those who asked

**Files:** Create: `crates/core/src/customers/answers.rs`, `NNNN_answers.sql`. Modify: `crates/wire/src/call.rs`, `desk.rs`, `screens/requests/`. Test: `crates/core/tests/answers.rs`, `web/tests/answers.spec.ts`
**Interfaces. Produces:** `answers(id AUTOINCREMENT, request_id, words, how CHECK(how IN ('mail','github','page','said')), at)`; `Desk::draft_mail(&self, to: &str, subject: &str, words: &str) -> Result<(), String>`.

- [ ] **Step 1: Write the failing tests:** when an issue with requests is Done, one line waits in the inbox: "5 people asked for this. Tell them?"; the same for a project that is finished; one with two ties waits until both are over, and says which one is; where the team uses 9b's releases it waits until the work is out, or until you press "Don't wait"; somebody who writes again: "TST-12 is done, and somebody has more to say about it", with "Open it again", and nothing opens by itself; an agent's draft is offered, marked as a draft; one text for all, and each can be changed; by mail: one draft for each person in the owner's own program, never several people in one; Nonlinear never says that it was sent: the owner presses "I sent it"; by GitHub: through stage 3's outbox, with its question; "said" for what was told in person; nobody is offered twice for the same thing; an issue that is opened again takes the line back; "We won't do this" goes the same way.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "core, web: tell the people who asked"`
- [ ] **Step 3: `CustomerChanged` in 9b's `When`,** once 9b's Task 2 is there. Modify: `crates/wire/src/rule.rs`, `automations.rs`. A customer's status, tier or size changed, they asked for something new, or something became important to them: it is set off for what they asked for. Test in `crates/core/tests/automations.rs`: `a_customer_that_changed_sets_off_a_rule_and_isnt_named` (the run, its trial and its history hold numbers and names of fields, no name, no address and no word of theirs; a stranger's new request may set off only what 9b lets an event from outside do). **Commit.** `git commit -m "core: let an automation begin when a customer changed"`

### Task 10: Prove 9d-1

- [ ] **Step 1: A fresh agent attacks** with requests: by mail, by GitHub, pasted. It wants an agent to do something, a script to run, a name to reach an agent, something private on the public page, a forgotten person to be found again. **Only on a test copy.** Each find: a failing test, its repair, the attack again.
- [ ] **Step 2 (owner): Two weeks of real use:** the capture button, and every mail about a project dropped in. How many became work? If fewer than five came in, 9d-2 isn't worth its door yet, and that is said plainly.
- [ ] **Step 3: Commit.** `git commit -m "docs: record what requests proved in real use"`

# 9d-2: the letterbox

It begins only with decision 1, and when stage 2 has been live for a month.

### Task 11: The threat model, before any of it is built

**Files:** Create: `docs/security/front.md`

- [ ] **Step 1:** Finish the table above in the form of stage 2's Task 2: for each one what they want, what stops them, what stays possible, and the test that shows it. Also: somebody who opens the form in a hostile network; somebody who posts another's name and address; a client who passes on the link; a search engine; what a court or Cloudflare could see; the owner loses the Mac; whoever has a reader's link can also make a page that looks like ours to that one reader (the standard for HPKE says so of this mode). The end is a list of what is left over, in plain sentences. **Step 2:** An agent of another model family, who didn't write it, names what is missing. **Step 3 (owner):** read the first page. **Step 4: Commit.** `git commit -m "docs: write down who could attack the letterbox and how"`

### Task 12: Trials

- [ ] **Step 1: Read first, on Cloudflare's own pages:** may one person have two free accounts (its terms)? Is no card asked for? If the first is a no: tell the owner, and stop 9d-2 here, or go on in the phone's account only after the owner has read that strangers could then stop the phone for a day.
- [ ] **Step 2: On this Mac,** with `wrangler dev --local`: HPKE's modes Base and Auth, from Safari, Chrome and Firefox to our Rust side, with the standard's examples; an address's words behind the `#` in none of what the server sees; how long the form's page takes on a slow phone.
- [ ] **Step 3 (owner, after a yes): one empty page online,** put up as in stage 2's Task 15, without data and without a door, for one question only: do the headers and the address behave as on this Mac? **Commit.** `git commit -m "docs: write down what the letterbox trials showed"`

### Task 13: The letterbox

**Files:** Create: `front/`. Modify: `.github/workflows/ci.yml` (job `front`), `scripts/check-names.sh`. Test: `front/test/{box,door}.test.ts`
**Interfaces. Produces:**
```
letters(n INTEGER PRIMARY KEY AUTOINCREMENT, form, bytes BLOB, at)      sealed; gone as soon as the Mac has said that it has them
pages(page TEXT, piece, n, of, bytes BLOB, at, off_at, PRIMARY KEY(page, n, piece))     sealed, or open for the plan, what is new and a form's questions. Pieces as in stage 2 (614,400 bytes): a row holds 8 MB
GET  /v1/page/{page}   its `n` and `of`      GET /v1/page/{page}/{n}/{piece}      POST /v1/letter/{form}      POST /v1/exchange   (the Mac: pages up and off, "taken up to"; back: letters, how many were turned away)
```
An `n` is handed out once all its pieces are there, and only then the one before it goes. Whoever was in the middle of that one asks for the page's `n` again and begins anew. One Durable Object, as in stage 2. The Mac's door is a hash that is given when it is put up. The files of the page itself are free and don't count.

- [ ] **Step 1: Write the failing tests:** an unknown page, one that is off, one whose `off_at` has passed while the Mac slept, and one that never was give the same 404 in the same time; a page of 30 MB comes out whole, also for a visitor who is reading it while a new one goes up, and never half of each; one that broke off on its way up leaves the old one there; a letter of 16 KB goes in, one more byte doesn't; a letter for a form that isn't open: refused; the 201st of a day, and the 11th within an hour while the program is awake: 429 with a sentence and the time; no address of a visitor in the storage or in an answer; the Mac's address with a wrong key: 404; 50 letters at once, none lost; a letter stays until it was taken, also for 60 days, and at 5 MB the box says that it is full and keeps what it has; an exchange that breaks in the middle gives the same letters again; headers: `default-src 'none'`, `script-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`, `no-referrer`, `nosniff`, `noindex` on all but a plan or a page of what is new that the owner opened to search engines; nothing in `src/` calls another address or uses `console`.
- [ ] **Step 2: Run** (they fail), **implement, run. Commit.** `git commit -m "front: add a letterbox that can't read its letters"`

### Task 14: The Mac's side

**Files:** Create: `crates/server/src/front/{seal,post,watch}.rs`, `crates/wire/src/front.rs`, `fixtures/front.json`. Modify: `jobs.rs`. **Stage 2's own files stay as they are:** `front/` has its own key in the Keychain and its own hourly comparison, by calling what `safe.rs`, which is there, and stage 2's `watch.rs` offer. If one of them has to change for that, stage 2's Tasks 2 and 14 are done again for that change. Test: beside each, and `crates/server/tests/front.rs` against `wrangler dev --local`
**Interfaces. Consumes:** `hpke` in the version that stage 2 pinned, its `watch.rs`, and `safe.rs`. **Produces:**
```rust
pub fn open_letter(key: &FrontKey, form: &str, bytes: &[u8]) -> Result<Letter, SealError>;      // HPKE Base, info "nonlinear front 1", aad: the form
pub struct Letter { pub v: u8, pub answers: Vec<(String, String)>, pub page: PageId, pub reader: PublicKey, pub written: Ms }
pub fn seal_page(key: &FrontKey, reader: &PublicKey, page: &PageId, n: u64, text: &[u8]) -> Result<Vec<Vec<u8>>, SealError>;   // the pieces in their order. HPKE Auth: only the reader opens them, only this Mac can have made them; aad of each: page, n, which piece, of how many
```
- [ ] **Step 1: Write the failing tests:** Rust and the browser open each other's (30 examples, the same file for both); one changed bit, another form, another page, a piece left out or in another place, an older `n` swapped in: refused, and an older page is said on the page ("This may be old"); a letter taken twice, before and after a restart and after an old backup, is one request; a letter in a wrong form, with unknown fields, with 16 KB of nothing: the trash with a reason, never a stop for the ones behind it; it asks once a minute, once in 10 minutes when nothing came for a day; without the internet nothing is lost and nothing is said more than once; a customer that was forgotten: their page is off within a minute, or as soon as there is internet; the front key only in the Keychain, and the opening half of a client's link nowhere after it was shown; the phone's post office doesn't know this one, and each goes on when the other fails.
- [ ] **Step 2: Implement, run, commit.** `git commit -m "server: open letters and put sealed answers where only their reader finds them"`

### Task 15: What a visitor sees: a form, an answer, a client's page, the plan

**Files:** Create: `front/page/`. Test: `front/test/pages.spec.ts` (Playwright: Safari's, Chrome's and Firefox's engine)

- [ ] **Step 1: Write the failing tests:** a form shows its questions, and says before the button what is kept and for how long; what was typed survives a reload and a lost connection, and is gone from that browser after it was sent; an empty one isn't sent, and says so; no HTML in a question, an answer or a name does anything; "Keep this link" with a copy button, and nothing is sent to a mail address; the answer's page: the five words, the owner's sentence, "Add something" (one more message of the same request); without its key: "This link isn't complete"; a client's page with several requests and the parts of the plan that were chosen; the plan without any key; no cookie, nobody else's script, font or picture; everything by keyboard, at 200%, with a screen reader, in light and dark.
- [ ] **Step 2: Implement. Step 3: Commit.** `git commit -m "front: a form, a private answer, a page for a client and the public plan"`

### Task 15b: What the owner sees of it

**Files:** Modify: `web/src/screens/{requests,customers,public}/`. Test: `web/tests/front.spec.ts`

- [ ] **Step 1: Write the failing tests:** open and close a form, with its link and a picture of it to print; a client's page: what is on it, exactly as they see it; the link is shown once, with "You can't see it again here, but you can make a new one"; a new link ends the old one; an answer to a request goes to its page with one press; how many letters today and how many turned away; one switch that closes the letterbox and says what visitors will then see. **Step 2: Implement. Step 3: Commit.** `git commit -m "web: open and close the letterbox and see what others see"`

### Task 16: One document for somebody outside (needs stage 7)

**Files:** Modify: `public.rs`, `front/seal.rs`, `front/page/`, stage 7's document screen, `web/src/screens/public/`. Test: `crates/core/tests/shared_documents.rs`, `front/test/document.spec.ts`. **Waits for** stage 7 and Task 15b.

- [ ] **Step 1: Write the failing tests:**
```rust
only_what_was_ticked_goes_out()                  // Linear shares the pages below too, also later ones; here a private page could slip out that way
mentions_and_links_come_out_as_words_the_owner_saw()     // issues, names of the crew, other documents; and the doubts of Task 8
a_later_change_waits_for_the_next_yes()          // "Update the shared page"
its_size_is_said_before_it_goes()                // from 5 MB on, for whoever opens it on a phone; no size is refused
it_ends_when_it_was_said_to()                    // each choice; then the reader sees "This page is no longer shared"
sharing_it_again_makes_a_new_link()              // the old one stays dead, whoever kept it
every_link_that_is_out_is_in_one_list_and_can_be_ended()     // since when, by whom, its last yes, and when it ends
```
And for the reader: to be read only, no comment, pictures inside, all by keyboard, "This page is no longer shared". **Step 2: Implement, run.** Expected: 7 in the core. **Commit.** `git commit -m "core, front: share one document with somebody outside"`

### Task 17: The attack, the yes, and going live

- [ ] **Step 1: A fresh agent, then one of another model family,** each with the program's text and a running local set: read a letter as the letterbox; swap a page; read a client's page without its link; fill it up; get a script onto the owner's window or a visitor's page; find out who sent something; reach the phone's program from here; make the owner publish something private. **Never against Cloudflare.** Each find: failing test, repair, attack again. What stays goes into `docs/security/front.md`.
- [ ] **Step 2: One page for the owner:** what opens, what was found, what is left over, how to switch it off. **Step 3 (owner): the yes, in your own words, to this page.** An older yes and silence don't count.
- [ ] **Step 4 (owner, in Terminal, an agent reads along): put it up exactly as in stage 2's Task 15,** Steps 3 to 5, but in the second account: free plan, nothing else in it, two-factor sign-in, sign in with the Keychain, put up, sign out.
- [ ] **Step 5: First with a test copy** and made-up letters, then one real form for people you know, for two weeks, then for everybody. Compare Cloudflare's numbers with ours. **Commit.** `git commit -m "docs: record the first weeks of the letterbox"`

# Last

### Task 18: Mail that comes in by itself: a rule in the Mac's Mail

**Files:** Create: `crates/non/src/mail_in.rs`, `scripts/mail-rule.applescript`. Modify: `reach.rs` and `call.rs` of 9e (`May::PutRequest`, the right to put a request in and nothing else). Test: `crates/server/tests/mail_key.rs`, `crates/non/tests/mail_in.rs`. **Waits for** Task 4, decision 6, and 9e's Tasks 2 and 3: the key of this rule is an app's key like every other one, so it stands on "Who can get in" and is closed there.

- [ ] **Step 1: Read and try first.** Apple's guide says that a rule can run a script from Mail's own scripts folder. I could read that only in a search result. If it doesn't work, this task ends here, and mails are dropped in by hand. **Step 2: Write the failing tests:** `the_mails_key_can_put_a_request_in_and_nothing_else` (goes through every action by name; it can't even read what it put in); `a_hundred_mails_at_once_are_a_hundred_requests`; `closed_it_keeps_them_for_the_next_start` (a folder of ours; nothing is thrown away, and after 7 days the owner is told); `the_same_mail_twice_is_one_request`; `what_a_program_wrote_is_left_out_and_counted` (one press takes one in after all, and the setting all of them); `an_answer_joins_its_request` (from the same address; from another one it is only suggested); `my_own_mail_makes_no_customer`. **Step 3: Implement.** `non request --mail -` with that key. The owner sees the script and puts it there; Nonlinear changes nothing in Mail. **Commit.** `git commit -m "non: take a mail that the Mac's own Mail hands over"`

### Task 18b: Mail through a domain that the owner has already

**Files:** Create: `front/src/mail.ts`. Modify: `front/wrangler.jsonc`, `docs/security/front.md`, `front/post.rs`. Test: `front/test/mail.test.ts`, `crates/server/tests/front_mail.rs`. **Waits for** Task 17 and decision 6.

- [ ] **Step 1: Write the failing tests:** a mail of up to 1 MB is sealed for the Mac and kept nowhere else; a bigger one goes back to its sender with a sentence; one for an unknown address is refused; an address for each team and each template of 9a; the limits of the letterbox count for mails too; what a program wrote by itself, and answers, go as in Task 18; nothing goes out from there, no answer and no "we have it"; the 10 ms of the free plan are enough for 1 MB (measured; else a smaller limit). **Step 2: Implement,** and say in the threat model that Cloudflare sees such a mail before it is sealed. A change to the letterbox needs Tasks 11 and 17 again for that change. **Commit.** `git commit -m "front: take mails for a domain that is there already"`

### Task 19: Photos and files from the phone

**Files:** Modify: `crates/wire/src/phone.rs`, `phone_mail.rs`, `web/src/phone/outbox.ts`, `docs/security/phone.md`. Test: `web/tests/phone/photo.spec.ts`. **Waits for** stage 2 being live, Task 3, and stage 7's Task 21, which builds the one way for big things from the phone. If this is wanted before the pages, that part of Task 21 is built first, by itself.

- [ ] **Step 1: Write the failing tests:** a photo or a picture from the library, with one sentence, becomes a new issue, a comment or a request; 6 MB over a connection that breaks 20 times arrive once; the place where a photo was taken is removed from it on the phone; without internet it waits, and says so; half a file never becomes an attachment. **Step 2: Implement.** The pieces, the disk and the largest size are those of that way, and the online copy stays as it is. **Commit.** `git commit -m "core, web: send a photo from the phone"`

### Task 20: What makes little sense for one person

Each row is a pull request of its own.

| What | Files | Test | Waits for |
|---|---|---|---|
| "Let me know when it's there" at a line of the public plan. Behind each press stands somebody who gets an answer, which no vote can say | `front/`, `public.rs` | `whoever_waits_is_a_request_tied_to_that_line` | Task 17 |
| Votes on the public plan, one for each browser, shown to the owner as "about", never in an order of ours | `front/`, `public.rs`, `screens/public/` | `a_vote_changes_no_order_and_is_called_about` | decision 7, Task 17 |
| A file with a request through the form, pictures only, up to 2 MB, off at first | `front/`, `front/seal.rs`, `requests.rs` | `a_file_is_kept_only_after_a_tick` | Task 17 again |
| "Are you human?" by Turnstile, if junk becomes a trouble | `front/` | `without_the_answer_no_letter_goes_in` | a yes: a script and a call to Cloudflare |
| Forms for colleagues behind a company's sign-in, grouped on pages | `front/`, 9a's forms | `without_the_sign_in_no_form_is_shown` | 9f |
| Status, plan, size and income of a customer from a support program, kept in step | `customers/who.rs` | `what_the_owner_wrote_is_never_overwritten` | 9e |
| Requests from Slack, Discord, Teams and support programs | they call `add_request` | `every_door_ends_in_the_same_request` | 9e |
| **Answers by mail, sent by Nonlinear itself, and "we have it" by mail.** It stays off and says why: every free way that I found sends only to addresses that are your own | `customers/answers.rs` | `off_without_a_way_to_send_and_it_says_so` | a free way to send; a yes |
| Guests, and people a project is shared with, see nothing of customers at first. A tick for each person: "These people gave their name to you, and not to them." The words of a request can be ticked without the names | `access.rs` | `a_guest_sees_no_customer_and_no_count`, `words_without_names` | 9f |
| What was asked for, by month and kind | 9b's reports | `requests_are_counted_without_names` | 9b |
| The same wish found in many requests by itself, as Linear announced under the name Signals | none yet | none yet | Watch, then decide |

## What this plan leaves for later

Requests on the phone (they aren't in its copy yet; a line there means people's details leave the Mac, so ask first). An API for requests (9e). Translation of a request into the owner's language (6a, by the orchestrator's chat). Turning the speech in a recording into text (9h, Task 34). A page in the look of a client's own company.

## Read for this plan, on 2026-12-26

- **In full,** through Linear's documentation tool: `linear.app/docs/customer-requests`, `/linear-asks`, `/linear-asks-email`, `/linear-asks-web-forms`, `/linear-asks-slack`, `/creating-issues` (mail to a team or a template), `/issue-templates` (forms), `/members-roles`, `/documents` (sharing by link).
- **Through a summary of the page,** so read again before relying on it: Cloudflare: mail prices (receiving unlimited; sending on the free plan only to confirmed addresses), receiving needs Cloudflare's DNS, what a mail program there can do, Turnstile's plans and its call to `challenges.cloudflare.com`; GitHub's form fields ("public preview"); GitHub Pages' limits; `docs.rs/hpke` 0.15.3 (`OpModeS::Base`; its Auth mode has to be read). `crates.io`: `mail-parser` 1.1.2, Rust 1.98 or newer. The Mac's own manual of `screencapture`.
- **On 2026-12-29, word for word:** Linear's pages on customer requests, on customers for developers, on issues by mail and on documents, and its changelog's entries about them; GitHub's form fields (`upload` is one; the whole form is still a public preview); Cloudflare's limits (8 MB for a row); RFC 3834 (`Auto-Submitted`); the Mac's manuals of `screencapture` (`-g` for sound) and `avconvert`.
- **From stage 2's plan:** Cloudflare's free limits and how an account is set up.
- **Not found:** whether one person may have two free accounts at Cloudflare; whether Turnstile takes a `workers.dev` address; a page of Linear's on a public roadmap or a client portal. As far as I could see, it has neither.
