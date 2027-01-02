import { Fragment, lazy, Suspense, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { Ago, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads, TextLink } from '../../parts/link.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Title } from '../../parts/title.tsx'
import { Refused } from '../../store/carrier.ts'
import { useAnswer, useNotNow, useRow, useSend, useWhichData } from '../../store/hooks.tsx'
import type { QueuePull } from '../../wire/QueuePull.ts'
import { PullBadge, pullIsOld, reviewHref } from '../issue/pulls.tsx'
import { Problem } from '../panes/sending.tsx'
import { AsNamed } from '../said/folder-name.tsx'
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
  { id: 'clean', label: 'Ready to merge', icon: 'check' },
  { id: 'blocked', label: 'Somebody has to do something', icon: 'comment' },
  { id: 'waiting', label: 'Waiting', icon: 'cycle' },
  { id: 'unknown', label: 'Not known yet', icon: 'help' },
  { id: 'draft', label: 'Drafts', icon: 'write' },
  { id: 'merged', label: 'Merged', icon: 'pr' },
  { id: 'closed', label: 'Closed', icon: 'close' },
  { id: 'unlinked', label: 'Without an issue', icon: 'nobody' },
] as const

const filters = [
  { id: 'clean', label: 'Ready to merge', icon: 'check' },
  { id: 'failed', label: 'Checks failed', icon: 'close' },
  { id: 'threads', label: 'Comments to answer', icon: 'comment' },
  { id: 'conflict', label: 'Conflicts', icon: 'blocked' },
  { id: 'draft', label: 'Drafts', icon: 'write' },
] as const
type Filter = typeof filters[number]['id']

function statusOf({ mark }: QueuePull, now: number) {
  return mark.status && !pullIsOld(mark.status, now) ? mark.status : undefined
}

function groupOf(row: QueuePull, now: number) {
  if (!row.issues.length) return 'unlinked'
  if (row.mark.state !== 'open') return row.mark.state
  return statusOf(row, now)?.verdict ?? 'unknown'
}

function matches(row: QueuePull, now: number, filter: Filter) {
  if (filter === 'draft') return row.mark.state === 'draft'
  const status = statusOf(row, now)
  if (!status || row.mark.state !== 'open') return false
  switch (filter) {
    case 'clean': return status.verdict === 'clean'
    case 'failed': return status.failed > 0
    case 'threads': return row.threads > 0
    case 'conflict': return row.conflict
  }
}

/** This list watches the regular GitHub results. Only the reader asks for a conversation. */
export function PullList({ team, project, ways, known, queue, onQueue }: Props) {
  const { answer, problem } = useAnswer({ window: { review_queue: { team, project } } },
    { parts: ['pulls', 'teams', 'projects', 'crew', 'trash'], anyIssue: true })
  const data = useWhichData()
  const [opened, open] = useWords('review')
  const [filter, choose] = useState<Filter>()
  const now = useClock((time) => time)
  const list = useNextLine()
  const current = answer?.find((row) => String(row.pull) === opened)
  const all = answer ?? []
  const rows = queue ? all.filter((row) => row.mark.state === 'open').sort((a, b) => b.holds_up - a.holds_up) : all
  const selected = !filter || queue ? rows : rows.filter((row) => matches(row, now, filter))
  const sections = queue ? [{ id: 'queue', label: 'Review queue', icon: 'pr' as const, rows: selected }]
    : groups.map((group) => ({ ...group, rows: selected.filter((row) => groupOf(row, now) === group.id) }))
  const at = rows.reduce<number | undefined>((oldest, row) => {
    const when = row.mark.status?.looked_at
    return when === undefined ? oldest : Math.min(oldest ?? when, when)
  }, undefined)
  return (
    <div className="issues queue-screen">
      <div className="issues-bar">
        {ways}
        {opened
          ? <Button onPress={() => { open('') }}>Back to pull requests</Button>
          : <Button aria-pressed={queue} onPress={onQueue}>Review queue</Button>}
      </div>
      <Problem>{problem}</Problem>
      {!answer ? !problem && <p role="status" className="issue-quiet">Loading pull requests…</p> : opened ? (
        current ? (
          <Suspense fallback={<p className="issue-quiet">Loading files…</p>}>
            <Review key={JSON.stringify([data, current.pull])} pull={{ ...current.mark, url: current.url }} work={{ id: current.pull, commit: current.head }} />
          </Suspense>
        ) : <p className="issue-quiet">This pull request is no longer listed here.</p>
      ) : <>
        {!queue && <div className="queue-filters">
          {filters.map(({ id, label, icon }) => (
            <Button key={id} icon={icon} size="snug" label={label} aria-pressed={filter === id}
              onPress={() => { choose(filter === id ? undefined : id) }}>
              {label} {rows.filter((row) => matches(row, now, id)).length}
            </Button>
          ))}
          {at !== undefined && <span>Checked <Ago at={at} short /></span>}
        </div>}
        {!selected.length ? <Empty icon="pr" title={queue ? 'No open pull requests' : filter ? 'No matching pull requests' : 'No pull requests'} />
          : <div className="issue-list-around" ref={list}>
            <Scroller className="issue-list queue-list" place="review-queue" label="Pull requests">
              {sections.map(({ id, label, icon, rows }) => rows.length > 0 && (
                <section key={id}>
                  <header className="issue-group">
                    <Icon name={icon} size={16} />
                    <h2 className="issue-group-title">{label}</h2>
                    <span className="issue-group-count">{rows.length}</span>
                  </header>
                  <LongList label={label} rows={rows} keyOf={(row) => row.pull}>
                    {(shown) => shown.map((row, index) => (
                      <Fragment key={row.pull}>
                        {id === 'unlinked' && row.mark.repo !== shown[index - 1]?.mark.repo &&
                          <h3 className="issue-group"><AsNamed>{row.mark.repo}</AsNamed></h3>}
                        <Row {...{ row, team, project, known, queue, now }} />
                      </Fragment>
                    ))}
                  </LongList>
                </section>
              ))}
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
  return (
    <div className="issue-row queue-row" data-key={pull}>
      <Leads href={href} className="queue-main" label={`Review pull request ${String(mark.number)} in ${mark.repo}`}>
        {first && <IssueNumber id={first.id} known={known} />}
        <span className="issue-row-title">
          {first ? <Title>{first.title}</Title> : <AsNamed>{row.title || 'Title unavailable'}</AsNamed>}
        </span>
        <span className="issue-row-facts">
          <PullBadge pull={mark} tinted={false} />
          {current && threads > 0 && <span><Icon name="comment" size={15} /> {threads} open {threads === 1 ? 'thread' : 'threads'}</span>}
          {current && row.conflict && <span>Conflict</span>}
          {queue && <span>Holds up {issues(holds_up)}</span>}
          <span><Icon name="pr" size={15} /><AsNamed>{mark.repo}</AsNamed> #{mark.number}</span>
          <FromOutside />
          {first && <span>{first.agent
            ? <><Face name={first.agent} known={known} /><AsNamed>{first.agent}</AsNamed></>
            : 'Nobody'}</span>}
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
        onPress={() => { create(false) }}>Make an issue</Button>
      {similar.length > 0 ? <>
        <span>This may already be {similar.join(', ')}.</span>
        <Button size="snug" off={off} onPress={() => { create(true) }}>Create anyway</Button>
      </> : <Problem>{refused}</Problem>}
    </div>
  )
}
