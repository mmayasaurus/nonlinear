import { useCallback, useEffect, useRef } from 'react'

/** Who may be taken away from where they are: anybody, whoever is on the button at the top that led
    there, or only who is nowhere any more. */
type Takes = 'always' | 'from the top' | 'from nowhere'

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
  const lead = useCallback((chat: number, takes: Takes) => {
    stop()
    let left = 300
    /** The button of the menu in which this was chosen. A menu that has closed gives the focus back
        to it, and on a busy Mac that can take many pictures. */
    const opener = document.querySelector<HTMLElement>('[aria-haspopup][aria-expanded=true]')
    let rests = 0
    const go = () => {
      left -= 1
      const line = document.querySelector<HTMLElement>(`[data-stand="${String(chat)}"] .chat-write textarea`)
      if (document.querySelector('[role=menu], [role=dialog]')) rests = 3
      else if (rests > 0) rests -= 1
      else if (line && getComputedStyle(line).visibility === 'visible') {
        // As long as that button is there, nobody is lost.
        if (takes === 'from nowhere' && opener?.isConnected && getComputedStyle(opener).visibility === 'visible') return
        const has = document.activeElement
        const isNowhere = !has || has === document.body || has.matches('main') || getComputedStyle(has).visibility === 'hidden'
        // Whoever goes along the tabs stays there.
        const isAtTop = has !== null && has.closest('.chats-head') !== null && !has.matches('[role=tab]')
        if (takes === 'always' || isNowhere || (takes === 'from the top' && isAtTop)) line.focus()
        return
      }
      if (left > 0) next.current = requestAnimationFrame(go)
    }
    next.current = requestAnimationFrame(go)
  }, [stop])
  return {
    leadTo: useCallback((chat: number) => { lead(chat, 'always') }, [lead]),
    leadFromTop: useCallback((chat: number) => { lead(chat, 'from the top') }, [lead]),
    leadIfLost: useCallback((chat: number) => { lead(chat, 'from nowhere') }, [lead]),
  }
}
