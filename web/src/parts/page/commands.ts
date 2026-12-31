// What somebody can do to a block or to chosen words, as commands of ProseMirror. They know nothing
// of the window, so the tests can call them.
import { lift, setBlockType, toggleMark, wrapIn } from '@milkdown/kit/prose/commands'
import type { Node, ResolvedPos } from '@milkdown/kit/prose/model'
import { liftListItem, sinkListItem, wrapInList } from '@milkdown/kit/prose/schema-list'
import { NodeSelection, Selection, TextSelection, type Command, type EditorState, type Transaction } from '@milkdown/kit/prose/state'
import { fileIn } from './files.tsx'
import { FOLD, signOf } from './markdown.ts'

/** What a block can be. */
export type Kind = 'text' | 'title-1' | 'title-2' | 'title-3' | 'list' | 'numbers' | 'boxes' | 'quote' | 'callout' | 'toggle' | 'code'

/** The nearest block of these kinds around a place, and where it begins. */
function around($at: ResolvedPos, ...names: readonly string[]): { node: Node; pos: number } | undefined {
  for (let depth = $at.depth; depth > 0; depth--) {
    const node = $at.node(depth)
    if (names.includes(node.type.name)) return { node, pos: $at.before(depth) }
  }
  return undefined
}
export const isInTable = ({ selection: { $from } }: EditorState) => around($from, 'table') !== undefined

/** What the block with the cursor is. */
export function kindOf({ selection: { $from } }: EditorState): Kind | undefined {
  const { parent } = $from
  if (parent.type.name === 'heading') return parent.attrs['level'] === 1 ? 'title-1' : parent.attrs['level'] === 2 ? 'title-2' : 'title-3'
  if (parent.type.name === 'code_block') return 'code'
  if (parent.type.name !== 'paragraph' || around($from, 'table')) return undefined
  const holder = around($from, 'list_item', 'blockquote')
  if (holder?.node.type.name === 'blockquote') {
    const sign = signOf(holder.node)
    return sign ? (sign.kind === FOLD ? 'toggle' : 'callout') : 'quote'
  }
  if (!holder) return 'text'
  if (holder.node.attrs['checked'] !== null) return 'boxes'
  return around($from, 'bullet_list', 'ordered_list')?.node.type.name === 'ordered_list' ? 'numbers' : 'list'
}

/** Several steps as one, so that ⌘Z takes them back together. `next` says which one comes, going by
    how it is then. `isDone`: whether the one before could be done. */
const inOne = (next: (state: EditorState, count: number, isDone: boolean) => Command | undefined): Command => (state, dispatch) => {
  const all = state.tr
  let now = state
  let isDone = true
  const apply = (tr: Transaction) => {
    for (const one of tr.steps) all.step(one)
    all.setSelection(Selection.fromJSON(all.doc, tr.selection.toJSON() as object))
    now = now.apply(tr)
    isDone = true
  }
  for (let count = 0; ; count++) {
    const step = next(now, count, isDone)
    if (!step) break
    isDone = false
    step(now, apply)
  }
  if (!all.docChanged) return false
  dispatch?.(all.scrollIntoView())
  return true
}

/** Out of all lists and quotes. */
const out = inOne((state, _, isDone) => {
  const holder = isDone ? around(state.selection.$from, 'list_item', 'blockquote') : undefined
  return holder && (holder.node.type.name === 'list_item' ? liftListItem(holder.node.type) : lift)
})

/** The sign of a callout goes when the block is something else. */
const withoutSign: Command = ({ tr, selection: { $from } }, dispatch) => {
  const quote = around($from, 'blockquote')
  // Only with the block that has it. From further down it is still the sign of the others.
  const sign = quote?.node.firstChild === $from.parent ? signOf(quote.node) : undefined
  if (!quote || !sign) return false
  dispatch?.(tr.delete(quote.pos + 2, quote.pos + 2 + sign.length))
  return true
}

/** For new points: with a box or without, and with no blank line between them. */
const tidy = (checked: boolean | null): Command => ({ tr, doc, selection: { from, to } }, dispatch) => {
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === 'list_item') tr.setNodeMarkup(pos, undefined, { ...node.attrs, spread: false, checked })
  })
  dispatch?.(tr)
  return tr.docChanged
}

/** A code block can hold only text. Changing the type would silently drop pictures and file
    addresses, even outside the chosen words of the paragraph. */
export function codeOff({ doc, selection }: EditorState): string | undefined {
  let reason: string | undefined
  doc.nodesBetween(selection.from, selection.to, (node) => {
    if (reason) return false
    if (!node.isTextblock) return true
    if (node.children.some((one) => one.type.name === 'image' || one.marks.some((mark) => mark.type.name === 'link' && fileIn(String(mark.attrs['href']))))) {
      reason = 'Move pictures and file links out of the block first.'
    }
    return false
  })
  return reason
}

/** Makes the block with the cursor another one. A table stays a table. */
export const turnInto = (kind: Kind): Command => (state, dispatch) => {
  if (isInTable(state) || kindOf(state) === kind || !state.selection.$from.parent.isTextblock) return false
  if (kind === 'code' && codeOff(state)) return false
  const { nodes } = state.schema
  const need = (name: string) => {
    const type = nodes[name]
    if (!type) throw new Error(`The editor has no ${name}.`)
    return type
  }
  const block = {
    code: () => setBlockType(need('code_block')),
    'title-1': () => setBlockType(need('heading'), { level: 1 }),
    'title-2': () => setBlockType(need('heading'), { level: 2 }),
    'title-3': () => setBlockType(need('heading'), { level: 3 }),
  }
  /** A quote whose first line says what it is. */
  const signed = (sign: string): (() => Command)[] => [
    () => ({ tr, selection: { $from } }, apply) => {
      apply?.(tr.insertText(sign, $from.start()))
      return true
    },
    () => wrapIn(need('blockquote')),
  ]
  const inside: Partial<Record<Kind, (() => Command)[]>> = {
    list: [() => wrapInList(need('bullet_list')), () => tidy(null)],
    numbers: [() => wrapInList(need('ordered_list')), () => tidy(null)],
    boxes: [() => wrapInList(need('bullet_list')), () => tidy(false)],
    quote: [() => wrapIn(need('blockquote'))],
    callout: signed('[!note] '),
    toggle: signed(`[!${FOLD}]- `),
  }
  const plain = () => setBlockType(need('paragraph'))
  const steps = [() => withoutSign, () => out, plain, ...(kind in block ? [block[kind as keyof typeof block]] : (inside[kind] ?? []))]
  return inOne((_, count) => steps[count]?.())(state, dispatch)
}

/** Puts blocks where the cursor is: in the place of an empty paragraph, or else below the block. */
export function put(state: EditorState, blocks: readonly Node[]): { tr: Transaction; at: number } | undefined {
  const { $from } = state.selection
  if ($from.depth === 0 || isInTable(state)) return undefined
  const isEmpty = $from.parent.type.name === 'paragraph' && $from.parent.childCount === 0
  // A point has to begin with a paragraph, so that one stays.
  const stays = $from.depth > 1 && $from.node(-1).type.name === 'list_item' && $from.index(-1) === 0
  const at = isEmpty && !stays ? $from.before() : $from.after()
  return { tr: state.tr.replaceWith(at, isEmpty && !stays ? $from.after() : at, blocks), at }
}

export const insertLine: Command = (state, dispatch) => {
  const { hr, paragraph } = state.schema.nodes
  const done = hr && paragraph && put(state, [hr.create(), paragraph.create()])
  if (!done) return false
  dispatch?.(done.tr.setSelection(TextSelection.create(done.tr.doc, done.at + 2)).scrollIntoView())
  return true
}

export const insertTable: Command = (state, dispatch) => {
  const { table, table_header_row: headRow, table_header: head, table_row: row, table_cell: cell, paragraph } = state.schema.nodes
  if (!table || !headRow || !head || !row || !cell || !paragraph) return false
  const three = [1, 2, 3]
  const made = table.create(null, [
    headRow.create(null, three.map(() => head.create({ alignment: null }, paragraph.create()))),
    ...[1, 2].map(() => row.create(null, three.map(() => cell.create({ alignment: null }, paragraph.create())))),
  ])
  const done = put(state, [made])
  if (!done) return false
  dispatch?.(done.tr.setSelection(Selection.near(done.tr.doc.resolve(done.at + 1), 1)).scrollIntoView())
  return true
}

/** An empty paragraph below the block at this place, with the cursor in it. In a list it is a point. */
export const addBelow = (pos: number): Command => (state, dispatch) => {
  const { paragraph } = state.schema.nodes
  const node = state.doc.nodeAt(pos)
  if (!node || !paragraph) return false
  const isPoint = node.type.name === 'list_item'
  const checked = node.attrs['checked'] === null ? null : false
  const fresh = isPoint ? node.type.create({ ...node.attrs, checked }, paragraph.create()) : paragraph.create()
  const at = pos + node.nodeSize
  const tr = state.tr.insert(at, fresh)
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + (isPoint ? 2 : 1))).scrollIntoView())
  return true
}

/** Takes the block at this place out. ⌘Z brings it back. */
export const removeBlock = (pos: number): Command => (state, dispatch) => {
  let node = state.doc.nodeAt(pos)
  let from = pos
  // The last point goes with its list, because a list without any can't be.
  for (let $at = state.doc.resolve(from); node && $at.depth > 0 && $at.parent.childCount === 1; $at = state.doc.resolve(from)) {
    from = $at.before()
    node = $at.parent
  }
  if (!node) return false
  const isAll = state.doc.childCount === 1 && from === 0
  const empty = state.schema.nodes['paragraph']?.create()
  const tr = isAll && empty ? state.tr.replaceWith(0, node.nodeSize, empty) : state.tr.delete(from, from + node.nodeSize)
  dispatch?.(tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from, tr.doc.content.size)))).scrollIntoView())
  return true
}

/** Moves the block, the point or the row with the cursor by one. A quote or a callout moves as a whole,
    because its first line says what it is. */
export const moveBy = (by: -1 | 1): Command => (state, dispatch) => {
  const { selection } = state
  const { $from } = selection
  /** A line has no place for the cursor, so all of it is chosen then. */
  const chosen = selection instanceof NodeSelection && selection.node.isBlock ? selection.node : undefined
  for (let depth = chosen ? $from.depth + 1 : $from.depth; depth > 0; depth--) {
    const isChosen = chosen !== undefined && depth > $from.depth
    const node = isChosen ? chosen : $from.node(depth)
    const holder = $from.node(depth - 1)
    if (node.type.name === 'table_header_row') return false
    if (!['list_item', 'table_row'].includes(node.type.name) && holder.type.name !== 'doc') continue
    const other = holder.maybeChild($from.index(depth - 1) + by)
    // From the edge of a list, what is around it moves.
    if (!other && node.type.name === 'list_item') continue
    if (!other || other.type.name === 'table_header_row' || other.type.name === 'frontmatter' || node.type.name === 'frontmatter') return false
    const from = isChosen ? $from.pos : $from.before(depth)
    const to = by < 0 ? from - other.nodeSize : from + other.nodeSize
    const tr = state.tr.delete(from, from + node.nodeSize).insert(to, node)
    const moved = to - from
    const { anchor, head } = selection
    const isIn = (at: number) => at > from && at < from + node.nodeSize
    if (chosen) tr.setSelection(NodeSelection.create(tr.doc, selection.from + moved))
    else tr.setSelection(isIn(anchor) && isIn(head) ? TextSelection.create(tr.doc, anchor + moved, head + moved) : TextSelection.create(tr.doc, $from.pos + moved))
    dispatch?.(tr.scrollIntoView())
    return true
  }
  return false
}

export const indent: Command = (state, dispatch) => {
  const item = around(state.selection.$from, 'list_item')
  return item !== undefined && sinkListItem(item.node.type)(state, dispatch)
}
export const outdent: Command = (state, dispatch) => {
  const item = around(state.selection.$from, 'list_item')
  return item !== undefined && liftListItem(item.node.type)(state, dispatch)
}

/** Ticks the box of the point at this place, or takes the tick away. Without a place: the one with the
    cursor. */
export const toggleBox = (pos?: number): Command => (state, dispatch) => {
  const at = pos ?? around(state.selection.$from, 'list_item')?.pos
  const node = at === undefined ? null : state.doc.nodeAt(at)
  if (at === undefined || typeof node?.attrs['checked'] !== 'boolean') return false
  dispatch?.(state.tr.setNodeMarkup(at, undefined, { ...node.attrs, checked: !node.attrs['checked'] }))
  return true
}

export type Look = 'strong' | 'emphasis' | 'strike_through' | 'inlineCode'
export const toggleLook = (look: Look): Command => (state, dispatch) => {
  const type = state.schema.marks[look]
  return type !== undefined && toggleMark(type)(state, dispatch)
}
export function hasLook({ selection: { from, to, $from, empty }, storedMarks, doc, schema }: EditorState, look: Look | 'link'): boolean {
  const type = schema.marks[look]
  if (!type) return false
  return empty ? type.isInSet(storedMarks ?? $from.marks()) !== undefined : doc.rangeHasMark(from, to, type)
}

/** The address of the link that the chosen words have. */
export function linkAt({ selection: { from, to }, doc }: EditorState): string | undefined {
  let href: string | undefined
  doc.nodesBetween(from, to, (node) => {
    const link: unknown = node.marks.find(({ type }) => type.name === 'link')?.attrs['href']
    if (typeof link === 'string') href ??= link
  })
  return href
}
/** Makes a link of the chosen words, or takes it away with an empty address. */
export const setLink = (address: string): Command => (state, dispatch) => {
  const { selection: { from, to, empty }, schema, tr } = state
  const { link } = schema.marks
  if (!link || empty) return false
  tr.removeMark(from, to, link)
  if (address.trim() !== '') tr.addMark(from, to, link.create({ href: address.trim() }))
  dispatch?.(tr)
  return true
}

const HIGHLIGHT = '=='
/** Marks the chosen words, as `==words==`. Once more takes that away. */
export const toggleHighlight: Command = ({ selection, doc, tr }, dispatch) => {
  const { from, to, empty, $from, $to } = selection
  if (empty || !$from.sameParent($to) || $from.parent.type.spec.code) return false
  const before = doc.textBetween(Math.max($from.start(), from - 2), from)
  const behind = doc.textBetween(to, Math.min($to.end(), to + 2))
  if (before === HIGHLIGHT && behind === HIGHLIGHT) dispatch?.(tr.delete(to, to + 2).delete(from - 2, from))
  else {
    tr.insertText(HIGHLIGHT, to).insertText(HIGHLIGHT, from)
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, from + 2, to + 2)))
  }
  return true
}
