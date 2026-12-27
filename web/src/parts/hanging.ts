import { use, useEffect, useEffectEvent, useState, type ReactElement } from 'react'
import { AllOff, type CanBeOff } from './off.tsx'

/** Where the focus goes when what had it before is gone: the next card, for example. It is
    asked at that moment. */
export type ReturnTo = () => HTMLElement | null | undefined

/** In milliseconds. Whoever is in the middle of a word doesn't pause for that long. */
const PAUSE = 400
let resting: ReturnType<typeof setTimeout> | undefined

/** To call when something closes by itself. Somebody may be typing into it, and the rest of the
    word would go to whatever has the focus then: it could give an issue to somebody else. So
    all keys rest until there is a pause. */
export function restKeys() {
  if (resting === undefined) window.addEventListener('keydown', keepBack, true)
  clearTimeout(resting)
  resting = setTimeout(() => {
    resting = undefined
    window.removeEventListener('keydown', keepBack, true)
  }, PAUSE)
}

function keepBack(event: KeyboardEvent) {
  // These are no part of a word, and are meant for what is on the screen now.
  if (event.key === 'Escape' || event.key === 'Tab' || event.metaKey || event.ctrlKey) return
  event.preventDefault()
  event.stopPropagation()
  restKeys()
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
  /** Whether it stays open then, because somebody has written something in it. */
  stays?: () => boolean
}

/** For whatever hangs on something: a menu, a picker, a small window. While it is open,
    agents go on working. So what it hangs on can move, and then it goes along. Or that goes
    away, or can't be used any more, and then it closes and says so. Nobody asked for that, so
    the keys rest. They don't if an answer inside of it took away what it hangs on.

    It gives back the two properties to pass on. */
export function useHanging({ on, isOpen: given, onOpenChange, isOff, stays }: HangingProps) {
  const [own, setOwn] = useState(false)
  const isOpen = given ?? own
  const change = (now: boolean) => {
    setOwn(now)
    onOpenChange?.(now)
  }

  const isThere = useEffectEvent(() => on()?.isConnected ?? false)
  const place = useEffectEvent(() => on()?.getBoundingClientRect())
  const isStillOpen = useEffectEvent(() => isOpen)
  const close = useEffectEvent(() => {
    if (!isOwnDoing()) restKeys()
    change(false)
  })
  const mayStay = useEffectEvent(() => stays?.() ?? false)

  useEffect(() => {
    if (!isOpen) return
    listenForPresses()
    let before = place()
    // Once for each picture, and only while it is open. Nothing tells when something has
    // moved: it may be another part of the page that was drawn anew.
    let frame = requestAnimationFrame(function look() {
      if (!isThere()) {
        close()
        return
      }
      const now = place()
      if (now?.x !== before?.x || now?.y !== before?.y) {
        // React Aria places everything anew then. Its documentation says so of the window's
        // size only, and has no other way. hanging.spec.ts holds that it works.
        window.dispatchEvent(new Event('resize'))
      }
      before = now
      frame = requestAnimationFrame(look)
    })
    return () => {
      cancelAnimationFrame(frame)
      if (!isStillOpen()) return
      // It leaves the page while it is open. Either what it hangs on went, and took it
      // along. Or the screen took only this away, and knows. In React's strict mode it is
      // back at once.
      queueMicrotask(() => {
        if (!isThere()) close()
      })
    }
  }, [isOpen])

  // It may also stand in something that is off as a whole.
  const isAllOff = use(AllOff) !== undefined
  const mustClose = isOpen && (isOff || isAllOff)
  useEffect(() => {
    if (mustClose && !mayStay()) close()
  }, [mustClose])

  return { isOpen, onOpenChange: change }
}

/** Why the button of a menu or a small window is off, if it is. */
export function reasonOf(button: ReactElement | undefined): string | undefined {
  return (button?.props as CanBeOff | undefined)?.off
}

/** What React Aria asks where the focus goes back to. It proposes what had it before, if
    that is still there. The last one is the page itself: its `<main>` needs `tabIndex={-1}`. */
export function focusAfter(returnTo: ReturnTo | undefined) {
  return ({ defaultTarget }: { defaultTarget: Element | null }): HTMLElement | null => {
    if (defaultTarget instanceof HTMLElement) return defaultTarget
    return returnTo?.() ?? document.querySelector('main')
  }
}
