import type { Basics } from '../wire/Basics.ts'
import type { DraftView } from '../wire/DraftView.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Op } from '../wire/Op.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import type { Unsaved } from './line.ts'
import { issuesOf, ownerName, prefOf } from './ops.ts'
import { basicsWith, rowWith, same, viewWith } from './shown.ts'

// What the screens see: what the server said, with what it doesn't have yet on top. Whatever
// says the same as before stays the same object, so only what changed is drawn again.

/** What the rows go by. What the owner chose is at `usePref`. */
export type SharedBasics = Omit<Basics, 'prefs' | 'at'>

export interface Seen {
  /** What it was made of. */
  of: Basics | undefined
  rows: ReadonlyMap<string, IssueRow>
  /** Made when somebody asks for them, by team. */
  lists: Map<string, readonly IssueRow[]>
  basics: SharedBasics | undefined
  /** The drafts too, each by its whole name. */
  prefs: ReadonlyMap<string, JsonValue>
  unsaved: readonly Unsaved[]
}

export const nothingSeen: Seen = { of: undefined, rows: new Map(), lists: new Map(), basics: undefined, prefs: new Map(), unsaved: [] }

/** A change that the server doesn't have yet, and when it was made. What it sets to "now" is that
    moment: with the time of the drawing, a change that waits would begin anew each time. */
export interface OnTop {
  op: Op
  at: number
}

export interface There {
  rows: ReadonlyMap<string, IssueRow>
  basics: Basics | undefined
  drafts: readonly DraftView[]
  onTop: readonly OnTop[]
  /** Drafts that are being typed right now. */
  typing: Iterable<readonly [string, JsonValue]>
  unsaved: readonly Unsaved[]
}

export function see({ rows: said, basics, drafts, onTop, typing, unsaved }: There, before: Seen): Seen {
  const rows = new Map(said)
  if (basics) {
    for (const { op, at } of onTop) {
      const name = ownerName(op)
      if (name !== undefined) {
        basics = { ...basics, owner_name: name }
        continue
      }
      if (typeof op === 'object' && 'edit' in op) {
        // A group entering one column goes to its top in order. Find that top only once.
        const tops = new Map<JsonValue, number>()
        for (const edit of op.edit) {
          if ('issue' in edit.what) {
            const row = rows.get(edit.what.issue)
            if (row) rows.set(row.id, rowWith(row, { edit: [edit] }, rows, basics, at, tops))
          } else basics = basicsWith(basics, edit)
        }
        continue
      }
      for (const id of issuesOf(op)) {
        const row = rows.get(id)
        if (row) rows.set(id, rowWith(row, op, rows, basics, at))
      }
    }
  }
  let isSame = rows.size === before.rows.size
  for (const [id, row] of rows) {
    const old = before.rows.get(id)
    if (old === row) continue
    if (old && same(old, row)) rows.set(id, old)
    else isSame = false
  }
  const prefs = new Map<string, JsonValue>(Object.entries(basics?.prefs ?? {}))
  for (const { key, value } of drafts) prefs.set(key, value)
  for (const { op } of onTop) {
    const pref = prefOf(op)
    if (pref) prefs.set(pref.key, pref.value)
  }
  for (const [key, value] of typing) prefs.set(key, value)
  for (const [key, value] of prefs) {
    const old = before.prefs.get(key)
    if (old !== undefined && same(old, value)) prefs.set(key, old)
  }
  return {
    rows: isSame ? before.rows : rows,
    lists: isSame ? before.lists : new Map<string, readonly IssueRow[]>(),
    of: basics,
    basics: basics === before.of ? before.basics : shared(basics, before.basics),
    prefs,
    unsaved: sayTheSame(unsaved, before.unsaved) ? before.unsaved : unsaved,
  }
}

function shared(basics: Basics | undefined, before: SharedBasics | undefined): SharedBasics | undefined {
  if (!basics) return undefined
  const { teams, projects, labels, crew, retired, copy, unread, owner_name } = basics
  const now = { teams, projects, labels, crew, retired, copy, unread, owner_name }
  return before && same(before, now) ? before : now
}

function sayTheSame(some: readonly Unsaved[], others: readonly Unsaved[]): boolean {
  const says = ({ key, op, state, says: words, both, canDrop, mayBeDone }: Unsaved) => ({ key, op, state, words, both, canDrop, mayBeDone })
  return some.length === others.length && same(some.map(says), others.map(says))
}

/** Only an answer about one issue can have something on top. */
export const isView = (op: Op) => typeof op === 'object' && 'view' in op

/** An answer about one issue, with what it doesn't have yet on top. */
export function viewSeen(answer: JsonValue | undefined, { basics, onTop }: Pick<There, 'basics' | 'onTop'>) {
  if (!basics || answer === undefined || answer === null) return answer
  let view = answer as unknown as IssueView
  for (const { op, at } of onTop) view = viewWith(view, op, basics, at)
  return view as unknown as JsonValue
}

/** Where a row stands in the list that the server gives: by team, then by number. */
export function byTeamAndNumber(one: IssueRow, other: IssueRow): number {
  if (one.team !== other.team) return one.team < other.team ? -1 : 1
  return Number(one.id.slice(one.team.length + 1)) - Number(other.id.slice(other.team.length + 1))
}
