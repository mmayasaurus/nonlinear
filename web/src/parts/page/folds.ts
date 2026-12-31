// A part of a page that folds. In the text it is a quote whose first line says so, `> [!fold]- Title`,
// as Obsidian writes a callout that folds. A `<details>` would need a tag at its end, and that one
// could be lost when two change the page at once. Here each line says by itself where it belongs.
// Whether it is folded now is no part of the text: whoever looks into it changes no page.
import type { Node } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey, TextSelection, type Command, type EditorState } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import { foldIn } from './markdown.ts'

interface Folds {
  /** Where those begin that somebody opened or closed. */
  changed: readonly number[]
  set: DecorationSet
}
const foldsKey = new PluginKey<Folds>('nonlinear folds')

/** Where the title of a part ends, counted from where the part begins. */
function titleEnd(node: Node): number {
  const { firstChild: first } = node
  let end = 2 + (first?.content.size ?? 0)
  first?.descendants((one, at) => {
    const broken = one.isText ? (one.text?.indexOf('\n') ?? -1) : one.type.name === 'hardbreak' ? 0 : -1
    if (broken >= 0) end = Math.min(end, 2 + at + broken)
  })
  return end
}

const isOpenAt = (node: Node, pos: number, changed: readonly number[]) => (foldIn(node) === 'open') !== changed.includes(pos)

/** The parts around a place that are closed, and have it in what doesn't show. */
function hidden({ selection }: EditorState, changed: readonly number[]): number[] {
  if (!(selection instanceof TextSelection)) return []
  const { $from } = selection
  const out: number[] = []
  for (let depth = $from.depth; depth > 0; depth--) {
    const [node, pos] = [$from.node(depth), $from.before(depth)]
    if (foldIn(node) !== undefined && !isOpenAt(node, pos, changed) && $from.pos > pos + titleEnd(node)) out.push(pos)
  }
  return out
}

function draw(doc: Node, changed: readonly number[], icon: () => globalThis.Node | undefined): DecorationSet {
  const out: Decoration[] = []
  doc.descendants((node, pos) => {
    if (foldIn(node) === undefined) return !node.isTextblock
    const isOpen = isOpenAt(node, pos, changed)
    out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'page-fold', 'data-open': String(isOpen) }))
    out.push(Decoration.widget(pos + 1, (view) => {
      const dom = document.createElement('span')
      dom.className = 'page-fold-sign'
      dom.contentEditable = 'false'
      dom.setAttribute('role', 'button')
      // VoiceOver can go to it. Tab doesn't stop at each one: ⌘Enter in the title does the same.
      dom.tabIndex = -1
      dom.setAttribute('aria-expanded', String(isOpen))
      dom.setAttribute('aria-label', isOpen ? 'Hide this part' : 'Show this part')
      dom.append(icon() ?? '')
      dom.addEventListener('mousedown', (event) => { event.preventDefault() })
      const toggle = () => {
        // Others may have written above it since it was drawn.
        const $at = view.state.doc.resolve(view.posAtDOM(dom, 0))
        let depth = $at.depth
        while (depth > 0 && foldIn($at.node(depth)) === undefined) depth--
        if (depth === 0) return
        const [at, hadFocus] = [$at.before(depth), dom === document.activeElement]
        toggleFold(at)(view.state, view.dispatch)
        // Another one is drawn in its place.
        const now = view.nodeDOM(at)
        if (hadFocus && now instanceof HTMLElement) now.querySelector<HTMLElement>('.page-fold-sign')?.focus()
      }
      dom.addEventListener('click', toggle)
      dom.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        toggle()
      })
      return dom
    }, { key: `fold ${String(isOpen)}`, side: -2, ignoreSelection: true, stopEvent: ({ type }) => type.startsWith('key') }))
    if (!isOpen) {
      const end = pos + titleEnd(node)
      node.forEach((child, offset, index) => {
        const at = pos + 1 + offset
        if (index > 0) out.push(Decoration.node(at, at + child.nodeSize, { class: 'page-folded-away' }))
        else if (end < at + child.nodeSize - 1) out.push(Decoration.inline(end, at + child.nodeSize - 1, { class: 'page-folded-away' }))
      })
    }
    return true
  })
  return DecorationSet.create(doc, out)
}

export const folds = (icon: () => globalThis.Node | undefined) =>
  new Plugin<Folds>({
    key: foldsKey,
    state: {
      init: (_, { doc }) => ({ changed: [], set: draw(doc, [], icon) }),
      apply: (tr, before, _, state) => {
        const toggled = tr.getMeta(foldsKey) as number | undefined
        if (!tr.docChanged && toggled === undefined && !tr.selectionSet) return before
        const { doc } = state
        let changed = before.changed
        if (tr.docChanged) {
          // What others write can come as a new block in its place. It stays as somebody left it.
          changed = [...new Set(changed.map((at) => tr.mapping.map(at)))].filter((at) => {
            const node = at < doc.content.size ? doc.nodeAt(at) : null
            return node !== null && foldIn(node) !== undefined
          })
        }
        if (toggled !== undefined) changed = changed.includes(toggled) ? changed.filter((at) => at !== toggled) : [...changed, toggled]
        // Nobody writes where they can't see it: a part opens when the cursor comes into it.
        if (tr.selectionSet || tr.docChanged) {
          for (const at of hidden(state, changed)) changed = changed.includes(at) ? changed.filter((one) => one !== at) : [...changed, at]
        }
        return changed === before.changed && !tr.docChanged ? before : { changed, set: draw(doc, changed, icon) }
      },
    },
    props: { decorations: (state) => foldsKey.getState(state)?.set },
  })

/** Opens a part, or closes it. Without a place: the one whose title the cursor is in. */
export const toggleFold = (at?: number): Command => (state, dispatch) => {
  const { selection: { $from } } = state
  let pos = at
  for (let depth = $from.depth; depth > 0 && pos === undefined; depth--) {
    if (foldIn($from.node(depth)) !== undefined && $from.pos <= $from.before(depth) + titleEnd($from.node(depth))) pos = $from.before(depth)
  }
  const node = pos === undefined ? null : state.doc.nodeAt(pos)
  if (pos === undefined || !node || foldIn(node) === undefined) return false
  const tr = state.tr.setMeta(foldsKey, pos).setMeta('addToHistory', false)
  // The cursor would open it again at once.
  if ($from.pos > pos + titleEnd(node) && $from.pos < pos + node.nodeSize) tr.setSelection(TextSelection.create(tr.doc, pos + titleEnd(node)))
  dispatch?.(tr)
  return true
}
