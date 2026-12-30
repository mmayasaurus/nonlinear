import { expect, test } from 'vitest'
import { appendQuote, formatQuote, placeQuote, type Box } from './quote.ts'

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

test('appendQuote writes into an empty or non-empty draft with an empty line and caret below', () => {
  expect(appendQuote('', 'Dye the wool')).toEqual({
    text: '> Dye the wool\n\n',
    caret: '> Dye the wool\n\n'.length,
  })
  expect(appendQuote('I checked this:', 'First\nSecond')).toEqual({
    text: 'I checked this:\n\n> First\n> Second\n\n',
    caret: 'I checked this:\n\n> First\n> Second\n\n'.length,
  })
  // Quoting a second passage after an earlier quote keeps a single blank line between them.
  expect(appendQuote('> First\n\n', 'Second')).toEqual({
    text: '> First\n\n> Second\n\n',
    caret: '> First\n\n> Second\n\n'.length,
  })
  expect(appendQuote('Draft', '   ')).toBeNull()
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
