import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { knotsOf, type Answer, type Asked } from './asked.ts'
import type { Knot } from './links.ts'
import type { Wanted } from './outline.ts'

/** What somebody asked to see: another filter, days instead of steps, "31 more". An answer to
    another question than the last one is old, however late it comes. */
const wishOf = ({ shown, wanted }: Pick<Asked, 'shown' | 'wanted'>) => ({ shown, wanted })
type Wish = ReturnType<typeof wishOf>

interface MapOf {
  /** What to draw now. Nothing until the first answer. */
  now: Answer | null
  /** Something was asked and isn't answered yet. */
  isWorking: boolean
  /** The worker failed. `again` starts a new one. */
  failed: boolean
  again: () => void
}

/** Asks the worker for the map of these issues, one question after the other. While it works, only
    the newest of the next ones waits. While something is held, `isHeld`, the map stays as it is:
    nothing may move under the pointer that is about to let go of a line. */
export function useMap(rows: readonly Knot[], inView: readonly Pick<Knot, 'id'>[], wanted: Wanted, isHeld: boolean): MapOf {
  // The same knots and the same IDs as before stay the same objects, so nothing is asked twice.
  const [all, setAll] = useState<readonly Knot[]>(() => knotsOf(rows, []))
  const [seen, setSeen] = useState(rows)
  if (rows !== seen) {
    setSeen(rows)
    setAll(knotsOf(rows, all))
  }
  const ids = inView.map(({ id }) => id).join()
  const shown = useMemo(() => (ids === '' ? [] : ids.split(',').map((id) => ({ id }))), [ids])

  const [came, setCame] = useState<{ answer: Answer; wish: Wish } | null>(null)
  const [now, setNow] = useState<Answer | null>(null)
  const [failed, setFailed] = useState(false)
  const [life, setLife] = useState(0)
  /** The number of the last question and of the last answer. */
  const [asked, setAsked] = useState(0)
  if (came && came.answer !== now && !isHeld) setNow(came.answer)

  const worker = useRef<Worker | null>(null)
  const last = useRef(0)
  /** What it works on, and what comes next. */
  const busy = useRef<{ number: number; wish: Wish } | null>(null)
  const next = useRef<Asked | null>(null)

  const send = useEffectEvent((question: Asked) => {
    if (busy.current) {
      next.current = question
      return
    }
    busy.current = { number: question.number, wish: wishOf(question) }
    worker.current?.postMessage(question)
  })
  const onAnswer = useEffectEvent((answer: Answer) => {
    const its = busy.current
    if (its?.number !== answer.number) return
    busy.current = null
    const waiting = next.current
    next.current = null
    // If only agents changed something meanwhile, this one is right but for that, and the next one
    // is on its way. If somebody asked for something else, it is old.
    const isOld = waiting !== null && (waiting.shown !== its.wish.shown || waiting.wanted !== its.wish.wanted)
    if (!isOld) setCame({ answer, wish: its.wish })
    if (waiting) send(waiting)
  })
  useEffect(() => {
    const one = new Worker(new URL('./places.worker.ts', import.meta.url), { type: 'module' })
    one.onmessage = ({ data }: MessageEvent<Answer>) => {
      onAnswer(data)
    }
    one.onerror = () => {
      setFailed(true)
    }
    worker.current = one
    return () => {
      one.terminate()
      worker.current = null
      busy.current = null
      next.current = null
    }
  }, [life])
  useEffect(() => {
    const number = ++last.current
    setAsked(number)
    send({ number, all, shown, wanted })
  }, [all, shown, wanted, life])

  return {
    now,
    isWorking: now === null || now.number < asked,
    failed,
    again: () => {
      setFailed(false)
      setLife((one) => one + 1)
    },
  }
}
