import { expect, test } from 'vitest'
import { pagePlaces, pagesNear } from './pdf-pages.ts'

test('a thousand pages keep only the ones around the window, also after a page turns out to be shorter', () => {
  const ratios = Array.from({ length: 1000 }, () => 1.5)
  ratios[499] = 0.5
  const places = pagePlaces(ratios, 600)
  expect(pagesNear(places, 0, 600).near.map((page) => page.number)).toEqual([1, 2])
  const middle = pagesNear(places, 16 + 499 * 916 + 120, 600)
  expect(middle.current).toBe(501)
  expect(middle.near.map((page) => page.number)).toEqual([499, 500, 501, 502])
  expect(pagesNear(places, places.height - 600, 600).current).toBe(1000)
})
