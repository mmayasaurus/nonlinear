import { useCallback, useEffect, useRef } from 'react'

/** Gives the keyboard to the line of a chat, once it is on the page. That can take a few
    pictures: Dockview shows a chat only with the next one, and a menu that closes gives the
    focus back to its button first. */
export function useLeadsTo() {
  const next = useRef(0)
  const stop = useCallback(() => { cancelAnimationFrame(next.current) }, [])
  useEffect(() => {
    // Whoever goes on somewhere else in the meantime stays there.
    const listening = new AbortController()
    for (const what of ['keydown', 'pointerdown'] as const) window.addEventListener(what, stop, { capture: true, signal: listening.signal })
    return () => {
      stop()
      listening.abort()
    }
  }, [stop])
  const lead = useCallback((chat: number, isPolite: boolean) => {
    stop()
    let left = 60
    /** A menu that closes gives the focus back a picture later. */
    let rests = 0
    const go = () => {
      left -= 1
      const line = document.querySelector<HTMLElement>(`[data-stand="${String(chat)}"] .chat-write textarea`)
      if (document.querySelector('[role=menu], [role=dialog]')) rests = 3
      else if (rests > 0) rests -= 1
      else if (line && getComputedStyle(line).visibility === 'visible') {
        const has = document.activeElement
        const isFree = !has || has === document.body || has.matches('main') || (has.closest('.chats-head') !== null && !has.matches('[role=tab]')) || getComputedStyle(has).visibility === 'hidden'
        if (!isPolite || isFree) line.focus()
        return
      }
      if (left > 0) next.current = requestAnimationFrame(go)
    }
    next.current = requestAnimationFrame(go)
  }, [stop])
  return {
    leadTo: useCallback((chat: number) => { lead(chat, false) }, [lead]),
    /** Only from a button that led there, or if nothing has the focus. Whoever goes along the
        tabs stays there. */
    leadToIfFree: useCallback((chat: number) => { lead(chat, true) }, [lead]),
  }
}
