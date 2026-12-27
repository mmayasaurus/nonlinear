import { use, useEffect, useEffectEvent, useRef, useState, type ReactElement, type RefObject } from 'react'
import { AllOff, type CanBeOff } from './off.tsx'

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

/** The line of a list that this is, or that it stands in. React Aria writes it there. */
export function lineOf(one: Element | null | undefined): string | null {
  return one?.closest<HTMLElement>('[data-key]')?.dataset['key'] ?? null
}

/** Gives this back as long as it is what it is now. A list that draws only what is in sight
    uses the element of a line again for another one. So it isn't enough that it is still on
    the page. */
function asItIs(one: Element | null | undefined): () => HTMLElement | null {
  const line = lineOf(one)
  return () => (one instanceof HTMLElement && one !== document.body && one.isConnected && lineOf(one) === line ? one : null)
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
  // These are no part of a word, and are meant for what is on the screen now.
  if (event.key === 'Escape' || event.key === 'Tab' || event.metaKey || event.ctrlKey) return
  // A key that is only held does nothing by itself.
  if (['Shift', 'Alt', 'CapsLock'].includes(event.key)) return
  // Whoever went to a field meanwhile writes there, and changes nothing else.
  if (isWrittenIn(event.target, event.key)) return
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

/** Whether this key only writes into what has the focus: a field or a text. A box to tick is
    none. Enter is a new line in a text of several lines. In a field of one line it does
    something: it chooses a line of a menu, or leads to what was found. */
function isWrittenIn(target: EventTarget | null, key: string): boolean {
  if (target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)) return true
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range'].includes(target.type) && key !== 'Enter'
}

/** The keys that lead from one line of a list to another. */
export const MOVES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']

/** Whether this key only moves the focus: one of those in a list, with Shift or without.
    React Aria sends an arrow once more, to what is around the lines, so the list as a whole
    counts. Elsewhere an arrow can open something, as on a button with a menu. */
function isMove({ key, target }: KeyboardEvent): boolean {
  return MOVES.includes(key) && target instanceof Element && target.closest('[role=grid]') !== null
}

/** Where somebody gave an answer in this very turn: pressed something with the pointer, or
    with Enter or Space, where nothing is written. One turn later nobody remembers it. */
let answered: EventTarget | null = null
let turn: MessageChannel | undefined
let isListening = false

function notePress(event: Event) {
  answered = isAnswer(event) ? event.target : null
  // A message comes when this turn is over, and everything that the press led to is done. A
  // timer could come much later.
  turn ??= new MessageChannel()
  turn.port1.onmessage = () => {
    answered = null
  }
  turn.port2.postMessage(null)
}

/** A letter is never an answer: it may be the middle of a word. Enter and Space are part of a
    word too, in a field. And a press with the pointer into a field only puts the cursor there:
    whoever does that is about to write. */
function isAnswer(event: Event): boolean {
  const { target } = event
  const isWritten =
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && target.isContentEditable)
  if (isWritten) return false
  return !(event instanceof KeyboardEvent) || event.key === 'Enter' || event.key === ' '
}

/** From the first time that something opens, and for good: several things can be open at once,
    and each press is little work. */
function listenForPresses() {
  if (isListening) return
  isListening = true
  for (const press of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click']) window.addEventListener(press, notePress, true)
}

/** Whether what closes now does so because of an answer inside of something that hangs: one
    that takes its own card away, for example. Then nobody is in the middle of a word. What
    another one does, an agent or the server, mostly comes in a turn of its own. If it comes
    right behind a key, that key was a letter or it was not: only this tells them apart. */
const isOwnDoing = () => answered instanceof Element && answered.closest('.pop') !== null

interface HangingProps {
  /** What it hangs on, as it is on the page now. */
  on: () => Element | null | undefined
  isOpen: boolean | undefined
  onOpenChange: ((isOpen: boolean) => void) | undefined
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

    It gives back the two properties to pass on, and where the focus goes back to. */
export function useHanging({ on, isOpen: given, onOpenChange, isOff, returnTo, stays, bring }: HangingProps) {
  const [own, setOwn] = useState(false)
  const isOpen = given ?? own
  /** Somebody closed it: with a choice, with Esc, or with a press beside it. */
  const isClosed = useRef(false)
  /** Or pressed a button right now. That can be the answer to a question. */
  const isPressed = useRef(false)
  const change = (now: boolean) => {
    isClosed.current = !now
    setOwn(now)
    onOpenChange?.(now)
  }

  const restoreFocus = useFocusBack(isOpen, returnTo)

  const what = useEffectEvent(on)
  const place = useEffectEvent(() => on()?.getBoundingClientRect())
  const isStillOpen = useEffectEvent(() => isOpen)
  const close = useEffectEvent(() => {
    if (!isOwnDoing()) restKeys()
    change(false)
  })
  const tell = useEffectEvent(change)
  const mayStay = useEffectEvent(() => stays?.() ?? false)
  const isBrought = useEffectEvent(() => {
    if (bring) return bring()
    const its = on()
    its?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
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
      isPressed.current = false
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
    const press = ({ target }: Event) => {
      if (target instanceof Element && target.closest('button')) isPressed.current = true
    }
    window.addEventListener('click', press, true)
    window.addEventListener('keyup', press, true)
    return () => {
      cancelAnimationFrame(frame)
      seeing.disconnect()
      window.removeEventListener('click', press, true)
      window.removeEventListener('keyup', press, true)
      if (!isStillOpen() || isClosed.current) return
      const isAnswered = isPressed.current
      // It leaves the page while it is open. Either what it hangs on went, and took it
      // along. Or the screen took only this away, and knows. In React's strict mode it is
      // back at once.
      queueMicrotask(() => {
        if (isThere()) return
        // An answer can take away what it hangs on. Then nobody is surprised by it.
        if (isAnswered) tell(false)
        else close()
      })
    }
  }, [isOpen])

  // It may also stand in something that is off as a whole.
  const isAllOff = use(AllOff) !== undefined
  const mustClose = isOpen && (isOff || isAllOff)
  useEffect(() => {
    if (mustClose && !mayStay()) close()
  }, [mustClose])

  return { open: { isOpen, onOpenChange: change }, restoreFocus }
}

function hasMoved(from: DOMRectReadOnly | undefined, to: DOMRectReadOnly | undefined): boolean {
  return from?.x !== to?.x || from?.y !== to?.y
}

/** Why the button of a menu or a small window is off, if it is. */
export function reasonOf(button: ReactElement | undefined): string | undefined {
  return (button?.props as CanBeOff | undefined)?.off
}

/** For whatever takes the focus when it opens: gives what React Aria asks where the focus goes
    back to. To what had it before, or if that is gone, where `returnTo` says. */
export function useFocusBack(isOpen: boolean, returnTo: ReturnTo | undefined) {
  const [before, setBefore] = useState<{ isOpen: boolean; had: () => HTMLElement | null }>({ isOpen: false, had: () => null })
  if (isOpen !== before.isOpen) setBefore({ isOpen, had: isOpen ? asItIs(document.activeElement) : before.had })
  return focusAfter(returnTo, before.had)
}

/** React Aria proposes what had the focus before. But if that is gone, it proposes what is
    beside it: every list is a place of its own, and there it is the first line that Tab
    leads to. So if there is a `returnTo`, only that counts then. The last one is the page
    itself: its `<main>` needs `tabIndex={-1}`. */
export function focusAfter(returnTo: ReturnTo | undefined, had: () => HTMLElement | null = () => null) {
  return ({ defaultTarget }: { defaultTarget: Element | null }): HTMLElement | null => {
    const beside = defaultTarget instanceof HTMLElement ? defaultTarget : null
    return had() ?? (returnTo ? returnTo() : beside) ?? document.querySelector('main')
  }
}
