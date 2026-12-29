//! What each kind of change leaves in the database, and what has to fit together in there.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use nonlinear_wire::hex;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::Look;
use super::running::in_short;

/// What agents and the owner do.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Kind {
    Create,
    Claim,
    Comment,
    Handoff,
    Attach,
    Prove,
    Stuck,
    Unclaim,
    Done,
    Pass,
    SendBack,
    Ask,
    /// The rest is the owner's.
    Answer,
    Describe,
    /// Of a description that the owner has written.
    Undo,
    /// An issue into the trash, and out of it again.
    Trash,
    PutBack,
}

impl Kind {
    pub const ALL: [Kind; 17] = [
        Kind::Create,
        Kind::Claim,
        Kind::Comment,
        Kind::Handoff,
        Kind::Attach,
        Kind::Prove,
        Kind::Stuck,
        Kind::Unclaim,
        Kind::Done,
        Kind::Pass,
        Kind::SendBack,
        Kind::Ask,
        Kind::Answer,
        Kind::Describe,
        Kind::Undo,
        Kind::Trash,
        Kind::PutBack,
    ];

    /// Whether a change has no words. Then whoever asked for it is told a number instead.
    pub fn has_only_a_number(self) -> bool {
        matches!(self, Kind::Claim | Kind::Undo | Kind::Trash | Kind::PutBack)
    }

    /// The records with the words of a change of this kind, each with its own number, with who
    /// made it and with the number of its issue. Then the event that such a change has, where in it that number stands, and what else is in the
    /// history of the same request. What the next change writes over is only in the history,
    /// so there the event is the record.
    fn leaves(
        self,
    ) -> (
        &'static str,
        &'static str,
        &'static str,
        &'static [&'static str],
    ) {
        match self {
            Kind::Create => (
                "SELECT title, 'TST-' || number, created_by, id FROM issues",
                "issue.create",
                "/after/issue",
                &[],
            ),
            Kind::Claim => (
                "SELECT CAST(id AS TEXT), CAST(id AS TEXT), 'crew:' || crew_id, issue_id FROM claims",
                "claim.start",
                "/after/claim",
                &[],
            ),
            // Work that was sent back has its words in a comment too.
            Kind::Comment => (
                "SELECT body, CAST(id AS TEXT), author, issue_id FROM comments
                 WHERE kind = 'comment' AND id NOT IN
                 (SELECT after ->> 'comment' FROM events WHERE kind = 'check.fail')",
                "comment.add",
                "/after/comment",
                &[],
            ),
            Kind::Handoff => (
                "SELECT tried, CAST(id AS TEXT), author, issue_id FROM handoffs
                 WHERE tried <> '' AND NOT automatic",
                "handoff.add",
                "/after/handoff",
                &[],
            ),
            Kind::Attach => (
                "SELECT name, CAST(attachments.id AS TEXT), author, issue_id FROM attachments
                 JOIN attachment_versions ON attachment_id = attachments.id AND version = 1",
                "attachment.add",
                "/after/attachment",
                &[],
            ),
            Kind::Prove => (
                "SELECT body, CAST(id AS TEXT), author, issue_id FROM comments
                 WHERE kind = 'proof' AND attachment_id IS NOT NULL",
                "proof.add",
                "/after/comment",
                &["comment.add"],
            ),
            Kind::Stuck => (
                "SELECT after ->> 'reason', CAST(id AS TEXT), actor, issue_id FROM events
                 WHERE kind = 'issue.stuck' AND after ->> 'reason' IS NOT NULL",
                "issue.stuck",
                "/number",
                &[],
            ),
            Kind::Unclaim => (
                "SELECT reason, CAST(claim_id AS TEXT), author, issue_id FROM handoffs
                 WHERE reason IS NOT NULL",
                "claim.end",
                "/before/claim",
                &["issue.status"],
            ),
            Kind::Done => (
                "SELECT body, CAST(id AS TEXT), author, issue_id FROM comments
                 WHERE kind = 'resolution'",
                "comment.add",
                "/after/comment",
                &["claim.end", "issue.status"],
            ),
            Kind::Pass => (
                "SELECT body, CAST(id AS TEXT), author, issue_id FROM comments
                 WHERE kind = 'proof' AND attachment_id IS NULL",
                "check.pass",
                "/after/comment",
                &["comment.add", "claim.end", "issue.status"],
            ),
            Kind::SendBack => (
                "SELECT next, CAST(id AS TEXT), author, issue_id FROM handoffs
                 WHERE next <> '' AND NOT automatic",
                "check.fail",
                "/after/handoff",
                &["comment.add", "claim.end", "issue.status"],
            ),
            Kind::Ask => (
                "SELECT question, CAST(id AS TEXT), 'crew:' || crew_id, issue_id FROM asks
                 WHERE crew_id IS NOT NULL",
                "ask.new",
                "/after/ask",
                &[],
            ),
            Kind::Answer => (
                "SELECT answer, CAST(id AS TEXT),
                     iif(reported_by IS NULL, 'owner', 'crew:' || reported_by), issue_id FROM asks
                 WHERE crew_id IS NOT NULL AND answer IS NOT NULL",
                "ask.answer",
                "/after/ask",
                &["brain.add"],
            ),
            Kind::Describe => (
                "SELECT after ->> '$.fields.description', CAST(id AS TEXT), actor, issue_id
                 FROM events WHERE kind = 'issue.description' AND op IS NOT 'undo'",
                "issue.description",
                "/number",
                &[],
            ),
            Kind::Undo => (
                "SELECT CAST(id AS TEXT), CAST(id AS TEXT), actor, issue_id
                 FROM events WHERE kind = 'issue.description' AND op IS 'undo'",
                "issue.description",
                "/number",
                &[],
            ),
            Kind::Trash => (
                "SELECT CAST(id AS TEXT), CAST(id AS TEXT), actor, issue_id
                 FROM events WHERE kind = 'issue.trash'",
                "issue.trash",
                "/number",
                &[],
            ),
            Kind::PutBack => (
                "SELECT CAST(id AS TEXT), CAST(id AS TEXT), actor, issue_id
                 FROM events WHERE kind = 'issue.put_back'",
                "issue.put_back",
                "/number",
                &[],
            ),
        }
    }
}

/// Whose each change is and on which issue, such as `agent-1 TST-3`, by its kind and its words.
/// One that is there twice has two of these.
pub type Kept = BTreeMap<(Kind, String), Vec<String>>;

/// Finds all of them. Each one there has its event, by the same one and on the same issue, and
/// with that everything else that such a change makes.
pub fn kept(look: &Look) -> Kept {
    let mut statement = look
        .conn
        .prepare("SELECT id, request_id, kind, before, after, actor, issue_id FROM events")
        .unwrap();
    // Of each event the request that it belongs to, who made it, and on which issue.
    type Made = (Option<String>, String, Option<i64>);
    let mut by_number: BTreeMap<(String, String), Vec<Made>> = BTreeMap::new();
    let mut of_request: BTreeMap<String, Vec<String>> = BTreeMap::new();
    let mut rows = statement.query([]).unwrap();
    while let Some(row) = rows.next().unwrap() {
        let request: Option<String> = row.get(1).unwrap();
        let kind: String = row.get(2).unwrap();
        let made = (request.clone(), row.get(5).unwrap(), row.get(6).unwrap());
        let side = |at| serde_json::from_str::<Value>(&row.get::<_, String>(at).unwrap()).unwrap();
        let event = json!({
            "number": row.get::<_, i64>(0).unwrap(),
            "before": side(3),
            "after": side(4),
        });
        for (_, name, place, _) in Kind::ALL.map(Kind::leaves) {
            if name == kind
                && let Some(number) = event.pointer(place)
            {
                let number = number
                    .as_str()
                    .map_or_else(|| number.to_string(), str::to_owned);
                let found = by_number.entry((kind.clone(), number)).or_default();
                // Two kinds of change can have the same event.
                if !found.contains(&made) {
                    found.push(made.clone());
                }
            }
        }
        of_request
            .entry(request.unwrap_or_default())
            .or_default()
            .push(kind);
    }
    let crew = "SELECT 'crew:' || id, name FROM crew";
    let crew = names(look, crew);
    let issues = names(
        look,
        "SELECT CAST(id AS TEXT), 'TST-' || number FROM issues",
    );
    let mut kept = Kept::new();
    for one in Kind::ALL {
        let (records, event, _, also) = one.leaves();
        let mut statement = look.conn.prepare(records).unwrap();
        let mut rows = statement.query([]).unwrap();
        while let Some(row) = rows.next().unwrap() {
            let words: String = row.get(0).unwrap();
            let number: String = row.get(1).unwrap();
            let (who, issue): (String, i64) = (row.get(2).unwrap(), row.get(3).unwrap());
            let made = by_number.get(&(event.into(), number));
            let what = format!("{one:?} {:?}", in_short(&words));
            let [(Some(request), by, on)] = made.map_or(&[][..], Vec::as_slice) else {
                panic!("{what} has these requests in the history instead of one: {made:?}");
            };
            assert_eq!(
                (&who, Some(issue)),
                (by, *on),
                "{what}: by whom it is and on which issue, and what the history says of that"
            );
            let made = &of_request[request];
            for part in also {
                assert!(
                    made.iter().any(|kind| kind == part),
                    "{what} has no {part}: {made:?}"
                );
            }
            let who = crew.get(&who).unwrap_or(&who);
            let whose = format!("{who} {}", issues[&issue.to_string()]);
            kept.entry((one, words)).or_default().push(whose);
        }
    }
    kept
}

/// What something is called, by its number.
fn names(look: &Look, sql: &str) -> BTreeMap<String, String> {
    let mut statement = look.conn.prepare(sql).unwrap();
    let names = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?)));
    names.unwrap().collect::<Result<_, _>>().unwrap()
}

/// Each record has one event, and each event one record. Nobody has to ask for anything for
/// that to be so.
pub fn fits_together(look: &Look, lost: &[&str]) {
    look.is_sound();
    let same = |what, records, events| same(look, what, records, events);
    same(
        "issues",
        "SELECT CAST(id AS TEXT) FROM issues",
        "SELECT CAST(issue_id AS TEXT) FROM events WHERE kind = 'issue.create'",
    );
    same(
        "comments",
        "SELECT CAST(id AS TEXT) FROM comments",
        "SELECT CAST(after ->> 'comment' AS TEXT) FROM events WHERE kind = 'comment.add'",
    );
    same(
        "claims",
        "SELECT CAST(id AS TEXT) FROM claims",
        "SELECT CAST(after ->> 'claim' AS TEXT) FROM events WHERE kind = 'claim.start'",
    );
    same(
        "claims that ended",
        "SELECT CAST(id AS TEXT) FROM claims WHERE ended_at IS NOT NULL",
        "SELECT CAST(before ->> 'claim' AS TEXT) FROM events WHERE kind = 'claim.end'",
    );
    same(
        "handoffs that somebody wrote",
        "SELECT CAST(id AS TEXT) FROM handoffs WHERE NOT automatic",
        "SELECT CAST(after ->> 'handoff' AS TEXT) FROM events
         WHERE kind IN ('handoff.add', 'check.fail')",
    );
    same(
        "attached files",
        "SELECT attachment_id || ' ' || version || ' ' || sha FROM attachment_versions",
        "SELECT after ->> 'attachment' || ' ' || (after ->> 'version') || ' ' || (after ->> 'sha')
         FROM events WHERE kind = 'attachment.add'",
    );
    same(
        "questions",
        "SELECT CAST(id AS TEXT) FROM asks",
        "SELECT CAST(after ->> 'ask' AS TEXT) FROM events WHERE kind = 'ask.new'",
    );
    same(
        "decisions and what was learned",
        "SELECT CAST(id AS TEXT) FROM brain",
        "SELECT CAST(after ->> 'brain' AS TEXT) FROM events WHERE kind = 'brain.add'",
    );
    same(
        "issues and comments that can be searched for",
        "SELECT 'issue ' || id FROM issues UNION ALL SELECT 'comment ' || id FROM comments",
        "SELECT kind || ' ' || ref FROM search WHERE kind IN ('issue', 'comment')",
    );
    let none = |what: &str, sql: &str| assert_eq!(look.texts(sql), [""; 0], "{what}");
    // A request is done in one piece, so nothing of another one is in between.
    none(
        "requests that were done in several pieces",
        "SELECT request_id FROM events WHERE request_id IS NOT NULL GROUP BY request_id
         HAVING max(id) - min(id) + 1 <> count(*) OR min(at) <> max(at)",
    );
    none(
        "requests in the history whose answer wasn't kept",
        "SELECT DISTINCT request_id FROM events
         WHERE request_id IS NOT NULL AND request_id NOT IN (SELECT id FROM requests)",
    );
    none(
        "issues that two have",
        "SELECT CAST(issue_id AS TEXT) FROM claims WHERE ended_at IS NULL
         GROUP BY issue_id HAVING count(*) > 1",
    );
    // Nobody in these tests is quiet for half an hour, and nobody signs off. So a claim ends only
    // because its own agent ended it, however often the server is stopped. `lost` says why the
    // others ended, if there have to be any.
    let others = "SELECT end_reason FROM claims
                  WHERE end_reason NOT IN ('unclaimed', 'finished', 'checked', 'waiting')";
    assert_eq!(look.texts(others), lost, "claims that somebody lost");
    let events = look.number("SELECT count(*) FROM events");
    assert_eq!(look.number("SELECT min(id) FROM events"), 1);
    assert_eq!(
        look.number("SELECT max(id) FROM events"),
        events,
        "a gap in the numbers"
    );
}

/// What each change writes over is as the last one of them says. That holds where no issue was
/// created with a description: the history doesn't repeat that one.
pub fn the_last_word_counts(look: &Look) {
    same(
        look,
        "descriptions",
        "SELECT id || ' ' || description FROM issues WHERE description <> ''",
        "SELECT issue_id || ' ' || (after ->> '$.fields.description') FROM events
         WHERE id IN (SELECT max(id) FROM events WHERE kind = 'issue.description'
                      GROUP BY issue_id)
           AND after ->> '$.fields.description' <> ''",
    );
    // An undo brings back what was there before the change that it takes back, and nothing else.
    let wrong =
        "SELECT undo.id || ' takes back ' || coalesce(undone.id, 'nothing') FROM events undo
         LEFT JOIN events undone ON undone.step = undo.undoes AND undone.kind = undo.kind
             AND undone.issue_id = undo.issue_id
         WHERE undo.op = 'undo'
           AND undo.after ->> '$.fields.description'
             IS NOT undone.before ->> '$.fields.description'";
    assert_eq!(look.texts(wrong), [""; 0], "undone to something else");
    same(
        look,
        "issues in the trash",
        "SELECT CAST(id AS TEXT) FROM issues WHERE trashed_at IS NOT NULL",
        "SELECT CAST(issue_id AS TEXT) FROM events
         WHERE kind = 'issue.trash' AND id IN
             (SELECT max(id) FROM events WHERE kind IN ('issue.trash', 'issue.put_back')
              GROUP BY issue_id)",
    );
    // Only issues go there in this test. What is on one goes along without a mark of its own, and
    // whatever has one can't be seen any more, also once its issue is back.
    let alone = "SELECT 'comment ' || id FROM comments WHERE trashed_at IS NOT NULL
         UNION ALL SELECT 'file ' || id FROM attachments WHERE trashed_at IS NOT NULL";
    assert_eq!(look.texts(alone), [""; 0], "in the trash by themselves");
    // One that finishes an issue comes together with when that was.
    same(
        look,
        "statuses",
        "SELECT id || ' ' || status_id || ' ' || coalesce(finished_at, 'open') FROM issues
         WHERE id IN (SELECT issue_id FROM events WHERE kind = 'issue.status')",
        "SELECT issue_id || ' ' || coalesce(after ->> '$.fields.status.status',
             after ->> '$.fields.status')
             || ' ' || coalesce(after ->> '$.fields.status.finished_at', 'open')
         FROM events WHERE id IN (SELECT max(id) FROM events WHERE kind = 'issue.status'
                                  GROUP BY issue_id)",
    );
    // Whoever finishes the work ends that too.
    same(
        look,
        "reasons why an issue is stuck",
        "SELECT id || ' ' || stuck_reason FROM issues WHERE stuck_reason IS NOT NULL",
        "SELECT issue_id || ' ' || (after ->> '$.fields.not_stuck.reason') FROM events
         WHERE id IN (SELECT max(id) FROM events
                      WHERE json_type(after, '$.fields.not_stuck') IS NOT NULL GROUP BY issue_id)
           AND after ->> '$.fields.not_stuck' IS NOT NULL",
    );
}

/// Holds two lists against each other, in whatever order they are, and says what only one of
/// them has. What only makes a text long is left out of that.
fn same(look: &Look, what: &str, records: &str, events: &str) {
    let (records, mut events) = (look.texts(records), look.texts(events));
    let mut only_there = Vec::new();
    for one in records {
        match events.iter().position(|other| *other == one) {
            Some(at) => drop(events.swap_remove(at)),
            None => only_there.push(in_short(&one)),
        }
    }
    let only_told: Vec<_> = events.iter().map(|one| in_short(one)).collect();
    assert!(
        only_there.is_empty() && only_told.is_empty(),
        "{what} and what the history says of them: only there {only_there:?}, and only in the \
         history {only_told:?}"
    );
}

/// Where a file with this in it is kept.
pub fn place_of(data: &Path, content: &[u8]) -> std::path::PathBuf {
    let sha = hex(&Sha256::digest(content));
    data.join("files").join(&sha[..2]).join(sha)
}

/// Every file that was sent is whole, also one that isn't on any issue.
pub fn files_are_whole(look: &Look) {
    let mut found = 0;
    for folder in fs::read_dir(look.data.join("files")).into_iter().flatten() {
        let folder = folder.unwrap().path();
        // What was on its way when the server was stopped.
        if folder.ends_with("tmp") {
            continue;
        }
        for file in fs::read_dir(folder).unwrap() {
            let file = file.unwrap().path();
            assert_eq!(file, place_of(&look.data, &fs::read(&file).unwrap()));
            found += 1;
        }
    }
    let recorded = look.number("SELECT count(DISTINCT sha) FROM attachment_versions");
    assert!(found >= recorded, "{found} files for {recorded}");
}
