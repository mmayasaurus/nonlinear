import { useState } from 'react'

/** For a choice that is saved at once: what was picked last, until the page shows it. A second
    choice right after the first goes on from there, and says that as what it saw. Otherwise it
    would name what stood there before both, and the server would ask about a change of the
    owner's own, or one of the two would be lost.

    `now` is what counts at this moment. `sent(to)` right where a choice is sent, `failed()` if
    the server says no: then what is there shows again. */
export function useGoesOn<V>(shown: V, isSame: (a: V, b: V) => boolean = Object.is) {
  const [last, setLast] = useState<{ to: V } | null>(null)
  if (last && isSame(last.to, shown)) setLast(null)
  return {
    now: last ? last.to : shown,
    sent: (to: V) => {
      setLast({ to })
    },
    failed: () => {
      setLast(null)
    },
  }
}
