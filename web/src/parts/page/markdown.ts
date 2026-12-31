// Our rules for how the editor reads and writes Markdown. What other programs know, such as
// `[[a page]]`, a callout or a #tag, stays in the text as it was typed: no backslash goes into it.
// And what the editor would show wrong is shown as it is written.
import { remarkStringifyOptionsCtx } from '@milkdown/kit/core'
import type { Ctx, MilkdownPlugin } from '@milkdown/kit/ctx'
import { remarkPreserveEmptyLinePlugin, syncHeadingIdPlugin, syncListOrderPlugin } from '@milkdown/kit/preset/commonmark'
import { remarkGFMPlugin } from '@milkdown/kit/preset/gfm'
import type { Node } from '@milkdown/kit/prose/model'
import { $nodeSchema, $remark } from '@milkdown/kit/utils'

/** A piece of a text, as the parser gives it. */
interface Piece {
  type: string
  value?: string
  children?: Piece[]
  position?: Place | undefined
}
interface Point { line: number; column: number; offset?: number }
interface Place { start: Point; end: Point }

/** Goes through all pieces, the outermost first. */
function each(piece: Piece, see: (piece: Piece) => void) {
  see(piece)
  for (const child of piece.children ?? []) each(child, see)
}
const from = (piece: Piece) => piece.position?.start.offset ?? 0
const to = (piece: Piece) => piece.position?.end.offset ?? 0

/** What stands in a sentence and gets no backslash. */
const KNOWN = new RegExp(
  [
    String.raw`(?<![\p{L}\p{N}])(?:https?:\/\/|www\.)[^\s<>|]+`, // An address.
    String.raw`(?<![\p{L}\p{N}._+-])[\p{L}\p{N}._+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+`, // One for mail.
    String.raw`!?\[\[[^\[\]\r\n]+\]\](?![(\[:])`, // [[a page]] ![[a picture]]
    String.raw`==(?=\S)|(?<=\S)==`, // ==marked==
    String.raw`%%[^%\r\n]+%%`, // %%hidden%%
    String.raw`(?<![\\$\p{L}\p{N}])\$(?!\s)(?:[^$\r\n\\]|\\[\p{L}\p{N}])+(?<!\s)\$(?![\p{L}\p{N}])`, // $a_1$
    String.raw`\^\[(?!\^)`, // ^[a footnote in the sentence]
    String.raw`#(?=[^\s#])`, // #a-tag, which is no heading.
    String.raw`(?<=\s)[*](?=\s)`, // 2 * 3
    String.raw`&(?![#\p{L}][\p{L}\p{N}]*;)`, // This & that.
  ].join('|'),
  'gu',
)
/** The first line of a callout, as `> [!note] Title` has it. */
const CALLOUT = /^\[!([^\]\s[]+)\][+-]?/u
/** The sign that makes a callout of a quote: its kind, and how many letters it takes with the blanks
    behind it. Words can stand right behind it, too. */
export function signOf(quote: Node): { kind: string; length: number } | undefined {
  const text = quote.firstChild?.firstChild?.text ?? ''
  const [sign, kind] = CALLOUT.exec(text) ?? []
  if (quote.type.name !== 'blockquote' || sign === undefined || kind === undefined) return undefined
  return { kind: kind.toLowerCase(), length: sign.length + (/^[ \t]*/.exec(text.slice(sign.length))?.[0].length ?? 0) }
}
/** Whether a quote is a part that folds, and how it shows at first. The sign behind the kind says so. */
export function foldIn(quote: Node): 'open' | 'closed' | undefined {
  if (quote.type.name !== 'blockquote') return undefined
  const sign = /^\[![^\]\s[]+\]([+-])/u.exec(quote.firstChild?.firstChild?.text ?? '')?.[1]
  return sign === undefined ? undefined : sign === '+' ? 'open' : 'closed'
}
/** The kind of a part that only folds. Any other one is a callout that folds, too. */
export const FOLD = 'fold'
/** A box with another sign in it than an x. */
const OTHER_BOX = /^\[[^\sxX[\]]\](?= )/u

/** An address without anything around it stays text, so whoever changes it changes where it leads. */
const bareAddresses = $remark('bareAddresses', () => () => (tree, file) => {
  const text = String(file)
  each(tree, (parent) => {
    if (!parent.children?.some(({ type }) => type === 'link')) return
    const joined: Piece[] = []
    for (const one of parent.children) {
      const isBare = one.type === 'link' && one.position !== undefined && !/[[<]/.test(text.charAt(from(one)))
      const child: Piece = isBare ? { type: 'text', value: text.slice(from(one), to(one)), position: one.position } : one
      const last = joined.at(-1)
      if (last?.type === 'text' && child.type === 'text') {
        last.value = (last.value ?? '') + (child.value ?? '')
        last.position = last.position && child.position && { start: last.position.start, end: child.position.end }
      } else joined.push(child)
    }
    parent.children = joined
  })
})

/** A line that ends inside of code counts as a blank, says CommonMark. As a real line end it would
    become a hard break with the first key, and the code would be cut in two. */
const codeInOneLine = $remark('codeInOneLine', () => () => (tree) => {
  each(tree, (piece) => {
    if (piece.type === 'inlineCode') piece.value = (piece.value ?? '').replace(/\r\n?|\n/g, ' ')
  })
})

const closed = /^\uFEFF?---[ \t]*(?:\r\n?|\n)(?:[^]*?(?:\r\n?|\n))?---[ \t]*(?:\r|\n|$)/
type Parser = (text: string, file: unknown) => unknown
interface Reading { parser?: Parser; data: () => { micromarkExtensions?: unknown[] } }
const DASH = 45
/** The part of the parser that knows properties, and nothing else. */
const readsProperties = (one: unknown) => {
  if (typeof one !== 'object' || one === null || Object.keys(one).join() !== 'flow') return false
  const { flow } = one as { flow: Record<number, unknown> }
  return [flow[DASH]].flat().some((construct) => typeof construct === 'object' && construct !== null && 'concrete' in construct && construct.concrete === true)
}
/** A page that only begins with a line, `---`, has no properties. The package that reads properties
    (micromark-extension-frontmatter 2.0.0, its issue 5) then takes every list and quote below for
    plain words. So it only gets a page whose properties are closed. */
const closedProperties = $remark('closedProperties', () => function (this: unknown) {
  const reading = this as Reading
  const usual = reading.parser
  if (!usual) return
  reading.parser = (text, file) => {
    if (closed.test(text)) return usual(text, file)
    const data = reading.data()
    const all = data.micromarkExtensions ?? []
    data.micromarkExtensions = all.flat(9).filter((one) => !readsProperties(one))
    try {
      return usual(text, file)
    } finally {
      data.micromarkExtensions = all
    }
  }
})

const AS_TEXT = 'asText'
/** A table that the editor would change: with a row that is longer than its head, or only a head. */
const isOddTable = ({ type, children = [] }: Piece) => {
  const head = children[0]?.children?.length ?? 0
  return type === 'table' && (children.length === 1 || children.some((row) => (row.children?.length ?? 0) > head))
}
/** Formulas and hidden parts over several lines, and odd tables, are shown as they are written, also
    in a quote or in a list. */
const oddAsText = $remark('oddAsText', () => () => (tree, file) => {
  const text = String(file)
  each(tree, (parent) => {
    const nodes = parent.children
    if (!nodes || !['root', 'blockquote', 'listItem'].includes(parent.type)) return
    /** Without what stands in front of each line because of the quote or the list around it. */
    const slice = (a: Piece, b: Piece) => {
      const before = (a.position?.start.column ?? 1) - 1
      return text.slice(from(a), to(b)).split('\n').map((line, i) => (i === 0 ? line : line.replace(new RegExp(`^[ \\t>]{0,${String(before)}}`), ''))).join('\n')
    }
    const out: Piece[] = []
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (!node) break
      let end = isOddTable(node) ? i : -1
      const mark = node.type === 'paragraph' && node.position ? /^(\$\$|%%)[ \t]*(?:\r?\n|\r)/.exec(slice(node, node))?.[1] : undefined
      if (mark) {
        end = nodes.findIndex((last, k) => {
          const all = k >= i && last.position ? slice(node, last).trimEnd() : ''
          return all.length > 2 && all.endsWith(mark)
        })
      }
      const last = nodes[end]
      if (!last?.position || !node.position) {
        out.push(node)
        continue
      }
      out.push({ type: AS_TEXT, value: slice(node, last), position: { start: node.position.start, end: last.position.end } })
      i = end
    }
    parent.children = out
  })
})
const asText = $nodeSchema('as_text', () => ({
  content: 'text*',
  group: 'block',
  marks: '',
  code: true,
  defining: true,
  parseDOM: [{ tag: 'pre[data-as-text]', preserveWhitespace: 'full' as const }],
  toDOM: () => ['pre', { 'data-as-text': '' }, 0],
  parseMarkdown: {
    match: ({ type }) => type === AS_TEXT,
    runner: (state, node, type) => {
      state.openNode(type)
      if (typeof node['value'] === 'string' && node['value'] !== '') state.addText(node['value'])
      state.closeNode()
    },
  },
  toMarkdown: {
    match: ({ type }) => type.name === 'as_text',
    runner: (state, node) => {
      state.addNode(AS_TEXT, undefined, node.textContent)
    },
  },
}))

/** As much as is used here of what writes a piece of text. */
interface Writes {
  stack: string[]
  safe: (text: string, info: object) => string
}
interface Info { before: string; after: string }
type Write = (node: Piece, parent: Piece | undefined, state: Writes, info: Info) => string

/** Writes a text with a backslash only where Markdown needs one. */
const writeText = (usual: Write): Write => (piece, parent, state, info) => {
  const isFirst = parent?.children?.[0] === piece
  // Markdown has no blanks at the start of a block. Else they would be written as a sign.
  const value = isFirst && (parent.type === 'paragraph' || parent.type === 'heading') ? (piece.value ?? '').replace(/^[ \t]+/, '') : (piece.value ?? '')
  const inPlace = (one: Piece): Piece | undefined => parent && { ...parent, children: (parent.children ?? []).map((child) => (child === piece ? one : child)) }
  const start = isFirst ? ((state.stack.includes('blockquote') && CALLOUT.exec(value)) || (state.stack.includes('listItem') && OTHER_BOX.exec(value))) : null
  const found = [...value.matchAll(KNOWN)].map((match): [number, string] => [match.index, match[0]])
  if (start) found.unshift([0, start[0]])
  if (found.length === 0) {
    const own = { ...piece, value }
    return usual(own, inPlace(own), state, info)
  }
  const inCell = state.stack.includes('tableCell')
  let out = ''
  let at = 0
  for (const [begins, raw] of found) {
    if (begins < at) continue
    const part = value.slice(at, begins)
    if (part) out += state.safe(part, { ...info, before: out.at(-1) ?? info.before, after: raw.charAt(0) })
    out += inCell ? raw.replace(/(?<!\\)\|/g, '\\|') : raw
    at = begins + raw.length
  }
  if (at >= value.length) return out
  // What is left goes the usual way, which knows about blanks at the end.
  const rest = { ...piece, value: value.slice(at) }
  return out + usual(rest, inPlace(rest), state, { ...info, before: out.at(-1) ?? info.before })
}

/** Left out of Milkdown: what writes `<br />` for an empty paragraph, what gives headings an `id`,
    and what counts numbers anew. */
export const without = new Set<MilkdownPlugin>([remarkPreserveEmptyLinePlugin, syncHeadingIdPlugin, syncListOrderPlugin].flat())
export const ourMarkdown: MilkdownPlugin[] = [closedProperties, oddAsText, bareAddresses, codeInOneLine, asText].flat()

export function writeOurWay(ctx: Ctx) {
  // A table without filling: else one longer word moves the lines of every row.
  ctx.set(remarkGFMPlugin.options.key, { tablePipeAlign: false })
  ctx.update(remarkStringifyOptionsCtx, (before) => {
    // Milkdown's own, which is always there.
    const usual = before.handlers?.['text'] as unknown as Write
    const handlers = { ...before.handlers, [AS_TEXT]: ({ value = '' }: Piece) => value, text: writeText(usual) }
    return { ...before, bullet: '-', rule: '-', listItemIndent: 'one', tightDefinitions: true, handlers } as typeof before
  })
}
