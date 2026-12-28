import { useEffect, useEffectEvent, useRef } from 'react'
import { readKey, type Does, type Where } from '../../keys.ts'
import { isComposing } from '../../parts/composing.ts'
import { areKeysResting } from '../../parts/hanging.ts'

/** Something to write in. A box to tick is an `input` too, but nobody types there. */
const WRITING =
  'textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], ' +
  'input:not([type=checkbox], [type=radio], [type=button], [type=range])'

/** Whether a `Picker` that is closed would take this key. A letter picks its next choice that
    begins with it, so C at the status of an issue would cancel it. */
const isForPicker = ({ key, metaKey, ctrlKey, altKey, target }: KeyboardEvent) =>
  key.length === 1 && key !== ' ' && !metaKey && !ctrlKey && !altKey && target instanceof Element && target.closest('.picker-button') !== null

/** Listens to the shortcuts, once for the whole window. `where` is asked at each key, and
    never while something is open over the page: then no shortcut counts. `act` does it, and
    says whether it did. If not, the key goes on to the page.

    `where` has to go by where the focus is, and not by which page is shown: `list` only
    while the focus is on an issue of a list or a board, or some are selected. Otherwise the
    arrows, J, K and X would act from every button and choice on that page.

    It hears a key last. What a part has used itself, and what `restKeys` holds back, doesn't
    get here. Two things it hears first. What comes after G: a row would take some of those
    letters for itself, and whoever pressed G wants to go somewhere and not to change an issue.
    And a letter at a closed `Picker`, which only gets those that are no shortcut there. */
export function useShortcuts(where: () => Exclude<Where, 'dialog'>, act: (does: Does) => boolean) {
  const begun = useRef<number>(undefined)
  const read = (event: KeyboardEvent) =>
    readKey(event, {
      where: document.querySelector('.veil, .pop') !== null ? 'dialog' : where(),
      isTyping: event.target instanceof Element && event.target.closest(WRITING) !== null,
      begun: begun.current,
      now: event.timeStamp,
    })
  const onFirst = useEffectEvent((event: KeyboardEvent) => {
    if (isComposing(event)) return
    const atPicker = isForPicker(event) && !areKeysResting()
    if (begun.current === undefined && !atPicker) return
    const { does, took, begun: since } = read(event)
    // Anything else goes its usual way, and comes back here at the end of it.
    if (!took && !(atPicker && (since !== undefined || (does && act(does))))) return
    begun.current = since
    event.preventDefault()
    event.stopImmediatePropagation()
    if (took && does) act(does)
  })
  const onLast = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) {
      begun.current = undefined
      return
    }
    const { does, begun: since } = read(event)
    begun.current = since
    if (does && act(does)) event.preventDefault()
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
