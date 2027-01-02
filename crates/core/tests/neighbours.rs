//! What stays when something is removed from the trash for good: whatever lies beside it and
//! says the same, down to each value in the database.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::collections::BTreeMap;

use common::bin::{attach, empty, files, trash};
use common::edits::{add, change_it, new_project};
use common::{create, new_issue, question};
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{Field, NewHandoff, NewLabel, TrashKind, What};
use rusqlite::types::Value as Stored;
use serde_json::{Value, json};

const SAID: &str = "It works.";
/// With the same words as a line of its own, and as a part of one.
const MORE: &str = "It works.\nAnd more. It works. Or so.";

/// Everything of one kind, on or in each other.
struct Twin {
    team: &'static str,
    project: i64,
    label: i64,
    /// On the project, and on the issue `ID`.
    fact: i64,
    issue: String,
    /// Three on the issue: with the words, with the same ones, and with more around them.
    comments: Vec<i64>,
    /// Two on the issue, with the same name and what is in them.
    files: Vec<i64>,
    /// A chat with a model, in which the same was asked and answered.
    template: i64,
    chat: i64,
    page: i64,
}

/// Two teams with the same in each, made side by side.
fn twins() -> (Bench, [Twin; 2]) {
    let b = Bench::quick();
    let owner = owner_ctx;
    let agents = ["agent-a", "agent-c"].map(|name| b.agent(name, name));
    let twins = ["ONE", "TWO"].map(|team| {
        b.store.add_team(&owner(), team, SAID).unwrap();
        let mut project = new_project(SAID);
        (project.team, project.goal) = (team.into(), SAID.into());
        let project = b.store.add_project(&owner(), project).unwrap();
        let label = NewLabel {
            team: Some(team.into()),
            group: Some("Size".into()),
            name: "Big".into(),
            color: None,
        };
        let label = b.store.add_label_to_team(&owner(), label).unwrap();
        let on = What::Project(project);
        change_it(&b, on, Field::Labels, json!(null), add(json!([label]))).unwrap();
        let learn = |project| {
            b.store
                .learn(&owner(), "rule", SAID, None, project)
                .unwrap()
        };
        learn(None);
        let new = nonlinear_core::NewChat {
            place: nonlinear_core::ChatPlace::Account {
                program: nonlinear_core::AiProgram::Codex,
                account: None,
            },
            model: "model-a".into(),
        };
        let chat = b.store.chat_new(&owner(), &new).unwrap();
        let asked = b.store.chat_say(&owner(), chat, SAID, &[]).unwrap();
        let coming = b.store.chat_take(asked).unwrap().unwrap();
        b.store.chat_add(&[(coming, SAID.into())]).unwrap();
        let whole = nonlinear_core::SaidState::Whole;
        assert!(b.store.chat_said(coming, whole).unwrap());
        let template = nonlinear_wire::IssueTemplate {
            shape: nonlinear_wire::IssueShape {
                project: Some(project),
                labels: vec!["size › Big".into()],
                ..Default::default()
            },
            team: Some(team.into()),
            name: SAID.into(),
            ..Default::default()
        };
        Twin {
            page: b
                .store
                .new_page(
                    &owner(),
                    &nonlinear_wire::NewPage {
                        name: SAID.into(),
                        text: SAID.into(),
                        ..Default::default()
                    },
                )
                .unwrap(),
            template: b.store.save_template(&owner(), None, &template).unwrap().id,
            chat,
            team,
            project,
            label,
            fact: learn(Some(project)),
            issue: String::new(),
            comments: Vec::new(),
            files: Vec::new(),
        }
    });
    let twins = twins.map(|twin| with_an_issue(&b, &agents, twin));
    (b, twins)
}

/// An issue with one of everything, in the project.
fn with_an_issue(b: &Bench, [a, c]: &[Agent; 2], twin: Twin) -> Twin {
    let owner = owner_ctx;
    let one = |parent: Option<&String>| {
        let mut new = new_issue(SAID);
        new.team = Some(twin.team.into());
        new.parent = parent.cloned();
        new.description = SAID.into();
        new.area = Some("Here".into());
        new.kind = Some("bug".into());
        new.labels = vec!["Size › Big".into()];
        new.done_means = vec![SAID.into(), MORE.into()];
        new.touches = vec!["src".into()];
        create(b, new)
    };
    let above = one(None);
    let id = one(Some(&above));
    let (_below, beside) = (one(Some(&id)), one(Some(&above)));
    for (from, to) in [(&id, &beside), (&above, &id), (&above, &beside)] {
        b.store.relate(&owner(), from, "blocks", to).unwrap();
    }
    for id in [&id, &beside] {
        let set = |field, from, to| {
            change_it(b, What::Issue(id.clone()), field, from, to).unwrap();
        };
        set(Field::Project, json!(null), json!(twin.project));
        set(Field::Owners, json!(null), add(json!(["owner", "agent-a"])));
        set(Field::Title, json!(SAID), json!("It works. Or so."));
        b.store.stuck(&owner(), id, Some(SAID)).unwrap();
        b.store.stuck(&owner(), id, None).unwrap();
    }
    let handoff = |works: &str| NewHandoff {
        tried: MORE.into(),
        works: works.into(),
        next: SAID.into(),
        branch: None,
    };
    let mut comments = Vec::new();
    for id in [&beside, &id] {
        // The first one writes a handoff by hand, the next one only comments.
        b.store.claim(&a.ctx(), id, true, &[]).unwrap();
        b.store.handoff(&a.ctx(), id, handoff(SAID)).unwrap();
        b.store.unclaim(&a.ctx(), id, Some(SAID)).unwrap();
        b.store.claim(&c.ctx(), id, true, &[]).unwrap();
        comments = [SAID, SAID, MORE]
            .map(|words| b.store.comment(&c.ctx(), id, words).unwrap())
            .into();
        b.store.prove(&c.ctx(), id, Some(1), SAID, None).unwrap();
        b.store.unclaim(&c.ctx(), id, Some(SAID)).unwrap();
        // One question has an answer, one waits.
        b.store.claim(&a.ctx(), id, true, &[]).unwrap();
        for answer in [Some(SAID), None] {
            let mut ask = question(id);
            ask.question = SAID.into();
            let ask = b.store.ask(&a.ctx(), ask).unwrap();
            if let Some(answer) = answer {
                b.store.answer(&owner(), ask, answer).unwrap();
            }
        }
        b.store.done(&a.ctx(), id, SAID).unwrap();
        b.store.check(&owner(), id, false, SAID).unwrap();
    }
    let files = ["a.txt", "b.txt"].map(|name| {
        let words = format!("{SAID} {}", twin.team);
        attach(b, &owner(), &beside, name, words.as_bytes());
        attach(b, &owner(), &id, name, words.as_bytes())
    });
    Twin {
        issue: id,
        comments,
        files: files.into(),
        ..twin
    }
}

// ---- The whole database ----

/// A row by its table and what it goes by there.
type Row = (String, String);
/// Every value of every row, by its column.
type All = BTreeMap<Row, BTreeMap<String, Stored>>;

fn all(b: &Bench) -> All {
    let read = b.store.read(|conn| {
        let mut statement = conn.prepare(
            "SELECT name, (SELECT group_concat(key.name, ' || '' '' || ' ORDER BY pk)
                 FROM pragma_table_info(list.name) key WHERE pk > 0)
             FROM pragma_table_list list
             WHERE schema = 'main' AND type IN ('table', 'virtual') AND name NOT LIKE 'sqlite_%'",
        )?;
        let tables = statement.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        let tables: Vec<(String, Option<String>)> = tables.collect::<Result<_, _>>()?;
        let mut all = All::new();
        for (table, key) in tables {
            let key = match table.as_str() {
                "relations" => "from_id || ' ' || to_id || ' ' || kind",
                "search" => "kind || ' ' || ref",
                _ => key.as_deref().unwrap_or("rowid"),
            };
            let sql = format!("SELECT CAST({key} AS TEXT), * FROM \"{table}\"");
            let mut statement = conn.prepare(&sql)?;
            let columns: Vec<String> = statement.column_names().map(Into::into).collect();
            let mut rows = statement.query([])?;
            while let Some(row) = rows.next()? {
                let values = columns.iter().enumerate().skip(1);
                let values = values.map(|(at, column)| Ok((column.clone(), row.get(at)?)));
                let values = values.collect::<rusqlite::Result<_>>()?;
                let was = all.insert((table.clone(), row.get(0)?), values);
                assert_eq!(was, None, "two rows are taken for one in {table}");
            }
        }
        Ok(all)
    });
    read.unwrap()
}

/// The rows that were there before and aren't what they were, and which columns changed. None
/// for a row that is gone.
fn changed<'a>(before: &'a All, after: &All) -> BTreeMap<&'a Row, Vec<&'a str>> {
    let mut found = BTreeMap::new();
    for (row, was) in before {
        let columns: Vec<&str> = match after.get(row) {
            None => Vec::new(),
            Some(is) => {
                let columns = was.iter().filter(|(column, value)| is[*column] != **value);
                columns.map(|(column, _)| &**column).collect()
            }
        };
        if !columns.is_empty() || !after.contains_key(row) {
            found.insert(row, columns);
        }
    }
    found
}

/// The same as text, with the rows together that changed in the same way. Without the history
/// and the saved replies, which are looked at by themselves.
fn in_short(changed: &BTreeMap<&Row, Vec<&str>>) -> Vec<String> {
    let mut found: BTreeMap<(&str, String), Vec<&str>> = BTreeMap::new();
    for ((table, key), columns) in changed {
        let columns = match columns.as_slice() {
            [] => "gone".into(),
            columns => columns.join(" "),
        };
        if !["events", "requests"].contains(&&**table) {
            found.entry((table, columns)).or_default().push(key);
        }
    }
    let number = |key: &&str| key.parse::<i64>().unwrap_or_default();
    let line = |((table, columns), mut keys): ((&str, String), Vec<&str>)| {
        keys.sort_by_key(number);
        format!("{table} {}: {columns}", keys.join(", "))
    };
    found.into_iter().map(line).collect()
}

/// What this event says about a thing, by the name that events have for its kind.
fn number_in(event: &BTreeMap<String, Stored>, name: &str) -> Option<i64> {
    let side = |side: &str| -> Option<i64> {
        let side: Value = serde_json::from_str(text(&event[side])).unwrap();
        side[name].as_i64()
    };
    side("after").or(side("before"))
}

fn text(value: &Stored) -> &str {
    match value {
        Stored::Text(text) => text,
        other => panic!("{other:?}"),
    }
}

/// Which events are about something that is gone: all that were on an issue, and what says
/// what became of a thing itself. Who made a fact and who put it in the trash has no words.
fn events_about(before: &All, changed: &BTreeMap<&Row, Vec<&str>>) -> Vec<String> {
    let mut gone: Vec<(&str, i64)> = Vec::new();
    for ((table, id), columns) in changed {
        let name = match table.as_str() {
            "attachment_versions" => continue,
            "canvases" => "canvas",
            "statuses" => "status",
            "saved_views" => "view",
            "brain" => "brain",
            table => &table[..table.len() - 1],
        };
        if columns.contains(&"emptied_at") {
            gone.push((name, id.parse().unwrap()));
        }
    }
    let events = before.iter().filter(|((table, _), _)| table == "events");
    let about = events.filter(|(_, event)| {
        let kind = text(&event["kind"]);
        let (of, what) = kind.split_once('.').unwrap();
        let its_issue = match event["issue_id"] {
            Stored::Integer(issue) => gone.contains(&("issue", issue)),
            _ => false,
        };
        let names = |name: &str| {
            let id = number_in(event, name);
            id.is_some_and(|id| gone.contains(&(name, id)))
        };
        its_issue && !(of == "brain" && ["add", "trash", "put_back"].contains(&what))
            || of == "room" && names("message")
            || names(of)
            || kind == "template.save"
                && number_in(event, "template").is_some_and(|id| {
                    changed
                        .keys()
                        .any(|row| row.0 == "templates" && row.1 == id.to_string())
                })
            || of == "check" && names("comment")
    });
    about.map(|((_, id), _)| id.clone()).collect()
}

/// Whether there is a text somewhere in a saved reply that is more than one text.
fn has_words(reply: &Value) -> bool {
    let has = |item: &Value| item.is_string() || has_words(item);
    match reply {
        Value::Array(items) => items.iter().any(has),
        Value::Object(fields) => fields.values().any(has),
        _ => false,
    }
}

const REMOVED: &str = r#"{"removed":true}"#;

/// One thing of each kind is removed for good while there is another one with the same words
/// beside it, on the same issue, on another one, and in another team. All that is another
/// than before belongs to the one that was chosen.
#[test]
fn only_what_was_chosen_goes() {
    for (kind, goes) in GOES {
        let (b, [one, two]) = twins();
        let mut original = None;
        let id = match kind {
            TrashKind::DocsFolder => {
                let (dir, folder) = common::bin::pick_docs_folder(&b);
                std::fs::write(dir.path().join("note.md"), SAID).unwrap();
                original = Some(dir);
                b.store
                    .add_docs_folder(&owner_ctx(), &folder, None, true, false)
                    .unwrap()
                    .to_string()
            }
            TrashKind::Canvas | TrashKind::Note => {
                let (canvas, note) = common::bin::annotated(&b, &one.issue);
                common::bin::annotated(&b, &two.issue);
                if *kind == TrashKind::Canvas {
                    canvas
                } else {
                    note
                }
                .to_string()
            }
            TrashKind::Issue => one.issue,
            TrashKind::Comment => one.comments[0].to_string(),
            TrashKind::Link => b
                .store
                .add_link(&owner_ctx(), &one.issue, "https://example.org", SAID)
                .unwrap()
                .to_string(),
            TrashKind::File => one.files[0].to_string(),
            TrashKind::Project => one.project.to_string(),
            TrashKind::Label => one.label.to_string(),
            TrashKind::Status => {
                let [first, _] = [one.team, two.team].map(|team| {
                    b.store
                        .add_status(&owner_ctx(), team, SAID, "review")
                        .unwrap()
                });
                first.to_string()
            }
            TrashKind::Fact => one.fact.to_string(),
            TrashKind::Team => one.team.into(),
            TrashKind::Crew => panic!("nobody of the crew is ever removed"),
            TrashKind::View => {
                let [view, _] = [&one, &two].map(|twin| {
                    b.store
                        .save_view(
                            &owner_ctx(),
                            nonlinear_wire::SavedView {
                                id: 0,
                                revision: 0,
                                name: format!("{SAID} {}", twin.team),
                                icon: "list".into(),
                                team: None,
                                project: Some(twin.project),
                                view: json!({"v":2,"filter":[]}),
                                table: json!({"columns":["priority"]}),
                            },
                        )
                        .unwrap()
                        .0
                });
                view.to_string()
            }
            TrashKind::OwnField => {
                let [field, _] = [&one, &two].map(|twin| {
                    b.store
                        .save_field(
                            &owner_ctx(),
                            nonlinear_wire::OwnField {
                                id: 0,
                                revision: 0,
                                name: SAID.into(),
                                team: Some(twin.team.into()),
                                kind: nonlinear_wire::FieldKind::Text,
                                choices: vec![],
                                agents_may_set: false,
                                position: 1,
                            },
                        )
                        .unwrap()
                        .0
                });
                field.to_string()
            }
            TrashKind::Automation => {
                let [id,_]=[&one,&two].map(|twin|{
                    let rule=serde_json::from_value(json!({"id":0,"team":twin.team,"name":SAID,"when":"filed","only_if":[],"then":[{"tell":SAID}],"on":false})).unwrap();
                    b.store.save_automation(&owner_ctx(),None,&rule,None).unwrap().id
                });
                id.to_string()
            }
            TrashKind::Initiative => {
                for twin in [&one, &two] {
                    let goal = nonlinear_wire::Initiative {
                        id: 0,
                        name: SAID.into(),
                        goal: MORE.into(),
                        parent: None,
                        projects: vec![twin.project],
                    };
                    b.store.save_initiative(&owner_ctx(), None, &goal).unwrap();
                }
                "1".into()
            }
            TrashKind::HouseRule => {
                let [id, _] = [SAID, SAID].map(|words| common::edited::house_rule(&b, words).id);
                id.to_string()
            }
            TrashKind::Template => one.template.to_string(),
            TrashKind::Milestone => {
                let [id, _] = ["Doors open", "Doors shut"].map(|name| {
                    let form = nonlinear_wire::MilestoneForm {
                        project: one.project,
                        name: name.into(),
                        note: SAID.into(),
                        ..Default::default()
                    };
                    b.store
                        .save_milestone(&owner_ctx(), None, &form, None)
                        .unwrap()
                        .id
                });
                id.to_string()
            }
            TrashKind::Chat => one.chat.to_string(),
            TrashKind::Message => {
                let id = common::bin::room_message(&b, SAID);
                common::bin::room_message(&b, SAID);
                id
            }
            TrashKind::Page => one.page.to_string(),
            TrashKind::Look => {
                let plain = common::plain_look();
                let look = b.store.save_look(&owner_ctx(), "Mine", &plain).unwrap();
                b.store.save_look(&owner_ctx(), "Other", &plain).unwrap();
                look.to_string()
            }
            TrashKind::Font => common::own_font(&b).to_string(),
        };
        let before = all(&b);
        trash(&b, *kind, &id);
        empty(&b, &[(*kind, &id)]);
        if let Some(dir) = original {
            assert_eq!(
                std::fs::read_to_string(dir.path().join("note.md")).unwrap(),
                SAID
            );
        }
        let after = all(&b);
        let changed = changed(&before, &after);
        assert_eq!(in_short(&changed), *goes, "{kind:?}");

        let of = |table: &str| -> Vec<String> {
            let rows = changed.keys().filter(|row| row.0 == table);
            rows.map(|row| row.1.clone()).collect()
        };
        assert_eq!(of("events"), events_about(&before, &changed), "{kind:?}");
        for id in of("events") {
            let event = &after[&("events".to_owned(), id)];
            assert_eq!(
                ["before", "after"].map(|side| text(&event[side])),
                [REMOVED; 2]
            );
        }
        // Filing saves only the issue ID and the events for undo. Both must stay.
        let replies = before.iter().filter(|(row, _)| row.0 == "requests");
        let mut words = Vec::new();
        let mut found = false;
        for (row, request) in replies {
            let saved: Value = serde_json::from_str(text(&request["reply"])).unwrap();
            if text(&request["op"]) == "create_issue" {
                let filed: nonlinear_core::Filed = serde_json::from_value(saved.clone()).unwrap();
                assert_eq!(saved, json!({ "id": filed.id, "events": filed.events }));
                found |= filed.id == two.issue;
                assert_eq!(&after[row], request, "{kind:?}");
            } else if has_words(&saved) {
                words.push(row.1.clone());
            }
        }
        assert!(found, "{}", two.issue);
        assert_eq!(of("requests"), words, "{kind:?}");

        // Another issue has the same file, and the other team has one of its own.
        let all_of_it = [TrashKind::Project, TrashKind::Team].contains(kind);
        let mut left = vec![format!("{SAID} ONE"), format!("{SAID} TWO")];
        if all_of_it {
            left.remove(0);
        }
        assert_eq!(files(b.dir.path()), left, "{kind:?}");
    }
    let all: Vec<TrashKind> = GOES.iter().map(|(kind, _)| *kind).collect();
    let but_the_crew = TrashKind::ALL
        .into_iter()
        .filter(|kind| *kind != TrashKind::Crew);
    assert_eq!(but_the_crew.collect::<Vec<_>>(), all);
}

/// For each kind, every row that changes or goes, without the history and the saved replies.
/// Issue 1 is above the one that was chosen, which is 2, and 3 is below it. Issue 4 lies beside
/// it in the same project. What the other team has begins behind the last number of each.
const GOES: &[(TrashKind, &[&str])] = &[
    (
        TrashKind::Canvas,
        &[
            "canvases 1: emptied_at title trashed_at",
            "notes 1: body emptied_at pin trashed_at",
        ],
    ),
    (
        TrashKind::Note,
        &["notes 1: body emptied_at pin trashed_at"],
    ),
    (
        TrashKind::Issue,
        &[
            "asks 3: answer question told_at",
            "asks 4: closed_at question told_at",
            "attachment_versions 2, 4: sha size",
            "attachments 2, 4: emptied_at name trashed_at",
            "comments 6, 7, 8, 9, 10: body emptied_at trashed_at",
            "done_means 3, 4: gone",
            "handoffs 5: branch quotes reason tried",
            "handoffs 6: next",
            "handoffs 4: next reason tried works",
            "inbox 4, 5, 6: gone",
            "issue_labels 2: gone",
            "issue_owners 1, 2: gone",
            "issues 2: area description emptied_at parent_id project_id title touches trashed_at type",
            "issues 3: parent_id",
            "projects 1: emptied",
            "relations 1 2 blocks, 2 4 blocks: gone",
            "search comment 10, comment 6, comment 7, comment 8, comment 9, file 2, file 4, issue 2: gone",
        ],
    ),
    (
        TrashKind::Comment,
        &[
            "comments 6: body emptied_at trashed_at",
            "handoffs 5: quotes tried",
            "search comment 6: gone",
        ],
    ),
    (
        TrashKind::File,
        &[
            "attachment_versions 2: sha size",
            "attachments 2: emptied_at name trashed_at",
            "search file 2: gone",
        ],
    ),
    (
        TrashKind::Link,
        &["links 1: emptied_at title trashed_at url"],
    ),
    (
        TrashKind::Project,
        &[
            "asks 1, 3: answer question told_at",
            "asks 2, 4: closed_at question told_at",
            "attachment_versions 1, 2, 3, 4: sha size",
            "attachments 1, 2, 3, 4: emptied_at name trashed_at",
            "brain 4, 5: emptied_at source text trashed_at",
            "brain 2: emptied_at text trashed_at",
            "comments 1, 2, 3, 4, 5, 6, 7, 8, 9, 10: body emptied_at trashed_at",
            "done_means 3, 4, 7, 8: gone",
            "handoffs 2, 5: branch quotes reason tried",
            "handoffs 3, 6: next",
            "handoffs 1, 4: next reason tried works",
            "inbox 1, 2, 3, 4, 5, 6: gone",
            "issue_labels 2, 4: gone",
            "issue_owners 1, 2, 3, 4: gone",
            "issues 2, 4: area description emptied_at parent_id project_id title touches trashed_at type",
            "issues 3: parent_id",
            "project_labels 1: gone",
            "projects 1: emptied emptied_at goal name trashed_at",
            "relations 1 2 blocks, 1 4 blocks, 2 4 blocks: gone",
            "search comment 1, comment 10, comment 2, comment 3, comment 4, comment 5, comment 6, comment 7, comment 8, comment 9, decision 4, decision 5, file 1, file 2, file 3, file 4, issue 2, issue 4, rule 2: gone",
            "templates 1: body",
        ],
    ),
    (
        TrashKind::Label,
        &[
            "issue_labels 1, 2, 3, 4: gone",
            "labels 1: emptied_at grp name pick_one trashed_at",
            "project_labels 1: gone",
            "templates 1: body",
        ],
    ),
    (
        TrashKind::Template,
        &["templates 1: body emptied_at name trashed_at"],
    ),
    (
        TrashKind::Automation,
        &["automations 1: body emptied_at name trashed_at"],
    ),
    (
        TrashKind::Initiative,
        &[
            "initiative_projects 1 1: gone",
            "initiatives 1: emptied_at goal name trashed_at",
        ],
    ),
    (
        TrashKind::HouseRule,
        &[
            "house_rule_versions 1: body",
            "house_rules 1: body emptied_at trashed_at",
        ],
    ),
    (
        TrashKind::Milestone,
        &["milestones 1: emptied_at name note trashed_at"],
    ),
    (
        TrashKind::Fact,
        &["brain 2: emptied_at text trashed_at", "search rule 2: gone"],
    ),
    (
        TrashKind::Team,
        &[
            "asks 1, 3: answer question told_at",
            "asks 2, 4: closed_at question told_at",
            "attachment_versions 1, 2, 3, 4: sha size",
            "attachments 1, 2, 3, 4: emptied_at name trashed_at",
            "brain 4, 5: emptied_at source text trashed_at",
            "brain 2: emptied_at text trashed_at",
            "comments 1, 2, 3, 4, 5, 6, 7, 8, 9, 10: body emptied_at trashed_at",
            "done_means 1, 2, 3, 4, 5, 6, 7, 8: gone",
            "handoffs 2, 5: branch quotes reason tried",
            "handoffs 3, 6: next",
            "handoffs 1, 4: next reason tried works",
            "inbox 1, 2, 3, 4, 5, 6: gone",
            "issue_labels 1, 2, 3, 4: gone",
            "issue_owners 1, 2, 3, 4: gone",
            "issues 2, 4: area description emptied_at parent_id project_id title touches trashed_at type",
            "issues 3: area description emptied_at parent_id title touches trashed_at type",
            "issues 1: area description emptied_at title touches trashed_at type",
            "labels 1: emptied_at grp name pick_one trashed_at",
            "project_labels 1: gone",
            "projects 1: emptied emptied_at goal name trashed_at",
            "relations 1 2 blocks, 1 4 blocks, 2 4 blocks: gone",
            "search comment 1, comment 10, comment 2, comment 3, comment 4, comment 5, comment 6, comment 7, comment 8, comment 9, decision 4, decision 5, file 1, file 2, file 3, file 4, issue 1, issue 2, issue 3, issue 4, rule 2: gone",
            "statuses 10, 11, 12, 13, 14, 15, 16, 17, 18: emptied_at name trashed_at",
            "teams 2: emptied_at name proof_rules trashed_at",
            "templates 1: body emptied_at name trashed_at",
        ],
    ),
    (
        TrashKind::View,
        &["saved_views 1: columns emptied_at icon name trashed_at view"],
    ),
    (
        TrashKind::OwnField,
        &["own_fields 1: emptied_at name trashed_at"],
    ),
    (
        // What was asked and what was answered, and what the chat was found by: each message,
        // and its name.
        TrashKind::Chat,
        &[
            "chat_said 1, 2: gone",
            "chats 1: emptied_at model name trashed_at",
            "search_chats 2, 3, 4: gone",
        ],
    ),
    (
        TrashKind::Message,
        &["messages 1: body emptied_at trashed_at"],
    ),
    (
        TrashKind::Page,
        &[
            "page_versions 1 1: gone",
            "pages 1: emptied_at name trashed_at",
        ],
    ),
    (
        TrashKind::DocsFolder,
        &[if cfg!(target_os = "macos") {
            "docs_folders 1: agents device emptied_at inode name path revision trashed_at volume"
        } else {
            "docs_folders 1: agents device emptied_at inode name path revision trashed_at"
        }],
    ),
    (
        TrashKind::Look,
        &["looks 1: emptied_at look name trashed_at"],
    ),
    (
        TrashKind::Font,
        &[
            "font_files 1: gone",
            "fonts 1: emptied_at family name trashed_at",
        ],
    ),
    (
        TrashKind::Status,
        &["statuses 28: emptied_at name trashed_at"],
    ),
];
