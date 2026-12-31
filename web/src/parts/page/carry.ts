// Puts what others wrote into the editor while somebody may be writing in it.
//
// The block with the cursor is left alone: it waits. And no word may come twice or go. Comparing
// what the editor has with the new text isn't enough for that: a blank at the end of a line, which
// Markdown doesn't keep, already looks like a change there. So the page that the editor's own text
// makes stands between the two. docs/notes/stage-7-trial.md says what went wrong without it.
import { markdownSourceKey, sourceParserCtx, type ParsedMarkdown } from '@milkdown/kit/core'
import type { Ctx } from '@milkdown/kit/ctx'
import type { Node } from '@milkdown/kit/prose/model'
import type { EditorState, Transaction } from '@milkdown/kit/prose/state'
import { ReplaceStep, StepMap } from '@milkdown/kit/prose/transform'
import type { MarkdownSource, SourceBlock } from '@milkdown/kit/transformer'
import { bare, keptText, rows } from './keep.ts'

type Blocks = readonly (SourceBlock | null)[]
const known = (blocks: Blocks | null | undefined): SourceBlock[] | undefined => {
  const all = blocks?.filter((block) => block !== null)
  return all?.length === blocks?.length ? all : undefined
}

/** Reads only what changed in a text, and takes the rest from what was read before. */
function readChanged(ctx: Ctx, old: MarkdownSource | null | undefined, next: string): ParsedMarkdown {
  const parse = ctx.get(sourceParserCtx)
  const all = () => parse(next)
  const blocks = known(old?.blocks)
  // What a link or a footnote points to can stand anywhere, so then all of it is read.
  if (!old || !blocks || blocks.length < 8 || old.detached.length > 0 || [old.source, next].some((text) => /^ {0,3}\[[^\]]+\]:/m.test(text))) return all()
  const was = old.source
  let front = 0
  const least = Math.min(was.length, next.length)
  while (front < least && was[front] === next[front]) front++
  let back = 0
  while (back < least - front && was[was.length - 1 - back] === next[next.length - 1 - back]) back++
  // The blocks that the change touches, and two more on each side: one can grow into the next.
  const touched = blocks.findIndex((block) => block.to >= front)
  const i = Math.max(0, (touched < 0 ? blocks.length - 1 : touched) - 2)
  let j = blocks.length - 1
  while (j > i && (blocks[j]?.from ?? 0) > was.length - back) j--
  j = Math.min(blocks.length - 1, j + 2)
  const [first, last] = [blocks[i], blocks[j]]
  if (!first || !last) return all()
  const more = next.length - was.length
  const from = i === 0 ? 0 : first.from
  const to = j === blocks.length - 1 ? next.length : last.to + more
  const lead = i === 0 ? '' : 'x\n\n'
  const read = parse(lead + next.slice(from, to))
  if (!read.source?.blocks || read.source.detached.length > 0) return all()
  const nodes = read.doc.children.slice(lead ? 1 : 0)
  const places = read.source.blocks.slice(lead ? 1 : 0)
  const before = old.doc.children
  // The outermost ones have to be as they were. Else something open reaches further, such as code.
  const isSame = (a: Node | undefined, b: Node | undefined) => a !== undefined && b !== undefined && a.eq(b)
  if ((i > 0 && !isSame(nodes[0], before[i])) || (j < before.length - 1 && !isSame(nodes.at(-1), before[j]))) return all()
  const doc = old.doc.type.create(old.doc.attrs, [...before.slice(0, i), ...nodes, ...before.slice(j + 1)])
  const move = (block: SourceBlock | null, by: number) => block && { ...block, from: block.from + by, to: block.to + by }
  const moved = [...blocks.slice(0, i), ...places.map((block) => move(block, from - lead.length)), ...blocks.slice(j + 1).map((block) => move(block, more))]
  return { doc, source: { source: next, doc, detached: [], blocks: moved } }
}

/** A stretch of one page, and what stands for it in the other. */
interface Range { fromA: number; toA: number; fromB: number; toB: number }
const size = (nodes: readonly Node[]) => nodes.reduce((sum, node) => sum + node.nodeSize, 0)
/** Blocks that say the same. A point keeps its place if only its number changed. */
const alike = (a: Node, b: Node) => a === b || a.eq(b) || (a.type === b.type && a.type.name === 'list_item' && a.content.eq(b.content))
/** The one stretch in which two blocks of text differ. */
function stretch(a: Node, b: Node, atA: number, atB: number): Range | undefined {
  const start = a.content.findDiffStart(b.content)
  const end = a.content.findDiffEnd(b.content)
  if (start === null || !end) return undefined
  const over = Math.max(0, start - Math.min(end.a, end.b))
  return { fromA: atA + 1 + start, toA: atA + 1 + end.a + over, fromB: atB + 1 + start, toB: atB + 1 + end.b + over }
}

const segments = new Intl.Segmenter(undefined, { granularity: 'word' })
const wordsOf = (text: string) => [...segments.segment(text)].filter(({ isWordLike }) => isWordLike).map(({ segment }) => segment)
const textOf = (node: Node) => node.textBetween(0, node.content.size, ' ', ' ')
/** How often each word stands in some places of a page. A block of text counts as a whole. */
function count(doc: Node, places: readonly (readonly [number, number])[], into: Map<string, number>, by: 1 | -1) {
  for (const [from, to] of places) {
    const [$from, $to] = [doc.resolve(from), doc.resolve(to)]
    const text = doc.textBetween($from.parent.isTextblock ? $from.start() : from, $to.parent.isTextblock ? $to.end() : to, ' ', ' ')
    for (const word of wordsOf(text)) into.set(word, (into.get(word) ?? 0) + by)
  }
}

/** What differs, block by block. Milkdown's own way takes all between the first and the last change
    as one if a page has more than 500 blocks.
    `own`: the block with the cursor. What touches it isn't given back as a change, but as what waits.
    `guess`: take the block that has most of its words for the same one, if others came in beside it.
    Whoever asks for that has to look whether it was right. */
function changesOf(a: Node, b: Node, own?: readonly [number, number], guess = false): { changes: Range[]; waits: Range[] } {
  const changes: Range[] = []
  const waits: Range[] = []
  const isOwn = (from: number, to: number) => own !== undefined && from < own[1] && to > own[0]
  const give = (range: Range) => {
    // Something new can come right at the edge of the block with the cursor, and not into it.
    if (isOwn(range.fromA, range.toA)) waits.push(range)
    else changes.push(range)
  }
  /** Two blocks in the same place. */
  const two = (p: Node, q: Node, atA: number, atB: number) => {
    const all = { fromA: atA, toA: atA + p.nodeSize, fromB: atB, toB: atB + q.nodeSize }
    if (p.type !== q.type || p.isAtom) give(all)
    else if (p.isTextblock) {
      const range = p.sameMarkup(q) && !isOwn(all.fromA, all.toA) ? stretch(p, q, atA, atB) : all
      if (range && !alike(p, q)) give(range)
    } else if (p.sameMarkup(q)) look(p, q, atA + 1, atB + 1)
    else if (!isOwn(all.fromA, all.toA)) give(all)
    else {
      // Only the kind of the list or the number of the point is left waiting then, not what is in it.
      waits.push({ fromA: atA, toA: atA, fromB: atB, toB: atB })
      look(p, q, atA + 1, atB + 1)
    }
  }
  /** The blocks between two that stayed. As many as before: each in its place. Else all of them as
      one, as it is not known which is which. */
  const run = (was: readonly Node[], is: readonly Node[], atA: number, atB: number) => {
    const at = (nodes: readonly Node[], k: number) => size(nodes.slice(0, k))
    if (was.length === is.length) {
      is.forEach((q, k) => {
        const p = was[k]
        if (p) two(p, q, atA + at(was, k), atB + at(is, k))
      })
      return
    }
    const k = guess ? was.findIndex((p, i) => isOwn(atA + at(was, i), atA + at(was, i) + p.nodeSize)) : -1
    const mine = was[k]
    const words = new Set(mine && wordsOf(textOf(mine)))
    const like = is.map((q) => (q.type === mine?.type ? [...new Set(wordsOf(textOf(q)))].filter((word) => words.has(word)).length : 0))
    const most = Math.max(0, ...like)
    const l = like.indexOf(most)
    const theirs = is[l]
    if (most === 0 || !mine || !theirs) {
      give({ fromA: atA, toA: atA + size(was), fromB: atB, toB: atB + size(is) })
      return
    }
    run(was.slice(0, k), is.slice(0, l), atA, atB)
    two(mine, theirs, atA + at(was, k), atB + at(is, l))
    run(was.slice(k + 1), is.slice(l + 1), atA + at(was, k + 1), atB + at(is, l + 1))
  }
  const look = (p: Node, q: Node, startA: number, startB: number) => {
    const [x, y] = [p.children, q.children]
    let [i, j, atA, atB] = [0, 0, startA, startB]
    for (const [i1, j1] of [...rows(x, y, alike), [x.length, y.length] as const]) {
      const [was, is] = [x.slice(i, i1), y.slice(j, j1)]
      run(was, is, atA, atB)
      atA += size(was)
      atB += size(is)
      const [m, n] = [x[i1], y[j1]]
      if (m && n) {
        if (!m.sameMarkup(n)) give({ fromA: atA, toA: atA + m.nodeSize, fromB: atB, toB: atB + n.nodeSize })
        atA += m.nodeSize
        atB += n.nodeSize
      }
      ;[i, j] = [i1 + 1, j1 + 1]
    }
  }
  look(a, b, 0, 0)
  return { changes, waits }
}

const said = new WeakMap<Node, string>()
/** What a block says, without what Markdown doesn't keep and without the number of a point. */
function says(node: Node): string {
  let is = said.get(node)
  if (is === undefined) {
    const kept = bare(node)
    const attrs: unknown = node.type.name === 'list_item' ? node.attrs['checked'] : node.attrs
    is = `${node.type.name}${JSON.stringify(attrs)}(${kept.children.map((child) => (child.isText ? JSON.stringify([child.text, child.marks]) : says(child))).join()})`
    said.set(node, is)
  }
  return is
}
/** Where the editor's page `b` has more than the page that its own text makes, `a`. */
function moreIn(a: Node, b: Node, startA = 0, startB = 0, out: Range[] = []): Range[] {
  const [x, y] = [a.children, b.children]
  let [i, j, atA, atB] = [0, 0, startA, startB]
  for (const [i1, j1] of [...rows(x, y, (p, q) => p === q || says(p) === says(q)), [x.length, y.length] as const]) {
    const [toA, toB] = [atA + size(x.slice(i, i1)), atB + size(y.slice(j, j1))]
    if (toA > atA || toB > atB) out.push({ fromA: atA, toA, fromB: atB, toB })
    ;[atA, atB] = [toA, toB]
    const [m, n] = [x[i1], y[j1]]
    if (m && n) {
      if (m !== n && !m.isTextblock) moreIn(m, n, atA + 1, atB + 1, out)
      else if (m !== n) {
        const range = stretch(m, n, atA, atB)
        if (range) out.push(range)
      }
      atA += m.nodeSize
      atB += n.nodeSize
    }
    ;[i, j] = [i1 + 1, j1 + 1]
  }
  return out
}

/** The step that makes the editor's page into `next`, but for what touches `cursor`: that waits. */
export function carry(ctx: Ctx, state: EditorState, next: string, cursor?: readonly [number, number]): { tr: Transaction; waits: number; changed: number } {
  const mine = readChanged(ctx, markdownSourceKey.getState(state)?.current, keptText(ctx, state))
  const theirs = readChanged(ctx, mine.source, next)
  const more = cursor ? moreIn(mine.doc, state.doc) : []
  const here = new StepMap(more.flatMap((c) => [c.fromA, c.toA - c.fromA, c.toB - c.fromB]))
  const back = here.invert()
  const own = cursor && ([back.map(cursor[0], -1), back.map(cursor[1], 1)] as const)
  const isInside = (at: number) => more.some((c) => at > c.fromA && at < c.toA)
  let sure: Range[] = []
  let waits = 0
  for (const guess of [true, false]) {
    // Nobody is in the page: then all of it comes in, and nothing has to be carried over.
    const found = own ? changesOf(mine.doc, theirs.doc, own, guess) : changesOf(state.doc, theirs.doc)
    sure = found.changes.filter((c) => !isInside(c.fromA) && !isInside(c.toA))
    const held = [...found.waits, ...found.changes.filter((c) => !sure.includes(c))]
    waits = held.length
    if (waits === 0 || sure.length === 0) break
    // No word may go from what waits to what is shown: it would stand there twice. And none the
    // other way: it would be gone. Then all of it waits.
    const [shown, kept] = [new Map<string, number>(), new Map<string, number>()]
    for (const [some, into] of [[sure, shown], [held, kept]] as const) {
      count(mine.doc, some.map((c) => [c.fromA, c.toA]), into, -1)
      count(theirs.doc, some.map((c) => [c.fromB, c.toB]), into, 1)
    }
    if (![...kept].some(([word, often]) => often * (shown.get(word) ?? 0) < 0)) break
    waits += sure.length
    sure = []
  }
  const { tr } = state
  for (const c of sure.toReversed()) {
    const start = here.map(c.fromA, 1)
    const end = Math.max(start, here.map(c.toA, -1))
    const slice = theirs.doc.slice(c.fromB, c.toB)
    // As it was read. `replace` would add what the schema wants, such as a row to an empty table.
    if (tr.maybeStep(new ReplaceStep(start, end, slice)).failed !== null) tr.replace(start, end, slice)
  }
  // If all of it waits, the text that counts is the one before. Else it is theirs, with only the
  // piece at the cursor as it is here.
  tr.setMeta(markdownSourceKey, { source: waits > 0 && sure.length === 0 ? mine.source : theirs.source }).setMeta('addToHistory', false)
  return { tr, waits, changed: sure.length }
}
