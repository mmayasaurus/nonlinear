import type { StatusView } from '../../wire/StatusView.ts'

// What each kind of status means, in plain words. A team gives its statuses any name. What
// happens in each one goes by its kind.

const meanings: Readonly<Record<string, string>> = {
  triage: 'New, and you haven’t looked yet',
  backlog: 'Not now, maybe later',
  todo: 'Ready for somebody to claim',
  progress: 'Somebody has claimed it',
  review: 'Its pull request is open',
  needs_check: 'Finished, and somebody has to look at it',
  done: 'Finished and checked',
  canceled: 'It won’t be done',
  duplicate: 'Another issue is about the same thing',
}
export const meansOf = (kind: string): string => meanings[kind] ?? ''

/** The kinds that a new status can be like, in the order of an issue's way. */
export const newKinds = ['backlog', 'todo', 'progress', 'review', 'needs_check', 'done', 'canceled'] as const

/** Nonlinear puts issues into these by itself, so one status of each has to show. The server
    holds that too: `NEEDED` in crates/core/src/team_settings.rs. */
const needed: ReadonlySet<string> = new Set(['todo', 'progress', 'needs_check', 'done'])

/** Whether hiding this one would leave an issue with nowhere to go. */
export function hasToShow(status: StatusView, all: readonly StatusView[]): boolean {
  return needed.has(status.kind) && !all.some(({ id, kind, hidden }) => id !== status.id && kind === status.kind && !hidden)
}

/** The place that a status gets when it is dropped right before or after another one, counted as
    the server does it: without itself. Nothing if it stands there already. */
export function placeAfterDrop(all: readonly { id: number }[], moved: number, target: number, where: 'before' | 'after'): { from: number; to: number } | undefined {
  const from = all.findIndex(({ id }) => id === moved)
  const at = all.filter(({ id }) => id !== moved).findIndex(({ id }) => id === target)
  if (from < 0 || at < 0) return undefined
  const to = where === 'before' ? at : at + 1
  return to === from ? undefined : { from, to }
}
