import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Picker } from '../../parts/picker.tsx'
import { useBasics, useNotNow, useSend, useStore } from '../../store/hooks.tsx'
import { agentsForNote } from '../code/use-notes.tsx'
import { problemOf } from '../code/use-review.ts'
import { Button } from '../../parts/button.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import { PullComments } from './pull-comments.tsx'
import { counted } from '../said/said.ts'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Ago, lasting, useClock } from '../../parts/ago.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { formatDuration } from '../../parts/side-tabs/running.ts'
import type { PullCheck } from '../../wire/PullCheck.ts'
import type { PullStatus } from '../../wire/PullStatus.ts'
import type { PullMark } from '../../wire/PullMark.ts'
import type { PullView } from '../../wire/PullView.ts'
import { addressOf } from '../shell/screen.ts'
import type { IssuePageProps } from './props.ts'

const marks = {
  clean: { name: 'check', color: 'done' },
  blocked: { name: 'close', color: 'stuck' },
  waiting: { name: 'cycle', color: 'prog' },
  unknown: { name: 'help', color: 'mut' },
} as const

const results = { passed: 'clean', failed: 'blocked', running: 'waiting', unknown: 'unknown' } as const
const checkLabels = { passed: 'Passed', failed: 'Failed', running: 'Running', unknown: 'Unknown' }
const labels = { clean: 'Ready', blocked: 'Not ready', waiting: 'Waiting', unknown: 'Status unknown' }

// An open window can outlive the last answer it got from the server.
export const pullIsOld = (status: PullStatus, now: number) =>
  status.valid_until < status.looked_at || now > status.valid_until || now < status.looked_at - 10_000

// The server still calls GitHub conversations review threads in these status messages.
const reasonForDisplay = (reason: string) => reason.replace('review thread', 'conversation')

function useStanding({ status, state }: PullMark) {
  const stale = useClock((now) => status && pullIsOld(status, now)
    ? lasting(status.looked_at, now) : '')
  const verdict = stale ? 'unknown' : status?.verdict ?? (state === 'draft' ? 'blocked' : 'unknown')
  const label = stale === 'unknown' ? 'Current status unknown' : stale ? `Last checked ${stale} ago` : state === 'draft' && !status ? 'Draft' : labels[verdict]
  return { verdict, label, stale }
}

function CheckRing({ passed, running, failed, total }: PullStatus) {
  const counts = [
    { count: passed, color: 'done', start: 0 },
    { count: running, color: 'prog', start: passed },
    { count: failed, color: 'stuck', start: passed + running },
  ].filter(({ count }) => count > 0)
  const around = 2 * Math.PI * 8
  const gap = counts.length > 1 ? Math.min(3, around / total / 2) : 0
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      {counts.map(({ count, color, start }) => (
        <circle key={color} cx="12" cy="12" r="8" fill="none" stroke={`var(--${color})`} strokeWidth="4"
          strokeDasharray={`${String(around * count / total - gap)} ${String(around)}`} strokeDashoffset={-around * start / total} transform="rotate(-90 12 12)" />
      ))}
    </svg>
  )
}

const passedOf = ({ total }: PullStatus) => total === 1 ? ' check passed' : ' checks passed'

function conversations(status: PullStatus) {
  const count = status.open_conversations
  return (status.conversations_complete ? '' : 'At least ') + String(count) + (count === 1 ? ' open conversation' : ' open conversations')
}

export function PullBadge({ pull, tinted }: { pull: PullMark; tinted: boolean }) {
  const { verdict, label, stale } = useStanding(pull)
  if (pull.state === 'closed' || pull.state === 'merged') return <span>{pull.state === 'merged' ? 'Merged' : 'Closed'}</span>
  const status = stale ? undefined : pull.status
  const reasons = status?.reasons.map(reasonForDisplay).filter((reason) => !/^\d+ open conversation/.test(reason)) ?? []
  const more = reasons.length > 1 ? ` +${String(reasons.length - 1)}` : ''
  // The number beside the ring says it already.
  const onlyTalk = reasons.length === 0 && verdict === 'blocked' && !!status?.open_conversations
  return (
    <span className="pull-badge" title={reasons.join(' · ') || label}>
      {status?.checks_complete && status.total > 0 && (
        <span className="pull-count"><CheckRing {...status} />{status.passed} of {status.total}<span className="unseen">{passedOf(status)}</span></span>
      )}
      {status && status.open_conversations > 0 && (
        <span className="pull-count" role="img" aria-label={conversations(status)} title={conversations(status)}>
          <Icon name="comment" size={15} />{status.open_conversations}{!status.conversations_complete && '+'}
        </span>
      )}
      {!onlyTalk && <span className="pull-verdict" style={{ color: tinted ? 'var(--ink)' : `var(--${marks[verdict].color})` }}>
        <Icon {...marks[verdict]} size={15} />
        <span className="issue-pull-words">{(reasons[0] ?? label) + more}</span>
      </span>}
    </span>
  )
}

export function reviewHref(issue: string, pull: number) {
  return `${addressOf('/issue/:issue', { issue })}?view=review&pull=${String(pull)}`
}

export function PullPanel({ pull, issue, actions }: { pull: PullView; issue: IssueView | undefined; actions?: NonNullable<IssuePageProps['git']>['actions'] | undefined }) {
  const { status, details, number, repo } = pull
  const { verdict, label, stale } = useStanding(pull)
  const others = pull.linked?.filter((id) => id !== issue?.id) ?? []
  const [open, expand] = useState(false)
  const [resultsOpen, showResults] = useState(false)
  const comments = details?.comments ?? details?.other_comments
  const reviews = issue && pull.work
  const current = !stale && status
  const failures = details?.checks.filter(({ result }) => result === 'failed') ?? []
  const [opened, openCheck] = useState<string>()
  const keyFor = (check: PullCheck, index: number) => JSON.stringify([pull.work?.commit, check.job, check.name, index])
  const failed = failures.find((check, i) => keyFor(check, i) === opened)
  const panel = useGoesAway<HTMLElement>()
  const failureLines = useNextLine()
  const inPanel = (what: string) => panel.current?.querySelector<HTMLElement>(what)
  return (
    <section ref={panel} data-key={pull.url} className="pull-panel" aria-label={`Pull request ${String(number)} in ${repo}`}>
      <header>
        <Icon name="pr" color="rev" />
        <strong>Pull request {number}</strong>
        <Words>{repo}</Words>
        {pull.from_outside && <FromOutside />}
        {issue && pull.work && <Leads href={reviewHref(issue.id, pull.work.id)} className="link link-words">Review changes</Leads>}
        <Leads href={pull.url} className="pull-open"><Icon name="link" size={15} />Open on GitHub</Leads>
      </header>
      <div className="pull-summary">
        <div className="pull-strip">
          {current && details && details.checks.length > 0 ? <>
            <Button look="plain" size="small" aria-expanded={resultsOpen} onPress={() => { showResults(!resultsOpen) }}>
              {status.checks_complete ? <><CheckRing {...status} />{status.passed} of {status.total}{passedOf(status)}</> : 'Partial check results'}
            </Button>
            {failures.length > 0 && <LongList label="Failed checks" rows={failures.map((check, i) => ({ id: keyFor(check, i), check }))} keep={() => true}>
              {(shown) => <div ref={failureLines} className="pull-failures">{shown.map(({ id: key, check }) => {
                const label = <><Icon name="close" color="stuck" size={15} /><Words>{check.name}</Words> failed</>
                return <span key={key} data-key={key}>{issue ? <Button look="plain" size="small" aria-expanded={opened === key}
                  onPress={() => { openCheck(opened === key ? undefined : key) }}>{label}<span className="pull-chevron"><Icon name="chevron" size={14} /></span></Button> : label}</span>
              })}</div>}
            </LongList>}
            {status.running > 0 && <span>{status.running} running</span>}
          </> : <strong>{stale ? label : current && status.checks_complete ? 'No checks' : 'Checks unavailable'}</strong>}
          {current && verdict === 'clean' && <strong>Ready to merge</strong>}
          {pull.work?.told_at !== undefined && <span>Agent told <Ago at={pull.work.told_at} short /></span>}
        </div>
        {current && issue && failed && <FailedCheck key={opened} issue={issue} check={failed} pull={pull}
          returnTo={() => inPanel('.pull-strip button') ?? inPanel('header a')} />}
        {status && details && details.checks.length > 0 && (resultsOpen || stale || !reviews) && (
          <div className="pull-checks">
            <strong>{stale ? 'Last known results' : 'Checks'}</strong>
            <PullChecks checks={details.checks} />
          </div>
        )}
        {current && status.reasons.filter((reason) => !/^(?:\d+ open review thread|\d+ checks? (?:failed|still running)|No checks reported$)/.test(reason)).map((reason) => (
          <div className="pull-strip" key={reason}>
            <Icon {...marks[verdict]} size={16} />
            {reason === 'A reviewer requested changes' && details?.requested_by.length
              ? <span><bdi><Words>{details.requested_by.join(', ')}</Words></bdi> requested changes</span>
              : reasonForDisplay(reason)}
          </div>
        ))}
        {issue && pull.work && <div className="pull-strip pull-talk">
          <Button look="plain" size="small" icon="comment" aria-expanded={open} onPress={() => { expand(!open) }}>
            {current && (status.conversations_complete || status.open_conversations > 0) ? conversations(status) : 'Conversations'}
            <span className="pull-chevron"><Icon name="chevron" size={14} /></span>
          </Button>
          {current && comments != null && <Leads className="link link-words" href={reviewHref(issue.id, pull.work.id)}>{counted(comments, 'comment')}
            {details?.last_comment_at != null && comments === details.other_comments && <> · Latest <Ago at={details.last_comment_at} short /></>}
          </Leads>}
        </div>}
        {open && issue && pull.work && <PullComments key={pull.work.commit} issue={issue} pull={pull} work={pull.work} href={reviewHref(issue.id, pull.work.id)}
          returnTo={() => inPanel('.pull-talk button')} />}
      </div>
      {actions?.(pull, verdict === 'clean')}
      {issue && others.length > 0 && <div className="pull-linked">
        <Icon name="link" size={15} />
        <LongList label="Also linked to" rows={others}>
          {(shown) => <span>Also linked to {shown.map((id, i) => (
            <span key={id} data-key={id}>{i === 0 ? '' : i === others.length - 1 ? ' and ' : ', '}
              <Leads className="link link-words" href={addressOf('/issue/:issue', { issue: id })}>{id}</Leads>
            </span>
          ))}</span>}
        </LongList>
      </div>}
    </section>
  )
}

export function PullChecks({ checks }: { checks: readonly PullCheck[] }) {
  return (
    <LongList label="Checks" rows={checks} keep={(check) => check.result === 'failed'} active={(check) => check.result === 'running'}>
      {(shown) => (
        <ul>
          {shown.map(({ name, result, duration }, i) => (
            <li key={i} data-key={i}>
              <Icon {...marks[results[result]]} label={duration === null || result === 'failed' ? undefined : checkLabels[result]} size={16} />
              <Words>{name}</Words>
              <span>{result === 'failed' && duration !== null && 'Failed after '}{duration === null ? checkLabels[result] : formatDuration(duration)}</span>
            </li>
          ))}
        </ul>
      )}
    </LongList>
  )
}

function FailedCheck({ issue, check, pull, returnTo }: { issue: IssueView; check: PullCheck; pull: PullView; returnTo: ReturnTo }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const store = useStore()
  const [job, url] = check.job ?? []
  const { id } = issue
  const [log, show] = useState<string>()
  const [problem, report] = useState<string>()
  const [asking, ask] = useState(false)
  // A short log has fewer than the 200 lines that the server gives at most.
  const count = log?.split('\n').length ?? 0
  const called = `Log (last ${count === 1 ? 'line' : `${String(count)} lines`})`
  // What went wrong stands at the end.
  const lines = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => { lines.current?.scrollTo(0, lines.current.scrollHeight) }, [log])
  useEffect(() => {
    if (!job) return
    let here = true
    store.call({ check_log: { id, job } }).then(
      (lines) => { if (here) show(lines) },
      (why: unknown) => { if (here) report(problemOf(why)) },
    )
    return () => { here = false }
  }, [id, job, store])
  return (
    <div ref={box} className="pull-log">
      {job ? log !== undefined ? <>
        <small>{called} <FromOutside /></small>
        <pre ref={lines} tabIndex={0} role="region" aria-label={called}><Words>{log}</Words></pre>
      </> : <p role="status"><Words>{problem ?? 'Loading the log…'}</Words></p>
        : <p>This check has no GitHub Actions log. Open it on GitHub for details.</p>}
      <div className="pull-strip">
        <Button size="small" icon="send" aria-expanded={asking} onPress={() => { ask(!asking) }}>Ask an agent to fix it…</Button>
        <Leads className="link link-words" href={url ?? pull.url + '/checks'}>Open on GitHub</Leads>
      </div>
      {asking && <AskForFix issue={issue} number={pull.number} job={job} onSent={() => { box.current?.querySelector('button')?.focus() }} />}
    </div>
  )
}

function AskForFix({ issue, number, job, onSent }: { issue: IssueView; number: number; job: string | undefined; onSent: () => void }) {
  const { crew } = useBasics()
  const choices = agentsForNote(crew, issue).map(({ name, says }) => ({ id: name, name, note: says }))
  const [chosen, choose] = useState(issue.claim?.crew ?? null)
  const agent = crew.find(({ name }) => name === chosen && choices.some(({ id }) => id === name))
  const { send, isSaving, refused } = useSend()
  const off = useNotNow()
  const [sent, told] = useState<string>()
  const form = useRef<HTMLDivElement>(null)
  const text = `Please fix the failed check on pull request ${String(number)}.` + (job ? ` Read the log with non check-log ${issue.id} ${job}.` : '')
  if (sent) return <p role="status">Sent your request to <Words>{sent}</Words> in the issue room.</p>
  return <div ref={form}>
    <p><Words>{text}</Words></p>
    <div className="pull-strip">
      <Picker label="Agent" none="Choose an agent" value={agent?.name ?? null} onChange={choose} choices={choices} caret />
      <Button size="small" look="primary" off={off} isDisabled={!agent} isPending={isSaving} onPress={() => {
        if (agent) send({ say: { room: { issue: issue.id }, text, names: [{ crew: agent.id }], answers: null, files: [] } }, () => {
          if (form.current?.contains(document.activeElement)) onSent()
          told(agent.name)
        })
      }}>Send to issue room</Button>
      {refused && <span role="alert"><Words>{refused}</Words></span>}
    </div>
  </div>
}
