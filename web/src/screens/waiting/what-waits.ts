import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { askOfDraft } from '../../parts/question.tsx'
import { useAllDrafts, useAnswer, useRows, useStore } from '../../store/hooks.tsx'
import type { Answered } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { WaitingOnYou } from '../../wire/WaitingOnYou.ts'
import { useFoldersOver } from '../crew/live-folders.tsx'
import { onHold } from './sort.ts'

// The sidebar and the page share one answer, including checks whose issues haven't arrived yet.
const top = { window: 'waiting_on_you' } as const

function useSummary() {
  return useAnswer(top, { anyIssue: true, parts: ['asks', 'crew', 'teams'] })
}

const needsCheck = ({ flags }: IssueRow) => flags.includes('needs_your_check')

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
  /** Those that are open, and those that were over while this page was there. */
  asks: readonly AskView[]
  checks: readonly IssueView[]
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
  const rows = useRows()
  const drafts = useAllDrafts()
  const { open, problem: questions, folders } = useFoldersOver()
  const { answer: summary, problem: counting } = useSummary()
  // A quiet shift can run out and a sign of life can bring it back without a line in the history.
  const tick = useClock((now) => summary && onHold(summary) ? now : 0)
  useEffect(() => {
    if (!tick || store.standing().is !== 'here') return
    store.askAgain(top).catch(() => {
      // The store keeps the last answer and says what went wrong.
    })
  }, [store, tick])
  const toCheck = useMemo(() => rows.filter(needsCheck).map(({ id }) => id), [rows])
  /** Every question that was open on this page, as it stood last. */
  const [had, setHad] = useState<ReadonlyMap<number, AskView>>(new Map())
  if (open?.some((ask) => had.get(ask.id) !== ask)) setHad(new Map([...had, ...open.map((ask) => [ask.id, ask] as const)]))

  // Of a question that is over, its issue has the end. So it does of one that somebody has begun
  // to answer, in this window or in another.
  const over = useMemo(() => {
    const all = new Map<number, string>()
    if (!open) return all
    for (const { id, issue } of had.values()) if (issue !== null) all.set(id, issue)
    for (const { about, name } of drafts) {
      const ask = askOfDraft(name)
      if (ask !== null && !about.startsWith('ask-')) all.set(ask, about)
    }
    for (const { id } of open) all.delete(id)
    return all
  }, [open, had, drafts])
  const views = useIssues(useMemo(() => [...new Set([...toCheck, ...over.values()])], [toCheck, over]))

  const isThere = (id: string) => {
    const view = views.get(id)
    return view !== undefined && (view.answer !== undefined || view.isGone)
  }
  const checks = useMemo(
    // The row can say it a moment before the page of the issue does.
    () => toCheck.flatMap((id) => views.get(id)?.answer ?? []).filter(({ owner_accepts, status_kind }) => owner_accepts && status_kind === 'needs_check'),
    [toCheck, views],
  )
  const asks = useMemo(
    () => [...(open ?? []), ...folders, ...[...over].flatMap(([id, issue]) => overBy(id, views.get(issue), had.get(id)) ?? [])],
    [open, folders, over, views, had],
  )
  const problem = questions ?? counting ?? [...views.values()].find((view) => !view.isGone && view.problem !== undefined)?.problem
  return { asks, checks, summary, knowsAll: open !== undefined && [...toCheck, ...over.values()].every(isThere), problem }
}
