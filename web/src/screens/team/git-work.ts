import { useAnswer, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { nameOfChange } from '../../store/named.ts'
import { issuesOf } from '../../store/ops.ts'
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
    change: (owner: Choice, then?: () => void) => {
      const op = { owner }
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
