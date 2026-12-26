//! Every change that an edit can make, once each, for the walk through everything that
//! can happen.
#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

use nonlinear_core::testing::{Bench, owner_ctx};
use nonlinear_core::{Ctx, Field, What};
use serde_json::{Value, json};

use super::edits::{add, change_it, set, status};
use super::{create, new_issue, row_id, seed};

/// Who did it, which kind of event it is, and what can be read of it before and after.
pub type Said<'a> = (&'a str, &'a str, &'a str, &'a str);

/// Lets one thing happen, and holds that it left these lines in the history.
pub type Says<'a> = &'a mut dyn FnMut(&dyn Fn(), &[Said]);

/// Everything about issues. `one` and `other` work there, as `agent-a` and `agent-b`, and
/// there is a project with the number 1.
pub fn issues_are_edited(b: &Bench, [one, other]: [&Ctx; 2], says: Says) {
    let new = |title: &str, parent: Option<&str>, touches: &str| {
        let mut new = new_issue(title);
        new.kind = Some("docs".into());
        new.parent = parent.map(Into::into);
        new.touches = vec![touches.into()];
        create(b, new)
    };
    // It leaves one and comes to the other: both count what is below them.
    let (above, instead) = (new("Above", None, "a"), new("Instead", None, "a"));
    let id = new("An issue", Some(&above), "lib");
    // Before, the first of these is on the same files, and after that the second.
    let old_files = new("On the old files", None, "lib/a.rs");
    let new_files = new("On the new ones", None, "app");
    for id in [&old_files, &new_files] {
        b.store.claim(other, id, false, &[]).unwrap();
    }
    b.store.claim(one, &id, false, &[]).unwrap();
    b.store.stuck(one, &id, Some("No idea.")).unwrap();

    let line = |text: &str| json!([{ "text": text }]);
    let done_means = |b: &Bench| {
        let line = &b.store.view_issue(&id).unwrap().done_means[0];
        json!([{ "id": line.id }])
    };
    let null = || json!(null);
    for (field, from, to, kind, before, after) in [
        (
            Field::Title,
            json!("An issue"),
            json!("It"),
            "issue.title",
            "An issue",
            "It",
        ),
        (
            Field::Description,
            json!(""),
            json!("How."),
            "issue.description",
            "",
            "How.",
        ),
        (
            Field::Type,
            json!("docs"),
            json!("bug"),
            "issue.type",
            "docs",
            "bug",
        ),
        (Field::Area, null(), json!("Here"), "issue.area", "", "Here"),
        (
            Field::Priority,
            json!(0),
            json!(2),
            "issue.priority",
            "No priority",
            "High",
        ),
        (
            Field::Estimate,
            null(),
            json!(2.5),
            "issue.estimate",
            "",
            "2.5",
        ),
        (
            Field::DueOn,
            null(),
            json!("2027-01-31"),
            "issue.due_on",
            "",
            "2027-01-31",
        ),
        (
            Field::Project,
            null(),
            json!(1),
            "issue.project",
            "",
            "A project",
        ),
        (
            Field::Parent,
            json!(above),
            json!(instead),
            "issue.parent",
            &above,
            &instead,
        ),
        // By the team's rules it is `agent` for this type.
        (
            Field::ProofLevel,
            null(),
            json!("owner"),
            "issue.proof_level",
            "agent",
            "owner",
        ),
        (
            Field::Touches,
            json!(["lib"]),
            json!(["app"]),
            "issue.touches",
            "lib",
            "app",
        ),
        (
            Field::Owners,
            null(),
            add(json!(["agent-b"])),
            "issue.owners",
            "",
            "agent-b",
        ),
        (
            Field::Labels,
            null(),
            add(json!(["Size › Big"])),
            "issue.label",
            "",
            "Size › Big",
        ),
        (
            Field::DoneMeans,
            json!([]),
            line("It is."),
            "issue.done_means",
            "",
            "It is.",
        ),
        (Field::Order, null(), json!(40), "issue.order", "", ""),
        (
            Field::Flagged,
            json!(false),
            json!(true),
            "issue.flag",
            "",
            "Flagged",
        ),
        (
            Field::NotStuck,
            json!("No idea."),
            null(),
            "issue.stuck",
            "No idea.",
            "",
        ),
    ] {
        let from = match field {
            Field::Order => json!(super::edits::row(b, &id).order),
            _ => from,
        };
        says(
            &|| drop(set(b, &id, field, from.clone(), to.clone()).unwrap()),
            &[("owner", kind, before, after)],
        );
    }
    says(
        &|| drop(set(b, &id, Field::DoneMeans, done_means(b), json!([])).unwrap()),
        &[("owner", "issue.done_means", "It is.", "")],
    );
    // Nobody works on it there.
    let backlog = json!(status(b, "TST", "backlog"));
    let progress = json!(status(b, "TST", "progress"));
    says(
        &|| drop(set(b, &id, Field::Status, progress.clone(), backlog.clone()).unwrap()),
        &[
            (
                "owner",
                "claim.end",
                "agent-a",
                "It was given another status",
            ),
            ("owner", "issue.status", "In progress", "Backlog"),
        ],
    );
    let ties = format!("{id} blocks {above}");
    let both = ("owner", "issue.relate", "", &*ties);
    says(
        &|| b.store.relate(&owner_ctx(), &id, "blocks", &above).unwrap(),
        &[both, both],
    );
    let both = ("owner", "issue.unrelate", &*ties, "");
    says(
        &|| {
            b.store
                .unrelate(&owner_ctx(), &id, "blocks", &above)
                .unwrap()
        },
        &[both, both],
    );

    // Between two places that are next to each other there is no room.
    let todo = status(b, "TST", "todo");
    let tight = format!(
        "UPDATE issues SET board_order = 1 WHERE id = {};
         UPDATE issues SET board_order = {:?} WHERE id = {}",
        row_id(b, &above),
        1.0_f64.next_up(),
        row_id(b, &instead)
    );
    seed(b, "seed", &tight);
    let between = new("Between the two", None, "a");
    let place = || b.store.place(&owner_ctx(), &between, todo, Some(&above));
    says(
        &|| drop(place().unwrap()),
        &[
            ("system", "board.renumber", "", ""),
            ("owner", "issue.order", "", ""),
        ],
    );
    for id in [&old_files, &new_files] {
        b.store.unclaim(other, id, None).unwrap();
    }
}
