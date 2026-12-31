import { useCallback, useLayoutEffect, useRef } from 'react'
import type { AnswerTo } from '../../store/calls.ts'
import { useStore } from '../../store/hooks.tsx'
import type { Op } from '../../wire/Op.ts'

/** Sends something of which many can be on their way at once, such as a line of a list that goes
    into the trash. The promise breaks with the server's words, and whoever calls shows them
    beside that line: so "Not saved" leaves them out for as long as the page is there. After that it
    can still be saved from there, and `then` comes once it is, as in `send` of the store. For a
    form or a question there is `useSend`.

    `staysWritten`: what was written is still in its field after a no, and is sent again from
    there. So the refused call is let go at once, or it could be saved a second time later. */
export function useSaidHere(staysWritten = false): <O extends Op>(op: O, then?: (said: AnswerTo<O> | undefined) => void) => Promise<AnswerTo<O>> {
  const store = useStore()
  const mine = useRef(new Set<number>())
  const isHere = useRef(false)
  useLayoutEffect(() => {
    isHere.current = true
    // Which of two values counts is always asked by the window.
    const stop = store.showsItself(({ key, needsYou, state }) => needsYou && state !== 'changed' && mine.current.has(key))
    return () => {
      isHere.current = false
      stop()
    }
  }, [store])
  return useCallback(
    (op, then) => {
      // The same thing once more takes the place of the one that was refused.
      const named = JSON.stringify(op)
      for (const one of store.unsaved()) if (one.needsYou && mine.current.has(one.key) && JSON.stringify(one.op) === named) one.drop()
      const { key, answer } = store.send(op, then)
      if (key !== undefined) mine.current.add(key)
      if (staysWritten) answer.catch(() => {
        if (isHere.current) store.unsaved().find((one) => one.key === key && one.state === 'refused')?.drop()
      })
      return answer
    },
    [store, staysWritten],
  )
}
