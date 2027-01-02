//! Saying what to edit, and what an edit left in the history.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use nonlinear_core::testing::{self, Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, Basics, Change, CopyKind, CoreError, Ctx, Edit, Field, Had, IssueRow, NewCrew,
    NewProject, ProjectView, Rows, SignOn, What,
};
use serde_json::{Value, json};

use super::{create, led_by, new_issue, newest_event};

pub fn change(field: Field, from: Value, to: Value) -> Change {
    Change { field, from, to }
}

pub fn edit(what: What, field: Field, from: Value, to: Value) -> Edit {
    let changes = vec![change(field, from, to)];
    Edit { what, changes }
}

/// One change to an issue, by the owner. A status number alone means nobody had it.
pub fn set(
    b: &Bench,
    id: &str,
    field: Field,
    from: Value,
    to: Value,
) -> Result<Vec<i64>, CoreError> {
    change_it(b, What::Issue(id.into()), field, from, to)
}

/// The status and the claim must come from the same look at the card.
pub fn status_from(card: &IssueRow) -> Value {
    json!({ "status": card.status, "had": had(card) })
}

/// Drags a card, as somebody does who sees where it is and who has it.
pub fn drag(b: &Bench, id: &str, to: i64, after: Option<&str>) -> Result<Vec<i64>, CoreError> {
    let card = row(b, id);
    b.store.place(
        &owner_ctx(),
        id,
        card.status,
        to,
        after,
        had(&card).as_ref(),
    )
}

/// Who has an issue, as its card says it.
fn had(card: &IssueRow) -> Option<Had> {
    let claim = card.claim.as_ref()?;
    Some(Had {
        crew: claim.crew.clone(),
        since: claim.since,
    })
}

/// One change to anything, by the owner.
pub fn change_it(
    b: &Bench,
    what: What,
    field: Field,
    from: Value,
    to: Value,
) -> Result<Vec<i64>, CoreError> {
    b.store.edit(&owner_ctx(), &[edit(what, field, from, to)])
}

/// One change by the owner, who says yes on hearing how many would lose a label by it. A
/// refusal is fine too.
pub fn edit_and_say_yes(b: &Bench, edit: Edit) {
    let first = b.store.edit(&owner_ctx(), std::slice::from_ref(&edit));
    if let Err(CoreError::Changed { now, .. }) = first {
        let mut again = edit;
        again.changes[0].from = now;
        let _ = b.store.edit(&owner_ctx(), &[again]);
    }
}

pub fn basics(b: &Bench) -> Basics {
    b.store.basics(CopyKind::Test).unwrap()
}

pub fn project(b: &Bench, id: i64) -> ProjectView {
    let projects = basics(b).projects;
    projects.into_iter().find(|one| one.id == id).unwrap()
}

pub fn new_project(name: &str) -> NewProject {
    NewProject {
        team: "TST".into(),
        name: name.into(),
        goal: String::new(),
        color: None,
        state: None,
        priority: 0,
        lead: None,
        starts_on: None,
        due_on: None,
    }
}

/// An agent on shift that works in these teams only.
pub fn agent_in(b: &Bench, name: &str, teams: &[&str]) -> Agent {
    let new = NewCrew {
        name: name.into(),
        family: "one".into(),
        portrait: None,
        strengths: String::new(),
        account_label: None,
        teams: teams.iter().map(|team| (*team).into()).collect(),
    };
    let (id, key) = b.store.add_crew(&owner_ctx(), new).unwrap();
    let folder = b.dir.path().join(name);
    std::fs::create_dir_all(&folder).unwrap();
    let ctx = Ctx {
        actor: Actor::Crew(id),
        session: None,
        request_id: None,
    };
    let on = SignOn {
        program: "test".into(),
        folder,
        worktree: None,
        external_id: None,
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let session = b.store.sign_on(&ctx, on).unwrap();
    Agent { id, key, session }
}

/// The words of a refusal of something that makes no sense.
pub fn invalid<T: std::fmt::Debug>(result: Result<T, CoreError>) -> String {
    match result {
        Err(CoreError::Invalid(message) | CoreError::InvalidField { message, .. }) => message,
        other => panic!("not refused as invalid: {other:?}"),
    }
}

/// What a refusal says that somebody was quicker with.
pub fn changed<T: std::fmt::Debug>(result: Result<T, CoreError>) -> (String, Field, Value) {
    match result {
        Err(CoreError::Changed {
            what, field, now, ..
        }) => (what, field, now),
        other => panic!("not refused because of a change: {other:?}"),
    }
}

pub fn add(items: Value) -> Value {
    json!({ "add": items, "remove": [] })
}

pub fn remove(items: Value) -> Value {
    json!({ "add": [], "remove": items })
}

pub fn row(b: &Bench, id: &str) -> IssueRow {
    let page = b.store.rows(Rows::These(vec![id.into()])).unwrap();
    assert_eq!(page.rows.len(), 1, "{id}");
    page.rows[0].clone()
}

/// The issues of a column, from the top.
pub fn column(b: &Bench, status: i64) -> Vec<String> {
    let page = b.store.rows(Rows::Current { team: None });
    let mut rows = page.unwrap().rows;
    rows.retain(|row| row.status == status);
    rows.sort_by(|a, b| a.order.total_cmp(&b.order));
    rows.into_iter().map(|row| row.id).collect()
}

/// The number of a team's first status of a kind.
pub fn status(b: &Bench, team: &str, kind: &str) -> i64 {
    let team = basics(b)
        .teams
        .into_iter()
        .find(|t| t.prefix == team)
        .unwrap();
    let of_kind = |status: &&nonlinear_core::StatusView| status.kind == kind && !status.hidden;
    team.statuses.iter().find(of_kind).unwrap().id
}

/// An event as it is stored.
#[derive(Debug, Clone, PartialEq)]
pub struct Event {
    pub id: i64,
    pub actor: String,
    pub kind: String,
    pub issue: Option<i64>,
    pub before: Value,
    pub after: Value,
}

/// The events after this one, oldest first.
pub fn events_after(b: &Bench, at: i64) -> Vec<Event> {
    b.store
        .read(|c| {
            let mut statement = c.prepare(
                "SELECT id, actor, kind, issue_id, before, after FROM events
                 WHERE id > ?1 ORDER BY id",
            )?;
            let read = |text: String| serde_json::from_str(&text).unwrap();
            let events = statement
                .query_map([at], |r| {
                    Ok(Event {
                        id: r.get(0)?,
                        actor: r.get(1)?,
                        kind: r.get(2)?,
                        issue: r.get(3)?,
                        before: read(r.get(4)?),
                        after: read(r.get(5)?),
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(events)
        })
        .unwrap()
}

/// What a change leaves in the history.
pub fn left<T>(b: &Bench, change: impl FnOnce() -> T) -> (T, Vec<Event>) {
    let at = newest_event(b);
    let done = change();
    (done, events_after(b, at))
}

/// Only what kind each is.
pub fn kinds(events: &[Event]) -> Vec<&str> {
    events.iter().map(|event| event.kind.as_str()).collect()
}

/// Takes back what these events did, made only from what they say: the last one first, and
/// all of it or nothing. Those that aren't about fields are left out.
pub fn take_back(b: &Bench, events: &[Event]) -> Result<(), CoreError> {
    let ways: Vec<(i64, Edit)> = events
        .iter()
        .rev()
        .filter_map(|event| Some((event.id, way_back(b, event)?)))
        .collect();
    let numbers: Vec<i64> = ways.iter().map(|(event, _)| *event).collect();
    b.store.write(&owner_ctx(), "undo", &numbers, |tx| {
        for (event, back) in &ways {
            testing::take_back(tx, *event, back)?;
        }
        Ok(())
    })
}

/// The edit that takes an event back: from what is after to what is before.
fn way_back(b: &Bench, event: &Event) -> Option<Edit> {
    let fields = event.after["fields"].as_object()?;
    let number = |name: &str| event.after[name].as_i64();
    let what = None
        .or(number("project").map(What::Project))
        .or(number("status").map(What::Status))
        .or(number("label").map(What::Label))
        .or(number("crew").map(What::Crew))
        .or(number("brain").map(What::Fact))
        .or(number("comment").map(What::Comment))
        .or(number("canvas").map(What::Canvas))
        .or(number("team").map(|id| What::Team(prefix_of(b, id))))
        .unwrap_or_else(|| What::Issue(id_of(b, event.issue.unwrap())));
    let changes = fields.iter().map(|(name, now)| Change {
        field: serde_json::from_value(json!(name)).unwrap(),
        from: now.clone(),
        to: event.before["fields"][name].clone(),
    });
    let changes = changes.collect();
    Some(Edit { what, changes })
}

fn text(b: &Bench, sql: &str, id: i64) -> String {
    b.store
        .read(|c| Ok(c.query_row(sql, [id], |r| r.get(0))?))
        .unwrap()
}

fn prefix_of(b: &Bench, team: i64) -> String {
    text(b, "SELECT prefix FROM teams WHERE id = ?1", team)
}

pub fn id_of(b: &Bench, issue: i64) -> String {
    let sql = "SELECT prefix || '-' || number FROM issues
               JOIN teams ON teams.id = team_id WHERE issues.id = ?1";
    text(b, sql, issue)
}

/// A bench with an issue that has one of everything, another one, a project, a label
/// and an agent, and for each field of an issue a change that can be made to it.
pub fn every_field_of_an_issue() -> (Bench, Agent, Vec<(Field, Value, Value)>) {
    let b = Bench::quick();
    let a = b.agent("agent-a", "one");
    led_by(&b, a.id);
    let mut new = new_issue("An issue");
    new.kind = Some("bug".into());
    new.done_means = vec!["It works.".into(), "It is fast.".into()];
    let id = create(&b, new);
    b.issue("Another issue");
    b.store.add_label(&owner_ctx(), "TST-2", "Red").unwrap();
    b.store.stuck(&owner_ctx(), &id, Some("No idea.")).unwrap();
    change_it(
        &b,
        What::Team("TST".into()),
        Field::Cycles,
        Value::Null,
        json!({"weeks":1,"weekday":1,"ahead":1,"carry":true}),
    )
    .unwrap();
    let line = |at: usize| b.store.view_issue(&id).unwrap().done_means[at].id;
    let (first, second) = (line(0), line(1));
    let lines = json!([
        { "id": first, "text": "It works." }, { "id": second, "text": "It is fast." }
    ]);
    let other_lines = json!([{ "id": second, "text": "It is quick." }, { "text": "It is new." }]);
    let cases = vec![
        (Field::Title, json!("An issue"), json!("Another title")),
        (Field::Description, json!(""), json!("Some words.")),
        (Field::Type, json!("bug"), json!("docs")),
        (Field::Area, json!(null), json!("An area")),
        (
            Field::Status,
            json!(status(&b, "TST", "todo")),
            json!(status(&b, "TST", "review")),
        ),
        (Field::Priority, json!(0), json!(2)),
        (Field::Estimate, json!(null), json!(2.5)),
        (Field::Cycle, json!(null), json!(1)),
        (Field::StartsOn, json!(null), json!("2026-12-01")),
        (Field::DueOn, json!(null), json!("2026-12-31")),
        (Field::Project, json!(null), json!(1)),
        (Field::Parent, json!(null), json!("TST-2")),
        (Field::ProofLevel, json!(null), json!("owner")),
        (Field::Touches, json!([]), json!(["src/a.rs", "docs"])),
        (
            Field::Owners,
            remove(json!(["owner", "agent-a"])),
            add(json!(["owner", "agent-a"])),
        ),
        (Field::Labels, remove(json!([1])), add(json!([1]))),
        (Field::DoneMeans, lines, other_lines),
        (Field::Order, json!(row(&b, &id).order), json!(17.25)),
        (Field::Flagged, json!(false), json!(true)),
        (Field::NotStuck, json!("No idea."), json!(null)),
    ];
    (b, a, cases)
}

/// Custom fields have their own history format and edit cases in yours.rs.
pub fn issue_fields() -> (Bench, Agent, Vec<Field>) {
    let (b, a, cases) = every_field_of_an_issue();
    let mut fields: Vec<_> = cases.into_iter().map(|case| case.0).collect();
    fields.push(Field::Own);
    // One needs a project first. `projects.rs` and `undo.rs` hold what it does.
    fields.push(Field::Milestone);
    (b, a, fields)
}

/// Everything about everything, as it is stored, without the history and what only says
/// when something changed.
pub fn all_there_is(b: &Bench) -> Value {
    let table = |name: &str, columns: &str, order: &str| -> Value {
        let sql = format!(
            "SELECT json_group_array(json(line)) FROM
                 (SELECT json_object({columns}) AS line FROM {name} ORDER BY {order})"
        );
        let found: String = b
            .store
            .read(|c| Ok(c.query_row(&sql, [], |r| r.get(0))?))
            .unwrap();
        serde_json::from_str(&found).unwrap()
    };
    let columns = |table: &str, without: &[&str]| -> String {
        b.store
            .read(|c| {
                let mut statement = c.prepare("SELECT name FROM pragma_table_info(?1)")?;
                let names = statement
                    .query_map([table], |r| r.get::<_, String>(0))?
                    .collect::<Result<Vec<_>, _>>()?;
                let names = names
                    .iter()
                    .filter(|name| !without.contains(&name.as_str()));
                let pairs: Vec<String> = names.map(|n| format!("'{n}', \"{n}\"")).collect();
                Ok(pairs.join(", "))
            })
            .unwrap()
    };
    let mut all = json!({});
    for (name, without, order) in [
        ("teams", &[][..], "id"),
        ("who_checks", &[], "team_id, project_id, type"),
        ("statuses", &[], "id"),
        ("crew", &[], "id"),
        ("crew_teams", &[], "crew_id, team_id"),
        ("projects", &[], "id"),
        ("project_roles", &[], "project_id"),
        ("project_labels", &["id"], "project_id, label_id"),
        ("issues", &["updated_at"], "id"),
        ("done_means", &[], "issue_id, position"),
        ("issue_owners", &[], "issue_id, crew_id"),
        ("issue_labels", &["id"], "issue_id, label_id"),
        ("labels", &[], "id"),
        ("relations", &["id"], "from_id, to_id, kind"),
        (
            "named",
            &["named_at"],
            "from_issue, comment_id, to_issue, times",
        ),
        ("not_related", &[], "from_issue, to_issue"),
        ("links", &[], "id"),
        ("project_teams", &[], "project_id, team_id"),
        ("people", &[], "id"),
        ("imported_history", &[], "id"),
        ("imported_ids", &["hash"], "source,kind,theirs,team_id"),
        ("import_waiting", &["relation_hash"], "source,kind,theirs"),
        ("import_raw", &[], "source,kind,id"),
        ("import_refs", &[], "source,kind,id,parent"),
        ("import_removed", &[], "source,kind,id"),
        ("import_marks", &[], "source,kind,of"),
        ("comments", &[], "id"),
        ("messages", &[], "id"),
        ("attachments", &[], "id"),
        ("attachment_versions", &[], "id"),
        // When a brief last held a line, and whose, is noted by looking at one.
        ("brain", &["last_used_at", "last_used_by"], "id"),
        ("pages", &[], "id"),
        ("docs_folders", &["revision"], "id"),
        ("docs_changes", &[], "id"),
        ("page_links", &[], "page_id, name"),
        (
            "text_page_links",
            &[],
            "issue_id, comment_id, message_id, note_id, reply_id, name",
        ),
        ("page_versions", &[], "page_id, version"),
        ("page_texts", &[], "sha"),
        ("page_beside", &[], "id"),
        ("canvases", &["change_no"], "id"),
        // How far a chat has it is nobody's decision.
        (
            "canvas_links",
            &["sent"],
            "canvas_id, to_kind, to_ref, thing",
        ),
        ("notes", &[], "id"),
        ("note_replies", &[], "id"),
        ("note_seen", &[], "note_id, who"),
        ("templates", &[], "id"),
        ("house_rules", &["version"], "id"),
        ("project_links", &[], "then_id, first_id"),
        ("updates", &[], "id"),
        ("looks", &[], "id"),
        ("fonts", &[], "id"),
        ("font_files", &[], "id"),
        ("chats", &[], "id"),
        ("other_talks", &[], "chat_id"),
        ("chat_retention", &["revision"], "id"),
        ("chat_said", &[], "id"),
        ("chat_offers", &["choice_event"], "answer"),
        ("chat_files", &[], "id"),
        ("chat_turn_files", &[], "said_id, position"),
        ("tuning_usual", &[], "program, model"),
        ("mac_engines", &[], "id"),
        ("mac_models", &[], "id"),
        ("own_tokens", &[], "day, mac_model, what"),
        ("cycles", &[], "id"),
        ("initiative_projects", &[], "initiative, project"),
        ("search", &[], "rowid"),
        ("search_chats", &[], "rowid"),
    ] {
        all[name] = table(name, &columns(name, without), order);
    }
    // Undoing creation leaves the view or field in Trash. Clearing a value leaves its row.
    for name in ["saved_views", "own_fields", "milestones"] {
        all[name] = table(
            &format!("{name} WHERE trashed_at IS NULL"),
            &columns(name, &["revision"]),
            "id",
        );
    }
    for name in ["automations", "initiatives"] {
        all[name] = table(
            &format!("{name} WHERE trashed_at IS NULL"),
            &columns(name, &[]),
            "id",
        );
    }
    all["issue_fields"] = table(
        "issue_fields WHERE value IS NOT NULL",
        &columns("issue_fields", &[]),
        "issue_id, field_id",
    );
    // Undo saves a new revision of the same shapes.
    all["shapes"] = table(
        "canvas_things WHERE gone=0",
        "'canvas',canvas_id,'number',n,'body',json_remove(thing,'$.body.version','$.body.versionNonce','$.by','$.change')",
        "canvas_id,n",
    );
    all
}

/// What differs between two of those, for a message somebody can read.
pub fn difference(before: &Value, after: &Value) -> Vec<String> {
    let mut found = Vec::new();
    for (name, rows) in before.as_object().unwrap() {
        if rows != &after[name] {
            found.push(format!("{name}:\n  {rows}\n  {}", after[name]));
        }
    }
    found
}

/// Holds that something was refused and that nothing at all is another than before.
pub fn nothing_changes<T: std::fmt::Debug>(
    b: &Bench,
    ctx: &Ctx,
    try_it: impl FnOnce(&Ctx) -> Result<T, CoreError>,
) -> CoreError {
    let (before, at) = (all_there_is(b), newest_event(b));
    let error = try_it(ctx).unwrap_err();
    assert_eq!(difference(&before, &all_there_is(b)), [""; 0]);
    assert_eq!(newest_event(b), at);
    error
}

/// An existing lead on the first project. Nothing starts a program.
pub fn lead_chat(b: &Bench) -> i64 {
    let lead = b.store.orchestrator(1).unwrap().unwrap();
    let new = nonlinear_core::NewChat {
        place: nonlinear_core::ChatPlace::Account {
            program: nonlinear_core::AiProgram::Codex,
            account: None,
        },
        model: "model-a".into(),
    };
    b.store
        .lead_chat(
            &owner_ctx(),
            1,
            lead.crew,
            1,
            Some(&new),
            &Default::default(),
        )
        .unwrap()
}

pub fn suggest(b: &Bench, chat: i64, words: &str, proposal: Value) -> i64 {
    let said = b.store.chat_say(&owner_ctx(), chat, words, &[]).unwrap();
    suggested(b, said, proposal)
}

pub fn suggest_notes(b: &Bench, chat: i64, words: &str, proposal: Value) -> i64 {
    let said = b
        .store
        .chat_reply(
            &owner_ctx(),
            chat,
            words,
            &[],
            &[],
            Some(nonlinear_wire::ChatPurpose::Notes),
        )
        .unwrap()
        .said;
    suggested(b, said, proposal)
}

fn suggested(b: &Bench, said: i64, proposal: Value) -> i64 {
    let answer = b.store.chat_take(said).unwrap().unwrap();
    let words = format!("Here’s my suggestion.\n```nonlinear\n{proposal}\n```");
    b.store.chat_add(&[(answer, words)]).unwrap();
    b.store
        .chat_said(answer, nonlinear_core::SaidState::Whole)
        .unwrap();
    answer
}
