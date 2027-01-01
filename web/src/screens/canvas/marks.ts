import type { Area } from '../../wire/Area.ts'
import type { CanvasMark } from '../../wire/CanvasMark.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { On } from '../../wire/On.ts'
import { lower, titledPart } from './called.ts'
import { kindOf, nameOf, titled } from './said.ts'
import type { Shape } from './sync.ts'

// Where a note is: a spot, an area, a loop or some strokes, and which things it lies on.

/** A note about all of the canvas has no spot on it. */
export const isWhole = (mark: CanvasMark): mark is 'whole' => mark === 'whole'

export function areaOf(mark: CanvasMark): Area {
  if (isWhole(mark)) return { x: 0, y: 0, w: 0, h: 0 }
  if ('point' in mark) return { ...mark.point, w: 0, h: 0 }
  if ('box' in mark) return mark.box
  const all = 'loop' in mark ? mark.loop : mark.strokes.flat()
  return around(all.map(([x, y]) => ({ x, y, w: 0, h: 0 })))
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

/** An area that turns with a shape, or with -1 back to where it would be if the shape stood
    straight. It stays upright itself, only its middle moves. The server reckons the same. */
const turned = (area: Area, shape: Shape, by: 1 | -1): Area => {
  const angle = by * number(shape['angle'])
  if (angle === 0) return area
  const at = placeOf(shape)
  const [cx, cy] = [at.x + at.w / 2, at.y + at.h / 2]
  const [dx, dy] = [area.x + area.w / 2 - cx, area.y + area.h / 2 - cy]
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return { ...area, x: cx + dx * cos - dy * sin - area.w / 2, y: cy + dx * sin + dy * cos - area.h / 2 }
}

export const within = (area: Area, of: Area): Area | null => {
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
    if (shape.isDeleted || !thing || (shape['containerId'] ?? null) !== null) return []
    const at = placeOf(shape)
    // A long stroke can fit a turned shape even when its upright box doesn't.
    if (number(shape['angle']) !== 0 && !isWhole(mark) && 'strokes' in mark) {
      const reach = Math.hypot(at.w, at.h)
      if (Math.abs(2 * (area.x - at.x) + area.w - at.w) > reach + area.w || Math.abs(2 * (area.y - at.y) + area.h - at.h) > reach + area.h) return []
      return [{ thing, at, area: around(mark.strokes.flat().map(([x, y]) => turned({ x, y, w: 0, h: 0 }, shape, -1))) }]
    }
    return [{ thing, at, area: turned(area, shape, -1) }]
  })
  const under = all.filter((one) => holds(one.at, one.area)).sort((one, other) => one.at.w * one.at.h - other.at.w * other.at.h)
  const those = under[0] ? [under[0]] : all.filter((one) => covered(one.at, one.area) > 0.5).slice(0, MOST)
  return those.flatMap(({ thing, at, area }) => {
    const its = within(area, at)
    return its ? [{ thing: thing.n, within: its }] : []
  })
}

type Strokes = readonly (readonly (readonly [number, number])[])[]
/** Strokes are kept as shares of what they were drawn over, so they go wherever that goes. */
export const strokesOver = (strokes: Strokes, { x, y, w, h }: Area, shape: Shape) => strokes.map((one) => one.map(([px, py]): [number, number] => {
  const point = turned({ x: px, y: py, w: 0, h: 0 }, shape, -1)
  return [w === 0 ? 0 : (point.x - x) / w, h === 0 ? 0 : (point.y - y) / h]
}))
const strokesAt = (strokes: Strokes, { x, y, w, h }: Area, shape: Shape) => strokes.map((one) => one.map(([px, py]): [number, number] => {
  const point = turned({ x: x + px * w, y: y + py * h, w: 0, h: 0 }, shape, 1)
  return [point.x, point.y]
}))

type Anchor = { area: Area; shape: Shape } | null

/** Free strokes use canvas coordinates. Between two anchors
    the same shares keep the drawing in the same place on its new subject. */
export function storedMark(mark: CanvasMark, to: Anchor, from: Anchor = null): CanvasMark {
  if (isWhole(mark) || !('strokes' in mark)) return mark
  if (from) return to ? mark : { strokes: strokesAt(mark.strokes, from.area, from.shape) }
  return to ? { strokes: strokesOver(mark.strokes, to.area, to.shape) } : mark
}

/** Where a note stands now. It goes with its things while they are being moved, before the server
    knows. Without any it stays where it was put. `partOn`: where a part of a screen is by now, in the pixels
    of that screen. */
export function markNow({ pin, found }: CanvasNote, shapes: ReadonlyMap<number, Shape>, partOn: (thing: number, path: string, name: string | null, html?: number) => Area | null = () => null): CanvasMark {
  return markAt(pin.canvas.spot, shapes, partOn, found)
}

export function markAt({ mark, on }: { mark: CanvasMark; on: On[] }, shapes: ReadonlyMap<number, Shape>, partOn: (thing: number, path: string, name: string | null, html?: number) => Area | null, found: CanvasNote['found'] = 'sure'): CanvasMark {
  if (isWhole(mark)) return mark
  const places = on.map(({ thing, within: its, part, html }) => {
    const shape = shapes.get(thing)
    if (!shape || shape.isDeleted) return null
    const at = placeOf(shape)
    if (!part) return { shape, at, its }
    const now = found === 'lost' ? part.at : partOn(thing, part.path, part.name, html) ?? part.at
    return { shape, at: { x: at.x + now.x, y: at.y + now.y, w: now.w, h: now.h }, its }
  })
  if ('strokes' in mark) {
    const [first] = places
    if (first) return { strokes: strokesAt(mark.strokes, first.at, first.shape) }
    // Without its thing the server says where they were. Until it knows, they are nowhere.
    return on.length === 0 || found === 'lost' ? mark : 'whole'
  }
  if (places.length === 0 || places.includes(null)) return mark
  const parts = places.filter((one) => one !== null).map(({ shape, at, its }) => turned({ x: at.x + at.w * its.x, y: at.y + at.h * its.y, w: at.w * its.w, h: at.h * its.h }, shape, 1))
  const now = around(parts)
  if ('point' in mark) return { point: { x: now.x, y: now.y } }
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
  if (thing && first.preview) {
    const part = first.part ? lower(titledPart(first.part)) + ' in ' : ''
    return `on ${part}${nameOf(thing).name} · ${String(first.preview.width)} px · version ${String(first.preview.version)}`
  }
  if (thing && first.part) return `on ${lower(titledPart(first.part))}`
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
  if ('strokes' in mark) return mark.strokes.filter((one) => one.length > 0).map((one) => `M${one.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`).join('')
  return `M${mark.loop.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}z`
}

/** One part that can be pointed at: a thing, with where it is and what it is called. */
export interface PartAt {
  id: string
  area: Area
  name: string
  /** The path of the part, if it is one of a screen that is HTML. */
  path?: string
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

/** The mark that somebody has drawn, as the draft keeps it. */
export interface NotePlace { mark: CanvasMark; on: On[]; change: boolean; who: string | null; marks?: string[] }
export function readPlace(text: string | undefined): NotePlace | null {
  if (text === undefined || text === '') return null
  try {
    const value = JSON.parse(text) as CanvasMark | NotePlace
    const place = typeof value === 'object' && 'mark' in value
      ? value
      : { mark: value, on: [], change: false, who: null }
    const mark: unknown = place.mark
    if (!Array.isArray(place.on) || (mark !== 'whole' && (typeof mark !== 'object' || !mark ||
      !('point' in mark || 'box' in mark || 'loop' in mark || 'strokes' in mark)))) return null
    return place
  } catch {
    return null
  }
}
