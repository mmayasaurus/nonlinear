// The blocks of a page that show something of the window. The editor keeps their place, and React
// draws what is in it.
import type { Node } from '@milkdown/kit/prose/model'
import { NodeSelection, Plugin, TextSelection, type Command } from '@milkdown/kit/prose/state'
import { ISSUES } from './blocks.ts'

export interface LiveBlock {
  key: string
  dom: HTMLElement
  text: string
  onText: (text: string) => void
}

const isLive = (node: Node | null | undefined) => node?.type.name === 'code_block' && node.attrs['language'] === ISSUES

/** `tell`: hears all of them each time that something about one changed. */
export function liveBlocks(tell: (all: readonly LiveBlock[]) => void) {
  const all = new Map<string, LiveBlock>()
  let count = 0
  let isTold = true
  // React may be drawing right now, because the editor changed with something that it drew.
  const say = () => {
    if (!isTold) return
    isTold = false
    queueMicrotask(() => {
      isTold = true
      tell([...all.values()])
    })
  }
  return new Plugin({
    // Nobody can write in what isn't drawn, so the whole block is chosen then.
    appendTransaction: (_all, _before, { selection, tr }) =>
      selection instanceof TextSelection && selection.$from.depth > 0 && isLive(selection.$from.parent) && selection.$from.sameParent(selection.$to)
        ? tr.setSelection(NodeSelection.create(tr.doc, selection.$from.before()))
        : null,
    props: {
      // A letter would take the place of the block.
      handleTextInput: ({ state: { selection } }) => selection instanceof NodeSelection && isLive(selection.node),
      nodeViews: {
        code_block: (first, view, at) => {
          // Any other code is drawn as it always is.
          if (!isLive(first)) return undefined as never
          const dom = document.createElement('div')
          dom.className = 'page-live'
          dom.contentEditable = 'false'
          const key = `live ${String(++count)}`
          const onText = (text: string) => {
            const pos = at()
            const node = pos === undefined ? null : view.state.doc.nodeAt(pos)
            if (pos === undefined || !node) return
            view.dispatch(view.state.tr.replaceWith(pos + 1, pos + 1 + node.content.size, text === '' ? [] : view.state.schema.text(text)))
          }
          const put = (node: Node) => {
            all.set(key, { key, dom, text: node.textContent, onText })
            say()
          }
          put(first)
          return {
            dom,
            update: (next) => {
              if (!isLive(next)) return false
              put(next)
              return true
            },
            stopEvent: (event) => !event.type.startsWith('drag') && event.type !== 'drop',
            ignoreMutation: () => true,
            destroy: () => {
              all.delete(key)
              say()
            },
          }
        },
      },
    },
  })
}

export const insertIssues: Command = ({ schema, selection: { $from }, tr }, dispatch) => {
  const { code_block: code, paragraph } = schema.nodes
  if (!code || !paragraph || $from.depth === 0) return false
  const isEmpty = $from.parent.type === paragraph && $from.parent.childCount === 0
  const [from, to] = isEmpty ? [$from.before(), $from.after()] : [$from.after(), $from.after()]
  tr.replaceWith(from, to, [code.create({ language: ISSUES }), paragraph.create()])
  dispatch?.(tr.setSelection(NodeSelection.create(tr.doc, from)).scrollIntoView())
  return true
}
