import { PAUSE } from './hanging.ts'

/** The lines of one list as they show now, by their keys and in their order. */
export interface ShownLines {
  /** Stays the same: which column it is, for example. */
  id: string
  keys: readonly string[]
  /** For each line, what it shows that can make it higher or lower. Only where a key leads to
      the line at the same height in the list beside it, as on a board. No times and no signs
      of life: they change all the time, and no line gets higher by them. */
  looks?: readonly string[]
}

/** The focus came to this line: when, and between which lists. Without a `from` it came from
    outside the lists. A line that was pressed with the pointer came at no time at all:
    whoever pressed it saw it. */
export interface Came {
  key: string
  at: number
  from: string | null
  to: string
}

/** Somebody else changed these lists then. */
export interface Change {
  at: number
  lists: readonly string[]
}

/** The one rule for a key on a line of a list that agents change. Whether nobody can have seen
    yet which line has the focus: it came there less than a pause ago, and somebody else
    changed the lists that its way was about less than a pause before it came, or since. A
    key that does something does nothing then.

    The way is about the list that the focus left, the one that it came to, and those
    between them, as they stand in `order`. A list that isn't there any more may have stood
    between. From outside the lists, the focus could have come to any of them. */
export function isUnseen(now: number, came: Came | null, changes: readonly Change[], order: readonly string[]): boolean {
  if (!came || now - came.at >= PAUSE) return false
  const [from, to] = [order.indexOf(came.from ?? ''), order.indexOf(came.to)]
  const isAbout = (list: string) => {
    if (from < 0 || to < 0) return true
    const at = order.indexOf(list)
    return at < 0 ? from !== to : at >= Math.min(from, to) && at <= Math.max(from, to)
  }
  return changes.some(({ at, lists }) => at > came.at - PAUSE && lists.some(isAbout))
}

/** The lists that somebody else changed from one picture to the next: a line came, went, or
    stands at another place in it, or shows something else. `isOwn` says of a line whether
    whoever sits here did that. */
export function changedByOthers(before: readonly ShownLines[], shown: readonly ShownLines[], isOwn: (key: string) => boolean): string[] {
  if (before === shown) return []
  const ids = [...new Set([...before, ...shown].map(({ id }) => id))]
  return ids.filter((id) => !changedIn(before.find((list) => list.id === id), shown.find((list) => list.id === id), isOwn).every(isOwn))
}

/** The lines of one list that aren't as they were. */
function changedIn(before: ShownLines | undefined, shown: ShownLines | undefined, isOwn: (key: string) => boolean): string[] {
  const [was, is] = [before?.keys ?? [], shown?.keys ?? []]
  const [had, has] = [new Set(was), new Set(is)]
  const others = [...was.filter((key) => !has.has(key)), ...is.filter((key) => !had.has(key))]
  const looked = new Map(before?.looks?.map((look, i) => [was[i], look]))
  const looks = shown?.looks?.flatMap((look, i) => (looked.has(is[i]) && looked.get(is[i]) !== look ? [is[i] ?? ''] : [])) ?? []
  // A line can move in the same step in which another comes or goes.
  const keptBefore = others.length ? was.filter((key) => has.has(key)) : was
  const keptNow = others.length ? is.filter((key) => had.has(key)) : is
  return [...others, ...reordered(keptBefore, keptNow, isOwn), ...looks]
}

const isSameRun = (one: readonly string[], other: readonly string[]) => one.length === other.length && one.every((key, i) => key === other[i])

/** Of two orders of the same lines: the one line that went up or down, or all that stand
    between the first and the last place that differ, if it was more than one. When two neighbors
    change places it can have been either of them, and then it is one's own, if one of them is. */
function reordered(was: readonly string[], is: readonly string[], isOwn: (key: string) => boolean): string[] {
  const from = was.findIndex((key, i) => key !== is[i])
  if (from < 0) return []
  const to = was.findLastIndex((key, i) => key !== is[i])
  const wentDown = isSameRun(is.slice(from, to), was.slice(from + 1, to + 1)) ? was.slice(from, from + 1) : []
  const wentUp = isSameRun(is.slice(from + 1, to + 1), was.slice(from, to)) ? was.slice(to, to + 1) : []
  const either = [...wentDown, ...wentUp]
  if (either.length === 0) return was.slice(from, to + 1)
  return either.some(isOwn) ? either.filter(isOwn) : either.slice(0, 1)
}
