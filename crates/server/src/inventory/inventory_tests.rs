//! Local fixtures only. The addresses exercise parsing and are never contacted.
#![allow(clippy::unwrap_used)]
use crate::programs::Places;
use nonlinear_core::testing::{Bench, stand_in};
use nonlinear_wire::{AiProgram, SeenKind, SeenState};
use std::{fs, os::unix::fs::symlink, path::Path};
use tempfile::TempDir;

fn put(home: &Path, file: &str, text: &str) {
    let file = home.join(file);
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    fs::write(file, text).unwrap();
}

#[test]
fn only_names_leave_the_account_and_a_look_starts_and_changes_nothing() {
    let home = TempDir::new().unwrap();
    let root = home.path();
    let places = Places::under(root);
    let b = Bench::quick();
    let sample = r#"{
        "email":"xylophone",
        "mcpServers":{
            "one":{"url":"https://xylophone@localhost/xylophone?project=1&token=xylophone",
                "headers":{"Authorization":"xylophone"}},
            "local":{"command":"/xylophone/tool","args":["xylophone"],"env":{"A":"xylophone"}}
        },
        "projects":{"/xylophone":{"mcpServers":{"here":{"command":"local"}}}}
    }"#;
    put(root, ".claude.json", sample);
    put(
        root,
        ".claude/settings.json",
        r#"{"enabledPlugins":{"local-kit@store":true}}"#,
    );
    put(root, ".claude/skills/one-guide/SKILL.md", "xylophone");
    put(root, ".agents/skills/shared-guide/SKILL.md", "xylophone");
    put(
        root,
        ".claude/plugins/cache/store/local-kit/1/.claude-plugin/plugin.json",
        r#"{"mcpServers":{"from-kit":{"command":"helper --key /xylophone"}},"skills":"xylophone"}"#,
    );
    put(
        root,
        ".claude/plugins/cache/store/local-kit/1/skills/kit-guide/SKILL.md",
        "xylophone",
    );
    put(
        root,
        ".codex/config.toml",
        r#"
        [mcp_servers."two"]
        url = 'https://localhost:443/xylophone?project=1&token=changed'
        [mcp_servers.two.http_headers]
        a = "xylophone"
        [mcp_servers.three]
        url = "https://localhost/xylophone?project=2"
        enabled = false
        [plugins."kit@store"]
        enabled = true
    "#,
    );
    put(
        root,
        ".gemini/config/mcp_config.json",
        r#"{"mcpServers":{"four":{"serverUrl":"https://localhost/xylophone?project=1"}}}"#,
    );
    put(
        root,
        ".gemini/config/plugins/extra/.antigravity-plugin/plugin.json",
        "{}",
    );
    put(
        root,
        ".gemini/config/plugins/extra/mcp_config.json",
        r#"{"mcpServers":{"from-extra":{"command":"helper","variables":{"key":"xylophone"}}}}"#,
    );
    let config = root.join(".codex/config.toml");
    let shared = root.join(".agents/skills/shared-guide/SKILL.md");
    let mut text = fs::read_to_string(&config).unwrap();
    text.push_str(&format!("\n[[skills.config]]\nname = 'shared-guide'\nenabled = true\n[[skills.config]]\npath = '{}'\nenabled = false\n", shared.display()));
    fs::write(config, text).unwrap();
    fs::create_dir_all(root.join(".local/bin")).unwrap();
    for name in ["tool", "claude", "codex", "agy"] {
        stand_in(
            &root.join(".local/bin").join(name),
            &format!("touch '{}/started'", root.display()),
        );
    }
    let before = root
        .join(".claude.json")
        .metadata()
        .unwrap()
        .modified()
        .unwrap();
    let found = super::inventory(&b.store, Some(&places)).unwrap();
    let shown = serde_json::to_string(&found).unwrap();
    assert!(!shown.contains("xylophone"));
    assert!(!root.join("started").exists());
    assert_eq!(
        fs::read_to_string(root.join(".claude.json")).unwrap(),
        sample
    );
    assert_eq!(
        root.join(".claude.json")
            .metadata()
            .unwrap()
            .modified()
            .unwrap(),
        before
    );
    let row = |name: &str| found.rows.iter().find(|r| r.name == name).unwrap();
    assert_eq!(row("one").on.len(), 3);
    assert!(row("one").on[0].has_secret);
    assert!(row("local").on[0].has_secret);
    assert_eq!(row("three").on[0].state, SeenState::Off);
    assert!(row("here").on[0].in_folder);
    assert_eq!(row("one-guide").kind, SeenKind::Skill);
    assert_eq!(row("from-extra").on[0].state, SeenState::NotKnown);
    assert_eq!(row("from-extra").on[0].plugin.as_deref(), Some("extra"));
    assert_eq!(row("shared-guide").on.len(), 2);
    assert_eq!(row("shared-guide").on[0].state, SeenState::Off);
    assert_eq!(row("shared-guide").on[1].state, SeenState::On);
    assert!(!shown.contains(root.to_str().unwrap()));
    assert_eq!(row("from-kit").on[0].at, nonlinear_wire::SeenWhere::NotSaid);
    for name in ["from-kit", "kit-guide"] {
        assert_eq!(row(name).on[0].plugin.as_deref(), Some("local-kit@store"));
    }
    assert_eq!(row("local-kit@store").kind, SeenKind::PlugIn);
    assert_eq!(row("kit@store").kind, SeenKind::PlugIn);
    assert!(!found.questions.is_empty());
}

#[test]
fn a_link_or_unreadable_list_is_unknown_and_accounts_stay_separate() {
    let home = TempDir::new().unwrap();
    let root = home.path();
    let places = Places::under(root);
    let b = Bench::quick();
    put(root, ".claude.json", "{");
    put(
        root,
        ".codex/auth.json",
        r#"{"mcpServers":{"never":{"command":"never"}}}"#,
    );
    symlink("auth.json", root.join(".codex/config.toml")).unwrap();
    put(root, "elsewhere/SKILL.md", "private");
    fs::create_dir_all(root.join(".codex/skills")).unwrap();
    symlink("../../elsewhere", root.join(".codex/skills/linked")).unwrap();
    put(root, ".codex/skills/visible/SKILL.md", "private");
    put(
        root,
        ".gemini/config/mcp_config.json",
        r#"{"mcpServers":{"one":{"command":"local"}}}"#,
    );
    put(root, ".gemini/config/plugins/odd·name/plugin.json", "{}");
    put(
        root,
        ".gemini/config/plugins/odd·name/skills/bundled/SKILL.md",
        "private",
    );
    let found = super::inventory(&b.store, Some(&places)).unwrap();
    assert_eq!(found.rows.len(), 2);
    let row = |name: &str| found.rows.iter().find(|r| r.name == name).unwrap();
    assert!(row("one").missing.is_empty());
    assert!(row("visible").missing.is_empty());
    // A bad config hides the activation switch, not the folder itself.
    assert_eq!(row("visible").on[0].state, SeenState::NotKnown);
    for account in &found.accounts {
        if matches!(
            account.program,
            AiProgram::Codex | AiProgram::Claude | AiProgram::Antigravity
        ) {
            assert!(account.unknown.contains(&SeenKind::Tool));
            assert!(account.unknown.contains(&SeenKind::Skill));
        }
    }
}

#[test]
fn versions_and_keys_do_not_change_a_destination_but_arguments_and_projects_do() {
    use super::target::Tool;
    let read = |text: &str| {
        serde_json::from_str::<Tool>(text)
            .unwrap()
            .target()
            .unwrap()
    };
    let a = read(r#"{"command":"npx","args":["-y","@tools/db@1.2","--token","first","one"]}"#);
    let b = read(r#"{"command":"npx","args":["-y","@tools/db@2.0","--token","second","one"]}"#);
    let c = read(r#"{"command":"npx","args":["-y","@tools/db@2.0","--token","second","two"]}"#);
    for args in [
        r#""-y","@tools/db@1.2","./data""#,
        r#""-y","@tools/db","--db=data.sqlite""#,
        r#""-y","@tools/db",".""#,
        r#""-y","@tools/db","--dir=fixtures/sub""#,
        r#""-y","@tools/db","--data-dir","fixtures""#,
        r#""--prefix","project","-y","@tools/db""#,
        r#""--prefix=./project","-y","@tools/db""#,
    ] {
        let one = read(&format!(r#"{{"command":"npx","args":[{args}]}}"#));
        assert!(one.is_from_here && one.package == a.package, "{args}");
    }
    let far = read(
        r#"{"command":"npx","args":["-y","@tools/db","--root","/all","--url=https://a.test/b"]}"#,
    );
    assert!(!a.is_from_here && !far.is_from_here);
    for more in [
        r#""env":{"DB_PATH":"./data.db"}"#,
        r#""env":{"DATABASE_URL":"file:./data.db"}"#,
        r#""env":{"DATA_DIR":"fixtures"}"#,
        r#""cwd":"server""#,
    ] {
        let one = read(&format!(
            r#"{{"command":"npx","args":["@tools/db"],{more}}}"#
        ));
        assert!(one.is_from_here, "{more}");
    }
    let started_in = |folder: &str| read(&format!(r#"{{"command":"db","cwd":"{folder}"}}"#));
    assert_ne!(started_in("/a").mark, started_in("/b").mark);
    assert!(!started_in("/a").is_from_here);
    // The same from a settings file of Codex.
    let codex = |folder: &str| {
        let text = format!("[mcp_servers.db]\ncommand = \"db\"\ncwd = \"{folder}\"\n");
        let (mut list, _) = super::tables::read(&text).unwrap();
        list.mcp_servers.remove("db").unwrap().target().unwrap()
    };
    assert_eq!(codex("/a").mark, started_in("/a").mark);
    assert_ne!(codex("/a").mark, codex("/b").mark);
    assert!(codex("server").is_from_here);
    assert_eq!(a.mark, b.mark);
    assert_ne!(a.version, b.version);
    assert_eq!(a.package, c.package);
    assert_ne!(a.mark, c.mark);
    // Only an option names a key: these are two databases.
    let one = read(r#"{"command":"db","args":["--database","auth"],"env":{},"headers":[]}"#);
    let other = read(r#"{"command":"db","args":["--database","token"],"env":{"A":"b"}}"#);
    assert_ne!(one.mark, other.mark);
    assert!(!one.secret && other.secret);
    // Two databases by way of the environment. Who signs in there, and a key, make no difference.
    let env = |text: &str| read(&format!(r#"{{"command":"db","env":{text}}}"#)).mark;
    let first = env(r#"{"DB_URL":"postgres://a:b@one/x","API_KEY":"c"}"#);
    assert_eq!(
        first,
        env(r#"{"API_KEY":"e","DB_URL":"postgres://a:d@one/x?password=e"}"#)
    );
    assert_ne!(first, env(r#"{"DB_URL":"postgres://a:b@two/x"}"#));
    assert_ne!(env(r#"{"PLACE":"one"}"#), env(r#"{"PLACE":"two"}"#));
    assert_ne!(env(r#"{"PLACE":"token"}"#), env(r#"{"PLACE":"monkey"}"#));
    let at = |rest: &str| env(&format!(r#"{{"DB_URL":"postgres://{rest}"}}"#));
    assert_ne!(at("one/x?project=a"), at("one/x?project=b"));
    assert_eq!(at("one/x?project=a&sslpassword=c"), at("one/x?project=a"));
    assert_eq!(at("a:b?c#d@one/x"), at("a:e?f#g@one/x"));
    assert_eq!(
        env(r#"{"MORE":"Authorization: Bearer one"}"#),
        env(r#"{"MORE":"Authorization: Bearer two"}"#)
    );
    let a = read(r#"{"url":"https://localhost/one?project=a&key=first"}"#);
    let b = read(r#"{"url":"https://localhost:443/one?project=a&key=second"}"#);
    assert_eq!(a.mark, b.mark);
    for url in [
        "http://localhost/one?project=a",
        "https://localhost:4000/one?project=a",
        "https://localhost/two?project=a",
        "https://localhost/one?project=b",
    ] {
        let other = super::target::Target::address(url).unwrap();
        assert_ne!(a.mark, other.mark);
    }
    let key = ('a'..='z').chain('0'..='9').collect::<String>();
    let rotated = key.chars().rev().collect::<String>();
    let with_key = |key: &str, project: &str| {
        super::target::Target::address(&format!("https://localhost/ghp_{key}/{project}")).unwrap()
    };
    let a = with_key(&key, "one");
    assert!(a.secret);
    assert_eq!(a.mark, with_key(&rotated, "one").mark);
    assert_ne!(a.mark, with_key(&key, "two").mark);
}

#[test]
fn a_program_beside_its_settings_is_another_one_in_another_place() {
    let home = TempDir::new().unwrap();
    let root = home.path();
    let b = Bench::quick();
    b.agent("one", "Claude");
    let here = r#"{"mcpServers":{"here":{"command":"./server"},"all":{"command":"/bin/all"}}}"#;
    put(
        root,
        ".claude.json",
        &format!(r#"{{"projects":{{"/a":{here},"/b":{here}}}}}"#),
    );
    let plugin =
        r#"{"mcpServers":{"its":{"command":"node","args":["${CLAUDE_PLUGIN_ROOT}/index.js"]}}}"#;
    let mut enabled = Vec::new();
    for name in ["first", "second"] {
        put(
            root,
            &format!(".claude/plugins/cache/store/{name}/1/.mcp.json"),
            plugin,
        );
        enabled.push(format!(r#""{name}@store":true"#));
    }
    put(
        root,
        ".claude/settings.json",
        &format!(r#"{{"enabledPlugins":{{{}}}}}"#, enabled.join(",")),
    );
    let places = Places::under(root);
    let found = super::inventory(&b.store, Some(&places)).unwrap();
    let count = |name: &str| found.rows.iter().filter(|r| r.name == name).count();
    assert_eq!((count("here"), count("all"), count("its")), (2, 1, 2));
}

#[test]
fn of_an_endless_folder_only_a_part_is_read_and_it_says_so() {
    let home = TempDir::new().unwrap();
    for i in 0..=super::files::MANY {
        fs::create_dir(home.path().join(i.to_string())).unwrap();
    }
    let (names, incomplete) = super::files::Folder::open(home.path())
        .unwrap()
        .folders()
        .unwrap();
    assert!(incomplete);
    assert_eq!(names.len(), super::files::MANY);
}

#[test]
fn text_inside_other_settings_never_becomes_a_tool() {
    let text = r#"instructions = """
[mcp_servers.private]
command = "example"
"""
"#;
    assert!(super::tables::read(text).is_none());
    // A table in one line isn't read, so nothing may be said about the whole list.
    for text in [
        r#"mcp_servers.foo = { command = "npx" }"#,
        "plugins.foo = { enabled = false }",
        "[plugins]\nfoo = { enabled = false }",
    ] {
        assert!(super::tables::read(text).is_none(), "{text}");
    }
    let text = r#"
[mcp_servers.example]
command = 'local'
args = [
  "--folder",
  "one,#two",
]
[mcp_servers.example.env]
command = "private"
[mcp_servers.other]
command = "local"
env = { A = "b", "C" = 'd, e' }
"#;
    let (list, _) = super::tables::read(text).unwrap();
    let tool = list
        .mcp_servers
        .into_values()
        .next()
        .unwrap()
        .target()
        .unwrap();
    assert!(tool.secret);
    assert_eq!(
        tool.at,
        nonlinear_wire::SeenWhere::Program {
            file: "local".into()
        }
    );
}

#[test]
fn inherited_and_bundled_tools_name_the_source_and_respect_each_switch() {
    use nonlinear_core::testing::owner_ctx;
    use nonlinear_wire::{NewAccount, SeenFrom};

    let home = TempDir::new().unwrap();
    let root = home.path();
    let places = Places::under(root);
    let b = Bench::quick();
    for program in [AiProgram::Grok, AiProgram::Kimi] {
        b.store
            .add_account(
                &owner_ctx(),
                &NewAccount {
                    label: String::new(),
                    program,
                    own_key: false,
                    usual: true,
                },
                "",
            )
            .unwrap();
    }
    put(
        root,
        ".kimi-code/plugins/installed.json",
        r#"{
        "version":1, "plugins":[{"id":"extra", "enabled":true, "root":"/private",
          "capabilities":{"mcpServers":{"bundled":{"enabled":false}}}}]
    }"#,
    );
    put(
        root,
        ".kimi-code/plugins/managed/extra/kimi.plugin.json",
        r#"{"mcpServers":{"bundled":{"command":"notes","bearerTokenEnvVar":"xylophone"}}}"#,
    );
    put(
        root,
        ".claude.json",
        r#"{"mcpServers":{"one":{"command":"local"}}}"#,
    );
    put(
        root,
        ".cursor/mcp.json",
        r#"{"mcpServers":{"two":{"command":"local"}}}"#,
    );
    put(root, ".cursor/skills/here/SKILL.md", "private");
    put(
        root,
        ".grok/config.toml",
        "[compat.claude]\nmcps = false\n[skills]\ndisabled = ['here']",
    );
    let found = super::inventory(&b.store, Some(&places)).unwrap();
    let tool = found.rows.iter().find(|row| row.name == "one").unwrap();
    assert_eq!(tool.on.len(), 2);
    assert_eq!(tool.on[1].from, Some(SeenFrom::Cursor));
    assert_eq!(tool.on[1].name, "two");
    let skill = found
        .rows
        .iter()
        .find(|row| row.kind == SeenKind::Skill)
        .unwrap();
    assert_eq!(skill.on[0].state, SeenState::Off);
    let bundled = found.rows.iter().find(|row| row.name == "bundled").unwrap();
    assert_eq!(bundled.on[0].state, SeenState::Off);
    assert!(bundled.on[0].has_secret);
    assert_eq!(bundled.on[0].plugin.as_deref(), Some("extra"));
    assert!(!serde_json::to_string(&found).unwrap().contains("xylophone"));
}

#[test]
fn reviewing_a_guide_reports_risks_without_returning_words_or_following_links() {
    use super::skills::{Concern, look_into};
    let home = TempDir::new().unwrap();
    let root = home.path().join("one-guide");
    let marker = format!("ghp_{}", ('a'..='z').chain('0'..='9').collect::<String>());
    assert_eq!(nonlinear_core::look_through::keys_only(&marker).len(), 1);
    let guide = format!(
        "---\nname: one-guide\ndescription: >\n  For a particular\n  kind of work.\nallowed-tools: Read\nhooks: {{Start: []}}\n---\n!\u{60}echo private\u{60}\n{marker}\n"
    );
    put(&root, "SKILL.md", &guide);
    put(&root, "scripts/sample.sh", "echo private");
    put(
        &root,
        "notes.md",
        &format!("one\n{marker}\n\u{e0061}\u{e0062}"),
    );
    put(
        &root,
        "flag.md",
        "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}\t",
    );
    put(&root, "nested/mcp_oauth_tokens.json", &marker);
    put(home.path(), "outside", &marker);
    symlink("../outside", root.join("linked")).unwrap();
    let look = look_into(&root).unwrap();
    assert!(!format!("{look:?}").contains(&marker));
    assert!(!format!("{look:?}").contains("private"));
    let file = |name: &str| {
        look.files
            .iter()
            .find(|f| f.name.as_deref() == Some(name))
            .unwrap()
    };
    assert_eq!(file("notes.md").key_lines, [2]);
    assert!(file("notes.md").concerns.contains(&Concern::HiddenLetters));
    assert!(!file("flag.md").concerns.contains(&Concern::HiddenLetters));
    assert_eq!(file("SKILL.md").key_lines, [10]);
    assert!(look.files.iter().any(|f| f.name.is_none()
        && f.bytes.is_none()
        && f.concerns.contains(&Concern::PrivateFile)));
    for why in [Concern::Hooks, Concern::Command, Concern::AllowedTools] {
        assert!(file("SKILL.md").concerns.contains(&why));
    }
    assert!(
        file("scripts/sample.sh")
            .concerns
            .contains(&Concern::Program)
    );
    assert!(file("linked").concerns.contains(&Concern::Link));
    assert!(file("linked").key_lines.is_empty());
    assert_eq!(fs::read_to_string(root.join("SKILL.md")).unwrap(), guide);
    put(
        &root,
        "SKILL.md",
        "---\nname: ../elsewhere\ndescription: bad\n---\ntext",
    );
    assert!(look_into(&root).is_err());
    put(
        &root,
        "SKILL.md",
        "---\nname: one-guide\nname: one-guide\ndescription: bad\n---\ntext",
    );
    assert!(look_into(&root).is_err());
}
