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
/** In milliseconds. For so long after the wheel, what scrolls by was moved by the hand. */
export const WHEELED = 300

/** Whatever does something when it is pressed. A line of a list does: it opens. */
const TAKES =
  'button, a[href], summary, label, [role=button], [role=link], [role^=menuitem], [role=option], [role=radio], [role=checkbox], [role=switch], [role=tab], [role=row], [data-takes-press]'
/** Where a line can be one of many, and its words change by themselves: a time, for example. */
const LINES = '[role=row], [role=option]'
const CELLS = '[role=gridcell], [role=rowheader], [role=columnheader]'
/** A box of the map: its `data-key` says which issue it is, whatever an agent calls that. */
const BOX = '.map-box'
/** The ground around a dialog, and around a sheet of the phone. A press on it closes the dialog,
    so it takes a press too. */
const VEIL = '.veil, .veil-of-phone'
/** A press here only puts the caret somewhere, and a double one marks a word. */
const WRITTEN = 'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=file]), textarea, select, [contenteditable]'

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

interface Place {
  x: number
  y: number
}

/** Where the mouse is, as far as anything has said. A finger: where it was last. */
let last: Place | undefined
let under = NOTHING
/** When something came to lie under the pointer, and where the pointer was then. Without a
    place it counts everywhere. */
let came: { at: number; place: Place | undefined } | undefined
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
/** The press that is held back now, until its click. */
let isHeld = false
/** What the press that is on now began on, if it wasn't held back. */
let began: Under | undefined
/** Whether the first half of a double press was on something that takes one. */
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
    are, "selected" for example, and that makes nothing another thing. */
function wordsOf(one: Element): string {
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
  if (a.one !== b.one) return false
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
  if (!isByWheel()) turn = undefined
  const its = (turn ??= { at: 0, picture: undefined, around: [], rolls: undefined })
  its.at = performance.now()
  its.around = event.composedPath()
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
  if (!turn || !isByWheel() || !target || !turn.around.includes(target)) return
  if (type === 'scroll') {
    turn.rolls ??= target
    if (turn.rolls === target) turn.at = performance.now()
  } else if (turn.rolls === target) {
    // What it brought still counts for a moment: WebKit says late what lies under the pointer.
    turn.around = []
    turn.rolls = undefined
  }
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
  watching?.disconnect()
  const { one } = now
  if (!one) return
  watching ??= new MutationObserver(() => {
    const again = whatTakes(under.one)
    if (!isSame(again, under)) comeUp(again)
  })
  watching.observe(one, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'data-key', 'href'] })
  const line = one.closest('[role=row][data-key]') ?? one.closest('[data-key]')
  if (line && line !== one) watching.observe(line, { attributes: true, attributeFilter: ['data-key'] })
}

function comeUp(now: Under, place = last) {
  see(now)
  // Nothing that takes a press: then there is nothing to hold back either.
  if (now.one) came = { at: performance.now(), place }
}

/** The pointer says where it is, and over what. */
function onPointer(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  const at = { x: event.clientX, y: event.clientY }
  const now = whatTakes(event.target)
  const before = last
  const hasMoved = before !== undefined && (before.x !== at.x || before.y !== at.y)
  last = at
  if (came?.place && apart(came.place, at) > MOVED) came = undefined
  if (isSame(now, under)) return
  if (before === undefined) {
    see(now)
    return
  }
  // Whoever turns the wheel moves the page under the pointer by hand, and looks at it.
  if (isByWheel()) see(now)
  // WebKit says by itself that something else lies there now.
  else if (!hasMoved) comeUp(now)
  // A hand is never quite still. Either the pointer went over an edge by a little, or what
  // was there before isn't there any more.
  else if (apart(before, at) <= MOVED && !isSame(whatTakes(document.elementFromPoint(before.x, before.y)), under)) comeUp(now, before)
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

function onDown(event: PointerEvent) {
  isHeld = false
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
    if (now.one && ((isNear && !isSame(before.under, now)) || isResting(time, at))) hold(event, 'came up', now)
    else if (isNear && time - before.at <= DOUBLE && (takesOne || (before.takesOne && !now.one))) hold(event, 'twice', now)
    else if (now.one) began = now
    return
  }
  // Nothing has said so yet: it is found out only now.
  if (!isSame(now, under)) {
    if (last && apart(last, at) <= MOVED) comeUp(now, at)
    else see(now)
  }
  last = at
  // Its second half does nothing wherever it lands: the first one may have opened a menu,
  // and a press beside a menu closes it.
  const isSecond = event.detail > 1 && (takesOne || (wasOnOne && !now.one))
  if (event.detail <= 1) wasOnOne = takesOne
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
  return came !== undefined && time - came.at < SEEN && (!came.place || apart(came.place, at) <= MOVED)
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
  came = { at: performance.now(), place: last }
}

// Whose doing it was that something went away: whoever sits here, or somebody else. After
// one's own doing the keys go on at once, else they rest. There are three ways to know, and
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
  // Before the line below, which lets the end of a press through that isn't held back.
  window.addEventListener('pointerup', onUp, always)
  for (const kind of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) window.addEventListener(kind, onRest, always)
  // After the line above: a click that is held back is no press.
  window.addEventListener('click', onPressed, { ...always, passive: true })
  window.addEventListener('keydown', onKey, { ...always, passive: true })
}

if (typeof window !== 'undefined') watch()
