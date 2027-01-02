import { createContext, use, useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast, useBelowToasts } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useWords } from '../shell/router.tsx'
import { usePaneActive } from '../../parts/panes/active.ts'
import { Refused } from '../../store/carrier.ts'
import { useDrafts, useNotNow, useStore } from '../../store/hooks.tsx'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { PullReview } from '../../wire/PullReview.ts'
import type { ReviewFile } from '../../wire/ReviewFile.ts'
import type { ReviewThread } from '../../wire/ReviewThread.ts'
import { Problem, useSendingTold } from '../panes/sending.tsx'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { linesCalled } from './notes.tsx'
import { completed, isReviewNote, putAwaySent, replyTo, resolve, summary } from './review-drafts.ts'
import { ReviewNotes } from './review-notes.tsx'

const skip = (name: string) => `leave out ${name}`

// A retry keeps the identity of each unsent draft, even across a restart.
// A later, deliberately identical reply starts with a new identity.
function writePost(writing: Drafting, name: string, text: string) {
  writing.write(name, text, writing.drafts[name]?.from ?? crypto.randomUUID())
}

interface Entry {
  name: string
  kind: 'Reply' | 'Mark as resolved' | 'Review comment'
  thread?: ReviewThread
  text: string
  leftOut: boolean
}

interface Writing {
  issue: IssueView | undefined
  head: string
  about: string
  writing: Drafting
  available: (name: string) => () => void
  off: string | undefined
}

const Answer = createContext<Writing | null>(null)
export const ReviewSource = createContext<{ file: ReviewFile; code: CodeFile | undefined } | null>(null)

function locationOf(thread: ReviewThread) {
  const lines = thread.to === null ? 'file comment' : linesCalled({ from: thread.from ?? thread.to, to: thread.to })
  return `${asOneLine(thread.path)}, ${thread.outdated ? 'original ' : ''}${lines}`
}

export function ReviewActions({ thread }: { thread: ReviewThread }) {
  const here = use(Answer)
  const resolveLabel = useId()
  const location = locationOf(thread)
  const source = use(ReviewSource)
  const store = useStore()
  const active = usePaneActive()
  const [conversation] = useWords('conversation')
  const [replyHere] = useWords('reply')
  const wanted = conversation === thread.id && replyHere === 'yes'
  const [open, edit] = useState(wanted)
  const [followed, follow] = useState(wanted)
  if (followed !== wanted) {
    follow(wanted)
    if (wanted) edit(true)
  }
  if (!here || source?.file.hidden) return null
  const { issue, head, about, writing, off, available } = here
  const reply = replyTo(thread.id)
  const mark = resolve(thread.id)
  const text = textOf(writing, reply)
  const marked = !!textOf(writing, mark)
  const append = (words: string) => {
    const current = textOf(store.drafts(about), reply)
    writePost(writing, reply, current ? `${current}\n\n${words}` : words)
    edit(true)
  }
  return (
    <footer className="review-actions">
      {open || text ? <Field label={`Reply at ${location}`} lines={2} look="medium" autoFocus={active && open} off={whileAway(off)}
        value={text} onChange={(words) => { edit(true); writePost(writing, reply, words) }}
        hint={textOf(writing, skip(reply)) ? 'Left out of this review' : 'Not sent yet'} />
        : <Button size="snug" label={`Reply at ${location}`} onPress={() => { edit(true) }}>Reply</Button>}
      {(!thread.resolved || marked) && <>
        <span id={resolveLabel} className="unseen">Mark as resolved at {location}</span>
        <Tick label="Mark as resolved" aria-labelledby={resolveLabel} isSelected={marked}
          onChange={(on) => {
            if (on) writing.write(mark, 'Mark as resolved', crypto.randomUUID(), 'choice')
            else writing.throwAway(mark)
          }} />
      </>}
      {issue && <ReviewNotes {...{ issue, thread, head, off, append, location, available }} file={source?.file} code={source?.code} />}
    </footer>
  )
}

interface ReviewDraftsProps {
  issue: IssueView | undefined
  pull: number
  review: PullReview | undefined
  off: string | undefined
  refresh: () => void
  loading: boolean
  children: ReactNode
}

/** Only a visible thread in this snapshot can receive an answer. Keep every other
    draft available to copy, even if the review itself could not be loaded. */
function pending(writing: Drafting, review: PullReview | undefined) {
  const items: Entry[] = []
  const lost = new Set(Object.keys(writing.drafts).filter((name) => !name.startsWith('leave out ')))
  const add = (name: string, kind: Entry['kind'], thread?: ReviewThread) => {
    lost.delete(name)
    const text = textOf(writing, name)
    if (text.trim()) items.push({ name, kind, text, leftOut: !!textOf(writing, skip(name)), ...(thread && { thread }) })
  }
  if (review) {
    const hidden = new Set(review.files.filter((file) => file.hidden).flatMap((file) => [file.path, file.was]))
    for (const thread of review.threads) {
      if (hidden.has(thread.path)) continue
      add(replyTo(thread.id), 'Reply', thread)
      add(resolve(thread.id), 'Mark as resolved', thread)
    }
    add(summary, 'Review comment')
  }
  return { items, lost }
}

export function ReviewDrafts({ issue, review, pull, off, refresh, loading, children }: ReviewDraftsProps) {
  const about = `review-${String(pull)}`
  const writing = useDrafts(about)
  const { items, lost } = pending(writing, review)
  // Register the actual note editors in this pane. A valid location needs
  // the loaded file as well as the thread and may disappear on refresh.
  const [places, setPlaces] = useState<ReadonlySet<string>>(new Set())
  const available = useCallback((name: string) => {
    setPlaces((before) => new Set(before).add(name))
    return () => {
      setPlaces((before) => {
        const after = new Set(before)
        after.delete(name)
        return after
      })
    }
  }, [])
  return (
    <Answer value={review ? { issue, head: review.head, about, writing, off, available } : null}>
      {children}
      <SendReview {...{ review, pull, items, writing, about, off, refresh }}>
        {issue && <UnsentNotes issue={issue.id} places={places} />}
        <YouWereWriting {...writing} heading="Unsent review drafts"
          gone={(name) => !loading && lost.has(name) ? 'This draft can’t be included because the review, file or conversation is unavailable.' : null} />
      </SendReview>
    </Answer>
  )
}

function UnsentNotes({ issue, places }: { issue: string; places: ReadonlySet<string> }) {
  const writing = useDrafts(issue)
  return <YouWereWriting {...writing}
    gone={(name) => isReviewNote(name) && !places.has(name) ? 'a note for an agent on lines that aren’t shown here' : null} />
}

function SendReview({ review, pull, items, writing, about, off, refresh, children }: Omit<ReviewDraftsProps, 'issue' | 'loading'> & {
  items: Entry[]
  writing: Drafting
  about: string
}) {
  const store = useStore()
  const unavailable = useNotNow()
  const { stateOf, send } = useSendingTold()
  const { isSending, problem } = stateOf(about)
  const [expanded, expand] = useState(false)
  const active = usePaneActive()
  const [open, edit] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const commentField = useRef<HTMLTextAreaElement>(null)
  useBelowToasts(bar)
  const included = items.filter((entry) => !entry.leftOut)
  const count = included.length
  const publish = () => {
    if (!review || !count || isSending || off) return
    const { head, base, viewer } = review
    const data = store.whichData()
    const post = ({ name, text }: Entry) => ({ text, from: writing.drafts[name]?.from ?? '' })
    const comment = included.find((entry) => entry.name === summary)
    const body = comment ? post(comment) : null
    const replies = Object.fromEntries(included.flatMap((entry) => entry.thread && entry.kind === 'Reply' ? [[entry.thread.id, post(entry)] as const] : []))
    const resolve = Object.fromEntries(included.flatMap((entry) => entry.thread && entry.kind === 'Mark as resolved'
      ? [[entry.thread.id, { from: post(entry).from, version: entry.thread.version }] as const] : []))
    send(about, { no: 'Check the review on GitHub before trying again.' },
      () => store.call({ window: { send_review: { pull, head, base, viewer, body, replies, resolve } } }).catch((why: unknown) => {
        if (store.whichData() === data && why instanceof Refused) {
          putAwaySent(writing, store.drafts(about).drafts, included, completed(why.detail))
        }
        throw why
      }),
      () => {
        if (store.whichData() !== data) return
        putAwaySent(writing, store.drafts(about).drafts, included)
        toast({ text: 'Review sent to GitHub', icon: 'check' })
        expand(false)
        edit(false)
        refresh()
      })
  }
  const body = textOf(writing, summary)
  return (
    <div className="review-send" ref={bar}>
      <Scroller className="review-send-details" label="Review drafts">
        {children}
        {review && (open || body) && <Field label="Review comment" inputRef={commentField} lines={2} look="medium" autoFocus={active && open}
          off={whileAway(unavailable)} value={body} onChange={(text) => { edit(true); writePost(writing, summary, text) }}
          hint={textOf(writing, skip(summary)) ? 'Left out of this review' : 'Sending this review posts a comment without approving the pull request.'} />}
        {expanded && items.length > 0 && <Pending {...{ items, writing, isSending }} />}
        <Problem>{problem}</Problem>
      </Scroller>
      {review && <div className="review-send-bar">
        <span><strong>{count} {count === 1 ? 'item' : 'items'} to send</strong> as <AsNamed>{review.viewer}</AsNamed>
          {' · '}{review.private ? 'Private repository' : 'Anyone can read this'}</span>
        <Button size="snug" aria-expanded={open || !!body} onPress={() => {
          if (body) commentField.current?.focus()
          else edit(!open)
        }}>Write a review comment</Button>
        {items.length > 0 && <Button size="snug" aria-expanded={expanded} onPress={() => { expand(!expanded) }}>Choose what to send</Button>}
        <Button look="primary" off={off ?? (count ? undefined : 'Write a reply, add a review comment or mark a conversation as resolved.')} isPending={isSending} onPress={publish}>
          {count ? `Send ${String(count)} to GitHub…` : 'Send to GitHub…'}
        </Button>
      </div>}
    </div>
  )
}

function Pending({ items, writing, isSending }: { items: Entry[]; writing: Drafting; isSending: boolean }) {
  return (
    <LongList label="Items to send" rows={items} keyOf={(entry) => entry.name}>
      {(shown) => shown.map(({ name, kind, thread, text, leftOut }) => (
        <div className="review-pending" key={name} data-key={name}>
          <div>
            <strong>{kind}</strong>
            {thread && <>
              <FolderPath>{thread.path}</FolderPath>
              {thread.to !== null && <span>{thread.outdated && 'Original '}{linesCalled({ from: thread.from ?? thread.to, to: thread.to })}</span>}
            </>}
            {kind !== 'Mark as resolved' && <p><Words>{text}</Words></p>}
          </div>
          <Button look="text" label={thread ? `${leftOut ? 'Include' : 'Leave out'} ${kind.toLowerCase()} at ${locationOf(thread)}` : undefined} isPending={isSending} onPress={() => {
            if (leftOut) writing.throwAway(skip(name))
            else writing.write(skip(name), 'yes', '', 'choice')
          }}>{leftOut ? 'Include it' : 'Leave it out'}</Button>
        </div>
      ))}
    </LongList>
  )
}
