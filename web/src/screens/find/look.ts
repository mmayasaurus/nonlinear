import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { AnswerTo, Look } from '../../store/calls.ts'
import { useStore } from '../../store/hooks.tsx'
import type { Answered, GoesBy } from '../../store/store.ts'

// Asking for what goes by words that somebody is typing.

/** What was typed, once nobody has typed for so long, in milliseconds. */
export function useSettled(typed: string, ms = 150): string {
  const [settled, setSettled] = useState(typed)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(typed)
    }, ms)
    return () => {
      clearTimeout(timer)
    }
  }, [typed, ms])
  return settled
}

/** `useAnswer` of the store, for a question that there isn't always: without words there is
    nothing to look for. */
export function useLook<O extends Look>(op: O | undefined, goesBy: GoesBy): Answered<AnswerTo<O>> | undefined {
  const store = useStore()
  // By what they say: whoever draws makes them anew each time.
  const asked = op === undefined ? undefined : JSON.stringify([op, goesBy])
  useEffect(() => {
    if (asked === undefined) return
    const [what, by] = JSON.parse(asked) as [Look, GoesBy]
    return store.watch(what, by)
  }, [store, asked])
  const see = useCallback(() => (asked === undefined ? undefined : store.answered((JSON.parse(asked) as [Look])[0])), [store, asked])
  return useSyncExternalStore(store.subscribe, see) as Answered<AnswerTo<O>> | undefined
}
