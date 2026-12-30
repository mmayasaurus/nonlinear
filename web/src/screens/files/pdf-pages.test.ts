import { expect, test } from 'vitest'
import { pagePlaces, pageRatio, pagesNear } from './pdf-pages.ts'

test('a long PDF keeps only the pages around the window, also after a page turns out to be shorter', () => {
  const count = 16_777_216
  const places = pagePlaces(count, 1.5, 600, 600, new Map([[499, 0.5], [count - 2, 2]]))
  expect(pagesNear(places, 0, 600).near.map((page) => page.number)).toEqual([1, 2])
  const middle = pagesNear(places, 16 + 499 * 916 + 120, 600)
  expect(middle.current).toBe(501)
  expect(middle.near.map((page) => page.number)).toEqual([499, 500, 501, 502])
  expect(places.height).toBe(16 + count * 916 - 600 + 300)
  expect(pagesNear(places, places.height - 600, 600).current).toBe(count)
  expect(places.track).toBeLessThan(places.height)
  expect(places.offsetFor(600)).toBe(0)
  expect(places.offsetFor(places.height - 1200)).toBe(places.height - places.track)
})

test('thin pages still get a pixel each, and a shape that cannot fit on a canvas is caught before drawing', () => {
  const places = pagePlaces(1000, 1 / 14400, 960, 840, new Map())
  const { near } = pagesNear(places, places.height / 2, 840)
  expect(near.length).toBeLessThanOrEqual(8)
  expect(near[0]?.height).toBe(1)
  expect(pageRatio({ width: 0.01, height: 14400 })).toBeUndefined()
  expect(pageRatio({ width: 1, height: 14400 }, 3200)).toBeUndefined()
  expect(pageRatio({ width: 0, height: 1 })).toBeUndefined()
  expect(pageRatio({ width: 1, height: Infinity })).toBeUndefined()
  expect(pageRatio({ width: 1e8, height: 2e8 })).toBe(2)
})
