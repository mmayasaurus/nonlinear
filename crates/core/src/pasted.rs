//! Reading a list for the window. The command reads the same lines without a database.

pub use nonlinear_wire::pasted::{ListPreview, Listed, read};

use crate::duplicates;
use crate::issues::issue_name;
use crate::teams::team_id;
use crate::{CoreError, Store};

impl Store {
    /// Look up all the titles against the same copy, before anything is chosen.
    pub fn read_list(&self, team: &str, text: &str) -> Result<Vec<ListPreview>, CoreError> {
        let lines = read(text);
        let now = self.now();
        self.read(|conn| {
            let team = team_id(conn, team)?;
            lines
                .into_iter()
                .map(|line| {
                    let ids = duplicates::alike(conn, now, team, &line.title, None)?;
                    let duplicates = ids
                        .into_iter()
                        .map(|id| issue_name(conn, id))
                        .collect::<Result<_, _>>()?;
                    Ok(ListPreview { line, duplicates })
                })
                .collect()
        })
    }
}
