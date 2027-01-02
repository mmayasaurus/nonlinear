import { useCallback, useEffect, useMemo, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Ago, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { TextLink, webAddress } from '../../parts/link.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { usePaneSize } from '../../parts/panes/active.ts'
import { Scroller } from '../../parts/scroller.tsx'
import { Tick } from '../../parts/tick.tsx'
import { useNotNow, usePref, useStore } from '../../store/hooks.tsx'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { PullReview } from '../../wire/PullReview.ts'
import type { PullView } from '../../wire/PullView.ts'
import type { PullWork } from '../../wire/PullWork.ts'
import type { ReviewFile } from '../../wire/ReviewFile.ts'
import type { ReviewThread } from '../../wire/ReviewThread.ts'
import { PullChecks } from '../issue/pulls.tsx'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { counted } from '../said/said.ts'
import type { Side } from './changes.tsx'
import { OpenFile } from './code.tsx'
import { nameOf } from './files.ts'
import { ReviewDrafts, ReviewSource } from './review-answer.tsx'
import { Posts, Threads } from './review-threads.tsx'
import './review.css'

const problemOf = (why: unknown) => why instanceof Error ? why.message : String(why)

interface ReviewProps {
  issue?: IssueView
  pull: Pick<PullView, 'repo' | 'number' | 'url'>
  work: Pick<PullWork, 'id' | 'commit'>
}

/** Changes to the issue tell us when this copy is old. Only opening or refreshing
    the review asks GitHub for another copy. */
export default function Review({ issue, pull, work }: ReviewProps) {
  const store = useStore()
  const pane = usePaneSize()
  const off = useNotNow()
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
  const sendOff = off ?? (loading ? 'Wait for the review to load.' : stale || review?.head !== work.commit || problem
    ? 'Refresh the review before sending.' : undefined)
  return (
    <div className="code review" data-small={pane && pane.width < 740 || undefined}>
      <div className="review-bar">
        <Icon name="pr" color="rev" />
        <strong>Pull request {pull.number}</strong>
        <AsNamed>{pull.repo}</AsNamed>
        <FromOutside />
        <TextLink href={pull.url} look="words">Open on GitHub</TextLink>
        {review && <span>Checked <Ago at={review.at} short /></span>}
        <Button size="snug" isPending={loading} off={off} onPress={refresh}>Refresh</Button>
      </div>
      {review && work.commit !== review.head && <p className="code-message" role="status">This pull request has changed. Refresh to see the latest version.</p>}
      {stale && <p className="code-message" role="status">This review may be out of date. Refresh to check its status.</p>}
      {problem && <p className="code-message" role="alert"><Words>{problem}</Words>{review && ' You’re seeing the last review that loaded.'}</p>}
      <ReviewDrafts issue={issue} review={review} pull={work.id} off={sendOff} refresh={refresh} loading={loading}>
        {review ? <Reader review={review} pull={work.id} hide={hide} /> : loading && <p className="code-message" role="status">Reading the pull request…</p>}
      </ReviewDrafts>
    </div>
  )
}

function byFile({ files, threads }: PullReview) {
  const names = new Map(files.map((file) => [file.path, file]))
  for (const file of files) if (file.was && !names.has(file.was)) names.set(file.was, file)
  const grouped = new Map<ReviewFile, ReviewThread[]>()
  const missing: ReviewThread[] = []
  for (const thread of threads) {
    const file = names.get(thread.path)
    if (!file) missing.push(thread)
    else {
      const group = grouped.get(file)
      if (group) group.push(thread)
      else grouped.set(file, [thread])
    }
  }
  return { grouped, missing }
}

function Reader({ review, pull, hide }: { review: PullReview; pull: number; hide: (file: ReviewFile) => void }) {
  const { files } = review
  const { grouped, missing } = useMemo(() => byFile(review), [review])
  const first = files.find((one) => !one.hidden) ?? files[0]
  const [selected, choose] = useState(first?.path)
  const file = files.find((one) => one.path === selected) ?? first
  if (file?.path !== selected) choose(file?.path)
  const [viewed, setViewed] = usePref<string[]>(`review.viewed.${String(pull)}`, [])
  const seen = new Set(viewed)
  const current = files.filter((one) => seen.has(one.version)).map((one) => one.version)
  const off = useNotNow()
  const outstanding = review.threads.filter((thread) => !thread.resolved).length
  return (
    <div className="code-work">
      <Scroller className="review-files" label="Pull request details" place="review-files">
        <div className="review-progress">
          <strong>{current.length} of {files.length} viewed</strong>
          <small>Mark each file as viewed after you review it. If the file changes, the checkmark clears.</small>
        </div>
        <LongList rows={files} label="Changed files" keyOf={(one) => one.path} chosen={(one) => one === file}
          active={(one) => !!grouped.get(one)?.some((thread) => !thread.resolved)}>
          {(shown) => shown.map((one) => {
            const { path, version } = one
            const count = grouped.get(one)?.length
            return (
              <div className="review-choice" key={path} data-key={path} data-current={file === one || undefined}>
                <Tick label={`Viewed ${asOneLine(path)}`} hideLabel isSelected={seen.has(version)} off={off}
                  onChange={(on) => { setViewed(on ? [...current, version] : current.filter((v) => v !== version)) }} />
                <Button look="plain" label={asOneLine(path)} aria-pressed={file === one} onPress={() => { choose(path) }}>
                  <FolderPath>{path}</FolderPath>
                </Button>
                {count && <span><Icon name="comment" size={15} label={count === 1 ? 'Conversation' : 'Conversations'} /> {count}</span>}
              </div>
            )
          })}
        </LongList>
        <div className="review-details">
          <strong>{counted(outstanding, 'open conversation')}</strong>
          {missing.length > 0 && <>
            <h2>Conversations on other files</h2>
            <Threads threads={missing} privateRepo={review.private} missing />
          </>}
          <Details review={review} />
        </div>
      </Scroller>
      <div className="code-main">
        {file ? <ReadFile key={JSON.stringify([review.at, review.head, review.base, file.path])}
          {...{ review, pull, file, hide }} places={grouped.get(file) ?? []} />
          : <p className="code-message">No changed files.</p>}
      </div>
    </div>
  )
}

function Details({ review: { checks, reviews, previews } }: { review: PullReview }) {
  return (
    <>
      <div className="pull-panel">
        <div className="pull-checks">
          <header><strong>Checks</strong><FromOutside /></header>
          {checks.length > 0 ? <PullChecks checks={checks} /> : <small>No checks reported.</small>}
        </div>
      </div>
      <h2>Reviews</h2>
      {reviews.length > 0 ? <Posts posts={reviews} label="Reviews" /> : <small>No reviews reported.</small>}
      {previews.length > 0 && <>
        <h2>Previews <FromOutside /></h2>
        <LongList rows={previews} label="Previews">
          {(shown) => shown.map((url) => {
            const address = webAddress(url)
            return <div key={url} data-key={url}>
              {address ? <TextLink href={address.href} look="words"><AsNamed>{address.href}</AsNamed></TextLink> : 'Preview address unavailable.'}
            </div>
          })}
        </LongList>
      </>}
    </>
  )
}

function ReadFile({ review: { head, base, before, private: privateRepo }, pull, file, places, hide }: {
  review: PullReview
  pull: number
  file: ReviewFile
  places: readonly ReviewThread[]
  hide: (file: ReviewFile) => void
}) {
  const { path, was, hidden } = file
  const store = useStore()
  const [side, onSide] = usePref<Side>('code.side', 'one', (it) => it === 'one' || it === 'two')
  const [tries, retry] = useState(0)
  const [{ answer, error }, set] = useState<{ answer?: CodeFile; error?: string }>({})
  useEffect(() => {
    if (hidden && tries === 0) return
    let here = true
    store.call({ window: { review_file: { pull, head, base, path, anyway: tries > 0 } } }).then(
      (answer) => {
        if (!here) return
        if (answer.kind === 'hidden' && !file.hidden) hide(file)
        set({ answer })
      },
      (why: unknown) => { if (here) set({ error: problemOf(why) }) },
    )
    return () => { here = false }
  }, [store, pull, head, base, path, hidden, tries, file, hide])
  return (
    <OpenFile change={{ path, was, how: hidden ? null : was ? 'renamed' : 'changed', at: null }}
      heading={<><h2><AsNamed>{nameOf(path)}</AsNamed></h2>
        <small>{file.additions} added, {file.deletions} removed</small></>}
      summary={null} writer={undefined} comparedWith={before.slice(0, 12)}
      file={answer} problem={error !== undefined ? <Words>{error}</Words> : undefined}
      isShowing={tries > 0 && !answer && error === undefined}
      onShow={() => { set({}); retry(tries + 1) }}
      threads={{ places, draw: (threads) => (
        <ReviewSource value={{ file, code: answer }}>
          <Threads {...{ threads, privateRepo }} />
        </ReviewSource>
      ) }}
      {...{ tries, side, onSide }} />
  )
}
