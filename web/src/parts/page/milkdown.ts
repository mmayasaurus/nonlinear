// The one file that opens the editor of a page. Milkdown does the writing, and what it writes stays
// the Markdown that the page has: `keep.ts` sees to that, and `carry.ts` to what others write.
import { defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, markdownSourceKey, preserveSourceCtx, rootCtx } from '@milkdown/kit/core'
import type { Ctx, MilkdownPlugin } from '@milkdown/kit/ctx'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { cursor } from '@milkdown/kit/plugin/cursor'
import { frontmatter } from '@milkdown/kit/plugin/frontmatter'
import { history } from '@milkdown/kit/plugin/history'
import { commonmark, headingIdGenerator, imageSchema } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { keydownHandler } from '@milkdown/kit/prose/keymap'
import { NodeSelection, Plugin, TextSelection, type Command } from '@milkdown/kit/prose/state'
import { CellSelection, goToNextCell } from '@milkdown/kit/prose/tables'
import type { EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { toast } from '../toast.tsx'
import { carry } from './carry.ts'
import { indent, isInTable, moveBy, outdent, toggleBox, toggleLook } from './commands.ts'
import { keptText } from './keep.ts'
import { ourMarkdown, without, writeOurWay } from './markdown.ts'
import { atCursor, LOOK_AGAIN, placeSlots, signs, slots, type Known, type Placed } from './signs.ts'

/** Milkdown with our rules and nothing of a window. The tests open it like this, too. */
export function made(text: string): Editor {
  const editor = Editor.make()
    .config((ctx) => {
      ctx.set(defaultValueCtx, text)
      ctx.set(preserveSourceCtx, true)
      // Two pages can have the same title, and an `id` is there once.
      ctx.set(headingIdGenerator.key, () => '')
      writeOurWay(ctx)
    })
    .use(commonmark.filter((one) => !without.has(one)))
    .use(gfm)
    .use(frontmatter)
    .use(history)
  for (const one of ourMarkdown) editor.use(one)
  return editor
}

/** A picture is a link, as in a comment: what comes from elsewhere is never loaded by itself. */
const pictures = imageSchema.extendSchema((before) => (ctx) => {
  const usual = before(ctx)
  return {
    ...usual,
    parseDOM: [
      { tag: 'span[data-picture]', getAttrs: ({ dataset }) => ({ src: dataset['picture'], alt: dataset['alt'], title: dataset['title'] }) },
      ...(usual.parseDOM ?? []),
    ],
    toDOM: ({ attrs }) => {
      const { src, alt, title } = attrs as Record<'src' | 'alt' | 'title', string>
      return ['span', { 'data-picture': src, 'data-alt': alt, 'data-title': title, class: 'page-leads page-picture' }, alt === '' ? 'Picture' : `Picture: ${alt}`]
    },
  }
})

/** A block that the pointer or the cursor is at. */
export interface Block {
  pos: number
  dom: HTMLElement
}

export interface OpenedPage {
  view: EditorView
  ctx: Ctx
  /** Shows what the page says now. The piece with the cursor waits. Gives back what the editor has
      then: from there on that is what somebody goes on writing from. */
  show: (text: string) => string
  /** Looks again at what the text names. */
  lookAgain: () => void
  place: (all: readonly Placed[], areLinesOurs: boolean) => void
  run: (command: Command) => void
  blockAt: (y: number) => Block | undefined
  blockWithCursor: () => Block | undefined
  /** The block that is drawn there, with where it is now. */
  blockIn: (dom: HTMLElement) => Block | undefined
  /** What the field says of a menu that is open, such as the line that is marked in it. */
  says: (attributes: Readonly<Record<string, string>>) => void
  /** For the grip of a block, as it begins to be dragged. */
  drag: (block: Block, event: DragEvent) => void
  close: () => Promise<unknown>
}

interface Ways {
  /** For VoiceOver. */
  label: string
  /** What stands in an empty paragraph. */
  hint: string
  known: Known
  /** Somebody changed something: all of the text. */
  onText: (text: string) => void
  /** Something else is chosen, or something changed. */
  onMove: () => void
  /** The piece at the cursor kept others waiting, and the cursor has left it. */
  onFree: () => void
  /** A key that a menu may take first. */
  onKey: (event: KeyboardEvent) => boolean
  /** Opens a link: `ours` leads to a page of the window, and the others were written by somebody. */
  onLink: (to: string, isOurs: boolean) => void
}

const styled = /(<[a-z][^\s>]*(?:\s+(?:[^\s"'>=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?))*?)\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)/gi

/** Where something in the text leads. */
function leadsFrom(at: EventTarget | null): [to: string, isOurs: boolean] | undefined {
  const one = at instanceof Element ? at.closest<HTMLElement>('[data-leads], [data-outside], [data-picture], a[href]') : null
  if (!one) return undefined
  const { leads, outside, picture } = one.dataset
  if (leads !== undefined) return [leads, true]
  return [outside ?? picture ?? one.getAttribute('href') ?? '', false]
}

export async function openPage(root: HTMLElement, text: string, ways: Ways): Promise<OpenedPage> {
  let last = text
  let isShowing = false
  let isWaiting = false
  const openLink = (view: EditorView): boolean => {
    const { node, offset } = view.domAtPos(view.state.selection.from)
    const at = node instanceof Element ? (node.childNodes[offset] ?? node) : node.parentElement
    const leads = leadsFrom(at instanceof Element ? at : (at?.parentElement ?? null))
    if (leads) ways.onLink(...leads)
    return leads !== undefined
  }
  const keys = keydownHandler({
    'Alt-Shift-ArrowUp': moveBy(-1),
    'Alt-Shift-ArrowDown': moveBy(1),
    // Also where nothing can be moved in: the window would leave the page with them.
    'Mod-]': (state, dispatch) => indent(state, dispatch) || true,
    'Mod-[': (state, dispatch) => outdent(state, dispatch) || true,
    'Shift-Mod-x': toggleLook('strike_through'),
    'Mod-Enter': (state, dispatch, view) => (view !== undefined && openLink(view)) || toggleBox()(state, dispatch),
  })
  const attributes = { 'aria-label': ways.label, 'aria-multiline': 'true', role: 'textbox', spellcheck: 'true', class: 'markdown page-write' }
  const editor = made(text)
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.update(editorViewOptionsCtx, (before) => ({
        ...before,
        attributes,
        handleKeyDown: (view, event) => ways.onKey(event) || keys(view, event),
        // Colors and styles of a web page don't come along. They go before the text is read: reading
        // them would already make the page's policy complain.
        transformPastedHTML: (html) => html.replace(/<style\b[^]*?<\/style\s*>/gi, '').replace(styled, '$1'),
        // The browser would open the file in the place of the window.
        handleDrop: (_view, event) => {
          if (!event.dataTransfer?.files.length) return false
          event.preventDefault()
          toast({ text: 'Files can’t be added to a page yet.', note: 'Attach the file to an issue, then link to the issue here.', wrong: true })
          return true
        },
        // Whoever chooses words with the pointer ends on a link sometimes, and wants to stay.
        handleClick: (view, _pos, event) => {
          const leads = event.button === 0 && !event.shiftKey && !event.altKey && view.state.selection.empty ? leadsFrom(event.target) : undefined
          if (!leads) return false
          event.preventDefault()
          ways.onLink(...leads)
          return true
        },
        handleDOMEvents: {
          keydown: (view, event) => {
            if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return false
            if (ways.onKey(event)) return true
            // Tab goes on to the next cell of a table, and leaves the page anywhere else.
            if (isInTable(view.state) && goToNextCell(event.shiftKey ? -1 : 1)(view.state, view.dispatch)) event.preventDefault()
            return true
          },
        },
      }))
    })
  const tells = $prose(
    (ctx) =>
      new Plugin({
        view: () => ({
          update: (view, before) => {
            if (view.state.doc !== before.doc && !isShowing) {
              const now = keptText(ctx, view.state)
              // A blank at the end of a line isn't in the text, so nothing was written yet.
              if (now !== last) {
                last = now
                ways.onText(now)
              }
            }
            if (isWaiting && !isShowing && view.state.selection.$from.start() !== before.selection.$from.start()) {
              isWaiting = false
              ways.onFree()
            }
            ways.onMove()
          },
        }),
      }),
  )
  const parts: MilkdownPlugin[] = [pictures, clipboard, cursor, $prose(() => signs(ways.known)), $prose(() => atCursor(ways.hint)), $prose(slots), tells].flat()
  for (const one of parts) editor.use(one)
  await editor.create()
  const view = editor.ctx.get(editorViewCtx)

  const blockFrom = (pos: number): Block | undefined => {
    const $at = view.state.doc.resolve(pos)
    let at = $at.depth > 0 ? $at.before(1) : $at.pos
    for (let depth = $at.depth; depth > 1; depth--) {
      if ($at.node(depth).type.name !== 'list_item') continue
      at = $at.before(depth)
      break
    }
    if (['frontmatter', undefined].includes(view.state.doc.nodeAt(at)?.type.name)) return undefined
    const dom = view.nodeDOM(at)
    return dom instanceof HTMLElement ? { pos: at, dom } : undefined
  }
  return {
    view,
    ctx: editor.ctx,
    show(next) {
      if (next === last) return last
      const { state } = view
      const { $from, $to } = state.selection
      const isHere = (view.hasFocus() || view.composing) && $from.depth > 0 && $to.depth > 0
      const own = isHere ? ([$from.before(), $to.after()] as const) : undefined
      const { tr, waits } = carry(editor.ctx, state, next, own)
      isShowing = true
      try {
        view.dispatch(tr)
      } finally {
        isShowing = false
      }
      isWaiting = waits > 0
      last = keptText(editor.ctx, view.state)
      return last
    },
    lookAgain() {
      view.dispatch(view.state.tr.setMeta(LOOK_AGAIN, true).setMeta('addToHistory', false))
    },
    place(all, areLinesOurs) {
      // The lines count in the text as it is now, and that is another one than was opened if
      // somebody wrote since.
      if (areLinesOurs && markdownSourceKey.getState(view.state)?.current?.source !== last) {
        isShowing = true
        try {
          view.dispatch(carry(editor.ctx, view.state, last, [0, view.state.doc.content.size]).tr)
        } finally {
          isShowing = false
        }
      }
      view.dispatch(placeSlots(view.state, all, areLinesOurs ? markdownSourceKey.getState(view.state)?.current : null))
    },
    says(more) {
      view.setProps({ attributes: { ...attributes, ...more } })
    },
    run(command) {
      command(view.state, view.dispatch, view)
    },
    blockAt(y) {
      const { left, width } = view.dom.getBoundingClientRect()
      // A point further in begins further to the right, so the middle finds the innermost one.
      const found = view.posAtCoords({ left: left + width / 2, top: y })
      return found ? blockFrom(found.inside >= 0 && view.state.doc.resolve(found.pos).depth === 0 ? found.inside : found.pos) : undefined
    },
    blockIn: (dom) => blockFrom(view.posAtDOM(dom, 0)),
    blockWithCursor: () => blockFrom(view.state.selection instanceof CellSelection ? view.state.selection.$anchorCell.pos : view.state.selection.from),
    drag({ pos, dom }, event) {
      const { dataTransfer } = event
      if (!dataTransfer) return
      const chosen = NodeSelection.create(view.state.doc, pos)
      view.dispatch(view.state.tr.setSelection(chosen))
      const slice = chosen.content()
      const copy = view.serializeForClipboard(slice)
      dataTransfer.clearData()
      dataTransfer.setData('text/html', copy.dom.innerHTML)
      dataTransfer.setData('text/plain', copy.text)
      dataTransfer.effectAllowed = 'move'
      dataTransfer.setDragImage(dom, 0, 0)
      view.dragging = { slice, move: true }
      const over = () => {
        view.dragging = null
        // One that wasn't put down anywhere isn't chosen any more, or the next letter would take its place.
        if (view.state.selection instanceof NodeSelection) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.selection.$from)))
      }
      event.target?.addEventListener('dragend', over, { once: true })
    },
    close: () => editor.destroy(),
  }
}
