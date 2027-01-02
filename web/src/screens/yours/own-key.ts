import { usePaneActive } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent } from 'react'
import { letterOf } from '../../keys.ts'
import { isComposing } from '../../parts/composing.ts'
import { WRITING } from '../shortcuts/use-shortcuts.ts'

/** `letter`: a key by what it writes, as every shortcut goes by. `place`: a key with ⌥, by where it is
    on the keyboard, because with ⌥ it writes another sign. */
export type OwnKey = { letter: string } | { place: string }

/** A key of a page of ours. It counts as every shortcut does: not while somebody writes, and not behind anything that is
    open. `act` says whether it did something.

    Once the list of shortcuts has it (`web/src/keys.ts`), the window hears it, and this goes. */
export function useOwnKey(own: OwnKey, act: (() => boolean) | undefined) {
  const paneActive = usePaneActive()
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!paneActive) return
    if (event.defaultPrevented || event.repeat || isComposing(event)) return
    if ('place' in own ? event.code !== own.place : letterOf(event) !== own.letter) return
    if (event.altKey !== ('place' in own) || event.metaKey || event.ctrlKey || event.shiftKey) return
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
