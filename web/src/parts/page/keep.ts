// Puts what changed in the editor into the text as it was, and touches nothing else.
//
// Milkdown writes a changed block anew, in its own form: a whole list, a whole table. So such a
// block is written twice, as it was read and as it is now. What differs between those two is what
// somebody did, and only that goes into the old text. Then the place is read once more: it has to
// be what the editor shows. docs/notes/stage-7-trial.md has what was tried, and how often.
import { documentSerializerCtx, markdownSourceKey, parserCtx, schemaCtx, serializerCtx } from '@milkdown/kit/core'
import type { Ctx } from '@milkdown/kit/ctx'
import type { Node } from '@milkdown/kit/prose/model'
import type { EditorState } from '@milkdown/kit/prose/state'
import { diffArrays, diffChars, diffLines, diffWordsWithSpace, type Change } from 'diff'

/** `was` from..to stands where `is` from..to does. */
interface Hunk { a0: number; a1: number; b0: number; b1: number }
interface Edit { from: number; to: number; text: string }

function hunksOf(changes: readonly Change[], a = 0, b = 0): Hunk[] {
  const out: Hunk[] = []
  let open: Hunk | undefined
  for (const { value, added, removed } of changes) {
    if (!added && !removed) {
      a += value.length
      b += value.length
      open = undefined
      continue
    }
    if (!open) {
      open = { a0: a, a1: a, b0: b, b1: b }
      out.push(open)
    }
    if (removed) open.a1 = a += value.length
    else open.b1 = b += value.length
  }
  return out
}

/** Where two texts differ: by lines first, and then inside of those. */
function differ(a: string, b: string, fine: (a: string, b: string) => Change[]): Hunk[] {
  if (a === b) return []
  return hunksOf(diffLines(a, b)).flatMap((h) => {
    const [x, y] = [a.slice(h.a0, h.a1), b.slice(h.b0, h.b1)]
    return x && y ? hunksOf(fine(x, y), h.a0, h.b0) : [h]
  })
}

/** What stands in front of a line in a list or a quote. */
const leadOf = (line: string) => /^[ \t>]*/.exec(line)?.[0] ?? ''
const linesIn = (text: string, end = '\n') => text.split(end).length - 1

interface Way {
  /** Words that come in go behind what only the source has at that place, and not before it. */
  later?: boolean
  /** All that was done counts as one change. */
  single?: boolean
  /** New lines are moved in as far as the lines around them. */
  indent?: boolean
}

/** The change from `was` to `is`, done to `source`, which says the same as `was` in another form. */
function patch(source: string, was: string, is: string, { later = false, single = false, indent = true }: Way): string {
  // Windows line ends are taken out for this, and are back at the end.
  const windows: number[] = []
  let plain = ''
  for (let at = 0; at < source.length; at++) {
    if (source[at] === '\r' && source[at + 1] === '\n') windows.push(plain.length)
    else plain += source.charAt(at)
  }
  const isWindows = windows.length * 2 > linesIn(plain)
  const form = differ(was, plain, diffChars)
  // What somebody types is mostly one change: all between what stayed in front and behind.
  let front = 0
  while (front < was.length && front < is.length && was[front] === is[front]) front++
  let back = 0
  while (back < was.length - front && back < is.length - front && was.at(-1 - back) === is.at(-1 - back)) back++
  // Whole new lines begin at the start of a line, not in the middle of one that looks alike.
  const cut = is.slice(front, is.length - back)
  const turn = cut.lastIndexOf('\n') + 1
  if (front + back === was.length && turn > 0 && turn < cut.length && is.slice(front - (cut.length - turn), front) === cut.slice(turn)) {
    front -= cut.length - turn
    back += cut.length - turn
  }
  const done = single ? [{ a0: front, a1: was.length - back, b0: front, b1: is.length - back }] : differ(was, is, diffWordsWithSpace)
  // A place where the source has another form is taken as a whole, if the change is inside of it.
  const spans = done.map((d) => {
    let { a0, a1 } = d
    for (const f of form) {
      const isApart = f.a1 <= a0 || f.a0 >= a1
      if (isApart && !(a0 === a1 && f.a0 < a0 && f.a1 > a0)) continue
      if (f.a0 === f.a1) continue
      a0 = Math.min(a0, f.a0)
      a1 = Math.max(a1, f.a1)
    }
    return { a0, a1, parts: [d] }
  })
  const joined: typeof spans = []
  for (const s of spans) {
    const last = joined.at(-1)
    if (last && s.a0 < last.a1) {
      last.a1 = Math.max(last.a1, s.a1)
      last.parts.push(...s.parts)
    } else joined.push(s)
  }
  /** Where a place of `was` is in the source. `end`: the place behind something. */
  const find = (at: number, end: boolean) => {
    let shift = 0
    for (const f of form) {
      if (f.a0 > at || (f.a0 === at && end)) break
      if (f.a1 > at) return f.b0
      shift = f.b1 - f.a1
    }
    return at + shift
  }
  const asThere = (at: number, text: string) => {
    if (!indent || (at > 0 && was[at - 1] !== '\n') || !text.includes('\n')) return text
    return text.split('\n').map((line) => {
      const own = leadOf(line)
      if (!own) return line
      let best: string | undefined
      let far = Infinity
      for (let start = 0; start < was.length; start = was.indexOf('\n', start) + 1 || was.length) {
        if (Math.abs(start - at) >= far || leadOf(was.slice(start, start + 200)) !== own) continue
        far = Math.abs(start - at)
        const there = find(start + own.length, true)
        best = leadOf(plain.slice(plain.lastIndexOf('\n', there - 1) + 1))
      }
      return best === undefined ? line : best + line.slice(own.length)
    }).join('\n')
  }
  const edits = joined.map(({ a0, a1, parts }): Edit => {
    let text = ''
    let at = a0
    for (const p of parts) {
      text += was.slice(at, p.a0) + asThere(p.a0, is.slice(p.b0, p.b1))
      at = p.a1
    }
    text += was.slice(at, a1)
    if (a0 < a1) return { from: find(a0, false), to: find(a1, true), text }
    const where = find(a0, !later)
    return { from: where, to: where, text }
  })
  let out = ''
  let at = 0
  const take = (to: number) => {
    for (const end of windows) {
      if (end < at || end >= to) continue
      out += `${plain.slice(at, end)}\r`
      at = end
    }
    out += plain.slice(at, to)
    at = Math.max(at, to)
  }
  for (const e of edits) {
    take(e.from)
    // The line end at which somebody wrote goes behind the new words, with its own form.
    out += isWindows ? e.text.replace(/\n/g, '\r\n') : e.text
    at = Math.max(at, e.to)
  }
  take(plain.length)
  return out
}

/** Which blocks of two pages are the same ones, however long the pages are. */
export function rows(a: readonly Node[], b: readonly Node[], same: (a: Node, b: Node) => boolean): [number, number][] {
  const out: [number, number][] = []
  let [i, j] = [0, 0]
  // If nearly all is new there is no use in looking for what stayed. Then it gives nothing back.
  const parts = diffArrays([...a], [...b], { comparator: same, maxEditLength: 2000 })
  for (const { count, added, removed } of parts ?? []) {
    if (added) j += count
    else if (removed) i += count
    else for (let k = 0; k < count; k++) out.push([i++, j++])
  }
  return out
}

const isBlank = ({ type, childCount }: Node) => type.name === 'paragraph' && childCount === 0
const isCode = ({ type, marks }: Node) => type.spec.code === true || marks.some((mark) => mark.type.spec.code === true)
const kept = new WeakMap<Node, Node>()

/** A block without what Markdown can't keep: blanks and line breaks at the ends of a paragraph or a
    heading, and empty paragraphs. Somebody who types makes a blank behind every word, and without
    this each of them would look like a change of form for all of the page. In code a blank counts. */
export function bare(node: Node): Node {
  if (node.isLeaf || node.isText || isCode(node)) return node
  const known = kept.get(node)
  if (known) return known
  let children = [...node.children]
  if (node.type.name === 'paragraph' || node.type.name === 'heading') {
    for (const [at, ends] of [[0, /^[ \t\n]+/], [-1, /[ \t\n]+$/]] as const) {
      for (let one = children.at(at); one; one = children.at(at)) {
        const text = one.isText && !isCode(one) ? (one.text ?? '').replace(ends, '') : one.type.name === 'hardbreak' ? '' : one.text
        if (text === one.text) break
        children = at === 0 ? children.slice(1) : children.slice(0, -1)
        if (!text) continue
        const cut = node.type.schema.text(text, one.marks)
        children = at === 0 ? [cut, ...children] : [...children, cut]
        break
      }
    }
  } else {
    children = children.map(bare)
    const isFull = children.some((child) => !isBlank(child))
    if (isFull) children = children.filter((child, i) => !isBlank(child) || (i === 0 && node.type.name === 'list_item'))
    else if (node.type.name === 'doc') children = children.slice(0, 1)
  }
  const isSame = children.length === node.childCount && children.every((child, i) => child === node.child(i))
  const is = isSame ? node : node.type.create(node.attrs, children, node.marks)
  kept.set(node, is)
  return is
}

const written = new WeakMap<Node, string>()

/** The text of the page as the editor has it now. */
export function keptText(ctx: Ctx, state: EditorState): string {
  const sources = markdownSourceKey.getState(state)
  const source = sources?.current
  const serialize = ctx.get(serializerCtx)
  const page = bare(state.doc)
  /** Milkdown's own text, all of it. That is the last way, and the one for a page that was empty. */
  const whole = () => {
    const all = page.childCount === 1 && page.children.every(isBlank) ? '' : ctx.get(documentSerializerCtx)(page, sources)
    // The editor doesn't show where a link by its name leads, so nobody meant to take that out.
    const gone = (source?.detached ?? []).map(({ from, to }) => source?.source.slice(from, to).trim() ?? '').filter((one) => !all.includes(one))
    return gone.length === 0 ? all : `${[all.trimEnd(), ...gone].filter((one) => one !== '').join('\n\n')}\n`
  }
  if (!source) return whole()
  if (state.doc === source.doc) return source.source
  const text = source.source
  const places = (source.blocks ?? []).filter((place) => place !== null)
  if (!source.blocks || places.length !== source.blocks.length || places.length !== source.doc.childCount) return whole()
  const parse = ctx.get(parserCtx)
  const top = ctx.get(schemaCtx).topNodeType
  const write = (nodes: readonly Node[]) => serialize(top.create(null, [...nodes])).replace(/\n$/, '')
  const one = (node: Node) => {
    let is = written.get(node)
    if (is === undefined) {
      is = write([node])
      written.set(node, is)
    }
    return is
  }
  const same = (a: Node | undefined, b: Node | undefined) => a !== undefined && b !== undefined && (a === b || a.eq(b) || (a.type === b.type && one(a) === one(b)))
  // One for each place of the text, so none of them may go here, also not an empty one.
  const old = source.doc.children.map(bare)
  const now = page.children.filter((node) => !isBlank(node))
  const begin = (i: number) => places[i]?.from ?? text.length
  const end = (i: number) => places[i]?.to ?? 0

  // Which blocks are the same ones: from both ends, and then the longest row between.
  let head = 0
  while (head < old.length && head < now.length && same(old[head], now[head])) head++
  let tail = 0
  while (tail < old.length - head && tail < now.length - head && same(old.at(-1 - tail), now.at(-1 - tail))) tail++
  const pairs = rows(old.slice(head, old.length - tail), now.slice(head, now.length - tail), same).map(([x, y]): [number, number] => [head + x, head + y])
  pairs.push([old.length - tail, now.length - tail])

  const notes = old.map((node, i) => ({ node, i })).filter(({ node }) => node.type.name === 'footnote_definition')
  const eol = linesIn(text, '\r\n') * 2 > linesIn(text) ? '\r\n' : '\n'
  // What a block looked like, for one that was only moved.
  const spare = new Map<string, number[]>()
  const paired = new Set(pairs.map(([i]) => i))
  old.forEach((node, k) => {
    if (k >= head && k < old.length - tail && !paired.has(k)) spare.set(one(node), [...(spare.get(one(node)) ?? []), k])
  })
  const formOf = (node: Node) => {
    const k = spare.get(one(node))?.shift()
    return k === undefined ? one(node).replace(/\n/g, eol) : text.slice(begin(k), end(k))
  }

  /** Whether these two are the same block, also in the unchanged end of the page. */
  const matched = new Set(pairs.map(([x, y]) => `${String(x)} ${String(y)}`))
  const isPair = (x: number, y: number) => matched.has(`${String(x)} ${String(y)}`) || (x >= old.length - tail && x - y === old.length - now.length)

  /** The new text from old block `i` up to `i1`, for the new blocks `j` up to `j1`. */
  const mend = (i: number, i1: number, j: number, j1: number): Edit | undefined => {
    const [was, is] = [old.slice(i, i1), now.slice(j, j1)]
    const from = was.length > 0 ? begin(i) : i > 0 ? end(i - 1) : i1 < old.length ? begin(i1) : 0
    const to = was.length > 0 ? end(i1 - 1) : from
    const gap = /^\s*/.exec(text.slice(to, i1 < old.length ? begin(i1) : to))?.[0] ?? ''
    // Read once more with a neighbor on each side, and with what links and footnotes point to.
    const before = i > 0 ? begin(i - 1) : 0
    const behind = i1 < old.length ? end(i1) : text.length
    const lead = before > 0 ? 'x\n\n' : ''
    const far = notes.filter(({ i: k }) => k < i - 1 || k > i1)
    const defs = source.detached.filter((d) => d.to <= before || d.from >= behind).map((d) => text.slice(d.from, d.to))
    const should = [...old.slice(Math.max(0, i - 1), i), ...is, ...old.slice(i1, i1 + 1), ...far.map(({ node }) => node)]
    /** What stands between the blocks and isn't shown, such as where a link by its name leads. Whoever
        takes the blocks around it out never saw it, and a link far away may need it. */
    const unseen = (e: Edit) => source.detached.filter((d) => d.from < e.to && d.to > e.from).map((d) => text.slice(d.from, d.to).trim()).filter((one) => !e.text.includes(one))
    const isRight = (e: Edit) => {
      if (unseen(e).length > 0) return false
      const asText = [lead + text.slice(before, e.from) + e.text + text.slice(e.to, behind), ...defs, ...far.map(({ i: k }) => text.slice(begin(k), end(k)))].join('\n\n')
      const got = parse(asText).children.slice(lead ? 1 : 0).filter((node) => !isBlank(node))
      const wanted = should.filter((node) => !isBlank(node))
      return got.length === wanted.length && got.every((node, k) => same(bare(node), wanted[k]))
    }
    const first = (...tries: (() => Edit)[]) => {
      for (const t of tries) {
        const e = t()
        if (isRight(e)) return e
        const beside = unseen(e)
        if (beside.length === 0) continue
        const ends = e.to < text.length && !/^\s/.test(text.slice(e.to)) ? eol + eol : ''
        const both = { ...e, text: [e.text.trimEnd(), ...beside].filter((one) => one !== '').join(eol + eol) + ends }
        if (isRight(both)) return both
      }
      return undefined
    }
    if (is.length === 0) {
      return first(
        () => ({ from, to: to + gap.length, text: '' }),
        () => ({ from, to, text: '' }),
        () => ({ from: i > 0 ? end(i - 1) : 0, to: to + gap.length, text: eol + eol }),
      )
    }
    if (was.length > 0) {
      const [a, b] = [write(was), write(is)]
      const own = text.slice(from, to)
      const ways: Way[] = [{ single: true }, { single: true, later: true }, {}, { later: true }, { indent: false }]
      const e = first(...ways.map((way) => () => ({ from, to, text: patch(own, a, b, way) })))
      if (e) return e
    }
    const mid = is.map(formOf).join(eol + eol)
    return first(
      () => ({ from, to, text: was.length > 0 ? mid : i > 0 ? eol + eol + mid : old.length > 0 ? mid + eol + eol : mid }),
      // The blocks around it may have stood close together.
      () => ({ from, to: to + gap.length, text: (was.length > 0 || i === 0 ? '' : eol + eol) + mid + eol + eol }),
      () => ({ from: i > 0 ? end(i - 1) : from, to: to + gap.length, text: (i > 0 ? eol + eol : '') + mid + (i1 < old.length ? eol + eol : gap) }),
      () => ({ from, to, text: write(is).replace(/\n/g, eol) }),
    )
  }

  const edits: Edit[] = []
  let [i, j] = [head, head]
  for (const [i1, j1] of pairs) {
    if (i1 < i) continue // Written along with the one before.
    let more = 0
    if (i1 > i || j1 > j) {
      let e = mend(i, i1, j, j1)
      // Two lists that now follow each other would be one: then the neighbor is written too.
      while (!e && more < 3 && i1 + more < old.length && j1 + more < now.length && isPair(i1 + more, j1 + more)) {
        more++
        e = mend(i, i1 + more, j, j1 + more)
      }
      if (!e) return whole()
      edits.push(e)
    }
    ;[i, j] = more > 0 ? [i1 + more, j1 + more] : [i1 + 1, j1 + 1]
  }
  let out = ''
  let at = 0
  for (const e of edits) {
    out += text.slice(at, e.from) + e.text
    at = e.to
  }
  return out + text.slice(at)
}
