import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { GitWork } from '../../wire/GitWork.ts'
import type { GitPage } from '../../wire/GitPage.ts'
import type { Answered } from '../../store/store.ts'
import { inParts } from '../../store/in-parts.ts'
import { useAnswer, useNotNow, useSend, useStore, useWhichData } from '../../store/hooks.tsx'
import { nameOfChange } from '../../store/named.ts'
import { issuesOf } from '../../store/ops.ts'
import type { Op } from '../../wire/Op.ts'
import type { OwnerOp } from '../../wire/OwnerOp.ts'
import type { WorkRepo } from '../../wire/WorkRepo.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'

export function gitSettingsHref(team: string, section?: string) {
  const page = addressOf('/team/:team/settings/:page?', { team, page: 'github' })
  return section ? `${page}?git=${encodeURIComponent(section)}` : page
}

export function useGitWork(team: string | undefined) {
  return useAnswer(team ? { window: { git_work: { team } } } : undefined, { parts: ['teams', 'pulls'] })
}

type Part = { window: { git_work: { team: string; page: GitPage } } }

/** No watch while the question or picker is closed. A new search starts at the top. */
export function useGitPage<T>(team: string, issue: string, preview: GitPage['preview'], search: string, count: number, rows: (page: GitWork) => T[]) {
  const store = useStore()
  const data = useWhichData()
  const read = useMemo(() => inParts(
    (part: Part) => store.answered(part) as Answered<GitWork>, rows, (_, offset) => offset, 100,
  ), [store, rows])
  const now = useSyncExternalStore(store.subscribe, () => read(JSON.stringify([team, issue, preview, search]), data,
    (offset, limit) => ({ window: { git_work: { team, page: { issue, preview, search, offset: offset ?? 0, limit } } } }), count))
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part, { issues: [issue], parts: ['teams', 'pulls'] }))
    return () => { for (const end of ends) end() }
  }, [store, asked, issue])
  return { ...now, total: now.answers[0]?.total ?? 0 }
}

export function setWorkRepo(was: WorkRepo, patch: Partial<Pick<WorkRepo, 'public_title' | 'trust_push' | 'remove_branch' | 'quiet_hours' | 'disposable' | 'lock_files'>>) {
  const { name, public_title, trust_push, remove_branch, quiet_hours, disposable, lock_files } = was
  return { work_repo: { repo: name, was, public_title, trust_push, remove_branch, quiet_hours, disposable, lock_files, ...patch } }
}

type Choice = Extract<OwnerOp, { merge_rules: unknown } | { work_repo: unknown } | { work_folder: unknown } | { goes_first: unknown } | { may_merge: unknown } | { link_pull: unknown } | { trust_author: unknown }>

/** The server checks what was shown. Send one choice at a time and keep its refusal beside it. */
export function useGitChange(issue?: string) {
  const store = useStore()
  const undoing = useUndoing()
  const { send, isSaving, refused, changed } = useSend(undoing.sent)
  const off = useNotNow()
  return {
    off: off ?? (isSaving ? 'Saving…' : undefined),
    isSaving,
    refused,
    changed,
    change: (owner: Choice | Extract<Op, { review: unknown }>, then?: () => void) => {
      const op = 'review' in owner ? owner : { owner }
      send(op, (events) => {
        const issues = issuesOf(op)
        if (!issues.length && issue) issues.push(issue)
        const about = store.basics()
        undoing.noted(events ?? [], issues, !issues.length && about ? nameOfChange(op, about) + '.' : undefined)
        then?.()
      })
    },
  }
}
