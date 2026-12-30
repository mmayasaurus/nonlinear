import { dayInWords, isDay } from '../../parts/ago.tsx'
import { priorities, priorityName, type Priority } from '../../icons/marks.tsx'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { aboutWhat, isLong, pastInWords, whoDid } from '../history/past.ts'
import type { Ms, UndoAll } from '../rooms/made-of.ts'
import { atTime } from '../rooms/words.ts'

// "Take back since…", in words: what a change made, and what is there afterwards.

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
  if (what === 'issue.create') return says(after ?? 'A new issue', 'Filed', 'In the trash')
  if (deed === 'trash' || deed === 'put_back') {
    const it = capital(thing ?? 'the issue')
    return deed === 'trash' ? says(it, 'In the trash', 'Out again') : says(it, 'Out of the trash', 'In the trash again')
  }
  if (what === 'issue.label' && (before === null) !== (after === null)) {
    const names = after ?? before ?? ''
    const labels = `The ${names.includes(', ') ? 'labels' : 'label'} “${names}”`
    return after === null ? says(labels, 'Taken off', 'On again') : says(labels, 'Added', 'Off again')
  }
  if (what === 'issue.flag' || what === 'issue.stuck') {
    const mark = what === 'issue.flag' ? 'The flag' : '“Stuck”'
    return after === null ? says(mark, 'Taken off', 'On again') : says(mark, 'Set', 'Off again')
  }
  if (field === undefined) return says(pastInWords(line), 'Done', 'Undone')
  const about = what === 'issue.due_on' ? 'The day it is due' : `The ${field}${kind === 'issue' || thing === undefined ? '' : ` of ${thing}`}`
  if (isLong(line) || (before ?? '').length > 120) {
    if (before === null || before === '') return says(about, 'Added', 'Out again')
    return after === null || after === '' ? says(about, 'Taken out', 'Back again') : says(about, 'Changed', 'As it was')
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
export function movedOn({ set, changed }: UndoAll['moved_on'][number], by: string, now: Ms): MovedOn {
  const { called, now: there, back, by: who, at, also } = changed
  const first = isShort(set) ? `${by} set ${set}.` : `${by} changed it.`
  const when = at === null ? '' : ` ${atTime(at, now)}`
  const then = who === null ? '' : ` ${whoDid(who)} ${there === null ? 'took it out' : isShort(there) ? `set ${there}` : 'changed it'}${when}.`
  return {
    what: `The ${called}`,
    said: `${first}${then}${also === null ? '' : ` ${also}`}`,
    keep: isShort(there) ? `Keep ${there}` : 'Keep it',
    back: isShort(back) ? `Put back ${back}` : 'Put it back',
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
      : line.what === 'proof.add' ? `${String(count)} lines of “Done means” were shown to work`
        : `${pastInWords(line)}, ${String(count)} times`,
    why,
  }))
}
