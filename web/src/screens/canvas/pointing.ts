import { useEffect, useRef } from 'react'
import { thisWindow } from '../../store/carrier.ts'
import type { Store } from '../../store/store.ts'
import type { On } from '../../wire/On.ts'

// What is selected on a canvas goes to the server, so that "make this bigger" means something to an agent that
// works in another program. It is in no history, and gone when nothing is selected.

/** Somebody who pulls a frame around things selects many on the way. */
const RESTS = 300

/** Gets what is selected. */
export type Points = (on: On[]) => void

/** Tells of a selection once it has stood for a moment, and once when it ends. */
export function usePointing(point: Points | undefined, on: readonly On[]): void {
  const said = useRef('[]')
  /** The window went away, and nobody has been back in it. */
  const isAway = useRef(false)
  const now = JSON.stringify(on)
  useEffect(() => {
    if (!point || now === said.current) return
    const say = () => {
      if (isAway.current) return
      said.current = now
      point(JSON.parse(now) as On[])
    }
    if (now === '[]') {
      say()
      return
    }
    const rests = setTimeout(say, RESTS)
    return () => { clearTimeout(rests) }
  }, [point, now])
  useEffect(() => () => {
    if (!point || said.current === '[]') return
    said.current = '[]'
    point([])
  }, [point])
  // The red button only hides the first window, and its page stays as it is. What is selected there is over all the
  // same, until somebody is back in it.
  useEffect(() => {
    if (!point || now === '[]') return
    const say = (its: string) => {
      if (its === said.current) return
      said.current = its
      point(JSON.parse(its) as On[])
    }
    const back = () => {
      isAway.current = false
      say(now)
    }
    const leave = ({ detail }: Event & { detail?: unknown }) => {
      // The store may hear of it after this.
      queueMicrotask(() => {
        const { how, state } = (detail ?? {}) as { how?: unknown; state?: unknown }
        isAway.current = how !== 'stayed' && state !== 'needs_you'
        say(isAway.current ? '[]' : now)
      })
    }
    window.addEventListener('nonlinear:leaving', leave)
    window.addEventListener('focus', back)
    return () => {
      window.removeEventListener('nonlinear:leaving', leave)
      window.removeEventListener('focus', back)
    }
  }, [point, now])
}

/** One after the other, or a slow "nothing" could take back what was selected after it. Nobody waits for it, and a
    selection that doesn't arrive is only one that an agent isn't told of. */
export function pointsIn(store: Store, canvas: number): Points {
  let before: Promise<unknown> = Promise.resolve()
  return (on) => {
    before = before.then(() => store.call({ window: { point_at: { canvas, window: thisWindow, on } } })).catch(() => undefined)
  }
}
