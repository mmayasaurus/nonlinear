import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { restAfter } from '../../parts/drafts.ts'
import { Markdown } from '../../parts/markdown.tsx'
import { appendQuote, codeBlock, escapeMarkdown, formatQuote, inlineCode, placeQuote, quoteFragment, type Box, type QuoteNodeLike } from './quote.ts'

const textNode = (value: string): QuoteNodeLike => ({ nodeType: 3, nodeValue: value, textContent: value })
const el = (tagName: string, children: readonly QuoteNodeLike[], classList: readonly string[] = []): QuoteNodeLike => ({
  nodeType: 1,
  tagName,
  classList,
  childNodes: children,
  textContent: children.map((one) => one.textContent ?? '').join(''),
})
const frag = (children: readonly QuoteNodeLike[]): QuoteNodeLike => ({
  nodeType: 11,
  childNodes: children,
  textContent: children.map((one) => one.textContent ?? '').join(''),
})

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
})

const overlaps = (point: { left: number; top: number }, size: { width: number; height: number }, target: Box): boolean =>
  point.left < target.right &&
  point.left + size.width > target.left &&
  point.top < target.bottom &&
  point.top + size.height > target.top

test('formatQuote prefixes every line with "> " and ignores outer empty lines', () => {
  expect(formatQuote('Dye the wool')).toBe('> Dye the wool')
  expect(formatQuote('First line\nSecond line')).toBe('> First line\n> Second line')
  expect(formatQuote('First\r\n\r\nSecond\r\n')).toBe('> First\n> \n> Second')
  expect(formatQuote('\n  indented\n')).toBe('>   indented')
  expect(formatQuote('   \n\t  ')).toBe('')
})

test('appendQuote preserves existing text exactly and only adds missing newlines before the quote', () => {
  expect(appendQuote('', 'Dye the wool')).toEqual({
    text: '> Dye the wool\n\n',
    caret: '> Dye the wool\n\n'.length,
  })
  expect(appendQuote('I checked this:', 'First\nSecond')).toEqual({
    text: 'I checked this:\n\n> First\n> Second\n\n',
    caret: 'I checked this:\n\n> First\n> Second\n\n'.length,
  })
  expect(appendQuote('First\n', 'Second')).toEqual({
    text: 'First\n\n> Second\n\n',
    caret: 'First\n\n> Second\n\n'.length,
  })
  // Quoting a second passage after an earlier quote keeps a single blank line between them.
  expect(appendQuote('> First\n\n', 'Second')).toEqual({
    text: '> First\n\n> Second\n\n',
    caret: '> First\n\n> Second\n\n'.length,
  })
  // Quoting while a draft with three trailing newlines is in flight keeps the prefix intact so
  // `restAfter` removes the already-sent comment cleanly without duplicating it.
  const sent = 'First\n\n\n'
  const during = appendQuote(sent, 'Second')
  expect(during?.text).toBe('First\n\n\n> Second\n\n')
  expect(restAfter({ from: '', text: during?.text ?? '' }, sent)).toEqual({ from: '', text: '> Second\n\n' })
  expect(appendQuote('Draft', '   ')).toBeNull()
})

test('quoted code stays code and literal Markdown marks in ordinary text are escaped', () => {
  // Code block: stays fenced code (using a longer fence if backticks appear inside).
  const blockQuote = formatQuote(codeBlock('__init__\n'))
  expect(blockQuote).toBe('> ```\n> __init__\n> ```')
  const blockHtml = renderToStaticMarkup(createElement(Markdown, { text: blockQuote }))
  expect(blockHtml).toContain('<pre><code>__init__\n</code></pre>')
  expect(blockHtml).not.toContain('<strong>')
  expect(codeBlock('```\nhi\n```')).toBe('````\n```\nhi\n```\n````')

  // Inline code: stays inline code with enough backticks and spacing.
  expect(inlineCode('__init__')).toBe('`__init__`')
  expect(inlineCode('`a`')).toBe('`` `a` ``')

  // Mixed DOM selection keeps code spans and code blocks as code and escapes ordinary text marks.
  const mixed = quoteFragment(
    frag([
      el('P', [textNode('Call '), el('CODE', [textNode('__init__')]), textNode(' and literal __init__ or *stars*')]),
      el('PRE', [el('CODE', [textNode('def __init__(self):\n    pass\n')], ['language-python'])]),
    ]),
  )
  const mixedQuote = formatQuote(mixed)
  const mixedHtml = renderToStaticMarkup(createElement(Markdown, { text: mixedQuote }))
  expect(mixedHtml).toContain('<code>__init__</code>')
  expect(mixedHtml).toContain('and literal __init__ or *stars*')
  expect(mixedHtml).not.toContain('<strong>')
  expect(mixedHtml).not.toContain('<em>')
  expect(mixedHtml).toContain('<pre><code class="language-python">def __init__(self):\n    pass\n</code></pre>')

  // Line-start markers in ordinary text are escaped without cluttering normal prose.
  expect(escapeMarkdown('# Heading\n> quote\n- item\n1. step')).toBe('\\# Heading\n\\> quote\n\\- item\n1\\. step')
  expect(escapeMarkdown('Dye the wool (PR #42, TST-14, a < b & ready).')).toBe('Dye the wool (PR #42, TST-14, a < b & ready).')
})

test('placeQuote never overlaps the chosen words and hides when scrolled out of bounds', () => {
  const button = { width: 160, height: 30 }
  const bounds = box(240, 60, 760, 740)
  const viewport = { width: 1400, height: 900 }

  // Normal selection in the middle: sits above without overlapping.
  const middle = box(300, 300, 220, 22)
  const above = placeQuote(middle, button, bounds, viewport)
  expect(above).not.toBeNull()
  if (above) {
    expect(above.top + button.height).toBeLessThan(middle.top)
    expect(overlaps(above, button, middle)).toBe(false)
  }

  // Selection near the top edge of the scroll area: flips below instead of covering or clipping.
  const nearTop = box(300, 68, 220, 22)
  const below = placeQuote(nearTop, button, bounds, viewport)
  expect(below).not.toBeNull()
  if (below) {
    expect(below.top).toBeGreaterThan(nearTop.bottom)
    expect(overlaps(below, button, nearTop)).toBe(false)
  }

  // Tall selection filling the whole viewport height: sits beside it rather than covering it.
  const tall = box(300, 10, 500, 880)
  const beside = placeQuote(tall, button, bounds, viewport)
  expect(beside).not.toBeNull()
  if (beside) {
    expect(overlaps(beside, button, tall)).toBe(false)
  }

  // Scrolled completely out of view: hidden.
  expect(placeQuote(box(300, 10, 200, 20), button, bounds, viewport)).toBeNull()
  expect(placeQuote(box(300, 850, 200, 20), button, bounds, viewport)).toBeNull()
})
