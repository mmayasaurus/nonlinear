import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Update } from './count.ts'

export class Editing {
  readonly start: string
  private pending: Update[] = []

  constructor(start: string) {
    this.start = start
  }

  /** On the input path keep only references. A run of typing needs just its two ends. */
  write(shown: string, typed: string) {
    const previous = this.pending.at(-1)
    if (previous?.typed === shown) previous.typed = typed
    else this.pending.push({ shown, typed })
  }

  take() {
    const updates = this.pending
    this.pending = []
    return updates
  }
}

/** A trip to the bar or a menu belongs to the same edit. Saving a draft,
    including a failed save, must not move the beginning of the comparison. */
export function useEditing(root: RefObject<HTMLElement | null>, text: string, pending: boolean) {
  const [session, setSession] = useState<Editing>()
  const [inside, setInside] = useState(false)
  const [held, hold] = useState<string>()
  const foot = useRef<HTMLElement>(null)
  const blockAt = useRef<((offset: number) => HTMLElement | undefined) | null>(null)
  if (session && !inside && !pending) setSession(undefined)
  useEffect(() => {
    if (!inside) return
    const leave = ({ target }: Event) => {
      if (!(target instanceof Element) || root.current?.contains(target) === true || foot.current?.contains(target) === true) return
      if (!target.closest('.pop, .veil, .guide')) setInside(false)
    }
    document.addEventListener('focusin', leave, true)
    document.addEventListener('pointerdown', leave, true)
    return () => {
      document.removeEventListener('focusin', leave, true)
      document.removeEventListener('pointerdown', leave, true)
    }
  }, [inside, root])
  const shown = held ?? text
  const begin = () => {
    setInside(true)
    if (session) return session
    const newSession = new Editing(shown)
    setSession(newSession)
    return newSession
  }
  const typed = (next: string, previous = shown) => {
    begin().write(previous, next)
    if (held !== undefined) hold(undefined)
  }
  /** Another text comes into the same place. What is counted begins anew with it. */
  const end = () => {
    setInside(false)
    setSession(undefined)
    hold(undefined)
  }
  return { begin, typed, hold, end, session, foot, root, shown, blockAt }
}
