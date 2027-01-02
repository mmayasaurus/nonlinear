//! The tree in Docs order, spending the space on the upper levels first.

use std::collections::HashMap;

use nonlinear_wire::{MapLine, PageLine, PageMap, Show};

use crate::{Actor, CoreError, Ctx, Store, pages, views::shown};

impl Store {
    pub fn page_map(&self, ctx: &Ctx, name: Option<&str>, all: bool) -> Result<PageMap, CoreError> {
        self.read(|conn| {
            crate::crew::still_here(conn, ctx.actor)?;
            let settings = super::settings(conn)?;
            if !settings.enabled || !settings.map {
                let way = if settings.enabled {
                    "The page map is off. The owner can turn on “Include the page map” in Settings > Search > More options."
                } else {
                    "The page map is off. The owner can turn on “Search and briefings” in Settings > Search."
                };
                return Err(CoreError::Invalid(way.into()));
            }
            let mut lines = Vec::new();
            pages::visit(
                conn,
                ctx,
                self.now(),
                |page, _, text, outside, _, writers, creator| {
                    let (begins, range) = pages::first_sentence(text);
                    let authors = if begins.is_empty() {
                        vec![shown(conn, creator.into())?]
                    } else {
                        super::sources::page_writers(conn, text, writers, range, &[])?
                    };
                    lines.push(MapLine {
                        page,
                        begins,
                        authors,
                        links: 0,
                        depth: 0,
                        more: 0,
                        outside,
                    });
                    Ok(())
                },
            )?;
            let index: HashMap<_, _> = lines
                .iter()
                .enumerate()
                .map(|(i, l)| (l.page.id, i))
                .collect();
            let mut roots = Vec::new();
            let mut children = vec![Vec::new(); lines.len()];
            for (i, line) in lines.iter().enumerate() {
                if let Some(parent) = line.page.parent {
                    if let Some(&at) = index.get(&parent) {
                        children[at].push(i);
                    }
                } else if name.is_none() {
                    roots.push(i);
                }
            }
            if let Some(name) = name {
                let id = match name.parse::<i64>() {
                    Ok(number) => number,
                    Err(_) => PageLine::named(name, lines.iter().map(|l| &l.page), "non")
                        .map_err(CoreError::Invalid)?,
                };
                let at = index.get(&id).ok_or_else(|| {
                    CoreError::NotFound(
                        "Page not found. Run non pages and use the page number.".into(),
                    )
                })?;
                roots.push(*at);
            }
            // Count a source page once, even if it links under two old titles.
            // A link from another branch still counts when we zoom in.
            let mut links = conn.prepare_cached(
                "SELECT DISTINCT page_id,to_page FROM page_links WHERE to_page IS NOT NULL",
            )?;
            let mut rows = links.query([])?;
            while let Some(row) = rows.next()? {
                if index.contains_key(&row.get::<_, i64>(0)?)
                    && let Some(&at) = index.get(&row.get::<_, i64>(1)?)
                {
                    lines[at].links += 1;
                }
            }
            let reader = match ctx.actor {
                Actor::Crew(_) => Some(shown(conn, ctx.actor.author()?)?),
                _ => None,
            };
            let limit = if all { 0 } else { settings.map_bytes };
            Ok(tree(
                &Show::new(reader.as_deref()),
                lines,
                roots,
                &children,
                limit,
            ))
        })
    }
}

fn tree(
    show: &Show,
    mut lines: Vec<MapLine>,
    roots: Vec<usize>,
    children: &[Vec<usize>],
    limit: usize,
) -> PageMap {
    let mut order: Vec<_> = roots.iter().map(|&i| (i, None)).collect();
    let mut next = 0;
    while let Some(&(i, _)) = order.get(next) {
        for &child in &children[i] {
            lines[child].depth = lines[i].depth + 1;
            order.push((child, Some(i)));
        }
        next += 1;
    }
    let mut shown = vec![false; lines.len()];
    let mut omitted = 0;
    if limit == 0 {
        shown.fill(true);
    } else {
        // Start with every branch folded. Adding a page moves its descendants
        // from its parent's count to its own.
        for &(i, parent) in order.iter().rev() {
            let inside = 1 + lines[i].more;
            match parent {
                Some(p) => lines[p].more += inside,
                None => omitted += inside,
            }
        }
        let footer = |n| PageMap::rest(n).len() + usize::from(n > 0);
        let size = |line: &MapLine| show.map_line(line).len() + 1;
        let mut used = footer(omitted);
        for (i, parent) in order {
            let inside = 1 + lines[i].more;
            let mut bytes = used + size(&lines[i]);
            if let Some(p) = parent {
                bytes -= size(&lines[p]);
                lines[p].more -= inside;
                bytes += size(&lines[p]);
            } else {
                bytes = bytes - footer(omitted) + footer(omitted - inside);
            }
            if bytes > limit {
                if let Some(p) = parent {
                    lines[p].more += inside;
                }
                break;
            }
            if parent.is_none() {
                omitted -= inside;
            }
            shown[i] = true;
            used = bytes;
        }
    }
    let mut map = PageMap {
        lines: Vec::new(),
        omitted,
    };
    let mut stack: Vec<_> = roots.into_iter().rev().collect();
    while let Some(i) = stack.pop() {
        if shown[i] {
            map.lines.push(lines[i].clone());
            stack.extend(children[i].iter().rev());
        }
    }
    map
}
