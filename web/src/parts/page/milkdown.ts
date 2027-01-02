// The one file that opens the editor of a page. Milkdown does the writing, and what it writes stays
// the Markdown that the page has: `keep.ts` sees to that, and `carry.ts` to what others write.
import { defaultValueCtx, Editor, editorViewCtx, editorViewOptionsCtx, markdownSourceKey, preserveSourceCtx, rootCtx } from '@milkdown/kit/core'
import type { Ctx, MilkdownPlugin } from '@milkdown/kit/ctx'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { cursor } from '@milkdown/kit/plugin/cursor'
import { frontmatter } from '@milkdown/kit/plugin/frontmatter'
import { history } from '@milkdown/kit/plugin/history'
import { commonmark, headingIdGenerator, imageSchema, linkSchema } from '@milkdown/kit/preset/commonmark'
import { gfm, tableEditingPlugin } from '@milkdown/kit/preset/gfm'
import { keydownHandler } from '@milkdown/kit/prose/keymap'
import { NodeSelection, Plugin, TextSelection, type Command } from '@milkdown/kit/prose/state'
import { CellSelection, fixTables, goToNextCell, tableEditing } from '@milkdown/kit/prose/tables'
import type { EditorView } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { webAddress } from '../link.tsx'
import { localLink } from '../markdown.tsx'
import { carry } from './carry.ts'
import { marks, placeMarks } from './marks.ts'
import type { ChangedPlace } from '../changed.ts'
import { liveBlocks, type LiveBlock, type LiveKinds } from './live-blocks.ts'
import { indent, isInTable, moveBy, outdent, toggleBox, toggleLook } from './commands.ts'
import type { FilesHere, Landed } from './files.tsx'
import { folds, toggleFold } from './folds.ts'
import { keptText } from './keep.ts'
import { ourMarkdown, without, writeOurWay } from './markdown.ts'
import { pictureViews, type Shown } from './pictures.ts'
import { atCursor, headings, LOOK_AGAIN, placeSlots, signs, slots, type Known, type Placed } from './signs.ts'
import { besides, placeOf, placeUploads, putFile, uploads } from './uploads.ts'

/** Words that are chosen from above into a table, or through it. The package takes a choice that ends at
    the start of a cell for a slip, and puts it back to the first paragraph (prosemirror-tables 1.8.5,
    `isTextSelectionAcrossCells`). A choice that begins outside of a table is none. */
const tables = $prose(() => {
  const plugin = tableEditing({ allowTableNodeSelection: true })
  const usual = plugin.spec.appendTransaction
  plugin.spec.appendTransaction = (all, before, state) => {
    const { selection } = state
    if (!(selection instanceof TextSelection) || selection.empty) return usual?.call(plugin, all, before, state)
    for (let { $from, $from: { depth } } = selection; depth > 0; depth--) if ($from.node(depth).type.name === 'table') return usual?.call(plugin, all, before, state)
    return fixTables(state, before)
  }
  return plugin
})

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
    .use(gfm.filter((one) => one !== tableEditingPlugin))
    .use(tables)
    .use(frontmatter)
    .use(history)
  for (const one of ourMarkdown) editor.use(one)
  return editor
}

/** Copied and pasted, a picture is a link: what comes from elsewhere is never loaded by itself. */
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
      return ['span', { 'data-picture': src, 'data-alt': alt, 'data-title': title, class: 'page-leads page-picture' }, alt ? `Picture: ${alt}` : 'Picture']
    },
  }
})

/** Only what may open has a real address. With ⌘ the window opens any page of its own that it finds in
    one, and an agent could have written that. */
const written = linkSchema.extendSchema((before) => (ctx) => {
  const usual = before(ctx)
  return {
    ...usual,
    parseDOM: [
      { tag: 'a[data-outside]', getAttrs: ({ dataset, title }) => ({ href: dataset['outside'], title: title || null }) },
      ...(usual.parseDOM ?? []),
    ],
    toDOM: (mark, isInline) => {
      const { href, title } = mark.attrs as { href: string; title: string | null }
      const address = webAddress(href)
      const mayOpen = localLink(href, false) || (address !== undefined && address.origin !== window.location.origin)
      return mayOpen && usual.toDOM ? usual.toDOM(mark, isInline) : ['a', { 'data-outside': href, title }]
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
      then: from there on that is what somebody goes on writing from. `isBusy`: a menu or a field of ours
      is open for what is chosen, so that waits, too, although the focus is there. */
  show: (text: string, isBusy: boolean, isField?: boolean) => string
  /** Looks again at what the text names. */
  lookAgain: () => void
  /** `text`: the one in which their lines count. `null`: another one than is shown. */
  place: (all: readonly Placed[], text: string | null) => void
  /** Marks what others changed. `text` as for `place`: with another one there are none. */
  mark: (places: readonly ChangedPlace[], text: string | null) => void
  run: (command: Command) => void
  /** The files on their way to the page, and what shows for each. A new one waits at this place, or at
      the end. */
  wait: (all: readonly { key: string; dom: HTMLElement }[], at: number | undefined) => void
  /** One of them is there, and goes into the text where it waited. */
  land: (key: string, file: Landed) => boolean
  /** The pictures from the internet that show, by their addresses. */
  far: Shown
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
  /** Something else is chosen, or something changed. `isOwn`: not by what others wrote. */
  onMove: (isOwn: boolean, onlyMoved: boolean) => void
  /** The piece at the cursor kept others waiting, and the cursor has left it. */
  onFree: () => void
  /** A key that a menu may take first. */
  onKey: (event: KeyboardEvent) => boolean
  /** The files of the page, as they are now. */
  files: () => FilesHere | undefined
  /** Files came with a paste or a drop, for this place in the text. Says whether it took them. */
  onFiles: (data: DataTransfer, at: number, isPasted: boolean) => boolean
  /** The blocks that show something of the window, each time that one changed. */
  live: LiveKinds
  onBlocks: (all: readonly LiveBlock[]) => void
  /** Opens a link: `ours` leads to a page of the window, and the others were written by somebody. */
  onLink: (to: string, isOurs: boolean) => void
}

const tag = /<[a-z](?:"[^"]*"|'[^']*'|[^"'>])*>/gi
/** What stands in quotes comes first, so that only what is really a style is taken. */
const quotedOrStyle = /("[^"]*"|'[^']*')|(?<=[\s/"'])style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)/gi
/** A web page without its styles. */
export const unstyled = (html: string) =>
  html.replace(/<style\b[^]*?<\/style\s*>/gi, '').replace(tag, (all) => all.replace(quotedOrStyle, (_, quoted?: string) => quoted ?? ' '))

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
  const closed = new AbortController()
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
    'Mod-Enter': (state, dispatch, view) => (view !== undefined && openLink(view)) || toggleBox()(state, dispatch) || toggleFold()(state, dispatch),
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
        transformPastedHTML: unstyled,
        // The browser would open the file in the place of the window.
        handleDrop: (view, event) => {
          if (!event.dataTransfer?.types.includes('Files')) return false
          event.preventDefault()
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? view.state.doc.content.size
          ways.onFiles(event.dataTransfer, besides(view.state.doc.resolve(at)), false)
          return true
        },
        // A text that is copied together with its picture, as from a spreadsheet, is the text.
        handlePaste: (view, { clipboardData: data }) =>
          data !== null && data.files.length > 0 && !data.types.includes('text/plain') && ways.onFiles(data, besides(view.state.selection.$from), true),
        // Whoever chooses words with the pointer ends on a link sometimes, and wants to stay.
        handleClick: (view, _pos, event) => {
          // Let the editor select an unloaded picture so the owner can choose “Show it”.
          if (event.target instanceof Element && event.target.closest('[data-picture]')) return false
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
            const { doc, selection } = view.state
            const isSame = doc === before.doc
            if (isSame && selection.eq(before.selection)) return
            // A choice over several blocks can also get smaller at its end. Whoever types moves the end, too.
            const hasLeft = selection.$from.start() !== before.selection.$from.start() || (isSame && selection.$to.end() !== before.selection.$to.end())
            if (isWaiting && !isShowing && hasLeft) {
              isWaiting = false
              ways.onFree()
            }
            ways.onMove(!isShowing, isSame)
          },
        }),
      }),
  )
  const far: Shown = new Map()
  const draws = new Set<() => void>()
  const parts: MilkdownPlugin[] = [pictures, written, $prose(() => pictureViews(ways.files, far, draws)), $prose(uploads), $prose(() => liveBlocks(ways.live, ways.onBlocks)), clipboard, cursor, $prose(() => signs(ways.known)), $prose(() => folds(() => ways.known.icon('chevron'))), $prose(() => atCursor(ways.hint)), $prose(headings), $prose(slots), $prose(marks), tells].flat()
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
    show(next, isBusy, isField) {
      if (next === last) return last
      const { state } = view
      const { $from, $to, from, to } = state.selection
      const isHere = isBusy || view.hasFocus() || view.composing || view.dragging !== null
      // What is chosen as a whole, such as a block that is dragged, has no block around it.
      // In a short field a changed draft is an acknowledgement (for example a
      // sent comment), or the user's own Undo. Don't keep the old words at the cursor.
      const own = isHere && !isField ? ([$from.depth > 0 ? $from.before() : from, $to.depth > 0 ? $to.after() : to] as const) : undefined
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
    far,
    lookAgain() {
      // A picture from the internet can come after the page was left.
      if (closed.signal.aborted) return
      for (const draw of draws) draw()
      view.dispatch(view.state.tr.setMeta(LOOK_AGAIN, true).setMeta('addToHistory', false))
    },
    place(all, counted) {
      const source = () => markdownSourceKey.getState(view.state)?.current
      // The text as it is now is another one than was opened if somebody wrote since.
      if (counted === last && source()?.source !== last) {
        isShowing = true
        try {
          view.dispatch(carry(editor.ctx, view.state, last, [0, view.state.doc.content.size]).tr)
        } finally {
          isShowing = false
        }
      }
      view.dispatch(placeSlots(view.state, all, source()?.source === counted ? source() : null))
    },
    mark(places, counted) {
      // The marks are drawn into the line with the cursor, and then the editor puts that back where it
      // last knew it. A key may have moved it a moment ago, and the browser says so only later.
      const before = view.state
      view.dom.ownerDocument.dispatchEvent(new Event('selectionchange'))
      // A letter was still on its way, too. The marks come with the text that has it.
      if (view.state.doc !== before.doc) return
      const source = markdownSourceKey.getState(view.state)?.current
      const tr = placeMarks(view.state, places, counted !== null && source?.source === counted ? source : null)
      if (tr) view.dispatch(tr)
    },
    says(more) {
      view.setProps({ attributes: { ...attributes, ...more } })
    },
    run(command) {
      command(view.state, view.dispatch, view)
    },
    wait(all, at) {
      view.dispatch(placeUploads(view.state, all, Math.min(at ?? view.state.doc.content.size, view.state.doc.content.size)))
    },
    land(key, file) {
      return putFile(placeOf(view.state, key) ?? view.state.doc.content.size, file)(view.state, view.dispatch)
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
      // The grip can be gone before its end is told, and then only the next press says that it is over.
      const till = new AbortController()
      for (const end of ['dragend', 'pointerdown']) {
        window.addEventListener(end, () => {
          till.abort()
          over()
        }, { capture: true, signal: AbortSignal.any([till.signal, closed.signal]) })
      }
    },
    close: () => {
      closed.abort()
      return editor.destroy()
    },
  }
}
