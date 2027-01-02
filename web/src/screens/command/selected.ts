import { usePaneActive } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent } from 'react'

/** The issues that are selected on the open screen, for the command menu. */
export interface Selected {
  ids: readonly string[]
  onNone: () => void
}

/** Of the screen that is open. Only the pane with the keys registers its selection. */
let current: Selected | undefined

/** Tells the command menu which issues are selected here, so that it does what it does with all
    of them. For every screen on which several can be selected. The page can't say it by itself:
    a long list draws only the lines in sight.

    Which single issue somebody is at, the menu sees without this: from the address, or from the
    line that has the focus, by its `data-issue`. */
export function useSelected(ids: readonly string[], onNone: () => void) {
  const none = useEffectEvent(onNone)
  const all = usePaneActive() ? ids.join(' ') : ''
  useEffect(() => {
    if (all === '') return
    const mine: Selected = { ids: all.split(' '), onNone: () => { none() } }
    current = mine
    return () => {
      if (current === mine) current = undefined
    }
  }, [all])
}

export const selectedNow = (): Selected | undefined => current
