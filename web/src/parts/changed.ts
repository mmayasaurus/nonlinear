import { diffWordsWithSpace } from 'diff'

// What somebody changed in a text, for `Markdown`: which words are new and which are gone, and
// where they go among the pieces of the text once it is read.

/** A place in a text that somebody changed: one piece of it, as the core cuts it, such as a
    paragraph, a row of a table or a point of a list. A piece is whole lines, so the line says
    where it is, whatever a program counts as a letter. */
export interface ChangedPlace {
  /** The line of the text where it begins, counted from 0. For a piece that is gone it is the
      line that stands there now. */
  line: number
  /** What stood there before. `null`: nothing, it is new. */
  was: string | null
  /** What stands there now. `null`: nothing, it was taken out. */
  now: string | null
  /** For two texts side by side, of which each shows only its own words. `new`: what is gone
      isn't put in, because it stands in the other one. `gone`: this is the older text, so the
      words that only it has are crossed out. `was` is what stands in the other one then. */
  shows?: 'new' | 'gone'
  /** Nothing of it is so yet: somebody suggests it. VoiceOver hears "added" and "removed" then. */
  isSuggested?: boolean
}

export interface Run {
  text: string
  kind: 'same' | 'new' | 'gone'
}

/** When change marking has to stop so the window keeps its shared rendering budget. */
export interface Deadline {
  /** Compared with `performance.now()`. */
  end: number
  /** Stops the work once `performance.now()` is past `end`. */
  stop: () => never
}

/** In milliseconds, for two pieces of a text. Then both are shown whole. */
const TIMEOUT = 100
/** So much of the longer one has to be the same. With less in common, the two are read one after
    the other more easily than word by word. */
const ALIKE = 0.3

const lettersIn = (text: string) => text.replace(/\s+/g, '').length

function checkTime(deadline?: Deadline): number {
  if (!deadline) return TIMEOUT
  const more = deadline.end - performance.now()
  if (more < 0) deadline.stop()
  return more
}

/** What of two texts is the same, new and gone, word by word. What `differing` in both-values.tsx
    does for whole sentences side by side, this does for one text with both in it. */
export function wordsChanged(was: string, now: string, deadline?: Deadline): Run[] {
  const more = checkTime(deadline)
  const limit = Math.min(TIMEOUT, Math.max(1, more))
  const whole = [{ text: was, kind: 'gone' }, { text: now, kind: 'new' }] satisfies Run[]
  const found = diffWordsWithSpace(was, now, { timeout: limit })
  if (!found) {
    if (deadline && (limit < TIMEOUT || performance.now() > deadline.end)) deadline.stop()
    return whole.filter(({ text }) => text !== '')
  }
  const runs = found.map(({ value, added, removed }): Run => ({ text: value, kind: added ? 'new' : removed ? 'gone' : 'same' }))
  const same = runs.reduce((sum, { text, kind }) => sum + (kind === 'same' ? lettersIn(text) : 0), 0)
  const hasBoth = runs.some(({ kind }) => kind === 'new') && runs.some(({ kind }) => kind === 'gone')
  if (hasBoth && same < ALIKE * Math.max(lettersIn(was), lettersIn(now))) return whole
  return joined(runs)
}

/** One word that stays between two changes is read with them: "has to wait" became "is told who
    has it", and nobody looks for the word that both have. */
function joined(runs: readonly Run[]): Run[] {
  const out: Run[] = []
  let [gone, fresh] = ['', '']
  const end = () => {
    // Blanks that both begin or end with haven't changed.
    const [before = ''] = gone !== '' && fresh !== '' ? (/^\s+/.exec(gone) ?? []) : []
    const isShared = before !== '' && fresh.startsWith(before) && gone !== before && fresh !== before
    const start = isShared ? before.length : 0
    if (isShared) out.push({ text: before, kind: 'same' })
    let last = 0
    const shortest = Math.min(gone.length, fresh.length) - start
    while (last < shortest && /\s/.test(gone.at(-1 - last) ?? '') && gone.at(-1 - last) === fresh.at(-1 - last)) last++
    const parts: Run[] = [
      { text: gone.slice(start, gone.length - last), kind: 'gone' },
      { text: fresh.slice(start, fresh.length - last), kind: 'new' },
      { text: last > 0 ? gone.slice(-last) : '', kind: 'same' },
    ]
    out.push(...parts.filter(({ text }) => text !== ''))
    ;[gone, fresh] = ['', '']
  }
  runs.forEach(({ text, kind }, i) => {
    if (kind === 'gone') gone += text
    else if (kind === 'new') fresh += text
    else if (gone + fresh !== '' && i < runs.length - 1 && !text.includes('\n') && text.trim().split(/\s+/).length < 2) {
      gone += text
      fresh += text
    } else {
      end()
      out.push({ text, kind })
    }
  })
  end()
  // What was put back as "the same" can stand beside more of it.
  return out.reduce<Run[]>((all, run) => {
    const before = all.at(-1)
    if (before?.kind === run.kind) all[all.length - 1] = { text: before.text + run.text, kind: run.kind }
    else all.push(run)
    return all
  }, [])
}

/** The words of a piece, without the signs that gave it its format. It is only shown, and only
    as words, so it needn't know all of Markdown. */
export function plainWords(source: string): string {
  return source
    .replace(/^[ \t]*(?:>[ \t]?)*(?:#{1,6}[ \t]+|(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|\[[ xX]\][ \t]+)?/gm, '')
    .replace(/^[ \t]*(?:`{3,}|~{3,}).*$/gm, '')
    .replace(/^[ \t]*\|?(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*:?-*:?[ \t]*$/gm, '')
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/(\*\*|__|~~)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/(?<![\w*])\*(?=\S)([^*\n]*\S)\*(?![\w*])/g, '$1')
    .replace(/\\([\\|])|[ \t]*\|[ \t]*/g, (all, escaped?: string) => (escaped === '|' ? '|' : escaped === '\\' ? all : ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------- In the text once it is read ----------

/** A piece of the text, as the parser gives it. */
interface Piece {
  type: string
  value?: string
  children?: Piece[]
  position?: { start: { line: number; offset?: number }; end: { line: number; offset?: number } }
  data?: { hName?: string; hProperties?: Record<string, string> }
}

interface Gone {
  at: number
  words: string
  used: boolean
}

interface Fresh {
  from: number
  to: number
}

type Step = { from: number; to: number; gone: Gone } | { from: number; to: number; fresh: Fresh }

/** A place, with what differs at its place in the whole text. */
interface Spot {
  /** Order in the given `places`, preserved when two spots overlap. */
  index: number
  name: string
  line: number
  /** The first line after it. */
  end: number
  /** Character offsets of this place in the whole text. */
  from: number
  to: number
  fresh: Fresh[]
  gone: Gone[]
  /** `gone` and `fresh` together in order of offset, built once so each text node needn't sort them. */
  steps: Step[]
  /** The block pieces in this spot, in document order, for leftover `gone` words. */
  holders: { from: number; piece: Piece }[]
  /** All of it was taken out: what stood there. */
  out: string | null
  was: string | null
  /** The words that only this text has are those that are gone. */
  isOld: boolean
  isSuggested: boolean
  isSaid: boolean
}

const PIECES = new Set(['paragraph', 'heading', 'listItem', 'tableRow', 'code', 'blockquote', 'thematicBreak'])
const HOLDS = new Set(['paragraph', 'heading', 'tableCell'])

const startsOf = (text: string) => [0, ...[...text.matchAll(/\n/g)].map(({ index }) => index + 1)]

function isThere({ line, was, now }: ChangedPlace, text: string, starts: readonly number[]): boolean {
  const start = starts[line]
  if (now === null) return was !== null && line <= starts.length
  // Whole lines of it: behind the same words somebody can have written on.
  return start !== undefined && text.startsWith(now, start) && (now.endsWith('\n') || /^\r?(?:\n|$)/.test(text.slice(start + now.length, start + now.length + 2)))
}

/** Those of the places that are still in this text. Where somebody has written since then,
    nobody can say any more what of it is whose. */
export function stillThere<P extends ChangedPlace>(text: string, places: readonly P[]): P[] {
  const starts = startsOf(text)
  return places.filter((place) => isThere(place, text, starts))
}

const isCode = (source: string) => /^[ \t]*(?:`{3,}|~{3,})/.test(source)

/** Where each place is in this text. One that isn't there any more is left out: then the text
    has changed since. */
function spotsIn(text: string, places: readonly ChangedPlace[], deadline?: Deadline): Spot[] {
  const starts = startsOf(text)
  const out: Spot[] = []
  for (const [i, place] of places.entries()) {
    checkTime(deadline)
    if (!isThere(place, text, starts)) continue
    const { line, was, now, shows } = place
    const from = starts[line] ?? 0
    const spot: Spot = {
      index: i, name: String(i + 1), line, end: line, from, to: from,
      fresh: [], gone: [], steps: [], holders: [],
      out: null, was: shows ? null : was, isOld: shows === 'gone', isSuggested: !!place.isSuggested, isSaid: false,
    }
    if (now === null) {
      spot.out = was
      out.push(spot)
      continue
    }
    spot.end = line + now.replace(/\n$/, '').split('\n').length
    spot.to = from + now.length
    let at = from
    const runs: readonly Run[] = was === null ? [{ text: now, kind: 'new' }] : wordsChanged(was, now, deadline)
    for (const [j, run] of runs.entries()) {
      checkTime(deadline)
      if (run.kind === 'gone') {
        const plain = plainWords(run.text)
        // A word that only became bold isn't gone. In code every sign counts.
        const next = runs[j + 1]
        const isSame = next?.kind === 'new' && !isCode(now) && plainWords(next.text) === plain
        if (plain !== '' && !isSame && !shows) {
          const gone: Gone = { at, words: plain, used: false }
          spot.gone.push(gone)
          spot.steps.push({ from: at, to: at, gone })
        }
        continue
      }
      // Without the blanks around it: a mark on them only looks as if something were missing.
      const [before = ''] = /^\s*/.exec(run.text) ?? []
      if (run.kind === 'new' && run.text.trim() !== '') {
        const fresh: Fresh = { from: at + before.length, to: at + run.text.trimEnd().length }
        spot.fresh.push(fresh)
        spot.steps.push({ from: fresh.from, to: fresh.to, fresh })
      }
      at += run.text.length
    }
    out.push(spot)
  }
  return out
}

const words = (value: string): Piece => ({ type: 'text', value })
/** Any type but `text`, which would be joined with the text around it. */
const wrapped = (hName: string, children: Piece[], hProperties?: Record<string, string>): Piece => ({
  type: 'emphasis', children, data: { hName, ...(hProperties && { hProperties }) },
})
/** For VoiceOver only: it doesn't say by itself that something is marked or crossed out. */
const unseen = (value: string) => wrapped('span', [words(value)], { className: 'unseen' })

/** How VoiceOver hears it. A suggestion isn't so yet. */
const goneSaid = (spot: Spot) => `${placeName(spot)}${spot.isSuggested ? 'removed' : 'Gone:'} `
const newSaid = (spot: Spot) => `${placeName(spot)}${spot.isSuggested ? 'added' : 'New:'} `

/** Says once for each place which one it is. */
function placeName(spot: Spot): string {
  if (spot.isSaid) return ''
  spot.isSaid = true
  return `Place ${spot.name}. `
}
const goneIn = (spot: Spot, value: string) => wrapped('del', [unseen(goneSaid(spot)), words(value), unseen('.')], { className: 'changed-gone' })
/** What only this text has. In the older one of two that is what is gone by now. */
const freshIn = (spot: Spot, inside: Piece, more?: Record<string, string>) =>
  spot.isOld
    ? wrapped('del', [unseen(goneSaid(spot)), inside], { className: 'changed-gone', ...more })
    : wrapped('mark', [unseen(newSaid(spot)), inside], { className: 'changed-new', ...more })

const code = (source: string): Piece => {
  const lines = source.replace(/\n$/, '').split('\n').slice(1)
  if (/^[ \t]*(?:`{3,}|~{3,})[ \t]*$/.test(lines.at(-1) ?? '')) lines.pop()
  return { type: 'code', value: lines.join('\n') }
}
/** The same for a whole block of code, which has no words that could be marked one by one: a
    new sign in a command can be as much as a new word. */
const codeGone = (spot: Spot, source: string): Piece =>
  wrapped('del', [unseen(goneSaid(spot)), code(source), unseen('.')], { className: 'changed-gone', dataChanged: spot.name })

/** Indexed intervals `[start, end]` (inclusive), sorted by `start` with a running maximum of
    `end`, so only intervals overlapping a line or offset range are inspected. */
interface Span<T> {
  start: number
  end: number
  order: number
  item: T
}

interface SpanIndex<T> {
  spans: readonly Span<T>[]
  maxEnd: readonly number[]
}

function indexSpans<T>(items: readonly Span<T>[]): SpanIndex<T> {
  const spans = [...items].sort((a, b) => a.start - b.start || a.order - b.order)
  const maxEnd: number[] = []
  let best = -Infinity
  for (const { end } of spans) {
    best = Math.max(best, end)
    maxEnd.push(best)
  }
  return { spans, maxEnd }
}

/** All items whose `[start, end]` overlaps `[from, to]`, in their original `order`. */
function overlapping<T>({ spans, maxEnd }: SpanIndex<T>, from: number, to: number, deadline?: Deadline): T[] {
  let lo = 0
  let hi = spans.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((spans[mid]?.start ?? Infinity) <= to) lo = mid + 1
    else hi = mid
  }
  const found: Span<T>[] = []
  for (let i = lo - 1; i >= 0 && (maxEnd[i] ?? -Infinity) >= from; i--) {
    checkTime(deadline)
    const span = spans[i]
    if (span && span.end >= from) found.push(span)
  }
  if (found.length > 1) found.sort((a, b) => a.order - b.order)
  return found.map(({ item }) => item)
}

/** First index whose `to >= at`. */
function firstAt(items: readonly { to: number }[], at: number): number {
  let lo = 0
  let hi = items.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((items[mid]?.to ?? -Infinity) < at) lo = mid + 1
    else hi = mid
  }
  return lo
}

function hasFresh(fresh: readonly Fresh[], from: number, to: number): boolean {
  const one = fresh[firstAt(fresh, from + 1)]
  return one !== undefined && one.from < to && one.to > from
}

/** Puts the marks into a text. Everything that it adds is a piece of the text like any other
    from then on, so `countAll` counts it. */
export function markChanges(places: readonly ChangedPlace[], deadline?: Deadline) {
  return (tree: { children: unknown[] }, file: { toString: () => string }) => {
    if (places.length === 0) return
    checkTime(deadline)
    const text = file.toString()
    const spots = spotsIn(text, places, deadline)
    if (spots.length === 0) return
    const root = tree as Piece
    const active = spots.filter((one) => one.out === null)
    const removed = spots.filter((one) => one.out !== null)
    // Those that were taken out come last, so that no line moves before it is looked for.
    if (active.length > 0) markIn(root, active, text, deadline)
    putBackAll(root, removed, deadline)
  }
}

const offsetsOf = ({ position }: Piece) => [position?.start.offset ?? -1, position?.end.offset ?? -1] as const

function markIn(tree: Piece, spots: readonly Spot[], text: string, deadline?: Deadline) {
  const byLine = indexSpans(spots.map((spot) => ({ start: spot.line, end: spot.end - 1, order: spot.index, item: spot })))
  const byOffset = indexSpans(spots.map((spot) => ({ start: spot.from, end: spot.to, order: spot.index, item: spot })))
  const open: { piece: Piece; of: string | null }[] = [{ piece: tree, of: null }]
  for (let next = open.pop(); next; next = open.pop()) {
    checkTime(deadline)
    const { piece } = next
    let { of } = next
    const line = (piece.position?.start.line ?? 0) - 1
    const isPiece = PIECES.has(piece.type)
    const holds = HOLDS.has(piece.type)
    const lineSpots = isPiece || holds ? overlapping(byLine, line, line, deadline) : []
    const spot = isPiece ? lineSpots[0] : undefined
    if (spot && spot.name !== of) {
      of = spot.name
      piece.data = { ...piece.data, hProperties: { ...piece.data?.hProperties, dataChanged: spot.name } }
    }
    if (!piece.children) continue
    piece.children = piece.children.flatMap((child) => {
      if (child.type === 'text' || child.type === 'inlineCode') {
        const [from, to] = offsetsOf(child)
        return from < 0 ? [child] : marked(child, overlapping(byOffset, from, to, deadline), text, deadline)
      }
      return child.type === 'code' ? codeMarked(child, byLine, deadline) : [child]
    })
    if (holds) {
      const [from] = offsetsOf(piece)
      for (const one of lineSpots) if (one.gone.length > 0) one.holders.push({ from, piece })
    }
    // The last one first, so that they come in the order of the text.
    for (const child of piece.children.toReversed()) if (child.position) open.push({ piece: child, of })
  }
  // Gone words that stood where no text is now, such as at the end of a line.
  for (const spot of spots) {
    for (const one of spot.gone) {
      if (one.used) continue
      checkTime(deadline)
      one.used = true
      nearestHolder(spot.holders, one.at)?.children?.push(goneIn(spot, one.words))
    }
  }
}

/** A block of code that somebody changed: the old one crossed out, and below it the new one. */
function codeMarked(piece: Piece, byLine: SpanIndex<Spot>, deadline?: Deadline): Piece[] {
  const line = (piece.position?.start.line ?? 0) - 1
  const [from, to] = offsetsOf(piece)
  const spot = overlapping(byLine, line, line, deadline)[0]
  if (!spot) return [piece]
  const gone: Gone[] = []
  for (let i = firstAt(spot.steps, from); i < spot.steps.length; i++) {
    checkTime(deadline)
    const step = spot.steps[i]
    if (!step || step.from > to) break
    if ('gone' in step && !step.gone.used && step.from >= from) {
      step.gone.used = true
      gone.push(step.gone)
    }
  }
  const isFresh = hasFresh(spot.fresh, from, to)
  if (!isFresh && gone.length === 0) return [piece]
  const was = spot.was !== null && spot.line === line && isCode(spot.was) ? [codeGone(spot, spot.was)] : gone.map(({ words }) => goneIn(spot, words))
  return [...was, freshIn(spot, piece, { dataChanged: spot.name })]
}

/** The last piece of a place that begins at or before `at`, or the first one if all begin after. */
function nearestHolder(holders: readonly { from: number; piece: Piece }[], at: number): Piece | undefined {
  if (holders.length === 0) return undefined
  let lo = 0
  let hi = holders.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if ((holders[mid]?.from ?? Infinity) <= at) lo = mid + 1
    else hi = mid
  }
  return (holders[lo - 1] ?? holders[0])?.piece
}

/** A text in the pieces that are marked and those between them. */
function marked(piece: Piece, spots: readonly Spot[], text: string, deadline?: Deadline): Piece[] {
  const { value = '' } = piece
  const [from, to] = offsetsOf(piece)
  if (from < 0 || spots.length === 0) return [piece]
  // A sign can be written by its number, and then nobody knows which letter is where. So such a
  // text is marked as a whole, and so is code within a line.
  const isExact = piece.type === 'text' && text.slice(from, to) === value
  const out: Piece[] = []
  let at = from
  const plain = (end: number) => {
    if (end > at) out.push(isExact ? words(value.slice(at - from, end - from)) : piece)
    at = Math.max(at, end)
  }
  for (const spot of spots) {
    checkTime(deadline)
    if (isExact) {
      for (let i = firstAt(spot.steps, from); i < spot.steps.length; i++) {
        checkTime(deadline)
        const step = spot.steps[i]
        if (!step || step.from > to) break
        if ('gone' in step) {
          if (step.gone.used || step.from < from || step.from > to || (step.from === to && !isLast(spot, step.from, text, to))) continue
          plain(step.from)
          step.gone.used = true
          out.push(goneIn(spot, step.gone.words), words(' '))
        } else {
          const [begin, end] = [Math.max(step.fresh.from, from), Math.min(step.fresh.to, to)]
          if (end <= begin || value.slice(begin - from, end - from).trim() === '') continue
          plain(begin)
          out.push(freshIn(spot, words(value.slice(begin - from, end - from))))
          at = end
        }
      }
    } else if (at === from && hasFresh(spot.fresh, from, to)) {
      out.push(freshIn(spot, piece))
      at = to
    }
  }
  plain(to)
  return out
}

/** Whether what is gone stood at the very end of this piece of text, with nothing new behind it
    that begins in the next one. */
function isLast(spot: Spot, at: number, text: string, to: number): boolean {
  if (at !== to || spot.fresh[firstAt(spot.fresh, at + 1)]?.from === at) return false
  for (let i = to; i < text.length; i++) {
    const ch = text[i] ?? ''
    if (ch === '\n' || ch === '|') return true
    if (!/\s/.test(ch)) return false
  }
  return true
}

/** Puts what was taken out back in, crossed out: a row into its table, a point into its list, and
    anything else as a paragraph. */
function putBackAll(tree: Piece, removed: readonly Spot[], deadline?: Deadline) {
  if (removed.length === 0) return
  const tableSpans: Span<Piece>[] = []
  const listSpans: Span<Piece>[] = []
  const open: Piece[] = [tree]
  let order = 0
  for (let piece = open.pop(); piece; piece = open.pop()) {
    checkTime(deadline)
    const pos = piece.position
    if (pos) {
      // Also right below its last line, or right above its first one.
      if (piece.type === 'table') tableSpans.push({ start: pos.start.line, end: pos.end.line + 1, order: order++, item: piece })
      else if (piece.type === 'list') listSpans.push({ start: pos.start.line, end: pos.end.line + 1, order: order++, item: piece })
    }
    if (piece.children) {
      for (let i = piece.children.length - 1; i >= 0; i--) {
        const child = piece.children[i]
        if (child) open.push(child)
      }
    }
  }
  const tables = indexSpans(tableSpans)
  const lists = indexSpans(listSpans)
  const buckets = new Map<Piece, Map<number, Piece[]>>()
  const queue = (container: Piece, index: number, piece: Piece) => {
    let byIndex = buckets.get(container)
    if (!byIndex) {
      byIndex = new Map()
      buckets.set(container, byIndex)
    }
    const list = byIndex.get(index)
    if (list) list.push(piece)
    else byIndex.set(index, [piece])
  }
  const linesOf = new Map<Piece, readonly number[]>()
  const indexAt = (container: Piece, line: number) => {
    const pieces = container.children ?? []
    let lines = linesOf.get(container)
    if (!lines) {
      const computed = new Array<number>(pieces.length)
      let prev = -Infinity
      for (const [i, piece] of pieces.entries()) {
        const start = piece.position?.start.line
        if (start !== undefined) prev = start
        computed[i] = prev
      }
      lines = computed
      linesOf.set(container, lines)
    }
    let lo = 0
    let hi = lines.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if ((lines[mid] ?? Infinity) < line) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const ordered = removed.toSorted((a, b) => a.line - b.line || a.index - b.index)
  for (const spot of ordered) {
    checkTime(deadline)
    const source = spot.out
    if (source === null) continue
    const target = spot.line + 1
    const say = (text: string): Piece[] => {
      const plain = plainWords(text)
      return plain === '' ? [] : [goneIn(spot, plain)]
    }
    const data = { hProperties: { dataChanged: spot.name } }
    const table = /^[ \t]*\|/.test(source) ? overlapping(tables, target, target, deadline).at(-1) : undefined
    if (table?.children) {
      const cells = tableCells(source).slice(0, table.children[0]?.children?.length ?? 1)
      const row: Piece = { type: 'tableRow', data, children: cells.map((cell) => ({ type: 'tableCell', children: say(cell) })) }
      queue(table, Math.min(Math.max(1, indexAt(table, target)), table.children.length), row)
      continue
    }
    const list = /^[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]/.test(source) ? overlapping(lists, target, target, deadline).at(-1) : undefined
    if (list?.children) {
      queue(list, indexAt(list, target), { type: 'listItem', data, children: [{ type: 'paragraph', children: say(source) }] })
      continue
    }
    if (tree.children) {
      queue(tree, indexAt(tree, target), isCode(source) ? codeGone(spot, source) : { type: 'paragraph', data, children: say(source) })
    }
  }
  for (const [container, byIndex] of buckets) {
    const existing = container.children
    if (!existing) continue
    const next: Piece[] = []
    for (let i = 0; i <= existing.length; i++) {
      checkTime(deadline)
      const added = byIndex.get(i)
      if (added) next.push(...added)
      const child = existing[i]
      if (child) next.push(child)
    }
    container.children = next
  }
}

/** The cells of a Markdown table row, keeping escaped pipes (`\|`) in their cell. */
function tableCells(source: string): string[] {
  const line = source.trim()
  const cells: string[] = []
  let cell = ''
  let i = line.startsWith('|') ? 1 : 0
  while (i < line.length) {
    const ch = line[i] ?? ''
    const next = line[i + 1]
    if (ch === '\\' && (next === '\\' || next === '|')) {
      cell += ch + next
      i += 2
    } else if (ch === '|') {
      cells.push(cell)
      cell = ''
      i++
      if (i === line.length) return cells
    } else {
      cell += ch
      i++
    }
  }
  cells.push(cell)
  return cells
}
