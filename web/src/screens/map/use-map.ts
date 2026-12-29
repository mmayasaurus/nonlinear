import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { knotsOf, type Answer, type Asked } from './asked.ts'
import type { Knot } from './links.ts'
import type { Wanted } from './outline.ts'

/** What somebody asked to see: another filter, days instead of steps, "31 more". An answer to
    another wish than the last one is old, however late it comes. What agents change is no wish:
    if each new issue made an answer old, none would ever count while many of them come. */
interface Wish {
  wanted: Wanted
  /** The filter, in words. */
  view: string
}
interface Question {
  asked: Asked
  wish: Wish
}

interface MapOf {
  /** What to draw now. Nothing until the first answer. */
  now: Answer | null
  /** Something was asked and isn't answered yet. While agents work that can be so all the time. */
  isWorking: boolean
  /** The same, but only for what somebody here asked to see. */
  isAwaited: boolean
  /** The worker failed. `again` starts a new one. */
  failed: boolean
  again: () => void
}

/** Asks the worker for the map of these issues, one question after the other. While it works, only
    the newest of the next ones waits. While something is held, `isHeld`, the map stays as it is:
    nothing may move under the pointer that is about to let go of a line. */
export function useMap(rows: readonly Knot[], inView: readonly Pick<Knot, 'id'>[], view: string, wanted: Wanted, isHeld: boolean): MapOf {
  // The same knots and the same IDs as before stay the same objects, so nothing is asked twice.
  const [all, setAll] = useState<readonly Knot[]>(() => knotsOf(rows, []))
  const [seen, setSeen] = useState(rows)
  if (rows !== seen) {
    setSeen(rows)
    setAll(knotsOf(rows, all))
  }
  const ids = inView.map(({ id }) => id).join()
  const shown = useMemo(() => (ids === '' ? [] : ids.split(',').map((id) => ({ id }))), [ids])

  const wish = useMemo(() => ({ wanted, view }), [wanted, view])

  const [came, setCame] = useState<{ answer: Answer; wish: Wish } | null>(null)
  const [now, setNow] = useState<typeof came>(null)
  const [failed, setFailed] = useState(false)
  const [life, setLife] = useState(0)
  /** The number of the last question and of the last answer. */
  const [asked, setAsked] = useState(0)
  if (came !== now && !isHeld) setNow(came)

  const worker = useRef<Worker | null>(null)
  const last = useRef(0)
  /** What it works on, and what comes next. */
  const busy = useRef<{ number: number; wish: Wish } | null>(null)
  const next = useRef<Question | null>(null)

  const send = useEffectEvent((question: Question) => {
    if (busy.current) {
      next.current = question
      return
    }
    busy.current = { number: question.asked.number, wish: question.wish }
    worker.current?.postMessage(question.asked)
  })
  const onAnswer = useEffectEvent((answer: Answer) => {
    const its = busy.current
    if (its?.number !== answer.number) return
    busy.current = null
    const waiting = next.current
    next.current = null
    // If only agents changed something meanwhile, this one is right but for that, and the next one
    // is on its way. If somebody asked for something else, it is old.
    if (waiting === null || waiting.wish === its.wish) setCame({ answer, wish: its.wish })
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
    send({ asked: { number, all, shown, wanted: wish.wanted }, wish })
  }, [all, shown, wish, life])

  return {
    now: now?.answer ?? null,
    isWorking: now === null || now.answer.number < asked,
    isAwaited: now?.wish !== wish,
    failed,
    again: () => {
      setFailed(false)
      setLife((one) => one + 1)
    },
  }
}
