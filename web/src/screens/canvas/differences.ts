import type { Area } from '../../wire/Area.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import { lower, titledPart } from './called.ts'
import { cornersOf, edgesOf, groundOf, hasBox, lettersOf, Looked, restOf, type Drawn } from './drawn.ts'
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

const isOther = (one: Drawn, other: Drawn) => one.join('|') !== other.join('|')
function looks(from: Style, to: Style, isPicture = false): string[] {
  const all: string[] = []
  if (isOther(groundOf(from), groundOf(to))) all.push('a new background')
  const [was, now] = [cornersOf(from), cornersOf(to)]
  if ((isPicture || hasBox(from) || hasBox(to)) && isOther(was, now)) {
    const round = (corners: Drawn) => corners.reduce((sum, one) => sum + (Number.parseFloat(one) || 0), 0)
    all.push(round(now) > round(was) ? 'rounder corners' : round(now) < round(was) ? 'sharper corners' : 'other corners')
  }
  if (isOther(edgesOf(from), edgesOf(to))) all.push('a new border')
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

  const [oldParts, newParts] = [before, after].map(({ doc, view }) => new Set(view.parts.flatMap(({ path }) => elementOf(doc, path) ?? []))) as [Set<Element>, Set<Element>]
  const looked = new Looked()
  /** What changed beside all that is said in words. `looks`: surely its own. `places`: it can come from what is in it. */
  const restOther = (from: Element, to: Element, style: Style, next: Style, outer: readonly [Style, Style] | null) => {
    const [oldView, newView] = [before.doc.defaultView, after.doc.defaultView]
    if (!oldView || !newView) return { looks: false, places: false }
    const [was, is] = [restOf(from, oldParts, oldView, looked), restOf(to, newParts, newView, looked)]
    const [letters, next_] = [lettersOf(style), lettersOf(next)]
    const around = outer?.map(lettersOf)
    // Said once, at the outermost, as the color of the text is.
    const hasLetters = letters.some((one, i) => !looked.isSame([one], [next_[i] ?? ''], style.color, next.color) && !(around?.[0]?.[i] === one && around[1]?.[i] === next_[i]))
    return { looks: hasLetters || !looked.isSame(was.looks, is.looks, style.color, next.color), places: isSameWidth && !looked.isSame(was.places, is.places, style.color, next.color) }
  }
  const isSameWidth = before.doc.documentElement.clientWidth === after.doc.documentElement.clientWidth

  const all: Difference[] = []
  const add = (says: string, from: string | null, to: string | null) => { all.push({ id: `${from ?? '-'} ${to ?? '-'}`, says, before: from, after: to }) }
  const [ground, body] = [styleOf(before, ''), styleOf(after, '')]
  const around = passedOn(ground, body)
  if (ground && body) {
    const its = [...looks(ground, body), ...inherited.flatMap(([key, say]) => (ground[key] === body[key] ? [] : [say(ground[key], body[key])]))]
    if (its.length > 0) add(`The whole screen has ${its.join(', ')}.`, '', '')
  }
  const whole = ground && body && all.length === 0 ? restOther(before.doc.body, after.doc.body, ground, body, null) : null
  const mayBeOther = 'The whole screen may have changed.'
  if (whole?.looks) add(mayBeOther, '', '')

  const order = inOrder(pairs.map(({ was }) => before.view.parts.indexOf(was)))
  const moved = new Set(pairs.flatMap(({ part }, i) => (order.has(i) ? [] : [part.path])))
  /** Where somebody sees it. What is invisible can still take up its room. */
  const areaSeen = (page: Page, path: string): Area | null => {
    const visibility = styleOf(page, path)?.visibility
    if (visibility === 'hidden' || visibility === 'collapse') return null
    for (let one = elementOf(page.doc, path); one; one = one.parentElement) if (page.doc.defaultView?.getComputedStyle(one).opacity === '0') return null
    return areaOfPart(page.doc, path)
  }
  const isShown = (page: Page, path: string) => areaSeen(page, path) !== null
  const added = new Set(after.view.parts.flatMap(({ path }) => (wasOf.has(path) || !isShown(after, path) ? [] : [path])))
  const gone = new Set(before.view.parts.flatMap(({ path }) => (found.has(path) || !isShown(before, path) ? [] : [path])))

  const details = new Map<string, { was: ScreenPart; list: string[]; words: readonly [string, string] | null; sizes: string[]; rest?: ReturnType<typeof restOther> }>()
  /** What shows or is hidden now. What lies in it goes along. */
  const turned = new Set<string>()
  const pairOf = new Map(pairs.map((pair) => [pair.part.path, pair]))
  for (const { was, part } of pairs) {
    const [from, to] = [elementOf(before.doc, was.path), elementOf(after.doc, part.path)]
    const [style, next] = [styleOf(before, was.path), styleOf(after, part.path)]
    if (!from || !to || !style || !next) continue
    const [place, there] = [areaSeen(before, was.path), areaSeen(after, part.path)]
    if (!place && !there) continue
    if (!place || !there) {
      const isSaid = isInside(part.path, turned)
      turned.add(part.path)
      if (!isSaid) details.set(part.path, { was, list: [there ? 'now visible' : 'now hidden'], words: null, sizes: [] })
      continue
    }
    const outer = partAround(now, part.path)
    const outerPair = outer && pairOf.get(outer.path)
    const aroundIt = outerPair ? [styleOf(before, outerPair.was.path), styleOf(after, outerPair.part.path)] : outer ? [] : [ground, body]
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
      ...looks(style, next, part.role === 'picture'),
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
    details.set(part.path, { was, list, words: words[0] === words[1] ? null : words, sizes, rest: restOther(from, to, style, next, aroundIt[0] && aroundIt[1] ? [aroundIt[0], aroundIt[1]] : null) })
  }
  // A box grows with what is in it. Only if nothing in it changed, its own size is news.
  const busy = new Set([...details].flatMap(([path, { list, words, sizes, rest }]) => (list.length + sizes.length > 0 || words || rest?.looks ? [path] : [])).concat([...added]))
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
    else if (list.length > 0) add(`${titledPart(its.was)}: ${[...list, ...(its.words ? [is === '' ? 'text removed' : `now reads “${cut(is)}”`] : [])].join(', ')}.`, its.was.path, part.path)
    // Something is drawn in another way, and it can still look the same: nobody claims either.
    else if (its.rest?.looks || (its.rest?.places && !holds(part.path))) add(`${titledPart(its.was)} may have changed.`, its.was.path, part.path)
  }
  for (const part of before.view.parts) if (gone.has(part.path) && !isInside(part.path, gone)) add(`Removed: ${lower(titledPart(part))}.`, part.path, null)
  if (all.length === 0 && whole?.places) add(mayBeOther, '', '')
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
const isOtherIn = (one: CanvasThing, other: CanvasThing, key: string) => JSON.stringify(fields(one)[key]) !== JSON.stringify(fields(other)[key])

/** The same whatever the order of the fields. */
const inOrderOfNames = (one: unknown): unknown => Array.isArray(one) ? one.map(inOrderOfNames)
  : typeof one === 'object' && one !== null ? Object.fromEntries(Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, its]) => [name, inOrderOfNames(its)])) : one
/** As the core compares before it puts something back (`is_same_body`): each save counts two fields up, and nothing else changes by itself. */
const isSame = (one: CanvasThing, other: CanvasThing, hasOrder = true): boolean => {
  const all = (its: CanvasThing) => JSON.stringify(inOrderOfNames({ ...fields(its), version: 0, versionNonce: 0, ...(!hasOrder && { index: 0 }) }))
  return one.change === other.change || (one.name === other.name && one.screen?.version === other.screen?.version && all(one) === all(other))
}
/** The words that are things of their own, by the box that they stand in. */
const labelsOf = (things: readonly CanvasThing[]) => {
  const all = new Map<string, CanvasThing[]>()
  for (const one of things) {
    const box = boxOf(one)
    if (box !== undefined) all.set(box, [...(all.get(box) ?? []), one])
  }
  return all
}

/** Which of them lies on top, by the rule of `inOrder`: what has no place of its own lies on everything that is older. */
const isAbove = (one: CanvasThing, other: CanvasThing) => {
  const [a, b] = [fields(one)['index'], fields(other)['index']]
  return typeof a === 'string' && typeof b === 'string' && a !== b ? a > b : one.n > other.n
}
const meets = (one: CanvasThing, other: CanvasThing) => {
  const [a, b] = [one, other].map((its) => {
    const [x = 0, y = 0, w = 0, h = 0, angle = 0] = ['x', 'y', 'width', 'height', 'angle'].map((key) => { const value = fields(its)[key]; return typeof value === 'number' ? value : 0 })
    const far = Math.hypot(w, h) / 2
    return { x: x + w / 2, y: y + h / 2, w: angle === 0 ? Math.abs(w) / 2 : far, h: angle === 0 ? Math.abs(h) / 2 : far }
  }) as [Area, Area]
  return Math.abs(a.x - b.x) <= a.w + b.w && Math.abs(a.y - b.y) <= a.h + b.h
}

export function thingDifferences(before: readonly CanvasThing[], after: readonly CanvasThing[]): ThingDifference[] {
  const [old, now] = [new Map(before.map((one) => [one.n, one])), new Map(after.map((one) => [one.n, one]))]
  const [inOld, inNow] = [insideOf(before), insideOf(after)]
  const [oldLabels, newLabels] = [labelsOf(before), labelsOf(after)]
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
    const labels = (oldLabels.get(was.id) ?? []).flatMap((one) => { const next = newLabels.get(is.id)?.find(({ n: its }) => its === one.n); return next && !isSame(one, next) ? [[one, next] as const] : [] })
    // Each save can number the order anew. Only what covers something else now, or doesn't anymore, is to be seen.
    const isTurned = isOtherIn(was, is, 'index') && typeOf(is) !== 'frame' && after.some((one) => {
      const then = old.get(one.n)
      return then && one.n !== n && typeOf(one) !== 'frame' && boxOf(one) !== is.id && meets(is, one) && isAbove(was, then) !== isAbove(is, one)
    })
    if (isSame(was, is, false) && said === says && labels.length === 0 && !isTurned) return []
    const versions = [was.screen?.version, is.screen?.version]
    const list = [
      ...(isOtherIn(was, is, 'x') || isOtherIn(was, is, 'y') ? ['moved'] : []),
      ...(isOtherIn(was, is, 'width') || isOtherIn(was, is, 'height') ? ['another size'] : []),
      ...(versions[0] !== versions[1] ? [versions[1] ? `version ${String(versions[1])} now` : 'empty now'] : []),
      ...(was.name !== is.name ? [is.name ? `called “${cut(is.name)}” now` : 'no name now'] : []),
      ...(said !== says ? [says === '' ? 'text removed' : `now reads “${cut(tidy(says))}”`] : []),
      ...(labels.some(([one, next]) => isOtherIn(one, next, 'strokeColor')) ? ['label color changed'] : []),
      ...(labels.some(([one, next]) => isOtherIn(one, next, 'fontSize')) ? ['label font size changed'] : []),
      ...(isOtherIn(was, is, 'strokeColor') || isOtherIn(was, is, 'backgroundColor') ? ['another color'] : []),
      ...(isOtherIn(was, is, 'fileId') ? ['another picture'] : []),
      ...(typeOf(is) !== 'text' && isOtherIn(was, is, 'points') ? ['another line'] : []),
      ...(isTurned ? ['brought forward or sent back'] : []),
    ]
    return row(`${titled(was, inOld.get(was.id))}: ${list.length === 0 ? 'changed' : list.join(', ')}.`)
  })
}

/** What comes back with an earlier canvas. What was added since isn't touched, so it isn't among it. */
export function toRestore(before: readonly CanvasThing[], now: readonly CanvasThing[]): ThingDifference[] {
  const there = new Map(now.map((one) => [one.n, one]))
  const back = new Set(before.flatMap((was) => {
    const is = there.get(was.n)
    return is && (isSame(was, is) || (is.screen?.html && !was.screen?.html)) ? [] : [was.n]
  }))
  const labels = labelsOf(before)
  return thingDifferences(before, now).filter(({ before: was }) => was && [was, ...(labels.get(was.id) ?? [])].some(({ n }) => back.has(n)))
}

/** Nobody looked at what comes after the last part in the list. */
export function partsLeftOut(...pages: readonly (ScreenView | undefined)[]): string | undefined {
  const short = pages.filter((one) => one?.more_parts === true)
  return short.length === 0 ? undefined : `Only the first ${String(Math.min(...short.map((one) => one?.parts.length ?? 0)))} parts of this screen were compared.`
}

/** Where the sign of a difference stands: at the upper right of what it is about. */
export const signAt = (area: Area) => ({ x: area.x + area.w, y: area.y })
