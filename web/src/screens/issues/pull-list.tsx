import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { Ago, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { LongList, PAGE_ROWS, usePageRows } from '../../parts/long-list.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import { Refused } from '../../store/carrier.ts'
import { useNotNow, useRow, useSend, useStore, useWhichData } from '../../store/hooks.tsx'
import { inParts } from '../../store/in-parts.ts'
import type { Answered } from '../../store/store.ts'
import type { QueuePage } from '../../wire/QueuePage.ts'
import type { QueueRows } from '../../wire/QueueRows.ts'
import type { QueuePull } from '../../wire/QueuePull.ts'
import { askAgain } from '../crew/live-asks.ts'
import { PullBadge, pullIsOld, reviewHref } from '../issue/pulls.tsx'
import { Problem } from '../panes/sending.tsx'
import { AsNamed } from '../said/folder-name.tsx'
import { counted } from '../said/said.ts'
import { useAddress, useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import type { Known } from './view.ts'
import { Face, issues, statusOf as issueStatus } from './words.tsx'
import './pull-list.css'

const Review = lazy(() => import('../code/review.tsx'))

interface Place {
  team: string
  project: number | null
}

interface Props extends Place {
  ways: ReactNode
  known: Known
  queue: boolean
  onQueue: () => void
}

const groups = [
  { id: 'clean', label: 'Ready to merge', icon: 'check', note: 'Nothing is in the way of merging.' },
  { id: 'blocked', label: 'Needs attention', icon: 'comment', note: 'A check, a review, a comment or a conflict prevents merging.' },
  { id: 'waiting', label: 'Waiting', icon: 'cycle', note: 'Checks are still running, or something else is pending. This updates by itself.' },
  { id: 'unknown', label: 'Status unknown', icon: 'help', note: 'Nonlinear can’t tell whether these can be merged.' },
  { id: 'draft', label: 'Drafts', icon: 'write', note: 'Work is still in progress.' },
  { id: 'merged', label: 'Merged', icon: 'pr', note: 'These changes are part of the project now.' },
  { id: 'closed', label: 'Closed', icon: 'close', note: 'These were closed without being merged.' },
  { id: 'unlinked', label: 'No linked issue', icon: 'nobody', note: 'These don’t appear on any issue.' },
] as const

const filters = [
  { id: 'clean', label: 'Ready to merge', icon: 'check' },
  { id: 'failed', label: 'Checks failed', icon: 'close' },
  { id: 'threads', label: 'Open conversations', icon: 'comment' },
  { id: 'conflict', label: 'Conflicts', icon: 'blocked' },
  { id: 'draft', label: 'Drafts', icon: 'write' },
] as const
type Filter = typeof filters[number]['id']

function statusOf({ mark }: QueuePull, now: number) {
  return mark.status && !pullIsOld(mark.status, now) ? mark.status : undefined
}

type Part = { window: { review_queue: Place & { page: QueuePage } } }

/** The server counts, groups and filters before paging. Only opening the
    reader asks GitHub for the conversation. */
function useQueue(place: Place, queue: boolean, filter: Filter | undefined, opened: string, now: number) {
  const store = useStore()
  const data = useWhichData()
  const pull = opened ? Number(opened) : null
  const view = { queue: queue && !opened, filter: queue || opened ? null : filter ?? null, pull }
  const of = JSON.stringify([place, view, data])
  const { many, watch } = usePageRows('.queue-list', of)
  const read = useMemo(() => inParts(
    (part: Part) => store.answered(part) as Answered<QueueRows>,
    (page) => page.rows, (_, offset) => offset, PAGE_ROWS,
  ), [store])
  const result = useSyncExternalStore(store.subscribe, () => read(of, data, (offset, limit) => ({
    window: { review_queue: { ...place, page: { ...view, offset: offset ?? 0, limit } } },
  }), many))
  const asked = JSON.stringify(result.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part,
      { parts: ['pulls', 'teams', 'projects', 'crew', 'trash'], anyIssue: true }))
    return () => { for (const end of ends) end() }
  }, [store, asked])
  const page = result.answers[0]
  const expired = page?.valid_until != null && (now > page.valid_until || (page.checked !== null && now < page.checked - 10_000))
  useEffect(() => {
    if (expired) for (const part of JSON.parse(asked) as Part[]) askAgain(store, part)
  }, [expired, asked, store])
  return { ...result, page, watch, expired }
}

export function PullList({ team, project, ways, known, queue, onQueue }: Props) {
  const data = useWhichData()
  const [opened, open] = useWords('review')
  const [filter, choose] = useState<Filter>()
  const now = useClock((time) => time)
  const list = useNextLine()
  const { lines, page, hasMore, isLoading, problem, watch, expired } = useQueue({ team, project }, queue, filter, opened, now)
  const current = lines.find((row) => String(row.pull) === opened)
  const sections = queue || expired
    ? [{ id: 'queue', label: queue ? 'Review queue' : 'Status unknown', icon: 'pr' as const, note: undefined, rows: lines, count: page?.total }]
    : groups.map((group) => ({ ...group, rows: lines.filter((row) => row.group === group.id), count: page?.groups[group.id] }))
  return (
    <div className="issues queue-screen">
      <div className="issues-bar">
        {ways}
        {opened
          ? <Button onPress={() => { open('') }}>Back to pull requests</Button>
          : <Button aria-pressed={queue} onPress={onQueue}>Review queue</Button>}
      </div>
      <Problem>{problem}</Problem>
      {!opened && !queue && <div className="queue-filters">
        <strong>{page?.total ?? '…'} {page?.total === 1 ? 'pull request' : 'pull requests'}</strong>
        {filters.map(({ id, label, icon }) => (
          <Button key={id} again icon={icon} size="snug" label={label} aria-pressed={filter === id}
            onPress={() => { choose(filter === id ? undefined : id) }}>
            {label} {!page || expired ? '…' : page.filters[id] ?? 0}
          </Button>
        ))}
        {page && page.checked !== null && <span>Checked <Ago at={page.checked} short /></span>}
      </div>}
      {!page ? !problem && <p role="status" className="issue-quiet">Loading pull requests…</p> : opened ? (
        current ? (
          <Suspense fallback={<p className="issue-quiet">Loading files…</p>}>
            <Review key={JSON.stringify([data, current.pull])} pull={{ ...current.mark, url: current.url }} work={{ id: current.pull, commit: current.head }} />
          </Suspense>
        ) : <p className="issue-quiet">This pull request is no longer listed here.</p>
      ) : <>
        {expired && <p className="issue-quiet" role="status">Pull request statuses may be out of date.</p>}
        {!lines.length ? <Empty icon="pr" title={queue ? 'No open pull requests' : filter ? 'No matching pull requests' : 'No pull requests'} />
          : <div className="issue-list-around" ref={list}>
            <Scroller className="issue-list queue-list" place="review-queue" label="Pull requests">
              {sections.flatMap(({ id, label, icon, note, rows, count }) => rows.length ? [
                <header key={id} className="issue-group">
                  <Icon name={icon} size={16} />
                  <h2 className="issue-group-title">{label}</h2>
                  <span className="issue-group-count">{count}</span>
                  {note && <span className="issue-group-count">{note}</span>}
                </header>,
                ...rows.flatMap((row, index) => {
                  const line = <Row key={row.pull} {...{ row, team, project, known, queue, now }} />
                  if (id !== 'unlinked' || row.mark.repo === rows[index - 1]?.mark.repo) return [line]
                  return [<h3 key={`repo-${row.mark.repo}`} className="issue-group"><AsNamed>{row.mark.repo}</AsNamed></h3>, line]
                }),
              ] : [])}
              {hasMore && !isLoading && !problem && <div key={lines.length} ref={watch} aria-hidden="true" />}
              {isLoading && <p className="issue-quiet" role="status">Loading pull requests…</p>}
            </Scroller>
          </div>}
      </>}
    </div>
  )
}

function Row({ row, known, team, project, queue, now }: Pick<Props, 'known' | 'team' | 'project' | 'queue'> & { row: QueuePull; now: number }) {
  const { mark, pull, head, issues: linked, holds_up, threads } = row
  const [first, ...more] = linked
  const { path, choices } = useAddress()
  const query = new URLSearchParams(choices)
  query.set('review', String(pull))
  const href = first ? reviewHref(first.id, pull) : `${path}?${query.toString()}`
  const current = statusOf(row, now)
  const conversations = current && threads > 0 ? counted(threads, 'open conversation') : ''
  return (
    <div className="issue-row queue-row" data-key={pull}>
      <Leads href={href} className="queue-main" label={`Review pull request ${String(mark.number)} in ${mark.repo}${conversations && `, ${conversations}`}`}>
        {first && <IssueNumber id={first.id} known={known} />}
        <span className="issue-row-title">
          {first ? <Title>{first.title}</Title> : <AsNamed>{row.title || 'Title unavailable'}</AsNamed>}
        </span>
        <span className="issue-row-facts">
          <PullBadge pull={mark} tinted={false} />
          {conversations && <span><Icon name="comment" size={15} /> {conversations}</span>}
          {current && row.conflict && <span>Conflict</span>}
          {queue && <span>Blocks {issues(holds_up)}</span>}
          <span><Icon name="pr" size={15} /><AsNamed>{mark.repo}</AsNamed> #{mark.number}</span>
          <FromOutside />
          {first && <span>{first.agent
            ? <><Face name={first.agent} known={known} /><AsNamed>{first.agent}</AsNamed></>
            : 'Unclaimed'}</span>}
        </span>
      </Leads>
      {!first && <MakeIssue key={JSON.stringify([team, project, head, row.title])} {...{ team, project, pull, head }} title={row.title} />}
      {more.length > 0 && <div className="queue-others">
        <LongList rows={more} label="Other linked issues">
          {(shown) => shown.map((issue) => (
            <div key={issue.id} data-key={issue.id}>
              <TextLink href={reviewHref(issue.id, pull)}>{issue.id}</TextLink>
              <Title>{issue.title}</Title>
              {issue.outside && <FromOutside />}
            </div>
          ))}
        </LongList>
      </div>}
    </div>
  )
}

function IssueNumber({ id, known }: { id: string; known: Known }) {
  const row = useRow(id)
  return <>
    {row && <PriorityMark level={row.priority} />}
    <span className="issue-number">{id}</span>
    {row && <StatusMark kind={row.status_kind} name={issueStatus(row, known)} />}
  </>
}

function MakeIssue({ team, project, pull, head, title }: Place & Pick<QueuePull, 'pull' | 'head' | 'title'>) {
  const undoing = useUndoing()
  const off = useNotNow()
  const [similar, show] = useState<string[]>([])
  const { send, refused, isSaving } = useSend((answer) => {
    undoing.sent(answer)
    answer.catch((why: unknown) => {
      const detail = why instanceof Refused ? why.detail : null
      if (detail && typeof detail === 'object' && 'issues' in detail && Array.isArray(detail.issues)) {
        show(detail.issues.flatMap((one) => one && typeof one === 'object' && 'id' in one && typeof one.id === 'string' ? [one.id] : []))
      }
    })
  })
  const create = (anyway: boolean) => {
    show([])
    send({ window: { issue_for_pull: { team, project, pull, head, title, anyway } } }, (filed) => {
      if (filed) undoing.changed(`${filed.id} was created.`, filed.events, [filed.id])
    })
  }
  return (
    <div className="queue-make">
      <Button icon="plus" size="snug" isPending={isSaving} off={off ?? (!title.trim() ? 'This pull request has no title.' : undefined)}
        onPress={() => { create(false) }}>Create issue</Button>
      {similar.length > 0 ? <>
        <span>Possible duplicate of {similar.join(', ')}.</span>
        <Button size="snug" off={off} onPress={() => { create(true) }}>Create anyway</Button>
      </> : <Problem>{refused}</Problem>}
    </div>
  )
}
