import { WIDE, type Point } from './places.ts'

/** How long the head of an arrow is. */
export const HEAD = 10
/** How far a line that leads back to the left goes out to the side first. */
const OUT = 60

/** A line as SVG draws it: from the right side of one box to the left side of another, and straight
    through the columns that it passes. In a circle one line leads back to the left. */
export function pathOf(from: Point, to: Point, by: readonly Point[] = []): string {
  const isBack = to.x < from.x
  const way = isBack ? -1 : 1
  let path = `M${String(from.x)} ${String(from.y)}`
  let at = from
  /** `out` and `into`: to which side it leaves the last point, and from which it comes to the next. */
  const curve = (next: Point, out: number, into: number) => {
    const bend = isBack ? OUT : Math.max(0, next.x - at.x) / 2
    path += `C${String(at.x + out * bend)} ${String(at.y)} ${String(next.x - into * bend)} ${String(next.y)} ${String(next.x)} ${String(next.y)}`
    at = next
  }
  by.forEach(({ x, y }, i) => {
    curve({ x: x - (way * WIDE) / 2, y }, i === 0 ? 1 : way, way)
    at = { x: x + (way * WIDE) / 2, y }
    path += `H${String(at.x)}`
  })
  curve({ x: to.x - HEAD, y: to.y }, by.length === 0 ? 1 : way, 1)
  return path
}
