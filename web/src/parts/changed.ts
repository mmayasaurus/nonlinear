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
}

export interface Run {
  text: string
  kind: 'same' | 'new' | 'gone'
}

/** In milliseconds, for two pieces of a text. Then both are shown whole. */
const TIMEOUT = 100
/** So much of the longer one has to be the same. With less in common, the two are read one after
    the other more easily than word by word. */
const ALIKE = 0.3

const lettersIn = (text: string) => text.replace(/\s+/g, '').length

/** What of two texts is the same, new and gone, word by word. What `differing` in both-values.tsx
    does for whole sentences side by side, this does for one text with both in it. */
export function wordsChanged(was: string, now: string): Run[] {
  const whole = [{ text: was, kind: 'gone' }, { text: now, kind: 'new' }] satisfies Run[]
  const found = diffWordsWithSpace(was, now, { timeout: TIMEOUT })
  if (!found) return whole.filter(({ text }) => text !== '')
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
    .replace(/[ \t]*\|[ \t]*/g, ' ')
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

/** A place, with what differs at its place in the whole text. */
interface Spot {
  name: string
  line: number
  /** The first line after it. */
  end: number
  fresh: { from: number; to: number }[]
  gone: { at: number; words: string }[]
  /** All of it was taken out: what stood there. */
  out: string | null
  was: string | null
  /** The words that only this text has are those that are gone. */
  isOld: boolean
  isSaid: boolean
}

const PIECES = new Set(['paragraph', 'heading', 'listItem', 'tableRow', 'code', 'blockquote', 'thematicBreak'])

const startsOf = (text: string) => [0, ...[...text.matchAll(/\n/g)].map(({ index }) => index + 1)]

function isThere({ line, was, now }: ChangedPlace, text: string, starts: readonly number[]): boolean {
  const start = starts[line]
  if (now === null) return was !== null && line <= starts.length
  // Whole lines of it: behind the same words somebody can have written on.
  return start !== undefined && text.startsWith(now, start) && (now.endsWith('\n') || /^\r?(?:\n|$)/.test(text.slice(start + now.length, start + now.length + 2)))
}

/** Those of the places that are still in this text. Where somebody has written since then,
    nobody can say any more what of it is whose. */
export function stillThere(text: string, places: readonly ChangedPlace[]): ChangedPlace[] {
  const starts = startsOf(text)
  return places.filter((place) => isThere(place, text, starts))
}

const isCode = (source: string) => /^[ \t]*(?:`{3,}|~{3,})/.test(source)

/** Where each place is in this text. One that isn't there any more is left out: then the text
    has changed since. */
function spotsIn(text: string, places: readonly ChangedPlace[]): Spot[] {
  const starts = startsOf(text)
  return places.flatMap((place, i): Spot[] => {
    if (!isThere(place, text, starts)) return []
    const { line, was, now, shows } = place
    const spot = { name: String(i + 1), line, end: line, fresh: [], gone: [], out: null, was: shows ? null : was, isOld: shows === 'gone', isSaid: false } satisfies Spot
    if (now === null) return [{ ...spot, out: was }]
    const end = line + now.replace(/\n$/, '').split('\n').length
    const [fresh, gone]: [Spot['fresh'], Spot['gone']] = [[], []]
    let at = starts[line] ?? 0
    const runs: readonly Run[] = was === null ? [{ text: now, kind: 'new' }] : wordsChanged(was, now)
    for (const [i, run] of runs.entries()) {
      if (run.kind === 'gone') {
        const words = plainWords(run.text)
        // A word that only became bold isn't gone. In code every sign counts.
        const next = runs[i + 1]
        const isSame = next?.kind === 'new' && !isCode(now) && plainWords(next.text) === words
        if (words !== '' && !isSame && !shows) gone.push({ at, words })
        continue
      }
      // Without the blanks around it: a mark on them only looks as if something were missing.
      const [before = ''] = /^\s*/.exec(run.text) ?? []
      if (run.kind === 'new' && run.text.trim() !== '') fresh.push({ from: at + before.length, to: at + run.text.trimEnd().length })
      at += run.text.length
    }
    return [{ ...spot, end, fresh, gone }]
  })
}

const words = (value: string): Piece => ({ type: 'text', value })
/** Any type but `text`, which would be joined with the text around it. */
const wrapped = (hName: string, children: Piece[], hProperties?: Record<string, string>): Piece => ({
  type: 'emphasis', children, data: { hName, ...(hProperties && { hProperties }) },
})
/** For VoiceOver only: it doesn't say by itself that something is marked or crossed out. */
const unseen = (value: string) => wrapped('span', [words(value)], { className: 'unseen' })

/** Says once for each place which one it is. */
function placeName(spot: Spot): string {
  if (spot.isSaid) return ''
  spot.isSaid = true
  return `Place ${spot.name}. `
}
const goneIn = (spot: Spot, value: string) => wrapped('del', [unseen(`${placeName(spot)}Gone: `), words(value), unseen('.')], { className: 'changed-gone' })
/** What only this text has. In the older one of two that is what is gone by now. */
const freshIn = (spot: Spot, inside: Piece, more?: Record<string, string>) =>
  spot.isOld
    ? wrapped('del', [unseen(`${placeName(spot)}Gone: `), inside], { className: 'changed-gone', ...more })
    : wrapped('mark', [unseen(`${placeName(spot)}New: `), inside], { className: 'changed-new', ...more })

const code = (source: string): Piece => {
  const lines = source.replace(/\n$/, '').split('\n').slice(1)
  if (/^[ \t]*(?:`{3,}|~{3,})[ \t]*$/.test(lines.at(-1) ?? '')) lines.pop()
  return { type: 'code', value: lines.join('\n') }
}
/** The same for a whole block of code, which has no words that could be marked one by one: a
    new sign in a command can be as much as a new word. */
const codeGone = (spot: Spot, source: string): Piece =>
  wrapped('del', [unseen(`${placeName(spot)}Gone: `), code(source), unseen('.')], { className: 'changed-gone', dataChanged: spot.name })

/** Puts the marks into a text. Everything that it adds is a piece of the text like any other
    from then on, so `countAll` counts it. `all`: the text as the parser had it. */
export function markChanges(places: readonly ChangedPlace[]) {
  return (tree: { children: unknown[] }, file: { toString: () => string }) => {
    const text = file.toString()
    const spots = spotsIn(text, places)
    if (spots.length === 0) return
    const root = tree as Piece
    // Those that were taken out come last, and from the end, so that no line moves before it is
    // looked for.
    markIn(root, spots, text)
    for (const spot of spots.toReversed()) if (spot.out !== null) putBack(root, spot, spot.out)
  }
}

const offsetsOf = ({ position }: Piece) => [position?.start.offset ?? -1, position?.end.offset ?? -1] as const

function markIn(tree: Piece, spots: readonly Spot[], text: string) {
  /** The last text of each place: gone words at the very end of it go there. */
  const open: { piece: Piece; of: string | null }[] = [{ piece: tree, of: null }]
  for (let next = open.pop(); next; next = open.pop()) {
    const { piece } = next
    let { of } = next
    const line = (piece.position?.start.line ?? 0) - 1
    const spot = PIECES.has(piece.type) ? spots.find((one) => line >= one.line && line < one.end) : undefined
    if (spot && spot.name !== of) {
      of = spot.name
      piece.data = { ...piece.data, hProperties: { ...piece.data?.hProperties, dataChanged: spot.name } }
    }
    if (!piece.children) continue
    piece.children = piece.children.flatMap((child) =>
      child.type === 'text' || child.type === 'inlineCode' ? marked(child, spots, text) : child.type === 'code' ? codeMarked(child, spots) : [child],
    )
    // The last one first, so that they come in the order of the text.
    for (const child of piece.children.toReversed()) if (child.position) open.push({ piece: child, of })
  }
  // Gone words that stood where no text is now, such as at the end of a line.
  for (const spot of spots) for (const { at, words: gone } of spot.gone.splice(0)) nearest(tree, at, spot)?.push(goneIn(spot, gone))
}

/** A block of code that somebody changed: the old one crossed out, and below it the new one. */
function codeMarked(piece: Piece, spots: readonly Spot[]): Piece[] {
  const line = (piece.position?.start.line ?? 0) - 1
  const [from, to] = offsetsOf(piece)
  const spot = spots.find((one) => line >= one.line && line < one.end)
  if (!spot) return [piece]
  const isIn = ({ at }: { at: number }) => at >= from && at <= to
  const gone = spot.gone.filter(isIn)
  spot.gone = spot.gone.filter((one) => !isIn(one))
  const isFresh = spot.fresh.some((one) => one.from < to && one.to > from)
  if (!isFresh && gone.length === 0) return [piece]
  const was = spot.was !== null && spot.line === line && isCode(spot.was) ? [codeGone(spot, spot.was)] : gone.map(({ words }) => goneIn(spot, words))
  return [...was, freshIn(spot, piece, { dataChanged: spot.name })]
}

/** The children of the last piece of a place that begins before this point. */
function nearest(tree: Piece, at: number, spot: Spot): Piece[] | undefined {
  let found: Piece[] | undefined
  const look = (piece: Piece) => {
    const [from] = offsetsOf(piece)
    const line = (piece.position?.start.line ?? 0) - 1
    const holds = ['paragraph', 'heading', 'tableCell'].includes(piece.type)
    if (holds && piece.children && line >= spot.line && line < spot.end && (from <= at || !found)) found = piece.children
    piece.children?.forEach(look)
  }
  look(tree)
  return found
}

/** A text in the pieces that are marked and those between them. */
function marked(piece: Piece, spots: readonly Spot[], text: string): Piece[] {
  const { value = '' } = piece
  const [from, to] = offsetsOf(piece)
  if (from < 0) return [piece]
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
    if (isExact) {
      const steps = [...spot.gone.map((one) => ({ from: one.at, gone: one })), ...spot.fresh.map((one) => ({ from: one.from, fresh: one }))]
      // Of two at one point, what is gone stands before what is new: it was put in first.
      for (const step of steps.sort((a, b) => a.from - b.from)) {
        if ('gone' in step) {
          if (step.from < from || step.from > to || (step.from === to && !isLast(spot, step.from, text, to))) continue
          plain(step.from)
          spot.gone.splice(spot.gone.indexOf(step.gone), 1)
          out.push(goneIn(spot, step.gone.words), words(' '))
        } else {
          const [begin, end] = [Math.max(step.fresh.from, from), Math.min(step.fresh.to, to)]
          if (end <= begin || value.slice(begin - from, end - from).trim() === '') continue
          plain(begin)
          out.push(freshIn(spot, words(value.slice(begin - from, end - from))))
          at = end
        }
      }
    } else if (at === from && spot.fresh.some((one) => one.from < to && one.to > from)) {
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
  return at === to && !spot.fresh.some(({ from }) => from === at) && /^\s*(?:\||$|\n)/.test(text.slice(to))
}

/** Puts what was taken out back in, crossed out: a row into its table, a point into its list, and
    anything else as a paragraph. */
function putBack(tree: Piece, spot: Spot, source: string) {
  const within = (type: string) => {
    let found: Piece | undefined
    const look = (piece: Piece) => {
      const { start, end } = piece.position ?? { start: { line: Infinity }, end: { line: -Infinity } }
      // Also right below its last line, or right above its first one.
      if (piece.type === type && spot.line + 1 >= start.line && spot.line + 1 <= end.line + 1) found = piece
      piece.children?.forEach(look)
    }
    look(tree)
    return found
  }
  const say = (text: string): Piece[] => {
    const plain = plainWords(text)
    return plain === '' ? [] : [goneIn(spot, plain)]
  }
  const data = { hProperties: { dataChanged: spot.name } }
  const at = (pieces: readonly Piece[]) => {
    const i = pieces.findIndex(({ position }) => position !== undefined && position.start.line >= spot.line + 1)
    return i < 0 ? pieces.length : i
  }
  const table = /^[ \t]*\|/.test(source) ? within('table') : undefined
  if (table?.children) {
    const cells = source.trim().replace(/^\||\|$/g, '').split('|').slice(0, table.children[0]?.children?.length ?? 1)
    const row = { type: 'tableRow', data, children: cells.map((cell) => ({ type: 'tableCell', children: say(cell) })) }
    table.children.splice(Math.max(1, at(table.children)), 0, row)
    return
  }
  const list = /^[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]/.test(source) ? within('list') : undefined
  if (list?.children) {
    list.children.splice(at(list.children), 0, { type: 'listItem', data, children: [{ type: 'paragraph', children: say(source) }] })
    return
  }
  tree.children?.splice(at(tree.children), 0, isCode(source) ? codeGone(spot, source) : { type: 'paragraph', data, children: say(source) })
}
