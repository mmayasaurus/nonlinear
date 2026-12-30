import { contrast, partsOf } from './contrast.ts'

// What a color is called, for somebody who can't see it.

/** Where each name begins, in degrees around the circle of colors. */
const hues: readonly [number, string][] = [[0, 'red'], [15, 'orange'], [36, 'gold'], [66, 'green'], [165, 'teal'], [195, 'blue'], [250, 'violet'], [290, 'pink'], [342, 'red']]

/** The name of a color in one word: "violet". */
export function hueOf(hex = '#000000'): string {
  const [r = 0, g = 0, b = 0] = partsOf(hex).map((part) => part / 255)
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)]
  const much = most - least
  if (much < 0.06) return 'gray'
  const turn = most === r ? ((g - b) / much + 6) % 6 : most === g ? (b - r) / much + 2 : (r - g) / much + 4
  return hues.findLast(([from]) => turn * 60 >= from)?.[1] ?? 'red'
}

/** Whether one color gives more light than another. */
export const isLighter = (one = '#000000', other = '#000000') => contrast('#000000', one) > contrast('#000000', other)
