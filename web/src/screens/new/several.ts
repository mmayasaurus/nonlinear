import { few } from '../../parts/listed.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { ListPreview } from '../../wire/ListPreview.ts'
import type { MadeIssue } from '../../wire/MadeIssue.ts'
import type { MadeNow } from '../../wire/MadeNow.ts'
import type { NewIssue } from '../../wire/NewIssue.ts'
import { oneLine, toNewIssue, type IssueDraft, type ListTicks } from './draft.ts'

// Several issues out of one pasted text. The core parses the lines (`WindowOp::ReadList`);
// this tracks which ones are ticked and shapes them for `Op::CreateMany`.

/** Whether a pasted text spans more than one line, so it is worth asking `ReadList`. */
export function hasLineBreak(text: string): boolean {
  return /[\r\n\u2028\u2029]/.test(text)
}

/** How deep a line stands under its parents (0 for a top-level line). */
export function depthOf(lines: readonly ListPreview[], index: number): number {
  let depth = 0
  let at = lines[index]?.line.under ?? null
  const seen = new Set<number>([index])
  while (at !== null && !seen.has(at) && at >= 0 && at < lines.length) {
    seen.add(at)
    depth += 1
    at = lines[at]?.line.under ?? null
  }
  return depth
}

/** Which lines start ticked. Lines marked done in the pasted text start unticked, and so do any
    parts under an unticked parent so no part is left without its parent. */
export function initialTicks(lines: readonly ListPreview[]): boolean[] {
  const ticks: boolean[] = []
  for (const { line } of lines) {
    const parentTicked = line.under === null ? true : (ticks[line.under] ?? false)
    ticks.push(!line.ticked && parentTicked)
  }
  return ticks
}

/** Flips one line's tick. Unticking a line unticks all of its parts; ticking a part ticks every
    parent above it. */
export function toggleTick(
  lines: readonly ListPreview[],
  ticks: readonly boolean[],
  index: number,
  next = !(ticks[index] ?? false),
): boolean[] {
  if (index < 0 || index >= lines.length) return [...ticks]
  const out = [...ticks]
  if (!next) {
    const off = new Set<number>([index])
    out[index] = false
    for (let i = index + 1; i < lines.length; i += 1) {
      const under = lines[i]?.line.under ?? null
      if (under !== null && off.has(under)) {
        off.add(i)
        out[i] = false
      }
    }
    return out
  }
  out[index] = true
  let parent = lines[index]?.line.under ?? null
  const seen = new Set<number>([index])
  while (parent !== null && !seen.has(parent) && parent >= 0 && parent < lines.length) {
    seen.add(parent)
    out[parent] = true
    parent = lines[parent]?.line.under ?? null
  }
  return out
}

/** Stable key for each line by its own words (plus occurrence count if two lines share the exact
    same title), so saved ticks follow a line's words instead of its position. */
export function lineKeys(lines: readonly ListPreview[]): string[] {
  const seen = new Map<string, number>()
  return lines.map(({ line }) => {
    const words = oneLine(line.title.trim())
    const count = (seen.get(words) ?? 0) + 1
    seen.set(words, count)
    return `${String(count)} ${words}`
  })
}

/** The ticks that a list begins with, with the saved changes over them. No part stays ticked below
    a line that isn't. */
export function resolveTicks(lines: readonly ListPreview[], saved: ListTicks | undefined): boolean[] {
  const ticks = initialTicks(lines)
  if (!saved) return ticks
  const on = new Set(saved.on)
  const off = new Set(saved.off)
  for (const [i, key] of lineKeys(lines).entries()) {
    const under = lines[i]?.line.under ?? null
    ticks[i] = (on.has(key) || (ticks[i] === true && !off.has(key))) && (under === null || ticks[under] === true)
  }
  return ticks
}

/** Encodes the differences from `initialTicks` by each line's words so `picks` stays minimal. */
export function ticksToSaved(lines: readonly ListPreview[], ticks: readonly boolean[]): ListTicks | undefined {
  const keys = lineKeys(lines)
  const defaults = initialTicks(lines)
  const on: string[] = []
  const off: string[] = []
  for (let i = 0; i < lines.length; i += 1) {
    const key = keys[i]
    if (key === undefined) continue
    const want = ticks[i] ?? false
    const base = defaults[i] ?? false
    if (want && !base) on.push(key)
    else if (!want && base) off.push(key)
  }
  return on.length === 0 && off.length === 0 ? undefined : { on, off }
}

/** Shapes the ticked lines for `Op::CreateMany`. Choices from `draft` apply to every line; for a
    part, team, project and priority are left unset so the core inherits them from its parent, and
    `parent` is cleared because the parent is given by `under`. */
export function toCreateMany(
  lines: readonly ListPreview[],
  ticks: readonly boolean[],
  draft: IssueDraft,
  labels: readonly LabelView[],
  projects: Parameters<typeof toNewIssue>[2],
): { issues: NewIssue[]; under: (number | null)[] } {
  const base = toNewIssue(draft, labels, projects)
  const indexMap = new Map<number, number>()
  const issues: NewIssue[] = []
  const under: (number | null)[] = []
  for (const [i, preview] of lines.entries()) {
    if (!(ticks[i] ?? false)) continue
    const { line } = preview
    const parentIndex = line.under === null ? null : (indexMap.get(line.under) ?? null)
    const isPart = parentIndex !== null
    const issue: NewIssue = {
      ...base,
      title: line.title.trim(),
      description: line.text,
      team: isPart ? null : base.team,
      project: isPart ? null : base.project,
      priority: isPart ? 0 : base.priority,
      parent: isPart ? null : base.parent,
    }
    indexMap.set(i, issues.length)
    issues.push(issue)
    under.push(parentIndex)
  }
  return { issues, under }
}

/** Whether any ticked line already showed a likely duplicate from `ReadList`. */
export function hasShownDuplicates(lines: readonly ListPreview[], ticks: readonly boolean[]): boolean {
  return lines.some((one, i) => (ticks[i] ?? false) && one.duplicates.length > 0)
}

/** What there is of a list that was added before: how many, and the first of them by name. */
export function addedWords(made: readonly MadeIssue[]): string {
  const named = (now: MadeNow) => made.filter((one) => one.now === now).map(({ id }) => id)
  const [there, inTrash, removed] = [named('there'), named('in_trash'), named('removed')]
  const are = (ids: readonly string[]) => (ids.length === 1 ? 'is' : 'are')
  const what = there.length === made.length ? `${countedIssues(made.length)}: ${few(there)}.` : `${[
    there.length > 0 && `${few(there)} ${are(there)} still there`,
    inTrash.length > 0 && `${few(inTrash)} ${are(inTrash)} in the trash`,
    removed.length > 0 && `${few(removed)} ${are(removed)} no longer there`,
  ].filter((words) => words !== false).join('; ')}.`
  return `${what} Nothing was added now.`
}

/** "1 issue", "6 issues". */
export function countedIssues(count: number): string {
  return `${String(count)} ${count === 1 ? 'issue' : 'issues'}`
}
