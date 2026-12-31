import type { Area } from '../../wire/Area.ts'
import type { CanvasMark } from '../../wire/CanvasMark.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import type { On } from '../../wire/On.ts'
import { kindOf, nameOf, titled } from './said.ts'
import type { Shape } from './sync.ts'

// Where a note is: a spot, an area or a loop, and which things it lies on.

/** A note about all of the canvas has no spot on it. */
export const isWhole = (mark: CanvasMark): mark is 'whole' => mark === 'whole'

export function areaOf(mark: CanvasMark): Area {
  if (isWhole(mark)) return { x: 0, y: 0, w: 0, h: 0 }
  if ('point' in mark) return { ...mark.point, w: 0, h: 0 }
  if ('box' in mark) return mark.box
  const [xs, ys] = [mark.loop.map(([x]) => x), mark.loop.map(([, y]) => y)]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** What lies around all of them. Not with `Math.min(...all)`: that breaks with very many. */
export function around(all: readonly Area[]): Area {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { x, y, w, h } of all) {
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x + w)
    bottom = Math.max(bottom, y + h)
  }
  return { x: left, y: top, w: right - left, h: bottom - top }
}

const number = (one: unknown) => (typeof one === 'number' ? one : 0)
/** Where a shape is, exactly as the server reckons it when a thing has moved. */
export const placeOf = (shape: Shape): Area => ({ x: number(shape['x']), y: number(shape['y']), w: number(shape['width']), h: number(shape['height']) })

const within = (area: Area, of: Area): Area | null => {
  const share = (at: number, from: number, size: number) => (size === 0 ? 0 : (at - from) / size)
  const [x, y] = [share(area.x, of.x, of.w), share(area.y, of.y, of.h)]
  const [w, h] = [of.w === 0 ? 0 : area.w / of.w, of.h === 0 ? 0 : area.h / of.h]
  const [left, top] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]
  const [wide, high] = [Math.min(1, Math.max(0, x + w)) - left, Math.min(1, Math.max(0, y + h)) - top]
  return wide < 0 || high < 0 ? null : { x: left, y: top, w: wide, h: high }
}
const holds = (one: Area, other: Area) => other.x >= one.x && other.y >= one.y && other.x + other.w <= one.x + one.w && other.y + other.h <= one.y + one.h
const covered = (one: Area, by: Area) => {
  const w = Math.min(one.x + one.w, by.x + by.w) - Math.max(one.x, by.x)
  const h = Math.min(one.y + one.h, by.y + by.h) - Math.max(one.y, by.y)
  return w <= 0 || h <= 0 || one.w * one.h === 0 ? 0 : (w * h) / (one.w * one.h)
}
/** The server takes no more. */
const MOST = 8

/** Which things a mark lies on: the smallest one that holds all of it, else those that it covers by more
    than half. `saved`: only a thing that the server has can be named. */
export function liesOn(mark: CanvasMark, shapes: readonly Shape[], things: ReadonlyMap<string, CanvasThing>): On[] {
  const area = areaOf(mark)
  const all = shapes.flatMap((shape) => {
    const thing = things.get(shape.id)
    // The words in a box aren't what somebody points at, but the box.
    return shape.isDeleted || !thing || (shape['containerId'] ?? null) !== null ? [] : [{ thing, at: placeOf(shape) }]
  })
  const under = all.filter(({ at }) => holds(at, area)).sort((one, other) => one.at.w * one.at.h - other.at.w * other.at.h)
  const those = under[0] ? [under[0]] : all.filter(({ at }) => covered(at, area) > 0.5).slice(0, MOST)
  return those.flatMap(({ thing, at }) => {
    const its = within(area, at)
    return its ? [{ thing: thing.n, within: its }] : []
  })
}

/** Where a note stands now. It goes with its things while they are being moved, before the server
    knows. Without any it stays where it was put. */
export function markNow({ pin }: NoteView, shapes: ReadonlyMap<number, Shape>): CanvasMark {
  const { mark, on } = pin.canvas.spot
  if (isWhole(mark)) return mark
  const places = on.map((one) => {
    const shape = shapes.get(one.thing)
    return shape && !shape.isDeleted ? { at: placeOf(shape), its: one.within } : null
  })
  if (places.length === 0 || places.includes(null)) return mark
  const parts = places.filter((one) => one !== null).map(({ at, its }) => ({ x: at.x + at.w * its.x, y: at.y + at.h * its.y, w: at.w * its.w, h: at.h * its.h }))
  const [x, y] = [Math.min(...parts.map((one) => one.x)), Math.min(...parts.map((one) => one.y))]
  const now = { x, y, w: Math.max(...parts.map((one) => one.x + one.w)) - x, h: Math.max(...parts.map((one) => one.y + one.h)) - y }
  if ('point' in mark) return { point: { x, y } }
  if ('box' in mark) return { box: now }
  const was = areaOf(mark)
  const on1 = (at: number, from: number, size: number, to: number, wide: number) => (size === 0 ? to : to + ((at - from) / size) * wide)
  return { loop: mark.loop.map(([px, py]) => [on1(px, was.x, was.w, now.x, now.w), on1(py, was.y, was.h, now.y, now.h)]) }
}

/** "on “Answers”", "on 3 things", "on an area". */
export function whereIs(mark: CanvasMark, on: readonly On[], things: readonly CanvasThing[]): string {
  if (isWhole(mark)) return 'on the whole canvas'
  const [first] = on
  if (first && on.length > 1) return `on ${String(on.length)} things`
  const thing = first && things.find(({ n }) => n === first.thing)
  if (thing) {
    const { name, isNamed } = nameOf(thing)
    if (isNamed) return `on ${name}`
    const kind = kindOf(thing)
    return `on ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}`
  }
  return 'point' in mark ? 'on a spot' : 'on an area'
}

/** As an SVG path. */
export function pathOf(mark: CanvasMark): string {
  if (isWhole(mark) || 'point' in mark) return ''
  if ('box' in mark) {
    const { x, y, w, h } = mark.box
    return `M${String(x)} ${String(y)}h${String(w)}v${String(h)}h${String(-w)}z`
  }
  return `M${mark.loop.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}z`
}

/** One part that can be pointed at: a thing, with where it is and what it is called. */
export interface PartAt {
  id: string
  area: Area
  name: string
}
/** The smallest thing at a spot, so what is on a screen comes before the screen. `inside`: the words in
    the boxes, as in `insideOf`. */
export function partAt({ x, y }: { x: number; y: number }, shapes: readonly Shape[], things: ReadonlyMap<string, CanvasThing>, inside: ReadonlyMap<string, string>): PartAt | null {
  const [on] = liesOn({ point: { x, y } }, shapes, things)
  return on ? partOf([...things.values()].find(({ n }) => n === on.thing), shapes, inside) : null
}
export function partOf(thing: CanvasThing | undefined, shapes: readonly Shape[], inside: ReadonlyMap<string, string>): PartAt | null {
  const shape = thing && shapes.find(({ id }) => id === thing.id)
  return shape && !shape.isDeleted ? { id: thing.id, area: placeOf(shape), name: titled(thing, inside.get(thing.id)) } : null
}

/** A drag around something: a box if the hand went straight to the other corner, and a loop if it
    went around and came back. */
export function dragged(way: readonly (readonly [number, number])[]): CanvasMark | null {
  const [first, last] = [way[0], way.at(-1)]
  if (!first || !last) return null
  const far = way.reduce((sum, [x, y], i) => {
    const [px, py] = way[i - 1] ?? [x, y]
    return sum + Math.hypot(x - px, y - py)
  }, 0)
  if (far > 1.8 * Math.hypot(last[0] - first[0], last[1] - first[1])) return { loop: way.map(([x, y]) => [x, y]) }
  return { box: { x: Math.min(first[0], last[0]), y: Math.min(first[1], last[1]), w: Math.abs(last[0] - first[0]), h: Math.abs(last[1] - first[1]) } }
}
