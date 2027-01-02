import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import { Ago, lasting, useClock } from '../../parts/ago.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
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

export function PullBadge({ pull, tinted }: { pull: PullMark; tinted: boolean }) {
  const { verdict, label, stale } = useStanding(pull)
  if (pull.state === 'closed' || pull.state === 'merged') return <span>{pull.state === 'merged' ? 'Merged' : 'Closed'}</span>
  const status = stale ? undefined : pull.status
  const reasons = status?.reasons.map(reasonForDisplay) ?? []
  const more = reasons.length > 1 ? ` +${String(reasons.length - 1)}` : ''
  return (
    <span className="pull-badge" title={reasons.join(' · ') || label}>
      {status?.checks_complete && status.total > 0 && (
        <><CheckRing {...status} />{status.passed} of {status.total}</>
      )}
      <span style={{ color: tinted ? 'var(--ink)' : `var(--${marks[verdict].color})` }}>
        <Icon {...marks[verdict]} size={15} />
        {(reasons[0] ?? label) + more}
      </span>
    </span>
  )
}

export function reviewHref(issue: string, pull: number) {
  return `${addressOf('/issue/:issue', { issue })}?view=review&pull=${String(pull)}`
}

export function PullPanel({ pull, issue, actions }: { pull: PullView; issue: string | undefined; actions?: NonNullable<IssuePageProps['git']>['actions'] | undefined }) {
  const { status, details, number, repo } = pull
  const { verdict, label, stale } = useStanding(pull)
  const panel = useGoesAway<HTMLElement>()
  return (
    <section ref={panel} data-key={pull.url} className="pull-panel" aria-label={`Pull request ${String(number)} in ${repo}`}>
      <header>
        <Icon name="pr" color="rev" />
        <strong>Pull request {number}</strong>
        <Words>{repo}</Words>
        {pull.from_outside && <FromOutside />}
        {issue && pull.work && <Leads href={reviewHref(issue, pull.work.id)} className="link link-words">Review changes</Leads>}
        <Leads href={pull.url} className="pull-open"><Icon name="link" size={15} />Open on GitHub</Leads>
      </header>
      <div className="pull-report">
        <div className="pull-result">
          <Icon {...marks[verdict]} size={20} />
          <strong>{verdict === 'clean' ? 'Ready to merge' : label}</strong>
          {pull.work?.told_at !== undefined && <span>Agent told <Ago at={pull.work.told_at} short /></span>}
          {status && (!stale || stale === 'unknown') && <span>Checked <Ago at={status.looked_at} short /></span>}
        </div>
        {!stale && status?.reasons.map((reason) => (
          <p className="pull-reason" key={reason}>
            <Icon {...marks[verdict]} size={16} />
            {reason === 'A reviewer requested changes' && details?.requested_by.length
              ? <span><bdi><Words>{details.requested_by.join(', ')}</Words></bdi> requested changes</span>
              : reasonForDisplay(reason)}
          </p>
        ))}
        {details && details.threads.length > 0 && (
          <LongList label="Open conversations" rows={details.threads} active={(thread) => !thread.outdated}>
            {(shown) => (
              <ul aria-label="Open conversations">
                {shown.map(({ path, line, outdated }, i) => (
                  <li key={i} data-key={i}>
                    <Icon name="comment" color="check" size={16} />
                    <span><Words>{path ?? 'File unknown'}</Words>{line !== null && `, line ${String(line)}`}</span>
                    {outdated && <span>Outdated</span>}
                  </li>
                ))}
              </ul>
            )}
          </LongList>
        )}
        {!!details?.other_comments && (
          <p>{details.other_comments} other {details.other_comments === 1 ? 'comment' : 'comments'}
            {details.last_comment_at !== null && <> · Last updated <Ago at={details.last_comment_at} short /></>}
          </p>
        )}
        {actions?.(pull, verdict === 'clean')}
      </div>
      {status && details && details.checks.length > 0 && (
        <div className="pull-checks">
          <header>
            <strong>{stale ? 'Last known results' : 'Checks'}</strong>
            {!stale && <span>{status.checks_complete ? `${String(status.passed)} of ${String(status.total)} passed` : 'Partial results'}</span>}
          </header>
          <PullChecks checks={details.checks} />
        </div>
      )}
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
