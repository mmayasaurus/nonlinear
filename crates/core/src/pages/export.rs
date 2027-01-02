//! Read a whole branch at one moment, before opening the folder picker.
use super::tree::{LIVE, find};
use crate::{Actor, CoreError, Ctx, Store};

pub struct PageForExport {
    pub id: i64,
    pub parent: Option<i64>,
    pub name: String,
    pub text: String,
    /// Those that the text shows.
    pub files: Vec<super::FileForExport>,
}

impl Store {
    pub fn pages_for_export(
        &self,
        ctx: &Ctx,
        page: Option<i64>,
    ) -> Result<Vec<PageForExport>, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can export pages.".into(),
            ));
        }
        self.read(|c| {
            if let Some(id) = page {
                find(c, ctx, id, self.now(), false)?;
            }
            // Pages that agents can't see, or only some of them, must be selected explicitly. Children follow
            // their parent.
            let mut q = c.prepare(&format!(
                "{LIVE}, branch(id,depth,root_private) AS (
                SELECT id,0,rights='none' OR for_some FROM live_pages WHERE id=?1 OR (?1 IS NULL AND parent_id IS NULL AND rights<>'none' AND NOT for_some)
                UNION ALL SELECT p.id,depth+1,b.root_private FROM branch b JOIN live_pages p ON p.parent_id=b.id
                WHERE (p.rights<>'none' AND NOT p.for_some) OR b.root_private)
                SELECT p.id,p.parent_id,p.name,t.text FROM branch b JOIN pages p ON p.id=b.id
                JOIN page_versions v ON v.page_id=p.id AND v.version=p.current_version
                JOIN page_texts t USING(sha) ORDER BY b.depth,p.id"
            ))?;
            let mut pages = q
                .query_map([page], |r| {
                    Ok(PageForExport {
                        id: r.get(0)?,
                        parent: r.get(1)?,
                        name: r.get(2)?,
                        text: r.get(3)?,
                        files: Vec::new(),
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            for page in &mut pages {
                page.files = super::files::files_to_export(c, page.id, &page.text)?;
            }
            Ok(pages)
        })
    }
}
