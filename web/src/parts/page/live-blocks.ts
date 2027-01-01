// The blocks of a page that show something of the window. The editor keeps their place, and React
// draws what is in it.
import type { Node } from '@milkdown/kit/prose/model'
import { NodeSelection, Plugin, TextSelection, type Command } from '@milkdown/kit/prose/state'
import { DIAGRAM, ISSUES } from './blocks.ts'
import { put } from './commands.ts'

export interface LiveBlock {
  key: string
  diagram: boolean
  dom: HTMLElement
  text: string
  onText: (text: string) => void
}

export interface LiveKinds {
  issues: boolean
  diagram: boolean
}

/** `tell`: hears all of them each time that something about one changed. */
export function liveBlocks(kinds: LiveKinds, tell: (all: readonly LiveBlock[]) => void) {
  const isLive = (node: Node) => node.type.name === 'code_block' &&
    ((kinds.issues && node.attrs['language'] === ISSUES) || (kinds.diagram && node.attrs['language'] === DIAGRAM))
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
            all.set(key, { key, diagram: node.attrs['language'] === DIAGRAM, dom, text: node.textContent, onText })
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

const insert = (language: string): Command => (state, dispatch) => {
  const { code_block: code, paragraph } = state.schema.nodes
  const done = code && paragraph && put(state, [code.create({ language }), paragraph.create()])
  if (!done) return false
  dispatch?.(done.tr.setSelection(NodeSelection.create(done.tr.doc, done.at)).scrollIntoView())
  return true
}

export const insertIssues = insert(ISSUES)
export const insertDiagram = insert(DIAGRAM)
