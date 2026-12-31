import { expect, test } from 'vitest'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import { liesOn, markNow } from './marks.ts'
import type { Shape } from './sync.ts'

test('a note on a turned shape lies on what is seen, and turns with it', () => {
  const shape = (angle: number) => ({ id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 20, angle }) as unknown as Shape
  const things = new Map([['a', { n: 1, id: 'a' } as CanvasThing]])
  const [up, flat] = [shape(Math.PI / 2), shape(0)]
  // Turned by a quarter it stands from -40 to 60, around 50.
  const mark = { point: { x: 50, y: 55 } }
  const on = liesOn(mark, [up], things)
  expect(on).toHaveLength(1)
  expect(liesOn({ point: { x: 95, y: 10 } }, [up], things)).toEqual([])
  const note = { pin: { canvas: { spot: { mark, on } } } } as unknown as NoteView
  const at = (now: Shape) => {
    const place = markNow(note, new Map([[1, now]]))
    return typeof place === 'object' && 'point' in place ? [place.point.x, place.point.y].map((one) => Math.round(one * 1000) / 1000) : place
  }
  expect(at(up)).toEqual([50, 55])
  expect(at(flat)).toEqual([95, 10])
})
