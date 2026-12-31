//! Try the real undo newest first, inside a savepoint. In particular the second edit
//! of a field must be gone before we ask whether the first one would overwrite anything.
use crate::undo::{mark_of, undo};
use crate::{Actor, CoreError, Ctx, Ms, Store, Tx};
use nonlinear_wire::{MovedOn, UndoAll};
use serde_json::json;

impl Store {
    /// Without a mark, only look. If anything on the list changed, return the new list
    /// without doing any of it. The owner must choose later edits again.
    pub fn undo_since(
        &self,
        ctx: &Ctx,
        crew: i64,
        since: Ms,
        before: Option<i64>,
        accept: Option<(&str, &[i64])>,
    ) -> Result<UndoAll, CoreError> {
        if ctx.actor != Actor::Owner {
            return Err(CoreError::Forbidden(
                "Only the owner can undo an agent’s changes.".into(),
            ));
        }
        let mut ctx = ctx.clone();
        if accept.is_none() {
            ctx.request_id = None;
        }
        self.write(&ctx, "undo_since", &(crew, since, before, accept), |tx| {
            let (shown, also) = accept.unwrap_or_default();
            crate::sizes::at_once(also.len(), "changes")?;
            let at = crate::store::newest_event(tx.conn)?;
            let checks = crate::inbox::to_check(tx.conn, false)?;
            let mut steps = Vec::new();
            // First try the list as shown. A choice can reveal an earlier edit by the
            // owner. In that case roll everything back and show the question it raises.
            let mut all = tx.record(false, || preview(tx, crew, since, before, &[], &mut steps))?;
            let apply = |steps: &[(i64, Option<String>)]| {
                tx.try_record(|| {
                    for (event, mark) in steps {
                        if mark.is_some() && !also.contains(event) {
                            continue;
                        }
                        let done = undo(tx, *event, mark.as_deref())?;
                        if done.events.is_empty() {
                            return Err(CoreError::Invalid(done.message));
                        }
                    }
                    Ok(())
                })
            };
            let refresh = if shown != all.shown {
                true
            } else {
                match apply(&steps) {
                    Ok(()) => false,
                    Err(CoreError::ChangedSince { .. } | CoreError::Invalid(_))
                        if !also.is_empty() && !tx.conn.is_autocommit() =>
                    {
                        true
                    }
                    Err(e) => return Err(e),
                }
            };
            if refresh {
                if also.is_empty() {
                    return Ok(all);
                }
                steps.clear();
                all = tx.record(false, || preview(tx, crew, since, before, also, &mut steps))?;
                if shown != all.shown {
                    return Ok(all);
                }
                apply(&steps)?;
            }
            all.events = crate::undo_rules::events_of_step(tx.conn, at)?;
            if !all.events.is_empty() {
                crate::inbox::count_anew(tx, at + 1, &checks)?;
            }
            Ok(all)
        })
    }
}

fn preview(
    tx: &Tx,
    crew: i64,
    since: Ms,
    before: Option<i64>,
    also: &[i64],
    steps: &mut Vec<(i64, Option<String>)>,
) -> Result<UndoAll, CoreError> {
    let (lines, left) = crate::history::by_agent(tx.conn, crew, since, before)?;
    let mut all = UndoAll {
        left,
        before: lines.last().map(|line| line.step.unwrap_or(line.event)),
        ..Default::default()
    };
    let mut lines = lines.as_slice();
    while let Some(first) = lines.first() {
        let count = lines
            .iter()
            .take_while(|line| line.step.unwrap_or(line.event) == first.step.unwrap_or(first.event))
            .count();
        let (group, rest) = lines.split_at(count);
        lines = rest;
        // Taking back a later undo can make this step eligible again.
        let Some(line) = group
            .iter()
            .find(|line| line.by != "system" && (line.can_undo || line.undone))
        else {
            all.cant.extend(
                group
                    .iter()
                    .map(|line| (line.clone(), line.why_not.clone().unwrap_or_default())),
            );
            continue;
        };
        let event = line.event;
        let result = tx.try_record(|| undo(tx, event, None));
        if tx.conn.is_autocommit() {
            return Err(CoreError::Internal(
                "The preview stopped. Check the disk and try again.".into(),
            ));
        }
        let reason = match result {
            Ok(done) if done.events.is_empty() => done.message,
            Ok(_) => {
                steps.push((event, None));
                all.back.extend_from_slice(group);
                continue;
            }
            Err(CoreError::ChangedSince { changed, shown }) => {
                if also.contains(&event) {
                    let done = tx.try_record(|| undo(tx, event, Some(&shown)))?;
                    if done.events.is_empty() {
                        all.cant.extend(
                            group
                                .iter()
                                .map(|line| (line.clone(), done.message.clone())),
                        );
                        continue;
                    }
                }
                for (index, change) in changed.into_iter().enumerate() {
                    let mut target = None;
                    let mut moved = None;
                    for item in group
                        .iter()
                        .filter(|item| item.issue.as_ref() == Some(&change.what))
                    {
                        if item.what == "issue.team" {
                            // A move can also change the status, project and labels.
                            moved = Some(item);
                        }
                        if let Some((_, field)) = crate::edit_rules::changed_by(&item.what)
                            && change.field == Some(field)
                        {
                            if field == crate::Field::Own
                                && !crate::own_fields::is_about(
                                    tx.conn,
                                    item.event,
                                    &change.called,
                                )?
                            {
                                continue;
                            }
                            target = Some(item);
                            break;
                        }
                    }
                    // A team move records the new issue ID. Show the move separately.
                    let source = target.or(moved).unwrap_or(line);
                    let together = (index == 0 && group.len() > 1).then(|| {
                        group
                            .iter()
                            .filter(|other| target.is_none_or(|item| other.event != item.event))
                            .cloned()
                            .collect()
                    });
                    all.moved_on.push(MovedOn {
                        event,
                        issue: source.issue.clone(),
                        set: target.and_then(|item| item.after.clone()),
                        automated: source.by == "system",
                        changed: change,
                        together,
                    });
                }
                steps.push((event, Some(shown)));
                continue;
            }
            Err(
                e @ (CoreError::Internal(_)
                | CoreError::CantUse { .. }
                | CoreError::GoingBack
                | CoreError::Stopping),
            ) => return Err(e),
            Err(e) => e.to_string(),
        };
        all.cant
            .extend(group.iter().map(|line| (line.clone(), reason.clone())));
    }
    all.shown = mark_of(
        &[],
        Some(crew),
        vec![json!([since, before, all, steps]).to_string()],
    );
    Ok(all)
}
