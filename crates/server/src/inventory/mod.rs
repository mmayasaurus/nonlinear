//! A local inventory for the window. This never asks a program, follows a path
//! in a file, or writes to an account. Without Places there is nothing to read.
mod files;
#[cfg(test)]
mod inventory_tests;
mod kimi;
pub mod skills;
mod tables;
mod target;

use std::collections::BTreeMap;
use std::io;
use std::path::Path;

use nonlinear_core::{
    Account, CoreError, Store,
    tools_same::{Seen, rows},
};
use nonlinear_wire::{
    AiProgram, SeenFrom, SeenKind, SeenOn, SeenState, SeenWhere, ToolAccount, ToolInventory,
};
use serde::Deserialize;
use serde::de::{Deserializer, MapAccess, Visitor};
use zeroize::Zeroizing;

use crate::programs::Places;
use files::Folder;
use target::{Tool, displayable, mark};

const ALL: [SeenKind; 4] = [
    SeenKind::Tool,
    SeenKind::PlugIn,
    SeenKind::Skill,
    SeenKind::Connector,
];

pub(crate) fn inventory(
    store: &Store,
    places: Option<&Places>,
) -> Result<ToolInventory, CoreError> {
    let mut accounts = Vec::new();
    let mut seen = Vec::new();
    for (id, (account, agents)) in (0u32..).zip(store.tool_accounts()?) {
        let mut look = Look {
            id,
            program: account.program,
            seen: &mut seen,
            unknown: Vec::new(),
            from: None,
            options: tables::Options::default(),
            switches_unknown: false,
        };
        if let Some(places) = places {
            look.read(places, &account);
        } else {
            look.unknown.extend(ALL);
        }
        accounts.push(ToolAccount {
            label: account.label,
            program: account.program,
            agents,
            unknown: look.unknown,
        });
    }
    let (rows, questions) = rows(&seen, &accounts, &store.tool_answers()?);
    Ok(ToolInventory {
        at: store.now(),
        accounts,
        rows,
        questions,
    })
}

struct Look<'s> {
    id: u32,
    program: AiProgram,
    seen: &'s mut Vec<Seen>,
    unknown: Vec<SeenKind>,
    from: Option<SeenFrom>,
    options: tables::Options,
    switches_unknown: bool,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct List {
    mcp_servers: BTreeMap<String, Tool>,
    enabled_plugins: BTreeMap<String, bool>,
    #[serde(deserialize_with = "projects")]
    projects: Vec<Project>,
}

#[derive(Deserialize)]
struct Project {
    #[serde(default, rename = "mcpServers")]
    tools: BTreeMap<String, Tool>,
    #[serde(skip)]
    mark: String,
}

// Paths can contain secrets, and even the name of the project is of no use here. Its
// fingerprint tells the `./server` of one project from that of another.
fn projects<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Project>, D::Error> {
    struct Read;
    impl<'de> Visitor<'de> for Read {
        type Value = Vec<Project>;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("a list of folders")
        }
        fn visit_map<M: MapAccess<'de>>(self, mut map: M) -> Result<Vec<Project>, M::Error> {
            let mut projects = Vec::new();
            while let Some(path) = map.next_key::<String>()? {
                let mut project: Project = map.next_value()?;
                project.mark = mark(&["project", &Zeroizing::new(path)]);
                projects.push(project);
            }
            Ok(projects)
        }
    }
    d.deserialize_map(Read)
}

impl Look<'_> {
    fn unknown(&mut self, kinds: &[SeenKind]) {
        for &kind in kinds {
            if !self.unknown.contains(&kind) {
                self.unknown.push(kind);
            }
        }
    }

    fn read(&mut self, places: &Places, account: &Account) {
        use AiProgram::*;
        let program = account.program;
        // No file tells us which remote connectors are signed in.
        self.unknown(&[SeenKind::Connector]);
        let usual = places.usual_folder(program);
        let home = &places.home;
        let path = if let Some(name) = &account.folder {
            let Some(path) = places.own_folder(name) else {
                self.unknown(&ALL);
                return;
            };
            path
        } else if let Some(path) = usual {
            path.to_owned()
        } else if program == Antigravity {
            home.join(".gemini/config")
        } else {
            home.join(program.facts().home)
        };
        if matches!(program, Dsh | Other) {
            self.unknown(&ALL);
            return;
        }
        let root = Folder::open(&path);
        if program == Claude && account.folder.is_none() && usual.is_none() {
            self.json(Folder::open(home).as_ref().ok(), ".claude.json", None, true);
        }
        if let Ok(root) = root {
            match program {
                Claude => {
                    if account.folder.is_some() || usual.is_some() {
                        self.json(Some(&root), ".claude.json", None, true);
                    }
                    self.json(Some(&root), "settings.json", None, true);
                }
                Codex | Grok => self.tables(&root),
                Antigravity => self.json(Some(&root), "mcp_config.json", None, true),
                Kimi => {
                    self.json(Some(&root), "mcp.json", None, true);
                    self.kimi_plugins(&root);
                }
                Muse => self.json(Some(&root), "settings.json", None, true),
                Dsh | Other => {}
            }
            self.skills(&root, "skills", None, true);
            if matches!(program, Antigravity | Grok | Muse) {
                self.plugin_folders(&root);
            }
        } else {
            self.switches_unknown = matches!(program, Codex | Grok);
            self.unknown(&ALL);
        }
        if matches!(program, Codex | Antigravity | Kimi | Muse | Grok) {
            if let Ok(home) = Folder::open(home) {
                self.skills(&home, ".agents/skills", None, true);
                if program == Antigravity {
                    for path in [".gemini/skills", ".gemini/antigravity-cli/skills"] {
                        self.skills(&home, path, None, true);
                    }
                }
                if matches!(program, Grok | Muse) && !self.switches_unknown {
                    self.from = Some(SeenFrom::Program(Claude));
                    if !self.options.skip_claude_skills {
                        self.skills(&home, ".claude/skills", None, true);
                    }
                    if program == Grok {
                        if !self.options.skip_claude_tools {
                            self.json(Some(&home), ".claude.json", None, true);
                        }
                        self.from = Some(SeenFrom::Cursor);
                        if !self.options.skip_cursor_skills {
                            self.skills(&home, ".cursor/skills", None, true);
                        }
                        if !self.options.skip_cursor_tools {
                            match home.below(Path::new(".cursor")) {
                                Ok(cursor) => self.json(Some(&cursor), "mcp.json", None, true),
                                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                                Err(_) => self.unknown(&[SeenKind::Tool]),
                            }
                        }
                    } else {
                        self.from = Some(SeenFrom::Program(Codex));
                        self.skills(&home, ".codex/skills", None, true);
                    }
                }
            } else {
                self.unknown(&[SeenKind::Skill]);
                if program == Grok
                    && (!self.options.skip_claude_tools || !self.options.skip_cursor_tools)
                {
                    self.unknown(&[SeenKind::Tool]);
                }
            }
        }
    }

    fn tables(&mut self, root: &Folder) {
        let text = match root.settings("config.toml") {
            Ok(None) => return,
            result => result.ok().flatten(),
        };
        let Some((list, options)) = text.and_then(|s| tables::read(&s)) else {
            // Still show the folders we can see. The settings would say which
            // are enabled and whether this account inherits another list.
            self.switches_unknown = true;
            self.unknown(&ALL);
            return;
        };
        self.options = options;
        if self.options.other_plugins {
            self.unknown(&[SeenKind::PlugIn, SeenKind::Tool, SeenKind::Skill]);
        } else if self.options.other_skills {
            self.unknown(&[SeenKind::Skill]);
        }
        self.list(list, Some(root), None, true);
    }

    fn json(&mut self, root: Option<&Folder>, file: &str, plugin: Option<&str>, enabled: bool) {
        let Some(root) = root else {
            self.unknown(&[SeenKind::Tool]);
            return;
        };
        if let Ok(text) = root.settings(file) {
            let Some(text) = text else { return };
            if let Ok(list) = serde_json::from_str::<List>(&text) {
                self.list(list, Some(root), plugin, enabled);
                return;
            }
        }
        self.unknown(&[SeenKind::Tool]);
        if plugin.is_none() && self.from.is_none() && file == "settings.json" {
            // This is also the list of enabled plug-ins and thus their skills.
            self.unknown(&[SeenKind::PlugIn, SeenKind::Skill]);
        }
    }

    fn list(&mut self, list: List, root: Option<&Folder>, plugin: Option<&str>, enabled: bool) {
        let projects = list.projects.into_iter().map(|p| (p.tools, Some(p.mark)));
        for (tools, project) in [(list.mcp_servers, None)].into_iter().chain(projects) {
            let here = project.as_deref().or(plugin);
            for (name, tool) in tools {
                let on = enabled && !tool.disabled && tool.enabled.unwrap_or(true);
                let Some(target) = tool.target().filter(|_| displayable(&name)) else {
                    self.unknown(&[SeenKind::Tool]);
                    continue;
                };
                self.seen.push(Seen {
                    mark: match here.filter(|_| target.is_from_here) {
                        Some(here) => mark(&["here", here, &target.mark]),
                        None => target.mark,
                    },
                    package: target.package,
                    kind: SeenKind::Tool,
                    on: SeenOn {
                        account: self.id,
                        name,
                        at: target.at,
                        from: self.from,
                        in_folder: project.is_some(),
                        state: self.state(on, plugin.is_some()),
                        plugin: plugin.map(str::to_owned),
                        has_secret: target.secret,
                        version: target.version,
                    },
                });
            }
        }
        if plugin.is_none() && self.from.is_none() {
            for (name, on) in list.enabled_plugins {
                if !self.named(SeenKind::PlugIn, &name, None, on, SeenWhere::Folder) {
                    self.unknown(&[SeenKind::Skill, SeenKind::Tool]);
                    continue;
                }
                if let Some(root) = root
                    && let Some((id, market)) = name.split_once('@')
                {
                    self.cached(root, market, id, &name, on);
                }
            }
        }
    }

    fn named(
        &mut self,
        kind: SeenKind,
        name: &str,
        plugin: Option<&str>,
        enabled: bool,
        at: SeenWhere,
    ) -> bool {
        if !displayable(name) {
            self.unknown(&[kind]);
            return false;
        }
        let group = if kind == SeenKind::PlugIn {
            self.program.word()
        } else {
            "skill"
        };
        self.seen.push(Seen {
            mark: mark(&[group, plugin.unwrap_or_default(), name]),
            package: None,
            kind,
            on: SeenOn {
                account: self.id,
                name: name.into(),
                at,
                from: self.from,
                state: self.state(enabled, kind == SeenKind::PlugIn || plugin.is_some()),
                plugin: plugin.map(str::to_owned),
                in_folder: false,
                has_secret: false,
                version: None,
            },
        });
        true
    }

    // Only absence of the list itself means an empty list. Once it is open,
    // a missing entry means we couldn't see the whole list this time.
    fn folders(
        &mut self,
        root: &Folder,
        path: &str,
        kinds: &[SeenKind],
    ) -> Option<(Folder, Vec<String>)> {
        let dir = match root.below(Path::new(path)) {
            Ok(dir) => dir,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return None,
            Err(_) => {
                self.unknown(kinds);
                return None;
            }
        };
        let Ok((names, incomplete)) = dir.folders() else {
            self.unknown(kinds);
            return None;
        };
        if incomplete {
            self.unknown(kinds);
        }
        Some((dir, names))
    }

    fn skills(&mut self, root: &Folder, path: &str, plugin: Option<&str>, enabled: bool) {
        let Some((dir, names)) = self.folders(root, path, &[SeenKind::Skill]) else {
            return;
        };
        for name in names {
            match dir
                .below(Path::new(&name))
                .and_then(|f| f.has_file("SKILL.md"))
            {
                Ok(true) => {
                    let at = if path == ".agents/skills" {
                        SeenWhere::SharedFolder
                    } else {
                        SeenWhere::Folder
                    };
                    let on = enabled
                        && self
                            .options
                            .skill_enabled(&name, &dir.path().join(&name).join("SKILL.md"));
                    self.named(SeenKind::Skill, &name, plugin, on, at);
                }
                Ok(false) => {}
                Err(_) => self.unknown(&[SeenKind::Skill]),
            }
        }
    }

    fn cached(&mut self, root: &Folder, market: &str, id: &str, name: &str, enabled: bool) {
        // No installPath from a manifest. A cache with more than one version
        // doesn't say which version is in use.
        let folder = (|| {
            if [market, id]
                .iter()
                .any(|v| v.is_empty() || v.starts_with('.'))
            {
                return None;
            }
            let cache = root
                .below(Path::new("plugins/cache").join(market).join(id).as_path())
                .ok()?;
            let (versions, incomplete) = cache.folders().ok()?;
            if incomplete {
                return None;
            }
            let [one] = versions.as_slice() else {
                return None;
            };
            cache.below(Path::new(one)).ok()
        })();
        if let Some(folder) = folder {
            self.contents(&folder, name, enabled);
        } else {
            self.unknown(&[SeenKind::Skill, SeenKind::Tool]);
        }
    }

    fn plugin_folders(&mut self, root: &Folder) {
        let kinds = &[SeenKind::PlugIn, SeenKind::Tool, SeenKind::Skill];
        let Some((dir, names)) = self.folders(root, "plugins", kinds) else {
            return;
        };
        for name in names {
            let installed = (|| -> io::Result<_> {
                let folder = dir.below(Path::new(&name))?;
                let mut installed = folder.has_file("plugin.json")?;
                if !installed && self.program == AiProgram::Antigravity {
                    installed = match folder.below(Path::new(".antigravity-plugin")) {
                        Ok(inner) => inner.has_file("plugin.json")?,
                        Err(e) if e.kind() == io::ErrorKind::NotFound => false,
                        Err(e) => return Err(e),
                    };
                }
                Ok((folder, installed))
            })();
            let Ok((folder, installed)) = installed else {
                self.unknown(kinds);
                continue;
            };
            if !installed {
                continue;
            }
            let on = !self.options.off_plugins.contains(&name);
            if self.named(SeenKind::PlugIn, &name, None, on, SeenWhere::Folder) {
                self.contents(&folder, &name, on);
            } else {
                self.unknown(&[SeenKind::Tool, SeenKind::Skill]);
            }
        }
    }

    fn contents(&mut self, folder: &Folder, name: &str, enabled: bool) {
        self.skills(folder, "skills", Some(name), enabled);
        if self.program == AiProgram::Antigravity {
            self.json(Some(folder), "mcp_config.json", Some(name), enabled);
        } else {
            self.json(Some(folder), ".mcp.json", Some(name), enabled);
        }
        self.json(Some(folder), "mcp.json", Some(name), enabled);
        if self.program == AiProgram::Claude {
            match folder.below(Path::new(".claude-plugin")) {
                Ok(manifest) => self.json(Some(&manifest), "plugin.json", Some(name), enabled),
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                Err(_) => self.unknown(&[SeenKind::Tool]),
            }
        }
    }

    fn state(&self, enabled: bool, in_plugin: bool) -> SeenState {
        if self.switches_unknown {
            SeenState::NotKnown
        } else if !enabled {
            SeenState::Off
        } else if in_plugin && matches!(self.program, AiProgram::Antigravity | AiProgram::Muse) {
            // A manifest alone cannot tell whether the user enabled this plug-in.
            SeenState::NotKnown
        } else {
            SeenState::On
        }
    }
}
