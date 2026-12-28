import { useState } from 'react'

/** For a choice that is saved at once: what was picked last, until the page shows it. A second
    choice right after the first goes on from there, and says that as what it saw. Otherwise it
    would name what stood there before both, and the server would ask about a change of the
    owner's own, or one of the two would be lost.

    `now` is what counts at this moment. `sent(to)` right where a choice is sent. It gives back
    what to call when the server has answered, with a yes or a no: from then on the page shows
    what is there, also if the server made something else of it than was picked. A later
    choice that is still on its way stays. */
export function useGoesOn<V>(shown: V, isSame: (a: V, b: V) => boolean = Object.is) {
  const [last, setLast] = useState<{ to: V } | null>(null)
  if (last && isSame(last.to, shown)) setLast(null)
  return {
    now: last ? last.to : shown,
    sent: (to: V) => {
      const mine = { to }
      setLast(mine)
      return () => {
        setLast((still) => (still === mine ? null : still))
      }
    },
  }
}
