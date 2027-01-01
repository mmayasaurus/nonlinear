import { expect, test } from 'vitest'
import { contrastOn, inkOf } from './measure.ts'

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
})
