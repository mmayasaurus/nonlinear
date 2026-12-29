import { expect, test } from 'vitest'
import { onward, sightOf, startOf, steady, STRIP } from './sight.ts'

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

test('at the start no title is cut in two where the map ends', () => {
  const note = { left: 28, right: 358, bottom: 85 }
  // As the usual map in the smallest window: of the last row only the beginning of the title showed.
  const boxes = [{ x: 0, y: 192 }, { x: 236, y: 128 }, { x: 472, y: 0 }, { x: 0, y: 408 }]
  const { y } = startOf(boxes, note, { width: 748, height: 512 })
  expect(y).toBeGreaterThan(26)
  expect(408 + y + 34).toBeGreaterThanOrEqual(512 - STRIP)
  // Where all of it fits, or a whole title does, nothing moves.
  expect(startOf(boxes, note, { width: 748, height: 700 }).y).toBe(26)
  expect(startOf(boxes, note, { width: 748, height: 564 }).y).toBe(26)
  // One that is out of sight at the right doesn't count.
  expect(startOf([...boxes.slice(0, 3), { x: 944, y: 408 }], note, { width: 748, height: 512 }).y).toBe(26)
})

test('at the start the map uses the room beside the words, and no box lies below them', () => {
  const note = { left: 28, right: 358, bottom: 112 }
  // As in the drawing: the first two columns stand below the words, and the third one beside them.
  const boxes = [{ x: 0, y: 192 }, { x: 236, y: 128 }, { x: 472, y: 0 }]
  expect(startOf(boxes, note, room)).toEqual({ x: 28, y: 26, zoom: 1 })
  expect(startOf([...boxes, { x: 236, y: 0 }], note, room)).toEqual({ x: 28, y: 139, zoom: 1 })
  expect(startOf([], note, room)).toEqual({ x: 28, y: 26, zoom: 1 })
})

test('where the chain goes on out of sight: at the last box that is all there, or instead of the next one', () => {
  const of = (wide: number, aside: number, count = 11) => Array.from({ length: count }, (_, i) => ({ x: i * (wide + aside), y: 200 }))
  // The map itself, without the strip at the foot.
  const room = { width: 1194, height: 700 }
  // As in the drawing of the big map: the sixth would be cut off, and there is room for the words.
  expect(onward(of(176, 40), 176, { x: 28, y: 0, zoom: 1 }, room)).toEqual({ last: 5, more: 6, isInstead: true })
  // As in the one of the smallest window: only a little of the fourth would show.
  expect(onward(of(190, 46, 5), 190, { x: 28, y: 0, zoom: 1 }, { width: 748, height: 513 })).toEqual({ last: 3, more: 2, isInstead: false })
  // Moved on, it counts from there. At its end, or where nothing of it is in sight, it says nothing.
  expect(onward(of(176, 40), 176, { x: 28 - 3 * 216, y: 0, zoom: 1 }, room)).toMatchObject({ last: 8, more: 3 })
  expect(onward(of(176, 40, 5), 176, { x: 28, y: 0, zoom: 1 }, room)).toBeNull()
  expect(onward(of(176, 40), 176, { x: 28, y: 900, zoom: 1 }, room)).toBeNull()
  expect(onward([], 190, { x: 0, y: 0, zoom: 1 }, room)).toBeNull()
  // To the last pixel at the lower edge a box is all there.
  expect(onward(of(190, 46, 5), 190, { x: 28, y: 402, zoom: 1 }, { ...room, width: 748 })).toMatchObject({ last: 3 })
  expect(onward(of(190, 46, 5), 190, { x: 28, y: 403, zoom: 1 }, { ...room, width: 748 })).toBeNull()
  // The next one lies below, not to the right.
  expect(onward([{ x: 0, y: 0 }, { x: 236, y: 660 }], 190, { x: 28, y: 0, zoom: 1 }, room)).toEqual({ last: 1, more: 1, isInstead: false })
})
