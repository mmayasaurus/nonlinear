//! Telling an agent what its questions have come to, what its issues are called now, and
//! what the owner did about an issue that it has or had: gave it to the agent, said
//! something on it, or ended its claim. Each is told once, at the agent's next command.
//!
//! Looking and marking are two steps, because a reply can get lost on its way:
//! a notice may be heard twice, and is never lost.

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{Connection, OptionalExtension, named_params, params};
use serde_json::{Value, json};

use crate::claims::{CLAIM_SHIFT, how_it_was_lost};
use crate::crew::{self, SHIFTS};
use crate::issues::quoted_from;
use crate::sizes::NEWS;
use crate::store::SYSTEM;
use crate::{CoreError, Limits, Ms, Notice, NoticeAsk, NoticeMove, NoticeNews, Spot, Store};

/// Something the asker hasn't heard yet.
struct News {
    about: NoticeAsk,
    /// The issue's ID.
    name: String,
    /// The question is open again. Otherwise it has an answer.
    reopened: bool,
    /// The owner, or another shift of this agent, said that it isn't needed any more.
    withdrawn: bool,
}

impl Store {
    /// What a crew member hasn't heard about its questions and its issues, if anything. It
    /// only looks: call `told` once the agent has really got the line.
    ///
    /// Every reply asks this. A failure means "no notice", and must never fail
    /// the reply that the notice would go with.
    pub fn notice_for(&self, crew: i64) -> Result<Option<Notice>, CoreError> {
        self.notice_after(crew, None, None)
    }

    /// The same for an answer that says `said` already. If that tells the agent of a claim
    /// that it lost, the notice doesn't say it a second time, but it is about that claim
    /// all the same: so whoever marks the notice marks this too, and the agent hears it
    /// once. Such a notice can have an empty line.
    pub fn notice_after(
        &self,
        crew: i64,
        spot: Option<&Spot>,
        said: Option<&str>,
    ) -> Result<Option<Notice>, CoreError> {
        if self.is_going_back() {
            return Ok(None);
        }
        let when = (self.now(), self.limits());
        let found = self.read(|conn| {
            if self.work_stopped()
                && let Some(at) = spot
                && let Some(stop) = crate::stop_all::shared_stop(conn, crew, at)?
            {
                return Ok(Some(stop));
            }
            notice(self, conn, crew, spot, when, said)
        })?;
        Ok((!self.is_going_back()).then_some(found).flatten())
    }

    /// The same for an answer that is sent now. If it says that the owner gave the agent an
    /// issue, that is noted: nobody may ever say that it was heard, but from now on the
    /// agent can know of the issue, and so it has to hear if it loses it.
    pub fn notice_to_send(
        &self,
        crew: i64,
        spot: Option<&Spot>,
        said: Option<&str>,
    ) -> Result<Option<Notice>, CoreError> {
        if self.is_going_back() {
            return Ok(None);
        }
        if self.work_stopped()
            && let Some(at) = spot
            && let Some(stop) = self.stop_notice(crew, at, None)?
        {
            return Ok(Some(stop));
        }
        // Most replies have nothing new to note. Check in the same snapshot as the
        // answer, so that an assignment can't slip in between the two.
        let when = (self.now(), self.limits());
        let answer = self.read(|conn| {
            let pending: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM claims
                 WHERE crew_id = ?1 AND ended_at IS NULL AND given = 0)",
                [crew],
                |r| r.get(0),
            )?;
            if pending {
                Ok(None)
            } else {
                Ok(Some(notice(self, conn, crew, spot, when, said)?))
            }
        })?;
        if let Some(answer) = answer {
            return Ok((!self.is_going_back()).then_some(answer).flatten());
        }
        // The owner can take an issue away or give another one. Choose and note
        // the very same list while nobody else can change it.
        let mut answer = None;
        let noted = self.without_history(|tx| {
            if self.is_going_back() {
                return Ok(());
            }
            answer = notice(self, tx.conn, crew, spot, (tx.now, tx.limits), said)?;
            if let Some(notice) = &answer {
                let given: Vec<_> = notice
                    .news
                    .iter()
                    .filter(|n| n.given)
                    .map(|n| n.claim)
                    .collect();
                tx.conn.execute(
                    "UPDATE claims SET given = 2, end_untold = NULL
                     WHERE given = 0 AND id IN (SELECT value FROM json_each(?1))",
                    [serde_json::to_string(&given)?],
                )?;
            }
            Ok(())
        });
        // A failure to save the note mustn't cost the agent its answer.
        if noted.is_err() && answer.is_none() {
            return self.notice_after(crew, spot, said);
        }
        Ok(answer)
    }

    /// Marks a notice as heard. A question that has changed since the notice was
    /// made stays due, and so does one that someone else asked.
    pub fn told(&self, crew: i64, notice: &Notice) -> Result<(), CoreError> {
        self.told_in(crew, None, notice)
    }

    /// A shift can confirm only its own news, even if another shift is over.
    pub fn told_in(
        &self,
        crew: i64,
        spot: Option<&Spot>,
        notice: &Notice,
    ) -> Result<(), CoreError> {
        if let Some(event) = notice.stop {
            if self.work_stopped()
                && let Some(at) = spot
            {
                self.stop_notice(crew, at, Some(event))?;
            }
            return Ok(());
        }
        let mut asks: BTreeMap<(i64, Ms), &NoticeAsk> = BTreeMap::new();
        for about in &notice.asks {
            asks.insert((about.ask, about.changed_at), about);
            if asks.len() > NEWS {
                return Err(CoreError::Invalid(format!(
                    "A notice is about {NEWS} questions at most. Give back the one you got."
                )));
            }
        }
        // Three things can be said about each claim.
        if notice.screens.len() > NEWS
            || notice.picks.len() > NEWS
            || notice.overlaps.len() > NEWS
            || notice.code.len() > NEWS
            || notice.reviews.len() > NEWS
            || notice.pulls.len() > NEWS
            || notice.rooms.len() > NEWS
            || notice.triage.len() > NEWS
            || notice.notes.len() > NEWS
            || notice.moves.len() > NEWS
            || notice.news.len() > 3 * NEWS
        {
            return Err(CoreError::Invalid(format!(
                "A notice is about {NEWS} issues at most. Give back the one you got."
            )));
        }
        // Looked at first, so that nothing is written when nothing is left.
        let left = self.read(|conn| {
            let recipient = Recipient::new(conn, crew, spot, (self.now(), self.limits()))?;
            if !notice.pulls.is_empty() {
                // A reply can be confirmed only from the shift that heard it.
                let mut query = conn.prepare_cached(&claimed_pulls())?;
                let mut linked = query.query([crew])?;
                let mut looks = self.pull_looks();
                while let Some(row) = linked.next()? {
                    if recipient.hears(row)? {
                        let (claim, repo, number) = (row.get(0)?, row.get(2)?, row.get(3)?);
                        if let Some(one) = notice
                            .pulls
                            .iter()
                            .find(|&&(c, r, n, _, _)| (c, r, n) == (claim, repo, number))
                        {
                            let rule = serde_json::from_str(&row.get::<_, String>(6)?)?;
                            let action = next_action(row, &rule, one.4)?;
                            // A yes or a rule may have changed while this reply was in flight.
                            if action.is_empty() || notice.line.contains(&action) {
                                looks.heard(crew, *one, self.now(), action);
                            }
                        }
                    }
                }
            }
            if !notice.triage.is_empty()
                && conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM comments WHERE triage_for=?1
                 AND id IN (SELECT value FROM json_each(?2)))",
                    params![crew, json!(notice.triage).to_string()],
                    |r| r.get::<_, bool>(0),
                )?
            {
                return Ok(true);
            }
            for about in &notice.moves {
                if unheard(conn, crew, &recipient, about)?.is_some() {
                    return Ok(true);
                }
            }
            for about in asks.values() {
                if untold(conn, crew, &recipient, about)?.is_some() {
                    return Ok(true);
                }
            }
            for about in &notice.news {
                if unheard_of(conn, crew, &recipient, about)?.is_some() {
                    return Ok(true);
                }
            }
            if !notice.rules.is_empty() {
                let unheard =
                    crate::house_rules::unheard(conn, crew, recipient.session.as_deref(), None)?;
                // There is no limit to how many rules somebody writes.
                let told: BTreeSet<_> = notice.rules.iter().collect();
                if unheard.rules.iter().any(|one| told.contains(one)) {
                    return Ok(true);
                }
            }
            Ok(!notice.reviews.is_empty()
                || !notice.votes.is_empty()
                || (!notice.screens.is_empty()
                    && by_hand(conn, crew)?
                        .iter()
                        .any(|(id, _)| notice.screens.contains(id)))
                || (!notice.picks.is_empty()
                    && crate::canvas::unheard(conn, crew, NEWS)?
                        .iter()
                        .any(|(event, _)| notice.picks.contains(event)))
                || !notice.notes.is_empty()
                || !notice.overlaps.is_empty()
                || !notice.rooms.is_empty()
                || (!notice.code.is_empty()
                    && saved_files(conn, crew, &recipient)?
                        .iter()
                        .any(|(event, _)| notice.code.contains(event))))
        })?;
        if !left {
            return Ok(());
        }
        self.write(&SYSTEM, "told", &(crew, notice), |tx| {
            let recipient = Recipient::new(tx.conn, crew, spot, (tx.now, tx.limits))?;
            if !notice.screens.is_empty() {
                for (id, _) in by_hand(tx.conn, crew)? {
                    if notice.screens.contains(&id) {
                        tx.conn.execute("DELETE FROM settings WHERE key=?1", [format!("hand:crew:{crew}:{id}")])?;
                        tx.event("canvas.heard", None, Value::Null, json!({"screen": id, "crew": crew}))?;
                    }
                }
            }
            if !notice.picks.is_empty() {
                for (event, _) in crate::canvas::unheard(tx.conn, crew, NEWS)? {
                    if notice.picks.contains(&event) {
                        tx.conn.execute("DELETE FROM settings WHERE key GLOB ?1 AND CAST(value AS INTEGER)=?2", params![format!("pick:crew:{crew}:*"), event])?;
                        tx.event("canvas.heard", None, Value::Null, json!({"pick": event, "crew": crew}))?;
                    }
                }
            }
            if !notice.overlaps.is_empty() {
                for (claim,at,_) in shared_paths(tx.conn,crew,&recipient)? {
                    if notice.overlaps.contains(&(claim,at)) {
                        let issue: i64 = tx.conn.query_row(
                            "UPDATE claims SET overlap_pending=NULL WHERE id=?1 AND overlap_pending=?2 RETURNING issue_id",
                            [claim,at], |row| row.get(0))?;
                        tx.event("claim.told", Some(issue), Value::Null, json!({"claim":claim, "crew":crew}))?;
                    }
                }
            }
            if !notice.code.is_empty() {
                for (event, _) in saved_files(tx.conn, crew, &recipient)? {
                    if notice.code.contains(&event) {
                        tx.conn.execute("UPDATE code_saves SET heard=1 WHERE event=?1", [event])?;
                        tx.event("code.heard", None, Value::Null, json!({"event": event, "crew": crew}))?;
                    }
                }
            }
            crate::notes::heard(tx, crew, &notice.notes)?;
            crate::rooms::told::heard(tx, crew, &notice.rooms)?;
            crate::reviews::heard(tx, crew, &notice.reviews)?;
            crate::votes::heard(tx, crew, &notice.votes)?;
            if !notice.rules.is_empty() {
                let session = recipient.session.as_deref();
                crate::house_rules::heard(tx, crew, session, &notice.rules)?;
            }
            for &comment in &notice.triage {
                let issue = tx.conn.query_row(
                    "UPDATE comments SET triage_for=NULL WHERE id=?1 AND triage_for=?2 RETURNING issue_id",
                    (comment, crew), |r| r.get::<_, i64>(0),
                ).optional()?;
                if let Some(issue) = issue {
                    tx.event("triage.told", Some(issue), Value::Null, json!({"crew":crew,"comment":comment}))?;
                }
            }
            for about in &notice.moves {
                let Some(issue) = unheard(tx.conn, crew, &recipient, about)? else {
                    continue;
                };
                tx.conn.execute(
                    "UPDATE claims SET told_event = ?1 WHERE id = ?2",
                    [about.event, about.claim],
                )?;
                tx.event(
                    "claim.told",
                    Some(issue),
                    Value::Null,
                    json!({ "claim": about.claim, "crew": crew }),
                )?;
            }
            for about in asks.values() {
                // Looked up again: it may have been marked or changed just now.
                let Some(untold) = untold(tx.conn, crew, &recipient, about)? else {
                    continue;
                };
                if untold.reporter {
                    tx.conn.execute("UPDATE asks SET tell_reporter = NULL WHERE id = ?1", [about.ask])?;
                }
                if untold.first {
                    tx.conn.execute(
                        "UPDATE asks SET told_at = ?1 WHERE id = ?2",
                        [tx.now, about.ask],
                    )?;
                }
                for session in untold.shifts {
                    tx.conn.execute(
                        "UPDATE ask_shifts SET told_at = ?1 WHERE ask_id = ?2 AND session_id = ?3",
                        params![tx.now, about.ask, session],
                    )?;
                }
                tx.event(
                    "ask.told",
                    Some(untold.issue),
                    Value::Null,
                    json!({ "ask": about.ask, "crew": crew }),
                )?;
            }
            for about in &notice.news {
                let Some(issue) = unheard_of(tx.conn, crew, &recipient, about)? else {
                    continue;
                };
                if let Some(comment) = about.comment {
                    tx.conn.execute("UPDATE room_names SET crew_id=?1, told_at=?2 WHERE issue_id=?3 AND who='comment'
                        AND told_at IS NULL AND comment_id<=?4 AND comment_id>(SELECT after_comment FROM claims WHERE id=?5)
                        AND comment_id IN (SELECT id FROM comments WHERE issue_id=?3 AND trashed_at IS NULL)",
                        params![crew, tx.now, issue, comment, about.claim])?;
                }
                tx.conn.execute(
                    "UPDATE claims SET given = iif(?2 AND given <> 1, 1, given),
                         end_untold = iif(?3 OR (?2 AND ended_at IS NULL), NULL, end_untold),
                         told_comment = max(coalesce(told_comment, 0), coalesce((
                             SELECT max(comments.id) FROM comments
                             WHERE comments.issue_id = claims.issue_id AND comments.id <= ?4), 0))
                     WHERE id = ?1",
                    params![about.claim, about.given, about.ended, about.comment],
                )?;
                tx.event(
                    "claim.told",
                    Some(issue),
                    Value::Null,
                    json!({ "claim": about.claim, "crew": crew }),
                )?;
            }
            Ok(())
        })
    }
}

/// The same shift must be able to receive a notice and acknowledge it.
fn saved_files(
    conn: &Connection,
    crew: i64,
    recipient: &Recipient<'_>,
) -> Result<Vec<(i64, String)>, CoreError> {
    let mut found = Vec::new();
    let mut saves = conn.prepare_cached(&format!(
        "SELECT v.event, t.prefix || '-' || i.number, v.path, v.lines, {CLAIM_SHIFT}
         FROM code_saves v JOIN claims ON v.claim=claims.id JOIN {SHIFTS} s ON s.id=claims.session_id
         JOIN issues i ON i.id=v.issue_id JOIN teams t ON t.id=i.team_id
         WHERE claims.crew_id=?1 AND claims.ended_at IS NULL AND v.heard=0
         AND i.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY v.event"))?;
    let mut pending = saves.query([crew])?;
    while let Some(row) = pending.next()? {
        if !recipient.hears(row)? {
            continue;
        }
        let event = row.get(0)?;
        let (id, path, lines): (String, String, String) = (row.get(1)?, row.get(2)?, row.get(3)?);
        found.push((
            event,
            format!(
                "The owner saved changes on {id}. {lines}. File:\n{}",
                nonlinear_wire::quoted_by(&path, true, None)
            ),
        ));
        if found.len() == NEWS {
            break;
        }
    }
    Ok(found)
}

fn by_hand(conn: &Connection, crew: i64) -> Result<Vec<(i64, String)>, CoreError> {
    let mut query = conn.prepare_cached(
        "SELECT s.id,s.canvas_id,s.n,s.version,c.say,e.step FROM settings k
        JOIN canvas_screens s ON s.id=CAST(k.value AS INTEGER)
        JOIN canvas_changes c ON c.canvas_id=s.canvas_id AND c.n=s.change_no
        JOIN events e ON e.id=c.event
        WHERE k.key GLOB ?1 ORDER BY s.id",
    )?;
    let mut rows = query.query([format!("hand:crew:{crew}:*")])?;
    let mut due = Vec::new();
    while let Some(row) = rows.next()? {
        let (canvas, n, version): (i64, u32, u32) = (row.get(1)?, row.get(2)?, row.get(3)?);
        let place = match crate::canvas::get(conn, crate::Actor::Crew(crew), canvas) {
            Ok(place) => place,
            Err(CoreError::NotFound(_)) => continue,
            Err(error) => return Err(error),
        };
        // An undo can itself be undone. Keep the receipt until the edit
        // is in force and the designer has actually heard it.
        if !crate::undo_rules::held_after(conn, row.get(5)?, i64::MAX)? {
            continue;
        }
        let what = nonlinear_wire::quoted_by(&row.get::<_, String>(4)?, place.row.outside, None);
        due.push((row.get(0)?, format!("The owner edited screen #{n} on canvas {canvas} by hand in version {version}. Keep these changes. Read the current HTML with `non canvas html {canvas} '#{n}'`.\n{what}")));
        if due.len() == NEWS {
            break;
        }
    }
    Ok(due)
}

fn notice(
    store: &Store,
    conn: &Connection,
    crew: i64,
    spot: Option<&Spot>,
    when: (Ms, Limits),
    said: Option<&str>,
) -> Result<Option<Notice>, CoreError> {
    let recipient = Recipient::new(conn, crew, spot, when)?;
    let news = news(conn, crew, &recipient)?;
    let moves = moves(conn, crew, &recipient)?;
    let claims = of_claims(conn, crew, &recipient, when, said)?;
    let mut comments = conn.prepare_cached(
        "SELECT c.id, t.prefix || '-' || i.number, c.body, c.outside, c.author
        FROM comments c JOIN issues i ON i.id=c.issue_id JOIN teams t ON t.id=i.team_id
        WHERE triage_for=?1 AND c.trashed_at IS NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL
        ORDER BY c.id LIMIT ?2")?;
    let mut rows = comments.query((crew, i64::try_from(NEWS).unwrap_or(i64::MAX)))?;
    let mut triage = Vec::new();
    let mut words = Vec::new();
    while let Some(r) = rows.next()? {
        triage.push(r.get(0)?);
        let id: String = r.get(1)?;
        let body = crate::search::cut(&r.get::<_, String>(2)?, 200);
        let author: String = r.get(4)?;
        let agent = (author != "owner" && author != format!("crew:{crew}"))
            .then(|| crate::views::shown(conn, author))
            .transpose()?;
        words.push(format!(
            "New Triage comment on {id}. Run `non comments {id}` to read more.\n{}",
            nonlinear_wire::quoted_by(&body, r.get(3)?, agent.as_deref())
        ));
    }
    let mut screens = Vec::new();
    for (id, line) in by_hand(conn, crew)? {
        screens.push(id);
        words.push(line);
    }
    let mut picks = Vec::new();
    for (event, line) in crate::canvas::unheard(conn, crew, NEWS)? {
        picks.push(event);
        words.push(line);
    }
    let (reviews, review) = crate::reviews::notice(conn, crew, recipient.session.as_deref())?;
    let (votes, vote) = crate::votes::notice(conn, crew)?;
    let mut code = Vec::new();
    for (event, line) in saved_files(conn, crew, &recipient)? {
        code.push(event);
        words.push(line);
    }
    let notes = crate::notes::waiting(conn, crew, None)?;
    let (rooms, from_owner) = crate::rooms::told::notice(conn, crew, when.0)?;
    let mut overlaps = Vec::new();
    for (claim, at, id) in shared_paths(conn, crew, &recipient)? {
        let issue = crate::issues::find_issue(conn, &id)?;
        let order: Option<String> = conn.query_row(
            "SELECT kind FROM events WHERE id=?1 AND issue_id=?2 AND kind IN ('issue.wait_pull','issue.release_pull')",
            [at,issue.id],|r|r.get(0)).optional()?;
        if let Some(kind) = order {
            let waiting = conn.query_row(
                &format!("SELECT ?1 IN ({})", crate::relations::WAITING_FOR_PULL),
                [issue.id],
                |row| row.get::<_, bool>(0),
            )?;
            let what = if waiting {
                "Wait for the other pull request to merge."
            } else if kind == "issue.wait_pull" {
                "Your pull request goes first."
            } else {
                "The wait for the pull request ended."
            };
            words.push(format!(
                "{id}: {what} Run `non brief {id}` to check the latest changes."
            ));
            overlaps.push((claim, at));
            continue;
        }
        let paths = crate::overlaps::overlaps(conn, &issue, crate::Actor::Crew(crew))?;
        let others = paths
            .iter()
            .filter(|o| o.real)
            .map(|o| o.issue.as_str())
            .collect::<Vec<_>>();
        if !others.is_empty() {
            words.push(format!(
                "{id} shares files with {} on GitHub. Run `non brief {id}` to see the paths.",
                others.join(", ")
            ));
        }
        // A vanished or invisible overlap also needs an acknowledgement.
        overlaps.push((claim, at));
    }
    let mut pulls = Vec::new();
    let looks = store.pull_looks();
    if !looks.is_empty() {
        let elapsed = store.elapsed().1;
        let mut query = conn.prepare_cached(&claimed_pulls())?;
        let mut linked = query.query([crew])?;
        while let Some(row) = linked.next()? {
            if !recipient.hears(row)? {
                continue;
            }
            let (claim, issue, repo, number): (i64, String, i64, u32) =
                (row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?);
            let commit: String = row.get(4)?;
            let state = crate::pulls::state_of(&row.get::<_, String>(5)?)?;
            let Some(one) = looks.get(repo, number, &commit, state) else {
                continue;
            };
            let rule: nonlinear_wire::MergeRules = serde_json::from_str(&row.get::<_, String>(6)?)?;
            let status = one.for_team(when.0, elapsed, rule.no_checks);
            // Even without a next step, the clean status itself says “Ready to merge”.
            if status.verdict == nonlinear_wire::PullVerdict::Clean
                && row.get::<_, bool>("stacked")?
            {
                continue;
            }
            let action = next_action(row, &rule, status.verdict)?;
            if one
                .heard
                .get(&(crew, claim))
                .is_some_and(|heard| heard.verdict == status.verdict && heard.action == action)
            {
                continue;
            }
            let mut says = status.standing(when.0, Some(&one.details));
            says.push_str(&action);
            words.push(format!("{issue}, pull request {number}. {says}"));
            pulls.push((claim, repo, number, status.looked_at, status.verdict));
            // Keep the last line short even when a claim has many pull requests.
            if pulls.len() == 3 {
                break;
            }
        }
    }
    drop(looks);
    let rules = crate::house_rules::unheard(conn, crew, recipient.session.as_deref(), said)?;
    if screens.is_empty()
        && picks.is_empty()
        && overlaps.is_empty()
        && code.is_empty()
        && pulls.is_empty()
        && news.is_empty()
        && moves.is_empty()
        && claims.is_empty()
        && notes.is_empty()
        && rooms.is_empty()
        && triage.is_empty()
        && reviews.is_empty()
        && votes.is_empty()
        && rules.rules.is_empty()
    {
        return Ok(None);
    }
    let mut lines: Vec<String> = moves.iter().map(Move::line).collect();
    lines.extend((!news.is_empty()).then(|| line(&news)));
    lines.extend(commented(&claims));
    if !rooms.is_empty() {
        let count = rooms.len();
        let what = if count == 1 { "message" } else { "messages" };
        let by = if from_owner { " from the owner" } else { "" };
        lines.push(format!("{count} {what}{by} in Rooms. Run `non read new`."));
    }
    lines.extend((!reviews.is_empty()).then_some(review));
    lines.extend((!votes.is_empty()).then_some(vote));
    // One that the answer tells of already has no words here.
    let lost = claims.iter().filter(|one| one.about.ended);
    lines.extend(
        lost.map(|one| one.says.clone())
            .filter(|says| !says.is_empty()),
    );
    // A title never stands inside a sentence, so what has one comes last, each on
    // lines of its own.
    let mut parts = Vec::new();
    if !lines.is_empty() {
        parts.push(lines.join(" "));
    }
    let given = claims.iter().filter(|one| one.about.given);
    parts.extend(given.map(|one| one.says.clone()));
    parts.extend(suggested(&notes));
    for one in &notes {
        let note = one.note;
        parts.push(match &one.on {
            crate::notes::On::Suggestion(..) => continue,
            crate::notes::On::Page(page) => format!("New note or reply on page {page}. Run `non notes --page {page}` and look for note {note}. If it isn’t listed, follow the command at the end to see older notes."),
            crate::notes::On::Canvas(canvas) => format!("New note or reply on canvas {canvas}. Run `non notes --canvas {canvas}` to read note {note}."),
            // The name of a file is somebody's words too, so it has a line of its own.
            crate::notes::On::Lines(spot) => format!(
                "New code note or reply on {0}, saved on {1}. Run `non notes --issue {0}` to read note {note}. File:\n{2}",
                spot.issue,
                nonlinear_wire::lines_called(spot.from, spot.to),
                nonlinear_wire::quoted("", &spot.path),
            ),
        });
    }
    parts.extend(words);
    // The owner's rules come first.
    if !rules.line.is_empty() {
        parts.insert(0, rules.line);
    }
    Ok(Some(Notice {
        stop: None,
        screens,
        picks,
        overlaps,
        reviews,
        votes,
        code,
        pulls,
        rules: rules.rules,
        triage,
        notes: notes.into_iter().map(|one| (one.note, one.reply)).collect(),
        rooms,
        from_owner,
        line: parts.join("\n"),
        asks: news.into_iter().map(|one| one.about).collect(),
        moves: moves.into_iter().map(|one| one.about).collect(),
        news: claims.into_iter().map(|one| one.about).collect(),
    }))
}

/// What became of an agent's suggestions, all in one line, with the reasons below it.
fn suggested(notes: &[crate::notes::Due]) -> Option<String> {
    let (mut line, mut whys) = (Vec::new(), Vec::new());
    for one in notes {
        let crate::notes::On::Suggestion(page, step) = &one.on else {
            continue;
        };
        let note = one.note;
        let Some(step) = step else {
            line.push(format!(
                "New reply to your suggestion {note} on page {page}. Run `non suggestion {note}`."
            ));
            continue;
        };
        // A name stands in no sentence of ours.
        let by = if step.by.is_some() {
            " by another agent"
        } else {
            " by the owner"
        };
        line.push(format!(
            "Your suggestion {note} on page {page} was {}{by}.",
            step.what
        ));
        // After an edit it is what the suggestion said before, and its author knows that.
        if !step.why.is_empty() && step.what != "edited" {
            let why = crate::search::cut(&step.why, 400);
            whys.push(format!(
                "Why, for suggestion {note}:\n{}",
                nonlinear_wire::quoted_by(&why, false, step.by.as_deref())
            ));
        }
    }
    let line = (!line.is_empty()).then(|| line.join(" "))?;
    Some([vec![line], whys].concat().join("\n"))
}

/// Something about a claim that its agent hasn't heard, and the words for it.
struct OfClaim {
    about: NoticeNews,
    /// The issue's ID.
    name: String,
    says: String,
}

/// A comment of the owner's that the holder of a claim hasn't heard of. What was there
/// when the claim began is in the brief.
const UNHEARD_COMMENT: &str = "comments.issue_id = claims.issue_id AND comments.author = 'owner'
    AND comments.trashed_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM room_names n WHERE n.comment_id=comments.id AND (n.who<>'comment' OR n.read_at IS NOT NULL))
    AND comments.id > max(claims.after_comment, coalesce(claims.told_comment, 0))";

struct Recipient<'a> {
    spot: Option<&'a Spot>,
    session: Option<String>,
}

impl<'a> Recipient<'a> {
    /// Look again in the snapshot that supplies or confirms the news.
    fn new(
        conn: &Connection,
        crew: i64,
        spot: Option<&'a Spot>,
        (now, limits): (Ms, Limits),
    ) -> Result<Self, CoreError> {
        let Some(at) = spot else {
            return Ok(Self {
                spot,
                session: None,
            });
        };
        let session = match crew::session_for_command(conn, crew, at, (now, limits)) {
            Ok(found) => found.map(|s| s.id),
            Err(CoreError::StandDown {
                code: crate::StandDownCode::NameInUse,
                ..
            }) => None,
            Err(error) => return Err(error),
        };
        Ok(Self { spot, session })
    }

    fn hears(&self, row: &rusqlite::Row) -> rusqlite::Result<bool> {
        let Some(at) = self.spot else {
            return Ok(true);
        };
        if let Some(shift) = row.get::<_, Option<String>>("shift")? {
            return Ok(self.session.as_ref() == Some(&shift));
        }
        at.was_at(row)
    }

    fn issue(&self, row: &rusqlite::Row) -> rusqlite::Result<Option<i64>> {
        Ok(self.hears(row)?.then_some(row.get(0)?))
    }
}

fn shared_paths(
    conn: &Connection,
    crew: i64,
    recipient: &Recipient,
) -> Result<Vec<(i64, i64, String)>, CoreError> {
    let mut q=conn.prepare_cached(&format!("SELECT claims.id,claims.overlap_pending,t.prefix||'-'||i.number,{CLAIM_SHIFT}
        FROM claims JOIN {SHIFTS} s ON s.id=claims.session_id JOIN issues i ON i.id=claims.issue_id
        JOIN teams t ON t.id=i.team_id WHERE claims.crew_id=?1 AND claims.ended_at IS NULL
        AND claims.overlap_pending IS NOT NULL AND i.trashed_at IS NULL AND t.trashed_at IS NULL ORDER BY claims.id"))?;
    let mut rows = q.query([crew])?;
    let mut result = Vec::new();
    while let Some(row) = rows.next()? {
        if recipient.hears(row)? {
            result.push((row.get(0)?, row.get(1)?, row.get(2)?));
        }
        if result.len() == NEWS {
            break;
        }
    }
    Ok(result)
}

fn next_action(
    row: &rusqlite::Row,
    rule: &nonlinear_wire::MergeRules,
    verdict: nonlinear_wire::PullVerdict,
) -> rusqlite::Result<String> {
    if verdict == nonlinear_wire::PullVerdict::Clean && row.get::<_, bool>(8)? {
        return Ok(rule.who.next_step(row.get(3)?, row.get(7)?));
    }
    Ok(String::new())
}

fn claimed_pulls() -> String {
    use crate::pulls::LIVE_REPO;
    use crate::relations::WAITING_FOR_PULL;
    let approved = crate::git_work::approved("p");
    let linked = crate::git_work::team_links_repo("p");
    format!(
        "SELECT claims.id, t.prefix || '-' || i.number, repos.github_id, p.number,
            p.commit_id, p.state, t.merge_rules,{approved},
            ip.kind IN ('part','finishes') AND p.counts_here AND NOT p.from_outside AND p.into_default AND NOT p.stacked
            AND i.id NOT IN ({WAITING_FOR_PULL}), p.stacked, {CLAIM_SHIFT}
         FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         JOIN issues i ON i.id=claims.issue_id JOIN teams t ON t.id=i.team_id
         JOIN issue_pulls ip ON ip.issue_id=i.id AND ip.kind <> 'not'
         JOIN pull_requests p ON p.id=ip.pull_id JOIN repos ON repos.id=p.repo_id
         WHERE claims.crew_id=?1 AND claims.ended_at IS NULL AND i.trashed_at IS NULL
         AND t.trashed_at IS NULL AND repos.github_id IS NOT NULL AND p.state IN ('open','draft')
         AND {LIVE_REPO} AND {linked}
         ORDER BY claims.id, p.number"
    )
}

/// What a crew member hasn't heard about its claims: which issues the owner gave it, on
/// which of its issues the owner said something, and which claims it lost. Never more of
/// each than can be marked at once. Nothing about an issue in the trash, apart from the
/// claim that ended because it went there.
fn of_claims(
    conn: &Connection,
    crew: i64,
    recipient: &Recipient,
    when: (Ms, Limits),
    said: Option<&str>,
) -> Result<Vec<OfClaim>, CoreError> {
    let mut all = Vec::new();
    let news = |claim, name: String, says| OfClaim {
        about: NoticeNews {
            claim,
            given: false,
            comment: None,
            ended: false,
        },
        name,
        says,
    };
    let there = "i.trashed_at IS NULL AND t.trashed_at IS NULL";
    let mut statement = conn.prepare(&format!(
        "SELECT claims.id, t.prefix || '-' || i.number, i.title, i.outside,
             claims.kind = 'check' AS checks, {CLAIM_SHIFT}
         FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         JOIN issues i ON i.id = claims.issue_id JOIN teams t ON t.id = i.team_id
         WHERE claims.crew_id = ?1 AND claims.ended_at IS NULL AND claims.given <> 1 AND {there}
         ORDER BY claims.id"
    ))?;
    let mut rows = statement.query([crew])?;
    while let Some(row) = rows.next()? {
        if !recipient.hears(row)? {
            continue;
        }
        let (name, title): (String, String) = (row.get(1)?, row.get(2)?);
        let what = if row.get("checks")? {
            format!(
                "The owner assigned you to review {name}. Run `non brief {name}`, then review the issue."
            )
        } else {
            format!("The owner gave you {name}. Run `non brief {name}`, then work on it.")
        };
        let says = format!("{what} Its title:\n{}", quoted_from(&title, row.get(3)?));
        let mut one = news(row.get(0)?, name, says);
        one.about.given = true;
        all.push(one);
    }
    let mut statement = conn.prepare(&format!(
        "SELECT claims.id, t.prefix || '-' || i.number,
             (SELECT max(comments.id) FROM comments WHERE {UNHEARD_COMMENT}) AS newest, {CLAIM_SHIFT}
         FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         JOIN issues i ON i.id = claims.issue_id JOIN teams t ON t.id = i.team_id
         WHERE claims.crew_id = ?1 AND claims.ended_at IS NULL AND newest IS NOT NULL AND {there}
         ORDER BY claims.id"
    ))?;
    let mut rows = statement.query([crew])?;
    while let Some(row) = rows.next()? {
        if !recipient.hears(row)? {
            continue;
        }
        let mut one = news(row.get(0)?, row.get(1)?, String::new());
        one.about.comment = row.get(2)?;
        all.push(one);
    }
    let mut statement = conn.prepare(&format!(
        "SELECT claims.id, claims.issue_id, t.prefix || '-' || i.number, {CLAIM_SHIFT}
         FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         JOIN issues i ON i.id = claims.issue_id JOIN teams t ON t.id = i.team_id
         WHERE claims.crew_id = ?1 AND claims.end_untold = 1 AND claims.ended_at IS NOT NULL
         ORDER BY claims.id"
    ))?;
    let mut rows = statement.query([crew])?;
    while let Some(row) = rows.next()? {
        if !recipient.hears(row)? {
            continue;
        }
        let Some(says) = how_it_was_lost(conn, when, row.get(1)?, crew, row.get(0)?, said)? else {
            continue;
        };
        let mut one = news(row.get(0)?, row.get(2)?, says);
        one.about.ended = true;
        all.push(one);
    }
    let mut counts = [0; 3];
    all.retain(|one| {
        let kind = match &one.about {
            NoticeNews { given: true, .. } => 0,
            NoticeNews { ended: true, .. } => 1,
            _ => 2,
        };
        counts[kind] += 1;
        counts[kind] <= NEWS
    });
    Ok(all)
}

/// One sentence for all the issues that the owner said something on.
fn commented(claims: &[OfClaim]) -> Option<String> {
    let on = claims.iter().filter(|one| one.about.comment.is_some());
    let names: Vec<&str> = on.map(|one| one.name.as_str()).collect();
    let run = match names.as_slice() {
        [] => return None,
        [only] => format!("Run `non comments {only}`."),
        _ => "Run `non comments` with each ID.".into(),
    };
    Some(format!(
        "The owner commented on {}. {run}",
        names.join(", ")
    ))
}

/// The issue of a piece of news that still waits to be marked: the claim is the crew
/// member's, and what is said of it is so and hasn't been heard.
fn unheard_of(
    conn: &Connection,
    crew: i64,
    recipient: &Recipient,
    about: &NoticeNews,
) -> Result<Option<i64>, CoreError> {
    let sql = format!(
        "SELECT claims.issue_id, {CLAIM_SHIFT} FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         WHERE claims.id = :claim AND claims.crew_id = :crew AND (
             (:given AND claims.given <> 1 AND claims.ended_at IS NULL)
             OR (:ended AND claims.end_untold = 1 AND claims.ended_at IS NOT NULL)
             OR EXISTS(SELECT 1 FROM comments WHERE {UNHEARD_COMMENT} AND comments.id <= :comment))"
    );
    let values = named_params! {
        ":claim": about.claim,
        ":crew": crew,
        ":given": about.given,
        ":ended": about.ended,
        ":comment": about.comment,
    };
    Ok(conn
        .query_row(&sql, values, |r| recipient.issue(r))
        .optional()?
        .flatten())
}

/// Which shifts of a question this recipient is confirming for.
struct UntoldAsk {
    issue: i64,
    first: bool,
    reporter: bool,
    shifts: Vec<String>,
}

/// The issue of a question that still waits to be marked: the crew member asked
/// it, that change is its latest, and this shift hasn't heard of it.
fn untold(
    conn: &Connection,
    crew: i64,
    recipient: &Recipient,
    about: &NoticeAsk,
) -> Result<Option<UntoldAsk>, CoreError> {
    let reporter = conn
        .query_row(
            "SELECT issue_id FROM asks WHERE id = ?1 AND tell_reporter = ?2 AND reopened_at = ?3 AND closed_at IS NULL",
            params![about.ask, crew, about.changed_at],
            |r| r.get::<_, i64>(0),
        )
        .optional()?;
    let first = conn
        .query_row(
            &format!(
                "SELECT a.issue_id, s.shift, s.folder, s.worktree, s.run, s.program
                 FROM asks a LEFT JOIN {SHIFTS} s ON s.id = a.session_id
                 WHERE a.id = ?1 AND a.crew_id = ?2 AND a.told_at IS NULL
                   AND iif(a.closed_at IS NULL, a.reopened_at, a.answered_at) = ?3"
            ),
            params![about.ask, crew, about.changed_at],
            |r| recipient.issue(r),
        )
        .optional()?
        .flatten();
    let mut statement = conn.prepare(&format!(
        "SELECT a.issue_id, w.session_id, s.shift, s.folder, s.worktree, s.run, s.program
         FROM ask_shifts w JOIN asks a ON a.id = w.ask_id
         LEFT JOIN {SHIFTS} s ON s.id = w.session_id
         WHERE w.ask_id = ?1 AND a.crew_id = ?2 AND w.told_at IS NULL
           AND iif(a.closed_at IS NULL, a.reopened_at, a.answered_at) = ?3"
    ))?;
    let mut rows = statement.query(params![about.ask, crew, about.changed_at])?;
    let mut issue = first.or(reporter);
    let mut shifts = Vec::new();
    while let Some(r) = rows.next()? {
        if let Some(id) = recipient.issue(r)? {
            issue = Some(id);
            shifts.push(r.get(1)?);
        }
    }
    Ok(issue.map(|issue| UntoldAsk {
        issue,
        first: first.is_some(),
        reporter: reporter.is_some(),
        shifts,
    }))
}

/// What a crew member hasn't heard, oldest question first. Never more than can be
/// marked at once: the rest comes with the next notice. Nothing is said about an
/// issue while it is in the trash, nor about a question that has no time of when it
/// changed: a notice is marked by that.
fn news(conn: &Connection, crew: i64, recipient: &Recipient) -> Result<Vec<News>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT one.id, iif(one.closed_at IS NULL, one.reopened_at, one.answered_at),
             t.prefix || '-' || i.number, one.closed_at IS NULL, one.reporter,
             (SELECT withdrawn_by IS NOT NULL FROM asks WHERE id = one.id) AS withdrawn,
             s.shift, s.folder, s.worktree, s.run, s.program
         FROM (
             SELECT id, issue_id, crew_id, session_id, closed_at, reopened_at, answered_at, 0 AS reporter
             FROM asks WHERE crew_id = ?1 AND told_at IS NULL
             UNION ALL
             SELECT a.id, a.issue_id, a.crew_id, w.session_id, a.closed_at, a.reopened_at,
                 a.answered_at, 0
             -- CROSS keeps the order: `asks` only grows, and every reply looks here.
             FROM ask_shifts w CROSS JOIN asks a ON a.id = w.ask_id
             WHERE a.crew_id = ?1 AND w.told_at IS NULL
             UNION ALL
             SELECT id, issue_id, crew_id, NULL, NULL, reopened_at, NULL, 1
             FROM asks WHERE tell_reporter = ?1 AND closed_at IS NULL
         ) one
         LEFT JOIN {SHIFTS} s ON s.id = one.session_id
         JOIN issues i ON i.id = one.issue_id
         JOIN teams t ON t.id = i.team_id
         WHERE iif(one.closed_at IS NULL, one.reopened_at, one.answered_at) IS NOT NULL
           AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY one.id"
    ))?;
    let mut news = Vec::new();
    let mut rows = statement.query([crew])?;
    while let Some(r) = rows.next()? {
        let ask: i64 = r.get(0)?;
        if news.last().is_some_and(|last: &News| last.about.ask == ask)
            || (!r.get::<_, bool>(4)? && !recipient.hears(r)?)
        {
            continue;
        }
        news.push(News {
            about: NoticeAsk {
                ask,
                changed_at: r.get(1)?,
            },
            name: r.get(2)?,
            reopened: r.get(3)?,
            withdrawn: r.get("withdrawn")?,
        });
        if news.len() == NEWS {
            break;
        }
    }
    Ok(news)
}

/// An issue that the crew member has, under another ID than it knows.
struct Move {
    about: NoticeMove,
    knows: String,
    now: String,
}

impl Move {
    fn line(&self) -> String {
        format!("{} is {} now.", self.knows, self.now)
    }
}

/// A move that the holder of a claim hasn't heard of. The one before the claim began is
/// none: it took the issue under the ID it has since then.
const UNHEARD: &str = "events.issue_id = claims.issue_id AND events.kind = 'issue.team'
    AND events.id > max(after_event, coalesce(told_event, 0))";

/// What its issues are called now, for those that it knows under another ID. One that went
/// away and is back has the ID that it knows.
fn moves(conn: &Connection, crew: i64, recipient: &Recipient) -> Result<Vec<Move>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT claims.id,
             (SELECT max(id) FROM events WHERE {UNHEARD}) AS last,
             (SELECT before ->> 'issue' FROM events WHERE {UNHEARD} ORDER BY id LIMIT 1) AS knows,
             t.prefix || '-' || i.number AS now, {CLAIM_SHIFT}
         FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         JOIN issues i ON i.id = claims.issue_id JOIN teams t ON t.id = i.team_id
         WHERE claims.crew_id = ?1 AND claims.ended_at IS NULL AND last IS NOT NULL
           AND knows <> now AND i.trashed_at IS NULL AND t.trashed_at IS NULL
         ORDER BY claims.id"
    ))?;
    let mut moves = Vec::new();
    let mut rows = statement.query([crew])?;
    while let Some(r) = rows.next()? {
        if !recipient.hears(r)? {
            continue;
        }
        moves.push(Move {
            about: NoticeMove {
                claim: r.get(0)?,
                event: r.get(1)?,
            },
            knows: r.get(2)?,
            now: r.get(3)?,
        });
        if moves.len() == NEWS {
            break;
        }
    }
    Ok(moves)
}

/// The issue of a move that still waits to be marked: it is one of the claim's issue, the
/// crew member has that claim, and hasn't heard of it.
fn unheard(
    conn: &Connection,
    crew: i64,
    recipient: &Recipient,
    about: &NoticeMove,
) -> Result<Option<i64>, CoreError> {
    let sql = format!(
        "SELECT claims.issue_id, {CLAIM_SHIFT} FROM claims JOIN {SHIFTS} s ON s.id = claims.session_id
         JOIN events ON {UNHEARD}
         WHERE claims.id = ?1 AND claims.crew_id = ?2 AND claims.ended_at IS NULL AND events.id = ?3"
    );
    let values = [about.claim, crew, about.event];
    Ok(conn
        .query_row(&sql, values, |r| recipient.issue(r))
        .optional()?
        .flatten())
}

/// The news as one line: answers first, each issue named once.
fn line(news: &[News]) -> String {
    let names = |reopened: bool, withdrawn: bool| {
        let mut names: Vec<&str> = Vec::new();
        let its = |one: &&News| one.reopened == reopened && one.withdrawn == withdrawn;
        for one in news.iter().filter(its) {
            if !names.contains(&one.name.as_str()) {
                names.push(&one.name);
            }
        }
        names
    };
    let mut parts = Vec::new();
    let (answered, reopened) = (names(false, false), names(true, false));
    if !answered.is_empty() {
        parts.push(format!(
            "Answered: {}. {}",
            answered.join(", "),
            run(&answered)
        ));
    }
    let withdrawn = names(false, true);
    if !withdrawn.is_empty() {
        let (questions, were, they) = match news.iter().filter(|one| one.withdrawn).count() {
            1 => ("question", "was", "it's"),
            _ => ("questions", "were", "they're"),
        };
        parts.push(format!(
            "Your {questions} about {} {were} closed without an answer because {they} no longer needed.",
            withdrawn.join(", ")
        ));
    }
    if !reopened.is_empty() {
        parts.push(open_again(&reopened));
    }
    parts.join(" ")
}

/// Says that the questions on these issues are open again.
pub(crate) fn open_again(names: &[&str]) -> String {
    format!(
        "Open again: {}. The owner says that isn't what they said. {}",
        names.join(", "),
        run(names)
    )
}

/// What to do about them.
fn run(names: &[&str]) -> String {
    match names {
        [only] => format!("Run `non view {only}`."),
        _ => "Run `non view` with each ID.".into(),
    }
}
