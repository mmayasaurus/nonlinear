import { useEffect, useRef, useState } from 'react'
import type { Store } from '../../store/store.ts'
import type { On } from '../../wire/On.ts'

// What is selected on a canvas goes to the server, so that "make this bigger" means something to an agent that
// works in another program. It is in no history, and gone when nothing is selected.

/** Somebody who pulls a frame around things selects many on the way. */
const RESTS = 300

/** `point` gets the selection with a word for this window: only the one that said it takes it back. */
export type Points = (window: string, on: On[]) => void

/** Tells of a selection once it has stood for a moment, and once when it ends. */
export function usePointing(point: Points | undefined, on: readonly On[]): void {
  const [window] = useState(() => crypto.randomUUID())
  const said = useRef('[]')
  const now = JSON.stringify(on)
  useEffect(() => {
    if (!point || now === said.current) return
    const say = () => {
      said.current = now
      point(window, JSON.parse(now) as On[])
    }
    if (now === '[]') {
      say()
      return
    }
    const rests = setTimeout(say, RESTS)
    return () => { clearTimeout(rests) }
  }, [point, window, now])
  useEffect(() => () => {
    if (!point || said.current === '[]') return
    said.current = '[]'
    point(window, [])
  }, [point, window])
}

/** One after the other, or a slow "nothing" could take back what was selected after it. Nobody waits for it, and a
    selection that doesn't arrive is only one that an agent isn't told of. */
export function pointsIn(store: Store, canvas: number): Points {
  let before: Promise<unknown> = Promise.resolve()
  return (window, on) => {
    before = before.then(() => store.call({ window: { point_at: { canvas, window, on } } })).catch(() => undefined)
  }
}
