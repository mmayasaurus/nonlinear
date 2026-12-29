import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { askOfDraft } from '../../parts/question.tsx'
import { useAllDrafts, useAnswer, useRows, useStore } from '../../store/hooks.tsx'
import type { Answered } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { useFoldersOver } from '../crew/live-folders.tsx'

// What waits for the owner, of all teams. This is the one place that puts it together. Once the
// server gives all of it in one answer, with its own numbers, only this file changes.

const needsCheck = ({ flags }: IssueRow) => flags.includes('needs_your_check')

function useChecks(open: readonly AskView[] | undefined) {
  const rows = useRows()
  const toCheck = useMemo(() => rows.filter(needsCheck).map(({ id }) => id), [rows])
  return { toCheck, count: open && open.length + toCheck.length }
}

/** How many things need the owner: open questions, notices, and work that only the owner can
    accept. Nothing as long as nobody knows. */
export function useHowManyWait(): number | undefined {
  const { answer: open } = useAnswer('ask_list', { parts: ['asks', 'crew'] })
  return useChecks(open).count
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
  useEffect(() => {
    const ends = (JSON.parse(named) as string[]).map((id) => store.watch({ view: { id } }, { issues: [id] }))
    return () => {
      for (const end of ends) end()
    }
  }, [store, named])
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
  /** How many things need the owner. */
  count: number
  /** All of it is here, of every team. */
  knowsAll: boolean
  /** Why not even the questions could be loaded. */
  problem: string | undefined
}

/** Everything under "Waiting on you". `undefined` for `asks` can't happen: until the first answer
    `knowsAll` is false and nothing is there. */
export function useWhatWaits(): WhatWaits {
  const drafts = useAllDrafts()
  const { open, problem, folders } = useFoldersOver()
  const { toCheck, count = 0 } = useChecks(open)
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
  return { asks, checks, count, knowsAll: open !== undefined && [...toCheck, ...over.values()].every(isThere), problem }
}
