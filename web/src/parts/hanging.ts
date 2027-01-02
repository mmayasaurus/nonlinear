import { activeMain } from './panes/active.ts'
import { use, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactElement, type RefObject } from 'react'
import { isComposing } from './composing.ts'
import { AllOff, type CanBeOff } from './off.tsx'
import { lineOf, wasPressedIn } from './press.ts'
import { bringIntoSight } from './scrolled.ts'
import { ifShown, isShown } from './stays-shown.ts'

export { lineOf }

/** Where the focus goes when what had it before is gone: the next card, for example. It is
    asked at that moment. */
export type ReturnTo = () => HTMLElement | null | undefined

/** What something hangs on. A line of a list that draws only what is in sight comes from
    `useLines`, and knows how to come back into sight. */
export interface Anchor extends RefObject<Element | null> {
  /** Says whether it is still there at all. */
  bring?: () => boolean
}

/** In milliseconds. Whoever is in the middle of a word doesn't pause for that long, and
    whoever had the focus on a line for that long has seen it. */
export const PAUSE = 400
let resting: ReturnType<typeof setTimeout> | undefined

/** Gives this back as long as it is what it is now. A list that draws only what is in sight
    uses the element of a line again for another one. So it isn't enough that it is still on
    the page. What a narrower window has hidden meanwhile can't have the focus. */
function asItIs(one: Element | null | undefined): () => HTMLElement | null {
  const line = lineOf(one)
  return () => (one instanceof HTMLElement && one !== document.body && one.isConnected && isShown(one) && lineOf(one) === line ? one : null)
}

/** To call when something closes by itself. Somebody may be typing into it, and the rest of the
    word would go to whatever has the focus then: it could give an issue to somebody else. So
    the keys that do something rest until there is a pause. `keepBack` says which ones those are. */
export function restKeys() {
  if (resting === undefined) window.addEventListener('keydown', keepBack, true)
  clearTimeout(resting)
  resting = setTimeout(() => {
    resting = undefined
    window.removeEventListener('keydown', keepBack, true)
  }, PAUSE)
}

/** Holds this key back if it does something, and the keys rest from then on. For a key that
    comes in a moment in which nobody can have seen what it is for: `restKeys` alone would
    only hear the next one. */
export function keepBack(event: KeyboardEvent) {
  // These are no part of a word, and are meant for what is on the screen now. And a key that
  // an input method takes has to get there.
  if (event.key === 'Escape' || event.key === 'Tab' || event.metaKey || event.ctrlKey || isComposing(event)) return
  // A key that is only held does nothing by itself.
  if (['Shift', 'Alt', 'CapsLock'].includes(event.key)) return
  // Whoever went to a field meanwhile writes there, and changes nothing else. A menu's field sends
  // each key on to its list. Without that copy the field wouldn't take the letter either.
  if (isWrittenIn(event.target, event.key) || (event.key !== 'Enter' && isWrittenIn(document.activeElement, event.key))) return
  // The first answer to a search somebody just typed belongs to that request.
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'search' &&
    event.target.closest('[data-enter-opens]')) return
  // Neither does a key that only goes along the lines of a list. Whoever goes through one
  // while agents work would lose keys all the time. It is part of what is typed without
  // looking, though, so the pause begins again with it.
  if (isMove(event)) {
    restKeys()
    return
  }
  event.preventDefault()
  event.stopPropagation()
  restKeys()
}

/** A key outside an open shadow tree names its host, even when the focus is in an editor. */
export function focused(at: Element | null): Element | null {
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement
  return at
}

/** Whether this key only writes into what has the focus: a field or a text. A box to tick is
    none. Enter is a new line in a text of several lines. In a field of one line it does
    something: it chooses a line of a menu, or leads to what was found. */
export function isWrittenIn(target: EventTarget | null, key: string): boolean {
  if (target instanceof Element) target = focused(target)
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return true
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range'].includes(target.type) && key !== 'Enter'
}

/** The keys that lead from one line of a list to another. */
export const MOVES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']

/** Whether this key only moves the focus: one of those in a list, with Shift or without.
    React Aria sends an arrow once more, to what is around the lines, so the list as a whole
    counts. The links in the settings and agent lists also move with the arrows, and so do the
    boxes of the map and their buttons, and a button that is a line itself, such as "3 more" on a
    day of the calendar.
    Elsewhere an arrow can open something, as on a button with a menu. With ⌥ it moves the thing
    itself, such as a bar of the timeline by a day, and that changes something. */
function isMove({ key, altKey, target }: KeyboardEvent): boolean {
  if (altKey || !(target instanceof Element)) return false
  // A link can leave with its sheet while the reader is still scrolling.
  if (target.closest('.pdf-pages')) return MOVES.includes(key) || (key === ' ' && target.matches('.pdf-pages'))
  return MOVES.includes(key) && target.closest('[role=grid], [role=treegrid], a[data-agent-id], a[data-setting-nav], button[data-more], button[data-new-day], .map-box, .map-box-lines, .map-more, .map-onward') !== null
}

/** Where somebody gave an answer in this very turn: pressed something with the pointer, or
    with Enter or Space, where nothing is written. One turn later nobody remembers it. */
let answered: string | null = null
/** A key or a press is what this turn began with. */
let isByHand = false
let turn: MessageChannel | undefined
let isListening = false

function notePress(event: Event) {
  answered = answerIn(event)
  noteHand(event)
}

/** A letter that is only written into a field leads nowhere. What leads to another page in its turn
    was on its way already, and the rest of the word isn't meant for that page. */
function noteHand(event: Event) {
  const isLetter = event instanceof KeyboardEvent && event.key.length === 1 && !event.metaKey && !event.ctrlKey
  isByHand = !(isLetter && isWrittenIn(event.target, event.key))
  forgetAfterThisTurn()
}

/** A message comes when this turn is over, and everything that the press led to is done. A timer
    could come much later. */
function forgetAfterThisTurn() {
  if (!turn) {
    turn = new MessageChannel()
    turn.port1.onmessage = () => {
      answered = null
      isByHand = false
      hasLeft = false
    }
  }
  turn.port2.postMessage(null)
}

/** Which popup was answered. Enter on the question itself and a press on its words choose
    nothing. A letter may be the middle of a word, even on a button. */
export function answerIn(event: Event): string | null {
  const { target } = event
  if (event instanceof KeyboardEvent && event.key !== 'Enter' && event.key !== ' ') return null
  if (!(target instanceof Element) || target.closest('input, textarea, [contenteditable]')) return null
  const choice = target.closest('button, [role=button], [role^=menuitem], [role=option]')
  if (!choice || choice.matches(':disabled, [aria-disabled=true], [data-off]')) return null
  return choice.closest('.pop')?.getAttribute('data-pop') ?? null
}

/** From the first time that something opens, and for good: several things can be open at once,
    and each press is little work. */
export function listenForPresses() {
  if (isListening) return
  isListening = true
  for (const press of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click']) window.addEventListener(press, notePress, true)
  // The other buttons of a mouse, and what the app asks for, such as a notice that was pressed. None
  // of these answers anything that hangs.
  for (const press of ['mouseup', 'auxclick', 'nonlinear:go']) window.addEventListener(press, noteHand, true)
}

/** Whether what happens now is what whoever sits here has just pressed for, and no answer of the
    server that came later. */
export const isPressedForNow = () => isByHand

/** Whoever sits here went to another page, and the one before has just gone. */
let hasLeft = false

/** For the router, once a page has taken the place of another one: whoever sits here went there
    themselves. So what went with the old page wasn't taken from them, and no key rests for it. To
    call in the effect that comes with the new page: what goes away looks right after that. */
export function leavesPage() {
  hasLeft = true
  forgetAfterThisTurn()
}

export const hasLeftPage = () => hasLeft

/** Whether what closes now does so because of an answer inside of something that hangs: one
    that takes its own card away, for example. Then nobody is in the middle of a word. What
    another one does, an agent or the server, mostly comes in a turn of its own. If it comes
    right behind a key, that key was a letter or it was not: only this tells them apart.

    This is one of four measures of whose doing something was: press.ts says which is for what. */
const isAnswerInThisTurn = (id: string) => answered === id

interface HangingProps {
  /** What it hangs on, as it is on the page now. */
  on: () => Element | null | undefined
  isOpen: boolean | undefined
  /** `byItself`: nobody closed it. What it hangs on went away, or can't be used any more. */
  onOpenChange: ((isOpen: boolean, byItself?: boolean) => void) | undefined
  /** What opens it can't be used now. */
  isOff: boolean
  returnTo: ReturnTo | undefined
  /** Whether it stays open then, because somebody has written something in it. */
  stays?: () => boolean
  bring?: Anchor['bring']
}

/** For whatever hangs on something: a menu, a picker, a small window. While it is open,
    agents go on working. So what it hangs on can move, and then it goes along. Or that goes
    away or out of sight, or can't be used any more, and then it closes and says so. Nobody
    asked for that, so the keys rest. They don't if an answer inside of it took away what it
    hangs on.

    Only what somebody has written something in stays then, and what it hangs on comes back
    into sight, if it is still there.

    Give `open` to the trigger and `pop` to its popover. */
export function useHanging({ on, isOpen: given, onOpenChange, isOff, returnTo, stays, bring }: HangingProps) {
  const id = useId()
  const [own, setOwn] = useState(false)
  const isOpen = given ?? own
  /** Somebody closed it: with a choice, with Esc, or with a press beside it. */
  const isClosed = useRef(false)
  const change = (now: boolean, byItself = false) => {
    isClosed.current = !now
    setOwn(now)
    onOpenChange?.(now, byItself)
  }

  const restoreFocus = useFocusBack(isOpen, returnTo)

  const what = useEffectEvent(on)
  const place = useEffectEvent(() => on()?.getBoundingClientRect())
  const isStillOpen = useEffectEvent(() => isOpen)
  const close = useEffectEvent(() => {
    if (!isAnswerInThisTurn(id) && !hasLeft) restKeys()
    change(false, true)
  })
  /** React Aria gives the focus back with the next picture. If the button went too, a window around it
      could take the focus for itself before that, and would keep it. Without a `returnTo` that is
      only for a window over the page: on the page itself its lists know better. */
  const giveBack = useEffectEvent(() => {
    if (document.activeElement !== document.body || (!returnTo && !openWindow())) return
    isHanding = true
    try {
      const to = restoreFocus({ defaultTarget: null })
      if (to !== document.body) to?.focus({ preventScroll: true })
    } finally {
      isHanding = false
    }
  })
  const mayStay = useEffectEvent(() => stays?.() ?? false)
  const isBrought = useEffectEvent(() => {
    if (bring) return bring()
    const its = on()
    if (its) bringIntoSight(its)
    return its?.isConnected ?? false
  })

  useEffect(() => {
    if (!isOpen) return
    listenForPresses()
    isClosed.current = false
    let its = what()
    const line = lineOf(its)
    const isThere = () => its?.isConnected === true && what() === its && lineOf(its) === line
    const first = place()
    let before = first
    // It may be out of sight already when this opens. Only if it goes there, that counts. It
    // can also go before anything has looked, and then it isn't where it was.
    let wasSeen = false
    const seeing = new IntersectionObserver((seen) => {
      const its = seen.at(-1)
      if (its?.isIntersecting) wasSeen = true
      else if ((wasSeen || hasMoved(first, its?.boundingClientRect)) && !(mayStay() && isBrought())) close()
    })
    if (its) seeing.observe(its)
    // Once for each picture, and only while it is open. Nothing tells when something has
    // moved: it may be another part of the page that was drawn anew.
    let frame = requestAnimationFrame(function look() {
      if (!isThere()) {
        if (!mayStay() || !isBrought()) {
          close()
          return
        }
        // The same line, as soon as it is drawn again.
        const other = what()
        if (other && lineOf(other) === line) {
          its = other
          seeing.disconnect()
          seeing.observe(other)
        }
      }
      const now = place()
      if (hasMoved(before, now)) {
        // React Aria places everything anew then. Its documentation says so of the window's
        // size only, and has no other way. hanging.spec.ts holds that it works.
        window.dispatchEvent(new Event('resize'))
      }
      before = now
      frame = requestAnimationFrame(look)
    })
    return () => {
      cancelAnimationFrame(frame)
      seeing.disconnect()
      if (!isStillOpen() || isClosed.current) return
      // It leaves the page while it is open. Either what it hangs on went, and took it
      // along. Or the screen took only this away, and knows. In React's strict mode it is
      // back at once. An answer inside of it can take away what it hangs on: `close` knows
      // that, and nobody is surprised by it then.
      queueMicrotask(() => {
        if (isThere()) return
        close()
        giveBack()
      })
    }
  }, [isOpen])

  // It may also stand in something that is off as a whole.
  const isAllOff = use(AllOff) !== undefined
  const mustClose = isOpen && (isOff || isAllOff)
  useEffect(() => {
    if (mustClose && !mayStay()) close()
  }, [mustClose])

  return { open: { isOpen, onOpenChange: (now: boolean) => { change(now) } }, pop: { className: 'pop', 'data-pop': id, restoreFocus } }
}

function hasMoved(from: DOMRectReadOnly | undefined, to: DOMRectReadOnly | undefined): boolean {
  return from?.x !== to?.x || from?.y !== to?.y
}

/** Why the button of a menu or a small window is off, if it is. */
export function reasonOf(button: ReactElement | undefined): string | undefined {
  return (button?.props as CanBeOff | undefined)?.off
}

/** What got the focus last, and the small window that it was in. Both may be gone by now, and
    then they no longer say that they belong together. */
let latest: { one: Element | null; pop: Element | null } = { one: null, pop: null }
/** The focus is just being given from here, after something had gone together with its button. Nobody
    went there: a press that is still being handled can take it away again, and then it has to come
    back. */
let isHanding = false
/** What the pointer is down on. It can go before the pointer comes up again. */
let pressed: Element | null = null

/** Each Esc closes one window, however fast they come. One that is closing keeps the focus until it
    is gone, and then nothing has it until React Aria gives it back with the next picture. The next
    Esc would be lost in both. So it goes to the window that is in front now, and what that does with
    it is its own matter. */
function handOnEscape(event: KeyboardEvent) {
  const { key, code, repeat, target, metaKey, ctrlKey, altKey, shiftKey } = event
  if (key !== 'Escape' || metaKey || ctrlKey || altKey || shiftKey || isComposing(event) || !(target instanceof Element)) return
  if (target !== document.body && target !== document.documentElement && !target.closest('[data-exiting]')) return
  const front = [...document.querySelectorAll(':is(.veil, .pop)[data-rac]:not([data-exiting])')].at(-1)
  if (!front || front.contains(target)) return
  event.preventDefault()
  event.stopImmediatePropagation()
  // The ground around a dialog doesn't listen, only the dialog does.
  const its = front.matches('.veil') ? front.querySelector('[role=dialog], [role=alertdialog]') : null
  ;(its ?? front).dispatchEvent(new KeyboardEvent('keydown', { key, code, repeat, bubbles: true, cancelable: true, composed: true }))
}

// Behind those at the window: a menu without a button takes this key there by itself.
if (typeof document !== 'undefined') document.addEventListener('keydown', handOnEscape, true)
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', ({ target }) => { pressed = target instanceof Element ? target : null }, true)
  for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { pressed = null }, true)
  window.addEventListener('focusin', ({ target }) => {
    if (isHanding) return
    const one = target instanceof Element ? target : null
    latest = { one, pop: one?.closest('.pop') ?? null }
  }, true)
}

/** Knows whether somebody has gone on since something closed. Going from one line of a menu to
    another isn't that, if the menu has gone with both. The line that was pressed can go before the
    menu does, and then the menu itself has the focus for a moment. */
export function sinceItClosed(focused: () => typeof latest = () => latest) {
  let atEnd: typeof latest | undefined
  return {
    opens: () => {
      atEnd = undefined
    },
    closes: () => {
      atEnd = focused()
    },
    hasGoneOn: () => {
      const now = focused()
      if (!atEnd || now.one === atEnd.one) return false
      if (now.pop !== null && now.pop === atEnd.pop) return false
      if (now.one?.isConnected !== false) return true
      return now.one.getRootNode() !== atEnd.one?.getRootNode()
    },
  }
}

/** To ask before something that has closed gives the focus back. React Aria does that with the
    next picture, and only if nothing has the focus then. On a slow computer that is late.
    Somebody can have gone to another line by then, and an agent can have moved that one away.
    Its list sees to that. So whoever has gone on isn't taken back: the answer is the page
    itself then, which has the focus at that moment, and keeps it.

    Each opening has its own answer. One menu can hang on all lines of a list in turn, and open
    again before React Aria has asked. */
function useHasGoneOn(isOpen: boolean): () => boolean {
  const [its, setIts] = useState(() => ({ isOpen: false, since: sinceItClosed() }))
  if (isOpen !== its.isOpen) setIts({ isOpen, since: isOpen ? sinceItClosed() : its.since })
  const { since } = its
  const hadSelection = useRef(false)
  const wasPressed = useRef<Element | null>(null)
  useLayoutEffect(() => {
    if (!isOpen) return
    since.opens()
    return () => {
      hadSelection.current = document.getSelection()?.isCollapsed === false
      wasPressed.current = pressed
      since.closes()
    }
  }, [isOpen, since])
  // Selecting text after a menu closes need not move focus. Giving it back a frame
  // later can clear those words just as somebody right-clicks them. If what was pressed has gone
  // in the middle of the press, WebKit selects whatever lies there, and nobody meant that.
  return () => since.hasGoneOn() || (!hadSelection.current && wasPressed.current?.isConnected !== false && document.getSelection()?.isCollapsed === false)
}

/** For whatever takes the focus when it opens: gives what React Aria asks where the focus goes
    back to. To what had it before, or if that is gone, where `returnTo` says. */
export function useFocusBack(isOpen: boolean, returnTo: ReturnTo | undefined) {
  const hasGoneOn = useHasGoneOn(isOpen)
  const [before, setBefore] = useState<{ isOpen: boolean; had: () => HTMLElement | null }>({ isOpen: false, had: () => null })
  if (isOpen !== before.isOpen) setBefore({ isOpen, had: isOpen ? asItIs(document.activeElement) : before.had })
  const { had } = before
  useEffect(() => (isOpen ? () => { backFromAround(had) } : undefined), [isOpen, had])
  const back = focusAfter(returnTo, had)
  return (asked: { defaultTarget: Element | null }) => {
    if (hasGoneOn()) return document.body
    const to = back(asked)
    if (to) focusOnceFree(to)
    return to
  }
}

// “Open beside” leaves the source in sight. Returning focus there would
// select it again, taking the keys from the page we just opened.
const inFront = (to: HTMLElement | null) => to?.closest('main[data-background]') ? null : to

/** While a window is open, nothing behind it can take the focus: React Aria sets `inert` there. It
    gives the focus back in the next picture, but takes `inert` away in an effect, and on a slow
    computer that comes later. Then the focus would be nowhere. */
export function focusOnceFree(to: HTMLElement) {
  if (!to.closest('[inert]')) return
  const stop = () => {
    looking.disconnect()
    document.removeEventListener('focusin', stop)
  }
  const looking = new MutationObserver(() => {
    if (to.isConnected && to.closest('[inert]')) return
    stop()
    // It may have gone or been hidden meanwhile.
    ;(inFront(ifShown(to)) ?? activeMain())?.focus()
  })
  // Whoever goes somewhere else meanwhile stays there. It can also be the next window, which opened
  // in the place of this one, and knows by itself where the focus goes from there.
  document.addEventListener('focusin', stop)
  looking.observe(document, { subtree: true, attributes: true, attributeFilter: ['inert'] })
}

let waiting: AbortController | undefined

/** React Aria puts the focus on a window that has opened, and once more half a second later if
    nothing has it then: the iPhone's VoiceOver needs that. But when a list in that window has just
    closed, nothing has the focus either, until the next picture. The window would keep it then,
    and the button of the list would never get it back. */
function backFromAround(had: () => HTMLElement | null) {
  waiting?.abort()
  const listening = new AbortController()
  waiting = listening
  const stop = () => {
    listening.abort()
  }
  const { signal } = listening
  const timer = setTimeout(stop, 1000)
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
  })
  // Whoever goes on by hand decides where the focus is.
  for (const by of ['pointerdown', 'keydown']) window.addEventListener(by, stop, { capture: true, signal })
  window.addEventListener('focusin', ({ target }) => {
    const to = had()
    if (!to || !(target instanceof Element) || target === to) return
    if (!target.matches('[role=dialog], [role=alertdialog]') || !target.contains(to)) return
    stop()
    requestAnimationFrame(() => {
      if (document.activeElement === target) to.focus({ preventScroll: true })
    })
  }, { capture: true, signal })
}

/** The window that is open over the page, the last one if there are several. Nothing behind it can have
    the focus. A chat that floats and a message are none: they lock nothing. */
function openWindow(): HTMLElement | null {
  const open = document.querySelectorAll<HTMLElement>(':is(.veil, .pop):not([data-exiting]) :is([role=dialog], [role=alertdialog])')
  return ifShown([...open].at(-1))
}

/** React Aria proposes what had the focus before. But if that is gone, it proposes what is
    beside it: every list is a place of its own, and there it is the first line that Tab
    leads to. So if there is a `returnTo`, only that counts then. The last one is the window that
    is still open, or the page itself: its `<main>` needs `tabIndex={-1}`. */
export function focusAfter(returnTo: ReturnTo | undefined, had: () => HTMLElement | null = () => null) {
  return ({ defaultTarget }: { defaultTarget: Element | null }): HTMLElement | null => {
    const beside = defaultTarget instanceof HTMLElement ? defaultTarget : null
    const open = openWindow()
    const next = ifShown(returnTo ? returnTo() : beside)
    const before = had() ?? (open && next && !open.contains(next) ? null : next)
    const to = inFront(before) ?? open ?? activeMain()
    // To a line of a list React Aria doesn't give it at once. It tells the list, and that takes it
    // when it is drawn next, also from another line that somebody has gone to by then. A line that
    // has the focus now loses it as usual when somebody goes on.
    if (lineOf(to) !== null) to?.focus({ preventScroll: true })
    return to
  }
}

/** For what can go away while the focus is in it: a question that an agent passes an answer
    on to, a check that is over, a field that closes. The focus goes where `returnTo` says,
    such as the button that opens it again, or else to the page. If it went because whoever sits here
    pressed something in it, or went to another page, that is all. If it went by itself, the keys
    rest: the rest of a word would be keys of the page otherwise.

    `isOwn` is for a part that knows better whose doing it was: one that sent something
    knows whether the server took it. It is asked in the moment in which the part goes. With
    `undefined` it leaves the answer to the last press.

    It gives back the `ref` for what goes away. */
export function useGoesAway<E extends HTMLElement>(returnTo?: ReturnTo, isOwn?: () => boolean | undefined): RefObject<E | null> {
  const given = useRef(isOwn)
  useLayoutEffect(() => {
    given.current = isOwn
  })
  const box = useRef<E>(null)
  const where = useEffectEvent(() => returnTo?.())
  useLayoutEffect(() => {
    const it = box.current
    return () => {
      if (!it?.contains(document.activeElement)) return
      const isTheirs = given.current?.() ?? wasPressedIn(it)
      // Only now it is known whether it went: React's strict mode only tries this out.
      queueMicrotask(() => {
        if (it.isConnected) return
        if (!isTheirs && !hasLeft) restKeys()
        const has = document.activeElement
        if (!has || has === document.body) (ifShown(where()) ?? activeMain())?.focus()
      })
    }
  }, [])
  return box
}

/** For a box that sends something, such as a question or a check: whether it went away
    because of what its owner sent. `sent()` right where something is sent, `taken()` in the
    `then` of that call, `typed()` where a field of the box changes, and `isOwn` as the second
    argument of `useGoesAway`.

    It was the owner's doing if the server took what they sent, or still has it on its way,
    and they wrote nothing since. A press alone says nothing: the server may have said no. And
    whoever writes on after sending is in the middle of a word when the box goes. */
export function useSentIt(isSaving: boolean) {
  const now = useRef({ isSaving, isTaken: false, hasTyped: false })
  useLayoutEffect(() => {
    now.current.isSaving = isSaving
  })
  const [say] = useState(() => ({
    sent: () => {
      now.current.hasTyped = false
    },
    // Noted here, and not when the box is drawn next: it may go in this very turn.
    taken: () => {
      now.current.isTaken = true
    },
    typed: () => {
      now.current.hasTyped = true
    },
    isOwn: () => (now.current.isTaken || now.current.isSaving) && !now.current.hasTyped,
  }))
  return say
}
