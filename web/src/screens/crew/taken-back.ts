import { dayInWords, isDay } from '../../parts/ago.tsx'
import { priorities, priorityName, type Priority } from '../../icons/marks.tsx'
import { same } from '../../store/shown.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { aboutWhat, isLong, pastInWords, whoDid } from '../history/past.ts'
import type { Ms, UndoAll } from '../rooms/made-of.ts'
import { atTime } from '../rooms/words.ts'

// "Take back since…", in words: what a change made, and what is there afterwards.

/** Undo takes a whole call back. Its fields and shapes share one choice. */
export function editsByEvent(edits: UndoAll['moved_on']) {
  const groups = new Map<number, UndoAll['moved_on']>()
  for (const one of edits) {
    const group = groups.get(one.event)
    if (group) group.push(one)
    else groups.set(one.event, [one])
  }
  return groups
}

/** The agent's event stays the same even when what Undo would overwrite has changed. */
export function stillChosen(chosen: ReadonlySet<number>, before: UndoAll['moved_on'], now: UndoAll['moved_on']) {
  const was = editsByEvent(before)
  return new Set([...editsByEvent(now)].filter(([event, group]) => chosen.has(event) && same(was.get(event), group)).map(([event]) => event))
}

export interface Value {
  words: string
  /** For its mark. */
  priority: Priority | undefined
}
export interface GoesBack {
  /** "The priority" */
  what: string
  now: Value
  then: Value
}

const plain = (words: string): Value => ({ words, priority: undefined })
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** A value of a field, as somebody reads it. */
function valueOf(field: string, value: string | null, today: string): Value {
  if (value === null || value === '') return plain('Nothing')
  if (isDay(value)) return plain(dayInWords(value, today, 'plain'))
  return { words: value, priority: field === 'priority' ? priorities.find((level) => priorityName(level) === value) : undefined }
}

/** What one change made, and what is there again afterwards. */
export function goesBack(line: HistoryLine, today: string): GoesBack {
  const { what, before, after } = line
  const says = (about: string, now: string, then: string): GoesBack => ({ what: about, now: plain(now), then: plain(then) })
  const [kind = '', deed = ''] = what.split('.')
  const { field, thing } = aboutWhat(what)
  if (what === 'issue.create') return says(after ?? 'A new issue', 'Filed', 'In Trash')
  if (deed === 'trash' || deed === 'put_back') {
    const it = capital(thing ?? 'the issue')
    return deed === 'trash' ? says(it, 'In Trash', 'Restored') : says(it, 'Restored', 'In Trash')
  }
  if (what === 'issue.label' && (before === null) !== (after === null)) {
    const names = after ?? before ?? ''
    const labels = `The ${names.includes(', ') ? 'labels' : 'label'} “${names}”`
    return after === null ? says(labels, 'Removed', 'Restored') : says(labels, 'Added', 'Removed')
  }
  if (what === 'issue.flag' || what === 'issue.stuck') {
    const mark = what === 'issue.flag' ? 'The flag' : '“Stuck”'
    return after === null ? says(mark, 'Removed', 'Restored') : says(mark, 'Set', 'Removed')
  }
  if (field === undefined) return says(pastInWords(line), 'Done', 'Undone')
  const about = what === 'issue.due_on' ? 'Due date' : `The ${field}${kind === 'issue' || thing === undefined ? '' : ` of ${thing}`}`
  if (isLong(line) || (before ?? '').length > 120) {
    if (before === null || before === '') return says(about, 'Added', 'Removed')
    return after === null || after === '' ? says(about, 'Removed', 'Restored') : says(about, 'Changed', 'Previous version')
  }
  return { what: about, now: valueOf(deed, after, today), then: valueOf(deed, before, today) }
}

/** What fits on a button and into a sentence. */
const isShort = (value: string | null): value is string => value !== null && value !== '' && value.length <= 30 && !value.includes('\n')

export interface MovedOn {
  what: string
  said: string
  keep: string
  back: string
}

/** Something that somebody has changed since: who did what, and the two ways to go on. */
export function movedOn({ set, changed, automated }: UndoAll['moved_on'][number], by: string, now: Ms): MovedOn {
  const { called, now: there, back, by: who, at, also } = changed
  const whoSet = automated ? 'An automation' : by
  const first = isShort(set) ? `${whoSet} set it to ${set}.` : `${whoSet} changed it.`
  const when = at === null ? '' : ` ${atTime(at, now)}`
  const then = who === null ? '' : ` ${whoDid(who)} ${there === null ? 'removed it' : isShort(there) ? `set it to ${there}` : 'changed it'}${when}.`
  return {
    what: `The ${called}`,
    said: `${first}${then}${also === null ? '' : ` ${also}`}`,
    keep: isShort(there) ? `Keep ${there}` : 'Keep current',
    back: isShort(back) ? `Restore ${back}` : 'Restore',
  }
}

export interface Stays {
  key: string
  issue: string | null
  said: string
  why: string
}

/** What stays as it is. The same thing done to the same issue several times is one line. */
export function whatStays(cant: UndoAll['cant']): Stays[] {
  const groups = new Map<string, { line: HistoryLine; why: string; count: number }>()
  for (const [line, why] of cant) {
    const key = `${line.issue ?? ''} ${line.what} ${why}`
    const its = groups.get(key)
    if (its) its.count++
    else groups.set(key, { line, why, count: 1 })
  }
  return [...groups].map(([key, { line, why, count }]) => ({
    key,
    issue: line.issue,
    said: count === 1 ? pastInWords(line)
      : line.what === 'proof.add' ? `Proof added for ${String(count)} requirements under “Done means”`
        : `${pastInWords(line)}, ${String(count)} times`,
    why,
  }))
}
