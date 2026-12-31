// Files on their way into a page. Each has its place between two blocks until the server has it, and
// is no part of the text before that: a page never says something that isn't there.
import { Plugin, PluginKey, TextSelection, type Command, type EditorState } from '@milkdown/kit/prose/state'
import type { Node, ResolvedPos } from '@milkdown/kit/prose/model'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import { addressOfFile, type Landed } from './files.tsx'

const uploadsKey = new PluginKey<DecorationSet>('nonlinear uploads')

export const uploads = () =>
  new Plugin<DecorationSet>({
    key: uploadsKey,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => (tr.getMeta(uploadsKey) as DecorationSet | undefined) ?? set.map(tr.mapping, tr.doc),
    },
    props: { decorations: (state) => uploadsKey.getState(state) },
  })

const isNamed = (key: string) => (spec: { key?: string }) => spec.key === key
export const placeOf = (state: EditorState, key: string) => uploadsKey.getState(state)?.find(undefined, undefined, isNamed(key))[0]?.from

/** What has room for blocks of all kinds. */
const around = ['doc', 'list_item', 'blockquote']

/** Between which blocks something goes that is put in here: below the paragraph, or above it if there
    is nothing in it yet. A cell of a table has room only for words, so there it goes below the table. */
export function besides($at: ResolvedPos): number {
  for (let depth = $at.depth; depth > 0; depth--) {
    if (!around.includes($at.node(depth - 1).type.name)) continue
    // The first paragraph of a point holds its place, so nothing can stand above that.
    const isFree = $at.node(depth).type.name === 'paragraph' && $at.node(depth).childCount === 0 && $at.node(depth - 1).type.name === 'doc'
    return isFree ? $at.before(depth) : $at.after(depth)
  }
  return $at.pos
}

/** Shows these at a place, one below the other, and only these any more. One that has a place keeps it. */
export function placeUploads(state: EditorState, all: readonly { key: string; dom: HTMLElement }[], at: number) {
  const set = all.map(({ key, dom }) => Decoration.widget(placeOf(state, key) ?? at, dom, { key, side: -1, ignoreSelection: true, stopEvent: () => true }))
  return state.tr.setMeta(uploadsKey, DecorationSet.create(state.doc, set)).setMeta('addToHistory', false)
}

/** Puts a file of the page where it waited, as a paragraph of its own. */
export const putFile = (at: number, { id, name, isPicture }: Landed): Command => ({ doc, schema, tr }, dispatch) => {
  const { paragraph, image } = schema.nodes
  const { link } = schema.marks
  if (!paragraph || !image || !link) return false
  const href = addressOfFile(id)
  const inside = isPicture ? image.create({ src: href, alt: '', title: '' }) : schema.text(name, [link.create({ href })])
  const block = paragraph.create(null, inside)
  // What others wrote meanwhile can have taken its place into a table, or away.
  const $at = doc.resolve(Math.min(at, doc.content.size))
  const hasRoom = around.includes($at.parent.type.name) && $at.parent.canReplaceWith($at.index(), $at.index(), paragraph)
  let from = hasRoom ? $at.pos : besides($at)
  tr.insert(from, block)
  if (!tr.docChanged) {
    from = doc.content.size
    tr.insert(from, block)
  }
  const isEmpty = (one: Node | null) => one?.type === paragraph && one.childCount === 0
  const rest = tr.doc.slice(from + block.nodeSize).content
  if (tr.doc.resolve(from).depth === 0 && rest.content.every(isEmpty)) {
    // It ends the page. The empty lines above it were for the next words, and would be a gap now.
    const cursor = () => (tr.selection.$from.depth > 0 ? tr.selection.$from.before(1) : tr.selection.from)
    for (let above = tr.doc.resolve(from).nodeBefore; isEmpty(above) && cursor() !== from - 2; above = tr.doc.resolve(from).nodeBefore) {
      tr.delete(from - 2, from)
      from -= 2
    }
    // Somebody goes on writing below it.
    if (rest.childCount === 0 && tr.selection instanceof TextSelection) tr.insert(tr.doc.content.size, paragraph.create())
  }
  if (!tr.docChanged) return false
  dispatch?.(tr)
  return true
}
