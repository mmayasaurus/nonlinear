import { expect, test } from 'vitest'
import { contrastOn, inkOf, inksOf } from './measure.ts'

test('the contrast of a text goes by all that lies below it, and isn’t guessed', () => {
  const [white, black, half, none] = ['rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.5)', 'rgba(0, 0, 0, 0)'].map(inkOf) as [ReturnType<typeof inkOf>, ReturnType<typeof inkOf>, ReturnType<typeof inkOf>, ReturnType<typeof inkOf>]
  expect(contrastOn(black, [none, white])).toBe(21)
  // A gray that shines through, and a text that does.
  expect(contrastOn(white, [half, white])).toBeCloseTo(3.95, 1)
  expect(contrastOn(half, [white])).toBeCloseTo(3.95, 1)
  expect(inkOf('color(srgb 1 0.5 0 / 50%)')).toEqual([255, 127.5, 0, 0.5])
  // A picture or a way to write a color that nobody reads here, above the first ground without a hole.
  expect(contrastOn(black, [half, null, white])).toBeNull()
  expect(contrastOn(black, [white, null])).toBe(21)
  expect(inkOf('color(display-p3 1 0 0)')).toBeNull()
  expect(contrastOn(black, [none])).toBeNull()
  // A tint on a dark card hardly changes it. What a filter or a faded group does to a color isn't known.
  const [ink, card] = [inkOf('rgb(34, 34, 34)'), { ink: inkOf('rgb(17, 17, 17)'), opacity: 1, isMixed: false }]
  const on = (tint: object) => contrastOn(ink, inksOf([{ ink: white, opacity: 0.05, isMixed: false, ...tint }, card]))
  expect(on({})).toBeLessThan(1.1)
  expect(on({ isMixed: true })).toBeNull()
  expect(on({ isMixed: true, opacity: 0 })).toBe(contrastOn(ink, inksOf([card])))
})
