// What others changed, marked in the editor while the page can be written as before. Nothing of it is in
// the text: new words get a ground, and words that are gone are drawn by the style sheet, so they can't
// be written in, copied or saved.
import type { Node } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import type { MarkdownSource } from '@milkdown/kit/transformer'
import { plainWords, wordsChanged, type ChangedPlace, type Run } from '../changed.ts'
import { blocksOf } from './signs.ts'

const marksKey = new PluginKey<DecorationSet>('nonlinear marks')

/** They go along with the words while somebody writes. Nothing is compared for that. */
export const marks = () =>
  new Plugin<DecorationSet>({
    key: marksKey,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => (tr.getMeta(marksKey) as DecorationSet | undefined) ?? set.map(tr.mapping, tr.doc),
    },
    props: {
      decorations: (state) => marksKey.getState(state),
      // WebKit would give the new words the look of the mark that they replace, as a style of their own.
      // So the editor writes them, as it does over several paragraphs.
      handleKeyPress: (view, event) => {
        const { selection, tr } = view.state
        const { from, to, empty } = selection
        if (empty || event.key.length !== 1 || event.ctrlKey || event.metaKey || !(selection instanceof TextSelection)) return false
        if (marksKey.getState(view.state)?.find(from, to).length === 0) return false
        const text = event.key
        const write = () => tr.insertText(text).scrollIntoView().setMeta('uiEvent', 'input')
        if (!view.someProp('handleTextInput', (takes) => takes(view, from, to, text, write))) view.dispatch(write())
        return true
      },
    },
  })

/** So long all places together may be compared word by word, in milliseconds. After that the others are
    marked as a whole. */
const TIME = 200
const LONGEST_GONE = 5000

/** The letters of a paragraph or a row, and where each stands in the editor. */
function lettersOf(node: Node, pos: number): { text: string; at: number[] } {
  let text = ''
  const at: number[] = []
  const add = (words: string, from: number, step: number) => {
    for (let i = 0; i < words.length; i++) at.push(from + i * step)
    text += words
  }
  node.descendants((one, offset) => {
    const here = pos + 1 + offset
    // Cells and paragraphs in them are words of their own.
    if (one.isTextblock && text !== '') add(' ', here, 0)
    if (one.isText) add(one.text ?? '', here, 1)
    else if (one.type.name === 'hardbreak') add(' ', here, 0)
  })
  return { text, at }
}

const even = (text: string) => text.replace(/\s+/g, ' ').trim()

interface Target { node: Node; pos: number }

/** The paragraphs, headings and rows in a block. */
function piecesIn(top: Node, pos: number): Target[] {
  if (top.isTextblock) return [{ node: top, pos }]
  const all: Target[] = []
  top.descendants((node, offset) => {
    const isPiece = node.isTextblock || /_row$/.test(node.type.name)
    if (isPiece) all.push({ node, pos: pos + 1 + offset })
    return !isPiece
  })
  return all
}

/** Words that the style sheet draws, so that they are no text of the page. VoiceOver reads them as a name. */
const drawn = (kind: 'gone' | 'new', words: string) => {
  const dom = document.createElement('span')
  const text = words.slice(0, LONGEST_GONE)
  dom.className = `changed-${kind}`
  dom.dataset['gone'] = text.length < words.length ? `${text}…` : text
  // Nobody has seen all of it then.
  if (text.length < words.length) dom.dataset['cut'] = ''
  dom.role = 'img'
  dom.ariaLabel = `${kind === 'gone' ? 'Removed' : 'Added'}: ${text}`
  return dom
}
const gone = (words: string) => () => {
  const dom = drawn('gone', words)
  dom.contentEditable = 'false'
  return dom
}
/** A line of its own, for a piece that is gone as a whole, or that nobody can find again in the editor,
    such as a picture. There both texts stand in it. */
const ownLine = (was: string, now: string, place: string) => () => {
  const dom = document.createElement('div')
  dom.className = 'page-gone'
  dom.dataset['changed'] = place
  for (const [kind, words] of [['gone', was], ['new', now]] as const) {
    if (words === '') continue
    dom.append(drawn(kind, words))
  }
  dom.contentEditable = 'false'
  return dom
}
const beside = (at: number, key: string, draw: () => HTMLElement) =>
  Decoration.widget(at, draw, { key, side: -1, ignoreSelection: true, marks: [], stopEvent: () => true })

function marksIn({ node, pos }: Target, was: string | null, name: string, isLate: boolean): Decoration[] {
  const { text, at } = lettersOf(node, pos)
  const before = was === null ? '' : plainWords(was)
  const runs: readonly Run[] = was === null ? [{ text, kind: 'new' }]
    : isLate ? [{ text: before, kind: 'gone' }, { text, kind: 'new' }] : wordsChanged(before, text)
  const out = [Decoration.node(pos, pos + node.nodeSize, { 'data-changed': name })]
  let from = 0
  for (const [i, run] of runs.entries()) {
    if (run.kind === 'gone') {
      const words = even(run.text)
      const next = runs[i + 1]
      if (words !== '' && !(next?.kind === 'new' && even(next.text) === words)) {
        out.push(beside(at[from] ?? pos + node.nodeSize - 1, `gone ${name} ${String(from)} ${words}`, gone(words)))
      }
      continue
    }
    const end = from + run.text.length
    if (run.kind === 'new' && run.text.trim() !== '') {
      const last = end - (run.text.length - run.text.trimEnd().length)
      let start = from + (run.text.length - run.text.trimStart().length)
      // A cell or a picture can stand between two of the letters.
      for (let j = start + 1; j <= last; j++) {
        const [a, b] = [at[j - 1] ?? 0, at[j]]
        if (j < last && b === a + 1) continue
        const first = at[start] ?? 0
        if (a >= first) out.push(Decoration.inline(first, a + 1, { nodeName: 'mark', class: 'changed-new' }))
        start = j
      }
    }
    from = end
  }
  return out
}

/** The marks of these places. `source`: what the editor shows, if the lines count in it. */
export function marksOf(doc: Node, places: readonly Pick<ChangedPlace, 'line' | 'was' | 'now'>[], source: MarkdownSource): Decoration[] {
  const found = blocksOf(doc, source)
  if (!found) return []
  const { starts, blocks } = found
  const offsets = [0]
  for (const line of source.source.split('\n')) offsets.push((offsets.at(-1) ?? 0) + line.length + 1)
  const ends = performance.now() + TIME
  const used = new Set<number>()
  const wordsOf = (text: string | null) => even(plainWords(text ?? '')) || even(text ?? '')
  const aloneAt = (at: number, name: string, was: string | null, now: string | null) =>
    beside(at, `alone ${name} ${wordsOf(was)} ${wordsOf(now)}`, ownLine(wordsOf(was), wordsOf(now), name))
  return places.flatMap(({ line, was, now }, i) => {
    const name = String(i + 1)
    const offset = offsets[line] ?? source.source.length
    const index = blocks.findIndex((block) => block !== null && block.to > offset)
    const pos = starts[index]
    const top = pos === undefined ? null : doc.nodeAt(pos)
    const begins = blocks[index]?.from ?? 0
    if (now === null) {
      return [aloneAt(pos === undefined || !top ? doc.content.size : begins >= offset ? pos : pos + top.nodeSize, name, was, now)]
    }
    if (pos === undefined || !top) return [aloneAt(doc.content.size, name, was, now)]
    const all = piecesIn(top, pos)
    const wanted = even(plainWords(now))
    const same = all.filter((one) => !used.has(one.pos) && even(lettersOf(one.node, one.pos).text) === wanted)
    // Of several that say the same, the one with as many before it as in the text.
    const before = source.source.slice(begins, offset).split('\n').filter((one) => even(plainWords(one)) === wanted).length
    const alike = all.filter((one) => even(lettersOf(one.node, one.pos).text) === wanted)
    const target = (alike[before] && !used.has(alike[before].pos) ? alike[before] : undefined) ?? same[0]
    if (!target) return [aloneAt(pos, name, was, now)]
    used.add(target.pos)
    return marksIn(target, was, name, performance.now() > ends)
  })
}

/** Puts the marks where they belong. None if the editor shows another text than they are about, such as
    while a change waits at the cursor: an old one would pass for a new one, and be taken back for it. */
export function placeMarks(state: EditorState, places: readonly ChangedPlace[], source: MarkdownSource | null | undefined): Transaction | undefined {
  if (places.length === 0 || !source) {
    return marksKey.getState(state) === DecorationSet.empty ? undefined : state.tr.setMeta(marksKey, DecorationSet.empty).setMeta('addToHistory', false)
  }
  return state.tr.setMeta(marksKey, DecorationSet.create(state.doc, marksOf(state.doc, places, source))).setMeta('addToHistory', false)
}
