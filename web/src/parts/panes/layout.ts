import { few } from '../listed.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

// A Page holds the full arrangement. A View shows only what fits in one window.
// Both the window and Chats give panes numeric IDs. The name "chat" in the model
// and on disk keeps existing version 1 chats.page preferences readable. Every
// operation below works on IDs alone, from a drag, a menu or the keyboard.

/** No pane gets smaller, in pixels, and so wide is the line between two of them. */
export const LEAST = { width: 320, height: 300 }
export const GAP = 9

/** So much of a page is kept, and all of it together is less than the 200 KB that the server
    takes. Nobody gets there by hand: only a broken file has more, and it is set aside. */
const MOST = { tabs: 5_000, places: 400, floats: 400, windows: 400 }
/** So many of the last changes the page remembers, each by a word of at most so many letters. */
export const REMEMBERED = 60
const LONGEST = 36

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
  /** Those that float over them, in the order in which they began to. In pixels of the page. */
  floats: readonly Float[]
  /** Those that have a window of their own, and stand nowhere on the page. */
  windows: readonly number[]
  /** The one that fills the page. All keep their places meanwhile, also this one: it can stand
      beside the others or float. */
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
  /** Everything that stands in that row, with its size, and which of them is before the line. */
  row: readonly { of: readonly number[]; size: number }[]
  first: number
  /** How much the first part has of both, from 0 to 1, and how little and how much it can get. */
  at: number
  least: number
  most: number
}

export interface View {
  /** The page with only what has room, and only the chats that there are. While one fills it,
      nothing floats over it. */
  page: Page
  /** Whether the one that fills the page floated before, and does so again after that. */
  floatsAgain: boolean
  /** Those that float, the uppermost last. */
  above: readonly number[]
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
export function without(place: Place | null, isGone: (chat: number) => boolean): Place | null {
  return mapPlaces(place, (id) => isGone(id) ? null : id)
}

/** Give surviving panes the space of any that no longer have a tab. */
export function mapPlaces(place: Place | null, tab: (id: number) => number | null): Place | null {
  if (place === null) return null
  if (!isSplit(place)) return tab(place)
  return split(place.along, place.parts.flatMap(({ is, share }) => {
    const left = mapPlaces(is, tab)
    return left === null ? [] : [{ is: left, share }]
  }))
}

const replaced = (place: Place, chat: number, by: Place): Place =>
  isSplit(place) ? split(place.along, place.parts.map(({ is, share }) => ({ is: replaced(is, chat, by), share }))) ?? by : place === chat ? by : place

/** Puts one beside those in `of`: beside the smallest part of the page that has all of them. If
    they are only some of a row, the others in it stay outside of that. */
function besides(place: Place, of: readonly number[], chat: number, side: Side): Place {
  const along = side === 'left' || side === 'right' ? 'across' : 'down'
  const beside = (part: Place): Place => {
    // As much as each of those that stand there in one row, or half beside anything else.
    const share = isSplit(part) && part.along === along ? 1 / (part.parts.length + 1) : 1 / 2
    const both = [{ is: part, share: 1 - share }, { is: chat, share }]
    return split(along, side === 'left' || side === 'above' ? both.reverse() : both) ?? chat
  }
  if (!isSplit(place)) return beside(place)
  const has = place.parts.map(({ is }) => leaves(is).some((one) => of.includes(one)))
  const [first, last] = [has.indexOf(true), has.lastIndexOf(true)]
  const some = place.parts.slice(first, last + 1)
  if (first < 0 || some.length === place.parts.length) return beside(place)
  const [one] = some
  const next = some.length === 1 && one ? besides(one.is, of, chat, side) : beside(split(place.along, some) ?? chat)
  const share = some.reduce((sum, part) => sum + part.share, 0)
  return split(place.along, [...place.parts.slice(0, first), { is: next, share }, ...place.parts.slice(last + 1)]) ?? next
}

/** What the server is given. */
export function saves({ tabs, places, floats, windows, fills, now, last }: Page): Record<string, JsonValue> {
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
    if ((along !== 'across' && along !== 'down') || !Array.isArray(parts) || depth > MOST.places) {
      broken()
      return null
    }
    if (parts.length < 2) broken()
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
  const words = list('last')
  const last = words.filter((word) => typeof word === 'string').filter((word) => word.length <= LONGEST).slice(-REMEMBERED)
  if (last.length !== words.length) broken()
  if (tabs.length > MOST.tabs || leaves(places).length > MOST.places || floats.length > MOST.floats || windows.length > MOST.windows) broken()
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
  floats = floats.slice(-MOST.floats)
  const windows = page.windows.slice(-MOST.windows)
  if (leaves(places).length > MOST.places) {
    const few = new Set(leaves(places).slice(0, MOST.places))
    places = without(places, (chat) => !few.has(chat))
  }
  const docked = leaves(places)
  const standing = [...docked, ...floats.map(({ chat }) => chat)]
  const all = [...new Set([...page.tabs, ...standing, ...windows])]
  const needed = new Set([...standing, ...windows])
  let tooMany = all.length - MOST.tabs
  const tabs = tooMany <= 0 ? all : all.filter((chat) => needed.has(chat) || tooMany-- <= 0)
  // One that stands there alone fills the page anyway, and has no others to go back to.
  const canFill = page.fills !== null && (docked.length > 1 && docked.includes(page.fills) || floats.some(({ chat }) => chat === page.fills))
  return {
    ...page, tabs, places, floats, windows,
    fills: canFill ? page.fills : null,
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
  return tidy({ ...next, places: first === undefined || side === 'instead' ? besides(places, leaves(places), chat, 'right') : besides(places, stay, chat, side) })
}

/** The same for a chat that is new on the page. */
export const beside = putAt

/** A press on its tab, or it was found. One that is on the page already only gets the keyboard.
    Any other comes up in the place of `now`, the one that was used last. */
export const bringUp = (chat: number, now: number | null): Change => (page) => {
  const docked = leaves(page.places)
  const floats = (one: number | null) => page.floats.some((float) => float.chat === one)
  if (docked.includes(chat) || floats(chat)) return tidy({ ...page, fills: page.fills === null ? null : chat, now: chat })
  const tabs = page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat]
  const next = { ...page, tabs, windows: page.windows.filter((one) => one !== chat), now: chat }
  const goes = now !== null && page.fills === null && (floats(now) || docked.includes(now)) ? now : page.fills ?? docked.at(-1) ?? null
  if (page.places === null || goes === null) return tidy({ ...next, places: chat })
  const there = { ...next, fills: page.fills === goes ? chat : page.fills }
  if (floats(goes)) return tidy({ ...there, floats: page.floats.map((one) => (one.chat === goes ? { ...one, chat } : one)) })
  return tidy({ ...there, places: replaced(page.places, goes, chat) })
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
  const isFloat = page.floats.some((one) => one.chat === chat)
  return tidy({ ...rest, fills: null, now: chat, tabs: page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat], floats: isFloat ? page.floats.map((one) => (one.chat === chat ? { ...box, chat } : one)) : [...rest.floats, { ...box, chat }] })
}

/** Where one that floats is after it went on by so many pixels, or got so much bigger. */
export const stepped = (box: Box, by: Partial<Box>, room: Room): Box => {
  const { left, top, width, height } = inside(box, room)
  return inside({ left: left + (by.left ?? 0), top: top + (by.top ?? 0), width: width + (by.width ?? 0), height: height + (by.height ?? 0) }, room)
}
export const moveFloat = (chat: number, by: Partial<Box>, room: Room): Change => (page) => {
  const one = page.floats.find((float) => float.chat === chat)
  return one ? floatAt(chat, stepped(one, by, room))(page) : page
}

/** Fills the page. All keep their places, also this one if it stands beside the others or
    floats. */
export const fillPage = (chat: number): Change => (page) => {
  const isThere = leaves(page.places).includes(chat) || page.floats.some((one) => one.chat === chat)
  return tidy({ ...(isThere ? page : putAt(chat, { side: 'right', of: [] })(page)), fills: chat, now: chat })
}

/** Back from filling the page to where it was. One that floats, or that has its own window, goes
    beside the others. */
export const dockAgain = (chat: number): Change => (page) =>
  page.fills === chat ? tidy({ ...page, fills: null, now: chat }) : putAt(chat, { side: 'right', of: [] })(page)

export const intoWindow = (chat: number): Change => (page) => {
  const rest = lifted(page, chat)
  const tabs = page.tabs.includes(chat) ? page.tabs : [...page.tabs, chat]
  return refilled({ ...rest, now: null, tabs, windows: [...rest.windows, chat] }, chat, tabs)
}

/** Moves the line between two parts: `share` is what the first one has of both. Everything else in
    that row keeps its size. What the window has no room for can stand in between, or in a part
    of the page that this window doesn't show as one, so each part gets what those in it have. */
export const setLine = ({ along, row, first }: Pick<Line, 'along' | 'row' | 'first'>, share: number): Change => (page) => {
  const both = (row[first]?.size ?? 0) + (row[first + 1]?.size ?? 0)
  const has = both * Math.min(Math.max(share, 0.02), 0.98)
  const sizes = row.map(({ of, size }, i) => ({ of, size: i === first ? has : i === first + 1 ? both - has : size }))
  const inThere = (place: Place) => {
    const there = new Set(leaves(place))
    return sizes.filter(({ of }) => of.some((chat) => there.has(chat)))
  }
  const inside = (place: Place): Place => {
    if (!isSplit(place) || inThere(place).length < 2) return place
    const parts = place.parts.map((part) => ({ is: inside(part.is), share: part.share, gets: inThere(part.is).reduce((sum, { size }) => sum + size, 0) }))
    const [had, get] = [parts.reduce((sum, part) => sum + (part.gets > 0 ? part.share : 0), 0), parts.reduce((sum, { gets }) => sum + gets, 0)]
    return { ...place, parts: parts.map(({ is, share: was, gets }) => ({ is, share: place.along === along && gets > 0 ? (had * gets) / get : was })) }
  }
  return page.places === null ? page : { ...page, places: inside(page.places) }
}

// ---------------------------------------------------------------- What a window shows of it

/** How little room a part of the page needs, with all that stands in it or only with some. */
function leastOf(place: Place, isIn: (chat: number) => boolean = () => true): Room | undefined {
  if (!isSplit(place)) return isIn(place) ? LEAST : undefined
  const isAcross = place.along === 'across'
  let all: Room | undefined
  for (const { is } of place.parts) {
    const one = leastOf(is, isIn)
    if (!one) continue
    all = !all ? one
      : isAcross ? { width: all.width + GAP + one.width, height: Math.max(all.height, one.height) }
        : { width: Math.max(all.width, one.width), height: all.height + GAP + one.height }
  }
  return all
}

const fits = (place: Place, room: Room, isIn?: (chat: number) => boolean) => {
  const { width, height } = leastOf(place, isIn) ?? { width: 0, height: 0 }
  return width <= room.width && height <= room.height
}

/** As many as have room: first those in `first`, one after the other, and then the others as one
    reads. The very first one always stays. None that is left out would have room as well, so
    whoever goes from one chat that shows to another one changes nothing. */
function thatFits(all: Place | null, room: Room, first: readonly number[]): Place | null {
  if (all === null || fits(all, room)) return all
  const there = new Set(leaves(all))
  const stay = new Set<number>()
  for (const chat of new Set([...first.filter((one) => there.has(one)), ...there])) {
    stay.add(chat)
    if (stay.size > 1 && !fits(all, room, (one) => stay.has(one))) stay.delete(chat)
  }
  return without(all, (one) => !stay.has(one))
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
    them), and only what has room. `used`: the one that was used last in this window, and then
    those that are to stay if there isn't room for all: see `staying`. It never throws,
    whatever was kept. */
export function mended(saved: JsonValue | undefined, chats: ReadonlySet<number> | undefined, room: Room, used: readonly number[]): View {
  return viewOf(readPage(saved).page, chats, room, used)
}

/** Those that are to stay in a window, after something was done in it: first the ones that it was
    about, then all the others that show, and at the end the one that can go. */
export const staying = ({ rects, above }: View, first: readonly number[], last?: number | null): number[] => {
  const others = [...[...rects.keys()].filter((chat) => !above.includes(chat)), ...[...above].reverse()]
  return [...first, ...others.filter((chat) => chat !== last && !first.includes(chat)), ...(last === undefined || last === null || first.includes(last) ? [] : [last])]
}

export function viewOf(kept: Page, chats: ReadonlySet<number> | undefined, room: Room, used: readonly number[]): View {
  const isGone = (chat: number) => chats !== undefined && !chats.has(chat)
  const stay = (all: readonly number[]) => all.filter((chat) => !isGone(chat))
  let page = tidy({
    ...kept, tabs: stay(kept.tabs), windows: stay(kept.windows), places: without(kept.places, isGone),
    floats: kept.floats.filter(({ chat }) => !isGone(chat)),
  })
  // All that stood there are gone. If there was nothing, somebody put the last one away.
  if (page.places === null && kept.places !== null) page = tidy({ ...page, places: page.tabs.find((chat) => !page.windows.includes(chat)) ?? null })
  const standing = new Set([...leaves(page.places), ...page.floats.map(({ chat }) => chat)])
  const wanted = [...used, page.now].find((chat) => chat !== null && standing.has(chat)) ?? null
  const places = page.fills === null ? thatFits(page.places, room, wanted === null ? used : [wanted, ...used]) : page.places
  const floats = page.fills === null ? page.floats.map((one) => ({ chat: one.chat, ...inside(one, room) })) : []
  // The one that is used lies above the others, then the one before it. Their order stays: Tab goes
  // by it, and would never come out of them if it changed with each step.
  const rank = (chat: number) => (chat === wanted ? -1 : used.includes(chat) ? used.indexOf(chat) : used.length)
  const above = floats.map(({ chat }) => chat).sort((a, b) => rank(b) - rank(a))
  const rects = new Map<number, Box>()
  const lines: Line[] = []
  const lay = (place: Place, box: Box) => {
    if (!isSplit(place)) {
      rects.set(place, box)
      return
    }
    const isAcross = place.along === 'across'
    const all = place.parts.map(({ is }) => ({ is, chats: leaves(is), least: (leastOf(is) ?? LEAST)[isAcross ? 'width' : 'height'] }))
    const sizes = sizesOf(place.parts.map(({ share }) => share), all.map(({ least }) => least), isAcross ? box.width : box.height)
    const row = all.map(({ chats: of }, i) => ({ of, size: sizes[i] ?? 0 }))
    let at = isAcross ? box.left : box.top
    all.forEach(({ is, chats: here, least }, i) => {
      const size = sizes[i] ?? 0
      lay(is, isAcross ? { ...box, left: at, width: size } : { ...box, top: at, height: size })
      at += size + GAP
      const next = all[i + 1]
      const both = size + (sizes[i + 1] ?? 0)
      if (next && both > 0) lines.push({ along: place.along, before: here, after: next.chats, row, first: i, at: size / both, least: Math.min(least / both, 1), most: Math.max(1 - next.least / both, 0) })
    })
  }
  const shown = page.fills ?? places
  if (shown !== null) lay(shown, { left: 0, top: 0, ...room })
  for (const { chat, ...box } of floats) rects.set(chat, box)
  const now = wanted !== null && rects.has(wanted) ? wanted : [...rects.keys()][0] ?? null
  return { page: { ...page, places, floats, now }, floatsAgain: page.floats.some(({ chat }) => chat === page.fills), above, rects, lines, now }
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
const fitsIn = (page: Page, room: Room) => page.places === null || fits(page.places, room)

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
export function standsNow(view: View, chat: number, room: Room, nameOf: (chat: number) => string): string {
  const { page, rects } = view
  if (page.windows.includes(chat)) return 'It has a window of its own'
  if (!rects.has(chat)) return 'The pane is hidden. Its tab is still open'
  if (page.fills === chat) return 'It fills the page'
  const box = rects.get(chat)
  if (box && page.floats.some((one) => one.chat === chat)) return `It floats, ${spotOf(box, room)}, ${String(Math.round(box.width))} wide and ${String(Math.round(box.height))} high`
  const docked = leaves(page.places)
  if (docked.length < 2) return 'It stands alone on the page'
  const near = (['left', 'right', 'above', 'below'] as const).flatMap((side) => {
    const next = nearest(rects, docked, chat, side)
    return next === undefined ? [] : [`${sides[opposite[side]].toLowerCase()} ${nameOf(next)}`]
  })
  return `Place ${String(docked.indexOf(chat) + 1)} of ${String(docked.length)}, ${near.join(', ')}`
}
function spotOf({ left, top, width, height }: Box, room: Room): string {
  const percent = (part: number) => `${String(Math.max(Math.round(part * 100), 1))} percent`
  const across = left < 0.5 ? 'at the left edge' : left + width > room.width - 0.5 ? 'at the right edge' : `${percent(left / room.width)} from the left`
  const down = top < 0.5 ? 'at the top' : top + height > room.height - 0.5 ? 'at the bottom' : `${percent(top / room.height)} from the top`
  return `${across} and ${down}`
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
