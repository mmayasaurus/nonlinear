import type { Point } from './places.ts'

/** How far the map is moved, and how close it is. As React Flow has it. */
export interface View {
  x: number
  y: number
  zoom: number
}

interface Rect extends Point {
  width: number
  height: number
}

interface Room {
  width: number
  height: number
  /** The words at the upper left lie over the map up to here. */
  note: { right: number; bottom: number }
}

/** Between a box and the edge. Below there are the words at the foot. */
const [EDGE, FOOT] = [24, 44]

/** The map moved so that this box is in sight, and no further than it has to. */
export function sightOf(view: View, box: Rect, { width, height, note }: Room): View {
  const { zoom } = view
  const [left, wide, high] = [box.x * zoom + view.x, box.width * zoom, box.height * zoom]
  const top = box.y * zoom + view.y
  const within = (at: number, from: number, to: number) => Math.max(from, Math.min(at, to))
  const x = within(left, EDGE, Math.max(EDGE, width - EDGE - wide))
  const under = x < note.right ? note.bottom + EDGE : EDGE
  const y = within(top, under, Math.max(under, height - FOOT - high))
  return { x: view.x + x - left, y: view.y + y - top, zoom }
}

/** The same picture after a box came to another place. */
export function steady(view: View, was: Point, is: Point): View {
  return { ...view, x: view.x + (was.x - is.x) * view.zoom, y: view.y + (was.y - is.y) * view.zoom }
}

/** Where a new map stands: its left edge below that of the words at the upper left, and as far up as
    there is room, also beside the words. */
export function startOf(boxes: readonly Point[], note: { left: number; right: number; bottom: number }): View {
  // The number of a step stands over its box.
  const [TOP, STEP] = [26, 11]
  const y = boxes.reduce((most, box) => Math.max(most, box.x + note.left < note.right + EDGE ? note.bottom + 16 + STEP - box.y : TOP - box.y), TOP)
  return { x: note.left, y, zoom: 1 }
}
