// Pure helpers for "Quote in a comment" on an issue's description or comments, plus the active
// reader so ⌘K offers "Quote in a comment" while text is selected.

export interface Box {
  top: number
  right: number
  bottom: number
  left: number
  width: number
  height: number
}

export interface Point {
  left: number
  top: number
}

export interface ActiveQuote {
  text: string
  quote: () => void
}

/** Escapes inline Markdown syntax characters in ordinary text so literal marks stay literal. */
function escapeInline(text: string): string {
  return text
    .replace(/[\\*_`~[\]|]/g, '\\$&')
    .replace(/<(?=\S)/g, '\\<')
    .replace(/&(?=[A-Za-z][A-Za-z0-9]*;|#(?:\d+|x[0-9a-fA-F]+);)/g, '\\&')
}

/** Escapes block-level Markdown markers at the start of an ordinary text line. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^([ \t]*)(#{1,6})(?=[ \t]|$)/, '$1\\$2')
    .replace(/^([ \t]*)(>)/, '$1\\$2')
    .replace(/^([ \t]*)([-+])(?=[ \t]|$)/, '$1\\$2')
    .replace(/^([ \t]*)(-{2,}|={2,})([ \t]*)$/, '$1\\$2$3')
    .replace(/^([ \t]*)(\d{1,9})([.)])(?=[ \t]|$)/, '$1$2\\$3')
}

/** Escapes ordinary text so Markdown does not turn literal characters into formatting or blocks. */
export function escapeMarkdown(text: string): string {
  return escapeInline(text).replace(/\r\n?/g, '\n').split('\n').map(escapeLineStart).join('\n')
}

/** One by one: a large file can have more of them than a call takes at once. */
function longestTicks(text: string): number {
  let longest = 0
  for (const [run] of text.matchAll(/`+/g)) longest = Math.max(longest, run.length)
  return longest
}

/** Wraps literal inline code using enough backticks to avoid collisions with backticks inside. */
export function inlineCode(text: string): string {
  // CommonMark converts line endings inside code spans to spaces.
  const clean = text.replace(/\r\n?|\n/g, ' ')
  const longest = longestTicks(clean)
  const fence = '`'.repeat(longest + 1)
  const needsPad =
    clean.startsWith('`') ||
    clean.endsWith('`') ||
    (clean.length > 0 && clean.startsWith(' ') && clean.endsWith(' ') && clean.trim() !== '')
  return needsPad ? `${fence} ${clean} ${fence}` : `${fence}${clean}${fence}`
}

/** Wraps literal code-block text in a backtick fence longer than any backtick run inside it. */
export function codeBlock(text: string, lang?: string): string {
  const clean = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  const longest = longestTicks(clean)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  const info = lang !== undefined && /^[A-Za-z0-9_+#.-]+$/.test(lang) ? lang : ''
  return `${fence}${info}\n${clean}\n${fence}`
}

/** Prefixes every line of the chosen text with `> `. Strips only leading/trailing empty lines
    that browsers add when triple-clicking a block, keeping interior blank lines and indentation. */
export function formatQuote(selected: string): string {
  const normalized = selected.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
  if (normalized.trim() === '') return ''
  return normalized
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')
}

/** Appends the formatted quote to the end of `existing` without changing anything already written,
    adding only the newlines missing from an empty line before it and leaving an empty line with
    the caret below it. Returns `null` if nothing quotable was chosen. */
export function appendQuote(existing: string, selected: string): { text: string; caret: number } | null {
  const quoted = formatQuote(selected)
  if (quoted === '') return null
  const gap =
    existing === '' || /(?:\r?\n){2}$/.test(existing)
      ? ''
      : /\r?\n$/.test(existing)
        ? '\n'
        : '\n\n'
  const text = `${existing}${gap}${quoted}\n\n`
  return { text, caret: text.length }
}

const GAP = 8

/** Places the floating button near `selection` without overlapping it. Prefers directly above,
    then below, then beside if the selection spans the viewport vertically. Returns `null` if
    the selection has scrolled completely outside `bounds`. */
export function placeQuote(
  selection: Box,
  button: { width: number; height: number },
  bounds: Box,
  viewport: { width: number; height: number },
): Point | null {
  if (selection.width === 0 && selection.height === 0) return null
  if (selection.bottom <= bounds.top || selection.top >= bounds.bottom) return null

  const minLeft = Math.max(GAP, bounds.left + GAP)
  const maxLeft = Math.max(minLeft, Math.min(viewport.width, bounds.right) - button.width - GAP)
  const centered = Math.min(maxLeft, Math.max(minLeft, selection.left + selection.width / 2 - button.width / 2))

  const above = selection.top - button.height - GAP
  if (above >= Math.max(GAP, bounds.top + GAP)) return { left: centered, top: above }

  const below = selection.bottom + GAP
  if (below + button.height <= Math.min(viewport.height - GAP, bounds.bottom - GAP)) {
    return { left: centered, top: below }
  }

  if (above >= GAP) return { left: centered, top: above }
  if (below + button.height <= viewport.height - GAP) return { left: centered, top: below }

  const visibleTop = Math.max(GAP, bounds.top + GAP)
  const visibleBottom = Math.max(visibleTop, Math.min(viewport.height, bounds.bottom) - button.height - GAP)
  const sideTop = Math.min(visibleBottom, Math.max(visibleTop, Math.max(selection.top, bounds.top) + GAP))
  if (selection.right + GAP + button.width <= viewport.width - GAP) {
    return { left: selection.right + GAP, top: sideTop }
  }
  if (selection.left - GAP - button.width >= GAP) {
    return { left: selection.left - GAP - button.width, top: sideTop }
  }

  return { left: centered, top: above >= 0 ? above : below }
}

/** Descriptions and comments render inside `.issue-text-words .markdown` (excluding the
    `.outside-says` banner above outside texts and excluding edit fields / previews). */
const QUOTABLE = '.issue-text-words .markdown'
const WRITING_NODE = 'textarea, input, [contenteditable]'

function elementOf(node: Node | null): Element | null {
  if (!node) return null
  return node instanceof Element ? node : node.parentElement
}

function quotableBox(node: Node | null, root: Element, quotable: string): Element | null {
  const el = elementOf(node)
  if (!el || el.closest(WRITING_NODE) !== null) return null
  const box = el.closest(quotable)
  return box && root.contains(box) ? box : null
}

/** Structural subset of DOM `Node` so selection quoting can run in both browser and unit tests. */
export interface QuoteNodeLike {
  readonly nodeType: number
  readonly nodeValue?: string | null
  readonly tagName?: string
  readonly classList?: Iterable<string>
  readonly childNodes?: ArrayLike<QuoteNodeLike>
  readonly textContent?: string | null
}

const SKIP_TAG = new Set(['WBR', 'INPUT', 'SVG'])
const BLOCK_TAG = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'BLOCKQUOTE', 'SECTION', 'UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'TFOOT',
])

function hasClass(node: QuoteNodeLike, target: string): boolean {
  for (const name of node.classList ?? []) if (name === target) return true
  return false
}

function codeLanguage(pre: QuoteNodeLike): string | undefined {
  const queue = Array.from(pre.childNodes ?? [])
  for (const child of queue) {
    if (child.tagName?.toUpperCase() === 'CODE') {
      for (const name of child.classList ?? []) {
        const [, lang] = /^language-([A-Za-z0-9_+#.-]+)$/.exec(name) ?? []
        if (lang !== undefined) return lang
      }
      return undefined
    }
    if (child.childNodes) queue.push(...Array.from(child.childNodes))
  }
  return undefined
}

function inlineOf(node: QuoteNodeLike): string {
  if (node.nodeType === 3) return escapeInline(node.nodeValue ?? '')
  const tag = node.tagName?.toUpperCase()
  if (tag !== undefined) {
    if (SKIP_TAG.has(tag) || hasClass(node, 'unseen')) return ''
    if (tag === 'BR') return '\n'
    if (tag === 'CODE') {
      const raw = node.textContent ?? ''
      return raw === '' ? '' : inlineCode(raw)
    }
  }
  let out = ''
  for (const child of Array.from(node.childNodes ?? [])) out += inlineOf(child)
  return out
}

interface QuoteBlock {
  text: string
  sep: '\n' | '\n\n'
}

function blocksOf(container: QuoteNodeLike, lineSep: '\n' | '\n\n' = '\n\n'): QuoteBlock[] {
  const out: QuoteBlock[] = []
  let buf = ''
  const flush = (sep: '\n' | '\n\n' = lineSep) => {
    if (buf.trim() !== '') {
      const text = buf.replace(/\r\n?/g, '\n').split('\n').map(escapeLineStart).join('\n')
      out.push({ text, sep })
    }
    buf = ''
  }
  for (const child of Array.from(container.childNodes ?? [])) {
    if (child.nodeType === 3) {
      buf += escapeInline(child.nodeValue ?? '')
      continue
    }
    const tag = child.tagName?.toUpperCase()
    if (tag === undefined) {
      buf += inlineOf(child)
      continue
    }
    if (SKIP_TAG.has(tag) || hasClass(child, 'unseen')) continue
    if (tag === 'PRE') {
      flush()
      const raw = child.textContent ?? ''
      if (raw.trim() !== '') out.push({ text: codeBlock(raw, codeLanguage(child)), sep: '\n\n' })
    } else if (tag === 'HR') {
      flush()
    } else if (tag === 'TR') {
      flush()
      const cells: string[] = []
      for (const cell of Array.from(child.childNodes ?? [])) {
        const cellTag = cell.tagName?.toUpperCase()
        if (cellTag !== 'TD' && cellTag !== 'TH') continue
        const words = inlineOf(cell).trim()
        if (words !== '') cells.push(words)
      }
      if (cells.length > 0) {
        const row = cells.join(' ').replace(/\r\n?/g, '\n').split('\n').map(escapeLineStart).join('\n')
        out.push({ text: row, sep: '\n' })
      }
    } else if (tag === 'LI') {
      flush()
      out.push(...blocksOf(child, '\n'))
    } else if (BLOCK_TAG.has(tag)) {
      flush()
      out.push(...blocksOf(child))
    } else {
      buf += inlineOf(child)
    }
  }
  flush()
  return out
}

/** Converts a cloned selection fragment into Markdown, preserving code blocks and inline code
    while escaping literal Markdown marks in ordinary text. */
export function quoteFragment(fragment: QuoteNodeLike): string {
  const blocks = blocksOf(fragment)
  let out = ''
  for (const [index, block] of blocks.entries()) {
    if (index > 0) {
      const prev = blocks[index - 1]
      out += prev?.sep === '\n' && block.sep === '\n' ? '\n' : '\n\n'
    }
    out += block.text
  }
  return out
}

/** Serializes a DOM `Range` inside `.markdown` to quote-ready Markdown. */
export function quoteRange(range: Range): string {
  const raw = range.toString()
  if (raw.trim() === '') return ''
  const ancestor = elementOf(range.commonAncestorContainer)
  const pre = ancestor?.closest('pre')
  if (pre) return codeBlock(raw, codeLanguage(pre))
  if (ancestor?.closest('code')) return inlineCode(raw)
  return quoteFragment(range.cloneContents())
}

/** Reads the active text selection if it lies inside one issue description or comment in `root`
    and the comment field is present and writable. */
export function readQuotableSelection(
  root: Element | null,
  field: HTMLTextAreaElement | null,
  quotable = QUOTABLE,
): { text: string; rect: Box } | null {
  if (!root || !field || field.readOnly || field.disabled || !field.isConnected) return null
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const startBox = quotableBox(range.startContainer, root, quotable)
  if (!startBox) return null

  let effectiveRange = range
  const endBox = quotableBox(range.endContainer, root, quotable)
  if (endBox !== startBox) {
    // WebKit triple-clicking the last paragraph of a block can put endContainer at offset 0 of
    // the next element without selecting any text outside `startBox`.
    if (range.endOffset !== 0) return null
    const clamped = document.createRange()
    clamped.selectNodeContents(startBox)
    clamped.setStart(range.startContainer, range.startOffset)
    if (clamped.toString() !== range.toString()) return null
    effectiveRange = clamped
  }

  const text = quoteRange(effectiveRange)
  if (formatQuote(text) === '') return null
  const rect = effectiveRange.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  return {
    text,
    rect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height },
  }
}

let currentReader: (() => ActiveQuote | undefined) | undefined

/** For the command menu: reads the active quote action when ⌘K opens, before focus moves. */
export const quoteNow = (): ActiveQuote | undefined => currentReader?.()

/** Registers the mounted issue page's synchronous selection reader for ⌘K. */
export function registerQuoteReader(reader: () => ActiveQuote | undefined): () => void {
  currentReader = reader
  return () => {
    if (currentReader === reader) currentReader = undefined
  }
}
