import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { askOfDraft } from '../../parts/question.tsx'
import { useAllDrafts, useAnswer, useStore } from '../../store/hooks.tsx'
import type { Answered } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { WaitingOnYou } from '../../wire/WaitingOnYou.ts'
import { useFoldersOver } from '../crew/live-folders.tsx'
import { onHold } from './sort.ts'

// The sidebar and the page share one answer, including checks whose issues haven't arrived yet.
const top = { window: 'waiting_on_you' } as const

function useSummary() {
  return useAnswer(top, { anyIssue: true, parts: ['asks', 'crew', 'teams'] })
}

/** How many things need the owner: open questions, notices, and work that only the owner can
    accept. Nothing as long as nobody knows. */
export function useHowManyWait(): number | undefined {
  return useSummary().answer?.waiting
}

/** Several issues at once, each as the server has it. The same list as long as none of them
    changed. */
function useIssues(ids: readonly string[]): ReadonlyMap<string, Answered<IssueView>> {
  const store = useStore()
  const named = JSON.stringify(ids)
  const last = useRef<ReadonlyMap<string, Answered<IssueView>>>(new Map())
  const seen = useSyncExternalStore(
    store.subscribe,
    useCallback(() => {
      const now = new Map((JSON.parse(named) as string[]).map((id) => [id, store.answered({ view: { id } }) as unknown as Answered<IssueView>]))
      const was = last.current
      if (now.size !== was.size || [...now].some(([id, one]) => was.get(id) !== one)) last.current = now
      return last.current
    }, [store, named]),
  )
  // One that stays in the list stays watched. The store keeps 30 answers that nobody watches, so
  // whoever lets go of all for a moment asks for all others anew: after a day of answers that was two
  // hundred issues for each answer.
  const watched = useRef(new Map<string, () => void>())
  useEffect(() => {
    const all = new Set(JSON.parse(named) as string[])
    for (const id of all) if (!watched.current.has(id)) watched.current.set(id, store.watch({ view: { id } }, { issues: [id] }))
    for (const [id, end] of watched.current) {
      if (all.has(id)) continue
      watched.current.delete(id)
      end()
    }
  }, [store, named])
  useEffect(() => {
    const ends = watched.current
    return () => {
      for (const end of ends.values()) end()
      ends.clear()
    }
  }, [store])
  return seen
}

/** A question that isn't among the open ones any more, as its issue tells it. `was`: how it stood
    when it was open here. Nothing if it is gone, with its issue for example. */
export function overBy(ask: number, issue: Answered<IssueView> | undefined, was: AskView | undefined): AskView | undefined {
  if (issue?.isGone) return undefined
  const now = issue?.answer?.asks.find(({ id }) => id === ask)
  // Until its issue is here it stands as it did, and doesn't go away under whoever reads it.
  return now ?? (issue?.answer ? undefined : was)
}

export interface WhatWaits {
  /** Open questions, recent reports from agents and those that ended while this page was there. */
  asks: readonly AskView[]
  checks: readonly IssueView[]
  isSnoozed: (issue: string) => boolean
  summary: WaitingOnYou | undefined
  /** All of it is here, of every team. */
  knowsAll: boolean
  /** Why part of the page couldn't be loaded. */
  problem: string | undefined
}

/** Everything under "Waiting on you". `undefined` for `asks` can't happen: until the first answer
    `knowsAll` is false and nothing is there. */
export function useWhatWaits(): WhatWaits {
  const store = useStore()
  const drafts = useAllDrafts()
  const { open: allOpen, problem: questions, folders } = useFoldersOver()
  // The crew's list includes snoozed issues and has no answers relayed by agents. Only use
  // it for folders, so the open and closed halves of a folder question always agree.
  const { answer: waiting, problem: loading } = useAnswer({ window: 'waiting' }, { anyIssue: true, parts: ['asks', 'crew', 'teams', 'projects', 'labels', 'fields', 'snooze'] })
  const open = useMemo(() => allOpen && [
    ...(waiting?.asks ?? []).filter((ask) => !ask.folder && (ask.answered_at === null || ask.reported_by !== null)),
    ...allOpen.filter((ask) => ask.folder),
  ], [waiting, allOpen])
  // An issue can still have a draft or have been open here before it was snoozed.
  const { answer: snoozed, problem: snoozing } = useAnswer({ window: 'snoozed' }, { parts: ['snooze'] })
  const hidden = useMemo(() => new Set(snoozed?.map(([id]) => id)), [snoozed])
  const isSnoozed = useCallback((id: string) => hidden.has(store.calledNow(id)), [hidden, store])
  const { answer: summary, problem: counting } = useSummary()
  // A quiet shift can run out and a sign of life can bring it back without a line in the history.
  const tick = useClock((now) => summary && onHold(summary) ? now : 0)
  useEffect(() => {
    if (!tick || store.standing().is !== 'here') return
    store.askAgain(top).catch(() => {
      // The store keeps the last answer and says what went wrong.
    })
  }, [store, tick])
  /** Every question or report on this page, as it stood last. */
  const [had, setHad] = useState<ReadonlyMap<number, AskView>>(new Map())
  if (open?.some((ask) => had.get(ask.id) !== ask)) setHad(new Map([...had, ...open.map((ask) => [ask.id, ask] as const)]))

  // Of a question that is over, its issue has the end. So it does of one that somebody has begun
  // to answer, in this window or in another.
  const over = useMemo(() => {
    const all = new Map<number, string>()
    if (!open || !waiting || !snoozed) return all
    for (const { id, issue } of had.values()) if (issue !== null) all.set(id, issue)
    for (const { about, name } of drafts) {
      const ask = askOfDraft(name)
      if (ask !== null && !about.startsWith('ask-')) all.set(ask, about)
    }
    for (const { id } of open) all.delete(id)
    for (const [id, issue] of all) if (isSnoozed(issue)) all.delete(id)
    return all
  }, [open, had, drafts, isSnoozed, waiting, snoozed])
  const views = useIssues(useMemo(() => [...new Set(over.values())], [over]))

  const isThere = (id: string) => {
    const view = views.get(id)
    return view !== undefined && (view.answer !== undefined || view.isGone)
  }
  const asks = useMemo(
    () => [...(open ?? []), ...folders, ...[...over].flatMap(([id, issue]) => overBy(id, views.get(issue), had.get(id)) ?? [])],
    [open, folders, over, views, had],
  )
  const problem = questions ?? loading ?? snoozing ?? counting ?? [...views.values()].find((view) => !view.isGone && view.problem !== undefined)?.problem
  const knowsAll = open !== undefined && waiting !== undefined && snoozed !== undefined && [...over.values()].every(isThere)
  return { asks, checks: waiting?.checks ?? [], summary, isSnoozed, knowsAll, problem }
}
