import { useEffect, useEffectEvent, useState, type ReactElement } from 'react'
import type { CanBeOff } from './off.tsx'

/** Where the focus goes when what had it before is gone: the next card, for example. It is
    asked at that moment. */
export type ReturnTo = () => HTMLElement | null | undefined

interface HangingProps {
  /** What it hangs on, as it is on the page now. */
  on: () => Element | null | undefined
  isOpen: boolean | undefined
  onOpenChange: ((isOpen: boolean) => void) | undefined
  /** What opens it can't be used now. */
  isOff?: boolean
}

/** For whatever hangs on something: a menu, a picker, a small window. While it is open,
    agents go on working. So what it hangs on can move, and then it goes along. Or that goes
    away, or can't be used any more, and then it closes and says so.

    It gives back the two properties to pass on. */
export function useHanging({ on, isOpen: given, onOpenChange, isOff = false }: HangingProps) {
  const [own, setOwn] = useState(false)
  const wants = given ?? own
  const isOpen = wants && !isOff
  const change = (now: boolean) => {
    setOwn(now)
    onOpenChange?.(now)
  }

  const isThere = useEffectEvent(() => on()?.isConnected ?? false)
  const place = useEffectEvent(() => on()?.getBoundingClientRect())
  const isStillOpen = useEffectEvent(() => isOpen)
  const close = useEffectEvent(() => {
    change(false)
  })

  useEffect(() => {
    if (!isOpen) return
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

  // So that it doesn't open by itself when it can be used again.
  const isHeldBack = wants && isOff
  useEffect(() => {
    if (isHeldBack) close()
  }, [isHeldBack])

  return { isOpen, onOpenChange: change }
}

/** Whether a menu or a small window has a button that is off. */
export function isOff(button: ReactElement | undefined): boolean {
  return (button?.props as CanBeOff | undefined)?.off !== undefined
}

/** What React Aria asks where the focus goes back to. It proposes what had it before, if
    that is still there. The last one is the page itself: its `<main>` needs `tabIndex={-1}`. */
export function focusAfter(returnTo: ReturnTo | undefined) {
  return ({ defaultTarget }: { defaultTarget: Element | null }): HTMLElement | null => {
    if (defaultTarget instanceof HTMLElement) return defaultTarget
    return returnTo?.() ?? document.querySelector('main')
  }
}
