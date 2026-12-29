import { few } from '../../parts/listed.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

// How the chats stand on the page, as plain data: nothing in here knows the page, React or
// Dockview. Everything that somebody can do with a chat's place is a function from one page to
// the next, so the pointer, the keys, a menu and another window all do the same.
//
// `Page` is what is kept, as the preference `chats.page`. `View` is what a window of a certain
// size shows of it. What a small window has no room for is in the tabs there, and nothing of
// that is ever saved.

/** No chat gets smaller, in pixels, and so wide is the line between two of them. */
export const LEAST = { width: 320, height: 300 }
export const GAP = 9

/** So many tabs are kept, and so many chats beside each other. More would only make the
    preference big: 200 KB is the most that the server takes. */
const MOST_TABS = 500
const MOST_PLACES = 40

export type Side = 'left' | 'right' | 'above' | 'below'
/** One chat, or several beside (`across`) or below (`down`) each other. */
export type Place = number | Split
export interface Split {
  along: 'across' | 'down'
  /** `share` of the room, all of them together 1. */
  parts: readonly { is: Place; share: number }[]
}
export interface Box { left: number; top: number; width: number; height: number }
export interface Float extends Box { chat: number }
export type Room = Pick<Box, 'width' | 'height'>

export interface Page {
  /** Every open chat, in the order of the tabs. Whatever stands anywhere has a tab. */
  tabs: readonly number[]
  /** Those that stand beside each other. */
  places: Place | null
  /** Those that float over them, the uppermost last. In pixels of the page. */
  floats: readonly Float[]
  /** Those that have a window of their own, and stand nowhere on the page. */
  windows: readonly number[]
  /** The one that fills the page. The others keep their places meanwhile. */
  fills: number | null
  /** The one that was used last. */
  now: number | null
  /** The last changes, each by a random word: see `keeping.ts`. */
  last: readonly string[]
}
export const empty: Page = { tabs: [], places: null, floats: [], windows: [], fills: null, now: null, last: [] }

/** Where a chat can be put: beside those in `of`, or in the place of the one that is in there. */
export interface Target {
  side: Side | 'instead'
  of: readonly number[]
}

/** The line between two parts, that can be moved. */
export interface Line {
  along: Split['along']
  before: readonly number[]
  after: readonly number[]
  /** How much the first part has of both, from 0 to 1, and how little and how much it can get. */
  at: number
  least: number
  most: number
}

export interface View {
  /** The page with only what has room, and only the chats that there are. */
  page: Page
  /** Where each chat stands that shows, as one reads: first those beside each other. */
  rects: ReadonlyMap<number, Box>
  lines: readonly Line[]
  /** The one that was used last, of those that show. */
  now: number | null
}

export type Change = (page: Page) => Page

const isSplit = (place: Place): place is Split => typeof place !== 'number'

/** All chats in a place, as one reads. */
export function leaves(place: Place | null): number[] {
  if (place === null) return []
  return isSplit(place) ? place.parts.flatMap(({ is }) => leaves(is)) : [place]
}

/** The same without parts of parts that go the same way, and with shares that make 1. */
function split(along: Split['along'], parts: readonly { is: Place; share: number }[]): Place | null {
  const flat = parts.flatMap(({ is, share }) => {
    if (!isSplit(is) || is.along !== along) return [{ is, share }]
    return is.parts.map((part) => ({ is: part.is, share: part.share * share }))
  })
  if (flat.length < 2) return flat[0]?.is ?? null
  const whole = flat.reduce((sum, { share }) => sum + share, 0)
  return { along, parts: flat.map(({ is, share }) => ({ is, share: whole > 0 ? share / whole : 1 / flat.length })) }
}

/** What is left without these. */
function without(place: Place | null, isGone: (chat: number) => boolean): Place | null {
  if (place === null) return null
  if (!isSplit(place)) return isGone(place) ? null : place
  return split(place.along, place.parts.flatMap(({ is, share }) => {
    const left = without(is, isGone)
    return left === null ? [] : [{ is: left, share }]
  }))
}

const replaced = (place: Place, chat: number, by: Place): Place =>
  isSplit(place) ? split(place.along, place.parts.map(({ is, share }) => ({ is: replaced(is, chat, by), share }))) ?? by : place === chat ? by : place

/** The smallest part that has all of these in it. */
function around(place: Place, chats: readonly number[]): Place {
  const inner = isSplit(place) ? place.parts.find(({ is }) => chats.every((chat) => leaves(is).includes(chat))) : undefined
  return inner ? around(inner.is, chats) : place
}

/** Puts one beside that part of the page. */
function besides(place: Place, part: Place, chat: number, side: Side): Place {
  const along = side === 'left' || side === 'right' ? 'across' : 'down'
  const isFirst = side === 'left' || side === 'above'
  // As much as each of those that stand there in one row, or half beside anything else.
  const share = isSplit(part) && part.along === along ? 1 / (part.parts.length + 1) : 1 / 2
  const both = [{ is: part, share: 1 - share }, { is: chat, share }]
  const next = split(along, isFirst ? both.reverse() : both) ?? chat
  const inside = (here: Place): Place => {
    if (here === part) return next
    return isSplit(here) ? split(here.along, here.parts.map((one) => ({ is: inside(one.is), share: one.share }))) ?? next : here
  }
  return inside(place)
}

/** What the server is given. */
export function saves({ tabs, places, floats, windows, fills, now, last }: Page): JsonValue {
  const short = (place: Place): JsonValue =>
    isSplit(place) ? { along: place.along, parts: place.parts.map(({ is, share }) => ({ is: short(is), share: Math.round(share * 10_000) / 10_000 })) } : place
  return {
    v: 1, tabs: [...tabs], places: places === null ? null : short(places), windows: [...windows], fills, now, last: [...last],
    floats: floats.map(({ chat, left, top, width, height }) => ({ chat, left: Math.round(left), top: Math.round(top), width: Math.round(width), height: Math.round(height) })),
  }
}

type Known = Partial<Record<string, JsonValue>>
const asObject = (value: JsonValue | undefined): Known | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined)
const isChat = (value: JsonValue | undefined): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0
const isSize = (value: JsonValue | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 100_000

/** What was kept. Whatever of it can be read is there, and `isBroken` if something can't. It
    never throws: this can come from a newer Nonlinear, or from a hand that wrote it. */
export function readPage(saved: JsonValue | undefined): { page: Page; isBroken: boolean } {
  if (saved === undefined || saved === null) return { page: empty, isBroken: false }
  const how = { isBroken: false }
  const broken = () => { how.isBroken = true }
  const kept = asObject(saved)
  if (!kept || kept['v'] !== 1) return { page: empty, isBroken: true }
  const list = (name: string): readonly JsonValue[] => {
    const value = kept[name]
    if (Array.isArray(value)) return value
    broken()
    return []
  }
  const chats = (name: string) => {
    const from = list(name)
    const all = [...new Set(from.filter(isChat))]
    if (all.length !== from.length) broken()
    return all
  }
  const one = (name: string) => {
    const value = kept[name]
    if (isChat(value)) return value
    if (value !== null) broken()
    return null
  }
  /** Each chat stands in one place: where it was found first. */
  const seen = new Set<number>()
  const isNew = (chat: number) => {
    if (seen.has(chat)) {
      broken()
      return false
    }
    seen.add(chat)
    return true
  }
  const place = (value: JsonValue | undefined, depth: number): Place | null => {
    if (isChat(value)) return isNew(value) ? value : null
    const { along, parts } = asObject(value) ?? {}
    if ((along !== 'across' && along !== 'down') || !Array.isArray(parts) || depth > MOST_PLACES) {
      broken()
      return null
    }
    return split(along, parts.flatMap((part) => {
      const { is, share } = asObject(part) ?? {}
      const inside = place(is, depth + 1)
      if (typeof share !== 'number' || !(share >= 0 && share <= 1)) broken()
      return inside === null ? [] : [{ is: inside, share: typeof share === 'number' && share > 0 && share <= 1 ? share : 0.5 }]
    }))
  }
  const tabs = chats('tabs')
  const places = kept['places'] === null ? null : place(kept['places'], 0)
  const floats = list('floats').flatMap((value): Float[] => {
    const { chat, left, top, width, height } = asObject(value) ?? {}
    if (isChat(chat) && isSize(left) && isSize(top) && isSize(width) && isSize(height)) return isNew(chat) ? [{ chat, left, top, width, height }] : []
    broken()
    return []
  })
  const windows = chats('windows').filter(isNew)
  const last = list('last').filter((word) => typeof word === 'string')
  const [fills, now] = [one('fills'), one('now')]
  // Of a broken page something shows, if anything can.
  const first = how.isBroken && places === null ? tabs.find((chat) => !seen.has(chat)) ?? null : places
  return { page: tidy({ tabs, places: first, floats, windows, fills, now, last }), isBroken: how.isBroken }
}

/** Puts in order what a change left behind: every chat has a tab, and nothing floats over
    nothing. */
function tidy(page: Page): Page {
  let { places, floats } = page
  const lowest = floats[0]
  if (places === null && lowest) {
    places = lowest.chat
    floats = floats.slice(1)
  }
  const docked = leaves(places)
  if (docked.length > MOST_PLACES) {
    const few = new Set(docked.slice(0, MOST_PLACES))
    places = without(places, (chat) => !few.has(chat))
  }
  const standing = [...leaves(places), ...floats.map(({ chat }) => chat)]
  const all = [...new Set([...page.tabs, ...standing, ...page.windows])]
  const needed = new Set([...standing, ...page.windows])
  let tooMany = all.length - MOST_TABS
  const tabs = tooMany <= 0 ? all : all.filter((chat) => needed.has(chat) || tooMany-- <= 0)
  return {
    ...page, tabs, places, floats,
    fills: page.fills !== null && docked.includes(page.fills) ? page.fills : null,
    now: page.now !== null && standing.includes(page.now) ? page.now : null,
  }
}

/** Takes a chat from wherever it stands. Its tab stays. */
const lifted = (page: Page, chat: number): Page => ({
  ...page,
  places: without(page.places, (one) => one === chat),
  floats: page.floats.filter((one) => one.chat !== chat),
  windows: page.windows.filter((one) => one !== chat),
  fills: page.fills === chat ? null : page.fills,
})

/** After one went: if nothing is left, the tab beside it comes up. */
function refilled(page: Page, from: number, before: readonly number[]): Page {
  if (page.places !== null || page.floats.length > 0) return tidy(page)
  const at = before.indexOf(from)
  const others = [...before.slice(at + 1), ...before.slice(0, Math.max(at, 0)).reverse()]
  const next = others.find((chat) => chat !== from && page.tabs.includes(chat) && !page.windows.includes(chat))
  return tidy({ ...page, places: next ?? null, now: next ?? null })
}

// ---------------------------------------------------------------- What somebody does

/** Puts a chat somewhere. If those that it should stand beside are gone, it stands at the right
    of the others. */
export const putAt = (chat: number, { side, of }: Target): Change => (page) => {
  const there = lifted(page, chat)
  const { places } = there
  const stay = of.filter((one) => one !== chat && leaves(places).includes(one))
  const tabs = page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat]
  const next = { ...there, tabs, fills: null, now: chat }
  if (places === null) return tidy({ ...next, places: chat })
  const [first] = stay
  if (side === 'instead' && first !== undefined) return tidy({ ...next, places: replaced(places, first, chat) })
  return tidy({ ...next, places: first === undefined || side === 'instead' ? besides(places, places, chat, 'right') : besides(places, around(places, stay), chat, side) })
}

/** The same for a chat that is new on the page. */
export const beside = putAt

/** A press on its tab, or it was found. One that is on the page already only gets the keyboard.
    Any other comes up in the place of `now`, the one that was used last. */
export const bringUp = (chat: number, now: number | null): Change => (page) => {
  const isDocked = leaves(page.places).includes(chat)
  if (isDocked) return tidy({ ...page, fills: page.fills === null ? null : chat, now: chat })
  if (page.floats.some((one) => one.chat === chat)) return tidy({ ...page, now: chat })
  const tabs = page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat]
  const next = { ...page, tabs, windows: page.windows.filter((one) => one !== chat), now: chat }
  if (now !== null && page.floats.some((one) => one.chat === now)) {
    return tidy({ ...next, floats: page.floats.map((one) => (one.chat === now ? { ...one, chat } : one)) })
  }
  if (page.places === null) return tidy({ ...next, places: chat })
  const docked = leaves(page.places)
  const goes = page.fills ?? (now !== null && docked.includes(now) ? now : docked.at(-1) ?? chat)
  return tidy({ ...next, places: replaced(page.places, goes, chat), fills: page.fills === null ? null : chat })
}

/** Only a tab, and nothing on the page changes. If there is nothing, it comes up. */
export const asTab = (chat: number): Change => (page) => {
  if (page.tabs.includes(chat)) return page
  if (page.places === null) return bringUp(chat, null)(page)
  return tidy({ ...page, tabs: [...page.tabs, chat] })
}

/** The cross at a chat: it stays in the tabs. */
export const putAway = (chat: number): Change => (page) => refilled({ ...lifted(page, chat), now: null }, chat, page.tabs)

/** The cross at a tab. The chat is still found among all chats. */
export const closeTab = (chat: number): Change => (page) =>
  refilled({ ...lifted(page, chat), now: page.now === chat ? null : page.now, tabs: page.tabs.filter((one) => one !== chat) }, chat, page.tabs)

/** Floats over the others, or stands somewhere else there. If nothing would be left below, it
    stays where it is. */
export const floatAt = (chat: number, box: Box): Change => (page) => {
  const rest = lifted(page, chat)
  if (rest.places === null && rest.floats.length === 0) return page
  return tidy({ ...rest, fills: null, now: chat, tabs: page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat], floats: [...rest.floats, { ...box, chat }] })
}

/** Goes on by so many pixels, or gets so much bigger. */
export const moveFloat = (chat: number, by: Partial<Box>, room: Room): Change => (page) => {
  const one = page.floats.find((float) => float.chat === chat)
  if (!one) return page
  const { left, top, width, height } = inside(one, room)
  return floatAt(chat, inside({ left: left + (by.left ?? 0), top: top + (by.top ?? 0), width: width + (by.width ?? 0), height: height + (by.height ?? 0) }, room))(page)
}

/** Fills the page. The others keep their places. */
export const fillPage = (chat: number): Change => (page) => {
  if (leaves(page.places).includes(chat)) return tidy({ ...page, fills: chat, now: chat })
  return tidy({ ...putAt(chat, { side: 'right', of: [] })(page), fills: chat })
}

/** Back beside the others: one that fills the page, that floats, or that has its own window. */
export const dockAgain = (chat: number): Change => (page) =>
  page.fills === chat ? tidy({ ...page, fills: null, now: chat }) : putAt(chat, { side: 'right', of: [] })(page)

export const intoWindow = (chat: number): Change => (page) => {
  const rest = lifted(page, chat)
  const tabs = page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat]
  return refilled({ ...rest, now: null, tabs, windows: [...rest.windows, chat] }, chat, tabs)
}

/** Moves the line between two parts: `share` is what the first one has of both. */
export const setLine = (before: readonly number[], after: readonly number[], share: number): Change => (page) => {
  const isIn = (place: Place, chats: readonly number[]) => leaves(place).some((chat) => chats.includes(chat))
  const inside = (place: Place): Place => {
    if (!isSplit(place)) return place
    const first = place.parts.findIndex(({ is }) => isIn(is, before))
    const second = place.parts.findIndex(({ is }) => isIn(is, after))
    if (first === second || first < 0 || second < 0) return { ...place, parts: place.parts.map((part) => ({ ...part, is: inside(part.is) })) }
    const both = (place.parts[first]?.share ?? 0) + (place.parts[second]?.share ?? 0)
    const has = both * Math.min(Math.max(share, 0.02), 0.98)
    return { ...place, parts: place.parts.map((part, i) => ({ ...part, share: i === first ? has : i === second ? both - has : part.share })) }
  }
  return page.places === null ? page : { ...page, places: inside(page.places) }
}

// ---------------------------------------------------------------- What a window shows of it

function leastOf(place: Place): Room {
  if (!isSplit(place)) return LEAST
  const all = place.parts.map(({ is }) => leastOf(is))
  const gaps = GAP * (all.length - 1)
  const [sum, most] = [(of: number[]) => of.reduce((a, b) => a + b, gaps), (of: number[]) => Math.max(...of)]
  const [widths, heights] = [all.map(({ width }) => width), all.map(({ height }) => height)]
  return place.along === 'across' ? { width: sum(widths), height: most(heights) } : { width: most(widths), height: sum(heights) }
}

/** How far it doesn't fit, both ways together. */
const over = (place: Place, room: Room) => {
  const { width, height } = leastOf(place)
  return Math.max(width - room.width, 0) + Math.max(height - room.height, 0)
}

/** Takes out what has no room: whichever makes the most room, and of those the last one. The
    one that was used last always stays. */
function thatFits(all: Place | null, room: Room, now: number | null): Place | null {
  let place = all
  while (place !== null && isSplit(place) && over(place, room) > 0) {
    const from: Place = place
    let best: { place: Place | null; over: number } | undefined
    for (const chat of leaves(from).reverse()) {
      if (chat === now) continue
      const rest = without(from, (one) => one === chat)
      const still = rest === null ? 0 : over(rest, room)
      if (!best || still < best.over) best = { place: rest, over: still }
    }
    place = best?.place ?? null
  }
  return place
}

/** So much each part gets: its share, but never less than it needs. */
function sizesOf(shares: readonly number[], least: readonly number[], room: number): number[] {
  const whole = room - GAP * (shares.length - 1)
  const fixed = new Map<number, number>()
  for (;;) {
    const left = whole - [...fixed.values()].reduce((a, b) => a + b, 0)
    const sum = shares.reduce((a, share, i) => (fixed.has(i) ? a : a + share), 0)
    const sizes = shares.map((share, i) => fixed.get(i) ?? (sum > 0 ? (left * share) / sum : 0))
    const small = sizes.findIndex((size, i) => !fixed.has(i) && size < (least[i] ?? 0))
    if (small < 0 || fixed.size >= shares.length - 1) return sizes
    fixed.set(small, least[small] ?? 0)
  }
}

/** A place somewhere on the page, all of it in sight. */
function inside(box: Box, room: Room): Box {
  const width = Math.min(Math.max(box.width, LEAST.width), room.width)
  const height = Math.min(Math.max(box.height, LEAST.height), room.height)
  return { width, height, left: Math.min(Math.max(box.left, 0), room.width - width), top: Math.min(Math.max(box.top, 0), room.height - height) }
}

/** What a window shows of a page that was kept: only chats that there are (`chats`, or all of
    them), and only what has room. `now`: the one that was used last in this window. It never
    throws, whatever was kept. */
export function mended(saved: JsonValue | undefined, chats: ReadonlySet<number> | undefined, room: Room, now: number | null): View {
  return viewOf(readPage(saved).page, chats, room, now)
}

export function viewOf(kept: Page, chats: ReadonlySet<number> | undefined, room: Room, wasNow: number | null): View {
  const isGone = (chat: number) => chats !== undefined && !chats.has(chat)
  const stay = (all: readonly number[]) => all.filter((chat) => !isGone(chat))
  let page = tidy({
    ...kept, tabs: stay(kept.tabs), windows: stay(kept.windows), places: without(kept.places, isGone),
    floats: kept.floats.filter(({ chat }) => !isGone(chat)),
  })
  // All that stood there are gone. If there was nothing, somebody put the last one away.
  if (page.places === null && kept.places !== null) page = tidy({ ...page, places: page.tabs.find((chat) => !page.windows.includes(chat)) ?? null })
  const standing = [...leaves(page.places), ...page.floats.map(({ chat }) => chat)]
  const wanted = [wasNow, page.now].find((chat) => chat !== null && standing.includes(chat)) ?? null
  const isDocked = wanted !== null && leaves(page.places).includes(wanted)
  const places = page.fills === null ? thatFits(page.places, room, isDocked ? wanted : leaves(page.places)[0] ?? null) : page.places
  // The one that is used is above the others.
  const floats = page.floats.map((one) => ({ chat: one.chat, ...inside(one, room) })).sort((a, b) => Number(a.chat === wanted) - Number(b.chat === wanted))
  const rects = new Map<number, Box>()
  const lines: Line[] = []
  const lay = (place: Place, box: Box) => {
    if (!isSplit(place)) {
      rects.set(place, box)
      return
    }
    const isAcross = place.along === 'across'
    const all = place.parts.map(({ is }) => ({ is, chats: leaves(is), least: leastOf(is)[isAcross ? 'width' : 'height'] }))
    const sizes = sizesOf(place.parts.map(({ share }) => share), all.map(({ least }) => least), isAcross ? box.width : box.height)
    let at = isAcross ? box.left : box.top
    all.forEach(({ is, chats: here, least }, i) => {
      const size = sizes[i] ?? 0
      lay(is, isAcross ? { ...box, left: at, width: size } : { ...box, top: at, height: size })
      at += size + GAP
      const next = all[i + 1]
      const both = size + (sizes[i + 1] ?? 0)
      if (next && both > 0) lines.push({ along: place.along, before: here, after: next.chats, at: size / both, least: Math.min(least / both, 1), most: Math.max(1 - next.least / both, 0) })
    })
  }
  const shown = page.fills ?? places
  if (shown !== null) lay(shown, { left: 0, top: 0, ...room })
  for (const { chat, ...box } of floats) rects.set(chat, box)
  const now = wanted !== null && rects.has(wanted) ? wanted : [...rects.keys()][0] ?? null
  return { page: { ...page, places, floats, now }, rects, lines, now }
}

/** Those that have a tab and stand nowhere: a press brings them up. */
export const inTabs = ({ page, rects }: View): number[] => page.tabs.filter((chat) => !rects.has(chat) && !page.windows.includes(chat))

/** The next chat on the page, or the one before. After the last one comes the first. */
export function nextOf({ rects }: View, chat: number | null, by: 1 | -1): number | undefined {
  const all = [...rects.keys()]
  if (all.length < 2) return undefined
  const at = chat === null ? -1 : all.indexOf(chat)
  return all[(at + by + all.length) % all.length]
}

/** Whether a page has room for all that stands beside each other. */
const fitsIn = (page: Page, room: Room) => page.places === null || over(page.places, room) <= 0

/** Where one step to a side leads. Nothing if it is at the edge already. */
export function directly({ page }: View, chat: number, side: Side): Target | undefined {
  if (page.fills !== null || page.places === null || !leaves(page.places).includes(chat)) return undefined
  const along = side === 'left' || side === 'right' ? 'across' : 'down'
  const step = side === 'left' || side === 'above' ? -1 : 1
  const path: Split[] = []
  for (let place: Place | undefined = page.places; place !== undefined && isSplit(place); place = place.parts.find(({ is }) => leaves(is).includes(chat))?.is) path.push(place)
  const parent = path.at(-1)
  if (!parent) return undefined
  const others = (place: Split) => leaves(place).filter((one) => one !== chat)
  if (parent.along !== along) return { side, of: others(parent) }
  const next = parent.parts[parent.parts.findIndex(({ is }) => is === chat) + step]
  if (next) return { side, of: leaves(next.is) }
  const above = path.at(-2)
  return above && { side, of: others(above) }
}

export interface TargetHere extends Target {
  /** Whether everything that stands beside each other still has room then. */
  fits: boolean
}
const hasRoom = (view: View, chat: number, target: Target, room: Room): TargetHere => ({ ...target, fits: fitsIn(putAt(chat, target)(view.page), room) })

/** One place, and whether there is room for it. */
export const targetHere = hasRoom

/** Every place where a chat can be put, one after the other. */
export function targetsFor(view: View, chat: number, room: Room): TargetHere[] {
  if (view.page.fills !== null) return []
  return leaves(view.page.places).filter((one) => one !== chat).flatMap((other) =>
    (['left', 'right', 'above', 'below', 'instead'] as const).map((side) => hasRoom(view, chat, { side, of: [other] }, room)))
}

/** Where a new chat comes: beside the one that was used last if there is room, else below it, or
    at the right of all of them. Nothing if it has no room anywhere. */
export function placeForNew(view: View, chat: number, room: Room): Target | undefined {
  const docked = leaves(view.page.places)
  if (view.page.fills !== null || docked.length === 0) return undefined
  const near = view.now !== null && docked.includes(view.now) ? [view.now] : docked
  return [{ side: 'right', of: near } as const, { side: 'below', of: near } as const, { side: 'right', of: docked } as const].find((target) => hasRoom(view, chat, target, room).fits)
}

const sides = { left: 'Left of', right: 'Right of', above: 'Above', below: 'Below', instead: 'In the place of' } as const

/** A place in words, as it stands where a chat would land: "Below A second opinion". */
export const whereItStands = ({ side, of }: Target, nameOf: (chat: number) => string): string => `${sides[side]} ${few(of.map(nameOf))}`

/** Where one stands now, for whoever can't see it. */
export function standsNow(view: View, chat: number, nameOf: (chat: number) => string): string {
  const { page, rects } = view
  if (page.windows.includes(chat)) return 'It has a window of its own'
  if (!rects.has(chat)) return 'It is in the tabs'
  if (page.fills === chat) return 'It fills the page'
  if (page.floats.some((one) => one.chat === chat)) return 'It floats over the others'
  const docked = leaves(page.places)
  if (docked.length < 2) return 'It stands alone on the page'
  const near = (['left', 'right', 'above', 'below'] as const).flatMap((side) => {
    const next = nearest(rects, docked, chat, side)
    return next === undefined ? [] : [`${sides[opposite[side]].toLowerCase()} ${nameOf(next)}`]
  })
  return `Place ${String(docked.indexOf(chat) + 1)} of ${String(docked.length)}, ${near.join(', ')}`
}
const opposite = { left: 'right', right: 'left', above: 'below', below: 'above' } as const

/** The one right beside it on that side: the one that shares the longest edge with it. */
function nearest(rects: View['rects'], docked: readonly number[], chat: number, side: Side): number | undefined {
  const here = rects.get(chat)
  if (!here) return undefined
  let best: { chat: number; shares: number } | undefined
  for (const other of docked) {
    const there = rects.get(other)
    if (other === chat || !there) continue
    const isAcross = side === 'left' || side === 'right'
    const apart = { left: here.left - there.left - there.width, right: there.left - here.left - here.width, above: here.top - there.top - there.height, below: there.top - here.top - here.height }[side]
    const shares = isAcross
      ? Math.min(here.top + here.height, there.top + there.height) - Math.max(here.top, there.top)
      : Math.min(here.left + here.width, there.left + there.width) - Math.max(here.left, there.left)
    if (Math.abs(apart - GAP) < 1 && shares > 1 && (!best || shares > best.shares + 0.5)) best = { chat: other, shares }
  }
  return best?.chat
}
