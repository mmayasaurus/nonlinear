import { useEffect, useEffectEvent } from 'react'
import { toast } from '../../parts/toast.tsx'
import { words } from '../../store/words.ts'

/** The Mac can close a window without unmounting the page. Answer after the store, for
    changes that only the field knows about. A second Quit goes through all the same. */
export function useStay(hasChanges: () => boolean, note: string) {
  const leave = useEffectEvent((event: Event) => {
    const { detail } = event as CustomEvent<{ how: string; state?: string }>
    if (detail.how === 'last' || !hasChanges()) return
    detail.state = 'needs_you'
    if (detail.how === 'begin') toast({ text: words.windowStays, note, icon: 'blocked' })
  })
  useEffect(() => {
    window.addEventListener('nonlinear:leaving', leave)
    return () => { window.removeEventListener('nonlinear:leaving', leave) }
  }, [])
}

/** What somebody typed here goes with its page or its window. So it is named on the way out, or it
    would be gone without a word. `left`: the words that nobody has, and why, or `null`. */
export function useNotSaved(left: () => { words: string; why: string } | null, note: string) {
  useStay(() => (left()?.words.trim() ?? '') !== '', note)
  const say = useEffectEvent(() => {
    const its = left()
    if (its && its.words.trim() !== '') toast({ text: `“${its.words.trim()}” wasn’t saved`, note: its.why })
  })
  useEffect(() => () => { say() }, [])
}
