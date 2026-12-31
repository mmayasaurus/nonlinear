//! Only Kimi's managed copies. Never follow the root, the original source
//! or a path named by the manifest. An absent copy says nothing about its contents.
use std::collections::BTreeMap;
use std::io;
use std::path::Path;

use nonlinear_wire::{SeenKind, SeenWhere};
use serde::Deserialize;

use super::{Folder, List, Look};

#[derive(Deserialize)]
struct Installed {
    version: u32,
    plugins: Vec<Plugin>,
}

#[derive(Deserialize)]
struct Plugin {
    id: String,
    enabled: bool,
    #[serde(default)]
    capabilities: Capabilities,
}

#[derive(Deserialize, Default)]
struct Capabilities {
    #[serde(default, rename = "mcpServers")]
    servers: BTreeMap<String, Switch>,
}

#[derive(Deserialize)]
struct Switch {
    enabled: bool,
}

impl Look<'_> {
    pub(super) fn kimi_plugins(&mut self, root: &Folder) {
        let dir = match root.below(Path::new("plugins")) {
            Ok(dir) => dir,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return,
            Err(_) => return self.unknown(&[SeenKind::PlugIn, SeenKind::Skill, SeenKind::Tool]),
        };
        let text = match dir.settings("installed.json") {
            Ok(Some(text)) => text,
            Ok(None) => return,
            Err(_) => return self.unknown(&[SeenKind::PlugIn, SeenKind::Skill, SeenKind::Tool]),
        };
        let Ok(Installed {
            version: 1,
            plugins,
        }) = serde_json::from_str(&text)
        else {
            return self.unknown(&[SeenKind::PlugIn, SeenKind::Skill, SeenKind::Tool]);
        };
        for plugin in plugins {
            let name = &plugin.id;
            if name.starts_with('.')
                || !self.named(
                    SeenKind::PlugIn,
                    name,
                    None,
                    plugin.enabled,
                    SeenWhere::Folder,
                )
            {
                self.unknown(&[SeenKind::PlugIn, SeenKind::Skill, SeenKind::Tool]);
                continue;
            }
            let Ok(folder) = dir.below(&Path::new("managed").join(name)) else {
                self.unknown(&[SeenKind::Skill, SeenKind::Tool]);
                continue;
            };
            self.skills(&folder, "skills", Some(name), plugin.enabled);
            let manifest = match folder.settings("kimi.plugin.json") {
                Ok(None) => folder
                    .below(Path::new(".kimi-plugin"))
                    .and_then(|d| d.settings("plugin.json")),
                other => other,
            };
            let Some(mut list) = manifest
                .ok()
                .flatten()
                .and_then(|s| serde_json::from_str::<List>(&s).ok())
            else {
                self.unknown(&[SeenKind::Tool]);
                continue;
            };
            for (server, switch) in plugin.capabilities.servers {
                if let Some(tool) = list.mcp_servers.get_mut(&server) {
                    tool.disabled |= !switch.enabled;
                }
            }
            self.list(list, None, Some(name), plugin.enabled);
        }
    }
}
