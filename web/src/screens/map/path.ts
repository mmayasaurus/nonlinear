import { BELOW, HIGH, type Point } from './places.ts'

/** How long the head of an arrow is. */
export const HEAD = 10
/** How far a line that leads back to the left goes out to the side first. */
const OUT = 34
/** Halfway into the gap over a box. */
const OVER = HIGH / 2 + BELOW / 2

/** A line as SVG draws it: from the right side of one box to the left side of another, and straight
    through the columns that it passes. In a circle one line leads back to the left: it goes over
    the two boxes, because behind them nobody would see it. `wide` is how wide a box is. */
export function pathOf(from: Point, to: Point, wide: number, by: readonly Point[] = []): string {
  const end = { x: to.x - HEAD, y: to.y }
  const said = ({ x, y }: Point) => `${String(x)} ${String(y)}`
  /** From where to where, and to which side it bends there: 1 is to the right. */
  const curve = (a: Point, b: Point, out: number, into: number, bend: number) =>
    `C${said({ x: a.x + out * bend, y: a.y })} ${said({ x: b.x - into * bend, y: b.y })} ${said(b)}`
  if (to.x >= from.x) {
    let path = `M${said(from)}`
    let at = from
    for (const { x, y } of by) {
      const next = { x: x - wide / 2, y }
      path += `${curve(at, next, 1, 1, (next.x - at.x) / 2)}H${String(x + wide / 2)}`
      at = { x: x + wide / 2, y }
    }
    return path + curve(at, end, 1, 1, Math.max(0, end.x - at.x) / 2)
  }
  // Out to the right and over its own box, through the columns between, over the other box, down.
  const over = { x: from.x, y: from.y - OVER }
  let at = { x: Math.max(from.x - wide, to.x + wide), y: over.y }
  let path = `M${said(from)}${curve(from, over, 1, -1, OUT)}H${String(at.x)}`
  for (const { x, y } of [...by, { x: to.x + wide / 2, y: to.y - OVER }]) {
    const next = { x: x + wide / 2, y }
    path += `${curve(at, next, -1, -1, Math.max(0, at.x - next.x) / 2)}H${String(x - wide / 2)}`
    at = { x: x - wide / 2, y }
  }
  return path + curve(at, end, -1, 1, OUT)
}
