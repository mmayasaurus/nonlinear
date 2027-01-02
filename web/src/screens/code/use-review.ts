import { useCallback, useEffect, useState } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { useStore } from '../../store/hooks.tsx'
import type { PullReview } from '../../wire/PullReview.ts'
import type { PullWork } from '../../wire/PullWork.ts'
import type { ReviewFile } from '../../wire/ReviewFile.ts'

export const problemOf = (why: unknown) => why instanceof Error ? why.message : String(why)

/** One snapshot per opening, refreshed only by the reader. */
export function useReview(work: Pick<PullWork, 'id' | 'commit'>) {
  const store = useStore()
  const [request, ask] = useState({ pull: work.id, head: work.commit })
  const [snapshot, show] = useState<{ review?: PullReview; problem?: string; loading: boolean }>({ loading: true })
  const { review, problem, loading } = snapshot
  const stale = useClock((now) => !!review && (now > review.at + 10 * 60_000 || now < review.at - 10_000))
  useEffect(() => {
    let here = true
    store.call({ window: { pull_review: request } }).then(
      (answer) => { if (here) show({ review: answer, loading: false }) },
      (why: unknown) => { if (here) show((last) => ({ ...last, problem: problemOf(why), loading: false })) },
    )
    return () => { here = false }
  }, [store, request])
  const refresh = () => {
    show((last) => ({ ...last, loading: true }))
    ask({ pull: work.id, head: work.commit })
  }
  // A file can also be hidden by its contents. Keep its drafts out of the batch
  // even when another file is selected or this file is shown for this visit.
  const hide = useCallback((file: ReviewFile) => {
    show((last) => {
      const snapshot = last.review
      if (!snapshot?.files.includes(file)) return last
      const files = snapshot.files.map((one) => one === file ? { ...file, hidden: true } : one)
      return { ...last, review: { ...snapshot, files } }
    })
  }, [])
  return { review, problem, loading, stale, refresh, hide }
}
