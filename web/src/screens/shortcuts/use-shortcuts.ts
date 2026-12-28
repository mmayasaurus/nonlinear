import { useEffect, useEffectEvent, useRef } from 'react'
import { readKey, type Does, type Where } from '../../keys.ts'

/** Something to write in. A box to tick is an `input` too, but nobody types there. */
const WRITING =
  'textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], ' +
  'input:not([type=checkbox], [type=radio], [type=button], [type=range])'

/** Listens to the shortcuts, once for the whole window. `where` is asked at each key, and
    never while something is open over the page: then no shortcut counts. `act` does it, and
    says whether it did. If not, the key goes on to the page.

    `where` has to go by where the focus is, and not by which page is shown: `list` only
    while the focus is on an issue of a list or a board, or some are selected. Otherwise the
    arrows, J, K and X would act from every button and choice on that page.

    It hears a key last. What a part has used itself, and what `restKeys` holds back, doesn't
    get here. */
export function useShortcuts(where: () => Exclude<Where, 'dialog'>, act: (does: Does) => boolean) {
  const begun = useRef<number>(undefined)
  const onKey = useEffectEvent((event: KeyboardEvent) => {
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
    if (read.took || (read.does && act(read.does))) event.preventDefault()
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      onKey(event)
    }
    window.addEventListener('keydown', listen)
    return () => {
      window.removeEventListener('keydown', listen)
    }
  }, [])
}
