import { activeScreen } from '../../parts/panes/active.ts'
import { useEffect, useRef, type RefObject } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'

const visible = (...places: string[]) =>
  places.map((one) => activeScreen().querySelector<HTMLElement>(one)).find((one) => one?.checkVisibility() === true)

/** What is open in the list, or the list. Where there is no room for one, what is open. */
export const toList: ReturnTo = () => visible('.folder-list [aria-current]', '.folder-list [role=treegrid]', '.folder-open')
/** What is open. In a small window that shows only the list, it is the list. */
export const toOpen: ReturnTo = () => visible('.folder-open', '.folder-list [role=treegrid]')

export const isNowhere = () => {
  const { activeElement: has } = document
  return has === null || has === document.body || !has.checkVisibility()
}

/** For a button that turns itself off with what it does, such as "Save": nothing can have the focus
    there then, and `returnTo` says who has it. It gives back the `ref` for what is around it. */
export function useTurnsOff<E extends HTMLElement>(returnTo: ReturnTo): RefObject<E | null> {
  const box = useRef<E>(null)
  const had = useRef<Element | null>(null)
  useEffect(() => {
    const { current: around } = box
    if (!around) return
    const come = ({ target }: FocusEvent) => {
      had.current = target instanceof Element ? target : null
    }
    const leave = ({ target }: FocusEvent) => {
      if (!(target instanceof Element && target.matches(':disabled'))) had.current = null
    }
    around.addEventListener('focusin', come)
    around.addEventListener('focusout', leave)
    return () => {
      around.removeEventListener('focusin', come)
      around.removeEventListener('focusout', leave)
    }
  }, [])
  // After each picture: only then it is known whether it is off.
  useEffect(() => {
    if (had.current?.matches(':disabled') !== true || !box.current?.contains(had.current)) return
    if (!isNowhere() && document.activeElement !== had.current) return
    had.current = null
    returnTo()?.focus()
  })
  return box
}
