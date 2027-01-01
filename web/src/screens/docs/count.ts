import { diffArrays, diffWordsWithSpace } from 'diff'
import { hunksOf } from '../../parts/page/hunks.ts'

/** Count words in the Markdown, skipping punctuation and formatting on their own. */
const words = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’][\p{L}\p{N}\p{M}]+)*/gu) ?? []
export const wordCount = (text: string) => words(text).length
const characters = (text: string) => text.length - (text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0)

/** Skip unchanged ends in chunks. A key near the end of a book shouldn't tokenize the book. */
function edges(a: string, b: string) {
  const n = Math.min(a.length, b.length)
  let start = 0
  let end = 0
  for (let size = 8192; size >= 1; size /= 2) {
    while (start + size <= n - end && a.slice(start, start + size) === b.slice(start, start + size)) start += size
    while (end + size <= n - start && a.slice(a.length - end - size, a.length - end) === b.slice(b.length - end - size, b.length - end)) end += size
  }
  // An insertion can join two words, or divide one in two.
  while (start && !/\s/.test(a.charAt(start - 1))) start--
  while (end && !/\s/.test(a.charAt(a.length - end))) end--
  return { start, end, was: a.slice(start, a.length - end), now: b.slice(start, b.length - end) }
}

function delta(was: string, now: string) {
  const before = words(was)
  const after = words(now)
  const changes = diffArrays(before, after, { timeout: 100 })
  if (!changes) return undefined
  let added = 0
  let removed = 0
  for (const part of changes) {
    if (part.added) added += part.count
    if (part.removed) removed += part.count
  }
  return { added, removed }
}

/** Keep the original comparison even when the editor brings in somebody else's
    changes. Locate this edit in our copy by walking the matching text on both sides. */
function ours(mine: string, shown: string, typed: string) {
  if (mine === shown) return typed
  // Compare whole words on both sides, even when the replacements share letters.
  const edit = edges(shown, typed)
  const other = edges(shown, mine)
  if (edit.start + edit.was.length <= other.start) return mine.slice(0, edit.start) + edit.now + mine.slice(edit.start + edit.was.length)
  if (edit.start >= shown.length - other.end) return mine.slice(0, mine.length - edit.end - edit.was.length) + edit.now + mine.slice(mine.length - edit.end)
  // A batch can contain two changes with a passage from another writer
  // between them. Map each change separately, leaving that passage alone.
  const remote = diffWordsWithSpace(shown, mine, { timeout: 100 })
  const local = diffWordsWithSpace(edit.was, edit.now, { timeout: 100 })
  if (!remote || !local) return undefined
  const offsets = hunksOf(remote)
  const position = (at: number, end: boolean) => {
    let shift = 0
    for (const { a0, a1, b0, b1 } of offsets) {
      if (a0 > at || (a0 === at && end)) break
      // Inside another writer's replacement there is no matching boundary in ours.
      if (a1 > at) return at === a0 ? b0 : undefined
      shift = b1 - a1
    }
    return at + shift
  }
  for (const { a0, a1, b0, b1 } of hunksOf(local, edit.start, edit.start).reverse()) {
    const at = position(a0, false)
    const end = a0 === a1 ? at : position(a1, true)
    if (at === undefined || end === undefined) return undefined
    mine = mine.slice(0, at) + typed.slice(b0, b1) + mine.slice(end)
  }
  return mine
}

export interface Update {
  shown: string
  typed: string
}

export interface Asked {
  start?: string
  resume?: string | null
  updates: Update[]
  text: string
  selection?: string
  compare: boolean
}

export class Counter {
  readonly start: string
  private mine: string | undefined
  private counted?: { text: string; total: number; chars: number }
  private changes: ReturnType<typeof delta> = { added: 0, removed: 0 }

  constructor(start: string, resume: string | null = start) {
    this.start = start
    this.mine = resume ?? undefined
  }

  count(text: string, updates: Update[] = []) {
    if (updates.length || (!this.counted && this.mine !== this.start)) {
      for (const { shown, typed } of updates) {
        if (this.mine === undefined) break
        this.mine = ours(this.mine, shown, typed)
      }
      if (this.mine !== undefined) {
        const { was, now } = edges(this.start, this.mine)
        this.changes = delta(was, now)
      }
    }
    const last = this.counted
    if (!last) this.counted = { text, total: wordCount(text), chars: characters(text) }
    else if (last.text !== text) {
      const { was, now } = edges(last.text, text)
      this.counted = { text, total: last.total + wordCount(now) - wordCount(was), chars: last.chars + characters(now) - characters(was) }
    }
    const total = this.counted?.total ?? 0
    const long = total > 2000 && /^ {0,3}#{1,6}[ \t]+\S/m.test(text)
    return { ...this.changes, lost: this.mine === undefined, long, total, chars: this.counted?.chars ?? 0, mine: this.mine }
  }
}

export type Numbers = Omit<ReturnType<Counter['count']>, 'mine'> & { selected?: number; mine?: string }
