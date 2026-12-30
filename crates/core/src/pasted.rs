//! Reading a list for the window. The command reads the same lines without a database.

pub use nonlinear_wire::pasted::{ListPreview, Listed, read};

use crate::duplicates;
use crate::sizes::{ATTACH, WHOLE, at_most, at_once};
use crate::teams::team_id;
use crate::{CoreError, Store};

impl Store {
    /// Look up all the titles against the same copy, before anything is chosen.
    pub fn read_list(&self, team: &str, text: &str) -> Result<Vec<ListPreview>, CoreError> {
        at_most(WHOLE, text, "A list", ATTACH)?;
        let lines = read(text);
        at_once(lines.len(), "lines")?;
        let now = self.now();
        self.read(|conn| {
            let team = team_id(conn, team)?;
            let titles: Vec<_> = lines
                .iter()
                .map(|line| (team, line.title.as_str(), None))
                .collect();
            let matches = duplicates::likely(conn, now, &titles)?;
            Ok(lines
                .into_iter()
                .zip(matches)
                .map(|(line, found)| ListPreview {
                    line,
                    duplicates: found.into_iter().map(|issue| issue.id).collect(),
                })
                .collect())
        })
    }
}
