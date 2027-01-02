import type { Area } from '../../wire/Area.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import { lower, titledPart } from './called.ts'
import { areaOfPart, elementOf, partAround } from './frames.ts'
import { beginningOf, boxOf, insideOf, titled, typeOf, wordsOf } from './said.ts'

// What is different between two screens, or between two states of a canvas, in plain words. Which part is
// which comes from the core (`ScreenView.beside`). How it looks is measured here, because only a window knows.

/** A page that stands in its frame, with what the server said of it. */
export interface Page {
  doc: Document
  view: ScreenView
}
export interface Difference {
  id: string
  says: string
  /** Where it is, as a path. An empty one is all of the screen, and `null` is nowhere. */
  before: string | null
  after: string | null
}

const cut = (text: string) => (text.length > 60 ? `${beginningOf(text, 59).trimEnd()}…` : text)
const tidy = (text: string) => text.replace(/\s+/gu, ' ').trim()
/** The words that are its own, and not those of a part inside. */
const wordsOn = (one: Element): string => {
  const own = tidy([...one.childNodes].filter((node) => node.nodeType === 3).map((node) => node.nodeValue ?? '').join(' '))
  return own || tidy(one.getAttribute('placeholder') ?? one.getAttribute('value') ?? one.getAttribute('alt') ?? '')
}
const isInside = (path: string, all: ReadonlySet<string>) => {
  for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1)) if (all.has(path.slice(0, at))) return true
  return false
}
/** In pixels. Less than this nobody sees, and another font alone can do it. */
const SEEN = 2

type Style = CSSStyleDeclaration
/** What a part passes on to those inside it. Said once, at the outermost. */
const inherited = [
  ['color', (): string => 'a new text color'],
  ['fontSize', (from, to) => (Number.parseFloat(to) > Number.parseFloat(from) ? 'bigger text' : 'smaller text')],
  ['fontWeight', (from, to) => (Number(to) > Number(from) ? 'bolder text' : 'lighter text')],
  ['fontFamily', () => 'a new font'],
] as const satisfies readonly (readonly [keyof Style, (from: string, to: string) => string])[]

function looks(from: Style, to: Style): string[] {
  const all: string[] = []
  if (from.backgroundColor !== to.backgroundColor || from.backgroundImage !== to.backgroundImage) all.push('a new background')
  const [was, now] = [Number.parseFloat(from.borderTopLeftRadius), Number.parseFloat(to.borderTopLeftRadius)]
  if (was !== now) all.push(now > was ? 'rounder corners' : 'sharper corners')
  const edge = (style: Style) => `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopWidth === '0px' ? '' : style.borderTopColor}`
  if (edge(from) !== edge(to)) all.push('a new border')
  if (from.boxShadow !== to.boxShadow) all.push('a new shadow')
  return all
}

/** Those that kept their order among each other. Whoever isn't in there has moved. */
function inOrder(all: readonly number[]): Set<number> {
  const [length, before] = [all.map(() => 1), all.map(() => -1)]
  let best = -1
  for (let i = 0; i < all.length; i++) {
    for (let j = 0; j < i; j++) if ((all[j] ?? 0) < (all[i] ?? 0) && (length[j] ?? 0) + 1 > (length[i] ?? 0)) { length[i] = (length[j] ?? 0) + 1; before[i] = j }
    if (best < 0 || (length[i] ?? 0) > (length[best] ?? 0)) best = i
  }
  const kept = new Set<number>()
  for (let i = best; i >= 0; i = before[i] ?? -1) kept.add(i)
  return kept
}

export function screenDifferences(before: Page, after: Page): Difference[] {
  const old = new Map(before.view.parts.map((part) => [part.path, part]))
  const now = new Map(after.view.parts.map((part) => [part.path, part]))
  const pairs = after.view.parts.flatMap((part, i) => {
    const path = after.view.beside?.[i]
    const was = path === undefined || path === null ? undefined : old.get(path)
    return was ? [{ was, part }] : []
  })
  const wasOf = new Map(pairs.map(({ was, part }) => [part.path, was.path]))
  const found = new Set(wasOf.values())
  const styleOf = ({ doc }: Page, path: string) => {
    const element = elementOf(doc, path)
    return element && doc.defaultView ? doc.defaultView.getComputedStyle(element) : null
  }
  const passedOn = (from: Style | null, to: Style | null) => inherited.map(([key]) => (from && to ? `${from[key]}|${to[key]}` : ''))

  const all: Difference[] = []
  const add = (says: string, from: string | null, to: string | null) => { all.push({ id: `${from ?? '-'} ${to ?? '-'}`, says, before: from, after: to }) }
  const [ground, body] = [styleOf(before, ''), styleOf(after, '')]
  const around = passedOn(ground, body)
  if (ground && body) {
    const its = [...looks(ground, body), ...inherited.flatMap(([key, say]) => (ground[key] === body[key] ? [] : [say(ground[key], body[key])]))]
    if (its.length > 0) add(`The whole screen has ${its.join(', ')}.`, '', '')
  }

  const order = inOrder(pairs.map(({ was }) => before.view.parts.indexOf(was)))
  const moved = new Set(pairs.flatMap(({ part }, i) => (order.has(i) ? [] : [part.path])))
  const isShown = (page: Page, path: string) => areaOfPart(page.doc, path) !== null
  const added = new Set(after.view.parts.flatMap(({ path }) => (wasOf.has(path) || !isShown(after, path) ? [] : [path])))
  const gone = new Set(before.view.parts.flatMap(({ path }) => (found.has(path) || !isShown(before, path) ? [] : [path])))

  const details = new Map<string, { was: ScreenPart; list: string[]; words: readonly [string, string] | null; sizes: string[] }>()
  const isSameWidth = before.doc.documentElement.clientWidth === after.doc.documentElement.clientWidth
  const pairOf = new Map(pairs.map((pair) => [pair.part.path, pair]))
  for (const { was, part } of pairs) {
    const [from, to] = [elementOf(before.doc, was.path), elementOf(after.doc, part.path)]
    const [style, next] = [styleOf(before, was.path), styleOf(after, part.path)]
    if (!from || !to || !style || !next) continue
    const [place, there] = [areaOfPart(before.doc, was.path), areaOfPart(after.doc, part.path)]
    if (!place && !there) continue
    if (!place || !there) {
      details.set(part.path, { was, list: [there ? 'shows now' : 'hidden now'], words: null, sizes: [] })
      continue
    }
    const outer = partAround(now, part.path)
    const outerPair = outer && pairOf.get(outer.path)
    const given = outerPair ? passedOn(styleOf(before, outerPair.was.path), styleOf(after, outerPair.part.path)) : outer ? [] : around
    const mine = passedOn(style, next)
    const words = [wordsOn(from), wordsOn(to)] as const
    // By what it lies in, or everything inside of a box would have moved with it.
    const inner = (page: Page, path: string, here: Area): Area => {
      const box = areaOfPart(page.doc, path) ?? { x: 0, y: 0, w: 0, h: 0 }
      return { ...here, x: here.x - box.x, y: here.y - box.y }
    }
    const [old, now_] = [inner(before, outerPair?.was.path ?? '', place), inner(after, outerPair?.part.path ?? '', there)]
    // What only grew stays at an edge or around its middle. A page of another width lays everything out anew.
    const went = (at: 'x' | 'y', size: 'w' | 'h') => Math.min(...[0, 0.5, 1].map((share) => Math.abs(now_[at] + share * now_[size] - old[at] - share * old[size]))) >= SEEN
    const isElsewhere = went('y', 'h') || (isSameWidth && went('x', 'w'))
    const list = [
      ...((moved.has(part.path) && !isInside(part.path, moved)) || isElsewhere ? ['moved'] : []),
      ...looks(style, next),
      ...inherited.flatMap(([key, say], i) => (style[key] === next[key] || mine[i] === given[i] ? [] : [say(style[key], next[key])])),
      ...(from.getAttribute('src') !== to.getAttribute('src') ? ['a new picture'] : []),
      ...(from.getAttribute('data-go') !== to.getAttribute('data-go') ? [to.getAttribute('data-go') ? `now links to “${cut(tidy(to.getAttribute('data-go') ?? ''))}”` : 'leads nowhere now'] : []),
    ]
    // Words and their font make it as big as it is, so that is said only of what has neither of its own.
    const isText = ['text', 'heading', 'link'].includes(part.role)
    const sizes = isText ? [] : [
      ...(Math.abs(there.h - place.h) >= SEEN ? [there.h > place.h ? 'taller' : 'shorter'] : []),
      ...(Math.abs(there.w - place.w) >= SEEN && isSameWidth && words[0] === words[1] ? [there.w > place.w ? 'wider' : 'narrower'] : []),
    ]
    details.set(part.path, { was, list, words: words[0] === words[1] ? null : words, sizes })
  }
  // A box grows with what is in it. Only if nothing in it changed, its own size is news.
  const busy = new Set([...details].flatMap(([path, { list, words, sizes }]) => (list.length + sizes.length > 0 || words ? [path] : [])).concat([...added]))
  const holds = (path: string) => [...busy].some((one) => one.startsWith(`${path}/`)) || [...gone].some((one) => one.startsWith(`${wasOf.get(path) ?? ''}/`))
  for (const part of after.view.parts) {
    if (added.has(part.path)) {
      if (!isInside(part.path, added)) add(`New: ${lower(titledPart(part))}.`, null, part.path)
      continue
    }
    const its = details.get(part.path)
    if (!its) continue
    const list = [...(its.sizes.length > 0 && !holds(part.path) ? its.sizes : []), ...its.list]
    const [was = '', is = ''] = its.words ?? []
    if (its.words && list.length === 0) add(was === '' ? `“${cut(is)}” is new.` : is === '' ? `“${cut(was)}” is gone.` : `“${cut(was)}” became “${cut(is)}”.`, its.was.path, part.path)
    else if (list.length > 0) add(`${titledPart(its.was)}: ${[...list, ...(its.words ? [is === '' ? 'text removed' : `says “${cut(is)}” now`] : [])].join(', ')}.`, its.was.path, part.path)
  }
  for (const part of before.view.parts) if (gone.has(part.path) && !isInside(part.path, gone)) add(`Removed: ${lower(titledPart(part))}.`, part.path, null)
  return all
}

/** One thing that isn't the same in two states of a canvas. */
export interface ThingDifference {
  id: string
  says: string
  before: CanvasThing | undefined
  after: CanvasThing | undefined
}
const fields = ({ body }: CanvasThing) => (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>
const isOther = (one: CanvasThing, other: CanvasThing, key: string) => JSON.stringify(fields(one)[key]) !== JSON.stringify(fields(other)[key])

/** A thing says itself by which change it stands there, so nothing has to be compared to know that it changed. */
export function thingDifferences(before: readonly CanvasThing[], after: readonly CanvasThing[]): ThingDifference[] {
  const [old, now] = [new Map(before.map((one) => [one.n, one])), new Map(after.map((one) => [one.n, one]))]
  const [inOld, inNow] = [insideOf(before), insideOf(after)]
  const words = (one: CanvasThing, its: ReadonlyMap<string, string>) => its.get(one.id) ?? wordsOf(one)
  // The words in a box are said with the box.
  const isWords = (one: CanvasThing | undefined, all: ReadonlyMap<string, string>) => { const box = one && boxOf(one); return box !== undefined && all.has(box) }
  return [...new Set([...now.keys(), ...old.keys()])].flatMap((n): ThingDifference[] => {
    const [was, is] = [old.get(n), now.get(n)]
    if (isWords(is ?? was, is ? inNow : inOld)) return []
    const row = (says: string) => [{ id: String(n), says, before: was, after: is }]
    if (!was && is) return row(`New: ${lower(titled(is, inNow.get(is.id)))}.`)
    if (was && !is) return row(`Removed: ${lower(titled(was, inOld.get(was.id)))}.`)
    if (!was || !is) return []
    const [said, says] = [words(was, inOld), words(is, inNow)]
    if (was.change === is.change && said === says) return []
    const versions = [was.screen?.version, is.screen?.version]
    const list = [
      ...(isOther(was, is, 'x') || isOther(was, is, 'y') ? ['moved'] : []),
      ...(isOther(was, is, 'width') || isOther(was, is, 'height') ? ['another size'] : []),
      ...(versions[0] !== versions[1] ? [versions[1] ? `version ${String(versions[1])} now` : 'empty now'] : []),
      ...(was.name !== is.name ? [is.name ? `called “${cut(is.name)}” now` : 'no name now'] : []),
      ...(said !== says ? [`says “${cut(tidy(says))}” now`] : []),
      ...(isOther(was, is, 'strokeColor') || isOther(was, is, 'backgroundColor') ? ['another color'] : []),
      ...(isOther(was, is, 'fileId') ? ['another picture'] : []),
      ...(typeOf(is) !== 'text' && isOther(was, is, 'points') ? ['another line'] : []),
    ]
    return row(`${titled(was, inOld.get(was.id))}: ${list.length === 0 ? 'changed' : list.join(', ')}.`)
  })
}

/** Nobody looked at what comes after the last part in the list. */
export function partsLeftOut(...pages: readonly (ScreenView | undefined)[]): string | undefined {
  const short = pages.filter((one) => one?.more_parts === true)
  return short.length === 0 ? undefined : `Only the first ${String(Math.min(...short.map((one) => one?.parts.length ?? 0)))} parts of this screen were compared.`
}

/** Where the sign of a difference stands: at the upper right of what it is about. */
export const signAt = (area: Area) => ({ x: area.x + area.w, y: area.y })
