import { HIGH, type Point } from './places.ts'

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

/** So high is the strip for the words at the foot. The map ends above it, as map.css has it. */
export const STRIP = 38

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

/** Where the title of a box begins and ends, from the top of it. */
const TITLE = [34, 86] as const

/** Where a new map stands: its left edge below that of the words at the upper left, and as far up as
    there is room, also beside the words. If its lower edge would cut a title in two, it stands a
    little lower, so that this title is out of sight. */
export function startOf(boxes: readonly Point[], note: { left: number; right: number; bottom: number }, { width, height }: { width: number; height: number }): View {
  // The number of a step stands over its box.
  const [TOP, STEP] = [26, 11]
  const y = boxes.reduce((most, box) => Math.max(most, box.x + note.left < note.right + EDGE ? note.bottom + 16 + STEP - box.y : TOP - box.y), TOP)
  const tops = boxes.filter((box) => box.x + note.left < width).map((box) => box.y)
  /** How much further down the title has to go that is cut the lowest. */
  const cut = (at: number) => Math.max(0, ...tops.map((top) => height - STRIP - top - at).filter((seen) => seen > TITLE[0] && seen < TITLE[1]).map((seen) => seen - TITLE[0]))
  // That can cut the title of another one. If there is no end to it, it stays where it was.
  let low = y
  for (let tries = 0; tries < 4 && cut(low) > 0; tries++) low += cut(low)
  return { x: note.left, y: cut(low) > 0 ? y : low, zoom: 1 }
}

/** What "6 more" needs beside the last box, and as much again to the edge as the map has elsewhere. */
const ROOM = 67 + 18

/** Where a chain goes on out of sight: `last` is its last step that is all there, from 1, and `more`
    how many come after it. The room is that of the map itself, without the strip at the foot, as
    React Flow measures it. If the next one would be cut off at the right, and enough of it shows,
    the words stand there instead of it. Else they hang on the last one. */
export interface Onward {
  last: number
  more: number
  isInstead: boolean
}
export function onward(chain: readonly Point[], wide: number, { x, y, zoom }: View, { width, height }: { width: number; height: number }): Onward | null {
  const leftOf = (box: Point) => box.x * zoom + x
  const isHigh = (box: Point) => box.y * zoom + y >= 0 && (box.y + HIGH) * zoom + y <= height
  const last = chain.findLastIndex((box) => leftOf(box) >= 0 && leftOf(box) + wide * zoom <= width && isHigh(box)) + 1
  const next = chain[last]
  if (last === 0 || !next) return null
  const isInstead = isHigh(next) && leftOf(next) + wide * zoom > width && leftOf(next) + ROOM * zoom <= width
  return { last, more: chain.length - last, isInstead }
}
