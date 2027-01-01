//! Search results for the terminal and MCP. The server ranks and limits them.

use nonlinear_wire::{Finds, Hit, How, Op, Show, for_a_shell, quoted};
use serde_json::Value;

use crate::args::Command;
use crate::commands::Ready;
use crate::ending::{Done, Failed};

impl Ready {
    pub(crate) fn find(
        &mut self,
        command: &Command,
        words: &[String],
        words_only: bool,
        limit: Option<usize>,
    ) -> Result<Done, Failed> {
        let asked = words.join(" ");
        let how = if words_only { How::Words } else { How::Best };
        let op = Op::Find {
            words: asked.clone(),
            limit,
            how,
            expand: limit == Some(0),
        };
        let mut again: Vec<_> = words.iter().map(|word| for_a_shell(word)).collect();
        if words.iter().any(|word| word.starts_with('-')) {
            again.insert(0, "--".into());
        }
        let mode = if words_only { " --words" } else { "" };
        let all = format!(
            "{} search{mode} --limit 0 {}",
            self.show.non,
            again.join(" ")
        );
        let mut more = false;
        let answer = self.look(command, op, |show, found: Finds| {
            more = found.more > 0 || !found.more_from.is_empty();
            let mut text = results(show, &asked, &found);
            if more {
                let count = found.hits.len();
                text.push_str(&format!(
                    "\n\nThere are more than these {count}. All of them: {all}"
                ));
            }
            text
        });
        match answer {
            Ok(mut done) => {
                done.more = more.then_some(all);
                Ok(done)
            }
            // Only an older server that doesn't know Find gets the old call.
            Err(error)
                if error.detail["why"]
                    .as_str()
                    .is_some_and(|why| why.contains("unknown variant `find`")) =>
            {
                self.look_at_some(
                    command,
                    (limit.unwrap_or(20), all),
                    |limit| Op::Search {
                        words: asked,
                        limit,
                    },
                    |show, hits: Vec<Hit>, _| {
                        if hits.is_empty() {
                            "Nothing fits. Try fewer or different words.".into()
                        } else {
                            format!(
                                "By words only. This server uses the earlier search.\n\n{}",
                                show.hits(&hits)
                            )
                        }
                    },
                )
            }
            Err(error) => Err(error),
        }
    }
}

fn results(show: &Show, asked: &str, found: &Finds) -> String {
    let mut parts = Vec::new();
    if found.reading_pdfs == Some(true) {
        parts.push("PDFs are still being read. Search again in a moment.".into());
    }
    if let Some(why) = &found.by_words_only {
        parts.push(format!("By words only. {why}"));
    }
    if let Some(progress) = &found.progress
        && progress.failed > 0
    {
        let passages = nonlinear_wire::counted(progress.failed, "passage");
        let object = if progress.failed == 1 { "it" } else { "them" };
        parts.push(format!(
            "{passages} couldn’t be read by meaning. Words still find {object}."
        ));
    }
    let count = found.hits.len();
    if count == 0 {
        parts.push("Nothing fits. Try fewer or different words.".into());
        if let Some(closest) = &found.closest {
            parts.push(format!("Closest by words\n{}", show.find_hit(closest)));
        }
    } else {
        let count = found.total.max(count);
        let verb = if count == 1 { "fits" } else { "fit" };
        parts.push(format!("{count} {verb}.\n{}", quoted("Search for ", asked)));
        for (i, hit) in found.hits.iter().enumerate() {
            parts.push(format!("{}. {}", i + 1, show.find_hit(hit)));
        }
    }
    for (author, count) in &found.more_from {
        parts.push(format!(
            "{count} more from the same outside author.\n{}",
            quoted("", author)
        ));
    }
    parts.join("\n\n")
}

/// Keep the list and its original fields for scripts. The timestamp already
/// uses `at`, so the exact passage has a separate name.
pub(crate) fn as_json(document: &mut Value) {
    if document["ok"].is_array() {
        return;
    }
    let mut answer = document["ok"].take();
    document["total"] = serde_json::json!(answer["total"]);
    let mut hits = answer["hits"].take();
    if let Some(hits) = hits.as_array_mut() {
        for found in hits {
            let mut hit = found["hit"].take();
            hit["at_place"] = found["at"].take();
            for field in ["heading", "why", "checked"] {
                hit[field] = found[field].take();
            }
            *found = hit;
        }
    }
    document["ok"] = hits;
    for field in [
        "by_words_only",
        "closest",
        "more_from",
        "progress",
        "reading_pdfs",
    ] {
        document[field] = answer[field].take();
    }
}
