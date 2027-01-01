//! Saved choices. Ask the disk outside the transaction.
mod writing;
pub(crate) use writing::Grant;

pub const TEXT: u64 = 1024 * 1024;
use std::os::unix::fs::MetadataExt;
use std::path::Path;

use nonlinear_wire::{is_readable_line, name_key};
use rusqlite::{Connection, params};
use serde::Serialize;
use serde_json::{Value, json};

use crate::{Actor, CoreError, Ctx, Store, Tx, code::Fenced, home, pages::allowed_projects};

/// Displaced files are private recovery copies, even with hidden files shown.
pub fn inside(path: &str) -> bool {
    crate::code::inside(path)
        && !path
            .split('/')
            .any(|part| name_key(part).starts_with(".NONLINEAR-"))
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DocsFolder {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub project: Option<i64>,
    pub agents: bool,
    pub agent_write: bool,
    pub write: bool,
    pub hidden: bool,
    pub revision: i64,
    identity: (u64, u64),
    volume: Option<String>,
}

pub enum NoteEdit {
    Outside,
    Unknown,
    Written {
        at: i64,
        writer: String,
        change: i64,
    },
}

#[derive(Default)]
pub struct DocsSettings {
    pub project: Option<i64>,
    pub agents: bool,
    pub agent_write: bool,
    pub hidden: bool,
    pub write: bool,
}

impl DocsFolder {
    pub fn increases_access(&self, project: Option<i64>, agents: bool, hidden: bool) -> bool {
        agents
            && (!self.agents
                || (self.project.is_some() && project != self.project)
                || (hidden && !self.hidden))
    }

    pub fn open(&self) -> std::io::Result<Fenced> {
        Fenced::docs(Path::new(&self.path), self.identity, self.volume.as_deref())
    }

    pub fn reselected(mut self, picked: Self) -> Self {
        self.path = picked.path;
        self.identity = picked.identity;
        self.volume = picked.volume;
        self
    }
}

fn check_place(c: &Connection, id: i64, path: &str, name: &str) -> Result<(), CoreError> {
    let mut other =
        c.prepare("SELECT path,name FROM docs_folders WHERE trashed_at IS NULL AND id<>?1")?;
    let mut rows = other.query([id])?;
    let key = name_key(path);
    while let Some(r) = rows.next()? {
        let there = name_key(&r.get::<_, String>(0)?);
        if Path::new(&key).starts_with(&there) || Path::new(&there).starts_with(&key) {
            return Err(CoreError::Invalid(
                "This folder overlaps a folder already in Docs. Choose a separate folder.".into(),
            ));
        }
        if name_key(name) == name_key(&r.get::<_, String>(1)?) {
            return Err(CoreError::Invalid(
                "Docs already has a folder with this name. Choose another folder.".into(),
            ));
        }
    }
    Ok(())
}

// Permission covered the teams that could see the project when the owner agreed.
pub(crate) fn new_team(tx: &Tx, project: Option<i64>, team: Option<i64>) -> Result<(), CoreError> {
    let changed = tx.conn.execute(
        "UPDATE docs_folders SET agents=0,revision=revision+1 WHERE agents AND
         (project_id=?1 OR project_id IN (SELECT id FROM projects WHERE team_id=?2
          UNION ALL SELECT project_id FROM project_teams WHERE team_id=?2))",
        (project, team),
    )?;
    if changed > 0 {
        // Undoing the team change shouldn't undo the notice or grant access again.
        let notice = Tx {
            ctx: &crate::store::SYSTEM,
            ..*tx
        };
        crate::asks::add_notice(
            &notice,
            "A team joined a project. Agent access to its Mac folders is off. To allow access again, open the folder settings in Docs.",
        )?;
    }
    Ok(())
}

pub(crate) fn can_restore(c: &Connection, id: i64) -> Result<(), CoreError> {
    let (path, name): (String, String) = c.query_row(
        "SELECT path,name FROM docs_folders WHERE id=?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    check_place(c, id, &path, &name)
}

impl Store {
    pub fn pick_docs_folder(
        &self,
        path: &Path,
        user: Option<&Path>,
    ) -> Result<DocsFolder, CoreError> {
        self.pick_docs_folder_for(path, user, None)
    }

    pub fn pick_docs_folder_for(
        &self,
        path: &Path,
        user: Option<&Path>,
        replace: Option<i64>,
    ) -> Result<DocsFolder, CoreError> {
        let data = self.dir().to_owned();
        let user = user.map(Path::to_owned);
        let chosen = path.to_owned();
        // A detached disk can stop answering even during the initial choice.
        let picked = crate::ask_disk(path, move || {
            let path = chosen;
            let unavailable = || {
                CoreError::Invalid(
                    "Can’t open this folder. Check its permissions and try again.".into(),
                )
            };
            let path = path.canonicalize().map_err(|_| unavailable())?;
            let info = path.metadata().map_err(|_| unavailable())?;
            let parent = path.parent();
            if parent.is_none_or(|p| {
                p == Path::new("/Volumes") || p.metadata().is_ok_and(|m| m.dev() != info.dev())
            }) {
                return Err(CoreError::Invalid(
                    "Choose a folder on the disk instead of the whole disk.".into(),
                ));
            }
            if home::is_inside(&path, &data) || home::is_inside(&data, &path) {
                return Err(CoreError::Invalid(
                    "Choose a folder separate from Nonlinear’s data.".into(),
                ));
            }
            if let Some(user) = user.as_deref() {
                if home::is_inside(user, &path) {
                    return Err(CoreError::Invalid(
                        "Choose a folder inside your home folder.".into(),
                    ));
                }
                if home::is_inside(&path, &user.join("Library"))
                    && !home::is_inside(&path, &user.join("Library/Mobile Documents"))
                    && !home::is_inside(&path, &user.join("Library/CloudStorage"))
                {
                    return Err(CoreError::Invalid(
                        "Choose a folder outside your Library.".into(),
                    ));
                }
            }
            let path = path
                .to_str()
                .filter(|p| is_readable_line(p))
                .ok_or_else(unavailable)?;
            let name = Path::new(path)
                .file_name()
                .and_then(|s| s.to_str())
                .ok_or_else(unavailable)?;
            let key = name_key(path);
            // Without their first "/": side by side in the finished program they would read like
            // the path of a folder on the Mac that built it, and `build-app.sh` looks for those.
            let at_the_top = |name: &str| Path::new("/").join(name_key(name));
            if ["private", "Volumes", "Users"]
                .iter()
                .any(|p| Path::new(&key) == at_the_top(p))
                || [
                    "System",
                    "Library",
                    "Applications",
                    "bin",
                    "sbin",
                    "usr",
                    "private/etc",
                    "private/var",
                    "dev",
                    "cores",
                    "opt",
                ]
                .iter()
                .any(|p| Path::new(&key).starts_with(at_the_top(p)))
                || Path::new(path)
                    .iter()
                    .any(|part| part.as_encoded_bytes().starts_with(b"."))
            {
                return Err(CoreError::Invalid(
                    "Choose a folder outside hidden and system folders.".into(),
                ));
            }
            let picked = DocsFolder {
                id: 0,
                name: name.into(),
                path: path.into(),
                project: None,
                agents: false,
                agent_write: false,
                write: false,
                hidden: false,
                revision: 0,
                identity: home::number(&info),
                volume: crate::code::volume(Path::new(path)),
            };
            picked.open().map_err(|_| unavailable())?;
            Ok::<_, CoreError>(picked)
        })
        .ok_or_else(|| {
            CoreError::Invalid("The disk isn’t responding. Reconnect it and try again.".into())
        })??;
        self.read(|c| check_place(c, replace.unwrap_or(0), &picked.path, &picked.name))?;
        Ok(picked)
    }

    pub fn docs_folders(&self, ctx: &Ctx) -> Result<Vec<DocsFolder>, CoreError> {
        let crew = match ctx.actor {
            Actor::Crew(id) => Some(id),
            Actor::Owner => None,
            _ => return Ok(vec![]),
        };
        self.read(|c| {
            let mut all = c.prepare(&format!(
                "SELECT id, name, path, project_id, agents, hidden, device, inode, volume, revision, write_allowed, agents=2
                 FROM docs_folders
                 WHERE trashed_at IS NULL AND (?1 OR agents)
                   AND (project_id IS NULL OR project_id IN ({}))
                 ORDER BY name",
                allowed_projects()
            ))?;
            let rows = all.query_map(params![crew.is_none(), crew], |r| {
                Ok(DocsFolder {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    path: r.get(2)?,
                    project: r.get(3)?,
                    agents: r.get(4)?,
                    agent_write: r.get(11)?,
                    hidden: r.get(5)?,
                    volume: r.get(8)?,
                    revision: r.get(9)?,
                    write: r.get(10)?,
                    identity: (r.get::<_, i64>(6)? as u64, r.get::<_, i64>(7)? as u64),
                })
            })?;
            Ok(rows.collect::<Result<_, _>>()?)
        })
    }

    pub fn add_docs_folder(
        &self,
        ctx: &Ctx,
        folder: &DocsFolder,
        project: Option<i64>,
        agents: bool,
        hidden: bool,
    ) -> Result<i64, CoreError> {
        let choice = (folder.id, &folder.path, project, agents, hidden);
        self.save_docs_folder(
            ctx,
            folder,
            DocsSettings {
                project,
                agents,
                hidden,
                ..Default::default()
            },
            false,
            &choice,
        )
    }

    pub fn save_docs_folder(
        &self,
        ctx: &Ctx,
        folder: &DocsFolder,
        settings: DocsSettings,
        replacing: bool,
        input: &impl Serialize,
    ) -> Result<i64, CoreError> {
        let DocsSettings {
            project,
            agents,
            agent_write,
            hidden,
            write,
        } = settings;
        if agent_write && !(agents && write) {
            return Err(CoreError::Invalid(
                "In Folder settings, choose Read and write for Nonlinear first.".into(),
            ));
        }
        // Existing grants are 0 or 1. Only an explicit grant stores 2.
        let access = i64::from(agents) + i64::from(agent_write);
        if (write && !folder.write)
            || (agent_write && !folder.agent_write)
            || replacing
            || folder.id == 0
            || folder.increases_access(project, agents, hidden)
        {
            let choice = folder.clone();
            if crate::ask_disk(Path::new(&folder.path), move || choice.open().is_ok()) != Some(true)
            {
                return Err(CoreError::Invalid(
                    "The folder is unavailable. Reconnect the disk or choose the folder again."
                        .into(),
                ));
            }
        }
        let adding = folder.id == 0;
        let call = if adding {
            "add_docs_folder"
        } else {
            "change_docs_folder"
        };
        self.write(ctx, call, input, |tx| {
            if ctx.actor != Actor::Owner {
                return Err(CoreError::Forbidden("Only the owner can change folders.".into()));
            }
            let c = tx.conn;
            if let Some(project) = project
                && !c.query_row(&format!("SELECT ?1 IN ({})", allowed_projects()),
                    params![project, None::<i64>], |r| r.get::<_, bool>(0))? {
                return Err(CoreError::Invalid("Choose a current project.".into()));
            }
            let (id, before) = if adding {
                check_place(c, 0, &folder.path, &folder.name)?;
                let (device, inode) = folder.identity;
                c.execute(
                    "INSERT INTO docs_folders(name,path,device,inode,project_id,agents,hidden,volume,write_allowed)
                     VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                    params![folder.name, folder.path, device as i64, inode as i64, project, access, hidden, folder.volume, write],
                )?;
                (c.last_insert_rowid(), Value::Null)
            } else {
                // The Mac asked about the previous access. A concurrent change needs a fresh decision.
                if replacing {
                    check_place(c, folder.id, &folder.path, &folder.name)?;
                }
                let (device, inode) = folder.identity;
                let changed = c.execute(
                    "UPDATE docs_folders SET project_id=?2, agents=?3, hidden=?4,
                     path=?5, device=?6, inode=?7, volume=?8, write_allowed=?11, revision=revision+1
                     WHERE id=?1 AND trashed_at IS NULL AND revision=?9 AND agents=?10",
                    params![folder.id, project, access, hidden, folder.path, device as i64,
                            inode as i64, folder.volume, folder.revision, i64::from(folder.agents) + i64::from(folder.agent_write), write],
                )?;
                if changed != 1 {
                    return Err(CoreError::Invalid("This folder changed. Open its settings again.".into()));
                }
                let before = json!({"docs_folder":folder.id,"project":folder.project,
                                    "agents":folder.agents,"hidden":folder.hidden});
                (folder.id, before)
            };
            let kind = if adding { "docs_folder.add" } else { "docs_folder.change" };
            tx.event(kind, None, before, json!({"docs_folder":id,"project":project,"agents":agents,"hidden":hidden}))?;
            if folder.write != write || folder.agent_write != agent_write {
                tx.event("docs_folder.permission", None,
                    json!({"docs_folder":id,"write":folder.write,"agent_write":folder.agent_write}),
                    json!({"docs_folder":id,"write":write,"agent_write":agent_write}))?;
            }
            Ok(id)
        })
    }
}
