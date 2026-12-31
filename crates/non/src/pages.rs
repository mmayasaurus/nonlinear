//! A page name is resolved only among the pages this caller can see.
use nonlinear_wire::{
    Checked, NewPage, Op, PageLine, PageVersion, PageView, Show, WritePage, Wrote, by_an_agent,
    name_key, quoted, quoted_by,
};

use crate::args::{Command, PageCommand, PageText};
use crate::commands::Ready;
use crate::ending::{Done, Failed};

fn passage<'a>(show: &Show, text: &str, writers: impl Iterator<Item = &'a String>) -> String {
    let mut authors = writers.filter_map(|name| show.another(name));
    let first = authors.next();
    let mut lines: Vec<_> = authors.map(by_an_agent).collect();
    lines.push(quoted_by(text, false, first));
    lines.join("\n")
}

fn markdown(words: &PageText) -> Result<String, Failed> {
    words.text.clone().ok_or_else(|| {
        Failed::new("Supply the Markdown as text, on standard input or with --file.")
    })
}

impl Ready {
    fn page_id(&mut self, cmd: &Command, title: &str) -> Result<i64, Failed> {
        if let Ok(id) = title.parse() {
            return Ok(id);
        }
        let lines: Vec<PageLine> = self.before(
            cmd,
            Op::Pages {
                project: None,
                words: String::new(),
            },
        )?;
        let key = name_key(title);
        let mut matching = lines.iter().filter(|p| name_key(&p.name) == key);
        let page = matching
            .next()
            .ok_or_else(|| Failed::new("Page not found. Run non pages and use the page number."))?;
        if matching.next().is_some() {
            return Err(Failed::new(
                "Several pages have that title. Run non pages and use the page number.",
            ));
        }
        Ok(page.id)
    }

    pub(crate) fn pages(&mut self, cmd: &Command) -> Result<Done, Failed> {
        let Command::Page {
            what,
            page,
            section,
            version,
            raw,
        } = cmd
        else {
            let Command::Pages { words, project } = cmd else {
                return Err(Failed::new("Use non pages to list pages."));
            };
            return self.look(
                cmd,
                Op::Pages {
                    project: *project,
                    words: words.join(" "),
                },
                |_, lines: Vec<PageLine>| {
                    if lines.is_empty() {
                        return "No pages found. Try a different search.".into();
                    }
                    lines
                        .iter()
                        .map(|p| format!("{}  {}", p.id, quoted("", &p.name)))
                        .collect::<Vec<_>>()
                        .join("\n")
                },
            );
        };
        match what {
            None => {
                let page = self.page_id(
                    cmd,
                    page.as_deref()
                        .ok_or_else(|| Failed::new("Give a page title or number."))?,
                )?;
                self.look(
                    cmd,
                    Op::Page {
                        page,
                        version: *version,
                        section: section.clone(),
                    },
                    |show, p: PageView| {
                        if *raw {
                            return p.text;
                        }
                        let mut lines = vec![
                            format!("Page {page}, version {}.", p.version),
                            quoted("", &p.line.name),
                            format!("Saved by {}.", show.who(&p.line.writer)),
                        ];
                        if version.is_none() {
                            if let Some(owner) = &p.line.owner {
                                lines.push(format!("Maintained by {}.", show.who(owner)));
                            }
                            lines.push(match p.line.checked {
                                Checked::No => "Not checked yet.".into(),
                                Checked::Until(None) => "Checked.".into(),
                                Checked::Until(Some(day)) => format!("Checked until {day}."),
                                Checked::Due(day) => format!("Due for review since {day}."),
                                Checked::ChangedSince { by } => {
                                    format!("Changed since the last check by {}.", show.who(&by))
                                }
                                Checked::Wrong { words, by, .. } => format!(
                                    "Needs review, reported by {}.\n{}",
                                    show.who(&by),
                                    quoted_by(&words, false, show.another(&by)),
                                ),
                            });
                        }
                        lines.push("--- Markdown ---".into());
                        let writers = p
                            .writers
                            .iter()
                            .chain((!p.writers.contains(&p.line.writer)).then_some(&p.line.writer));
                        lines.push(passage(show, &p.text, writers));
                        lines.join("\n")
                    },
                )
            }
            Some(PageCommand::New {
                words,
                parent,
                project,
            }) => {
                let parent = parent
                    .as_deref()
                    .map(|title| self.page_id(cmd, title))
                    .transpose()?;
                let new = NewPage {
                    name: words.page.clone(),
                    project: *project,
                    parent,
                    text: markdown(words)?,
                    private: false,
                };
                self.change(cmd, Op::NewPage(new), |_, id: i64| {
                    format!("Created page {id}. Read it with non page {id}.")
                })
            }
            Some(PageCommand::Versions { page }) => {
                let page = self.page_id(cmd, page)?;
                self.look(
                    cmd,
                    Op::PageVersions { page },
                    |show, list: Vec<PageVersion>| {
                        list.iter()
                            .map(|v| {
                                format!(
                                    "Version {}  {}{}",
                                    v.version,
                                    show.who(&v.author),
                                    if matches!(v.how, nonlinear_wire::PageHow::NotTaken) {
                                        " (proposal)"
                                    } else {
                                        ""
                                    }
                                )
                            })
                            .collect::<Vec<_>>()
                            .join("\n")
                    },
                )
            }
            Some(PageCommand::Check { page, until, how }) => {
                let page = self.page_id(cmd, page)?;
                self.change(
                    cmd,
                    Op::CheckPage {
                        page,
                        until: until.clone(),
                        how: how.clone(),
                    },
                    |_, (): ()| format!("Checked page {page}."),
                )
            }
            Some(
                PageCommand::Write { words, section, .. }
                | PageCommand::Add {
                    words,
                    under: section,
                },
            ) => {
                let page = self.page_id(cmd, &words.page)?;
                let write = WritePage {
                    page,
                    text: markdown(words)?,
                    section: section.clone(),
                    append: matches!(what, Some(PageCommand::Add { .. })),
                    take_out: matches!(what, Some(PageCommand::Write { take_out: true, .. })),
                    beside: matches!(what, Some(PageCommand::Write { beside: true, .. })),
                    ..Default::default()
                };
                let done = self.change(cmd, Op::WritePage(write), |show, result: Wrote| match result {
                    Wrote::Done { beside, .. } if !beside.is_empty() => format!("Saved page {page}. The owner can review the conflicting text beside it."),
                    Wrote::Done { .. } => format!("Saved page {page}."),
                    Wrote::WhichStart => format!("Sign on and read the page with non page {page} before writing it."),
                    Wrote::LeavesOut { pieces, writers, .. } => {
                        let parts = pieces.iter().zip(&writers)
                            .map(|(piece, by)| quoted_by(piece, false, show.another(by)))
                            .collect::<Vec<_>>().join("\n");
                        format!("The page is unchanged. To remove these passages, repeat the write with --take-out.\n{parts}")
                    }
                    Wrote::Moved { places, writers, .. } => {
                        let parts = places
                            .iter().zip(&writers)
                            .map(|(p, by)| {
                                let now = passage(show, p.now.as_deref().unwrap_or(""), by.iter());
                                format!("On the page now\n{now}\nYour text\n{}", quoted("", p.text.as_deref().unwrap_or("")))
                            })
                            .collect::<Vec<_>>()
                            .join("\n");
                        format!("Read non page {page} and revise your text, or repeat the write with --beside.\n{parts}")
                    }
                })?;
                if done.ok.get("done").is_some() {
                    Ok(done)
                } else {
                    Err(Failed {
                        message: done.text,
                        detail: done.ok,
                        notice: done.notice.map(Box::new),
                        ..Default::default()
                    })
                }
            }
        }
    }
}
