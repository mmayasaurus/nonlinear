import { useEffect, useEffectEvent } from 'react'
import { toast } from '../../parts/toast.tsx'

/** What somebody typed here goes with its page or its window. So it is named on the way out, or it
    would be gone without a word. `left`: the words that nobody has, and why, or `null`. */
export function useNotSaved(left: () => { words: string; why: string } | null) {
  const say = useEffectEvent(() => {
    const its = left()
    if (its && its.words.trim() !== '') toast({ text: `“${its.words.trim()}” wasn’t saved`, note: its.why })
  })
  useEffect(() => () => { say() }, [])
}
