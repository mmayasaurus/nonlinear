import { useEffect, useEffectEvent, useRef } from 'react'
import { readKey, type Does, type Where } from '../../keys.ts'
import { focused } from '../../parts/hanging.ts'
import { isComposing } from '../../parts/composing.ts'

/** Something to write in. A box to tick is an `input` too, but nobody types there. */
export const WRITING =
  'textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], ' +
  'input:not([type=checkbox], [type=radio], [type=button], [type=range])'

/** Listens to the shortcuts, once for the whole window. `where` is asked at each key, and
    never while something is open over the page: then no shortcut counts. `act` does it, and
    says whether it did. If not, the key goes on to the page.

    `where` has to go by where the focus is, and not by which page is shown: `list` only
    while the focus is on an issue of a list or a board, or some are selected. Otherwise the
    arrows, J, K and X would act from every button and choice on that page.

    It hears a key last. What a part has used itself, and what `restKeys` holds back, doesn't
    get here. Only what comes after G it hears first: a row would take some of those letters for
    itself, and whoever pressed G wants to go somewhere and not to change an issue. */
export function useShortcuts(where: () => Exclude<Where, 'dialog'>, act: (does: Does) => boolean) {
  const begun = useRef<number>(undefined)
  const read = (event: KeyboardEvent) =>
    readKey(event, {
      // Touching up a picture is a layer of its own, too.
      where: document.querySelector('.veil, .pop, .picture-editor') !== null ? 'dialog' : where(),
      // React Aria sends each key in a search on to the line that is marked. It is still typed.
      isTyping: [event.composedPath()[0], focused(document.activeElement)].some((at) => at instanceof Element && at.closest(WRITING) !== null),
      begun: begun.current,
      now: event.timeStamp,
    })
  const onFirst = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) {
      begun.current = undefined
      return
    }
    if (isComposing(event) || begun.current === undefined) return
    const { does, took, begun: since } = read(event)
    // Anything else goes its usual way, and comes back here at the end of it.
    if (!took) return
    begun.current = since
    event.preventDefault()
    event.stopImmediatePropagation()
    if (does) act(does)
  })
  const onLast = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) {
      begun.current = undefined
      return
    }
    const { does, took, begun: since } = read(event)
    begun.current = since
    if (!took && !(does && act(does))) return
    event.preventDefault()
  })
  useEffect(() => {
    const first = (event: KeyboardEvent) => {
      onFirst(event)
    }
    const last = (event: KeyboardEvent) => {
      onLast(event)
    }
    window.addEventListener('keydown', first, true)
    window.addEventListener('keydown', last)
    return () => {
      window.removeEventListener('keydown', first, true)
      window.removeEventListener('keydown', last)
    }
  }, [])
}
