// A press that isn't meant for what it lands on.
//
// Agents work while somebody points at the page, and a press changes the page too. So
// something else can lie under the pointer than what was aimed at: the next line of a list,
// the button that took the place of the one just pressed, the next step. Two rules, for
// everything that takes a press, and no screen has to do anything for them:
//
// 1. What came to lie under a pointer that hasn't moved takes no press until the pointer has
//    moved by 10 pixels, or 1.5 seconds have gone by.
// 2. The second half of a double press does nothing.
//
// Only a press that begins with a real pointer is ever held back. The keyboard, VoiceOver
// and `element.click()` send a click without one, and always count.
//
// The wheel is the hand of whoever sits here, so what it brings takes a press at once. What counts
// is how long something has lain there, and not whether the wheel turned. An agent's line that came
// less than 0.4 seconds ago takes no press, also in the middle of a turn. One that came while the
// list rolled takes a press after that. Once the list stands still, rule 1 is there again.
//
// How it knows: WebKit itself says when another element lies under a pointer that rests, with
// a `pointerover` at the same place, at the latest 0.2 seconds later or right before the next
// press. The same element with other words, or as another line of a list, is watched for as
// long as the pointer is on it. And WebKit counts the mouse presses of a double one at the very
// beginning of each, in `detail`. press.spec.ts fails if one of the three stops being so.

import { onlyHeld } from '../keys.ts'

/** In pixels. A hand that presses twice moves less, and one that aims anew moves more. */
export const MOVED = 10
/** In milliseconds. Long enough to see what is there now. */
const SEEN = 1500
/** A finger gives no click count on the way down. Count nearby taps this many ms apart. */
const DOUBLE = 500
/** In milliseconds. Whoever has had something under the pointer for so long has seen it, also if it
    came while the list rolled. */
const LOOKED = 400
/** In milliseconds. For so long after the wheel, what scrolls by was moved by the hand. */
export const WHEELED = 300
/** In milliseconds. Longer than a list lets the pointer through (0.3 s) and WebKit takes to say
    what lies there (0.2 s) together. After that, the note about a list is over by itself. */
const NOTED = 1000

/** Whatever does something when it is pressed. A line of a list does: it opens. */
const TAKES =
  'button, a[href], summary, label, [role=button], [role=link], [role^=menuitem], [role=option], [role=radio], [role=checkbox], [role=switch], [role=tab], [role=row], [data-takes-press]'
/** Where a line can be one of many, and its words change by themselves: a time, for example. */
const LINES = '[role=row], [role=option]'
const CELLS = '[role=gridcell], [role=rowheader], [role=columnheader]'
/** A box of the map: its `data-key` says which issue it is, whatever an agent calls that. */
const BOX = '.map-box'
/** The map itself. The wheel moves it, and nothing scrolls. */
const MAP = '.react-flow'
/** The ground around a dialog, and around a sheet of the phone. A press on it closes the dialog,
    so it takes a press too. */
const VEIL = '.veil, .veil-of-phone'
/** These stand above the page. They can have lists that scroll by themselves. */
const ABOVE = `${VEIL}, .pop, [role=dialog], [role=alertdialog], [role=menu], .toasts, .toast`
/** A press here only puts the caret somewhere, and a double one marks a word. */
const WRITTEN = 'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=file]), textarea, select, [contenteditable]'
/** Attributes that can make the same element another thing. */
const WATCHED = ['aria-label', 'data-key', 'data-means', 'href']

/** In milliseconds. For so long, what was pressed shows that the press was held back. */
const SHOWN = 400
/** What it shows by: the ring that the focus has, by this attribute, in theme.css and in the
    style sheets of the parts whose ring is drawn in another place. It is no words, so
    VoiceOver says nothing, and its presses are never held back anyway. */
const MARK = 'data-press-held'

/** What `window` hears when a press was held back: `detail` says why, and on what. The tests
    print it, so that nobody looks for long why a press did nothing. */
export const HELD = 'nonlinear-press-held'
export interface HeldPress {
  why: 'came up' | 'twice'
  /** What it would have pressed, in its own words. */
  on: string
}

interface Under {
  one: Element | null
  line: string | null
  words: string
  /** Where a link leads. */
  address: string | null
}
const NOTHING: Under = { one: null, line: null, words: '', address: null }
/** A small move across empty ground counts only if it was empty before. */
const GONE: Under = { ...NOTHING }

interface Place {
  x: number
  y: number
}

/** Where the mouse is, as far as anything has said. A finger: where it was last. */
let last: Place | undefined
let under = NOTHING
/** What came up, where the pointer was then and until when the wait lasts. Without a
    place it counts everywhere. */
let came: { until: number; place: Place | undefined; what: Under; wheel: number } | undefined
/** Number the turns as they come. A wait can begin in the same clock tick, before the
    page hears of the scroll or sees what it brought. */
let wheel = 0
/** One turn of the wheel. All that is known of it is in here, and goes with it. */
interface Turn {
  /** When the page last heard of the wheel, or of what it rolls. */
  at: number
  /** The next picture that it waits for, until the page has been drawn twice. */
  picture: number | undefined
  /** Where the wheel was turned, and all that lies around it. One of these rolls. Nothing once
      that has come to its end. */
  around: readonly EventTarget[]
  /** The one that rolls: the first of them that has scrolled. The others are scrolled by the
      page. A trackpad sends many wheel events, and after the last of them nothing may be left
      to scroll. So this stays from one to the next. */
  rolls: EventTarget | undefined
}
/** The last turn. It may be over: `isByWheel` says so. The next one begins anew then. */
let turn: Turn | undefined
/** What lies where in the list that the wheel has rolled. It is only there until WebKit has said what
    lies under the pointer once that list stands still: after that, WebKit says all that comes. */
interface Note {
  list: Element | Document
  lay: ReadonlyMap<Element, Lay>
  /** Which scroll still waits for the page to draw its lines in the same turn. */
  rolling: number | undefined
  /** The next picture after it rolled, until the page has been drawn twice. Then it stands still. */
  drawing: number | undefined
  /** Ends the note by itself if the list goes away or the pointer stays on the same thing. */
  timer: number | undefined
}
interface Lay {
  what: Under
  box: DOMRect
  /** The number of the turn that brought it, or a wait that aiming anew can end. */
  brought: number | 'aimed' | { until: number; place: Place; wheel: number }
}
let note: Note | undefined
/** Sees the lines of that list change. */
let changes: MutationObserver | undefined
let rolled: MessageChannel | undefined
/** Which roll is on now. An older message on `rolled` doesn't end a newer one. */
let rolls = 0
/** How far each list was scrolled when the page last heard of it. */
const heard = new WeakMap<Element, Place>()
/** The press that is held back now, until its click. */
let isHeld = false
/** The press that began last is the second half of a double one. */
let isSecondHalf = false
/** What the press that is on now began on, if it wasn't held back. */
let began: Under | undefined
/** Where the first mouse press landed, and whether it takes just one. */
let first = NOTHING
let wasOnOne = false
/** The last tap of a finger. Nothing says what comes up under a finger that isn't there. */
let tapped: { at: number; place: Place; under: Under; takesOne: boolean } | undefined
let watching: MutationObserver | undefined

/** The line of a list that this is, or that it stands in. React Aria writes it there. In a table
    each cell has a key of its own too, and the line of a cell is its row. */
export function lineOf(one: Element | null | undefined): string | null {
  return one?.closest<HTMLElement>(`[data-key]:not(${CELLS})`)?.dataset['key'] ?? null
}

/** What it says to whoever looks at it. A name that is only for VoiceOver counts where there
    are no words, as on a button that is an icon. Elsewhere such a name also says how things
    are, "selected" for example, and that makes nothing another thing. `data-means` says what it
    is where other words in it change by themselves, such as how many a search has found. */
function wordsOf(one: Element): string {
  const means = one.getAttribute('data-means')
  if (means !== null) return means
  if (one.matches(LINES) || one.matches(BOX) || one.matches(VEIL)) return ''
  return (one.textContent.trim() || (one.getAttribute('aria-label') ?? '')).slice(0, 200)
}

function whatTakes(target: EventTarget | null): Under {
  // Only the ground itself: what stands in a dialog isn't the ground.
  const one = target instanceof Element ? (target.matches(VEIL) ? target : target.closest(TAKES)) : null
  return one ? { one, line: lineOf(one), words: wordsOf(one), address: one.getAttribute('href') } : NOTHING
}

/** What is meant to be pressed again and again stays the same thing whatever it says: "Show
    20 more" says a smaller number after each press. A link is the same link as long as it
    leads to the same place: "Waiting on you 3" says 4 a moment later. Everything else is
    what it says: "Stop run 3" and "Stop run 4" are two things. */
function isSame(a: Under, b: Under): boolean {
  if (a === GONE || b === GONE || a.one !== b.one) return false
  if (a.one?.closest('[data-again]')) return true
  if (a.line !== b.line) return false
  return a.address !== null || b.address !== null ? a.address === b.address : a.words === b.words
}

function apart(a: Place, b: Place): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Whether what scrolls now is moved by the hand, and not by the page. */
export function isByWheel(): boolean {
  return turn !== undefined && (turn.picture !== undefined || performance.now() - turn.at < WHEELED)
}

/** A page hears that it was scrolled right before its next picture, and on a slow Mac that can come
    later than `WHEELED`. WebKit scrolls beside the page, so it can also be the picture after that. */
function onWheel(event: WheelEvent) {
  const path = event.composedPath()
  if (note && path.includes(note.list)) renew(note)
  if (!isByWheel()) {
    hearBefore(path)
    turn = undefined
  }
  wheel++
  const its = (turn ??= { at: 0, picture: undefined, around: [], rolls: undefined })
  its.at = performance.now()
  its.around = path
  if (its.rolls && !its.around.includes(its.rolls)) its.rolls = undefined
  if (its.picture !== undefined) return
  its.picture = requestAnimationFrame(() => {
    its.picture = requestAnimationFrame(() => {
      its.picture = undefined
      // Only now can the page hear of it. What it did in between isn't time that went by.
      its.at = performance.now()
    })
  })
}

/** One turn of the wheel can roll on over many pictures. As long as it does, it is the hand.
    WebKit says once when it has come to its end. What scrolls after that is the page, and so is
    what scrolls elsewhere. An end without a scroll belongs to one from before the turn. */
function onRolled({ type, target }: Event) {
  if (!(target instanceof Element || target instanceof Document)) return
  const box = scrollerOf(target)
  if (type === 'scroll' && box) heard.set(box, scrolledBy(target))
  if (!turn || !isByWheel() || !turn.around.includes(target)) {
    if (type !== 'scroll') return
    if (note?.list === target) writeDown('page')
    return
  }
  if (type === 'scroll') {
    turn.rolls ??= target
    if (turn.rolls === target) {
      turn.at = performance.now()
      roll(target)
    }
  } else if (turn.rolls === target) {
    // What it brought still counts for a moment: WebKit says late what lies under the pointer.
    turn.around = []
    turn.rolls = undefined
  }
}

function scrollerOf(list: Element | Document): Element | null {
  return list instanceof Document ? list.scrollingElement : list
}

function scrolledBy(list: Element | Document): Place {
  const box = scrollerOf(list)
  return { x: box?.scrollLeft ?? 0, y: box?.scrollTop ?? 0 }
}

/** What the wheel has rolled without the page having heard of it yet. Of the map nobody
    ever hears: it is moved and not scrolled, so every turn over it counts. */
function rolledUnheard(): Element | undefined {
  if (!turn || !isByWheel()) return
  for (const one of turn.around) {
    if (!(one instanceof Element) || !one.isConnected) continue
    if (one.matches(MAP)) return one
    const [now, before] = [scrolledBy(one), heard.get(one) ?? { x: 0, y: 0 }]
    if (now.x !== before.x || now.y !== before.y) return one
  }
  return undefined
}

function inList(list: Element | Document, one: Element): boolean {
  return list.contains(one) && ((list !== document && list !== document.scrollingElement) || !one.closest(ABOVE))
}

/** WebKit says up to 0.2 seconds late what lies under the pointer. So an agent can have brought
    something right before the wheel turned, and nobody knows of it yet. The list may be scrolled
    already, so this looks where it was then. */
function hearBefore(path: readonly EventTarget[]) {
  if (!last) return
  const at = { ...last }
  for (const one of path) {
    if (!(one instanceof Element)) continue
    const [now, before] = [scrolledBy(one), heard.get(one) ?? { x: 0, y: 0 }]
    if (now.x === before.x && now.y === before.y) continue
    at.x -= now.x - before.x
    at.y -= now.y - before.y
  }
  const now = whatTakes(document.elementFromPoint(at.x, at.y))
  if (now.one && !isSame(now, under)) comeUp(now)
}

function forget() {
  changes?.disconnect()
  if (note?.drawing !== undefined) cancelAnimationFrame(note.drawing)
  if (note?.timer !== undefined) window.clearTimeout(note.timer)
  note = undefined
}

function onListChange() {
  // What the wheel has rolled already is written down once the page hears of that.
  if (note?.rolling === undefined && !rolledUnheard()) writeDown('agent')
}

function start(list: Element | Document): Note {
  forget()
  changes ??= new MutationObserver(onListChange)
  changes.observe(list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', ...WATCHED] })
  return (note = { list, lay: new Map(), rolling: undefined, drawing: undefined, timer: undefined })
}

function renew(its: Note) {
  if (its.timer !== undefined) window.clearTimeout(its.timer)
  its.timer = window.setTimeout(expire, NOTED)
}

/** WebKit may still be silent. Keep the wait from when the line came, even if the list
    still lets the pointer through and only the last picture says which line it was. */
function expire() {
  if (last && note?.list.isConnected) {
    const now = whatTakes(document.elementFromPoint(last.x, last.y))
    if (layOf(now)) comeUp(now)
    else if (!now.one) {
      const time = performance.now()
      for (const { what, box, brought } of note.lay.values()) {
        if (typeof brought === 'object' && time < brought.until && isIn(box, last) && what.one?.isConnected) {
          holdFor({ ...brought, what })
        }
      }
    }
  }
  forget()
}

/** A long list of React Aria lets the pointer through to its ground while it rolls, and for 0.3
    seconds after. So WebKit says what lies there only when the turn is long over. Until then an
    agent can bring something else there. What the wheel brought is told apart by this: it lies
    where it lay in the list when that was drawn after the scroll. `elementFromPoint` finds only
    the ground. */
function roll(list: Element | Document) {
  const its = note?.list === list ? note : start(list)
  if (its.drawing !== undefined) cancelAnimationFrame(its.drawing)
  renew(its)
  its.drawing = requestAnimationFrame(() => {
    its.drawing = requestAnimationFrame(() => {
      its.drawing = undefined
    })
  })
  its.rolling = ++rolls
  if (!rolled) {
    rolled = new MessageChannel()
    rolled.port1.onmessage = ({ data }: MessageEvent<{ id: number; wheel: number }>) => {
      if (!note || data.id !== note.rolling) return
      note.rolling = undefined
      writeDown(data.wheel)
    }
  }
  rolled.port2.postMessage({ id: its.rolling, wheel })
}

function isIn({ left, right, top, bottom }: DOMRect, { x, y }: Place): boolean {
  return x >= left && x <= right && y >= top && y <= bottom
}

/** Writes down anew what lies where, after the wheel or the page has scrolled the list, or after an
    agent has changed it. What comes under the pointer by that was brought by them. But nobody
    brought what lay there before and still does, also if WebKit had to scroll the list for that. */
function writeDown(by: number | 'page' | 'agent') {
  if (!note) return
  const { list, lay, drawing } = note
  const now: Lay['brought'] = typeof by === 'number' ? by : !last ? wheel : { until: performance.now() + (drawing === undefined ? SEEN : LOOKED), place: last, wheel }
  note.lay = new Map([...list.querySelectorAll(TAKES)].map((one) => {
    const [what, before] = [whatTakes(one), lay.get(one)]
    const wasThere = before && last && isSame(before.what, what) && isIn(before.box, last)
    return [one, { what, box: one.getBoundingClientRect(), brought: wasThere ? before.brought : now }]
  }))
  // WebKit may have said what lies there before the page heard of the scroll. Or it hasn't yet:
  // what it said last is the row then, and its button lies there now.
  if (!last || !layOf(under)) return
  const there = whatTakes(document.elementFromPoint(last.x, last.y))
  comeUp(layOf(there) ? there : under)
}

/** What is written about this, if it still lies where the pointer is. */
function layOf(now: Under): Lay | undefined {
  if (!note || !now.one || !inList(note.list, now.one)) return
  const lay = note.lay.get(now.one)
  return lay && last && isSame(lay.what, now) && isIn(lay.box, last) ? lay : undefined
}

/** After a key, the page scrolls by the key. One that is only held belongs to the next press.
    While the window is hidden nothing is drawn, so the pictures after a turn would only come when
    it is shown again. The wheel itself begins anew. */
function endTurn(event: Event) {
  if (event instanceof KeyboardEvent && onlyHeld.has(event.key)) return
  if (turn?.picture !== undefined) cancelAnimationFrame(turn.picture)
  turn = undefined
}

/** From now on this is what lies under the pointer. If it becomes something else while it
    stays the same element, that is noticed too. */
function see(now: Under) {
  under = now
  if (now.one && note?.drawing === undefined) forget()
  watching?.disconnect()
  const { one } = now
  if (!one) return
  watching ??= new MutationObserver((records) => {
    if (!under.one?.isConnected) {
      see(GONE)
      return
    }
    if (!records.some((change) => change.type !== 'childList' || under.one?.contains(change.target))) return
    const again = whatTakes(under.one)
    if (isSame(again, under)) return
    // `watching` can be older than `changes`, so it hears the same change first.
    if (changes && changes.takeRecords().length > 0) onListChange()
    // While a list rolls, the element of a line that goes out of sight is used again for another
    // one. Nobody brought that one but the wheel. With other words it is the same line, though.
    if (note?.rolling !== undefined && inList(note.list, under.one) && again.line !== under.line) see(again)
    else comeUp(again)
  })
  watching.observe(one, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: WATCHED })
  // Only a direct child has to go for the button to disappear. Leave other branches alone.
  const line = one.closest('[role=row][data-key]') ?? one.closest('[data-key]')
  for (let at = one.parentElement; at; at = at.parentElement) {
    watching.observe(at, at === line ? { childList: true, attributes: true, attributeFilter: ['data-key'] } : { childList: true })
  }
}

/** The wheel brought this. So what came up before that has gone by, unless it is this. */
function seeByWheel(now: Under, by = wheel) {
  if (now.one && came && by > came.wheel && !isSame(now, came.what)) came = undefined
  see(now)
}

/** Keeps whichever wait lasts longer here, so an older note can't shorten a newer one. */
function holdFor(next: NonNullable<typeof came>) {
  // Whoever has moved the pointer since this was noted has aimed anew.
  if (next.place && last && apart(next.place, last) > MOVED) return
  if (came && (!came.place || (last !== undefined && apart(came.place, last) <= MOVED)) && came.until > next.until) {
    came = { ...came, what: next.what }
    return
  }
  came = next
}

function comeUp(now: Under, place = last) {
  const brought = layOf(now)?.brought
  if (typeof brought === 'number') {
    seeByWheel(now, brought)
    return
  }
  see(now)
  if (brought === 'aimed') return
  if (brought) holdFor({ ...brought, what: now })
  // Nothing that takes a press: then there is nothing to hold back either.
  else if (now.one) holdFor({ until: performance.now() + SEEN, place, what: now, wheel })
}

/** Whoever turns the wheel moves the page under the pointer by hand, and looks at it. But where it
    is written what the wheel brought, that counts. */
function isBroughtByWheel(now: Under): boolean {
  if (!now.one || layOf(now)) return false
  const list = rolledUnheard() ?? (isByWheel() && note?.drawing !== undefined ? note.list : undefined)
  return !!list && inList(list, now.one)
}

/** Whoever has moved further than `MOVED` from where something came up has aimed anew. */
function movedPast(at: Place) {
  if (came?.place && apart(came.place, at) > MOVED) came = undefined
  if (!note) return
  for (const lay of note.lay.values()) {
    if (typeof lay.brought === 'object' && apart(lay.brought.place, at) > MOVED) lay.brought = 'aimed'
  }
}

/** The pointer says where it is, and over what. */
function onPointer(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  pointAt(event, whatTakes(event.target), { x: event.clientX, y: event.clientY })
}

/** A press can be the first word of what lies here, before pointerover or even scroll. */
function pointAt(event: PointerEvent, now: Under, at: Place) {
  const before = last
  last = at
  movedPast(at)
  // Something lies over the list now.
  if (note && event.target instanceof Element && !inList(note.list, event.target)) forget()
  if (isSame(now, under)) {
    if (now.one && note && note.drawing === undefined) forget()
    return
  }
  if (!before || apart(before, at) > MOVED) see(now)
  else if (isBroughtByWheel(now)) seeByWheel(now)
  // WebKit says by itself that something else lies there now.
  else if (event.type === 'pointerdown' || (before.x === at.x && before.y === at.y)) comeUp(now)
  // A hand is never quite still. Either the pointer went over an edge by a little, or what
  // was there before isn't there any more.
  else if (!isSame(whatTakes(document.elementFromPoint(before.x, before.y)), under)) comeUp(now, before)
  else see(now)
}

let shown: { one: Element; timer: number } | undefined

/** A hand that presses and sees nothing happen presses again. So what was pressed says for a
    moment that it has seen the press. The ground around a dialog doesn't: a ring around the
    whole window would say nothing. */
function show(one: Element | null) {
  if (shown) {
    window.clearTimeout(shown.timer)
    shown.one.removeAttribute(MARK)
    shown = undefined
  }
  if (!one || one.matches(VEIL)) return
  one.setAttribute(MARK, '')
  const timer = window.setTimeout(() => {
    one.removeAttribute(MARK)
    shown = undefined
  }, SHOWN)
  shown = { one, timer }
}

function hold(event: Event, why: HeldPress['why'], on: Under) {
  isHeld = true
  show(on.one)
  // Without this the keys would go to what was pressed, and words would be marked.
  event.preventDefault()
  event.stopImmediatePropagation()
  const name = on.one?.getAttribute('aria-label') ?? on.words
  window.dispatchEvent(new CustomEvent<HeldPress>(HELD, { detail: { why, on: name || (on.line ?? '') } }))
}

/** Whether the press that began last is the second half of a double one, on the same thing. For what
    has `data-again` because its words change by themselves, and still means a double press once. */
export const isSecondOne = () => isSecondHalf

function onDown(event: PointerEvent) {
  isHeld = false
  isSecondHalf = false
  began = undefined
  if (event.button !== 0 || !event.isPrimary) return
  const now = whatTakes(event.target)
  const at = { x: event.clientX, y: event.clientY }
  const time = performance.now()
  if (event.target instanceof Element && event.target.closest(WRITTEN)) return
  // A double press is meant once. A line of a list opens by one, and what is pressed again
  // and again counts each time.
  const takesOne = now.one !== null && !now.one.matches(LINES) && !now.one.closest('[data-again]')
  if (event.pointerType === 'touch') {
    const before = tapped
    tapped = { at: time, place: at, under: now, takesOne }
    const isNear = before !== undefined && time - before.at < SEEN && apart(before.place, at) <= MOVED
    isSecondHalf = isNear && time - before.at <= DOUBLE && isSame(before.under, now)
    if (now.one && ((isNear && !isSame(before.under, now)) || isResting(time, at))) hold(event, 'came up', now)
    else if (isNear && time - before.at <= DOUBLE && (takesOne || (before.takesOne && !now.one))) hold(event, 'twice', now)
    else if (now.one) began = now
    return
  }
  pointAt(event, now, at)
  // Its second half does nothing wherever it lands: the first one may have opened a menu,
  // and a press beside a menu closes it.
  isSecondHalf = event.detail > 1 && isSame(first, now)
  const isSecond = event.detail > 1 && (takesOne || (wasOnOne && !now.one))
  if (event.detail <= 1) {
    first = now
    wasOnOne = takesOne
  }
  if (now.one && isResting(time, at)) hold(event, 'came up', now)
  else if (isSecond) hold(event, 'twice', now)
  else if (now.one) began = now
}

/** A press takes a tenth of a second, and what is pressed can become something else in it.
    Then the press was meant for what it was, and does nothing. */
function onUp(event: PointerEvent) {
  const on = began
  began = undefined
  if (!on?.one) return
  const now = whatTakes(on.one)
  if (isSame(now, on)) return
  hold(event, 'came up', now)
  // React Aria has begun a press. Without this it would wait for its end, and then make a
  // click of its own.
  on.one.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: event.pointerId, pointerType: event.pointerType }))
}

function isResting(time: number, at: Place): boolean {
  return came !== undefined && time < came.until && (!came.place || apart(came.place, at) <= MOVED)
}

/** Everything else that belongs to a press that is held back. */
function onRest(event: Event) {
  if (!isHeld) return
  // A click by a key or by VoiceOver has no pointer, and is never a part of it.
  if (event.type === 'click' && (event as MouseEvent).detail === 0) return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (event.type === 'click') isHeld = false
}

/** To call when something takes the place of what is on the screen and nothing can tell: the
    same buttons with the same words mean something else now, as in the next step of several.
    What is new on the page needs no call. From now on, what lies under the pointer takes no
    press until the pointer has moved, or 1.5 seconds have gone by. The keys go on at once:
    for those there is `restKeys`. */
export function restPresses() {
  holdFor({ until: performance.now() + SEEN, place: last, what: under, wheel })
}

// Whose doing it was that something went away: whoever sits here, or somebody else. After
// one's own doing the keys go on at once, else they rest. There are four ways to know, and
// each has its place:
//
// 1. Whoever knows says so. A part that sent something knows whether the server took it:
//    `useSentIt` in hanging.ts, as `isOwn` of `useGoesAway`. A screen that took a line away
//    knows it too: `isOwn` of `useNextLine` and `useLines`.
// 2. Else, for a line or a box that goes: something in it was pressed lately, and nothing
//    was typed since. That is `wasPressedIn` and `wasPressedOn`, here. "Lately" is long,
//    because a server takes its time.
// 3. For what hangs on something and closes by itself, such as a menu: an answer inside of it
//    in the very same turn. That is `isAnswerInThisTurn` in hanging.ts. It is short, because
//    a menu closes at once when its line is chosen, and a moment later an agent may have
//    closed it.
// 4. For all that goes with a whole page because somebody went to another one, by a key, a link
//    or a step back: `hasLeftPage` in hanging.ts. The router says so. An answer of the server
//    that leads to another page by itself is none of that.

/** In milliseconds. Longer than a server takes to answer while it is there at all. */
const LATELY = 10_000
/** What somebody pressed last, by pointer or by key, if nothing was typed since. */
let pressed: { on: Element; line: string | null; at: number } | undefined

function onPressed({ target }: Event) {
  const { one } = whatTakes(target)
  if (one && target instanceof Element && !target.closest(WRITTEN)) pressed = { on: one, line: lineOf(one), at: performance.now() }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ' ') onPressed(event)
  // Whoever writes isn't waiting for what a press did.
  else if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Delete') pressed = undefined
}

function wasLately(): boolean {
  return pressed !== undefined && performance.now() - pressed.at < LATELY
}

/** Whether whoever sits here has just pressed something in there, and has written nothing
    since. If it goes away then, that is what they asked for, and nothing has to rest. */
export function wasPressedIn(box: Element): boolean {
  return wasLately() && pressed !== undefined && box.contains(pressed.on)
}

/** The same for a line of a list, by its key. */
export function wasPressedOn(line: string): boolean {
  return wasLately() && pressed?.line === line
}

/** Something was dragged, and nothing was pressed since. */
let isAfterDrag = false

/** WebKit hears no end of a press that turned into a drag. So it takes the next one for a second
    button of the same press, and tells nobody that it begins: there is a `mousedown` and no
    `pointerdown`, and the first press after each drag would do nothing. Seen in the WebKit 27.2 of
    Playwright. Here it is told. Where a `pointerdown` does come, this does nothing. */
function onMouseDown(event: MouseEvent) {
  if (!isAfterDrag) return
  isAfterDrag = false
  const { clientX, clientY, screenX, screenY, button, buttons, detail, metaKey, shiftKey, ctrlKey, altKey } = event
  event.target?.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, composed: true, view: window, pointerId: 1, pointerType: 'mouse', isPrimary: true,
    clientX, clientY, screenX, screenY, button, buttons, detail, metaKey, shiftKey, ctrlKey, altKey,
  }))
}

// Whether a button of the mouse or a finger is down. Nothing may scroll by itself under it.

let isMouseDown = false
let isDragged = false
let fingers = 0
const afterwards = new Map<object, () => void>()

/** Whether somebody holds a button of the mouse down, or a finger on the page, or drags something. */
export function isPressing(): boolean {
  return isMouseDown || isDragged || fingers > 0
}

/** Does this once nothing is held down any more. For each `whose` only the latest counts, and
    `undefined` takes it back. Whoever puts something off looks then whether it is still right. */
export function afterPress(whose: object, then: (() => void) | undefined) {
  if (then) afterwards.set(whose, then)
  else afterwards.delete(whose)
}

/** The browser doesn't always say that a button was let go: not after a drag, and not after a menu
    of the system. The next time the pointer moves, it says which buttons are down. And whoever goes
    on with the keyboard has let go. */
function onHolding(event: PointerEvent | DragEvent | TouchEvent | KeyboardEvent) {
  const was = isPressing()
  if (event instanceof KeyboardEvent) {
    if (!onlyHeld.has(event.key)) isMouseDown = isDragged = false
  } else if ('touches' in event) fingers = event.touches.length
  else if (event.type === 'dragstart') isDragged = true
  else if (event.type === 'dragend' || event.type === 'drop') isDragged = isMouseDown = false
  else if (event.type === 'pointerdown') isMouseDown = (event as PointerEvent).pointerType !== 'touch'
  // A drag of the browser begins with this, and the button stays down.
  else if (event.type === 'pointercancel') isMouseDown = false
  else if (event.buttons === 0) isMouseDown = isDragged = false
  if (!was || isPressing()) return
  const all = [...afterwards.values()]
  afterwards.clear()
  for (const then of all) then()
}

const ON = Symbol.for('nonlinear.press')

function watch() {
  const there = window as unknown as Record<symbol, AbortController | undefined>
  // The page loads this once. While it is being developed, a changed file comes anew.
  there[ON]?.abort()
  const listening = new AbortController()
  there[ON] = listening
  const always = { capture: true, signal: listening.signal }
  // Before the others, which hold some presses back: the button is down all the same.
  for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'dragstart', 'dragend', 'drop', 'touchstart', 'touchend', 'touchcancel', 'keydown'] as const) {
    window.addEventListener(kind, onHolding, { ...always, passive: true })
  }
  window.addEventListener('pointerover', onPointer, { ...always, passive: true })
  window.addEventListener('pointermove', onPointer, { ...always, passive: true })
  window.addEventListener('wheel', onWheel, { ...always, passive: true })
  // Before anybody asks `isByWheel`: this listens from the start.
  for (const kind of ['scroll', 'scrollend']) window.addEventListener(kind, onRolled, { ...always, passive: true })
  for (const kind of ['keydown', 'visibilitychange']) window.addEventListener(kind, endTurn, { ...always, passive: true })
  window.addEventListener('pointerdown', onDown, always)
  window.addEventListener('pointerdown', () => (isAfterDrag = false), { ...always, passive: true })
  // Also `drop`: what was dragged can be gone by the end of it, and then nobody hears that.
  for (const kind of ['dragend', 'drop']) window.addEventListener(kind, () => (isAfterDrag = true), { ...always, passive: true })
  // Before the line that keeps the rest of a press back.
  window.addEventListener('mousedown', onMouseDown, always)
  // Before the line below, which lets the end of a press through that isn't held back.
  window.addEventListener('pointerup', onUp, always)
  for (const kind of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) window.addEventListener(kind, onRest, always)
  // After the line above: a click that is held back is no press.
  window.addEventListener('click', onPressed, { ...always, passive: true })
  window.addEventListener('keydown', onKey, { ...always, passive: true })
}

if (typeof window !== 'undefined') watch()
