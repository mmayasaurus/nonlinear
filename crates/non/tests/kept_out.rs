//! What somebody reads who is kept out because another run has the name, or who lost an
//! issue without a word, in the four courses where Nonlinear can't tell who is who. Each
//! text has to be true in its course, whoever reads it has to be able to do what it says,
//! and it has to say which issues taking over lets go of.
#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::fs;
use std::os::unix::fs::PermissionsExt;

use common::events::{Session, claude, codex};
use common::{Agent, Team, program, until_read};
use nonlinear_core::testing::owner_ctx;
use nonlinear_core::{Change, Edit, Field, PullState, RepoFacts, RepoSeen, SeenPull, What};
use serde_json::{Value, json};

/// What a hook prints for the agent to read, if anything.
fn hook(agent: &Agent, session: Session, event: &Value) -> Option<String> {
    let agent = agent.with("TMPDIR", agent.folder.to_str().unwrap());
    let words = ["hook", "--program", session.program];
    let said = agent.non_with(&words, Some(event.to_string().as_bytes()));
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{event}");
    if said.out.is_empty() {
        return None;
    }
    let answer: Value = serde_json::from_str(&said.out).unwrap();
    let text = answer["hookSpecificOutput"]["additionalContext"].as_str();
    Some(text.unwrap_or_else(|| panic!("{answer}")).to_owned())
}

fn agent<'a>(team: &'a Team, name: &str) -> Agent<'a> {
    let agent = team.agent(name).with("PATH", "/usr/bin:/bin");
    // A busy computer shouldn't decide what is read here.
    agent.with("NON_TEST_LONGEST", "60")
}

/// The same agent as Claude Code types its commands: they name its run.
fn as_claude<'a>(agent: &Agent<'a>, run: &str) -> Agent<'a> {
    agent.with("CLAUDE_CODE_SESSION_ID", run)
}

/// Who has an issue, looked up without a command of anybody.
fn who_has(agent: &Agent, id: &str) -> Value {
    let issue = agent.team.server.store.view_issue(&agent.team.real(id));
    let crew = issue
        .unwrap()
        .claim
        .map(|claim| agent.team.plain(&claim.crew));
    serde_json::to_value(crew).unwrap()
}

/// Moves what is noted about an agent's sessions and claims back in time, as if so many
/// minutes had passed, and lets the clock's round see it.
fn later(agent: &Agent, columns: &[&str], minutes: i64) {
    let name = agent.team.real(agent.name.as_deref().unwrap());
    let store = &agent.team.server.store;
    let whose = format!("crew_id = (SELECT id FROM crew WHERE name = '{name}')");
    let back = minutes * 60_000;
    let mut sql = String::new();
    for column in columns {
        sql += &format!("UPDATE sessions SET {column} = {column} - {back} WHERE {whose};");
    }
    if columns.contains(&"expires_at") {
        sql += &format!(
            "UPDATE claims SET expires_at = expires_at - {back}
             WHERE {whose} AND ended_at IS NULL;"
        );
    }
    store
        .write(&owner_ctx(), "seed", &sql, |tx| {
            tx.conn.execute_batch(&sql)?;
            tx.event("seed", None, Value::Null, Value::Null)
        })
        .unwrap();
    store.tick().unwrap();
}

/// The folder as a refusal names it.
fn place(agent: &Agent) -> String {
    agent.team.plain(&format!("> {}", agent.folder.display()))
}

/// Who is there by a command that named no run, what that one has, and until when.
fn by_hand_has(id: &str) -> String {
    format!(
        "\"agent-a\" is on shift in this same place, the folder below, by a command that didn't \
         say which run it came from. That was a person or a script, or a program whose commands \
         never say, like Codex. It has {id}, and was last heard from less than a minute ago. If \
         another program is at work here, leave this as it is and do what you were asked to do. \
         If that was done for you, end that shift, and claim again what you go on with. If \
         nothing more is heard from it, it makes way by itself in 2 hours."
    )
}

/// A person, or a script, claims an issue and then starts Claude Code for it. Nothing
/// tells that command from an agent whose commands name no run, so Claude Code is kept
/// out. What it reads says who is there, what that one has and until when, and that it
/// may have been done for it. What it is told to type works.
#[test]
fn claude_code_reads_what_to_do_after_a_claim_by_hand() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let inside = as_claude(&a, "run-1");
    let whole = format!(
        "{}\n{}\nTo end that shift from here: non sign-on --take-over\nThat lets go of {id}. To \
         go on with it, claim it again: non claim {id}",
        by_hand_has(&id),
        place(&a)
    );
    let start = claude("run-1").starts(&a.folder, "startup");
    assert_eq!(hook(&inside, claude("run-1"), &start).unwrap(), whole);
    assert_eq!(
        inside.fails(2, &["comment", &id, "Hello"]),
        whole.clone() + "\n"
    );
    // Its own sign-off is no way out, and nothing tells it to try.
    assert_eq!(inside.fails(2, &["sign-off"]), whole.clone() + "\n");
    let (code, json) = inside.json(&["claim", &id]);
    let detail = &json["error"]["detail"];
    assert_eq!((code, &detail["issues"]), (2, &serde_json::json!([id])));
    assert_eq!(
        (&detail["no_run"], &detail["same_place"]),
        (&true.into(), &true.into())
    );
    // What it is told to type.
    inside.does(&["sign-on", "--take-over"]);
    assert_eq!(who_has(&a, &id), Value::Null);
    inside.does(&["claim", &id]);
    assert_eq!(who_has(&a, &id), "agent-a");
    let context = hook(&inside, claude("run-1"), &start).unwrap();
    assert!(context.contains("You're on shift there"), "{context}");
}

/// The same for whoever starts the program with `non run`. Its own command names no run
/// either, so it can't take over, and is told what it can do: end that shift, start the
/// program again, and let it claim.
#[test]
fn non_run_says_what_to_do_after_a_claim_by_hand() {
    let team = Team::new();
    let a = agent(&team, "agent-a").with("NON_TEST_BEFORE", "1");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let bin = a.folder.join("bin");
    fs::create_dir_all(&bin).unwrap();
    // A script of the test's own, which is only called like that program.
    let (script, mark) = (bin.join("claude"), a.folder.join("started.txt"));
    let text = format!("#!/bin/sh\nprintf started > '{}'\n", mark.display());
    fs::write(&script, text).unwrap();
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
    let run = ["run", "--", script.to_str().unwrap(), "-p", "Work on it"];
    let whole = format!(
        "{}\n{}\nNothing was started.\nIf that was done for the program that you are starting, \
         end that shift in that folder, which lets go of {id}: non sign-off\nThen start the \
         program again, and let it claim.\n",
        by_hand_has(&id),
        place(&a)
    );
    assert_eq!(a.fails(2, &run), whole);
    assert!(!mark.exists());
    // What it is told to type.
    a.does(&["sign-off"]);
    assert_eq!(who_has(&a, &id), Value::Null);
    let said = a.non(&run);
    assert_eq!((said.code, said.out.as_str()), (Some(0), ""));
    assert_eq!(
        said.err,
        "This agent has no AI account, so claude starts on the usual sign-in of Claude. The owner \
         can choose an account for it on the page of the crew.\n\
         Claude Code can't see saved Anthropic profiles. To use a profile, add --keep-env \
         ANTHROPIC_CONFIG_DIR before --. Each request can cost money.\n"
    );
    assert!(mark.exists());
}

/// One window of Claude Code sat idle for half an hour, a second one took its place and
/// claimed something more. The first is used again and is kept out. What it reads is
/// true of the second window, and says what taking over would let go of. Once the second
/// has ended, the first has its place back with the next thing it does, and then the
/// second reads the same about the first.
#[test]
fn an_idle_window_reads_who_has_its_place() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let (one, two) = (team.issue("One"), team.issue("Two"));
    let (first, second) = (as_claude(&a, "run-1"), as_claude(&a, "run-2"));
    let (run_1, run_2) = (claude("run-1"), claude("run-2"));
    hook(&first, run_1, &run_1.starts(&a.folder, "startup"));
    first.does(&["claim", &one]);
    later(&a, &["program_heard"], 31);
    let said = hook(&second, run_2, &run_2.starts(&a.folder, "startup")).unwrap();
    assert!(said.contains(&format!("You have:\n{one}:")), "{said}");
    second.does(&["claim", &two]);
    let whole = format!(
        "If another agent started you, leave this as it is and do what you were asked to do. \
         \"agent-a\" is already working in this same place, the folder below, in another run, \
         last heard from less than a minute ago. It has {one} and {two}. If nothing more is \
         heard from it, it makes way by itself in 30 minutes. If it has stopped for good, sign \
         on here again and take over. Or sign on under another name.\n{}\nTo use another name \
         of yours: --agent NAME\nIf that is you, and your conversation was cleared or started \
         again since, or if that other run has stopped for good, you can end it from here: non \
         sign-on --take-over\nThat lets go of what it has: {one}, {two}. To go on with one of \
         them, claim it again: non claim {one}",
        place(&a)
    );
    assert_eq!(first.fails(2, &["view", &two]), whole.clone() + "\n");
    hook(&second, run_2, &run_2.ends(&a.folder, "other"));
    // Nothing tells the first that it has both issues now. That is a known limit.
    assert_eq!(hook(&first, run_1, &run_1.used_a_tool(&a.folder)), None);
    first.does(&["comment", &two, "Hello"]);
    let again = hook(&second, run_2, &run_2.starts(&a.folder, "resume"));
    assert_eq!(again.unwrap(), whole);
    // What it is told to type.
    second.does(&["sign-on", "--take-over"]);
    assert_eq!(
        (who_has(&a, &one), who_has(&a, &two)),
        (Value::Null, Value::Null)
    );
    second.does(&["claim", &one]);
    assert_eq!(who_has(&a, &one), "agent-a");
}

#[test]
fn a_helper_that_starts_after_a_command_named_the_program_gets_nothing() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let a = a.with("TMPDIR", a.folder.to_str().unwrap());
    let id = team.issue("One");
    let start = claude("helper").starts(&a.folder, "startup").to_string();
    fs::write(a.folder.join("start.json"), start).unwrap();
    let non = env!("CARGO_BIN_EXE_non");
    let script = team.real(&format!(
        "set -e; export CLAUDE_CODE_SESSION_ID=run-1; '{non}' claim {id}; \
         '{non}' hook --program claude < start.json > helper.txt; \
         '{non}' comment {id} Hello; '{non}' handoff {id} --next Check; \
         '{non}' done {id} Written"
    ));
    let said = a.non(&["run", "--", "/bin/sh", "-c", &script]);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    assert_eq!(fs::read_to_string(a.folder.join("helper.txt")).unwrap(), "");
    assert!(said.out.contains(&format!(" added to {id}.")), "{said:?}");
    assert!(
        said.out.contains(&format!("Your handoff is on {id}.")),
        "{said:?}"
    );
    assert!(
        said.out.contains(&format!("Your work on {id} is done")),
        "{said:?}"
    );
}

/// A script claims before the program names itself. The helper's start is the
/// first that says which program is at work inside `non run`, so it has the
/// place, and the agent itself is kept out. Nothing shows which of the two started the
/// other, so what the agent reads says both before it says what to do.
#[test]
fn an_agent_inside_non_run_reads_that_it_can_be_either_way_round() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let a = a.with("TMPDIR", a.folder.to_str().unwrap());
    let id = team.issue("One");
    let start = claude("helper").starts(&a.folder, "startup").to_string();
    fs::write(a.folder.join("start.json"), start).unwrap();
    let non = program();
    let script = team.real(&format!(
        "unset CLAUDE_CODE_SESSION_ID; '{non}' claim {id} > claimed.txt 2>&1; \
         '{non}' hook --program claude < start.json > helper.txt 2>&1; \
         export CLAUDE_CODE_SESSION_ID=run-1; \
         '{non}' comment {id} Hello > kept-out.txt 2>&1; echo \"code $?\" >> kept-out.txt; \
         '{non}' sign-on --take-over > over.txt 2>&1; echo \"code $?\" >> over.txt; \
         '{non}' claim {id} > again.txt 2>&1"
    ));
    let said = a.non(&["run", "--", "/bin/sh", "-c", &script]);
    assert_eq!((said.code, said.err.as_str()), (Some(0), ""), "{said:?}");
    let read = |name: &str| team.plain(&fs::read_to_string(a.folder.join(name)).unwrap());
    assert!(
        read("helper.txt").contains("You have:"),
        "{}",
        read("helper.txt")
    );
    let whole = format!(
        "\"agent-a\" is at work in the folder below, last heard from less than a minute ago, as \
         another program in the same run of `non run` as you. It has {id}. How the two of you \
         belong together can't be seen from here. If the other one started you, the issues are \
         for it: do what you were asked to do, and tell whoever started you what came of it. \
         If you started the other one, or you are the same agent after a crash or after your \
         conversation was cleared, it has your place, and you can take over. A program that is \
         to claim issues beside it needs a name of its own: non run --agent NAME -- COMMAND\n\
         {}\nTo take over from here: non sign-on --take-over\nThat lets go of {id}. To go on \
         with it, claim it again: non claim {id}\ncode 2\n",
        place(&a)
    );
    assert_eq!(read("kept-out.txt"), whole);
    // What it is told to type.
    assert!(
        read("over.txt").ends_with("code 0\n"),
        "{}",
        read("over.txt")
    );
    let again = read("again.txt");
    assert_eq!(
        again,
        format!("{id} is yours. To read it: non brief {id}\n")
    );
}

#[test]
fn a_start_after_a_quiet_claim_lists_only_work_still_held() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue_with(json!({"title":"Old report","outside":true}));
    a.does(&["claim", &id]);
    later(&a, &["expires_at"], 121);
    assert_eq!(who_has(&a, &id), Value::Null);
    let session = codex("run-1");
    let text = hook(&a, session, &session.starts(&a.folder, "startup")).unwrap();
    assert!(text.contains("You have no issue."), "{text}");
    assert!(!text.contains("Old report"), "{text}");
    let said = unnumbered(&a.does(&["comment", "--outside", &id, "More"]));
    assert!(
        said.contains(&format!("Your claim on {id} ended")),
        "{said}"
    );
    assert!(said.contains("claim it again"), "{said}");
}

/// An agent whose commands name no run starts a helper that has hooks and isn't Claude
/// Code. Nothing tells the helper from the agent, so the helper has the place, and its end
/// is taken for the agent's. The agent works on, and half an hour later its claim is gone.
/// Nobody was refused, so nothing said so. Its next comment does, and the reason names
/// what may have happened.
#[test]
fn an_agent_that_lost_its_issue_to_a_helpers_end_reads_so() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let helper = codex("helper");
    let said = hook(&a, helper, &helper.starts(&a.folder, "startup")).unwrap();
    assert!(said.contains(&format!("You have:\n{id}:")), "{said}");
    let on_it = format!("Comment added to {id}. Read all comments with non comments {id}\n");
    // As long as it has the issue, a comment says nothing more.
    assert_eq!(unnumbered(&a.does(&["comment", &id, "Hello"])), on_it);
    hook(&a, helper, &helper.ends(&a.folder, "other"));
    later(&a, &["expires_at"], 31);
    assert_eq!(who_has(&a, &id), Value::Null);
    let why = format!(
        "Your claim on {id} ended less than a minute ago: the run that had it ended, and nobody \
         went on there in time. That can have been a program that you started, which had your \
         place. The issue is unclaimed. If you're still working on it, claim it again"
    );
    assert_eq!(
        unnumbered(&a.does(&["comment", &id, "More"])),
        format!("{on_it}\n{why}.\n")
    );
    let refused = a.fails(2, &["done", &id, "It works"]);
    let then = format!(
        "{why} first.\nYour report wasn't saved. To put it on the issue as a comment: non comment \
         {id} TEXT\nTo claim it: non claim {id}\nWhat else there is: non next\n"
    );
    assert_eq!(refused, then);
    // What it is told to type. After that a comment says nothing more again.
    a.does(&["claim", &id]);
    assert_eq!(unnumbered(&a.does(&["comment", &id, "Mine again"])), on_it);
    // Somebody who never had it reads nothing about a claim.
    let b = agent(&team, "agent-b");
    let other = team.issue("Two");
    let on_other =
        format!("Comment added to {other}. Read all comments with non comments {other}\n");
    assert_eq!(unnumbered(&b.does(&["comment", &other, "Hello"])), on_other);
}

/// Its claim ran out while it worked, and another agent has claimed the issue since. So
/// two agents work on one issue, and only one of them knows. Saying something needs no
/// claim, so its comment goes through, and tells it who has the issue now.
#[test]
fn an_agent_whose_lost_issue_somebody_else_has_reads_who() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    later(&a, &["expires_at"], 121);
    assert_eq!(who_has(&a, &id), Value::Null);
    b.does(&["claim", &id]);
    let on_it = format!("Comment added to {id}. Read all comments with non comments {id}\n");
    let who = format!(
        "Your claim on {id} ended less than a minute ago: nothing was heard from you for too \
         long. \"agent-b\" has it now, claimed less than a minute ago and last heard from \
         less than a minute ago. Pick something else.\n"
    );
    assert_eq!(
        unnumbered(&a.does(&["comment", &id, "More"])),
        format!("{on_it}\n{who}")
    );
    // Once heard, the loss is no news even if the other agent lets go.
    until_read(|| unnumbered(&a.does(&["comment", &id, "Again"])) != on_it);
    assert_eq!(unnumbered(&b.does(&["comment", &id, "Mine"])), on_it);
    b.does(&["unclaim", &id]);
    assert_eq!(unnumbered(&a.does(&["comment", &id, "Still"])), on_it);
}

/// A repository of the team's own, and GitHub's number for it. All teams are in one database.
fn repository(team: &Team) -> (String, i64) {
    let prefix = team.real("TST");
    let number = prefix.trim_start_matches(|c: char| c.is_alphabetic());
    (format!("somebody/{prefix}"), number.parse().unwrap())
}

/// The team links its repository.
fn linked(team: &Team) {
    let link = Edit {
        what: What::Team(team.real("TST")),
        changes: vec![Change {
            field: Field::Repos,
            from: json!([]),
            to: json!([repository(team).0]),
        }],
    };
    team.server.store.edit(&owner_ctx(), &[link]).unwrap();
}

/// A pull request with the branch that Nonlinear names for an issue. All of it happened `at`.
fn a_pull(team: &Team, id: &str, state: PullState, at: i64) -> SeenPull {
    let is_over = state == PullState::Merged;
    SeenPull {
        number: 7,
        title: "Say hello".into(),
        body: String::new(),
        branch: format!("{}-say-hello", team.real(id).to_lowercase()),
        base: "main".into(),
        stack_base: None,
        commit: "1234567".into(),
        state,
        from: Some(repository(team).0),
        by_a_person: true,
        work: nonlinear_core::SeenWork {
            viewer: true,
            author_id: Some("1".into()),
            checks: Some((1, 0, 0)),
            ..Default::default()
        },
        created_at: at,
        merged_at: is_over.then_some(at),
        closed_at: is_over.then_some(at),
        updated_at: at,
    }
}

/// GitHub's clock says the same as the Mac's here.
fn look(team: &Team, pull: &SeenPull) {
    let (name, github_id) = repository(team);
    let repo = RepoSeen {
        linked_as: name.clone(),
        answered_at: 1000,
        ahead: Some(0),
        last_look: None,
        whole: true,
        facts: Some(RepoFacts {
            github_id,
            name,
            private: true,
            default_branch: "main".into(),
        }),
    };
    let seen = std::slice::from_ref(pull);
    team.server.store.saw_pulls(&repo, seen).unwrap();
}

/// The usual end of an agent's work: it opens its pull request, maybe merges it, and is gone
/// before Nonlinear looks at GitHub again.
#[test]
fn an_agent_that_is_gone_before_the_next_look_leaves_its_issue_where_it_belongs() {
    for (state, wanted) in [
        (PullState::Open, "review"),
        (PullState::Merged, "needs_check"),
    ] {
        for goes in ["sign-off", "unclaim"] {
            let team = Team::new();
            linked(&team);
            let a = agent(&team, "agent-a");
            let id = team.issue("One");
            a.does(&["claim", &id]);
            let store = &team.server.store;
            let then = store.now() + 5;
            until_after(then);
            let one = a_pull(&team, &id, state, then);
            match goes {
                "sign-off" => a.does(&["sign-off"]),
                _ => a.does(&["unclaim", &id, "It is open"]),
            };
            assert_eq!(a.ok(&["view", &id])["status_kind"], "todo", "{goes}");
            look(&team, &one);
            let kind = a.ok(&["view", &id])["status_kind"].clone();
            assert_eq!(kind, wanted, "{goes}, {state:?}");
        }
    }
}

/// Waits until the clock says more than that.
fn until_after(then: i64) {
    while nonlinear_core::Clock::now(&nonlinear_core::SystemClock) <= then {
        std::thread::sleep(std::time::Duration::from_millis(1));
    }
}

/// The pull request of its issue was merged while it worked. Whatever it does next on the
/// issue tells it that this is over, and not to claim it again.
#[test]
fn an_agent_whose_pull_request_was_merged_reads_that_it_is_over() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    a.does(&["claim", &id]);
    let prove = ["prove", &id, "It works"];
    assert!(!a.does(&prove).contains("Your claim"));
    linked(&team);
    look(
        &team,
        &a_pull(
            &team,
            &id,
            PullState::Merged,
            team.server.store.now() + 1000,
        ),
    );
    let over = format!(
        "Pull request 7 was merged, so {id} needs a check now. Your claim ended. Stop working on \
         it. If something is still missing, say so on the issue, or file a new one.\n"
    );
    // What it adds to its work goes through.
    fs::write(a.folder.join("log.txt"), "All is well").unwrap();
    let said = unnumbered(&a.does(&["comment", &id, "One thing is missing"]));
    assert!(said.ends_with(&format!("\n\n{over}")), "{said}");
    // It heard the news. A refusal still says why the work is over.
    for more in [
        &["attach", &id, "log.txt"][..],
        &prove,
        &["handoff", &id, "--tried", "All of it"],
        &["resolve", &id, "Like this"],
    ] {
        let said = a.does(more);
        assert!(!said.contains("Your claim ended"), "{more:?}: {said}");
    }
    let refused = a.fails(2, &["done", &id, "It works"]);
    let kept = format!(
        "Your report wasn't saved. To put it on the issue as a comment: non comment {id} TEXT\n"
    );
    assert_eq!(
        refused,
        format!("{over}{kept}What else there is: non next\n")
    );
    let refused = a.fails(2, &["edit", &id, "--title", "Another one"]);
    let say = format!("To say what should change: non comment {id} TEXT\n");
    assert_eq!(
        refused,
        format!("{over}{say}What else there is: non next\n")
    );
}

/// The owner gave its issue to another agent while it worked, and nothing told it. Its
/// comment goes through, and tells it who has the issue now.
#[test]
fn an_agent_whose_issue_the_owner_gave_to_somebody_else_reads_who() {
    let team = Team::new();
    let (a, b) = (agent(&team, "agent-a"), agent(&team, "agent-b"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    b.does(&["sign-on"]);
    let crew = b.ok(&["whoami"])["crew"].clone();
    // The owner saw who has it.
    let shown = team.owner(json!({ "view": { "id": id } }));
    let had = json!({ "crew": "agent-a", "since": shown["claim"]["since"] });
    let end = json!({ "id": id, "move_to": crew, "had": had });
    team.owner(json!({ "owner": { "end_claim": end } }));
    assert_eq!(who_has(&a, &id), "agent-b");
    let on_it = format!("Comment added to {id}. Read all comments with non comments {id}\n");
    let who = format!(
        "Your claim on {id} ended less than a minute ago: the owner gave the issue to someone \
         else. \"agent-b\" has it now, claimed less than a minute ago and last heard from less \
         than a minute ago. Pick something else.\n"
    );
    assert_eq!(
        unnumbered(&a.does(&["comment", &id, "More"])),
        format!("{on_it}\n{who}")
    );
    // It was saved all the same. Whoever has it reads nothing about a claim that ended. It
    // hears once that the owner gave it the issue, and what to do first.
    assert_eq!(a.ok(&["view", &id])["comments"][0]["body"], "More");
    let given = format!(
        "The owner gave you {id}. Run `non brief {id}`, then work on it. Its title:\n> One\n"
    );
    assert_eq!(
        unnumbered(&b.does(&["comment", &id, "Mine"])),
        format!("{on_it}\n{given}")
    );
    assert_eq!(unnumbered(&b.does(&["comment", &id, "Mine too"])), on_it);
}

#[test]
fn a_command_without_the_hooks_run_name_hears_the_shifts_news_once() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let run = codex("run-1");
    hook(&a, run, &run.starts(&a.folder, "startup"));
    let crew = a.ok(&["whoami"])["crew"].clone();
    let id = team.issue("One");
    let end = |to: Value| {
        team.owner(json!({"owner":{"end_claim":{"id":id, "move_to":to, "had":team.shown(&id)}}}));
    };
    let once = |words: &str| {
        let said = a.does(&["whoami"]);
        assert_eq!(said.matches(words).count(), 1, "{said}");
        assert!(!a.does(&["whoami"]).contains(words));
        assert!(!hook(&a, run, &run.used_a_tool(&a.folder)).is_some_and(|s| s.contains(words)));
    };
    end(crew);
    once("The owner gave you");
    team.owner(json!({"comment":{"id":id, "body":"Look here."}}));
    once("The owner commented");
    let question = a.ok(&["ask", &id, "Which?"]);
    team.owner(json!({"owner":{"answer":{"ask":question,"answer":"This."}}}));
    once("Answered:");
    end(Value::Null);
    once("the owner ended it");
}

#[test]
fn an_unnamed_commands_expiry_refusal_settles_the_loss_after_a_silent_hook() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let run = codex("run-1");
    hook(&a, run, &run.starts(&a.folder, "startup"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    later(&a, &["expires_at"], 121);
    assert_eq!(hook(&a, run, &run.is_told(&a.folder)), None);
    let why = a.fails(2, &["done", &id, "It works."]);
    assert_eq!(why.matches("nothing was heard").count(), 1, "{why}");
    let again = hook(&a, run, &run.used_a_tool(&a.folder));
    assert!(
        !again
            .as_deref()
            .is_some_and(|line| line.contains("Your claim")),
        "{again:?}"
    );
}

#[test]
fn a_hook_that_takes_on_an_unnamed_claim_settles_its_runs_loss() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let run = codex("run-1");
    hook(&a, run, &run.starts(&a.folder, "startup"));
    let id = team.issue("One");
    let other = team.issue("Two");
    a.does(&["claim", &id, &other]);
    later(&a, &["expires_at"], 121);
    a.does(&["claim", &id]);
    let said = hook(&a, run, &run.used_a_tool(&a.folder)).unwrap();
    assert!(said.contains(&other), "{said}");
    assert!(!said.contains(&id), "{said}");
}

#[test]
fn a_loss_in_an_unnamed_commands_refusal_doesnt_come_back_by_hook() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let run = codex("run-1");
    hook(&a, run, &run.starts(&a.folder, "startup"));
    let id = team.issue("One");
    a.does(&["claim", &id]);
    team.owner(json!({"owner":{"end_claim":{"id":id, "move_to":null, "had":team.shown(&id)}}}));
    let why = a.fails(2, &["done", &id, "It works."]);
    assert_eq!(why.matches("the owner ended it").count(), 1, "{why}");
    let again = hook(&a, run, &run.used_a_tool(&a.folder));
    assert!(
        !again
            .as_deref()
            .is_some_and(|s| s.contains("the owner ended it")),
        "{again:?}"
    );
}

/// The owner ended its claim, and nothing told it. Whatever tells it first is the telling:
/// a refusal of what it asked for, or what it reads after a comment. What it does next
/// says nothing more of it.
#[test]
fn an_agent_reads_once_that_it_lost_its_claim() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let (one, two, three) = (team.issue("One"), team.issue("Two"), team.issue("Three"));
    let on =
        |id: &str| format!("Comment added to {id}. Read all comments with non comments {id}\n");
    let why = |id: &str| {
        format!(
            "Your claim on {id} ended less than a minute ago: the owner ended it. The issue is \
             unclaimed. Ask the owner before continuing."
        )
    };
    let ends = |id: &str| {
        team.owner(json!({ "owner": { "end_claim": { "id": id, "move_to": null, "had": team.shown(id) } } }));
    };
    a.does(&["claim", &one]);
    ends(&one);
    let refused = a.fails(2, &["done", &one, "It works"]);
    let whole = format!(
        "{}\nYour report wasn't saved. To put it on the issue as a comment: non comment \
         {one} TEXT\nWhat else there is: non next\n",
        why(&one)
    );
    assert_eq!(refused, whole);
    // That it was read is said once and briefly. On a busy computer that can be lost, and
    // then it comes once more.
    until_read(|| unnumbered(&a.does(&["comment", &three, "Hello"])) != on(&three));

    a.does(&["claim", &two]);
    ends(&two);
    assert_eq!(
        unnumbered(&a.does(&["comment", &two, "More"])),
        format!("{}\n{}\n", on(&two), why(&two))
    );
    until_read(|| unnumbered(&a.does(&["comment", &three, "Again"])) != on(&three));
}

/// A run has ended and said so. The next one is a program whose commands name no run, and
/// nobody hears it start. It looks at its issue and then works for a long time without
/// another word. That look is all that shows it, and it could as well be somebody who
/// only looked. So it names nobody, and the next program is not kept out. But what the
/// run has left stays for as long as a command gives such an agent, and not only for the
/// half hour after the end.
#[test]
fn whoever_only_looks_where_a_run_has_ended_keeps_what_is_there_for_two_hours() {
    let team = Team::new();
    let a = agent(&team, "agent-a");
    let id = team.issue("One");
    let first = as_claude(&a, "run-1");
    hook(
        &first,
        claude("run-1"),
        &claude("run-1").starts(&a.folder, "startup"),
    );
    first.does(&["claim", &id]);
    hook(
        &first,
        claude("run-1"),
        &claude("run-1").ends(&a.folder, "other"),
    );
    a.does(&["brief", &id]);
    later(&a, &["expires_at"], 100);
    assert_eq!(who_has(&a, &id), "agent-a");
    // Nobody went on, so it ends by itself.
    later(&a, &["expires_at"], 21);
    assert_eq!(who_has(&a, &id), Value::Null);
}

/// What a comment's command says, without the comment's number. The tests share their server,
/// so nobody knows which number comes next.
fn unnumbered(said: &str) -> String {
    let Some(rest) = said.strip_prefix("Comment ") else {
        return said.into();
    };
    format!(
        "Comment{}",
        rest.trim_start_matches(|c: char| c.is_ascii_digit())
    )
}
