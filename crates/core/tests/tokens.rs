//! What was read and written: counted once, put with whoever it belongs to, and kept as
//! numbers only.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use common::asked::lines_after;
use common::bin::trash;
use common::{DAY, MINUTE, newest_event};
use jiff::civil::DateTime;
use jiff::tz::TimeZone;
use nonlinear_core::testing::{Agent, Bench, owner_ctx};
use nonlinear_core::{
    Actor, AiProgram, Answer, Clock, CoreError, Counts, Ctx, FilePart, Mark, Ms, NewAccount,
    NoIssueTokens, Priced, SignOn, TokenFolder, Tokens, TrashKind, Used, is_a_models_name,
    is_a_runs_name, rate_of,
};

const HOUR: Ms = 60 * MINUTE;
const CLAUDE: AiProgram = AiProgram::Claude;
const FOLDER: &str = "folder-1";

/// That of Claude's usual sign-in.
fn folder() -> TokenFolder {
    folder_of(CLAUDE, None, FOLDER)
}

fn folder_of(program: AiProgram, account: Option<i64>, key: &str) -> TokenFolder {
    TokenFolder {
        program,
        account,
        key: key.into(),
    }
}

fn zone() -> TimeZone {
    TimeZone::get("America/New_York").unwrap()
}

fn wall(at: &str) -> Ms {
    let at: DateTime = at.parse().unwrap();
    at.to_zoned_datetime(zone())
        .unwrap()
        .timestamp()
        .as_millisecond()
}

fn go_to(b: &Bench, at: &str) {
    b.clock.advance(wall(at) - b.clock.now());
    b.store.tick().unwrap();
}

/// A bench that counts, on a winter morning in New York.
fn counting() -> Bench {
    let b = Bench::quick();
    go_to(&b, "2024-01-15T09:00");
    b.store.count_tokens(&owner_ctx(), true).unwrap();
    b
}

/// An answer with 10 tokens read and 1 written.
fn answer(id: i64, run: &str, at: Ms) -> Answer {
    Answer {
        id,
        run: run.into(),
        at,
        model: Some("model-a".into()),
        rate: String::new(),
        used: used(10, 1),
    }
}

fn used(input: i64, output: i64) -> Used {
    Used {
        input,
        output,
        ..Used::default()
    }
}

/// Saves what stands in one file.
fn keep(b: &Bench, file: &str, mark: &Mark, answers: &[Answer]) -> Result<usize, CoreError> {
    let part = FilePart {
        file: file.into(),
        mark: mark.clone(),
        answers: answers.to_vec(),
        thinks: Vec::new(),
        odd: Vec::new(),
    };
    let too_old = b.store.save_tokens(&folder(), &[part], &zone())?;
    Ok(too_old.len())
}

fn save(b: &Bench, file: &str, answers: &[Answer]) {
    keep(b, file, &Mark::default(), answers).unwrap();
}

/// Everything there is has been read, now.
fn read_all(b: &Bench, files: &[&str]) {
    looked(b, files, true);
}

fn looked(b: &Bench, files: &[&str], settles: bool) {
    let files: Vec<String> = files.iter().map(|file| (*file).into()).collect();
    let now = b.clock.now();
    let noted = b
        .store
        .tokens_are_read(&folder(), &files, now, settles, &zone());
    noted.unwrap();
}

fn tokens_from(b: &Bench, from: Ms) -> Tokens {
    b.store.tokens_in(&zone(), from, b.clock.now()).unwrap()
}

fn tokens(b: &Bench) -> Tokens {
    tokens_from(b, 0)
}

fn days(tokens: &Tokens) -> Vec<(&str, Option<i64>)> {
    let days = tokens.days.iter();
    days.map(|one| (&*one.day, one.tokens)).collect()
}

/// All that was read and written.
fn all(b: &Bench) -> i64 {
    tokens(b).days.iter().filter_map(|day| day.tokens).sum()
}

fn counts(read: i64, written: i64, read_again: i64, sessions: i64) -> Counts {
    Counts {
        read,
        written,
        read_again,
        sessions,
        would_have_cost: None,
    }
}

/// An agent in a run of this name.
fn agent_in(b: &Bench, name: &str, run: &str) -> Agent {
    let agent = b.agent(name, "one");
    b.store.sign_off(&agent.ctx()).unwrap();
    sign_on(b, &agent, run)
}

fn sign_on(b: &Bench, agent: &Agent, run: &str) -> Agent {
    let on = SignOn {
        program: "claude".into(),
        folder: b.dir.path().join(format!("crew-{}", agent.id)),
        worktree: None,
        external_id: Some(run.into()),
        hooked: true,
        wrapped: false,
        take_over: false,
    };
    let ctx = Ctx {
        actor: Actor::Crew(agent.id),
        session: None,
        request_id: None,
    };
    let session = b.store.sign_on(&ctx, on).unwrap();
    Agent {
        session,
        ..agent.clone()
    }
}

fn claim(b: &Bench, agent: &Agent, id: &str) {
    b.store.claim(&agent.ctx(), id, false, &[]).unwrap();
}

// ---- Turned on or not ----

/// The page says how many files have been read of those that are there. One on a disk that isn't
/// connected isn't there, and nobody is reading it.
#[test]
fn files_in_a_folder_that_is_away_are_no_progress() {
    let b = counting();
    let now = b.clock.now();
    save(&b, "a", &[answer(1, "one", now)]);
    save(&b, "b", &[answer(2, "two", now)]);
    read_all(&b, &["a", "b"]);
    // Another account comes, and its files are read for the first time.
    let other = folder_of(AiProgram::Codex, None, "folder-2");
    keep_in(&b, &other, &[answer(3, "three", now)]);
    assert!(tokens(&b).is_reading);
    assert_eq!(b.store.session_files_read().unwrap(), 3);
    b.store.tokens_are_away(&folder()).unwrap();
    assert!(tokens(&b).is_reading);
    assert_eq!(b.store.session_files_read().unwrap(), 1);
    // What was counted in there stays, and so do the files once it is back.
    assert_eq!(all(&b), 33);
    read_all(&b, &["a", "b"]);
    assert_eq!(b.store.session_files_read().unwrap(), 3);
}

#[test]
fn nothing_is_counted_until_the_owner_turns_it_on() {
    let b = Bench::quick();
    assert!(!b.store.counts_tokens().unwrap());
    let now = b.clock.now();
    let save = || {
        let answers = [answer(1, "run", now)];
        keep(&b, "f", &Mark::default(), &answers)
    };
    assert!(matches!(save(), Err(CoreError::Forbidden(_))));
    let read = b.store.tokens_are_read(&folder(), &[], now, true, &zone());
    assert!(matches!(read, Err(CoreError::Forbidden(_))));
    assert_eq!(b.store.token_marks(FOLDER).unwrap().len(), 0);
    let off = tokens(&b);
    assert!(!off.is_counting && !off.is_reading);
    assert_eq!(off.days.len(), 1);

    // An agent can't.
    let agent = b.agent("agent-a", "one");
    let refused = b.store.count_tokens(&agent.ctx(), true);
    assert!(matches!(refused, Err(CoreError::Forbidden(_))));

    let at = newest_event(&b);
    b.store.count_tokens(&owner_ctx(), true).unwrap();
    b.store.count_tokens(&owner_ctx(), true).unwrap();
    save().unwrap();
    let on = tokens(&b);
    assert!(on.is_counting && on.is_reading);
    // How far that is, only whoever reads the files can say.
    assert_eq!((on.files, b.store.session_files_read().unwrap()), (None, 1));
    assert_eq!(all(&b), 11);
    // Off again, and what was counted stays.
    b.store.count_tokens(&owner_ctx(), false).unwrap();
    assert!(matches!(save(), Err(CoreError::Forbidden(_))));
    assert_eq!(all(&b), 11);
    let lines = lines_after(&b, at);
    let said: Vec<_> = lines
        .iter()
        .map(|line| (&*line.what, line.after.as_deref()))
        .collect();
    assert_eq!(
        said,
        [
            ("tokens.count", Some("Tokens are counted")),
            ("tokens.count", Some("Tokens aren't counted"))
        ],
        "a reading has no line of its own"
    );
}

#[test]
fn a_notice_that_closes_itself_doesnt_change_usage() {
    let b = counting();
    save(&b, "f", &[answer(1, "run", b.clock.now())]);
    assert_eq!(all(&b), 11);
    let trouble = nonlinear_core::Trouble::Housekeeping;
    assert_eq!(b.store.numbers().unwrap().waiting, 0);
    b.store.tell_trouble(trouble, true).unwrap();
    // Reading the same answer again neither adds a notice nor closes the one that waits.
    let before = b.store.numbers().unwrap();
    assert_eq!(before.waiting, 1);
    save(&b, "f", &[answer(1, "run", b.clock.now())]);
    assert_eq!(b.store.numbers().unwrap(), before);
    b.store.tell_trouble(trouble, false).unwrap();
    assert_eq!(b.store.numbers().unwrap().waiting, 0);
    assert_eq!(all(&b), 11);
}

// ---- Once ----

#[test]
fn an_answer_counts_once_however_often_it_stands_there() {
    let b = counting();
    let now = b.clock.now();
    let one = answer(1, "run", now);
    save(&b, "f", &[one.clone(), one.clone()]);
    save(&b, "f", std::slice::from_ref(&one));
    // In a session that was copied from the first one it has another run and time.
    save(
        &b,
        "copy",
        &[
            answer(1, "other-run", now + HOUR),
            answer(2, "other-run", now),
        ],
    );
    assert_eq!(all(&b), 22);
    assert_eq!(tokens(&b).programs[0].counts, counts(20, 2, 0, 2));
}

#[test]
fn an_answer_that_grew_counts_with_what_it_has_in_the_end() {
    let b = counting();
    let at = wall("2024-01-14T23:59");
    let mut one = answer(1, "run", at);
    save(&b, "f", &[one.clone()]);
    // More was written meanwhile, and it is another day by now.
    one.at += HOUR;
    one.used = used(10, 500);
    save(&b, "f", &[one.clone()]);
    one.used = used(10, 30);
    save(&b, "f", &[one]);
    assert_eq!(days(&tokens(&b))[0], ("2024-01-14", Some(510)));
    assert_eq!(all(&b), 510);
}

#[test]
fn old_names_go_and_still_nothing_counts_twice() {
    let b = counting();
    let now = b.clock.now();
    let (old, new) = (
        answer(1, "run", now - 8 * DAY),
        answer(2, "run", now - 6 * DAY),
    );
    save(&b, "f", &[old.clone(), new.clone()]);
    let names = || -> i64 {
        let sql = "SELECT count(*) FROM token_answers";
        b.store
            .read(|c| Ok(c.query_row(sql, [], |r| r.get(0))?))
            .unwrap()
    };
    assert_eq!(names(), 2);
    read_all(&b, &["f"]);
    assert_eq!(names(), 1);
    // The whole file once more, as after moving to another Mac, and a copy of it.
    let again = |file: &str, answers: &[Answer]| {
        let too_old = keep(&b, file, &Mark::default(), answers);
        assert_eq!(too_old.unwrap(), 1, "it is said, also of a copy");
    };
    again("f", &[old.clone(), new.clone()]);
    again("copy", &[old, new, answer(3, "copy", now)]);
    assert_eq!(all(&b), 33);
    // Another run, of which nothing was counted on that day: nobody can tell.
    let before = days(&tokens(&b)).len();
    let late = [
        answer(4, "late", now - 7 * DAY - 1),
        answer(5, "late", now - 7 * DAY),
    ];
    assert_eq!(keep(&b, "late", &Mark::default(), &late).unwrap(), 1);
    let known = tokens(&b);
    let known = days(&known);
    assert_eq!(known.len(), before);
    let of = |back: usize| known[known.len() - 1 - back].1;
    assert_eq!(
        (of(8), of(7), of(6), of(5)),
        (Some(11), None, Some(11), Some(0))
    );
}

#[test]
fn letting_go_of_old_names_doesnt_scan_every_answer() {
    let b = counting();
    let asked = common::listen_to_writing(&b);
    read_all(&b, &[]);
    let asked = asked.lock().unwrap();
    let sql = asked
        .iter()
        .find(|sql| sql.contains("DELETE FROM token_answers"))
        .unwrap();
    let plan = common::plan(&b, sql, Some(1)).join("\n");
    assert!(!plan.contains("SCAN token_answers"), "{sql}\n{plan}");
}

#[test]
fn as_long_as_a_file_cant_be_read_nothing_is_settled() {
    let b = counting();
    let now = b.clock.now();
    let mark = Mark {
        unread_to: Some(now),
        ..Mark::default()
    };
    keep(&b, "locked", &mark, &[]).unwrap();
    looked(&b, &["locked"], false);
    assert_eq!(tokens(&b).programs[0].not_read, 1);
    // It can be read after all.
    save(&b, "locked", &[answer(1, "run", now - 20 * DAY)]);
    assert_eq!(all(&b), 11);
    assert_eq!(tokens(&b).programs[0].not_read, 0);
}

/// The name went ten minutes ago. The clock has just gone back an hour.
fn after_an_hour_back() -> (Bench, Answer) {
    let b = counting();
    let old = answer(1, "run", b.clock.now());
    save(&b, "f", std::slice::from_ref(&old));
    b.clock.advance(7 * DAY + 10 * MINUTE);
    read_all(&b, &["f"]);
    b.clock.advance(-HOUR);
    (b, old)
}

#[test]
fn an_archive_after_an_hour_back_doesnt_count_twice() {
    let (b, old) = after_an_hour_back();
    let late = keep(&b, "archive", &Mark::default(), &[old]).unwrap();
    assert_eq!(all(&b), 11);
    assert_eq!(late, 1);
}

#[test]
fn a_year_back_leaves_new_answers_in_and_old_ones_out() {
    let b = counting();
    let old = answer(1, "run", b.clock.now() - MINUTE);
    save(&b, "f", std::slice::from_ref(&old));
    b.clock.advance(365 * DAY);
    read_all(&b, &["f"]);
    b.clock.advance(-365 * DAY);
    let corrected = b.clock.now();
    read_all(&b, &["f"]);
    b.clock.advance(HOUR);
    assert_eq!(keep_in(&b, &folder(), &[old]), 1);
    let new = [answer(2, "run", corrected + MINUTE)];
    assert_eq!(keep_in(&b, &folder(), &new), 0);
    assert_eq!(all(&b), 22);
}

#[test]
fn setting_the_clock_back_twice_keeps_old_copies_out() {
    let (b, old) = after_an_hour_back();
    read_all(&b, &["f"]);
    b.clock.advance(-HOUR);
    read_all(&b, &["f"]);
    assert_eq!(keep_in(&b, &folder(), &[old]), 1);
    assert_eq!(all(&b), 11);
}

#[test]
fn going_ahead_again_keeps_the_old_limit_until_more_names_go() {
    let (b, old) = after_an_hour_back();
    read_all(&b, &["f"]);
    b.clock.advance(HOUR);
    let late = [
        answer(2, "late", old.at),
        answer(3, "run", old.at + 10 * MINUTE),
    ];
    assert_eq!(keep_in(&b, &folder(), &late), 1);
    assert_eq!(days(&tokens(&b))[0], ("2024-01-15", None));
}

#[test]
fn a_copy_in_another_folder_after_the_clock_went_back_counts_once() {
    let (b, old) = after_an_hour_back();
    let other = folder_of(CLAUDE, None, "folder-2");
    let both = [old, answer(2, "run", b.clock.now())];
    assert_eq!(keep_in(&b, &other, &both), 1);
    read_through(&b, &other);
    assert_eq!(all(&b), 22);
}

#[test]
fn a_clock_that_once_ran_ahead_keeps_nothing_out() {
    let b = counting();
    b.clock.advance(400 * DAY);
    read_all(&b, &[]);
    b.clock.advance(-400 * DAY);
    save(&b, "f", &[answer(1, "run", b.clock.now())]);
    assert_eq!(all(&b), 11);
    // Neither in this folder nor in another one, where the same run goes on.
    let other = folder_of(CLAUDE, None, "folder-2");
    keep_in(&b, &other, &[answer(2, "run", b.clock.now())]);
    assert_eq!(all(&b), 22);
}

// ---- Days ----

#[test]
fn an_answer_is_on_the_day_of_the_clock_on_the_wall() {
    let b = Bench::quick();
    go_to(&b, "2024-03-12T09:00");
    b.store.count_tokens(&owner_ctx(), true).unwrap();
    let at = |id, at| answer(id, "run", wall(at));
    save(
        &b,
        "f",
        &[
            at(1, "2024-03-09T23:59:59"),
            at(2, "2024-03-10T00:00"),
            // The clock went from 2 to 3 on that day.
            at(3, "2024-03-10T03:30"),
            at(4, "2024-03-10T23:59:59"),
            at(5, "2024-03-11T00:00"),
        ],
    );
    read_all(&b, &["f"]);
    let from = b.store.last_days_in(&zone(), 4);
    assert_eq!(
        days(&tokens_from(&b, from)),
        [
            ("2024-03-09", Some(11)),
            ("2024-03-10", Some(33)),
            ("2024-03-11", Some(11)),
            ("2024-03-12", Some(0))
        ]
    );
    // A day counts as a whole, and it says so.
    let half = tokens_from(&b, wall("2024-03-10T12:00"));
    assert_eq!(
        (half.from, half.to),
        (wall("2024-03-10T00:00"), b.clock.now())
    );
    let (from, to) = (wall("2024-03-10T12:00"), wall("2024-03-10T13:00"));
    let one = b.store.tokens_in(&zone(), from, to).unwrap();
    let day = (wall("2024-03-10T00:00"), wall("2024-03-11T00:00"));
    assert_eq!((one.from, one.to), day);
    assert_eq!(one.counted_programs, ["Claude", "Codex"]);
    assert_eq!(days(&half)[0], ("2024-03-10", Some(33)));
    assert_eq!(half.programs[0].counts.read, 40);
    assert_eq!(half.programs[0].since.as_deref(), Some("2024-03-09"));
}

#[test]
fn a_day_that_nobody_knows_isnt_nothing() {
    let b = counting();
    let now = b.clock.now();
    save(
        &b,
        "f",
        &[answer(1, "run", now - 40 * DAY), answer(2, "run", now)],
    );
    let of = |tokens: &Tokens, back: usize| tokens.days[tokens.days.len() - 1 - back].tokens;
    // Not everything has been read yet.
    let first = tokens(&b);
    assert_eq!(
        (of(&first, 0), of(&first, 1), of(&first, 40)),
        (Some(11), None, Some(11))
    );
    assert!(first.is_reading);

    read_all(&b, &["f"]);
    let read = tokens(&b);
    assert!(!read.is_reading);
    // Before that the program may have taken files away.
    assert_eq!(
        (of(&read, 1), of(&read, 28), of(&read, 29)),
        (Some(0), Some(0), None)
    );

    // Two days on without a look: the day of the last one may have had more.
    b.clock.advance(2 * DAY);
    let later = tokens(&b);
    assert_eq!(
        (of(&later, 0), of(&later, 1), of(&later, 2)),
        (None, None, Some(11))
    );
    read_all(&b, &["f"]);
    let looked = tokens(&b);
    assert_eq!((of(&looked, 0), of(&looked, 1)), (Some(0), Some(0)));

    // Long without a look, and files may have come and gone.
    b.clock.advance(60 * DAY);
    read_all(&b, &["f"]);
    let long = tokens(&b);
    assert_eq!(
        (of(&long, 28), of(&long, 29), of(&long, 62)),
        (Some(0), None, Some(11))
    );
}

// ---- Whose, and for which issue ----

#[test]
fn an_answer_goes_to_the_agent_and_the_issue_of_its_run_at_that_moment() {
    let b = counting();
    let one = agent_in(&b, "agent-a", "run-a");
    let two = agent_in(&b, "agent-b", "run-b");
    let (first, second) = (b.issue("first"), b.issue("second"));
    let mut at = Vec::new();
    let mut moment = || {
        b.pass(MINUTE);
        at.push(b.clock.now());
        b.pass(MINUTE);
    };
    moment(); // 0: nothing claimed yet
    claim(&b, &one, &first);
    moment(); // 1: the first
    b.store.unclaim(&one.ctx(), &first, None).unwrap();
    moment(); // 2: nothing
    claim(&b, &one, &second);
    claim(&b, &two, &first);
    moment(); // 3: the second, and the other agent has the first
    // The run ends, and with it its name. That is when most of it is counted.
    b.store.sign_off(&one.ctx()).unwrap();

    let mut answers: Vec<Answer> = at
        .iter()
        .zip(1..)
        .map(|(at, id)| answer(id, "run-a", *at))
        .collect();
    answers.push(answer(5, "run-b", at[3]));
    answers.push(answer(6, "nobodys", at[3]));
    save(&b, "f", &answers);

    let all = tokens(&b);
    let agents: Vec<_> = all
        .agents
        .iter()
        .map(|one| (&*one.agent.name, one.counts))
        .collect();
    assert_eq!(
        agents,
        [
            ("agent-a", Some(counts(40, 4, 0, 1))),
            ("agent-b", Some(counts(10, 1, 0, 1)))
        ]
    );
    assert_eq!(all.no_agent, Some(counts(10, 1, 0, 1)));
    let issues: Vec<_> = all
        .issues
        .iter()
        .map(|one| {
            let names: Vec<&str> = one.agents.iter().map(|agent| &*agent.name).collect();
            (&*one.id, one.tokens, one.sessions, names)
        })
        .collect();
    assert_eq!(
        issues,
        [
            (&*first, 22, 2, vec!["agent-a", "agent-b"]),
            (&*second, 11, 1, vec!["agent-a"])
        ]
    );
    let no_issue = |tokens, sessions| {
        Some(NoIssueTokens {
            tokens,
            sessions,
            would_have_cost: None,
        })
    };
    assert_eq!(all.no_issue, no_issue(33, 2));
    adds_up(&all);
}

/// By day, by program, by model, by agent and by issue it has to come to the same.
fn adds_up(all: &Tokens) {
    let much = |counts: &Counts| counts.read + counts.written;
    let sum: i64 = all.days.iter().filter_map(|day| day.tokens).sum();
    let programs: i64 = all.programs.iter().map(|one| much(&one.counts)).sum();
    let models: i64 = all.models.iter().map(|one| much(&one.counts)).sum();
    let agents = all.agents.iter().filter_map(|one| one.counts.as_ref());
    let agents: i64 = agents.chain(&all.no_agent).map(much).sum();
    let issues: i64 = all.issues.iter().map(|one| one.tokens).sum();
    let others = all.other_issues.map_or(0, |one| one.tokens);
    let issues = issues + others + all.no_issue.map_or(0, |one| one.tokens);
    assert_eq!([programs, models, agents, issues], [sum; 4]);
    for one in &all.programs {
        let mut accounts = Counts::default();
        for Counts {
            read,
            written,
            read_again,
            ..
        } in one.accounts.iter().map(|account| account.counts)
        {
            accounts.read += read;
            accounts.written += written;
            accounts.read_again += read_again;
        }
        let sessions = one.counts.sessions;
        assert_eq!(
            Counts {
                would_have_cost: one.counts.would_have_cost,
                sessions,
                ..accounts
            },
            one.counts
        );
    }
}

#[test]
fn an_answer_in_the_very_moment_that_a_claim_ends_isnt_for_that_issue() {
    let b = counting();
    let agent = agent_in(&b, "agent-a", "run-a");
    let id = b.issue("one");
    let began = b.clock.now();
    claim(&b, &agent, &id);
    b.pass(MINUTE);
    b.store.unclaim(&agent.ctx(), &id, None).unwrap();
    let sql = "SELECT started_at, ended_at FROM claims";
    let claimed = b
        .store
        .read(|c| Ok(c.query_row(sql, [], |r| Ok((r.get(0)?, r.get(1)?)))?));
    let (start, end): (Ms, Ms) = claimed.unwrap();
    assert!(began <= start && start < end);
    save(
        &b,
        "f",
        &[
            answer(1, "run-a", start - 1),
            answer(2, "run-a", start),
            answer(3, "run-a", end - 1),
            answer(4, "run-a", end),
        ],
    );
    let all = tokens(&b);
    assert_eq!(all.issues[0].tokens, 22);
    let left = NoIssueTokens {
        would_have_cost: None,
        tokens: 22,
        sessions: 1,
    };
    assert_eq!(all.no_issue, Some(left));
}

#[test]
fn whose_an_answer_is_doesnt_take_a_look_at_every_claim() {
    let b = counting();
    let agent = agent_in(&b, "agent-a", "run-a");
    claim(&b, &agent, &b.issue("one"));
    let asked = common::listen_to_writing(&b);
    save(&b, "f", &[answer(1, "run-a", b.clock.now())]);
    let asked = asked.lock().unwrap().clone();
    let whose = asked.iter().filter(|sql| sql.contains("FROM session_runs"));
    let mut seen = 0;
    for sql in whose {
        let plan = common::plan(&b, sql, None).join("\n");
        assert!(!plan.contains("SCAN"), "{sql}\n{plan}");
        seen += 1;
    }
    assert!(seen >= 1, "{asked:?}");
}

#[test]
fn with_two_issues_at_once_it_is_the_one_that_was_taken_last() {
    let b = counting();
    let agent = agent_in(&b, "agent-a", "run-a");
    let (first, second) = (b.issue("first"), b.issue("second"));
    claim(&b, &agent, &first);
    b.pass(MINUTE);
    claim(&b, &agent, &second);
    b.pass(MINUTE);
    save(&b, "f", &[answer(1, "run-a", b.clock.now())]);
    let issues = tokens(&b).issues;
    let ids: Vec<&str> = issues.iter().map(|one| &*one.id).collect();
    assert_eq!(ids, [&*second]);
}

#[test]
fn a_name_that_a_session_has_forgotten_still_leads_to_it() {
    let b = counting();
    let one = agent_in(&b, "agent-a", "run-1");
    // The next run in the same place, once the first one has ended.
    b.store.sign_off(&one.ctx()).unwrap();
    b.pass(MINUTE);
    let again = sign_on(&b, &one, "run-2");
    b.store.sign_off(&again.ctx()).unwrap();
    let now = b.clock.now();
    save(&b, "f", &[answer(1, "run-1", now), answer(2, "run-2", now)]);
    assert_eq!(tokens(&b).agents[0].counts, Some(counts(20, 2, 0, 2)));
}

#[test]
fn who_it_was_can_become_known_later() {
    let b = counting();
    save(&b, "f", &[answer(1, "run-a", b.clock.now())]);
    assert_eq!(tokens(&b).no_agent, Some(counts(10, 1, 0, 1)));
    b.pass(MINUTE);
    agent_in(&b, "agent-a", "run-a");
    let all = tokens(&b);
    assert_eq!(
        (all.agents[0].counts, all.no_agent),
        (Some(counts(10, 1, 0, 1)), None)
    );
    adds_up(&all);
}

#[test]
fn an_agent_whose_run_nobody_knows_isnt_said_to_have_read_nothing() {
    let b = counting();
    let without = b.agent("agent-a", "one");
    b.pass(2 * DAY);
    b.store.sign_off(&without.ctx()).unwrap();
    let agents = |from| tokens_from(&b, from).agents;
    assert_eq!(agents(b.clock.now() - DAY)[0].counts, None);
    b.clock.advance(5 * DAY);
    assert_eq!(
        agents(b.clock.now() - DAY)[0].counts,
        Some(Counts::default())
    );
}

#[test]
fn shifts_count_for_the_whole_day_even_when_asked_for_an_hour() {
    let b = counting();
    let morning = b.agent("agent-a", "one");
    b.clock.advance(HOUR);
    b.store.sign_off(&morning.ctx()).unwrap();
    go_to(&b, "2024-01-16T00:00");
    b.agent("agent-b", "one");

    let hour = |at| {
        let from = wall(at);
        let one = b.store.tokens_in(&zone(), from, from + HOUR).unwrap();
        (one.agents[0].counts, one.agents[1].counts)
    };
    let nothing = Some(Counts::default());
    assert_eq!(hour("2024-01-15T12:00"), (None, nothing));
    assert_eq!(hour("2024-01-15T07:00"), (None, nothing));
    assert_eq!(hour("2024-01-16T00:00"), (nothing, None));
}

#[test]
fn agents_stand_in_the_crews_order_and_issues_by_how_much() {
    let b = counting();
    let now = b.clock.now();
    let mut answers = Vec::new();
    for (place, name) in ["agent-c", "agent-b", "agent-a"].iter().enumerate() {
        let run = format!("run-{name}");
        let agent = agent_in(&b, name, &run);
        for part in 0..3 {
            let id = b.issue("one");
            claim(&b, &agent, &id);
            let much = i64::try_from(place * 3 + part).unwrap() + 1;
            let mut one = answer(much, &run, b.clock.now());
            one.used = used(much * 100, 0);
            answers.push(one);
            b.pass(MINUTE);
            b.store.unclaim(&agent.ctx(), &id, None).unwrap();
        }
    }
    save(&b, "f", &answers);
    let all = tokens_from(&b, now);
    let names: Vec<&str> = all.agents.iter().map(|one| &*one.agent.name).collect();
    assert_eq!(names, ["agent-a", "agent-b", "agent-c"]);
    let much: Vec<i64> = all.issues.iter().map(|one| one.tokens).collect();
    assert_eq!(much, [900, 800, 700, 600, 500, 400, 300]);
    let others = all.other_issues.unwrap();
    assert_eq!((others.issues, others.tokens, others.sessions), (2, 300, 1));
    adds_up(&all);

    common::seed(
        &b,
        "seed",
        "INSERT INTO projects(id,team_id,name) SELECT 1,team_id,'First' FROM issues LIMIT 1;
        UPDATE issues SET project_id=1 WHERE number<=2;
        UPDATE token_days SET model='gpt-6.2-sol' WHERE issue_id IN (1,2,3);
        UPDATE token_days SET issue_id=2 WHERE issue_id=9",
    );
    let heard = common::listen_to_reading(&b);
    let by_price = b
        .store
        .tokens_with_issues(&zone(), now, b.clock.now(), Some((true, 7)))
        .unwrap();

    // Adding an issue or another row for one model doesn't add a query.
    let sql = heard.lock().unwrap();
    for table in ["FROM issues", "FROM public_prices"] {
        assert_eq!(sql.iter().filter(|s| s.contains(table)).count(), 1);
    }
    drop(sql);
    let project = by_price
        .projects
        .iter()
        .find(|p| p.name.as_deref() == Some("First"))
        .unwrap();
    assert_eq!(project.counts.read, 1200);
    assert!(project.counts.would_have_cost.unwrap().partial);
    assert_eq!(by_price.projects.len(), 2);
    assert_eq!(by_price.issues[0].tokens, 300);
    common::seed(
        &b,
        "seed",
        "UPDATE token_days SET issue_id=9 WHERE input=900",
    );
    // One in the trash has no name here, and what it took doesn't go away.
    trash(&b, TrashKind::Issue, &all.issues[0].id);
    let after = tokens_from(&b, now);
    assert!(after.issues.iter().all(|one| one.id != all.issues[0].id));
    let others = after.other_issues.unwrap();
    assert_eq!((others.issues, others.tokens), (2, 1000));
    adds_up(&after);
}

// ---- On which account ----

/// Adds an account, and gives back its number.
fn account(b: &Bench, program: AiProgram, label: &str) -> i64 {
    let new = NewAccount {
        label: label.into(),
        program,
        usual: false,
        own_key: false,
    };
    b.store
        .add_account(&owner_ctx(), &new, label)
        .unwrap()
        .unwrap()
}

/// Saves what stands in a file of this folder. Gives back how many came too late.
fn keep_in(b: &Bench, folder: &TokenFolder, answers: &[Answer]) -> usize {
    let part = FilePart {
        file: "f".into(),
        answers: answers.to_vec(),
        ..FilePart::default()
    };
    let too_old = b.store.save_tokens(folder, &[part], &zone());
    too_old.unwrap().len()
}

fn read_through(b: &Bench, folder: &TokenFolder) {
    let (files, now) = (["f".into()], b.clock.now());
    let read = b.store.tokens_are_read(folder, &files, now, true, &zone());
    read.unwrap();
}

/// The accounts of a program: the number, the name, and what was read there.
fn accounts(b: &Bench, program: usize) -> Vec<(Option<i64>, Option<String>, i64)> {
    let program = &tokens(b).programs[program];
    let accounts = program.accounts.iter();
    accounts
        .map(|one| (one.account, one.name.clone(), one.counts.read))
        .collect()
}

#[test]
fn what_was_read_is_told_apart_by_account_and_comes_to_the_same() {
    let b = counting();
    let now = b.clock.now();
    let second = account(&b, CLAUDE, "Second");
    let third = account(&b, AiProgram::Codex, "Third");
    let fourth = account(&b, CLAUDE, "Fourth");
    // The same run on the same day with the same model, and still two rows.
    keep_in(&b, &folder(), &[answer(1, "run", now)]);
    let more = [answer(2, "run", now), answer(3, "other", now)];
    keep_in(&b, &folder_of(CLAUDE, Some(second), "folder-2"), &more);
    let codex = folder_of(AiProgram::Codex, Some(third), "folder-3");
    keep_in(&b, &codex, &[answer(4, "run", now)]);
    let named = |id, name: &str, read| (id, Some(name.to_owned()), read);
    assert_eq!(
        accounts(&b, 0),
        [
            named(None, "Claude", 10),
            named(Some(second), "Second", 20),
            named(Some(fourth), "Fourth", 0)
        ]
    );
    assert_eq!(
        accounts(&b, 1),
        [named(None, "Codex", 0), named(Some(third), "Third", 10)]
    );
    let all = tokens(&b);
    assert_eq!(all.programs[0].counts, counts(30, 3, 0, 2));
    assert_eq!(all.programs[0].accounts[1].counts, counts(20, 2, 0, 2));
    adds_up(&all);
}

#[test]
fn an_account_that_is_gone_keeps_its_numbers_without_a_name() {
    let b = counting();
    let now = b.clock.now();
    let second = account(&b, CLAUDE, "Second");
    // Numbers that no account has any more, one of them with two digits.
    for (at, gone) in [(1, 12), (2, 7)] {
        let folder = folder_of(CLAUDE, Some(gone), &format!("gone-{gone}"));
        keep_in(&b, &folder, &[answer(at, "run", now)]);
    }
    let named = |id, name: &str| (id, Some(name.to_owned()), 0);
    assert_eq!(
        accounts(&b, 0),
        [
            named(None, "Claude"),
            named(Some(second), "Second"),
            (Some(7), None, 10),
            (Some(12), None, 10)
        ]
    );
    adds_up(&tokens(&b));
    // In a span without any of that there is no line for them.
    b.clock.advance(3 * DAY);
    let later = tokens_from(&b, b.clock.now() - DAY);
    assert_eq!(later.programs[0].accounts.len(), 2);
}

#[test]
fn an_answer_in_the_folders_of_two_accounts_is_for_the_first() {
    let b = counting();
    let now = b.clock.now();
    let second = account(&b, CLAUDE, "Second");
    let other = folder_of(CLAUDE, Some(second), "folder-2");
    keep_in(&b, &folder(), &[answer(1, "run", now)]);
    // There it goes on, and an answer that grew meanwhile grows where it was counted.
    let mut grown = answer(1, "run", now);
    grown.used = used(15, 1);
    keep_in(&b, &other, &[grown, answer(2, "run", now)]);
    let read = |b: &Bench| -> Vec<i64> { accounts(b, 0).iter().map(|one| one.2).collect() };
    assert_eq!(read(&b), [15, 10]);
    let all = tokens(&b);
    assert_eq!(all.programs[0].counts, counts(25, 2, 0, 1));
    let sessions = all.programs[0]
        .accounts
        .iter()
        .map(|one| one.counts.sessions);
    assert_eq!(sessions.collect::<Vec<_>>(), [1, 1], "it went on in both");
    adds_up(&all);
}

#[test]
fn an_old_copy_in_the_folder_of_a_new_account_counts_once() {
    let b = counting();
    let now = b.clock.now();
    let old = [
        answer(1, "run", now - 20 * DAY),
        answer(2, "run", now - 20 * DAY),
        answer(3, "run", now - 9 * DAY),
    ];
    keep_in(&b, &folder(), &old);
    // Their names are gone by now.
    read_through(&b, &folder());
    let second = account(&b, CLAUDE, "Second");
    let other = folder_of(CLAUDE, Some(second), "folder-2");
    // The conversation was copied and goes on. Beside it is old work of that account's own, two
    // answers of the same run and day among it.
    let mut there = old.to_vec();
    there.extend([
        answer(4, "run", now),
        answer(5, "own", now - 20 * DAY),
        answer(6, "own", now - 20 * DAY),
        answer(7, "run", now - 15 * DAY),
    ]);
    assert_eq!(keep_in(&b, &other, &there), 3, "it is said");
    read_through(&b, &other);
    let read = |b: &Bench| -> Vec<i64> { accounts(b, 0).iter().map(|one| one.2).collect() };
    assert_eq!(read(&b), [30, 40]);
    // The days of the copies are as sure as before.
    let all = tokens(&b);
    let on = |back: usize| all.days[all.days.len() - 1 - back].tokens;
    assert_eq!((on(20), on(9)), (Some(44), Some(11)));
    adds_up(&all);
}

#[test]
fn an_old_copy_in_another_folder_of_the_same_account_counts_once() {
    let b = counting();
    let now = b.clock.now();
    let old = [
        answer(1, "run", now - 20 * DAY),
        answer(2, "run", now - 20 * DAY),
    ];
    keep_in(&b, &folder(), &old);
    read_through(&b, &folder());
    // Somebody keeps everything of that program elsewhere from now on.
    let moved = folder_of(CLAUDE, None, "folder-2");
    let mut there = old.to_vec();
    there.extend([
        answer(3, "own", now - 20 * DAY),
        answer(4, "own", now - 20 * DAY),
    ]);
    assert_eq!(keep_in(&b, &moved, &there), 2);
    assert_eq!(all(&b), 44);
}

#[test]
fn a_folder_that_nobody_looks_into_any_more_leaves_the_later_days_alone() {
    let b = counting();
    let second = account(&b, CLAUDE, "Second");
    let other = folder_of(CLAUDE, Some(second), "folder-2");
    let only_in = |folders: &[&TokenFolder]| b.store.tokens_are_only_in(folders).unwrap();
    let last = |b: &Bench, back: usize| {
        let days = tokens(b).days;
        days[days.len() - 1 - back].tokens
    };
    keep_in(&b, &folder(), &[answer(1, "run", b.clock.now())]);
    b.clock.advance(DAY);
    keep_in(&b, &other, &[answer(2, "other", b.clock.now())]);
    b.clock.advance(DAY);
    for one in [&folder(), &other] {
        read_through(&b, one);
    }
    only_in(&[&folder(), &other]);
    assert_eq!(
        (last(&b, 0), last(&b, 1), last(&b, 2)),
        (Some(0), Some(11), Some(11))
    );

    // The account is removed, and that is noticed two days later.
    b.clock.advance(2 * DAY);
    read_through(&b, &folder());
    assert_eq!(last(&b, 0), None);
    only_in(&[&folder()]);
    b.clock.advance(DAY);
    read_through(&b, &folder());
    only_in(&[&folder()]);
    // Until it was noticed, something can have been read there that nobody saw.
    let days: Vec<_> = (0..6).rev().map(|back| last(&b, back)).collect();
    let (nothing, some) = (Some(0), Some(11));
    assert_eq!(days, [some, some, None, None, None, nothing]);
    let all = tokens(&b);
    assert!(!all.is_reading);
    assert_eq!(all.programs[0].counts.read, 20, "what was counted stays");

    // It wasn't there when it was given up. That is no news any more.
    b.store.tokens_are_away(&other).unwrap();
    assert_eq!(tokens(&b).programs[0].not_read, 1);
    only_in(&[&folder()]);
    assert_eq!(tokens(&b).programs[0].not_read, 0);

    // It comes back, and with it everything that was done there.
    keep_in(&b, &other, &[]);
    assert_eq!(last(&b, 0), None);
    read_through(&b, &other);
    only_in(&[&folder(), &other]);
    let days: Vec<_> = (0..4).map(|back| last(&b, back)).collect();
    assert_eq!(days, [nothing; 4]);
}

#[test]
fn a_folder_that_was_never_read_through_and_is_given_up_isnt_waited_for() {
    let b = counting();
    let other = folder_of(CLAUDE, Some(7), "folder-2");
    keep_in(&b, &other, &[]);
    read_through(&b, &folder());
    assert!(tokens(&b).is_reading);
    b.store.tokens_are_only_in(&[&folder()]).unwrap();
    assert!(!tokens(&b).is_reading);
    b.clock.advance(DAY);
    read_through(&b, &folder());
    let days: Vec<_> = tokens_from(&b, b.clock.now() - DAY)
        .days
        .iter()
        .map(|day| day.tokens)
        .collect();
    assert_eq!(days, [None, Some(0)]);
    // Without any folder that is read, nobody knows anything.
    b.store.tokens_are_only_in(&[]).unwrap();
    b.clock.advance(DAY);
    assert_eq!(tokens(&b).days.last().unwrap().tokens, None);
}

// ---- What is kept ----

#[test]
fn every_kind_of_token_stands_where_it_belongs() {
    let b = counting();
    let mut one = answer(1, "run", b.clock.now());
    one.used = Used {
        input: 1,
        output: 20,
        cache_read: 300,
        cache_write: 4000,
        cache_write_long: 0,
    };
    let mut other = answer(2, "run", b.clock.now());
    (other.model, other.used) = (None, used(5, 5));
    save(&b, "f", &[one, other]);
    let all = tokens(&b);
    let models: Vec<_> = all
        .models
        .iter()
        .map(|one| (one.name.as_deref(), one.counts))
        .collect();
    assert_eq!(
        models,
        [
            (Some("model-a"), counts(4001, 20, 300, 1)),
            (None, counts(5, 5, 0, 1))
        ]
    );
    assert_eq!(all.days.last().unwrap().tokens, Some(4031));
    assert_eq!(all.programs[1].program, AiProgram::Codex);
    assert_eq!(all.programs[1].counts, Counts::default());
}

/// Nobody can add these up again later: the program removes its files after a month. So what
/// has another price stays apart from the start.
#[test]
fn what_has_another_price_stays_apart_and_what_has_none_is_named() {
    let b = counting();
    go_to(&b, "2026-12-31T09:00");
    let now = b.clock.now();
    let one = |id, model: &str, rate: &str, used| Answer {
        model: Some(model.into()),
        rate: rate.into(),
        used,
        ..answer(id, "run", now)
    };
    let million = 1_000_000;
    let kept = |long| Used {
        cache_write: million,
        cache_write_long: long,
        ..Used::default()
    };
    let cost = |answers: &[Answer]| {
        let b = counting();
        go_to(&b, "2026-12-31T09:00");
        save(&b, "f", answers);
        let cost = tokens(&b).would_have_cost;
        cost.and_then(|cost| Some((cost.micros?, cost.without)))
    };
    let opus = "claude-opus-5-5";
    let dollars = |cents: i64| Some((cents * 10_000, vec![]));
    // Anthropic's page, 2026-12-30: 5 dollars for five minutes and 8 for an hour.
    assert_eq!(cost(&[one(1, opus, "standard", kept(0))]), dollars(500));
    assert_eq!(
        cost(&[one(1, opus, "standard", kept(million))]),
        dollars(800)
    );
    assert_eq!(cost(&[one(1, opus, "fast", kept(million))]), dollars(1600));
    let haiku = |rate| {
        cost(&[one(
            1,
            "claude-haiku-5-5-20261001",
            rate,
            used(million, million),
        )])
    };
    assert_eq!(haiku("standard"), dollars(60));
    assert_eq!(haiku("standard over-100k"), dollars(300));
    // Only in the USA it costs a tenth more.
    let again = Used {
        cache_read: million,
        ..Used::default()
    };
    assert_eq!(cost(&[one(1, opus, "standard geo-us", again)]), dollars(22));

    // What can't be told is no number: not how fast it was, not for how long something is kept,
    // and no model that isn't in the list.
    let known = one(1, opus, "standard", used(million, 0));
    let some = |model: &str| Some((4_000_000, vec![Some(model.to_owned())]));
    for (model, rate) in [
        (opus, ""),
        (opus, "standard kept-unsaid"),
        (opus, "standard tier-other"),
        ("model-b", ""),
    ] {
        let odd = one(2, model, rate, used(7, 7));
        assert_eq!(cost(&[known.clone(), odd.clone()]), some(model), "{rate}");
        assert_eq!(cost(&[odd]), None);
    }

    // Use the earliest price, but a retired fast mode can still leave the speed unknown.
    let mut early = one(1, "claude-opus-4-6", "", used(million, 0));
    early.at = wall("2026-12-29T09:00");
    assert_eq!(cost(&[early.clone()]), dollars(500));
    early.at = wall("2026-06-29T09:00");
    assert_eq!(cost(&[early]), None);
    // What is less than the smallest number is still something.
    let cents = |answers: &[Answer]| cost(answers).map(|(micros, _)| micros);
    assert_eq!(
        cents(&[one(1, "claude-haiku-5-5", "", used(1, 0))]),
        Some(1)
    );
    // A rate with every word that there can be, each as long as it can be.
    let long = "x".repeat(20);
    let said = Priced {
        speed: Some(&long),
        tier: Some(&long),
        geo: Some(&long),
        ..Priced::default()
    };
    let longest = rate_of(said, &kept(0));
    assert_eq!(cost(&[one(1, opus, &longest, kept(0))]), None);

    // Two lines about one answer, whichever is read first: what one of them says of the price and
    // the other doesn't is kept, and the row that it left is no row without a price.
    let line = |rate: &str, used: Used| one(1, opus, rate, used);
    let less = Used {
        output: 1,
        ..kept(0)
    };
    let more = Used { output: 2, ..less };
    let long = Used {
        input: 150_000,
        ..Used::default()
    };
    for (lines, rate) in [
        (
            [line("over-100k", long), line("standard over-100k", long)],
            "standard over-100k",
        ),
        (
            [
                line("standard kept-unsaid over-272k", more),
                line("standard over-272k", more),
            ],
            "standard over-272k",
        ),
        (
            [
                line("fast geo-us kept-unsaid over-272k", less),
                line("over-272k", more),
            ],
            "fast geo-us over-272k",
        ),
        (
            [
                line("fast over-272k", less),
                line("kept-unsaid over-272k", more),
            ],
            "fast over-272k",
        ),
    ] {
        // One of them can leave the model out too.
        for (turned, nameless) in [(false, 0), (true, 0), (false, 1)] {
            let mut lines = lines.clone();
            if turned {
                lines.reverse();
            }
            lines[nameless].model = None;
            let b = counting();
            go_to(&b, "2026-12-31T09:00");
            save(&b, "f", &lines);
            let rows = "SELECT group_concat(model || ' ' || rate, ', ') FROM token_days WHERE input + cache_write > 0";
            let rows = b
                .store
                .read(|c| Ok(c.query_row(rows, [], |r| r.get::<_, String>(0))?));
            assert_eq!(
                rows.unwrap(),
                format!("{opus} {rate}"),
                "{turned} {nameless}"
            );
            let shown = tokens(&b);
            assert_eq!(shown.would_have_cost.unwrap().without, []);
            let models = shown.models.iter().map(|one| one.name.as_deref());
            assert_eq!(models.collect::<Vec<_>>(), [Some(opus)]);
        }
    }

    // Nothing is left at a price that is known, so there is no sum, and not one of nothing.
    let lines = ["standard", "standard tier-priority"].map(|rate| line(rate, used(7, 7)));
    assert_eq!(cost(&lines), None);

    // The first line of an answer can say less than the last. Then all of it goes along.
    let first = one(5, opus, "", used(10, 1));
    save(&b, "f", std::slice::from_ref(&first));
    let whole = one(5, opus, "fast", used(10, 500));
    save(&b, "f", &[whole.clone(), first, whole]);
    let rows = "SELECT group_concat(rate || ':' || input || ':' || output, ' ')
                FROM (SELECT * FROM token_days ORDER BY rate)";
    let rows = b
        .store
        .read(|c| Ok(c.query_row(rows, [], |r| r.get::<_, String>(0))?));
    assert_eq!(rows.unwrap(), ":0:0 fast:10:500");
    assert_eq!(
        tokens(&b).models[0].counts,
        Counts {
            would_have_cost: Some(nonlinear_core::TokenPrice {
                micros: 20_080,
                partial: false
            }),
            ..counts(10, 500, 0, 1)
        }
    );
    // 10 at 8 dollars a million, and 500 at 40.
    assert_eq!(tokens(&b).would_have_cost.unwrap().micros, Some(20_080));
}

#[test]
fn a_mark_comes_back_as_it_was_and_goes_with_its_file() {
    let b = counting();
    let mark = |changed_at| Mark {
        read_to: 5_000_000_000,
        tail: -9,
        changed_at,
        state: "state".into(),
        unread_to: None,
        skipped: None,
    };
    let save = |file: &str, mark: &Mark, odd: &[i64]| {
        let part = FilePart {
            file: file.into(),
            mark: mark.clone(),
            answers: vec![answer(1, "run", b.clock.now())],
            thinks: Vec::new(),
            odd: odd.to_vec(),
        };
        (b.store).save_tokens(&folder(), &[part], &zone()).unwrap();
    };
    save("one", &mark(2), &[21, 22]);
    save("one", &mark(3), &[23]);
    // The same line in another file is the same.
    save("two", &mark(1), &[23, 24]);
    assert_eq!(b.store.token_marks(FOLDER).unwrap()["one"], mark(3));
    assert_eq!(b.store.token_marks("other").unwrap().len(), 0);
    let programs = tokens(&b).programs;
    assert_eq!(
        (programs[0].not_understood, programs[1].not_understood),
        (4, 0)
    );
    read_all(&b, &["two"]);
    let marks = b.store.token_marks(FOLDER).unwrap();
    assert_eq!(marks.keys().collect::<Vec<_>>(), ["two"]);
    // What wasn't understood in it is still missing in the sum.
    assert_eq!(tokens(&b).programs[0].not_understood, 4);
    assert_eq!(all(&b), 11);
}

#[test]
fn what_is_no_count_is_refused_as_a_whole_and_not_repeated() {
    let b = counting();
    let now = b.clock.now();
    let good = answer(1, "run", now);
    let with = |change: fn(&mut Answer)| {
        let mut one = answer(2, "run", now);
        change(&mut one);
        one
    };
    for odd in [
        with(|one| one.run = "Please look at this".into()),
        with(|one| one.run = String::new()),
        with(|one| one.model = Some("/Users/somebody/model".into())),
        with(|one| one.used.input = -1),
        with(|one| one.used.cache_read = 1_000_000_001),
        with(|one| one.used.cache_write_long = 1),
        with(|one| one.rate = "Please look at this".into()),
    ] {
        let answers = [good.clone(), odd.clone()];
        let mark = Mark::default();
        let saved = keep(&b, "f", &mark, &answers);
        let Err(CoreError::Invalid(why)) = saved else {
            panic!("{odd:?}: {saved:?}")
        };
        assert!(
            !why.contains("look at") && !why.contains("somebody"),
            "{why}"
        );
    }
    assert_eq!(all(&b), 0);
    assert_eq!(b.store.token_marks(FOLDER).unwrap().len(), 0);
}

#[test]
fn only_what_can_be_a_name_is_one() {
    for name in ["0b6f3c1e-52a7-4a53-9d53-7d1f2b0c8e11", "agent_01", "a"] {
        assert!(is_a_runs_name(name), "{name}");
    }
    for no in ["", "two words", "a.b", "a/b", "é", &"a".repeat(101)] {
        assert!(!is_a_runs_name(no), "{no}");
    }
    for name in [
        "claude-opus-4-5-20251101",
        "gpt-5.5",
        "claude-opus-4-5@20251101",
        "us.anthropic.claude-opus-4-5-20251101-v1:0",
        "vendor/model:free",
        "claude-opus-5-6[1m]",
    ] {
        assert!(is_a_models_name(name), "{name}");
    }
    for no in [
        "",
        "two words",
        "<synthetic>",
        "/models/one.gguf",
        "~/one",
        "./one",
        "file:///one",
        "Users/somebody/one",
        "disk/Users/somebody/one",
        "Users/somebody",
        "home/somebody/one",
        "vendor/",
        "somebody@example.com",
        "arn:aws:bedrock:us-east-1:123456789012:inference-profile/one",
        "aws:123456789012:one",
        &"a".repeat(101),
    ] {
        assert!(!is_a_models_name(no), "{no}");
    }
}

#[test]
fn each_group_uses_the_days_prices_including_reads_from_cache() {
    let b = counting();
    go_to(&b, "2027-01-01T09:00");
    let agent = agent_in(&b, "agent-a", "run");
    claim(&b, &agent, &b.issue("one"));
    b.pass(MINUTE);
    assert!(b.store.begin_price_check().unwrap().is_some());
    assert_eq!(b.store.begin_price_check().unwrap(), None);
    let now = b.clock.now();
    let one = |id, model: &str, at| Answer {
        rate: if model.starts_with("model-") {
            "over-272k"
        } else {
            ""
        }
        .into(),
        model: Some(model.into()),
        used: Used {
            input: 1_000_000,
            cache_read: 1_000_000,
            ..Used::default()
        },
        ..answer(id, "run", at)
    };
    let old = one(1, "gpt-6.2-sol", wall("2026-12-29T09:00"));
    save(&b, "old", &[old]);

    save(&b, "new", &[one(2, "gpt-6.2-sol", now)]);
    use nonlinear_core::prices::PublicRate;
    for (day, input) in [("2026-12-31", 1_000_000), ("2027-01-01", 2_000_000)] {
        b.store
            .keep_public_prices(
                day,
                &[
                    PublicRate {
                        model: "model-b".into(),
                        rate: nonlinear_wire::ModelPrice { input, output: 10 },
                        cached: Some(100_000),
                        long: vec![],
                    },
                    PublicRate {
                        model: "model-a".into(),
                        rate: nonlinear_wire::ModelPrice {
                            input: 500_000,
                            output: 10,
                        },
                        cached: Some(100_000),
                        long: vec![(
                            272_000,
                            nonlinear_wire::ModelPrice { input, output: 10 },
                            Some(100_000),
                        )],
                    },
                ],
            )
            .unwrap();
    }
    save(
        &b,
        "others",
        &[
            one(3, "model-a", now - DAY),
            one(4, "model-a", now),
            one(5, "model-b", now),
        ],
    );
    let shown = tokens(&b);
    let price = |p: Option<nonlinear_core::TokenPrice>| p.map_or(0, |p| p.micros);
    let total = shown.would_have_cost.as_ref().unwrap();
    assert_eq!(total.micros, Some(9_500_000));
    assert!(total.without.is_empty());
    assert_eq!(shown.days.last().unwrap().tokens, Some(3_000_000));
    assert_eq!(
        shown.days.last().unwrap().would_have_cost.unwrap().micros,
        6_300_000
    );
    adds_up(&shown);
    for group in [
        shown
            .days
            .iter()
            .map(|d| price(d.would_have_cost))
            .sum::<i64>(),
        shown
            .programs
            .iter()
            .map(|p| price(p.counts.would_have_cost))
            .sum(),
        shown
            .programs
            .iter()
            .flat_map(|p| &p.accounts)
            .map(|a| price(a.counts.would_have_cost))
            .sum(),
        shown
            .models
            .iter()
            .map(|m| price(m.counts.would_have_cost))
            .sum(),
        price(shown.no_issue.unwrap().would_have_cost) + price(shown.issues[0].would_have_cost),
        price(shown.agents[0].counts.unwrap().would_have_cost),
    ] {
        assert_eq!(group, 9_500_000);
    }
    // December 30 had no rows, and the folder was never read through.
    assert!(shown.issues[0].would_have_cost.unwrap().partial);
    assert!(total.partial);
    let today = tokens_from(&b, now - MINUTE);
    assert_eq!(today.previous.len(), 1);
    assert_eq!(today.previous[0].day, "2026-12-31");
    assert_eq!(price(today.previous[0].would_have_cost), 1_100_000);
    let mut fast = one(6, "gpt-6.2-sol", now);
    fast.rate = "tier-priority over-272k".into();
    save(&b, "fast", &[fast]);
    assert_eq!(
        tokens_from(&b, now - MINUTE)
            .would_have_cost
            .unwrap()
            .micros,
        Some(14_700_000)
    );
}

#[test]
fn moonshot_counts_long_cache_writes_once() {
    let b = counting();
    go_to(&b, "2027-01-01T09:00");
    let line = Answer {
        model: Some("kimi-k3".into()),
        used: Used {
            cache_write: 1_000_000,
            cache_write_long: 600_000,
            ..Used::default()
        },
        ..answer(1, "run", b.clock.now())
    };
    save(&b, "f", &[line]);
    assert_eq!(tokens(&b).would_have_cost.unwrap().micros, Some(3_000_000));
}

#[test]
fn a_day_with_a_gap_has_neither_a_count_nor_a_price() {
    let b = counting();
    go_to(&b, "2027-01-15T09:00");
    let at = b.clock.now() - 8 * DAY;
    let line = Answer {
        model: Some("gpt-6.2-sol".into()),
        ..answer(1, "run", at)
    };
    save(&b, "f", &[line]);
    read_all(&b, &["f"]);
    assert!(tokens(&b).days[0].would_have_cost.is_some());
    save(&b, "late", &[answer(2, "another-run", at)]);
    let shown = tokens(&b);
    assert!(shown.previous.is_empty());
    assert!(shown.would_have_cost.is_none());
    let day = &shown.days[0];
    assert_eq!(day.tokens, None);
    assert_eq!(day.would_have_cost, None);
    save(
        &b,
        "today",
        &[Answer {
            model: Some("gpt-6.2-sol".into()),
            ..answer(3, "run", b.clock.now())
        }],
    );
    let mixed = tokens(&b);
    assert!(mixed.programs[0].counts.would_have_cost.unwrap().partial);
    assert!(
        mixed
            .models
            .iter()
            .filter_map(|m| m.counts.would_have_cost)
            .all(|p| p.partial)
    );
    assert!(mixed.would_have_cost.as_ref().unwrap().partial);
    assert!(mixed.would_have_cost.unwrap().without.is_empty());
}

#[test]
fn public_prices_end_only_when_a_successful_list_omits_the_name() {
    use nonlinear_core::prices::PublicRate;
    let b = counting();
    let p = PublicRate {
        model: "model-a".into(),
        rate: nonlinear_wire::ModelPrice {
            input: 1_000_000,
            output: 0,
        },
        cached: None,
        long: vec![],
    };
    b.store
        .keep_public_prices("2024-01-13", std::slice::from_ref(&p))
        .unwrap();
    let now = b.clock.now();
    save(
        &b,
        "f",
        &[
            answer(1, "run", now - 3 * DAY),
            answer(2, "run", now - DAY),
            answer(3, "run", now),
        ],
    );
    b.store.keep_public_prices("2024-01-15", &[]).unwrap();
    let shown = tokens(&b);
    let bad = PublicRate {
        model: "model-b".into(),
        rate: p.rate,
        cached: Some(u64::MAX),
        long: vec![],
    };
    assert!(b.store.keep_public_prices("2024-01-16", &[bad]).is_err());
    assert_eq!(shown.days.last().unwrap().would_have_cost, None);
    assert_eq!(shown.would_have_cost.unwrap().micros, Some(20));
    assert_eq!(shown.earlier_prices, ["2024-01-13"]);
}

#[test]
fn the_next_local_day_can_begin_less_than_a_day_later() {
    let b = counting();
    // Start at local noon so even a clock change leaves us on the next day.
    let at = "2024-01-15T12:00"
        .parse::<DateTime>()
        .unwrap()
        .to_zoned_datetime(TimeZone::system())
        .unwrap();
    b.clock
        .advance(at.timestamp().as_millisecond() - b.clock.now());
    let day = b.store.begin_price_check().unwrap().unwrap();
    b.clock.advance(18 * HOUR);
    let next = b.store.begin_price_check().unwrap().unwrap();
    assert_ne!(day, next);
}

#[test]
fn peak_hours_go_by_the_day_in_utc() {
    let b = counting();
    go_to(&b, "2027-01-02T09:00");
    let lines = ["2026-12-30T21:00", "2026-12-31T21:00", "2027-01-01T21:00"].map(|at| Answer {
        model: Some("deepseek-flash".into()),
        used: used(1_000_000, 0),
        ..answer(wall(at), "run", wall(at))
    });
    save(&b, "f", &lines);
    assert_eq!(
        tokens(&b)
            .days
            .iter()
            .filter_map(|d| d.would_have_cost.map(|p| p.micros))
            .collect::<Vec<_>>(),
        [300_000, 150_000, 150_000]
    );
}

#[test]
fn a_direct_estimate_never_wraps_or_counts_impossible_cache_writes() {
    use nonlinear_core::prices::message_cost;
    let cost = |u| message_cost("claude-opus-4-6", &u);
    assert_eq!(
        [
            cost(Used {
                cache_write_long: 1,
                ..Used::default()
            }),
            cost(used(-1, 0)),
            cost(used(0, 1_000_000_000_000_000))
        ],
        [None, None, Some(25_000_000_000_000_000)]
    );
}
