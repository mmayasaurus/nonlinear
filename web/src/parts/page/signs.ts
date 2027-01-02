// What the editor draws beside the text without changing it: a box to tick, the title of an issue, a
// callout, a link to a page. In the text all of it stays what somebody typed.
import type { Mark, Node } from '@milkdown/kit/prose/model'
import { Plugin, PluginKey, type EditorState } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view'
import type { MarkdownSource } from '@milkdown/kit/transformer'
import { clean, leadsTo, localLink, pastedPath } from '../markdown.tsx'
import { webAddress } from '../link.tsx'
import { issueId } from '../pieces.ts'
import { toggleBox } from './commands.ts'
import { fileIn, type PageFile } from './files.tsx'
import { FOLD, signOf } from './markdown.ts'
import { PAGE_NAME, pageLevels } from './levels.ts'

/** What the window knows of something that a text names. */
export interface Named {
  href: string
  title?: string
  /** The kind of an issue's status. */
  status?: string | undefined
}
export interface Known {
  issue: (id: string) => Named | undefined
  page: (name: string) => string | undefined
  /** A file of the page. */
  file: (id: number) => PageFile | undefined
  /** A copy of a drawn icon, such as `check` or `status-todo`. */
  icon: (name: string) => globalThis.Node | undefined
}

/** Something that the page puts between the blocks: a question about one of them. */
export interface Placed {
  key: string
  /** The line of the text at which it stands, counted from 0. */
  line: number
  /** What it is about. `null`: something that isn't there, so it stands above that line. */
  now: string | null
  dom: HTMLElement
}

const SIGNS = new RegExp(
  [
    String.raw`(?<page>!?\[\[[^\[\]\n]{1,600}\]\])`,
    String.raw`(?<marked>==[^=\n]+==)`,
    String.raw`(?<hidden>%%[^%\n]+%%)`,
    String.raw`(?<tag>(?<![\p{L}\p{N}&/#])#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)`,
    String.raw`(?<mark>(?<=\s)\^[\p{L}\p{N}-]+$)`,
    String.raw`(?<address>(?:https?:\/\/|www\.)[^\s<>]+)`,
    `(?<path>${pastedPath.source})`,
  ].join('|'),
  'gu',
)
/** They turn the letters around them, so that a word reads as another one. `clean` leaves them out. */
const turning = /[\u202a-\u202e\u2066-\u2069]+/g
const LONGEST_TITLE = 300

const make = (className: string, text = '') => {
  const dom = document.createElement('span')
  dom.className = className
  dom.textContent = text
  return dom
}
/** Something beside the text that nobody can write in. */
const beside = (at: number, key: string, side: number, draw: (view: EditorView) => HTMLElement) =>
  Decoration.widget(at, (view) => {
    const dom = draw(view)
    dom.contentEditable = 'false'
    return dom
  }, { key, side, ignoreSelection: true, marks: [] })

const quiet = (from: number, to: number) => Decoration.inline(from, to, { class: 'page-quiet' })

/** What stands in one piece of text, from `at` on. */
function inWords(text: string, at: number, known: Known): Decoration[] {
  const out: Decoration[] = []
  const roomIssues = new Set<number>()
  for (const match of text.matchAll(SIGNS)) {
    const [kind = '', words = ''] = Object.entries<string | undefined>(match.groups ?? {}).find(([, value]) => value !== undefined) ?? []
    const from = at + match.index
    const to = from + words.length
    const mark = (attrs: Record<string, string>) => out.push(Decoration.inline(from, to, attrs, { sign: true }))
    if (kind === 'page') {
      const opens = words.indexOf('[[') + 2
      const inside = words.slice(opens, -2)
      const [name = ''] = inside.split('|', 1)
      const shown = inside.slice(name.length + 1).trim() === '' ? undefined : inside.slice(name.length + 1)
      const href = words.startsWith('!') ? undefined : known.page((name.split('#')[0] ?? '').trim())
      if (href === undefined) continue
      mark({ class: 'page-leads', 'data-leads': href })
      if (href === '/trash') out.push(beside(to, 'page in trash', -1, () => make('page-issue-title', ' (in Trash)')))
      // Without words of its own the name shows, also in `[[Name|]]`.
      if (shown === undefined) out.push(quiet(from, from + opens), quiet(from + opens + name.length, to))
      else out.push(quiet(from, to - 2 - shown.length), quiet(to - 2, to))
    } else if (kind === 'marked') {
      mark({ class: 'page-marked' })
      out.push(quiet(from, from + 2), quiet(to - 2, to))
    } else if (kind === 'path') {
      if (!localLink(words, false)) continue
      out.push(Decoration.inline(from, to, { class: 'page-leads', 'data-leads': words }))
      // The ID in a room address belongs to the room link.
      if (words.startsWith('/rooms?room=')) roomIssues.add(match.index + '/rooms?room='.length)
    } else if (kind === 'address') {
      const address = words.replace(/[.,;:!?)\]}'"*_]+$/, '')
      const url = webAddress(address.startsWith('www.') ? `https://${address}` : address)
      if (url) out.push(Decoration.inline(from, from + address.length, { class: 'page-leads', 'data-outside': url.href }))
    } else mark({ class: `page-${kind}` })
  }
  for (const { 0: id, index } of text.matchAll(issueId)) {
    if (roomIssues.has(index)) continue
    const found = known.issue(id)
    if (!found) continue
    const [from, to] = [at + index, at + index + id.length]
    out.push(Decoration.inline(from, to, { class: 'page-leads page-issue', 'data-leads': found.href }))
    const { status, title = '', href } = found
    if (status !== undefined) {
      out.push(beside(from, `status ${id} ${status}`, -1, () => {
        const dom = make('page-status')
        dom.append(known.icon(`status-${status}`) ?? '')
        return dom
      }))
    }
    out.push(beside(to, `title ${id} ${title}`, -1, () => {
      const dom = make('page-leads page-issue-title', ` ${clean(title.slice(0, LONGEST_TITLE))}`)
      dom.dataset['leads'] = href
      return dom
    }))
  }
  return out
}

/** What stands in some blocks. `from` and `to` lie between two of the outermost ones. */
function look(doc: Node, from: number, to: number, known: Known): Decoration[] {
  const out: Decoration[] = []
  doc.nodesBetween(from, to, (node, pos) => {
    const { name } = node.type
    if (name === 'blockquote') {
      const sign = signOf(node)
      if (sign?.kind === FOLD) out.push(quiet(pos + 2, pos + 2 + sign.length))
      else if (sign) {
        const { kind, length } = sign
        out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'page-callout', 'data-callout': kind }))
        out.push(quiet(pos + 2, pos + 2 + length))
        const icon = /^(warning|caution|danger|error|bug|failure|fail|missing)$/.test(kind) ? 'flag' : /^(tip|hint|success|check|done)$/.test(kind) ? 'check' : 'pin'
        out.push(beside(pos + 1, `callout ${icon}`, -1, () => {
          const dom = make('page-callout-icon')
          dom.append(known.icon(icon) ?? '')
          return dom
        }))
      }
    }
    const checked: unknown = node.attrs['checked']
    if (name === 'list_item' && typeof checked === 'boolean') {
      out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'page-task' }))
      out.push(beside(pos + 1, `box ${String(checked)}`, -1, (view) => {
        const dom = make('page-box')
        const box = make('tick-box')
        if (checked) {
          box.dataset['on'] = 'true'
          box.append(known.icon('check') ?? '')
        }
        dom.setAttribute('role', 'checkbox')
        dom.setAttribute('aria-checked', String(checked))
        dom.setAttribute('aria-label', 'Done')
        dom.append(box)
        // A press here isn't meant for the cursor, so that stays where it is.
        dom.addEventListener('mousedown', (event) => { event.preventDefault() })
        dom.addEventListener('click', () => {
          // The box may have moved since it was drawn.
          const $at = view.state.doc.resolve(view.posAtDOM(dom, 0))
          for (let depth = $at.depth; depth > 0 && view.editable; depth--) {
            if ($at.node(depth).type.name !== 'list_item') continue
            toggleBox($at.before(depth))(view.state, view.dispatch)
            return
          }
        })
        return dom
      }))
    }
    if (!node.isTextblock) return true
    // A file that stands alone is a row with what it is and how large. Its words stay text.
    const only = node.childCount === 1 ? node.firstChild : null
    const leads = name === 'paragraph' && only?.isText ? only.marks.find(({ type }) => type.name === 'link') : undefined
    const at = leads && fileIn(String(leads.attrs['href']))
    const file = at && known.file(at.id)
    if (file) {
      out.push(Decoration.node(pos, pos + node.nodeSize, { class: 'page-file' }))
      out.push(beside(pos + 1, `file ${file.icon}`, -1, () => {
        const dom = make('page-file-icon')
        dom.append(known.icon(file.icon) ?? '')
        return dom
      }))
      out.push(beside(pos + 1 + node.content.size, `size ${file.size}`, 1, () => make('page-file-size', file.size)))
    }
    /** A link can have several pieces, such as a bold word in it. What it says is all of them. */
    let link: { mark: Mark; words: string } | undefined
    const endLink = (at: number) => {
      const url = link && webAddress(String(link.mark.attrs['href']))
      const says = link && url && leadsTo(link.words, url)
      // Its words may say another address than the one it has.
      if (says !== undefined) out.push(beside(at, `leads ${says}`, -1, () => make('markdown-host', ` (${says})`)))
      link = undefined
    }
    node.forEach((child, offset) => {
      const at = pos + 1 + offset
      for (const { 0: signs, index } of (child.text ?? '').matchAll(turning)) out.push(Decoration.inline(at + index, at + index + signs.length, { class: 'page-turns' }))
      if (node.type.spec.code) return
      const mark = child.marks.find(({ type }) => type.name === 'link')
      if (link && (!mark || !link.mark.eq(mark))) endLink(at)
      if (mark) link = { mark, words: (link?.words ?? '') + clean(child.textContent) }
      else if (child.isText && !child.marks.some(({ type }) => type.name === 'inlineCode')) out.push(...inWords(child.text ?? '', at, known))
    })
    endLink(pos + 1 + node.content.size)
    return false
  })
  return out
}

const signsKey = new PluginKey<DecorationSet>('nonlinear signs')
/** For a transaction after which all of it is looked at again: an issue has another title. */
export const LOOK_AGAIN = 'nonlinear look again'

/** Only the blocks that changed are looked through again. */
export const signs = (known: Known) =>
  new Plugin<DecorationSet>({
    key: signsKey,
    state: {
      init: (_, { doc }) => DecorationSet.create(doc, look(doc, 0, doc.content.size, known)),
      apply: (tr, before) => {
        const { doc } = tr
        if (tr.getMeta(LOOK_AGAIN) === true) return DecorationSet.create(doc, look(doc, 0, doc.content.size, known))
        if (!tr.docChanged) return before
        let set = before.map(tr.mapping, doc)
        for (const [i, step] of tr.steps.entries()) {
          const rest = tr.mapping.slice(i + 1)
          const see = (from: number, to: number) => {
            const $from = doc.resolve(Math.min(rest.map(from, -1), doc.content.size))
            const $to = doc.resolve(Math.min(rest.map(to, 1), doc.content.size))
            const [start, end] = [$from.depth > 0 ? $from.before(1) : $from.pos, $to.depth > 0 ? $to.after(1) : $to.pos]
            // `find` also gives what only touches these blocks, such as the block behind them.
            const own = set.find(start, end).filter((one) => one.from < end && one.to > start)
            set = set.remove(own).add(doc, look(doc, start, end, known))
          }
          const map = step.getMap()
          map.forEach((_a, _b, from, to) => {
            see(from, to)
          })
          // What a block says of itself can change without a place in the text.
          if ('pos' in step && typeof step.pos === 'number') see(step.pos, step.pos + 1)
        }
        return set
      },
    },
    props: { decorations: (state) => signsKey.getState(state) },
  })

/** What depends on where the cursor is: the hint in an empty paragraph, and the signs of what the
    cursor stands in, which can be seen then. */
export const atCursor = (hint: string) =>
  new Plugin({
    props: {
      decorations: (state) => {
        const { selection: { $from, empty }, doc } = state
        const out: Decoration[] = []
        const { parent } = $from
        const isAlone = doc.childCount === 1 && parent.childCount === 0
        if (empty && $from.depth === 1 && parent.type.name === 'paragraph' && parent.childCount === 0) {
          out.push(Decoration.node($from.before(), $from.after(), { class: isAlone ? 'page-hint page-hint-alone' : 'page-hint', 'data-hint': hint }))
        }
        if (parent.isTextblock) {
          const near = signsKey.getState(state)?.find($from.pos, $from.pos, (spec: { sign?: boolean }) => spec.sign === true) ?? []
          for (const { from, to } of near) out.push(Decoration.inline(from, to, { class: 'page-open' }))
          const sign = $from.depth > 1 && $from.index(-1) === 0 ? signOf($from.node(-1)) : undefined
          if (sign !== undefined && $from.parentOffset < sign.length) out.push(Decoration.inline($from.start(), $from.start() + sign.length, { class: 'page-open' }))
        }
        return DecorationSet.create(doc, out)
      },
    },
  })

function levelsOf(doc: Node): DecorationSet {
  const all: { pos: number; node: Node; level: number }[] = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') all.push({ pos, node, level: Number(node.attrs['level']) })
    return !node.isTextblock
  })
  const levels = pageLevels(all.map(({ level }) => level))
  return DecorationSet.create(doc, all.map(({ pos, node, level }, i) =>
    Decoration.node(pos, pos + node.nodeSize, { class: `markdown-title markdown-title-${String(Math.min(level, 3))}` }, { level: levels[i] ?? PAGE_NAME + 1 }),
  ))
}
const levelIn = (all: readonly Decoration[]) => {
  const { level } = (all.find(({ spec }: { spec: { level?: number } }) => spec.level !== undefined)?.spec ?? {}) as { level?: number }
  return level ?? PAGE_NAME + 1
}
const levelsKey = new PluginKey<DecorationSet>('nonlinear levels')
/** Draws each heading with the tag of the level that it has on the page. In the text it stays what it
    is, and so it does when it is copied. */
export const headings = () =>
  new Plugin<DecorationSet>({
    key: levelsKey,
    state: {
      init: (_, { doc }) => levelsOf(doc),
      apply: (tr, before) => (tr.docChanged ? levelsOf(tr.doc) : before),
    },
    props: {
      decorations: (state) => levelsKey.getState(state),
      nodeViews: {
        heading: (_node, _view, _at, drawn) => {
          const level = levelIn(drawn)
          const dom = document.createElement(`h${String(level)}`)
          return { dom, contentDOM: dom, update: (next, now) => next.type.name === 'heading' && levelIn(now) === level }
        },
      },
    },
  })

const slotsKey = new PluginKey<DecorationSet>('nonlinear slots')

/** What the page puts between the blocks. It stays at its block while somebody writes. */
export const slots = () =>
  new Plugin<DecorationSet>({
    key: slotsKey,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => (tr.getMeta(slotsKey) as DecorationSet | undefined) ?? set.map(tr.mapping, tr.doc),
    },
    props: { decorations: (state) => slotsKey.getState(state) },
  })

/** The outermost blocks of a text, and where each begins in the editor. Nothing as long as something waits
    at the cursor: then a block can be missing, and nobody knows which. */
export function blocksOf(doc: Node, source: MarkdownSource | null | undefined) {
  const starts: number[] = []
  const blocks = source?.blocks?.length === source?.doc.childCount ? source?.blocks : undefined
  doc.forEach((node, pos) => { if (node.type.name !== 'paragraph' || node.childCount > 0) starts.push(pos) })
  return blocks?.length === starts.length ? { starts, blocks } : undefined
}

/** Puts them where they belong. `source`: the text that the editor shows, if the lines count in it.
    Else each stays where it was, and a new one stands above. */
export function placeSlots(state: EditorState, all: readonly Placed[], source: MarkdownSource | null | undefined) {
  const before = slotsKey.getState(state)
  const lines = source?.source.split('\n') ?? []
  const known = blocksOf(state.doc, source)
  const set = all.flatMap(({ key, line, now, dom }) => {
    let at = before?.find(undefined, undefined, (spec: { key?: string }) => spec.key === key)[0]?.from ?? 0
    if (known) {
      const { starts, blocks } = known
      const offset = lines.slice(0, line).reduce((sum, one) => sum + one.length + 1, 0)
      const found = blocks.findIndex((block) => block !== null && block.to > offset)
      const pos = starts[found]
      if (pos === undefined) at = state.doc.content.size
      else {
        // A search marks the containing block, including a later list item
        // or table row. Keep the mark on the node across editor redraws.
        if (key === 'search') {
          const size = state.doc.nodeAt(pos)?.nodeSize
          return size ? [Decoration.node(pos, pos + size, { 'data-found-passage': '' })] : []
        }
        const isAbove = now === null && (blocks[found]?.from ?? 0) >= offset
        at = isAbove ? pos : pos + (state.doc.nodeAt(pos)?.nodeSize ?? 0)
      }
    }
    if (key === 'search') return []
    // What is pressed or written in it is none of the editor's business.
    return Decoration.widget(at, dom, { key, side: -1, ignoreSelection: true, stopEvent: () => true })
  })
  return state.tr.setMeta(slotsKey, DecorationSet.create(state.doc, set)).setMeta('addToHistory', false)
}
