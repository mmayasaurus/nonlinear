import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AnswerTo, Look } from '../../store/calls.ts'
import { useStore } from '../../store/hooks.tsx'
import type { Answered, GoesBy } from '../../store/store.ts'
import type { Finds } from '../../wire/Finds.ts'
import { askAgain, useAskedEvery } from '../crew/live-asks.ts'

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

/** The same list for the command menu and the full page. */
export function useFind(words: string, limit: number, expand = false) {
  return useLook(words === '' ? undefined : { find: { words, limit, expand, how: 'best' } }, {
    anyIssue: true, parts: ['brain', 'pages', 'chats', 'notes', 'prefs', 'trash', 'projects', 'names'],
  })
}

export const stillReading = (answer?: Finds): answer is Finds => answer?.progress?.reading === true

const status = { window: 'finding' } as const

/** A new Find answer is not a new progress report. Remember even a report
    that already agreed with the answer when it arrived. */
export function shouldAsk(last: { current: string | undefined }, remaining: number | undefined, trouble: string | null | undefined, answer: Finds, reading = true) {
  const report = JSON.stringify([remaining, trouble, reading])
  if (report === last.current) return false
  last.current = report
  return !reading || !!trouble || (remaining !== undefined && (remaining !== answer.progress?.remaining || !!answer.by_words_only))
}

export function WhileReading({ words, limit, expand, answer }: { words: string; limit: number; expand: boolean; answer: Finds }) {
  const store = useStore()
  const last = useRef<string>(undefined)
  const state = useLook(status, { parts: ['prefs'] })?.answer
  // Only mounted for a live result which says it is reading. The cached
  // status can still belong to a previous run.
  useAskedEvery(status, 10_000)
  useEffect(() => {
    if (state && shouldAsk(last, state.progress?.remaining, state.trouble, answer, state.progress?.reading === true)) {
      askAgain(store, { find: { words, limit, expand, how: 'best' } })
    }
  }, [store, words, limit, expand, state, answer])
  return null
}

export function WhileBusy() {
  useAskedEvery(status, 10_000)
  return null
}
