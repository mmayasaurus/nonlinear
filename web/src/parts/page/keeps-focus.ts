import { useLayoutEffect, useRef, type RefObject } from 'react'
import { restKeys, type ReturnTo } from '../hanging.ts'

/** What in a text can have the focus: a link, a table that scrolls, a button. */
const REACHED = 'a, button, [role=link], [tabindex]'

/** What had the focus, so that the same thing can be found in the text as it is drawn next. */
interface Had {
  one: Element
  /** What it says or is called. */
  said: string
  /** Which one it was of those that say the same. */
  nth: number
}

/** A table goes by its label: what is in it is just what changes. */
const saidBy = (one: Element) => `${one.tagName} ${one.getAttribute('aria-label') ?? one.textContent}`
/** What the page itself has put into the text, or beside it, knows by itself where the focus goes. The answer to one
    question is never that to another, whatever its words are. */
const isOurs = (one: Element) => one.closest('.markdown-slot, .suggested-list') === null
const reachedIn = (box: Element) => [...box.querySelectorAll<HTMLElement>(REACHED)].filter(isOurs)

/** For a text that is drawn anew when somebody else changes it, as with the marks of a change. A
    link or a table in it that had the focus is another element then, and nothing would have the
    focus. The same link or table gets it again, and if it is gone, `returnTo` says who. It gives
    back the `ref` for what stands around the text and stays. */
export function useKeepsFocus(returnTo: ReturnTo): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null)
  const where = useRef(returnTo)
  useLayoutEffect(() => {
    where.current = returnTo
  })
  useLayoutEffect(() => {
    const { current: around } = box
    if (!around) return
    let had: Had | null = null
    const come = ({ target }: FocusEvent) => {
      had = null
      if (!(target instanceof Element) || !isOurs(target)) return
      const said = saidBy(target)
      had = { one: target, said, nth: reachedIn(around).filter((one) => saidBy(one) === said).indexOf(target as HTMLElement) }
    }
    const leave = ({ target }: FocusEvent) => {
      // One that goes is still what somebody was at. Any other was left.
      queueMicrotask(() => {
        if (target instanceof Element && target.isConnected && target !== document.activeElement && had?.one === target) had = null
      })
    }
    const look = () => {
      if (!had || had.one.isConnected) return
      const { said, nth } = had
      had = null
      const has = document.activeElement
      if (has !== null && has !== document.body) return
      const same = reachedIn(around).filter((one) => saidBy(one) === said)
      const it = same[nth] ?? same.at(-1)
      if (it) {
        it.focus({ preventScroll: true })
        return
      }
      restKeys()
      where.current()?.focus()
    }
    // The text can also be drawn anew by itself: when it is its turn.
    const pieces = new MutationObserver(look)
    pieces.observe(around, { childList: true, subtree: true })
    around.addEventListener('focusin', come)
    around.addEventListener('focusout', leave)
    return () => {
      pieces.disconnect()
      around.removeEventListener('focusin', come)
      around.removeEventListener('focusout', leave)
    }
  }, [])
  return box
}
