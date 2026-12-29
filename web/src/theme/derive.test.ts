import { describe, expect, test } from 'vitest'
import { blocksIn } from './blocks.ts'
import { contrast } from './contrast.ts'
import { changed, chosen, derive, isDark, type Own } from './derive.ts'
import { colors, type Color, type Colors } from './palettes.ts'
import sheet from './themes.css?raw'

const blocks = blocksIn(sheet)
const fleece = blocks.get('fleece-light') as Colors

/** Which colors are different now. */
const different = (own: Own, base = fleece) => {
  const now = derive(base, own)
  return colors.filter((color) => now[color] !== base[color])
}

test('as long as nobody changes anything, a theme looks as it was drawn', () => {
  for (const [name, block] of blocks) expect(derive(block, {}), name).toEqual(block)
})

test('nine colors are chosen, and the other eight are worked out', () => {
  expect(chosen).toEqual(['side', 'panel', 'ink', 'acc', 'prog', 'rev', 'check', 'done', 'stuck'])
})

test('a changed accent moves only what hangs on it', () => {
  // A pale one, so that the words on it have to be dark.
  expect(different({ acc: '#f0a0d0' })).toEqual(['acc', 'onacc', 'soft', 'ask'])
})

test('and so does each of the others', () => {
  // Black Sheep, because there no two surfaces have the same color.
  const sheep = blocks.get('black-sheep-dark') as Colors
  const hangs: Partial<Record<Color, Color[]>> = {
    side: ['sel'],
    panel: ['card', 'well', 'mut', 'line', 'soft'],
    ink: ['well', 'mut', 'line', 'sel'],
    acc: ['onacc', 'soft', 'ask'],
  }
  for (const color of chosen) {
    expect(different({ [color]: '#204060' }, sheep), color).toEqual([color, ...(hangs[color] ?? [])].sort(byPlace))
  }
})

function byPlace(one: Color, other: Color) {
  return colors.indexOf(one) - colors.indexOf(other)
}

describe('how they are worked out', () => {
  test('on a light page, as in the drawing "Rainy Sunday"', () => {
    const own = { side: '#e9ddfb', panel: '#fbf7ff', ink: '#2b1b4a', acc: '#744bbb' }
    expect(derive(fleece, own)).toMatchObject({
      card: '#fdfcff', // 60% of the way to white
      well: '#f4eff9', // 3.5% of the text over the page
      line: '#dcd6e4', // 15% of it
      sel: '#d6cae9', // 10% of the text over the sidebar
      ask: '#744bbb',
      onacc: '#ffffff',
    })
  })

  test('on a dark page, with numbers that can be worked out by hand', () => {
    const own = { side: '#101010', panel: '#202020', ink: '#f0f0f0', acc: '#c0c0c0' }
    expect(derive(fleece, own)).toMatchObject({
      card: '#2d2d2d', // 32 + 6% of 223
      well: '#272727', // 32 + 3.5% of 208
      line: '#3f3f3f', // 32 + 15% of 208
      sel: '#262626', // 16 + 10% of 224
      mut: '#bababa', // 240 - 26% of 208
      soft: '#353535', // 32 + 13% of 160
      ask: '#c0c0c0',
      onacc: '#000000',
    })
  })

  test('the words on a button can be read, whatever color it has', () => {
    for (let gray = 0; gray < 256; gray++) {
      const acc = `#${gray.toString(16).padStart(2, '0').repeat(3)}`
      expect(contrast(derive(fleece, { acc }).onacc, acc), acc).toBeGreaterThanOrEqual(4.5)
    }
  })
})

test('light or dark goes by the page itself, not by the name of the side', () => {
  for (const [name, { panel }] of blocks) expect(isDark(panel), name).toBe(name.endsWith('-dark'))
  // Here white and black can be read equally well.
  expect(isDark('#757575')).toBe(true)
  expect(isDark('#767676')).toBe(false)
  // A white page on the dark side has white cards.
  expect(derive(blocks.get('fleece-dark') as Colors, { panel: '#ffffff' }).card).toBe('#ffffff')
})

test('a color that stands in what was changed wins over the one that is worked out', () => {
  const own = { panel: '#fbf7ff', card: '#eeeeee', ink: '#2b1b4a', mut: '#333333' }
  expect(derive(fleece, own)).toMatchObject({ card: '#eeeeee', mut: '#333333', well: '#f4eff9' })
})

test('however a color is written, it is the same color', () => {
  expect(derive(fleece, { panel: '#FBF7FF', prog: '#EDB23A' })).toEqual(derive(fleece, { panel: '#fbf7ff', prog: '#edb23a' }))
})

test('when somebody changes a color, what was worked out from the old one goes away', () => {
  const own: Own = Object.freeze({
    side: '#101010', panel: '#202020', ink: '#f0f0f0', acc: '#c0c0c0', prog: '#e0b04a',
    card: '#333333', well: '#111111', mut: '#aaaaaa', sel: '#444444', soft: '#555555', ask: '#dddddd', onacc: '#111111',
  })
  const left = (color: Color) => Object.keys(own).filter((one) => !(one in changed(own, color, '#123456')))
  expect(left('panel')).toEqual(['card', 'well', 'mut', 'soft'])
  expect(left('ink')).toEqual(['well', 'mut', 'sel'])
  expect(left('side')).toEqual(['sel'])
  expect(left('acc')).toEqual(['soft', 'ask', 'onacc'])
  expect(left('prog')).toEqual([])
  expect(changed(own, 'prog', '#123456')).toEqual({ ...own, prog: '#123456' })
})

test('a color that is there without a value isn’t there', () => {
  const own: Own = { panel: '#767676', card: undefined }
  expect(derive(fleece, own)).toEqual(derive(fleece, { panel: '#767676' }))
  expect(Object.keys(changed(own, 'acc', '#2e4a86')).sort()).toEqual(['acc', 'panel'])
})
