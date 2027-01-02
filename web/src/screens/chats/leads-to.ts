import { useCallback, useEffect, useRef, type RefObject } from 'react'

/** Who may be taken away from where they are: anybody, whoever is on the button at the top that led
    there, or only who is nowhere any more. */
type Takes = 'always' | 'from the top' | 'from nowhere'

/** Whether nothing has the keyboard but the page itself, or something that nobody sees any more. */
export function isNowhere(): boolean {
  const has = document.activeElement
  return !has || has === document.body || has.matches('main') || getComputedStyle(has).visibility === 'hidden'
}
/** Whether the keyboard is in this chat, and it can be seen. */
export function hasKeyboard(chat: number): boolean {
  const has = document.activeElement
  return has?.closest(`[data-stand="${String(chat)}"]`) != null && !isNowhere()
}

/** Gives the keyboard to the line of a chat, once it is on the page. That can take a few
    pictures: Dockview shows a chat only with the next one, and a menu that closes gives the
    focus back to its button first. */
export function useLeadsTo(root: RefObject<HTMLElement | null>) {
  const lineOf = useCallback((chat: number) =>
    root.current?.querySelector<HTMLElement>(`[data-stand="${String(chat)}"] .chat-write textarea`) ?? null, [root])
  const newChat = useCallback(() =>
    root.current?.querySelector<HTMLElement>('.chats-head .button-primary') ?? root.current?.closest<HTMLElement>('main') ?? null, [root])
  const next = useRef(0)
  /** Whether the next key or press ends it. Whoever is nowhere goes on typing there. */
  const canEnd = useRef(true)
  const isLeading = useRef(false)
  const stop = useCallback(() => {
    cancelAnimationFrame(next.current)
    isLeading.current = false
  }, [])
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
    isLeading.current = true
    let left = 300
    /** The button of the menu in which this was chosen. A menu that has closed gives the focus back
        to it, and on a busy Mac that can take many pictures. */
    const opener = (root.current?.closest('.window-pane') ?? document).querySelector<HTMLElement>('[aria-haspopup][aria-expanded=true]')
    let rests = 0
    const go = () => {
      left -= 1
      const to = find()
      if (to?.closest('[data-background]')) {
        isLeading.current = false
        return
      }
      // Dockview calls the box of each floating chat a dialog, and that one is always there.
      if (document.querySelector('[role=menu], [role=dialog]:not(.dv-resize-container)')) rests = 3
      else if (rests > 0) rests -= 1
      else if (to && getComputedStyle(to).visibility === 'visible') {
        isLeading.current = false
        // As long as that button is there, nobody is lost.
        if (takes === 'from nowhere' && opener?.isConnected && getComputedStyle(opener).visibility === 'visible') return
        const has = document.activeElement
        // Whoever goes along the tabs stays there.
        const isAtTop = has !== null && has.closest('.chats-head') !== null && !has.matches('[role=tab]')
        if (takes === 'always' || isNowhere() || (takes === 'from the top' && isAtTop)) to.focus()
        return
      }
      if (left > 0) next.current = requestAnimationFrame(go)
      else isLeading.current = false
    }
    next.current = requestAnimationFrame(go)
  }, [root, stop])
  return {
    newChat,
    leadTo: useCallback((chat: number) => { lead(() => lineOf(chat), 'always') }, [lead, lineOf]),
    leadFromTop: useCallback((chat: number) => { lead(() => lineOf(chat), 'from the top') }, [lead, lineOf]),
    /** After one was put away or closed. Without another one on the page to "New chat". */
    leadIfLost: useCallback((chat: number | null) => { lead(chat === null ? newChat : () => lineOf(chat), 'from nowhere') }, [lead, lineOf, newChat]),
    /** After `gone` went away by itself, to the trash or in another window: to the page, and not to
        another chat or its tab. Whoever is in the middle of a sentence would go on in there. */
    leadToPage: useCallback((gone: number, page: HTMLElement | null) => { lead(() => (hasKeyboard(gone) ? null : page), 'from nowhere') }, [lead]),
    /** Whether the keyboard is on its way somewhere. */
    isLeading: useCallback(() => isLeading.current, []),
  }
}
