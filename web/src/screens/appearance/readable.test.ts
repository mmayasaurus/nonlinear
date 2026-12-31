import { expect, test } from 'vitest'
import { rainy } from '../../gallery/yours-samples.ts'
import { fix } from '../../theme/fix.ts'
import { baseOf, colorsOf, ownOf, usualWhole } from './wear.ts'
import { derive } from '../../theme/derive.ts'
import { hueOf } from '../../theme/hues.ts'
import { fixedWords, looked, troubled } from './readable.ts'

const base = colorsOf(usualWhole, 'light')

test('a theme as it comes is easy to read, each color by itself too', () => {
  expect(troubled(base)).toEqual({ colors: [], says: '' })
  expect(looked('acc', base)).toMatchObject({ isGood: true })
  expect(looked('acc', base).says).toMatch(/^Easy to read: \d+\.\d to 1$/)
})

test('what is too pale is named, and on what', () => {
  const pale = derive(base, { acc: '#b9a2e8', prog: '#e0c070' })
  const { colors, says } = troubled(pale)
  expect(colors).toEqual(['acc', 'prog'])
  expect(says).toBe('They are too pale on the sidebar and on the page.')
  expect(looked('acc', pale)).toMatchObject({ isGood: false })
  expect(looked('acc', pale).says).toMatch(/^Too pale for words: \d\.\d to 1$/)
})

test('a number is never rounded up to one that would do', () => {
  // 4.49… is not enough, and doesn't say 4.5.
  for (const hex of ['#777777', '#767676', '#787878']) {
    const colors = derive(base, { done: hex })
    const { isGood, says } = looked('done', colors)
    const number = Number(/([\d.]+) to 1/.exec(says)?.[1])
    expect(isGood).toBe(number >= 4.5)
  }
})

test('three pale colors are three, and not the ground below them', () => {
  const { colors, says } = troubled(derive(base, { acc: '#b79bea', prog: '#d9b04a', done: '#6cc79a' }))
  expect(colors).toEqual(['acc', 'prog', 'done'])
  expect(says).toBe('They are too pale on the sidebar and on the page.')
})

test('the look that the gallery shows can be read on both sides', () => {
  for (const side of ['light', 'dark'] as const) expect(fix(baseOf(rainy, side), ownOf(rainy, side)).own).toEqual(ownOf(rainy, side))
})

test('a ground that nothing can be read on is the one that is named', () => {
  const { colors } = troubled(derive(base, { panel: '#3b3f45' }))
  expect(colors).toContain('panel')
})

test('what the mending did, in words', () => {
  expect(fixedWords({ acc: '#b9a2e8', prog: '#e0c070' }, { acc: '#6f4cb0', prog: '#7a5b00' }, ['acc', 'prog', 'ask'], false)).toBe('Accent and In progress are a little darker, and still violet and gold.')
  expect(fixedWords({ acc: '#b9a2e8', panel: '#808080' }, { acc: '#6f4cb0', panel: '#f0f0f0' }, ['acc', 'panel'], true)).toContain('The background color changed too.')
})

test('a color has a name in one word', () => {
  expect(['#744bbb', '#7a5b00', '#04703f', '#b3372f', '#2560b8', '#777777', '#d02a90'].map(hueOf)).toEqual(['violet', 'gold', 'green', 'red', 'blue', 'gray', 'pink'])
})

test('words go first: marks are named only if they are the ones that fail', () => {
  // Marks lack more of what they need here, and the words can't be read either.
  const both = { ...base, prog: '#8a8a8a', soft: '#a8a8a8', sel: '#a8a8a8' }
  expect(looked('prog', both)).toMatchObject({ isGood: false })
  expect(looked('prog', both).says).toMatch(/^Too pale for words: 3\.\d to 1$/)
  const marks = { ...base, soft: '#8a8a8a', sel: '#8a8a8a' }
  expect(looked('prog', marks).says).toMatch(/^Too \w+ for marks: [12]\.\d to 1$/)
})

test('too pale or too dark goes by the ground on which it can’t be read', () => {
  const gray = Object.fromEntries(Object.keys(base).map((color) => [color, '#767676'])) as typeof base
  const colors = { ...gray, panel: '#ffffff', card: '#ffffff', well: '#ffffff', soft: '#ffffff', side: '#000000', sel: '#ffffff', onacc: '#ffffff' }
  expect(looked('done', { ...colors, done: '#333333' }).says).toMatch(/^Too dark for words: 1\.\d to 1$/)
  expect(looked('done', { ...colors, done: '#cccccc' }).says).toMatch(/^Too pale for words: 1\.\d to 1$/)
  const black = { ...colors, ink: '#000000', mut: '#000000' }
  expect(troubled({ ...black, done: '#333333' })).toEqual({ colors: ['ink', 'done'], says: 'They are too dark on the sidebar.' })
  // The text is too dark for the one, and this is too pale for the other.
  expect(troubled({ ...black, done: '#cccccc' }).says).toBe('They are hard to read on the sidebar and on the page.')
})
