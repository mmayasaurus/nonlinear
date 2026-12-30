import { createContext, useEffectEvent, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'

/** What stands around a chat can say where the focus goes when the chat leaves, and whether
    whoever sits here asked for that. */
export const ChatLeaving = createContext<{ returnTo?: ReturnTo; isOwn?: () => boolean } | undefined>(undefined)

/** For a button that turns itself off with the focus on it, as "Send" does once the line is empty
    again: then the focus goes where `returnTo` says. It gives the `ref` for what stands around it. */
export function useKeepsFocus<E extends HTMLElement>(isDisabled: boolean, returnTo: ReturnTo): RefObject<E | null> {
  const box = useRef<E>(null)
  const where = useEffectEvent(() => returnTo())
  useLayoutEffect(() => {
    if (isDisabled && box.current?.contains(document.activeElement)) where()?.focus()
  }, [isDisabled])
  return box
}

/** Around something that goes away by itself, also while it has the focus. `returnTo` has that then. */
export function Goes({ returnTo, children }: { returnTo: ReturnTo; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return <div ref={box} className="chat-goes">{children}</div>
}
