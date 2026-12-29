import { useRef, useState } from 'react'

// The server says yes before the page has the new list. For that moment the old button is still
// there, and a second press on it would be sent once more.

interface Done<T> {
  one: T
  /** The first event of what the server did. */
  event: number
}

export interface UntilShown<T> {
  /** What was done, and isn't on the page yet. For whatever shows that something is on its way. */
  done: readonly T[]
  /** Notes it: right in the `then` of the call. `event` is what the call gave. */
  note: (one: T, event: number | undefined) => void
  /** The same as `done`, but as it is at this moment: a press can come before the next draw. */
  has: (isIt: (one: T) => boolean) => boolean
}

/** Keeps what was done until the page shows it. `at`: of which moment the answer is that the page
    goes by, as `useAnswer` gives it. */
export function useUntilShown<T>(at: number | undefined): UntilShown<T> {
  const [all, setAll] = useState<readonly Done<T>[]>([])
  const now = useRef(all)
  const isLeft = ({ event }: Done<T>) => at === undefined || at < event
  if (!all.every(isLeft)) setAll(all.filter(isLeft))
  return {
    done: all.filter(isLeft).map(({ one }) => one),
    note: (one, event) => {
      if (event === undefined) return
      now.current = [...now.current, { one, event }]
      setAll(now.current)
    },
    has: (isIt) => now.current.some((done) => isLeft(done) && isIt(done.one)),
  }
}
