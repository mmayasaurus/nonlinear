import { useEffect, useRef } from 'react'
import { usePaneActive } from '../../parts/panes/active.ts'
import { useWords } from '../shell/router.tsx'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Ago } from '../../parts/ago.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import type { ReviewPost } from '../../wire/ReviewPost.ts'
import type { ReviewThread } from '../../wire/ReviewThread.ts'
import { AsNamed, FolderPath } from '../said/folder-name.tsx'
import { asOneLine } from '../said/folders.ts'
import { linesCalled } from './notes.tsx'
import { ReviewActions } from './review-answer.tsx'

function decision(state: string) {
  switch (state) {
    case 'APPROVED': return 'Approved'
    case 'CHANGES_REQUESTED': return 'Requested changes'
    case 'COMMENTED': return 'Commented'
    case 'DISMISSED': return 'Dismissed'
    case 'PENDING': return 'Pending'
    default: return 'Review status unknown'
  }
}

export function Posts({ posts, label }: { posts: readonly ReviewPost[]; label: string }) {
  return (
    <LongList rows={posts} label={label} keyOf={(post) => posts.indexOf(post)}>
      {(shown) => shown.map(({ author, bot, mine, at, body, state }, i) => (
        <div className="review-post" key={i} data-key={i}>
          <div className="review-author">
            <strong><AsNamed>{author ?? 'Unknown account'}</AsNamed></strong>
            {bot && <span>Bot</span>}
            {mine && <span>From your account</span>}
            <Ago at={at} short />
            {state && <strong>{decision(state)}</strong>}
          </div>
          {body && <Markdown text={body} outside />}
        </div>
      ))}
    </LongList>
  )
}

function Thread({ thread, privateRepo, missing }: { thread: ReviewThread; privateRepo: boolean; missing: boolean }) {
  const { id, path, side, from, to, resolved, outdated, hunk, comments } = thread
  const [conversation] = useWords('conversation')
  const active = usePaneActive()
  const article = useRef<HTMLElement>(null)
  const visited = useRef(false)
  useEffect(() => {
    if (conversation !== id) visited.current = false
    if (active && conversation === id && !visited.current && article.current) {
      visited.current = true
      if (!article.current.contains(document.activeElement)) article.current.focus()
      article.current.scrollIntoView({ block: 'center' })
    }
  }, [active, conversation, id])
  const lines = to === null ? null : linesCalled({ from: from ?? to, to })
  return (
    <article ref={article} tabIndex={-1} className="review-thread" data-key={id} data-outdated={outdated || undefined}>
      <header>
        <Icon name="cloud" size={15} />
        <strong>On GitHub</strong>
        <span>{privateRepo ? 'Private repository' : 'Anyone can read this'}</span>
        <strong>{resolved ? 'Resolved' : comments.some((post, index) => index > 0 && post.mine) ? 'You replied, still open' : 'Open'}</strong>
      </header>
      <div className="review-location">
        {missing && <FolderPath>{path}</FolderPath>}
        {outdated && <strong>Outdated</strong>}
        {lines ? <span>{outdated ? 'Original' : side === 'before' ? 'Old' : 'New'} {lines}</span> : 'File comment'}
        {outdated && lines && <span>{side === 'before' ? 'Before' : 'After'}</span>}
        <FromOutside />
      </div>
      {outdated && (hunk
        ? <pre tabIndex={0} role="region" aria-label="Original code"><Words>{hunk.split('\n').map(asOneLine).join('\n')}</Words></pre>
        : <p>The original code isn’t available.</p>)}
      <Posts posts={comments} label="Comments" />
      <ReviewActions thread={thread} />
    </article>
  )
}

export function Threads({ threads, privateRepo, missing = false }: { threads: readonly ReviewThread[]; privateRepo: boolean; missing?: boolean }) {
  const [conversation] = useWords('conversation')
  if (!threads.length) return null
  const draw = (thread: ReviewThread) => <Thread key={thread.id} {...{ thread, privateRepo, missing }} />
  if (threads.length === 1) return threads.map(draw)
  return (
    <LongList rows={threads} label="Review conversations" chosen={(one) => one.id === conversation} keep={(thread) => !thread.resolved}>
      {(shown) => shown.map(draw)}
    </LongList>
  )
}
