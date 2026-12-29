import { useState } from 'react'

/** A value as it was when its choices opened. An agent can change it while they are open, and
    then the change still says what the owner saw, so that the server can ask about it. Also if
    the owner chooses just what they saw: that is a change by then. */
export function useAsSeen<T>(value: T) {
  const [seen, setSeen] = useState<{ value: T } | null>(null)
  return {
    from: seen ? seen.value : value,
    onOpenChange: (isOpen: boolean) => {
      setSeen(isOpen ? { value } : null)
    },
    /** For a list in which several are chosen: what was chosen here is no surprise to the next one. */
    chose: (now: T) => {
      setSeen((was) => was && { value: now })
    },
  }
}
