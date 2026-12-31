import { useCallback, useLayoutEffect, useRef } from 'react'
import type { AnswerTo } from '../../store/calls.ts'
import { useStore } from '../../store/hooks.tsx'
import type { Op } from '../../wire/Op.ts'

/** Sends something of which many can be on their way at once, such as a line of a list that goes
    into the trash. The promise breaks with the server's words, and whoever calls shows them
    beside that line: so "Not saved" leaves them out for as long as the page is there. After that it
    can still be saved from there, and `then` comes once it is, as in `send` of the store. For a
    form or a question there is `useSend`. */
export function useSaidHere(keepsDrafts = false): <O extends Op>(op: O, then?: (said: AnswerTo<O> | undefined) => void) => Promise<AnswerTo<O>> {
  const store = useStore()
  const mine = useRef(new Set<number>())
  useLayoutEffect(() => {
    // Which of two values counts is always asked by the window.
    const stop = store.showsItself(({ key, needsYou, state }) => needsYou && state !== 'changed' && mine.current.has(key))
    return stop
  }, [store])
  return useCallback(
    (op, then) => {
      // The same thing once more takes the place of the one that was refused.
      const named = JSON.stringify(op)
      for (const one of store.unsaved()) if (one.needsYou && mine.current.has(one.key) && JSON.stringify(one.op) === named) one.drop()
      const { key, answer } = store.send(op, then)
      if (key !== undefined) {
        mine.current.add(key)
        // The form already keeps the words and shows the refusal. A corrected retry
        // has different words, so it won't match this request by its contents.
        if (keepsDrafts) void answer.catch(() => {
          const entry = store.unsaved().find((one) => one.key === key)
          if (entry?.state === 'refused' && entry.before === undefined && !store.unshown().includes(entry)) entry.drop()
        })
      }
      return answer
    },
    [store, keepsDrafts],
  )
}
