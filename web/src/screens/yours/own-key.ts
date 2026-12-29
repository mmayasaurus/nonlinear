import { useEffect, useEffectEvent } from 'react'
import { isComposing } from '../../parts/composing.ts'
import { WRITING } from '../shortcuts/use-shortcuts.ts'

/** A key of a page of ours, by where it is on the keyboard: with ⌥ a letter gives another sign.
    It counts as every shortcut does: not while somebody writes, and not behind anything that is
    open. `act` says whether it did something.

    Once the list of shortcuts has it (`web/src/keys.ts`), the window hears it, and this goes. */
export function useOwnKey(code: string, alt: boolean, act: (() => boolean) | undefined) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || isComposing(event)) return
    if (event.code !== code || event.altKey !== alt || event.metaKey || event.ctrlKey || event.shiftKey) return
    if (event.target instanceof Element && event.target.closest(WRITING)) return
    if (document.querySelector('.veil, .pop') !== null) return
    if (act?.()) event.preventDefault()
  })
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      onKey(event)
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
    }
  }, [])
}
