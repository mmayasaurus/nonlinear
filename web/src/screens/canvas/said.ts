import type { CanvasNote } from '../../parts/notes/said.ts'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasStep } from '../../wire/CanvasStep.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { counted } from '../said/said.ts'

// What a thing on a canvas is called, and what a change of the owner's is called in the list of changes.

const kinds: Record<string, string> = {
  rectangle: 'box', ellipse: 'circle', diamond: 'diamond', text: 'text', line: 'line', arrow: 'arrow', frame: 'screen', freedraw: 'drawing', image: 'picture',
}
const drew: Record<string, string> = {
  rectangle: 'Drew a box', ellipse: 'Drew a circle', diamond: 'Drew a diamond', text: 'Added text', line: 'Drew a line', arrow: 'Drew an arrow', frame: 'Added a screen', freedraw: 'Drew by hand', image: 'Added a picture',
}

/** With this note somebody asked for screens: both came in one change, which can’t be undone for that reason. */
export const askedFor = ({ at, pin: { canvas: { spot } } }: CanvasNote, changes: readonly CanvasChange[]) =>
  spot.on.length > 0 && changes.some(({ n, stays, at: then, things }) => stays && n === spot.change && then === at && spot.on.every(({ thing }) => things.includes(thing)))

const bodyOf = ({ body }: CanvasThing) => (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {})
/** The order they lie in. What an agent wrote has no place of its own there, so it lies on top of
    everything that is older. */
export function inLayers<T>(all: readonly T[], indexOf: (one: T) => unknown): T[] {
  return all.map((one, i) => ({ one, i, index: indexOf(one) })).sort((a, b) => {
    if (a.index === b.index || typeof a.index !== 'string' || typeof b.index !== 'string') return a.i - b.i
    return a.index < b.index ? -1 : 1
  }).map(({ one }) => one)
}
/** Where a shape lies among the others. */
export const layerOf = (thing: CanvasThing): unknown => { const body = bodyOf(thing); return 'index' in body ? body.index : undefined }
/** Half a letter at the cut would make the server refuse the whole request. */
export const beginningOf = (text: string, most: number) => text.slice(0, most).replace(/[\ud800-\udbff]$/, '')
const cut = (text: string, most = 60) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${beginningOf(line, most - 1).trimEnd()}…` : line
}

export const textIn = (label: unknown): { text: string } | undefined => {
  if (typeof label === 'string') return { text: label }
  return typeof label === 'object' && label !== null && 'text' in label && typeof label.text === 'string' ? { ...label, text: label.text } : undefined
}
/** An agent's label replaces the separate text inside a box only until somebody edits that text. */
export function labelIn(thing: CanvasThing, words?: CanvasThing) {
  if (words && words.change > thing.change) return undefined
  const { text, label } = bodyOf(thing)
  return textIn(label) ?? (typeof text === 'string' && !thing.whole ? { text } : undefined)
}
/** What it says: its own words, or those that an agent wrote into it. */
export function wordsOf(thing: CanvasThing): string {
  const { text, label, type } = bodyOf(thing)
  const words = type === 'text' ? text : textIn(label)?.text ?? text
  return typeof words === 'string' && words.trim() !== '' ? words : ''
}
export const typeOf = (thing: CanvasThing): string => {
  const { type } = bodyOf(thing)
  return typeof type === 'string' ? type : ''
}
export const kindOf = (thing: CanvasThing): string => kinds[typeOf(thing)] ?? 'shape'

/** Its name, else what it says, else what it is. `inside`: the words of a box that are a thing of their own. */
export function nameOf(thing: CanvasThing, inside?: string, quote = true): { name: string; isNamed: boolean } {
  if (thing.name.trim() !== '') return { name: cut(thing.name), isNamed: true }
  const words = inside ?? wordsOf(thing)
  if (words.trim() !== '') return { name: quote ? `“${cut(words)}”` : cut(words), isNamed: true }
  const kind = kindOf(thing)
  return { name: `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${String(thing.n)}`, isNamed: false }
}

/** The words of each box, by the box: they are a thing of their own, or were written with it. */
export function insideOf(things: readonly CanvasThing[]): Map<string, string> {
  const boxes = new Map(things.map((thing) => [thing.id, thing]))
  const inside = new Map<string, string>()
  for (const thing of things) {
    const id = boxOf(thing)
    const box = id === undefined ? undefined : boxes.get(id)
    if (box) inside.set(box.id, labelIn(box, thing)?.text ?? wordsOf(thing))
  }
  return inside
}
/** The box that these words stand in. */
export function boxOf(thing: CanvasThing): string | undefined {
  const { containerId } = bodyOf(thing)
  return typeof containerId === 'string' ? containerId : undefined
}
/** What it is and what it is called: "Box “yes”", or only "Drawing 4". */
export function titled(thing: CanvasThing, inside?: string): string {
  const { name, isNamed } = nameOf(thing, inside)
  const kind = kindOf(thing)
  return isNamed && kind !== 'text' ? `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${name}` : name
}

const number = (one: unknown) => (typeof one === 'number' ? one : 0)
/** Which screen each thing is a part of. Excalidraw notes that for what is drawn by hand. What an
    agent drew is a part of a screen if all of it lies on that. */
export function screensOf(things: readonly CanvasThing[]): Map<string, string> {
  const placeIn = (thing: CanvasThing) => {
    const { x, y, width, height } = bodyOf(thing)
    return { x: number(x), y: number(y), w: number(width), h: number(height) }
  }
  const screens = things.filter((thing) => typeOf(thing) === 'frame').map((thing) => ({ id: thing.id, at: placeIn(thing) }))
  const found = new Map<string, string>()
  if (screens.length === 0) return found
  for (const thing of things) {
    if (typeOf(thing) === 'frame') continue
    const { frameId } = bodyOf(thing)
    const its = placeIn(thing)
    const on = screens.find(({ id }) => id === frameId)
      ?? screens.find(({ at }) => its.x >= at.x && its.y >= at.y && its.x + its.w <= at.x + at.w && its.y + its.h <= at.y + at.h)
    if (on) found.set(thing.id, on.id)
  }
  return found
}

/** One thing by its number, with what lies on it: what a link to a screen shows. */
export function onlyThis(things: readonly CanvasThing[], n: number): readonly CanvasThing[] {
  const one = things.find((thing) => thing.n === n)
  if (!one) return []
  const on = screensOf(things)
  const its = new Set([one.id, ...things.flatMap(({ id }) => (on.get(id) === one.id ? [id] : []))])
  return things.filter((thing) => its.has(thing.id) || its.has(boxOf(thing) ?? ''))
}

/** One sentence for one save. */
export function saidOf(steps: readonly CanvasStep[], thing: (id: string) => CanvasThing | undefined): string {
  const [first] = steps
  if (!first) return ''
  if (steps.every((step) => 'remove' in step)) return `Deleted ${counted(steps.length, 'thing')}`
  if ('change' in first) return 'Renamed something'
  const whole = steps.flatMap((step) => ('whole' in step ? [step.whole as { id: string; type: string; text?: string; containerId?: string | null }] : []))
  const added = whole.filter(({ id }) => !thing(id))
  // The words in a box that was just drawn belong to it.
  const ids = new Set(added.map(({ id }) => id))
  const alone = added.filter(({ containerId }) => containerId === undefined || containerId === null || !ids.has(containerId))
  const [one] = alone
  if (one && alone.length === 1) return one.type === 'text' && one.text ? `Wrote “${cut(one.text)}”` : (drew[one.type] ?? 'Drew something')
  if (alone.length > 1) return `Added ${counted(alone.length, 'thing')}`
  const [only] = whole
  const its = only?.type === 'image' && whole.length === 1 ? thing(only.id) : undefined
  if (its && bodyOf(its)['fileId'] !== (only as { fileId?: string } | undefined)?.fileId) return 'Touched up a picture'
  const named = (custom: unknown) => JSON.stringify((custom as { versions?: unknown } | undefined)?.versions)
  const same = only && whole.length === 1 ? thing(only.id) : undefined
  if (same && named(bodyOf(same)['customData']) !== named((only as { customData?: unknown } | undefined)?.customData)) return 'Changed the name or star of a version'
  const words = whole.find(({ type }) => type === 'text')
  const before = words && thing(words.id)
  if (words?.text && before && wordsOf(before) !== words.text) return `Changed text to “${cut(words.text)}”`
  return `Changed ${counted(whole.length, 'thing')}`
}
