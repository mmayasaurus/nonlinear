//! Crew, the keys they sign in with, and their sessions: one running agent
//! program in one folder.

use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};

use nonlinear_wire::{
    AiProgram, Place, SettingsOf, as_seen, is_hidden, is_readable_line, name_key, names_its_run,
    retired,
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::accounts;
use crate::claims::{self, Ending, awake_until, refresh};
use crate::clock::{ago, how_long};
use crate::crew_settings::{fits_account, fits_family, fits_portrait, fits_strengths, teams};
use crate::edit_events::Said;
use crate::error::about_path;
use crate::issues::{issue_name, no_hidden_words};
use crate::keys::{key_hash, new_key, same_hash};
use crate::left_out::is_in_the_crew_again;
use crate::owner_name::{not_the_owners, owner_name};
use crate::sizes::TEAMS;
use crate::store::{SYSTEM, newest_event};
use crate::teams::team_id;
use crate::things::Thing;
use crate::undo_rules::events_of_step;
use crate::{
    Actor, CoreError, Ctx, Field, Limits, Me, Ms, NewCrew, Role, Shift, Sign, StandDownCode, Store,
    Tx, What,
};

const KEY_PREFIX: &str = "nlc_";
pub(crate) const NAME_LIMIT: usize = 100;

/// What an agent says about itself when it starts.
#[derive(Debug, Clone, Serialize)]
pub struct SignOn {
    pub program: String,
    pub folder: PathBuf,
    pub worktree: Option<PathBuf>,
    /// The agent program's own name for this run.
    pub external_id: Option<String>,
    pub hooked: bool,
    pub wrapped: bool,
    /// End this crew member's session somewhere else, if there is one.
    pub take_over: bool,
}

/// How long after its conversation was cleared a run may come back under another
/// name. The program says both within a second. Longer than that, somebody else's
/// cleared conversation could pass for it.
const CLEARED: Ms = 2 * 60_000;

/// The run to go back to after a helper ended. Only a wrapper has an
/// inner name to go back to. A plain sign-on can leave run_before set.
pub(crate) const SHIFTS: &str =
    "(SELECT id, folder, worktree, started_at, iif(ended_at IS NULL, id, NULL) AS shift, program AS started,
    external_id, iif(program_heard IS NULL, NULL, program_run) AS active_program,
    coalesce(external_id, run_before) AS run,
    CASE WHEN program_heard IS NOT NULL THEN program_run
         WHEN wrapped AND external_id IS NOT NULL THEN run_before END AS program
    FROM sessions)";

/// A session that hasn't ended.
#[derive(Clone)]
pub(crate) struct Session {
    pub id: String,
    folder: String,
    worktree: Option<String>,
    /// The run's name: what `non run` called it, or else the agent program's own.
    pub external_id: Option<String>,
    /// If `non run` named it, the own name of the program that was last at work in it.
    /// A command can name it too.
    pub program_run: Option<String>,
    /// When that program last named itself in a command or a hook.
    /// Nothing once it has said that the program ended.
    pub program_heard: Option<Ms>,
    cleared_at: Option<Ms>,
    /// Where that was said from: the worktree, or the folder.
    cleared_in: Option<String>,
    /// Its run is over, and nobody works in it now. It only keeps its claims for the
    /// next run here.
    pub run_ended_at: Option<Ms>,
    /// The run that was at work in it until the start of another one took its place, by
    /// the name that its own hooks give. It waits for the place until it has it back.
    pub run_before: Option<String>,
    /// A companion of `non run` says that it runs, and will say when all of it is over.
    pub wrapped: bool,
    last_heard: Ms,
    expires_at: Ms,
    /// A file that changes where it is counts as a sign of life of it.
    watched: bool,
    /// Its agent is heard from wherever it is at work, so it has the shorter limit.
    seen: bool,
    /// Nobody signed on to it.
    pub by_itself: bool,
    /// It began when a command that named no run took over, and no run has taken it on
    /// since. Its program may have hooks, which name the run, and nothing else tells them
    /// that they are in the right place.
    pub took_over: bool,
    /// It holds an issue.
    has_claim: bool,
    /// Only a hook has said that its run is this agent's, and no command of its own has
    /// come since. Then: when it was last heard from before that, or 0 if that hook began
    /// it.
    pub run_by_hook: Option<Ms>,
}

/// Where a request comes from, as real paths, and which run it says it is.
#[derive(Debug, Clone)]
pub struct Spot {
    pub(crate) program: String,
    pub(crate) folder: String,
    pub(crate) worktree: Option<String>,
    pub(crate) run: Option<String>,
    /// The program's own name for a run that `non run` named.
    pub(crate) program_run: Option<String>,
    /// What the launcher or a hook says the program uses.
    settings: Option<SettingsOf>,
    /// Every command of the program that asks names its run. So a session without a
    /// name that somebody works in is never its own.
    names_its_run: bool,
}

impl Spot {
    /// Looks up where a place really is. This waits for the disk that the folder
    /// is on, which may never answer. So it comes before everything else, while
    /// nobody waits for whoever does it.
    pub fn look_up(from: &Place) -> Result<Spot, CoreError> {
        Ok(Spot {
            program: from.program.clone(),
            folder: real_path(&from.folder)?,
            worktree: from.worktree.as_deref().map(real_path).transpose()?,
            run: from.session.clone(),
            program_run: from.program_run.clone(),
            settings: from.settings.clone(),
            names_its_run: names_its_run(&from.program),
        })
    }

    /// A run by its name alone, for what is known of it without anybody asking from there.
    pub(crate) fn in_run(run: &str) -> Spot {
        Spot {
            program: String::new(),
            folder: String::new(),
            worktree: None,
            run: Some(run.into()),
            program_run: None,
            settings: None,
            names_its_run: false,
        }
    }

    /// The same without a look at the disk, for whoever says where it really is.
    pub(crate) fn as_said(from: &Place) -> Spot {
        let text = |path: &Path| path.to_string_lossy().into_owned();
        Spot {
            program: from.program.clone(),
            folder: text(&from.folder),
            worktree: from.worktree.as_deref().map(text),
            run: from.session.clone(),
            program_run: from.program_run.clone(),
            settings: None,
            names_its_run: names_its_run(&from.program),
        }
    }

    /// The worktree if there is one, otherwise the folder.
    pub(crate) fn path(&self) -> &Path {
        Path::new(self.worktree.as_ref().unwrap_or(&self.folder))
    }

    /// Whether that is the same place: the same worktree or, without git on
    /// both sides, this folder or one inside it. Inside only for the same run,
    /// or if neither has a name: a helper that doesn't say which run it is could
    /// be anywhere below, and would let go of what this one holds.
    pub(crate) fn is_here(&self, folder: &str, worktree: Option<&str>, same_run: bool) -> bool {
        let there = self.path();
        match worktree {
            Some(mine) => Path::new(mine) == there,
            None if self.worktree.is_some() || !same_run => Path::new(folder) == there,
            // Emptying the trash can have taken the name away.
            None => !folder.is_empty() && there.starts_with(folder),
        }
    }

    fn same_run(&self, run: Option<&str>) -> bool {
        self.run.is_some() && self.run.as_deref() == run
    }

    /// A command can leave out a name while a shift is live. Once it is
    /// over, there is nobody there to take on a different name.
    fn may_be_run(
        &self,
        run: Option<&str>,
        program: Option<&str>,
        live: Option<(&Session, Ms)>,
    ) -> bool {
        match (run, self.run.as_deref()) {
            (Some(_), Some(_)) => self.same_run(run) && !self.other_program(program),
            (Some(_), None) => live.is_some_and(|(session, now)| !session.past_limit(now)),
            (None, Some(_)) => live.is_some_and(|(session, _)| {
                let working = session.has_claim && session.run_ended_at.is_none();
                !(self.names_its_run && working)
            }),
            (None, None) => true,
        }
    }

    fn other_program(&self, program: Option<&str>) -> bool {
        matches!((program, self.program_run.as_deref()), (Some(a), Some(b)) if a != b)
    }

    /// The same test for a shift whose run and place are all that is left.
    pub(crate) fn was_at(&self, row: &rusqlite::Row) -> rusqlite::Result<bool> {
        let run: Option<String> = row.get("run")?;
        let program: Option<String> = row.get("program")?;
        if !self.may_be_run(run.as_deref(), program.as_deref(), None) {
            return Ok(false);
        }
        if run.is_some() {
            return Ok(true);
        }
        let folder: Option<String> = row.get("folder")?;
        let worktree: Option<String> = row.get("worktree")?;
        Ok(folder
            .as_deref()
            .or(worktree.as_deref())
            .is_some_and(|path| self.is_here(path, worktree.as_deref(), true)))
    }

    /// The wrapper can sign on before we know which program will work in it. Until then nobody
    /// can tell whether an earlier shift with a program was this one.
    pub(crate) fn awaits_its_program(&self, row: &rusqlite::Row) -> rusqlite::Result<bool> {
        Ok(self.program_run.is_none() && row.get::<_, Option<String>>("program")?.is_some())
    }

    /// The caller on shift now. A run waiting to come back hasn't taken its place yet.
    pub(crate) fn from_shift(row: &rusqlite::Row) -> rusqlite::Result<Self> {
        let program: String = row.get("started")?;
        Ok(Self {
            names_its_run: names_its_run(&program),
            program,
            folder: row.get("folder")?,
            worktree: row.get("worktree")?,
            run: row.get("external_id")?,
            program_run: row.get("active_program")?,
            settings: None,
        })
    }

    /// The name that the program's hooks give as its own: in a run that `non run` named
    /// the program's, otherwise the run's.
    pub(crate) fn own_run(&self) -> Option<&str> {
        self.program_run.as_deref().or(self.run.as_deref())
    }
}

impl Session {
    pub(crate) fn is_at(&self, spot: &Spot) -> bool {
        spot.is_here(
            &self.folder,
            self.worktree.as_deref(),
            self.external_id == spot.run,
        )
    }

    fn past_limit(&self, now: Ms) -> bool {
        now > self.expires_at
    }

    /// Whether this can be the run of the agent program that asks. Two names that
    /// differ show that it isn't. Past its limit, a run with a name has most
    /// likely ended, so one that gives no name is another run. One without a name that
    /// somebody works in was begun by a command that named no run. That is never a
    /// program whose commands always do: it is a helper of whoever works there, or a
    /// window beside it, and would take away what the other one has.
    pub(crate) fn may_be_run(&self, spot: &Spot, now: Ms) -> bool {
        spot.may_be_run(
            self.external_id.as_deref(),
            self.program(),
            Some((self, now)),
        )
    }

    /// Whether who asks is a program that was started inside the one that this
    /// session belongs to. It was handed down the name of the run, and only its own
    /// name tells it apart.
    pub(crate) fn is_around(&self, spot: &Spot) -> bool {
        self.external_id == spot.run && spot.other_program(self.program())
    }

    /// In a run that `non run` named, the program last heard from until it ends.
    pub(crate) fn program(&self) -> Option<&str> {
        self.program_heard.and(self.program_run.as_deref())
    }

    /// The name that the hooks of whoever is at work in it give as their own.
    pub(crate) fn own_run(&self) -> Option<&str> {
        self.program().or(self.external_id.as_deref())
    }

    /// Whether that program may have crashed: nothing was heard from it itself for so
    /// long. What the companion says and files that change don't count.
    pub(crate) fn program_is_silent(&self, now: Ms, limits: Limits) -> bool {
        self.program_heard
            .is_some_and(|at| now - at >= limits.quiet)
    }

    /// Whether the program that is at work in it counts as gone: nothing was heard from it
    /// itself for as long as the limit is that counts for it. Then it is taken for gone
    /// everywhere else too.
    pub(crate) fn program_is_gone(&self, now: Ms, limits: Limits) -> bool {
        let limit = limits.of(self.seen);
        self.program_heard.is_some_and(|at| now - at >= limit)
    }

    /// Whether its conversation was cleared just now, and nobody went on with it yet.
    pub(crate) fn was_cleared(&self, now: Ms) -> bool {
        self.cleared_at
            .is_some_and(|at| (-crate::clock::SMALL_CORRECTION..=CLEARED).contains(&(now - at)))
    }

    /// Whether a conversation that goes on there after it was cleared can be this one's.
    /// A program says both in the same place. That is where the session is, or where its
    /// agent has gone since: a session with hooks stays where it began.
    pub(crate) fn was_cleared_for(&self, spot: &Spot, now: Ms) -> bool {
        let said_there = self.cleared_in.as_deref().map(Path::new) == Some(spot.path());
        self.was_cleared(now) && (said_there || self.is_at(spot))
    }

    /// What to note when a hook says that a run is this session's which it didn't have: that
    /// only a hook has said so, and when its agent was last heard from before. If that is
    /// noted already, it stays, because no command of its own has come since.
    pub(crate) fn before_a_hook(&self) -> Ms {
        self.run_by_hook.unwrap_or(self.last_heard)
    }

    /// Whether this one keeps the same agent from working anywhere else. One
    /// that started by itself and holds no claim doesn't: its agent only said
    /// something, and may have been closed since. `claims::ON_SHIFT` asks the
    /// same for everybody else.
    fn keeps_others_out(&self) -> bool {
        !self.by_itself || self.has_claim
    }
}

impl Store {
    /// Adds a crew member and gives back its id and its key. The key is shown
    /// this once: only its hash is kept. Repeating the request replaces the
    /// key, because a reply that was saved could not have held it.
    pub fn add_crew(&self, ctx: &Ctx, new: NewCrew) -> Result<(i64, String), CoreError> {
        // Checked here because a repeated request never reaches the change.
        owner(ctx)?;
        let name = clean_name(&new.name)?;
        fits(&new)?;
        let teams = teams_once(&new.teams)?;
        let key = new_key(KEY_PREFIX)?;
        let hash = key_hash(&key);
        let mut added = false;
        let id = self.write(ctx, "add_crew", &new, |tx| {
            added = true;
            insert_crew(tx, &name, &new, &teams, &hash)
        })?;
        if !added {
            self.replace_keys(ctx, &[(id, hash)])?;
        }
        Ok((id, key))
    }

    pub fn rename_crew(&self, ctx: &Ctx, id: i64, name: &str) -> Result<Vec<i64>, CoreError> {
        owner(ctx)?;
        let asked = name;
        let name = clean_name(name)?;
        self.write(ctx, "rename_crew", &(id, asked), |tx| {
            // As an edit does, so that it can be taken back.
            Thing::find(tx.conn, &What::Crew(id))?;
            let since = newest_event(tx.conn)?;
            set_name(tx, id, &name)?;
            events_of_step(tx.conn, since)
        })
    }

    /// Refuses whoever isn't in the crew any more. A key is looked at when a request comes in,
    /// and what it asks for may have to wait after that.
    pub fn still_here(&self, actor: Actor) -> Result<(), CoreError> {
        self.read(|conn| still_here(conn, actor))
    }

    /// A run knows the number even if the owner renamed the member before retirement.
    pub fn retired_name(&self, name: &str, crew: Option<i64>) -> Result<Option<String>, CoreError> {
        self.read(|conn| {
            if let Some(id) = crew {
                let sql = "SELECT name FROM crew WHERE id = ?1 AND trashed_at IS NOT NULL";
                return Ok(conn.query_row(sql, [id], |r| r.get(0)).optional()?);
            }
            let sql = "SELECT name FROM crew WHERE name_key = ?1 AND trashed_at IS NOT NULL";
            Ok(conn
                .query_row(sql, [name_key(name)], |r| r.get(0))
                .optional()?)
        })
    }

    /// Whose key this is, if it still works. Every key that does is looked at, so
    /// the time this takes says nothing about any of them.
    pub fn crew_for_key(&self, key: &str) -> Result<Option<i64>, CoreError> {
        self.matching_key(
            key,
            "SELECT crew.id, crew_keys.hash FROM crew_keys
             JOIN crew ON crew.id = crew_keys.crew_id
             WHERE crew_keys.revoked_at IS NULL AND crew.trashed_at IS NULL",
        )
    }

    /// A revoked key never stands for the agent, even after they come back.
    /// Its number only lets the companion report on a program started with that key.
    pub fn companion_for_key(&self, key: &str) -> Result<Option<i64>, CoreError> {
        self.matching_key(
            key,
            "SELECT k.id, k.hash FROM crew_keys k
             WHERE k.revoked_at IS NOT NULL
             AND k.id IN (SELECT companion_key FROM sessions WHERE companion_heard IS NOT NULL)",
        )
    }

    fn matching_key(&self, key: &str, sql: &str) -> Result<Option<i64>, CoreError> {
        let hash = key_hash(key);
        self.read_keys(|conn| {
            let mut statement = conn.prepare(sql)?;
            let mut rows = statement.query([])?;
            let mut whose = None;
            while let Some(row) = rows.next()? {
                if same_hash(&row.get::<_, Vec<u8>>(1)?, &hash) {
                    whose = Some(row.get(0)?);
                }
            }
            Ok(whose)
        })
    }

    /// Gives each of these crew members a new key in place of the ones it had: all of
    /// them, or none. This is for the server, which keeps the file that agents read
    /// their keys from. Each key is shown this once, with whose it is.
    pub fn issue_keys(&self, ids: &[i64]) -> Result<Vec<(i64, String)>, CoreError> {
        let keys = ids.iter().map(|id| Ok((*id, new_key(KEY_PREFIX)?)));
        let keys: Vec<_> = keys.collect::<Result<_, CoreError>>()?;
        let hashes: Vec<_> = keys.iter().map(|(id, key)| (*id, key_hash(key))).collect();
        self.replace_keys(&SYSTEM, &hashes)?;
        Ok(keys)
    }

    /// The crew that isn't in the trash: each one's id, and its name in the form
    /// that names are compared in.
    pub fn crew_keys_by_name(&self) -> Result<Vec<(i64, String)>, CoreError> {
        self.read(|conn| {
            let mut statement =
                conn.prepare("SELECT id, name_key FROM crew WHERE trashed_at IS NULL ORDER BY id")?;
            let names = statement
                .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<Result<_, _>>()?;
            Ok(names)
        })
    }

    /// The highest crew number ever given out in this database (including retired crew and
    /// numbers carried above a restore).
    pub fn highest_crew_id(&self) -> Result<i64, CoreError> {
        self.read(|conn| {
            let max_row: i64 =
                conn.query_row("SELECT coalesce(max(id), 0) FROM crew", [], |r| r.get(0))?;
            let seq: i64 = conn
                .query_row(
                    "SELECT seq FROM sqlite_sequence WHERE name = 'crew'",
                    [],
                    |r| r.get(0),
                )
                .optional()?
                .unwrap_or(0);
            Ok(max_row.max(seq))
        })
    }

    /// Who is asking, as they are known here.
    pub fn whoami(&self, ctx: &Ctx) -> Result<Me, CoreError> {
        let nobody = |role| Me {
            role,
            crew: None,
            name: None,
            family: None,
            teams: Vec::new(),
            teams_in_trash: Vec::new(),
            session: None,
            owner_name: None,
        };
        // Everybody hears what the owner is called.
        let nobody = |role| {
            self.read(|conn| {
                Ok(Me {
                    owner_name: owner_name(conn)?,
                    ..nobody(role)
                })
            })
        };
        let id = match ctx.actor {
            Actor::Crew(id) => id,
            Actor::Owner | Actor::System => return nobody(Role::Owner),
            Actor::ReadOnly => return nobody(Role::ReadOnly),
        };
        self.read(|conn| {
            let (name, family) =
                conn.query_row("SELECT name, family FROM crew WHERE id = ?1", [id], |r| {
                    Ok((r.get(0)?, r.get(1)?))
                })?;
            let session = conn
                .query_row(
                    "SELECT id, program, folder, worktree, started_at FROM sessions
                     WHERE id = ?1 AND crew_id = ?2 AND ended_at IS NULL",
                    params![ctx.session, id],
                    |r| {
                        Ok(Shift {
                            id: r.get(0)?,
                            program: r.get(1)?,
                            folder: r.get::<_, String>(2)?.into(),
                            worktree: r.get::<_, Option<String>>(3)?.map(Into::into),
                            since: r.get(4)?,
                        })
                    },
                )
                .optional()?;
            Ok(Me {
                role: Role::Crew,
                crew: Some(id),
                name: Some(name),
                family: Some(family),
                teams: teams(conn, id, false)?,
                teams_in_trash: teams(conn, id, true)?,
                session,
                owner_name: owner_name(conn)?,
            })
        })
    }

    /// Starts a session and gives back its id. One that is already in this place
    /// carries on, and one of this very run does so too and moves here, unless
    /// somebody else has a claim here. A
    /// session is one run of an agent program, and a crew member has one at a
    /// time. A second run is refused, in the same place too, or two of them
    /// would share their claims. Only a session that started by itself and holds
    /// no claim makes way.
    pub fn sign_on_at(&self, ctx: &Ctx, on: &SignOn, at: &Spot) -> Result<String, CoreError> {
        self.on_shift(ctx, on, at, false)
    }

    /// Starts a session for a crew member that asks for a change and hasn't
    /// signed on. It ends with its last claim, unless the agent signs on in the
    /// meantime. One that is open in this place is given back as it is, and one
    /// anywhere else is never taken over, but may make way.
    pub fn start_session_at(&self, crew: i64, on: SignOn, at: &Spot) -> Result<String, CoreError> {
        let ctx = Ctx {
            actor: Actor::Crew(crew),
            session: None,
            request_id: None,
        };
        let on = SignOn {
            take_over: false,
            ..on
        };
        self.on_shift(&ctx, &on, at, true)
    }

    fn on_shift(
        &self,
        ctx: &Ctx,
        on: &SignOn,
        at: &Spot,
        by_itself: bool,
    ) -> Result<String, CoreError> {
        let crew = crew_member(ctx)?;
        // From no session, or signing on here would be a sign of life for one
        // that is somewhere else.
        let ctx = Ctx {
            session: None,
            ..ctx.clone()
        };
        self.write(&ctx, "sign_on", &(on, &at.settings), |tx| {
            let session = come_on_shift(tx, crew, on, at, by_itself)?;
            if on.wrapped {
                let account = match &at.settings {
                    Some(SettingsOf::Folder(folder)) => {
                        let account = accounts::key_for_folder(tx.conn, folder)?.flatten();
                        let gone = "That account is no longer listed. Try again.";
                        Some(account.ok_or_else(|| CoreError::AccountFolderGone(gone.into()))?)
                    }
                    // A script may not tell us which program it runs.
                    Some(SettingsOf::Usual) | None => AiProgram::from_command(&on.program)
                        .map(|program| program.word().to_owned()),
                };
                // A new key can have the same date as the one it replaced.
                tx.conn.execute(
                    "UPDATE sessions SET companion_key = (
                         SELECT id FROM crew_keys WHERE crew_id = ?1 AND revoked_at IS NULL
                     ), account = iif(?3 OR account IS NULL, ?4, account) WHERE id = ?2",
                    params![
                        crew,
                        session,
                        at.settings.is_some() && account.is_some(),
                        account
                    ],
                )?;
            }
            crate::runs::tie(tx, &session, at, Sign::Command)?;
            Ok(session)
        })
    }

    /// The session this crew member has open for a request: the one of its run,
    /// wherever that is, or else the one where it comes from. A request from
    /// another run is refused, or it would count as the first one's. If the
    /// session keeps nobody out, there is just none for it. A session that
    /// doesn't know its run yet takes this one, unless that shows that it is
    /// somebody else's.
    pub fn session_for(&self, crew: i64, from: &Spot) -> Result<Option<String>, CoreError> {
        let run = from.run.as_deref();
        let Some(session) = self.find_session(crew, from)? else {
            return Ok(None);
        };
        // Only a command that names the program says it is still there. It may
        // have ended or given way to another program since we looked.
        if from.program_run.is_some() && session.program() == from.program_run.as_deref() {
            self.without_history(|tx| {
                tx.conn.execute(
                    "UPDATE sessions SET program_heard = ?1 WHERE id = ?2 AND ended_at IS NULL
                     AND external_id = ?3 AND program_run = ?4 AND program_heard IS NOT NULL",
                    params![tx.now, session.id, run, from.program_run],
                )?;
                Ok(())
            })?;
        }
        // A script can sign on before its program names itself. After a program
        // ends, a different one can name itself in the same way.
        let names_program = |s: &Session| {
            run.is_some() && from.program_run.is_some() && s.program_run != from.program_run
        };
        if (session.external_id.is_some() && !names_program(&session))
            || (run.is_none() && session.run_ended_at.is_none())
        {
            return Ok(Some(session.id));
        }
        // From no session: it may turn out to be another run's request, which is
        // no sign of life for this one.
        let ctx = Ctx {
            actor: Actor::Crew(crew),
            session: None,
            request_id: None,
        };
        self.write(&ctx, "session_run", &run, |tx| {
            // Looked up again: two runs may be asking for it at once.
            let sessions = live_sessions(tx.conn, crew)?;
            let Some(session) = belongs_to(&sessions, from) else {
                return Ok(None);
            };
            if !session.may_be_run(from, tx.now) {
                if !session.keeps_others_out() {
                    return Ok(None);
                }
                return another_run(tx.conn, crew, tx.now, tx.limits, session, from);
            }
            // An ended run can still leave notes. Do not tie a new run to its shift.
            if tx.work_stopped() {
                return Ok(Some(session.id.clone()));
            }
            if session.external_id.is_some() {
                if !names_program(session) {
                    return Ok(Some(session.id.clone()));
                }
                let after = json!({ "session": session.id, "run": from.program_run });
                tx.event("session.run", None, Value::Null, after)?;
            } else {
                is_on_its_account(tx, crew, session, from, None, false)?;
                take_run(tx, session, run)?;
            }
            shares_its_run(tx, crew, from)?;
            crate::runs::tie(tx, &session.id, from, Sign::Command)?;
            Ok(Some(session.id.clone()))
        })
    }

    /// The same, for a request that only looks while nothing can be saved. It
    /// notes nothing, so it settles nothing either: the next run that asks may
    /// get the session too.
    pub fn session_to_look(&self, crew: i64, from: &Spot) -> Result<Option<String>, CoreError> {
        let found = self.find_session(crew, from)?;
        Ok(found.map(|session| session.id))
    }

    /// The session here whose run has ended, for a request that only looks and names no
    /// run. Somebody typed that by hand, or a program did whose commands never say. It is
    /// nobody that is known, and to look takes nothing. So it gets to see what is there,
    /// and the session stays as it is: it keeps waiting for the next run, nobody is on
    /// shift by it, and whoever starts here next is not kept out.
    pub fn left_by_a_run(&self, crew: i64, from: &Spot) -> Result<Option<String>, CoreError> {
        if from.run.is_some() {
            return Ok(None);
        }
        let waits = |session: &Session| {
            session.external_id.is_none() && session.run_ended_at.is_some() && session.is_at(from)
        };
        let sessions = self.read(|conn| live_sessions(conn, crew))?;
        Ok(sessions.into_iter().find(waits).map(|session| session.id))
    }

    /// Notes that a command came from a place where this crew member has no session. The
    /// commands of some programs name no run, so it can be the agent of the session that
    /// is somewhere else, and a file that changed there may be the last that is seen of it.
    /// It can as well be another program with the same name. So it is no sign of life, and
    /// moves nothing: the longer limit counts from the last sign.
    pub fn asked_elsewhere(&self, crew: i64, from: &Spot) -> Result<(), CoreError> {
        let limits = self.limits();
        let may_be_its = |conn: &Connection, now: Ms| -> Result<Vec<String>, CoreError> {
            let sessions = live_sessions(conn, crew)?.into_iter();
            let its = sessions.filter(|session| {
                let has_less = session.expires_at < session.last_heard + limits.unseen;
                has_less && !session.seen && !session.is_at(from) && session.may_be_run(from, now)
            });
            Ok(its.map(|session| session.id).collect())
        };
        // Most of the time there is none, or it has that long already.
        let found = self.read(|conn| may_be_its(conn, awake_until(conn, self.now(), limits)?))?;
        if found.is_empty() {
            return Ok(());
        }
        self.without_history(|tx| {
            for session in may_be_its(tx.conn, tx.now)? {
                claims::lengthen(tx, &session)?;
            }
            Ok(())
        })
    }

    /// The session that a request goes to, if it may be its run.
    fn find_session(&self, crew: i64, spot: &Spot) -> Result<Option<Session>, CoreError> {
        self.read(|conn| session_for_command(conn, crew, spot, (self.now(), self.limits())))
    }

    /// Ends the session the request comes from, and its claims. Without one the
    /// agent is most likely off shift already, which is all that was asked for.
    /// If it is on shift somewhere else, this is refused, or it would go and
    /// leave what it holds behind. The session isn't part of the request, so
    /// repeating it never ends a later one.
    pub fn sign_off(&self, ctx: &Ctx) -> Result<(), CoreError> {
        let crew = crew_member(ctx)?;
        self.write(ctx, "sign_off", &(), |tx| {
            let Some(session) = ctx.session.as_deref() else {
                let sessions = live_sessions(tx.conn, crew)?;
                return match in_the_way(tx, &sessions)?.first() {
                    Some(session) => still_on_shift(tx, crew, session),
                    None => Ok(()),
                };
            };
            let (holder, ended): (i64, bool) = tx
                .conn
                .query_row(
                    "SELECT crew_id, ended_at IS NOT NULL FROM sessions WHERE id = ?1",
                    [session],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?
                .ok_or_else(|| CoreError::NotFound("There's no such session.".into()))?;
            if holder != crew {
                return Err(CoreError::Forbidden(
                    "That session belongs to another crew member.".into(),
                ));
            }
            if !ended {
                end(tx, session, "session.end", Ending::SignedOff)?;
            }
            Ok(())
        })
    }

    /// Revokes the keys that these crew members have and gives each the one with this
    /// hash, all in one change.
    fn replace_keys(&self, ctx: &Ctx, new: &[(i64, Vec<u8>)]) -> Result<(), CoreError> {
        // Not even the housekeeping is saved for nothing.
        if new.is_empty() {
            return Ok(());
        }
        // A change of its own: under the same request id it wouldn't run.
        let request = ctx.request_id.map(|id| id.to_string());
        let ctx = Ctx {
            request_id: None,
            ..ctx.clone()
        };
        let ids: Vec<_> = new.iter().map(|(id, _)| id).collect();
        self.write(&ctx, "replace_keys", &ids, |tx| {
            for (id, hash) in new {
                let there: bool = tx.conn.query_row(
                    "SELECT EXISTS(SELECT 1 FROM crew WHERE id = ?1 AND trashed_at IS NULL)",
                    [id],
                    |r| r.get(0),
                )?;
                if !there {
                    return Err(CoreError::NotFound("There's no such crew member.".into()));
                }
                tx.conn.execute(
                    "UPDATE crew_keys SET revoked_at = ?1
                     WHERE crew_id = ?2 AND revoked_at IS NULL",
                    params![tx.now, id],
                )?;
                insert_key(tx, *id, hash)?;
                tx.event(
                    "crew.key",
                    None,
                    Value::Null,
                    json!({ "crew": id, "request": request }),
                )?;
            }
            Ok(())
        })
    }
}

fn owner(ctx: &Ctx) -> Result<(), CoreError> {
    match ctx.actor {
        Actor::Owner => Ok(()),
        _ => Err(CoreError::Forbidden(
            "Only the owner can add or rename crew members.".into(),
        )),
    }
}

/// Which crew member is asking.
pub(crate) fn crew_member(ctx: &Ctx) -> Result<i64, CoreError> {
    match ctx.actor {
        Actor::Crew(id) => Ok(id),
        _ => Err(CoreError::Forbidden(
            "Only a crew member can sign on or off, and only for itself.".into(),
        )),
    }
}

/// A crew member's name as it will be stored.
pub(crate) fn clean_name(name: &str) -> Result<String, CoreError> {
    let name = readable_name(name)?;
    // So that nobody can pass for the owner or for Nonlinear itself.
    if ["owner", "the owner", "system"]
        .map(name_key)
        .contains(&name_key(&name))
        || name_key(&name).ends_with(&name_key("(from outside)"))
    {
        return Err(CoreError::Invalid(format!(
            "The name \"{name}\" is reserved. Choose another."
        )));
    }
    Ok(name)
}

/// A name as it will be stored, checked for what every name needs: something to
/// read, a sensible length and nothing hidden.
pub(crate) fn readable_name(name: &str) -> Result<String, CoreError> {
    let name = name.trim();
    let refuse = |why: &str| Err(CoreError::Invalid(why.into()));
    // Nothing to read, whether or not there are characters in it.
    if name_key(name).is_empty() {
        return refuse("A name can't be empty.");
    }
    if name.chars().count() > NAME_LIMIT {
        return refuse("Use up to 100 characters for the name.");
    }
    // The last two are line breaks that don't count as control characters.
    if name
        .chars()
        .any(|c| c.is_control() || c == '\u{2028}' || c == '\u{2029}')
    {
        return refuse(
            "A name can't contain line breaks, tabs or other hidden control characters.",
        );
    }
    if name.chars().any(is_hidden) {
        return refuse("A name can't contain invisible characters, such as a zero-width space.");
    }
    no_hidden_words(name, "A name")?;
    Ok(name.into())
}

/// Gives a crew member this name, unless it has it already.
pub(crate) fn set_name(tx: &Tx, id: i64, name: &str) -> Result<(), CoreError> {
    let old: String = tx
        .conn
        .query_row("SELECT name FROM crew WHERE id = ?1", [id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| CoreError::NotFound("There's no such crew member.".into()))?;
    if old == name {
        return Ok(());
    }
    let key = free_name_key(tx.conn, name, Some(id))?;
    tx.conn.execute(
        "UPDATE crew SET name = ?1, name_key = ?2 WHERE id = ?3",
        params![name, key, id],
    )?;
    is_in_the_crew_again(tx, &key)?;
    Said::of("crew", id)
        .field(Field::Name, json!(old), json!(name))
        .save(tx, "crew.rename")
}

/// The form names are compared in, refused if someone else has it. Those who are
/// retired keep their names.
fn free_name_key(conn: &Connection, name: &str, own: Option<i64>) -> Result<String, CoreError> {
    not_the_owners(conn, name)?;
    let key = name_key(name);
    let holder: Option<(i64, String, bool)> = conn
        .query_row(
            "SELECT id, name, trashed_at IS NOT NULL FROM crew WHERE name_key = ?1",
            [&key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    match holder {
        Some((id, held, trashed)) if Some(id) != own => {
            let mut message = format!("The name \"{name}\" is already used by \"{held}\"");
            message.push_str(if trashed { ", who is retired." } else { "." });
            // Unless capitals play no part in why they are the same.
            if as_seen(&held) != as_seen(name) {
                message.push_str(" Names are case-insensitive.");
            }
            Err(CoreError::Invalid(message))
        }
        _ => Ok(key),
    }
}

/// Refuses a crew member with a text that is too long.
fn fits(new: &NewCrew) -> Result<(), CoreError> {
    fits_family(&new.family)?;
    fits_account(new.account_label.as_deref())?;
    fits_portrait(new.portrait.as_deref())?;
    fits_strengths(&new.strengths)
}

/// The prefixes of teams as they were given, each once. Capitals make no
/// difference, as when a team is looked up.
pub(crate) fn teams_once(given: &[String]) -> Result<Vec<&str>, CoreError> {
    let mut seen = HashSet::new();
    let mut teams: Vec<&str> = given.iter().map(String::as_str).collect();
    teams.retain(|team| seen.insert(team.to_ascii_lowercase()));
    if teams.len() > TEAMS {
        return Err(CoreError::Invalid(format!(
            "Choose up to {TEAMS} teams for a crew member. Leave the list empty to allow work on \
             every team."
        )));
    }
    Ok(teams)
}

fn insert_crew(
    tx: &Tx,
    name: &str,
    new: &NewCrew,
    teams: &[&str],
    hash: &[u8],
) -> Result<i64, CoreError> {
    let name_key = free_name_key(tx.conn, name, None)?;
    let account = accounts::as_listed(tx.conn, new.account_label.as_deref())?;
    tx.conn.execute(
        "INSERT INTO crew(name, name_key, family, portrait, strengths, account_label)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            name,
            name_key,
            new.family,
            new.portrait,
            new.strengths,
            account
        ],
    )?;
    let id = tx.conn.last_insert_rowid();
    // Whoever had this name and was left out when Nonlinear went back to a backup.
    is_in_the_crew_again(tx, &name_key)?;
    for prefix in teams {
        let team = team_id(tx.conn, prefix)?;
        tx.conn.execute(
            "INSERT INTO crew_teams(crew_id, team_id) VALUES(?1, ?2)",
            [id, team],
        )?;
    }
    insert_key(tx, id, hash)?;
    tx.event(
        "crew.add",
        None,
        Value::Null,
        json!({ "crew": id, "name": name, "family": new.family, "teams": teams }),
    )?;
    Ok(id)
}

fn insert_key(tx: &Tx, crew: i64, hash: &[u8]) -> Result<(), CoreError> {
    tx.conn.execute(
        "INSERT INTO crew_keys(crew_id, hash, created_at) VALUES(?1, ?2, ?3)",
        params![crew, hash, tx.now],
    )?;
    Ok(())
}

/// A path as it is compared and stored: its real location, so that a link and
/// what it points to are one place. Where the end of it doesn't exist, the real
/// location of the part that does, with the rest added back. One that hides
/// something is refused. A link with a plain name can lead there too, so only the
/// real location shows that.
fn real_path(path: &Path) -> Result<String, CoreError> {
    let refused = |why| CoreError::Invalid(about_path(why, path));
    let readable = |path: String| match is_readable_line(&path) {
        true => Ok(path),
        false => Err(CoreError::Invalid(
            "The real name of that folder, or of one above it, has line breaks or invisible \
             characters in it. Give it a plain name, or use another folder."
                .into(),
        )),
    };
    if path.to_str().is_none() {
        return Err(not_text(path));
    }
    if !path.is_absolute() {
        return Err(refused("Enter the full path, starting with \"/\"."));
    }
    let unreadable = || {
        refused(
            "Nonlinear can't look at the folder below. Check that it can be opened, and the \
             folders above it, then try again.",
        )
    };
    // The path itself comes first, then each folder above it.
    for above in path.ancestors() {
        let mut real = match fs::canonicalize(above) {
            Ok(real) => real,
            Err(error) if error.kind() == ErrorKind::NotFound => continue,
            Err(_) => return Err(unreadable()),
        };
        let missing = path.strip_prefix(above).map_err(|_| unreadable())?;
        for part in missing.components() {
            if part == Component::ParentDir {
                return Err(refused(
                    "This path has \"..\" after a folder that doesn't exist. Give the path \
                     without it.",
                ));
            }
            real.push(part);
        }
        let real = real.into_os_string().into_string();
        return real.map_err(|_| not_text(path)).and_then(readable);
    }
    Err(unreadable())
}

pub(crate) fn not_text(path: &Path) -> CoreError {
    CoreError::Invalid(about_path(
        "The path below has a name Nonlinear can't read as text. Use another folder.",
        path,
    ))
}

pub(crate) fn live_sessions(conn: &Connection, crew: i64) -> Result<Vec<Session>, CoreError> {
    let mut statement = conn.prepare(&format!(
        "SELECT id, folder, worktree, external_id, last_heard, expires_at, by_itself,
             program_run, cleared_at, run_ended_at, program_heard, wrapped, watched, {},
             cleared_in, EXISTS(SELECT 1 FROM claims
                 WHERE claims.session_id = sessions.id AND claims.ended_at IS NULL), run_before,
             took_over, run_by_hook
         FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL",
        claims::SEEN
    ))?;
    let sessions = statement
        .query_map([crew], |r| {
            Ok(Session {
                id: r.get(0)?,
                folder: r.get(1)?,
                worktree: r.get(2)?,
                external_id: r.get(3)?,
                last_heard: r.get(4)?,
                expires_at: r.get(5)?,
                by_itself: r.get(6)?,
                program_run: r.get(7)?,
                cleared_at: r.get(8)?,
                run_ended_at: r.get(9)?,
                program_heard: r.get(10)?,
                wrapped: r.get(11)?,
                watched: r.get(12)?,
                seen: r.get(13)?,
                cleared_in: r.get(14)?,
                has_claim: r.get(15)?,
                run_before: r.get(16)?,
                took_over: r.get(17)?,
                run_by_hook: r.get(18)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(sessions)
}

/// Ends those of a crew member's sessions that keep it from nothing, and gives
/// back the others.
fn in_the_way<'a>(tx: &Tx, sessions: &'a [Session]) -> Result<Vec<&'a Session>, CoreError> {
    let mut left = Vec::new();
    for session in sessions {
        if session.past_limit(tx.now) {
            end(tx, &session.id, "session.lapse", Ending::Lapsed)?;
        } else if session.keeps_others_out() {
            left.push(session);
        } else {
            end(tx, &session.id, "session.end", Ending::SignedOff)?;
        }
    }
    Ok(left)
}

/// Commands, notices and their confirmations all ask in their own snapshot.
pub(crate) fn session_for_command(
    conn: &Connection,
    crew: i64,
    spot: &Spot,
    (now, limits): (Ms, Limits),
) -> Result<Option<Session>, CoreError> {
    let sessions = live_sessions(conn, crew)?;
    let Some(session) = belongs_to(&sessions, spot) else {
        return Ok(None);
    };
    // Time the computer slept doesn't count, as when signing on.
    let now = awake_until(conn, now, limits)?;
    if session.may_be_run(spot, now) {
        return Ok(Some(session.clone()));
    }
    if session.past_limit(now) || !session.keeps_others_out() {
        return Ok(None);
    }
    another_run(conn, crew, now, limits, session, spot)
}

/// The session that a request goes to. The same run is the same session, also
/// when the agent has changed its folder in the middle of its work. Otherwise
/// the place decides, and whether it may be that run is still to be seen.
fn belongs_to<'a>(sessions: &'a [Session], spot: &Spot) -> Option<&'a Session> {
    let same_run = |s: &&Session| spot.same_run(s.external_id.as_deref());
    let here = || sessions.iter().find(|s| s.is_at(spot));
    sessions.iter().find(same_run).or_else(here)
}

/// Whether this crew member is on shift where a request comes from, and that can be the run that
/// asks. Also if its conversation was cleared a moment ago and goes on there, or if it waits to get
/// its place back. If its run is over, it isn't, and neither is it by a single command that was
/// given its name. A shift that somebody began by name and without a run is there for whoever
/// comes next: nobody can tell whether that is the same one, and to ask would throw out whoever
/// it is. This notes nothing.
pub(crate) fn is_on_shift_at(
    conn: &Connection,
    crew: i64,
    spot: &Spot,
    now: Ms,
) -> Result<bool, CoreError> {
    let sessions = live_sessions(conn, crew)?;
    let is_at_work = |its: &Session| its.run_ended_at.is_none() && its.keeps_others_out();
    let its = belongs_to(&sessions, spot);
    if its.is_some_and(|its| is_at_work(its) && its.may_be_run(spot, now)) {
        return Ok(true);
    }
    let goes_on = |its: &Session| is_at_work(its) && its.was_cleared_for(spot, now);
    let waits =
        |its: &Session| its.run_before.is_some() && its.run_before.as_deref() == spot.own_run();
    Ok(sessions.iter().any(|its| goes_on(its) || waits(its)))
}

/// Goes on with the session that is here, or starts one if nothing is in the way.
pub(crate) fn come_on_shift(
    tx: &Tx,
    crew: i64,
    on: &SignOn,
    at: &Spot,
    by_itself: bool,
) -> Result<String, CoreError> {
    if tx.work_stopped() {
        return Err(crate::stop_all::held());
    }
    let name: String = tx
        .conn
        .query_row("SELECT name FROM crew WHERE id = ?1", [crew], |r| r.get(0))?;
    let sessions = live_sessions(tx.conn, crew)?;
    // Whoever takes over without a name can't be the run that has one. It would go
    // on in that one's place, and that one would share its claims.
    let takes_from =
        |session: &Session| on.take_over && at.run.is_none() && session.external_id.is_some();
    let goes_on = |session: &&Session| session.may_be_run(at, tx.now) && !takes_from(session);
    // A hook reads the same settings as its program, so it knows better than the crew's list.
    let named = if on.hooked {
        let usual = || AiProgram::from_command(&on.program).map(|p| p.word().to_owned());
        match &at.settings {
            Some(SettingsOf::Folder(folder)) => {
                accounts::key_for_folder(tx.conn, folder)?.or_else(|| usual().map(Some))
            }
            Some(SettingsOf::Usual) => usual().map(Some),
            None => None,
        }
    } else {
        None
    };
    if let Some(session) = belongs_to(&sessions, at).filter(goes_on) {
        let same_run = session.external_id.is_some();
        if !same_run {
            is_on_its_account(tx, crew, session, at, named, on.wrapped)?;
        }
        if by_itself {
            take_run(tx, session, at.run.as_deref())?;
        } else {
            resume(tx, session, on, at, same_run)?;
        }
        if !on.hooked {
            claims::its_own_command(tx, &session.id)?;
            shares_its_run(tx, crew, at)?;
        }
        if !by_itself {
            crate::next_for::hand_over(tx, crew, &session.id)?;
        }
        return Ok(session.id.clone());
    }
    for session in in_the_way(tx, &sessions)? {
        if !on.take_over {
            let when = (tx.now, tx.limits);
            return Err(name_in_use(tx.conn, when, &name, session, at));
        }
        end(tx, &session.id, "session.take_over", Ending::TakenOver)?;
    }
    let account = account_of_run(tx, crew, at.run.as_deref(), named)?;
    let id = start(tx, crew, on, at, by_itself, account)?;
    // A hook doesn't know better than whoever is there. It was asked whose run this is.
    if !on.hooked {
        shares_its_run(tx, crew, at)?;
    }
    // Whoever only said something may be gone again. It sees what waits for it with `next`.
    if !by_itself {
        crate::next_for::hand_over(tx, crew, &id)?;
    }
    Ok(id)
}

/// A command of somebody says that it comes from a run in which another agent has a shift
/// too. Who is in the run by a command of their own is there for good: a helper with a name
/// of its own in the conversation of whoever started it, or one conversation under two
/// names. From then on a hook of that run can't tell which of the two it is for, and counts
/// for nobody. So the other one isn't heard as an agent with hooks any more, and gets the
/// time of one without.
///
/// But if only a hook has said that the run is the other one's, that went by the name of a
/// folder, and this command knows better: the run is taken away from that shift. It goes on
/// without the run, with the time of an agent without hooks from when it was last really
/// heard. If that hook began it and it holds nothing, nothing is left to go on for, and it
/// ends. The run is taken away from it all the same: its agent never was in there. So it is from
/// such a shift that has ended before, in whatever way.
///
/// In a run that `non run` named, the program's own name still tells two apart.
fn shares_its_run(tx: &Tx, crew: i64, at: &Spot) -> Result<(), CoreError> {
    let Some(run) = at.run.as_deref() else {
        return Ok(());
    };
    let ended = "SELECT id FROM sessions
         WHERE external_id = ?1 AND crew_id != ?2 AND ended_at IS NOT NULL AND run_by_hook = 0
           AND NOT wrapped AND (?3 IS NULL OR program_run = ?3)
           AND NOT EXISTS(SELECT 1 FROM claims WHERE session_id = sessions.id)";
    let ended = (tx.conn.prepare(ended)?)
        .query_map(params![run, crew, at.program_run], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    for session in ended {
        forgets_the_run(tx, &session)?;
    }
    type Other = (String, Option<Ms>, bool, bool, Ms);
    let mut others = tx.conn.prepare(
        "SELECT id, run_by_hook, hooked, EXISTS(SELECT 1 FROM claims
             WHERE claims.session_id = sessions.id AND claims.ended_at IS NULL), started_at
         FROM sessions
         WHERE external_id = ?1 AND crew_id != ?2 AND ended_at IS NULL AND NOT wrapped
           AND (?3 IS NULL OR program_run = ?3)
         ORDER BY rowid",
    )?;
    let others = others
        .query_map(params![run, crew, at.program_run], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })?
        .collect::<Result<Vec<Other>, _>>()?;
    for (other, by_hook, hooked, has_claim, started) in others {
        match by_hook {
            Some(0) if !has_claim => {
                forgets_the_run(tx, &other)?;
                end(tx, &other, "session.end", Ending::SignedOff)?;
            }
            Some(before) => leaves_the_run(tx, &other, run, before.max(started))?,
            None if hooked => {
                tx.conn
                    .execute("UPDATE sessions SET hooked = 0 WHERE id = ?1", [&other])?;
                claims::lengthen(tx, &other)?;
                goes_on_with(tx, &other, "hooked", false)?;
            }
            None => {}
        }
    }
    Ok(())
}

/// A run that only a hook had put into a session isn't its run any more.
fn forgets_the_run(tx: &Tx, session: &str) -> Result<(), CoreError> {
    claims::forget_run(tx, session)?;
    tx.conn.execute(
        "UPDATE sessions SET external_id = NULL, hooked = 0, program_run = NULL,
             program_heard = NULL, run_by_hook = NULL, cleared_at = NULL, cleared_in = NULL
         WHERE id = ?1",
        [session],
    )?;
    Ok(())
}

/// Takes a run away from a session that only a hook had put into it. Nothing that was
/// heard from that run was its agent's, so it counts as last heard from when it really was.
/// Nobody works in it since then, as after a run that has said its end. So the next
/// command or the next conversation of its agent goes on with what it holds. Without
/// that it would pass for somebody at work who names no run, and keep its own agent out.
fn leaves_the_run(tx: &Tx, session: &str, run: &str, heard: Ms) -> Result<(), CoreError> {
    forgets_the_run(tx, session)?;
    claims::heard_last(tx, session, heard)?;
    // After the time was counted: the end of this run was never heard, so its agent may
    // have been where nobody saw it, and has the time of one without hooks.
    tx.conn.execute(
        "UPDATE sessions SET run_ended_at = ?1 WHERE id = ?2",
        params![heard, session],
    )?;
    let before = json!({ "session": session, "run": run });
    tx.event("session.run_end", None, before, Value::Null)
}

/// Says in the history that a session goes on with a program whose hooks are heard
/// (`hooked`), or in a run whose companion is (`wrapped`), or that it isn't any more. That
/// changes its limit and how long it is on shift, so it is no mere sign of life.
pub(crate) fn goes_on_with(
    tx: &Tx,
    session: &str,
    shown: &str,
    is_so: bool,
) -> Result<(), CoreError> {
    let (program, folder, worktree): (String, String, Option<String>) = tx.conn.query_row(
        "SELECT program, folder, worktree FROM sessions WHERE id = ?1",
        [session],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    tx.event(
        "session.continue",
        None,
        Value::Null,
        json!({ "session": session, "program": program, "folder": folder,
            "worktree": worktree, shown: is_so }),
    )
}

/// A new run can use a different account even when it keeps the session's claims.
fn is_on_its_account(
    tx: &Tx,
    crew: i64,
    session: &Session,
    at: &Spot,
    named: Option<Option<String>>,
    wrapped: bool,
) -> Result<(), CoreError> {
    // A command can be the first word from a program left in the background.
    if at.program_run.is_some() && session.program() == at.program_run.as_deref() {
        return Ok(());
    }
    let run = at.run.as_deref();
    let account = if session.run_ended_at.is_some() || wrapped || named.is_some() {
        account_of_run(tx, crew, run, named)?
    } else {
        // A name alone doesn't change the account. A companion knows which one it is.
        let Some(account) = launched_on(tx, run)? else {
            return Ok(());
        };
        account
    };
    tx.conn.execute(
        "UPDATE sessions SET account = ?1 WHERE id = ?2",
        params![account, session.id],
    )?;
    Ok(())
}

fn account_of_run(
    tx: &Tx,
    crew: i64,
    run: Option<&str>,
    named: Option<Option<String>>,
) -> Result<Option<String>, CoreError> {
    if let Some(account) = launched_on(tx, run)? {
        return Ok(account);
    }
    if let Some(account) = named {
        return Ok(account);
    }
    accounts::key_of(tx.conn, crew)
}

/// Helpers use the launcher's account, even when it has none. Only the
/// original session keeps the companion's time, even after sign-off.
fn launched_on(tx: &Tx, run: Option<&str>) -> Result<Option<Option<String>>, CoreError> {
    let sql = "SELECT account FROM sessions
               WHERE external_id = ?1 AND companion_heard + ?2 >= ?3
               ORDER BY rowid DESC LIMIT 1";
    Ok(tx
        .conn
        .query_row(sql, params![run, tx.limits.quiet, tx.now], |r| r.get(0))
        .optional()?)
}

fn start(
    tx: &Tx,
    crew: i64,
    on: &SignOn,
    at: &Spot,
    by_itself: bool,
    account: Option<String>,
) -> Result<String, CoreError> {
    let (folder, worktree) = (&at.folder, &at.worktree);
    let id = Uuid::new_v4().to_string();
    tx.conn.execute(
        "INSERT INTO sessions(id, crew_id, program, folder, worktree, external_id, hooked,
             wrapped, started_at, last_heard, last_moved, expires_at, by_itself, took_over,
             account, companion_heard)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?9, ?9, ?10, ?11, ?12,
             iif(?8, ?9, NULL))",
        params![
            id,
            crew,
            on.program,
            folder,
            worktree,
            on.external_id,
            on.hooked,
            on.wrapped,
            tx.now,
            by_itself,
            on.take_over && at.run.is_none(),
            account
        ],
    )?;
    // Gives it its limit.
    refresh(tx, &id, Sign::Command)?;
    tx.event(
        "session.start",
        None,
        Value::Null,
        json!({ "session": id, "program": on.program, "folder": folder, "worktree": worktree }),
    )?;
    tx.shifts
        .borrow_mut()
        .push(crate::brief::Shift::Began(crew, id.clone()));
    Ok(id)
}

/// The same agent back in the same place, or the same run in another one, which
/// is a sign of life. The folder and worktree are taken together, so that the
/// place is one that the agent was in. It stays where it was if that is somebody
/// else's worktree.
/// The run's name stays known if it isn't given this time, or another run
/// couldn't be told from it. Whoever signs on also signs off, so the session no
/// longer ends by itself.
/// Within one run, its hooks and `non run` each say only what they know of
/// themselves, and an agent that signs on by hand says neither. So what is known
/// stays. The next run says it anew. A run that waits for the place still does: this
/// one may be the next of several that it started, one after the other.
pub(crate) fn resume(
    tx: &Tx,
    session: &Session,
    on: &SignOn,
    at: &Spot,
    same_run: bool,
) -> Result<(), CoreError> {
    let id = &session.id;
    // Coming back from a folder inside makes its place no smaller, or the agent
    // would be elsewhere once it goes up.
    let inside = session.is_at(at) && session.worktree.is_none() && at.worktree.is_none();
    let taken = match &at.worktree {
        Some(there) if session.worktree.as_ref() != Some(there) => {
            claims::is_somebody_elses(tx.conn, there, id, tx.now)?
        }
        _ => false,
    };
    let (folder, worktree) = match inside || taken {
        true => (&session.folder, &session.worktree),
        false => (&at.folder, &at.worktree),
    };
    let by_hand = !on.hooked && !on.wrapped;
    tx.conn.execute(
        "UPDATE sessions SET program = iif(?8 AND ?9, program, ?1),
             external_id = coalesce(?2, external_id),
             hooked = ?3 OR (?8 AND hooked), wrapped = ?4 OR (?8 AND wrapped),
             folder = ?5, worktree = ?6, by_itself = 0, cleared_at = NULL, cleared_in = NULL,
             run_ended_at = NULL, program_run = iif(?8, program_run, NULL),
             program_heard = iif(?8, program_heard, NULL),
             took_over = took_over AND ?2 IS NULL,
             companion_heard = iif(?4, ?10, companion_heard)
         WHERE id = ?7",
        params![
            on.program,
            on.external_id,
            on.hooked,
            on.wrapped,
            folder,
            worktree,
            id,
            same_run,
            by_hand,
            tx.now
        ],
    )?;
    if !same_run {
        // Without hooks nothing else says that a program has begun.
        crate::house_rules::tell_again(tx, id)?;
    }
    refresh(tx, id, Sign::Command)?;
    tx.event(
        "session.continue",
        None,
        Value::Null,
        json!({ "session": id, "program": on.program, "folder": folder, "worktree": worktree }),
    )
}

/// Notes which run a session is, if it didn't know that yet, and that somebody works
/// in it again. Which program that is shows with the next thing its hooks say. A run that
/// waits for the place still does if nothing names the one that goes on: that can be a
/// command that somebody typed beside it.
pub(crate) fn take_run(tx: &Tx, session: &Session, run: Option<&str>) -> Result<(), CoreError> {
    let knows = session.external_id.is_some() || run.is_none();
    if knows && session.run_ended_at.is_none() {
        return Ok(());
    }
    tx.conn.execute(
        "UPDATE sessions SET external_id = coalesce(external_id, ?1), run_ended_at = NULL,
             program_run = NULL, program_heard = NULL,
             run_before = iif(?1 IS NULL, run_before, NULL), took_over = 0
         WHERE id = ?2",
        params![run, session.id],
    )?;
    tx.event(
        "session.run",
        None,
        Value::Null,
        json!({ "session": session.id, "run": run }),
    )
}

/// Ends a session that started by itself, once it has no claim left. Called
/// whenever one of its claims has ended.
pub(crate) fn end_with_last_claim(tx: &Tx, id: &str) -> Result<(), CoreError> {
    let over: bool = tx.conn.query_row(
        "SELECT by_itself AND ended_at IS NULL FROM sessions WHERE id = ?1",
        [id],
        |r| r.get(0),
    )?;
    if over && claims::held_by(tx.conn, id)?.is_empty() {
        end(tx, id, "session.end", Ending::SignedOff)?;
    }
    Ok(())
}

/// Ends all sessions of somebody who is retired.
pub(crate) fn end_all(tx: &Tx, crew: i64) -> Result<(), CoreError> {
    let sql = "SELECT id FROM sessions WHERE crew_id = ?1 AND ended_at IS NULL";
    let mut statement = tx.conn.prepare(sql)?;
    let sessions = statement
        .query_map([crew], |r| r.get(0))?
        .collect::<Result<Vec<String>, _>>()?;
    for session in sessions {
        end(tx, &session, "session.end", Ending::Retired)?;
    }
    Ok(())
}

/// Ends sessions that belonged to a backup. When `only` is `Some`, only those session IDs
/// (from when the backup was opened) are ended, skipping any that still hold post-start claims
/// or were continued after `after_event`; and `companion_heard` is left alone because `note`
/// already cleared the backup's companions before any post-start run could begin.
pub(crate) fn end_everybodys(
    tx: &Tx,
    only: Option<&[String]>,
    after_event: Option<i64>,
) -> Result<(), CoreError> {
    match only {
        None => {
            let sessions = tx
                .conn
                .prepare("SELECT id FROM sessions WHERE ended_at IS NULL ORDER BY id")?
                .query_map([], |r| r.get(0))?
                .collect::<Result<Vec<String>, _>>()?;
            for session in sessions {
                end(tx, &session, "session.end", Ending::WentBack)?;
            }
            // Even a session that had already signed off can still hold an account open via its
            // companion. None of those belong to a restored database.
            tx.conn.execute(
                "UPDATE sessions SET companion_heard = NULL WHERE companion_heard IS NOT NULL",
                [],
            )?;
        }
        Some(ids) => {
            for session in ids {
                let open: bool = tx
                    .conn
                    .query_row(
                        "SELECT ended_at IS NULL FROM sessions WHERE id = ?1",
                        [session],
                        |r| r.get(0),
                    )
                    .optional()?
                    .unwrap_or(false);
                if !open {
                    continue;
                }
                if !claims::held_by(tx.conn, session)?.is_empty() {
                    continue;
                }
                if let Some(since) = after_event {
                    let reused: bool = tx.conn.query_row(
                        "SELECT EXISTS(SELECT 1 FROM events
                         WHERE id > ?1 AND kind IN ('session.start', 'session.continue')
                           AND after ->> '$.session' = ?2)",
                        params![since, session],
                        |r| r.get(0),
                    )?;
                    if reused {
                        continue;
                    }
                }
                end(tx, session, "session.end", Ending::WentBack)?;
            }
        }
    }
    Ok(())
}

/// Ends a session and its claims. `kind` says why in the history, and `ending`
/// says it for the claims.
fn end(tx: &Tx, id: &str, kind: &str, ending: Ending) -> Result<(), CoreError> {
    claims::forget_run(tx, id)?;
    tx.conn.execute(
        "UPDATE sessions SET ended_at = ?1, watched = 0 WHERE id = ?2",
        params![tx.now, id],
    )?;
    tx.event(kind, None, json!({ "session": id }), Value::Null)?;
    tx.shifts
        .borrow_mut()
        .push(crate::brief::Shift::Ended(id.to_owned()));
    for claim in claims::held_by(tx.conn, id)? {
        claims::end(tx, &claim, ending, None)?;
    }
    Ok(())
}

/// Refuses a request from another run than the one `session` belongs to.
fn another_run<T>(
    conn: &Connection,
    crew: i64,
    now: Ms,
    limits: Limits,
    session: &Session,
    spot: &Spot,
) -> Result<T, CoreError> {
    let name = name_of(conn, crew)?;
    Err(name_in_use(conn, (now, limits), &name, session, spot))
}

/// Refuses to sign off from where the crew member has no session, while it has
/// this one.
fn still_on_shift<T>(tx: &Tx, crew: i64, session: &Session) -> Result<T, CoreError> {
    let name = name_of(tx.conn, crew)?;
    let ago = ago(tx.now - session.last_heard, tx.limits.gap);
    Err(in_use(
        session,
        &format!(
            "\"{name}\" is still on shift in the folder below, last heard from {ago}, so nobody \
             was signed off. Sign off there. If that can't be done any more, run `non sign-on \
             --take-over` here first, and then sign off."
        ),
        Whose::Elsewhere,
        &held_ids(tx.conn, &session.id)?,
    ))
}

fn name_of(conn: &Connection, crew: i64) -> Result<String, CoreError> {
    let name = conn.query_row("SELECT name FROM crew WHERE id = ?1", [crew], |r| r.get(0))?;
    Ok(name)
}

/// Where another run is, seen from the one that asks.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Whose {
    Elsewhere,
    /// In this same place.
    Here,
    /// Around this one: it was started by it.
    Around,
}

/// The issues that a session has, by their IDs.
pub(crate) fn held_ids(conn: &Connection, session: &str) -> Result<Vec<String>, CoreError> {
    let held = claims::held_by(conn, session)?;
    let ids = held.iter().map(|claim| issue_name(conn, claim.issue));
    ids.collect()
}

/// IDs as a sentence names them. More than three would make it hard to read, and whoever
/// asks with `--json` gets them all.
fn listed(ids: &[String]) -> String {
    match ids {
        [] => "nothing".into(),
        [one] => one.clone(),
        [one, other] => format!("{one} and {other}"),
        [one, other, last] => format!("{one}, {other} and {last}"),
        [one, other, more @ ..] => format!("{one}, {other} and {} more", more.len()),
    }
}

/// Refuses a request because another run has the name. Whoever reads this has to find in
/// it who is there, what that one has, until when, and what they can do about it
/// themselves. Taking over lets go of what the other one has, so it says which issues
/// those are.
fn name_in_use(
    conn: &Connection,
    (now, limits): (Ms, Limits),
    name: &str,
    session: &Session,
    spot: &Spot,
) -> CoreError {
    let ids = match held_ids(conn, &session.id) {
        Ok(ids) => ids,
        Err(broken) => return broken,
    };
    let held = listed(&ids);
    let ago = ago(now - session.last_heard, limits.gap);
    let left = session.expires_at - now;
    let still = how_long(left);
    let frees_itself = if session.watched {
        // The time that is left is only true if no file changes there either.
        format!(
            "If nothing more is heard from it and nothing changes in that folder, it makes way \
             by itself in {still}. A change there gives it at least {} from then.",
            how_long(limits.quiet)
        )
    } else {
        format!("If nothing more is heard from it, it makes way by itself in {still}.")
    };
    let whose = if session.is_around(spot) {
        Whose::Around
    } else if session.is_at(spot) {
        Whose::Here
    } else {
        Whose::Elsewhere
    };
    let counts_too = if session.watched {
        " What you change there counts too."
    } else {
        ""
    };
    let has = if ids.is_empty() {
        String::new()
    } else {
        format!(" It has {held}.")
    };
    let message = match whose {
        Whose::Elsewhere if session.run_ended_at.is_some() => format!(
            "\"{name}\" isn't at work any more in the folder below, but still has {held} there, \
             last heard from {ago}. Go on there, or sign off there. If nobody does, that is free \
             in {still}. Or sign on here again and take over, which lets go of it."
        ),
        Whose::Elsewhere => format!(
            "\"{name}\" is already working in the folder below, last heard from {ago}.{has} \
             Carry on there, or sign that session off. {frees_itself} If it has stopped for \
             good, sign on here again and take over. Or sign on under another name."
        ),
        // Only a program whose commands always name their run is refused here. So whoever
        // is there is somebody else, and what it did can have been meant for this one.
        Whose::Here if session.external_id.is_none() => format!(
            "\"{name}\" is on shift in this same place, the folder below, by a command that \
             didn't say which run it came from. That was a person or a script, or a program \
             whose commands never say, like Codex. It has {held}, and was last heard from \
             {ago}. If another program is at work here, leave this as it is and do what you \
             were asked to do. If that was done for you, end that shift, and claim again what \
             you go on with. {frees_itself}{counts_too}"
        ),
        Whose::Here if session.cleared_at.is_some() => format!(
            "After /clear, \"{name}\" is still on shift in the folder below.{has} Wait for the new \
             conversation to start, then try again. {frees_itself}{counts_too} If this \
             is your shift and the start was missed, you can take over and claim again."
        ),
        // It can also be a helper of the one that is there. Nobody can tell, but it can.
        Whose::Here => format!(
            "If another agent started you, leave this as it is and do what you were asked to do. \
             \"{name}\" is already working in this same place, the folder below, in another run, \
             last heard from {ago}.{has} {frees_itself}{counts_too} If it has stopped for good, \
             sign on here again and take over. Or sign on under another name."
        ),
        // Which of the two started the other can't be seen. So it says both.
        Whose::Around => format!(
            "\"{name}\" is at work in the folder below, last heard from {ago}, as another \
             program in the same run of `non run` as you.{has} How the two of you belong \
             together can't be seen from here. If the other one started you, the issues are \
             for it: do what you were asked to do, and tell whoever started you what came of \
             it. If you started the other one, or you are the same agent after a crash or \
             after your conversation was cleared, it has your place, and you can take over. A \
             program that is to claim issues beside it needs a name of its own: non run \
             --agent NAME -- COMMAND"
        ),
    };
    in_use(session, &message, whose, &ids)
}

/// A refusal because of a session, which is where the path below `message` says.
fn in_use(session: &Session, message: &str, whose: Whose, issues: &[String]) -> CoreError {
    let place = session.worktree.as_deref().unwrap_or(&session.folder);
    CoreError::StandDown {
        code: StandDownCode::NameInUse,
        message: about_path(message, Path::new(place)),
        detail: json!({
            "folder": session.folder,
            "worktree": session.worktree,
            "last_heard": session.last_heard,
            // For the words about what to type: which of these it is.
            "same_place": whose != Whose::Elsewhere,
            "started_this": whose == Whose::Around,
            // Nothing says which run the session is.
            "no_run": session.external_id.is_none(),
            // What taking over lets go of.
            "issues": issues,
        }),
    }
}

/// Refuses whoever isn't in the crew any more. They asked while they still were, and had to
/// wait for their turn. So they are told that they were retired, and to stop: a word about
/// their key would send them to look for one.
pub(crate) fn still_here(conn: &Connection, actor: Actor) -> Result<(), CoreError> {
    let Actor::Crew(id) = actor else {
        return Ok(());
    };
    let sql = "SELECT name, trashed_at IS NULL FROM crew WHERE id = ?1";
    let found: Option<(String, bool)> = conn
        .query_row(sql, [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?;
    match found {
        Some((_, true)) => Ok(()),
        Some((name, false)) => Err(CoreError::StandDown {
            code: StandDownCode::Retired,
            message: retired(&name),
            detail: json!({ "name": name }),
        }),
        None => Err(CoreError::UnknownKey),
    }
}
