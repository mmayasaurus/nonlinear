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
  expect(fixedWords({ acc: '#b9a2e8', panel: '#808080' }, { acc: '#6f4cb0', panel: '#f0f0f0' }, ['acc', 'panel'], true)).toContain('The background had to move, too.')
})

test('a color has a name in one word', () => {
  expect(['#744bbb', '#7a5b00', '#04703f', '#b3372f', '#2560b8', '#777777', '#d02a90'].map(hueOf)).toEqual(['violet', 'gold', 'green', 'red', 'blue', 'gray', 'pink'])
})
