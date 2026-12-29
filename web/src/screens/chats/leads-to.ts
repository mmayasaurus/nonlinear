import { useCallback, useEffect, useRef } from 'react'

/** Who may be taken away from where they are: anybody, whoever is on the button at the top that led
    there, or only who is nowhere any more. */
type Takes = 'always' | 'from the top' | 'from nowhere'

const lineOf = (chat: number) => document.querySelector<HTMLElement>(`[data-stand="${String(chat)}"] .chat-write textarea`)

const newChat = () => document.querySelector<HTMLElement>('.chats-head .button-primary')

/** Gives the keyboard to the line of a chat, once it is on the page. That can take a few
    pictures: Dockview shows a chat only with the next one, and a menu that closes gives the
    focus back to its button first. */
export function useLeadsTo() {
  const next = useRef(0)
  /** Whether the next key or press ends it. Whoever is nowhere goes on typing there. */
  const canEnd = useRef(true)
  const stop = useCallback(() => { cancelAnimationFrame(next.current) }, [])
  useEffect(() => {
    // Whoever goes on somewhere else in the meantime stays there.
    const listening = new AbortController()
    for (const what of ['keydown', 'pointerdown'] as const) window.addEventListener(what, () => { if (canEnd.current) stop() }, { capture: true, signal: listening.signal })
    return () => {
      stop()
      listening.abort()
    }
  }, [stop])
  const lead = useCallback((find: () => HTMLElement | null, takes: Takes) => {
    stop()
    canEnd.current = takes !== 'from nowhere'
    let left = 300
    /** The button of the menu in which this was chosen. A menu that has closed gives the focus back
        to it, and on a busy Mac that can take many pictures. */
    const opener = document.querySelector<HTMLElement>('[aria-haspopup][aria-expanded=true]')
    let rests = 0
    const go = () => {
      left -= 1
      const to = find()
      if (document.querySelector('[role=menu], [role=dialog]')) rests = 3
      else if (rests > 0) rests -= 1
      else if (to && getComputedStyle(to).visibility === 'visible') {
        // As long as that button is there, nobody is lost.
        if (takes === 'from nowhere' && opener?.isConnected && getComputedStyle(opener).visibility === 'visible') return
        const has = document.activeElement
        const isNowhere = !has || has === document.body || has.matches('main') || getComputedStyle(has).visibility === 'hidden'
        // Whoever goes along the tabs stays there.
        const isAtTop = has !== null && has.closest('.chats-head') !== null && !has.matches('[role=tab]')
        if (takes === 'always' || isNowhere || (takes === 'from the top' && isAtTop)) to.focus()
        return
      }
      if (left > 0) next.current = requestAnimationFrame(go)
    }
    next.current = requestAnimationFrame(go)
  }, [stop])
  return {
    leadTo: useCallback((chat: number) => { lead(() => lineOf(chat), 'always') }, [lead]),
    leadFromTop: useCallback((chat: number) => { lead(() => lineOf(chat), 'from the top') }, [lead]),
    /** After one was put away or closed. Without another one on the page to "New chat". */
    leadIfLost: useCallback((chat: number | null) => { lead(chat === null ? newChat : () => lineOf(chat), 'from nowhere') }, [lead]),
    /** After `gone` went to the trash, here or in another window. Somebody may be in the middle of a
        word, so this leads to the tab of the other one, and not to its line: there Enter would
        send what was meant for the one that is gone. */
    leadToTab: useCallback((chat: number | null, gone: number) => {
      lead(() => {
        if (document.querySelector(`[data-stand="${String(gone)}"]`)) return null
        return chat === null ? newChat() : document.querySelector<HTMLElement>(`[data-tab="${String(chat)}"]`)
      }, 'from nowhere')
    }, [lead]),
  }
}
