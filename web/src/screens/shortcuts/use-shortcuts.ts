import { useEffect, useEffectEvent, useRef } from 'react'
import { LINGERS, readKey, type Does, type Where } from '../../keys.ts'

/** Something to write in. A box to tick is an `input` too, but nobody types there. */
const WRITING =
  'textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], ' +
  'input:not([type=checkbox], [type=radio], [type=button], [type=range])'

/** Listens to the shortcuts, once for the whole window. `where` is asked at each key, and
    never while something is open over the page: then no shortcut counts. `act` does it, and
    says whether it did. If not, the key goes on to the page.

    It hears a key last. What a part has used itself, and what `restKeys` holds back, doesn't
    get here. Only the letter after G it hears first: a list would take some of them for itself,
    and whoever pressed G wants to go somewhere and not to change an issue. */
export function useShortcuts(where: () => Exclude<Where, 'dialog'>, act: (does: Does) => boolean) {
  const begun = useRef<number>(undefined)
  const onKey = useEffectEvent((event: KeyboardEvent, isAfterG = false) => {
    if (event.defaultPrevented) {
      begun.current = undefined
      return
    }
    const isOpen = document.querySelector('.veil, .pop') !== null
    const read = readKey(event, {
      where: isOpen ? 'dialog' : where(),
      isTyping: event.target instanceof Element && event.target.closest(WRITING) !== null,
      begun: begun.current,
      now: event.timeStamp,
    })
    begun.current = read.begun
    // After G a letter is used up, also if it leads nowhere.
    if (read.took || (read.does && (act(read.does) || isAfterG))) event.preventDefault()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      onKey(event)
    }
    const listenFirst = (event: KeyboardEvent) => {
      const waits = begun.current !== undefined && event.timeStamp - begun.current <= LINGERS
      if (!waits || event.metaKey || event.key.length !== 1) return
      onKey(event, true)
      if (event.defaultPrevented) event.stopImmediatePropagation()
    }
    window.addEventListener('keydown', listenFirst, true)
    window.addEventListener('keydown', listen)
    return () => {
      window.removeEventListener('keydown', listenFirst, true)
      window.removeEventListener('keydown', listen)
    }
  }, [])
}
