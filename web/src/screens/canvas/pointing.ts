import { useEffect, useState } from 'react'
import type { Store } from '../../store/store.ts'
import type { On } from '../../wire/On.ts'

// What is selected on a canvas goes to the server, so that "make this bigger" means something to an agent that
// works in another program. It is in no history, and gone when nothing is selected.

/** Somebody who pulls a frame around things selects many on the way. */
const RESTS = 300

/** `point` gets the selection with a word for this window: only the one that said it takes it back. */
export type Points = (window: string, on: On[]) => void

export function usePointing(point: Points | undefined, on: readonly On[]): void {
  const [window] = useState(() => crypto.randomUUID())
  const now = JSON.stringify(on)
  useEffect(() => {
    if (!point || now === '[]') return
    const rests = setTimeout(() => { point(window, JSON.parse(now) as On[]) }, RESTS)
    return () => {
      clearTimeout(rests)
      point(window, [])
    }
  }, [point, window, now])
}

/** Nobody waits for it, and a selection that doesn't arrive is only one that an agent isn't told of. */
export const pointsIn = (store: Store, canvas: number): Points => (window, on) => {
  store.call({ window: { point_at: { canvas, window, on } } }).catch(() => undefined)
}
