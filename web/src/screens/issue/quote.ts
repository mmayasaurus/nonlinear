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

/** Appends the formatted quote to the end of `existing` with an empty line after it, and returns
    the caret position below the empty line. Returns `null` if nothing quotable was chosen. */
export function appendQuote(existing: string, selected: string): { text: string; caret: number } | null {
  const quoted = formatQuote(selected)
  if (quoted === '') return null
  const prefix = existing.trim() === '' ? '' : `${existing.replace(/\n+$/, '')}\n\n`
  const text = `${prefix}${quoted}\n\n`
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

function quotableBox(node: Node | null, root: Element): Element | null {
  const el = elementOf(node)
  if (!el || el.closest(WRITING_NODE) !== null) return null
  const box = el.closest(QUOTABLE)
  return box && root.contains(box) ? box : null
}

/** Reads the active text selection if it lies inside one issue description or comment in `root`
    and the comment field is present and writable. */
export function readQuotableSelection(
  root: Element | null,
  field: HTMLTextAreaElement | null,
): { text: string; rect: Box } | null {
  if (!root || !field || field.readOnly || field.disabled || !field.isConnected) return null
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const startBox = quotableBox(range.startContainer, root)
  if (!startBox) return null

  let effectiveRange = range
  const endBox = quotableBox(range.endContainer, root)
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

  const raw = selection.toString()
  if (formatQuote(raw) === '') return null
  const rect = effectiveRange.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  return {
    text: raw,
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
