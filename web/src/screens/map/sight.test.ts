import { expect, test } from 'vitest'
import { startOf, steady, sightOf } from './sight.ts'

const room = { width: 1_000, height: 700, note: { right: 360, bottom: 150 } }
const box = (x: number, y: number) => ({ x, y, width: 190, height: 98 })

test('a box in sight moves nothing, and one that isn’t comes in by the shortest way', () => {
  const here = { x: 0, y: 0, zoom: 1 }
  expect(sightOf(here, box(400, 300), room)).toEqual(here)
  expect(sightOf(here, box(900, 300), room)).toEqual({ x: 1_000 - 24 - 1_090, y: 0, zoom: 1 })
  expect(sightOf(here, box(-50, 300), room)).toEqual({ x: 74, y: 0, zoom: 1 })
  expect(sightOf(here, box(400, 5_000), room)).toEqual({ x: 0, y: 700 - 44 - 5_098, zoom: 1 })
})

test('it doesn’t come to lie under the words at the top', () => {
  expect(sightOf({ x: 0, y: 0, zoom: 1 }, box(100, 60), room)).toEqual({ x: 0, y: 114, zoom: 1 })
  expect(sightOf({ x: 0, y: 0, zoom: 1 }, box(400, 60), room)).toEqual({ x: 0, y: 0, zoom: 1 })
})

test('it goes by how close one is', () => {
  expect(sightOf({ x: 10, y: 20, zoom: 0.5 }, box(3_000, 1_000), room)).toEqual({ x: 1_000 - 24 - 1_595, y: 20, zoom: 0.5 })
})

test('after a new map the box that one looks at is where it was', () => {
  expect(steady({ x: 5, y: 5, zoom: 2 }, { x: 100, y: 100 }, { x: 130, y: 90 })).toEqual({ x: -55, y: 25, zoom: 2 })
})

test('at the start the map uses the room beside the words, and no box lies below them', () => {
  const note = { left: 28, right: 358, bottom: 112 }
  // As in the drawing: the first two columns stand below the words, and the third one beside them.
  const boxes = [{ x: 0, y: 192 }, { x: 236, y: 128 }, { x: 472, y: 0 }]
  expect(startOf(boxes, note)).toEqual({ x: 28, y: 26, zoom: 1 })
  expect(startOf([...boxes, { x: 236, y: 0 }], note)).toEqual({ x: 28, y: 139, zoom: 1 })
  expect(startOf([], note)).toEqual({ x: 28, y: 26, zoom: 1 })
})
