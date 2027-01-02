import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { TextLink } from '../../parts/link.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { PullView } from '../../wire/PullView.ts'
import type { PullWork } from '../../wire/PullWork.ts'
import type { ReviewPost } from '../../wire/ReviewPost.ts'
import type { ReviewThread } from '../../wire/ReviewThread.ts'
import { useReview } from '../code/use-review.ts'
import { useNewIssues } from '../new/live.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { counted } from '../said/said.ts'
import { useGo } from '../shell/router.tsx'

interface Here {
  issue: IssueView
  pull: PullView
  href: string
}

interface Comment {
  post: ReviewPost
  thread?: ReviewThread
}

export function PullComments({ work, returnTo, ...here }: Here & { work: PullWork; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const { review, problem, loading, refresh, stale } = useReview(work)
  const [botsOpen, expand] = useState(false)
  const [otherOpen, show] = useState(false)
  const comments = review?.threads.flatMap((thread) => thread.resolved ? [] : thread.comments.map((post) => ({ thread, post }))) ?? []
  const people = comments.filter(({ post }) => !post.bot)
  const general = review?.reviews.filter((post) => post.body.trim()) ?? []
  const bots = comments.filter(({ post }) => post.bot)
  const grouped: Comment[] = [...bots, ...general.filter((post) => post.bot).map((post) => ({ post }))]
  const other = general.filter((post) => !post.bot).map((post) => ({ post }))
  const lines = (all: Comment[], label: string) => <LongList rows={all} keyOf={({ post }) => post.id} label={label}>
    {(shown) => shown.map((one) => <CommentLine key={one.post.id} {...here} {...one} />)}
  </LongList>
  return (
    <div ref={box}>
      {loading && <div className="pull-strip" role="status">Loading comments…</div>}
      {(problem || stale) && <div className="pull-strip" role="status">
        <Words>{problem ?? 'These comments may be out of date.'}</Words>
        <Button size="small" isPending={loading} onPress={refresh}>Refresh</Button>
      </div>}
      {review && <>
        {lines(people, 'Comments from people')}
        <div className="pull-strip">
          {grouped.length > 0 && <>
            <Button look="plain" size="small" icon="mac" aria-expanded={botsOpen} onPress={() => { expand(!botsOpen) }}>
              {counted(grouped.length, 'comment')} from {counted(new Set(grouped.map(({ post }) => post.author)).size, 'bot')}
              <span className="pull-chevron"><Icon name="chevron" size={14} /></span>
            </Button>
            {bots.length > 0 && <span>· {counted(new Set(bots.map(({ thread }) => thread.id)).size, 'open conversation')}</span>}
          </>}
          {other.length > 0 && <Button look="text" size="small" aria-expanded={otherOpen} onPress={() => { show(!otherOpen) }}>
            {counted(other.length, 'other comment')}
          </Button>}
          {!comments.length && !general.length && 'No open conversations or other comments.'}
          {!stale && !problem && <Button size="small" look="text" isPending={loading} onPress={refresh}>Refresh</Button>}
        </div>
        {botsOpen && lines(grouped, 'Comments from bots')}
        {otherOpen && lines(other, 'Other comments')}
      </>}
    </div>
  )
}

function CommentLine({ issue, pull, href, thread, post }: Here & Comment) {
  const drafts = useNewIssues()
  const go = useGo()
  const conversation = thread ? `${href}&conversation=${encodeURIComponent(thread.id)}` : href
  const location = thread && thread.path + (thread.to === null ? '' : `, line ${String(thread.to)}`)
  const url = post.anchor && `${pull.url}#${post.anchor}`
  const create = () => {
    if (!url) return
    const label = `Comment on pull request ${String(pull.number)}${location ? ' · ' + location : ''}`
    drafts.begin(post.body.trim() || label, { team: issue.team, project: issue.project, priority: 0, parent: null }, '', undefined,
      { url, label, parents: pull.linked ?? [issue.id] })
    go.to('/new')
  }
  return (
    <div className="pull-comment" data-key={post.id}>
      <Icon name={post.bot ? 'mac' : 'person'} size={18} />
      <div>
        <header>
          <strong>{post.mine ? 'From your account' : <AsNamed>{post.author ?? 'Unknown account'}</AsNamed>}</strong>
          <Ago at={post.at} short />
          {!post.mine && <FromOutside />}
          {thread?.outdated && <span>Outdated</span>}
          {location && <TextLink href={conversation} look="words"><AsNamed>{location}</AsNamed></TextLink>}
        </header>
        <Markdown text={post.body} outside />
        <footer>
          {thread && <TextLink href={conversation + '&reply=yes'} look="words">Reply</TextLink>}
          {url && <Button look="text" size="small" onPress={create}>Create issue…</Button>}
          <TextLink href={url ?? pull.url} look="words">Open on GitHub</TextLink>
        </footer>
      </div>
    </div>
  )
}
