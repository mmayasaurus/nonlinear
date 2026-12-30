//! What the owner reads for each reason why Nonlinear isn't running: what is there, what Nonlinear
//! did, and what to do now.
//!
//! The core has a sentence for each reason too, for whoever works in a Terminal. These here are
//! for somebody who has never seen one. So they name no command and no setting, and every step can
//! be done in the Finder. No step leads to an empty Nonlinear where there was another: files are
//! put back, or moved out and kept.

use std::path::Path;

use nonlinear_core::{CantUse, CoreError, Lacking, Ms, Odd, Remains, from_when};

use crate::given::Wrong;
use crate::problem::{Line, Part, Problem, WayOut};
use crate::quit::{A_COPY, Question};
use crate::start::{Gone, Start, look, out_of_reach};

/// What is known about the data folder when something has to be said about it.
#[derive(Debug, Clone, Copy)]
pub struct Place<'a> {
    pub folder: &'a Path,
    /// It is there, so the Finder can show it.
    pub is_there: bool,
    /// If it isn't: the nearest folder above that is, unless its whole disk is gone.
    pub where_it_was: Option<&'a Path>,
    pub remains: &'a Remains,
    /// What the owner uses every day, and not a copy for tests.
    pub is_everyday: bool,
    pub now: Ms,
    /// How the Mac's own clock shows a time of the day.
    pub clock_time: fn(Ms) -> String,
}

impl Place<'_> {
    /// `today at 2:10 PM`, or `24 December at 14:10`.
    fn day_and_time(&self, at: Ms) -> String {
        let words = from_when(at, self.now);
        match words.rsplit_once(" at ") {
            Some((day, _)) => format!("{day} at {}", (self.clock_time)(at)),
            None => words,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum When {
    AtTheStart,
    /// It stopped by itself.
    WhileItRan,
}

const NOT_WHERE_THEY_WERE: &str = "Your issues aren’t where they were";
const CHANGED_NOTHING: &str = "Nonlinear has changed nothing.";
const TRY_AGAIN: &str = "Press Try again.";
/// Without that key, the Finder moves what is dragged to another place on the same disk, and the
/// backup would lose it ("Mac keyboard shortcuts" at Apple).
const COPIED: &str = "Hold the Option key while you drag, so that it is copied and not moved.";
/// Where a second folder for backups has them. The attached files lie beside the backups.
const THE_FILES: &str = "the folder “files”";
const IN_THE_SECOND_FOLDER: &str = "In it is a folder whose name begins with “nonlinear-backup-”.";
const WITHOUT_IT: &str = "Your agents can carry on with their work. They just can’t tell \
                          Nonlinear about it until it runs again.";

fn title(when: When) -> &'static str {
    match when {
        When::AtTheStart => "Nonlinear can’t start",
        When::WhileItRan => "Nonlinear has stopped",
    }
}

fn line(words: impl Into<String>) -> Line {
    vec![Part::Words(words.into())]
}

/// A line with "try again" in it, as a button.
fn line_to_try_again(before: impl Into<String>, after: impl Into<String>) -> Line {
    vec![
        Part::Words(before.into()),
        Part::Way(WayOut::TryAgain, "try again"),
        Part::Words(after.into()),
    ]
}

/// The only way to an empty Nonlinear where there was another. It is small and stands last, and
/// the Mac asks once more after it.
fn begin_anew() -> Line {
    let label = WayOut::BeginAnew.label();
    vec![
        Part::Words("Do you want to start over, without your old issues? ".into()),
        Part::Way(WayOut::BeginAnew, label),
    ]
}

/// What the Mac asks after that. A button that is called "Cancel" gets Escape from it, and then
/// Return presses none (Apple: `NSAlert`, `addButton(withTitle:)`).
pub fn before_beginning_anew(is_everyday: bool) -> Question {
    let text = "There are no issues and no agents in it. Your old issues don’t come back by \
                themselves. If you may still find them, in the Trash, on another disk or in a \
                second folder for backups, choose Cancel and look there first.";
    Question {
        title: "Start over with an empty Nonlinear?".into(),
        text: if is_everyday {
            text.into()
        } else {
            format!("{A_COPY} {text}")
        },
        first: "Cancel",
        second: Some("Start over with an empty one"),
    }
}

fn steps<const MANY: usize>(all: [&str; MANY]) -> Vec<String> {
    all.map(str::to_owned).into()
}

/// The usual page: something went wrong, these are the steps, and then it is tried again.
fn page(title: &'static str, words: String, steps: Vec<String>, at: &Place) -> Problem {
    let mut ways_out = vec![WayOut::TryAgain, WayOut::Quit];
    if at.is_there {
        ways_out.insert(1, WayOut::ShowFolder);
    }
    Problem {
        title,
        words,
        steps,
        ways_out,
        small: vec![line(WITHOUT_IT)],
    }
}

/// A page whose steps lead to where the folder was, with a button for that. If the folder is there
/// again by now, the page has the usual one.
fn page_with_the_place(
    title: &'static str,
    words: String,
    steps: Vec<String>,
    at: &Place,
) -> Problem {
    let mut problem = page(title, words, steps, at);
    if let Some(place) = at.where_it_was {
        problem.ways_out.insert(1, WayOut::ShowPlace);
        // As the Mac User Guide has it, "Go directly to a specific folder on Mac".
        problem.small.push(line(format!(
            "If that button opens no window, click the Finder, choose Go > Go to Folder, and type \
             this:\n{}",
            place.display()
        )));
    }
    problem
}

/// Where the folder belongs, as seen from the one that the button opens, and whether that is right
/// above it. If not, some folder in between is gone too.
fn from_there(at: &Place) -> (String, bool) {
    let from = at.where_it_was;
    let path = from.and_then(|from| at.folder.strip_prefix(from).ok());
    let is_right_above = path.is_none_or(|path| path.components().count() == 1);
    let name = at.folder.file_name().unwrap_or_default();
    let path = path.unwrap_or(name.as_ref());
    (path.display().to_string(), is_right_above)
}

/// For a folder that somebody has moved.
fn steps_to_put_it_back(at: &Place) -> Vec<String> {
    vec![
        // "Delete files and folders on Mac" in the Mac User Guide.
        "Look in the Trash. If the folder is there, select it, and choose File > Put Back.".into(),
        format!(
            "If you moved it somewhere else, press “{}”, and move it into the folder that opens. {}",
            WayOut::ShowPlace.label(),
            where_it_belongs(at)
        ),
        TRY_AGAIN.into(),
    ]
}

fn where_it_belongs(at: &Place) -> String {
    match from_there(at) {
        (name, true) => format!("Its name has to be “{name}”."),
        (path, false) => {
            format!("Its place in there is “{path}”: make the folders that are missing first.")
        }
    }
}

fn made_again(at: &Place) -> String {
    match from_there(at) {
        (name, true) => format!("make a new folder there with the name “{name}”"),
        (path, false) => format!("make the folders “{path}” there, one inside of the other"),
    }
}

/// There was a database, and it isn't there. Nothing was opened.
pub fn gone(gone: &Gone, at: &Place, when: When) -> Problem {
    match gone {
        Gone::Disk(disk) => {
            let words = match when {
                When::AtTheStart => format!(
                    "It can’t reach its folder. The folder is on the disk “{disk}”, and that disk \
                     isn’t there. {CHANGED_NOTHING}"
                ),
                When::WhileItRan => format!(
                    "It can’t reach its folder any more. The folder is on the disk “{disk}”, and \
                     that disk isn’t there. Everything that was saved until then is on it."
                ),
            };
            let todo = vec![format!("Connect the disk “{disk}”."), TRY_AGAIN.into()];
            page(title(when), words, todo, at)
        }
        Gone::LeadsNowhere(to) => page_with_the_place(
            title(when),
            format!(
                "Its folder is a link to another place, and nothing is there:\n{}\n\
                 {CHANGED_NOTHING}",
                to.display()
            ),
            steps([
                "Put the folder back there. If that is on another disk, connect the disk.",
                TRY_AGAIN,
            ]),
            at,
        ),
        Gone::AFile => {
            let words = format!(
                "There is a file in the place of the folder with your issues. It is probably an \
                 alias, and Nonlinear can’t follow one:\n{}\n{CHANGED_NOTHING}",
                at.folder.display()
            );
            let todo = vec![
                format!(
                    "If you moved the folder, press “{}”. Move that file out of the folder that \
                     opens, and keep it.",
                    WayOut::ShowPlace.label()
                ),
                format!(
                    "Move the folder with your issues into its place. {}",
                    where_it_belongs(at)
                ),
                TRY_AGAIN.into(),
            ];
            page_with_the_place(NOT_WHERE_THEY_WERE, words, todo, at)
        }
        Gone::Folder => {
            let words = format!(
                "The folder with your issues isn’t there any more:\n{}\n{CHANGED_NOTHING}",
                at.folder.display()
            );
            let todo = steps_to_put_it_back(at);
            let mut problem = page_with_the_place(NOT_WHERE_THEY_WERE, words, todo, at);
            // The folder has to be made first.
            problem.small.push(line_to_try_again(
                format!(
                    "Did you ever choose a second folder for backups? {IN_THE_SECOND_FOLDER} Press \
                     “{}”, and {}. Then copy nonlinear.db from the newest backup into the folder \
                     “{}”, and the folder “files” too, if there is one: your attached files are in \
                     it. {COPIED} Then ",
                    WayOut::ShowPlace.label(),
                    made_again(at),
                    at.folder.file_name().unwrap_or_default().display()
                ),
                ". What was done after that isn’t in it.",
            ));
            problem.small.push(begin_anew());
            problem
        }
        Gone::Everything(lacking) => {
            let what = match lacking {
                Lacking::Missing => "the database with your issues isn’t in it any more",
                Lacking::Empty => "the database in it is empty. Your issues were in there",
            };
            database_is_gone(
                format!("Nonlinear’s folder is there, but {what}. {CHANGED_NOTHING}"),
                vec![
                    line_to_try_again(
                        "If you moved what was in the folder, put it back and ",
                        format!(
                            ". Look in the Trash too. The database is called nonlinear.db.{}",
                            in_its_place(at.remains)
                        ),
                    ),
                    from_the_second_folder(at.remains),
                    begin_anew(),
                ],
            )
        }
        Gone::Database(lacking, remains) => {
            let what = match lacking {
                Lacking::Missing => "missing",
                Lacking::Empty => "empty",
            };
            let words = format!(
                "{}, but the database with your issues is {what}. {CHANGED_NOTHING}",
                what_the_folder_has(remains)
            );
            let mut small = vec![if_you_moved_it(remains, at)];
            small.push(match by_hand(remains) {
                Some(how) => line_to_try_again(
                    format!("If it is gone for good, {how} Then "),
                    format!(
                        ". What was done after that isn’t in it.{}",
                        once_it_runs(remains)
                    ),
                ),
                None => from_the_second_folder(remains),
            });
            // By hand, because the new one would thin out the backups of the old one.
            small.push(line_to_try_again(
                "Do you want to start over, without your old issues? First move everything out of \
                 that folder, and keep it. Then ",
                ".",
            ));
            database_is_gone(words, small)
        }
    }
}

/// As in the drawing `StoppedMissing`: the folder first, and "try again" below.
fn database_is_gone(words: String, small: Vec<Line>) -> Problem {
    Problem {
        title: NOT_WHERE_THEY_WERE,
        words,
        steps: Vec::new(),
        ways_out: vec![WayOut::ShowFolder],
        small,
    }
}

fn what_the_folder_has(remains: &Remains) -> String {
    let many = |many: usize, one: &str| match many {
        0 => None,
        1 => Some(format!("1 {one}")),
        _ => Some(format!("{many} {one}s")),
    };
    let has = [many(remains.files, "file"), many(remains.backups, "backup")];
    let has: Vec<_> = has.into_iter().flatten().collect();
    if has.is_empty() {
        "Nonlinear’s folder is there".into()
    } else {
        format!("Nonlinear’s folder has {}", has.join(" and "))
    }
}

fn if_you_moved_it(remains: &Remains, at: &Place) -> Line {
    let newest = remains.newest_backup.as_ref().map_or(String::new(), |one| {
        format!("The newest backup is from {}. ", at.day_and_time(one.at))
    });
    line_to_try_again(
        format!("{newest}If you moved the database yourself, put it back and "),
        format!(". It is called nonlinear.db.{}", in_its_place(remains)),
    )
}

/// One that nobody used may be in the way. The Finder would offer to replace it, and some other
/// program may have made it.
fn in_its_place(remains: &Remains) -> &'static str {
    let mut names = remains.of_a_database.iter();
    if names.any(|name| name == "nonlinear.db") {
        " Another nonlinear.db is in its place. Move that out first, and keep it."
    } else {
        ""
    }
}

/// For whoever has no backup in the folder. Only the database knows whether there is a second
/// folder for them, and that is gone.
fn from_the_second_folder(remains: &Remains) -> Line {
    line_to_try_again(
        format!("{} Then ", out_of_the_second_folder(remains)),
        format!(
            ". What was done after that isn’t in it.{}",
            once_it_runs(remains)
        ),
    )
}

/// Nobody can tell from here whether an attached file is missing, if there are any and no backup to
/// compare them with. They stay where they are: some may be newer than a backup from somewhere else,
/// or than all of them. Only after Nonlinear has started can somebody see it, so this comes after
/// "try again".
fn once_it_runs(remains: &Remains) -> &'static str {
    if has_no_files(remains) {
        ""
    } else if by_hand(remains).is_none() {
        " If an attached file is missing once Nonlinear runs again, quit it, move the folder “files” \
         out of its folder, keep it (what you attached after that backup is only in there), and copy \
         the one from the second folder into its place."
    } else if remains.only_in_backups == 0 || is_sent_to_a_backup(remains) {
        ""
    } else if is_sent_to_the_text(remains) {
        " If an attached file is missing once Nonlinear runs again, “backups” may have it. READ \
         ME.txt says what to do then."
    } else {
        " If an attached file is missing once Nonlinear runs again, “backups” may have it. Leave the \
         folder “files” where it is all the same: it may have newer ones."
    }
}

/// A folder that can't be read isn't an empty one.
fn has_no_files(remains: &Remains) -> bool {
    remains.files == 0 && !remains.cant_look_into_files
}

/// The text beside the copies from before a start says what to do with one, or with a backup.
fn is_sent_to_the_text(remains: &Remains) -> bool {
    remains.has_a_copy && remains.is_explained
}

/// To a backup, and to nothing else. Any other copy can be newer than all of them, and know attached
/// files that none of them has.
fn is_sent_to_a_backup(remains: &Remains) -> bool {
    remains.newest_backup.is_some() && !is_sent_to_the_text(remains)
}

fn out_of_the_second_folder(remains: &Remains) -> String {
    let mut in_the_way = remains.of_a_database.clone();
    let has_none = has_no_files(remains);
    if has_none && remains.something_is_called_files {
        in_the_way.push("“files”".into());
    }
    let copy = match moved_out(&in_the_way) {
        nothing if nothing.is_empty() => "Copy".into(),
        moved => format!("First {moved}copy"),
    };
    let files = if has_none {
        format!(", and {THE_FILES} too, if there is one: your attached files are in it")
    } else {
        String::new()
    };
    format!(
        "Did you ever choose a second folder for backups? {IN_THE_SECOND_FOLDER} {copy} \
         nonlinear.db from the newest backup in there into Nonlinear’s folder{files}. {COPIED}"
    )
}

/// What a backup on this Mac has beside it, if the data folder has lost it. Files that may be newer
/// than every backup stay in their place, and `once_it_runs` says the rest.
fn attached_files(remains: &Remains) -> String {
    let may_be_newer = remains.files > 0 && !is_sent_to_a_backup(remains);
    if remains.only_in_backups == 0 || may_be_newer {
        return String::new();
    }
    if !remains.something_is_called_files {
        return format!(
            " Copy {THE_FILES} from “backups” into Nonlinear’s folder too: your attached files are \
             in it."
        );
    }
    // It may be a link or a file with that name, if none is in it.
    let (some, why) = if remains.files > 0 {
        let newer = " (what you attached after that backup is only in there)";
        ("Some of your", newer)
    } else {
        ("Your", "")
    };
    format!(
        " {some} attached files are only in “backups” now. So move “files” out of Nonlinear’s \
         folder too, keep it{why}, and copy {THE_FILES} from “backups” into its place."
    )
}

/// What has to be out of the way before another database is put in. A log beside a database that it
/// doesn't belong to can spoil that one.
fn moved_out(names: &[String]) -> String {
    let (last, others) = match names.split_last() {
        None => return String::new(),
        Some(all) => all,
    };
    let (names, them) = if others.is_empty() {
        (last.clone(), "it")
    } else {
        (format!("{} and {last}", others.join(", ")), "them")
    };
    format!("move {names} out of Nonlinear’s folder, and keep {them}. Then ")
}

/// How somebody goes on without the database that they had, as far as there is something to go on
/// from. The app can go back to a backup while it runs, but this is read when it doesn't, so
/// it is the way by hand. The core says the same in its own words, in `go_on_from`.
fn by_hand(remains: &Remains) -> Option<String> {
    if is_sent_to_the_text(remains) {
        // The text says itself what has to be moved out first.
        return Some(format!(
            "take what was created last: what is in the newest folder in “before-start”, or \
             nonlinear.db from the newest backup. READ ME.txt in “before-start” says how, under \
             WHAT TO DO.{}",
            attached_files(remains)
        ));
    }
    let how = if let Some(newest) = &remains.newest_backup {
        let name = newest.dir.file_name().unwrap_or_default();
        format!(
            "copy nonlinear.db from the newest backup into Nonlinear’s folder. It is in “backups”, \
             in the folder “{}”.{} {COPIED}",
            name.to_string_lossy(),
            attached_files(remains)
        )
    } else if remains.has_a_copy {
        format!(
            "copy every file whose name begins with nonlinear.db from the newest folder in \
             “before-start” into Nonlinear’s folder.{} {COPIED}",
            attached_files(remains)
        )
    } else {
        let name = remains.before_upgrade.as_ref()?;
        format!(
            "go back to “{name}” in Nonlinear’s folder. It has your issues as they were before \
             Nonlinear was updated. Duplicate it in the Finder, and give the duplicate the name \
             nonlinear.db.{}",
            attached_files(remains)
        )
    };
    Some(format!("{}{how}", moved_out(&remains.of_a_database)))
}

/// The same for whoever still has files of the old one. They may have the newest work.
fn by_hand_or_elsewhere(remains: &Remains) -> String {
    by_hand(remains).unwrap_or_else(|| {
        format!(
            "there is no backup that Nonlinear can find. Keep every file in its folder: they may \
             be all that is left of your work. {}",
            out_of_the_second_folder(remains)
        )
    })
}

/// Nonlinear couldn't start, or it stopped by itself.
pub fn why(error: &CoreError, at: &Place, when: When) -> Problem {
    if error.is_damage() {
        return damaged(error, at);
    }
    match error {
        CoreError::CantUse { why, .. } => cant_use(why, at, when),
        _ => page(title(when), error.to_string(), Vec::new(), at),
    }
}

/// The core has refused a start that the first look let through. What it saw may have gone away in
/// the moment after that, and then this says more than the core could.
pub fn after_a_refusal(error: &CoreError, at: &Place, had_one: bool, anew: bool) -> Problem {
    let mut problem = match look(at.folder, had_one, anew) {
        Start::Gone(what) => gone(&what, at, When::AtTheStart),
        _ => why(error, at, When::AtTheStart),
    };
    if !problem
        .words
        .contains("went back to a backup just before this")
    {
        let place = match nonlinear_core::folder_before_restore(at.folder) {
            Ok(None) => return problem,
            Ok(Some(name)) => format!("The folder “{name}” beside the data folder has everything from before."),
            Err(_) => "The folder with everything from before isn’t where it was. Look for it in the Finder. Keep both folders if another one has taken its place.".into(),
        };
        problem.words.push_str(&format!(
            " Nonlinear went back to a backup just before this. {place}"
        ));
    }
    problem
}

/// The server ended by itself. A disk that was pulled out has a name, and that says more than that
/// the folder isn't where it was.
pub fn after_it_ran(error: &CoreError, at: &Place) -> Problem {
    let moved = matches!(error, CoreError::CantUse { why, .. } if *why == CantUse::FolderMoved);
    match out_of_reach(at.folder).filter(|_| moved) {
        Some(what) => gone(&what, at, When::WhileItRan),
        None => why(error, at, When::WhileItRan),
    }
}

fn damaged(error: &CoreError, at: &Place) -> Problem {
    // If it was noticed only later, SQLite may have written something of its own already.
    let did = match error {
        CoreError::CantUse { .. } => format!(" {CHANGED_NOTHING}"),
        _ => String::new(),
    };
    let newest = at.remains.newest_backup.as_ref();
    let newest = newest.map_or(String::new(), |one| {
        format!(" The newest backup is from {}.", at.day_and_time(one.at))
    });
    let todo = vec![
        "If you moved or replaced a file in Nonlinear’s folder, put back what was there. Then \
         everything is there again."
            .into(),
        format!(
            "If you didn’t, or if that file is gone for good, {}",
            by_hand_or_elsewhere(at.remains)
        ),
        TRY_AGAIN.into(),
    ];
    let words = format!(
        "Nonlinear can’t start, because some of the database can’t be read any more.{did}{newest}"
    );
    let mut problem = page("The database with your issues is damaged", words, todo, at);
    let later = once_it_runs(at.remains).trim_start();
    if !later.is_empty() {
        problem.small.insert(0, line(later));
    }
    problem
}

fn cant_use(why: &CantUse, at: &Place, when: When) -> Problem {
    match why {
        CantUse::LeadsNowhere(to) => gone(&Gone::LeadsNowhere(to.clone()), at, when),
        CantUse::AlreadyOpen => already_open(at),
        CantUse::OddFile { name, is } => odd_file(name, *is, at),
        // There is a file in its place. A new one would begin inside of that, whoever made it.
        CantUse::NothingThere => gone(
            &Gone::Database(Lacking::Empty, at.remains.clone()),
            at,
            when,
        ),
        CantUse::NoDatabase(lacking) => without_its_database(*lacking, at),
        CantUse::NoLog(lacking) => without_its_log(*lacking, at),
        CantUse::OpenElsewhere => page(
            "Another program has your database open",
            format!(
                "The file nonlinear.db-wal, where new work is kept first, is gone, and that \
                 program still goes by it. What Nonlinear saves now could be lost, so it didn’t \
                 start. {CHANGED_NOTHING}"
            ),
            steps([
                "Close the program that has the database open. It can be one that shows what is \
                 in databases.",
                TRY_AGAIN,
            ]),
            at,
        ),
        // `why` has words for it, whatever says so.
        CantUse::Damaged => damaged(&CantUse::Damaged.because(String::new()), at),
        CantUse::Newer => Problem {
            title: "This Nonlinear is too old for your issues",
            words: format!(
                "A newer version of Nonlinear saved them last, and this one can’t read \
                 everything that is in there. {CHANGED_NOTHING}"
            ),
            steps: steps(["Quit this version.", "Open the newer one."]),
            ways_out: vec![WayOut::Quit],
            small: vec![line(WITHOUT_IT)],
        },
        CantUse::OtherShape => page(
            "Your issues are in a database that this Nonlinear can’t use",
            format!(
                "It isn’t built the way this version builds it. A version from before the first \
                 release made it, or another program changed it. {CHANGED_NOTHING}"
            ),
            steps([
                "If you still have the Nonlinear that you used before, quit this one and open that.",
                "If another program changed nonlinear.db, put back the one from before that.",
                TRY_AGAIN,
            ]),
            at,
        ),
        CantUse::UpgradeSpace {
            needed,
            missing_log,
        } => {
            let mut words = format!(
                "To update your database, Nonlinear needs about {needed} free on the disk with \
                 its data folder. The update hasn’t started."
            );
            if *missing_log {
                words.push_str(
                    " Part or all of the log nonlinear.db-wal was missing. Your newest work may \
                     be missing too. Keep any copy of the log that turns up.",
                );
            }
            page(
                title(when),
                words,
                steps([
                    "Free up space on that disk. Keep everything in Nonlinear’s folder.",
                    TRY_AGAIN,
                ]),
                at,
            )
        }
        CantUse::UnsafeDisk => page(
            title(when),
            "The disk that its folder is on can’t keep your issues safe. That is so with some \
             disks in a network."
                .into(),
            steps([
                "Move the folder to this Mac, or to a disk that is connected to it.",
                TRY_AGAIN,
            ]),
            at,
        ),
        CantUse::FolderMoved => {
            let words = "Its folder, or the database in it, was moved or replaced while Nonlinear \
                         was running. So it stopped.";
            let todo = if at.is_there {
                // Then it was the database.
                vec![
                    "Look in the Trash. If nonlinear.db is there, select it, and choose File > Put \
                     Back."
                        .into(),
                    format!(
                        "If you moved or replaced it yourself, press “{}”, and put back what was \
                         there.",
                        WayOut::ShowFolder.label()
                    ),
                    TRY_AGAIN.into(),
                ]
            } else {
                steps_to_put_it_back(at)
            };
            quit_first(page_with_the_place(title(when), words.into(), todo, at))
        }
        CantUse::LogMoved { all_is_saved } => log_moved(*all_is_saved, at, when),
    }
}

fn quit_first(mut problem: Problem) -> Problem {
    problem.small.push(line(
        "Next time, quit Nonlinear before you change something in its folder.",
    ));
    problem
}

fn already_open(at: &Place) -> Problem {
    // No program for a Terminal opens the everyday folder.
    let other = if at.is_everyday {
        "Quit the other one. Look for a second N in the menu bar: it may have no window."
    } else {
        "Quit the other one. It can be an app: look for a second N in the menu bar. Or it is \
         nonlinear-server in a Terminal window: press Control-C there."
    };
    Problem {
        title: "Nonlinear is already open",
        words: format!(
            "Another copy of Nonlinear has your issues open, and two at once could spoil them. So \
             this one didn’t start. {CHANGED_NOTHING}"
        ),
        steps: steps([other, TRY_AGAIN]),
        ways_out: vec![WayOut::TryAgain, WayOut::Quit],
        small: vec![line("If you can’t find it, restart the Mac.")],
    }
}

fn odd_file(name: &str, is: Odd, at: &Place) -> Problem {
    let (what, todo) = match is {
        Odd::Link => (
            "is a link. Nonlinear doesn’t follow it, because it could lead to somebody else’s \
             data",
            "If the link leads to your own issues, put the file itself in its place. If not, move \
             the link out of the folder, and keep it.",
        ),
        Odd::NoFile => (
            "isn’t a file that Nonlinear can use. It may be a folder with that name",
            "Move it out of the folder, and keep it.",
        ),
        Odd::SecondName => (
            "is the same file as one in another place. A change here would change that one too",
            "Duplicate the file in the Finder. Move the first one out of the folder, keep it, and \
             give the copy its name.",
        ),
    };
    page(
        title(When::AtTheStart),
        format!(
            "Something is wrong with {name} in Nonlinear’s folder: it {what}. {CHANGED_NOTHING}"
        ),
        steps([todo, TRY_AGAIN]),
        at,
    )
}

fn without_its_database(lacking: Lacking, at: &Place) -> Problem {
    let what = match lacking {
        Lacking::Missing => "missing",
        Lacking::Empty => "empty",
    };
    let words = format!(
        "{}, but the database with your issues is {what}. A file beside it still has some of your \
         newest work, so leave everything in there as it is. {CHANGED_NOTHING}",
        what_the_folder_has(at.remains)
    );
    let instead = by_hand_or_elsewhere(at.remains);
    let small = vec![
        if_you_moved_it(at.remains, at),
        line_to_try_again(
            format!("Only if it is gone for good, {instead} Then "),
            format!(".{}", once_it_runs(at.remains)),
        ),
    ];
    database_is_gone(words, small)
}

fn without_its_log(lacking: Lacking, at: &Place) -> Problem {
    let what = match lacking {
        Lacking::Missing => "gone",
        Lacking::Empty => "empty",
    };
    let mut problem = page(
        "Some of your newest work is missing",
        format!(
            "It was in the file nonlinear.db-wal in Nonlinear’s folder, and that is {what}. If \
             Nonlinear started now, that work would be lost. {CHANGED_NOTHING}"
        ),
        steps([
            "Close every other program that has the database open.",
            // Nobody can tell from the files whether it does.
            "If nonlinear.db is still the one that you had, put nonlinear.db-wal back. Look in \
             the Trash too.",
            TRY_AGAIN,
        ]),
        at,
    );
    problem.small.insert(
        0,
        line_to_try_again(
            "If you have put a backup or another nonlinear.db there, leave nonlinear.db-wal out: \
             it belongs to the old one, and could spoil the new one. Move nonlinear.db-shm out of \
             the folder too, keep it, and ",
            ". Do the same if nonlinear.db-wal is gone for good. Nonlinear then goes on without \
             that work.",
        ),
    );
    problem
}

fn log_moved(all_is_saved: bool, at: &Place, when: When) -> Problem {
    const WHAT: &str = "The file nonlinear.db-wal in its folder, where new work is kept first, was \
                        moved or replaced while Nonlinear was running.";
    if all_is_saved {
        let words =
            format!("{WHAT} So Nonlinear saved everything into the database itself, and stopped.");
        let todo = steps(["Leave the old file where it is now.", TRY_AGAIN]);
        return quit_first(page(title(when), words, todo, at));
    }
    let words = format!("{WHAT} So it stopped. Some of the newest work may be only in that file.");
    let todo = steps(["Put the old file back. Look in the Trash too.", TRY_AGAIN]);
    quit_first(page(title(when), words, todo, at))
}

/// What a copy for tests says that can't go on. Trying again would change nothing: it was started
/// in the wrong way.
fn of_a_test(words: String) -> Problem {
    Problem {
        title: "This copy of Nonlinear is for tests",
        words: format!("{words} {CHANGED_NOTHING}"),
        steps: steps([
            "Quit this copy.",
            "Open the Nonlinear that you use every day.",
        ]),
        ways_out: vec![WayOut::Quit],
        small: vec![line(
            "Whoever works on Nonlinear finds in AGENTS.md how a copy for tests is started.",
        )],
    }
}

/// Nonlinear was started in a way that can't work. No window of ours can change that.
pub fn wrongly_started(wrong: &Wrong) -> Problem {
    match wrong {
        #[cfg(not(feature = "everyday"))]
        Wrong::NoFolder => of_a_test(
            "It doesn’t open the issues that you use every day, and nobody told it which others \
             to open."
                .into(),
        ),
        // Whoever named a port did it in a Terminal.
        Wrong::Port => Problem {
            title: title(When::AtTheStart),
            words: wrong.to_string(),
            steps: Vec::new(),
            ways_out: vec![WayOut::Quit],
            small: vec![line(WITHOUT_IT)],
        },
    }
}

/// A copy for tests was given a folder that it never opens.
pub fn not_for_tests(folder: &Path) -> Problem {
    of_a_test(format!(
        "It can’t use the folder that it was given:\n{}\nThat is the one with the issues that you \
         use every day, or a path that can’t be used.",
        folder.display()
    ))
}

/// The server has ended, and something in it still waits for the disk. This doesn't ask the disk
/// for anything.
pub fn still_finishing() -> Problem {
    Problem {
        title: "Nonlinear isn’t ready yet",
        words: "It is still finishing something from before, and waits for the disk.".into(),
        steps: steps([
            "If your issues are on another disk, check that it is connected.",
            TRY_AGAIN,
        ]),
        ways_out: vec![WayOut::TryAgain, WayOut::Quit],
        small: vec![line(WITHOUT_IT)],
    }
}

#[cfg(test)]
#[path = "reasons_tests.rs"]
mod reasons_tests;

pub fn after_failed_exchange(running: bool) -> &'static str {
    if running {
        "Nonlinear has started again as it was."
    } else {
        "Nonlinear couldn’t start again. Follow the steps in its window."
    }
}
