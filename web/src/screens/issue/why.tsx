import type { ReactNode } from 'react'
import { Flag, FlagMark, flagKind, flagName, type FlagKind } from '../../icons/marks.tsx'
import { Ago, Day, daysOver, Overdue, useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { Flag as FlagOfRow } from '../../wire/Flag.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { called } from './happened.ts'
import { Goes, issueMenu, quotedText } from './pieces.tsx'
import type { Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

interface WhyProps {
  issue: IssueView
  flags: readonly FlagOfRow[]
  history: readonly HistoryLine[]
  writing: Writing
  onNotStuck: () => void
  onUnflag: () => void
}

interface Reason {
  kind: FlagKind
  name?: ReactNode
  because: ReactNode
  action?: ReactNode
}

/** Why it needs a look, and what can be done about each. */
export function Why({ issue, flags, history, writing, onNotStuck, onUnflag }: WhyProps) {
  const isOver = useClock((now) => issue.due_on !== null && issue.finished_at === null && daysOver(issue.due_on, now) > 0)
  const kinds = flags.map(flagKind)
  // The button goes with the flag. The menu of the issue is where it is put on again.
  const unflag = (
    <Goes returnTo={issueMenu}>
      <Button look="text" onPress={onUnflag}>
        Take it off
      </Button>
    </Goes>
  )
  const notes = (
    <>
      <SavingNote place="not_stuck" writing={writing} />
      <SavingNote place="flagged" writing={writing} />
    </>
  )
  // The flag alone needs no reason: you know why you put it there.
  const others = flags.filter((flag) => !['waiting_on_you', 'needs_your_check', 'flagged'].includes(flagKind(flag)))
  if (others.length === 0 && !isOver) {
    return (
      <>
        {kinds.includes('flagged') && (
          <div className="issue-flagged">
            <Flag kind="flagged" />
            {unflag}
          </div>
        )}
        {notes}
      </>
    )
  }
  const reasons: Reason[] = others.map((flag) => reasonOf(flag, issue, history, onNotStuck))
  if (isOver && issue.due_on) {
    const over = <Overdue on={issue.due_on} />
    reasons.push({ kind: 'overdue', name: over, because: <>It was due on <Day on={issue.due_on} form="plain" />.</> })
  }
  if (kinds.includes('flagged')) {
    const since = history.find(({ what, after }) => what === 'issue.flag' && after !== null)?.at
    const because = since === undefined ? 'You put this on it.' : <>You put this on it <When at={since} form="on" />.</>
    reasons.push({ kind: 'flagged', because, action: unflag })
  }
  return (
    <section className="issue-reasons" aria-label="Why it needs a look">
      <ul className="issue-lines">
        {reasons.map(({ kind, name, because, action }) => (
          <li key={kind} className="issue-line">
            <span className="issue-ring">
              <FlagMark kind={kind} size={20} silent />
            </span>
            <div className="issue-line-words">
              <strong>{name ?? flagName(kind)}</strong>
              <small className="issue-note">{because}</small>
            </div>
            {action && <span className="issue-line-action">{action}</span>}
          </li>
        ))}
      </ul>
      {notes}
    </section>
  )
}

function reasonOf(flag: FlagOfRow, issue: IssueView, history: readonly HistoryLine[], onNotStuck: () => void): Reason {
  if (typeof flag === 'object') {
    if ('blocked' in flag) {
      const by = flag.blocked.by
      return { kind: 'blocked', because: `${by.join(', ')} ${by.length === 1 ? 'has' : 'have'} to be done first.` }
    }
    const other = flag.same_files.with
    return { kind: 'same_files', because: `${other.join(', ')} ${other.length === 1 ? 'changes' : 'change'} some of the same files.` }
  }
  if (flag === 'stuck') {
    const { stuck, stuck_at: at, stuck_by: by } = issue
    const answered = issue.asks.filter((ask) => ask.reported_by === null && ask.answered_at !== null)
    const answeredAt = Math.max(0, ...answered.map((ask) => ask.answered_at ?? 0))
    // Whoever asked hears the answer, also if somebody else has the issue by now.
    const asker = answered.find((ask) => ask.answered_at === answeredAt)?.crew ?? 'The agent that asked'
    // Until the agent has heard it. The history says when that was.
    const isOnItsWay = answeredAt > (at ?? 0) && !history.some((line) => line.what === 'ask.told' && line.at >= answeredAt)
    return {
      kind: 'stuck',
      because: (
        <>
          {by && `${called(by)}, `}
          {at !== null && <Ago at={at} short />}
          {stuck && (
            <>
              : <Words>{quotedText(stuck)}</Words>
            </>
          )}
          {isOnItsWay && (
            <>
              <br />
              You answered. {asker} hears it at its next step.
            </>
          )}
        </>
      ),
      action: (
        <Goes>
          <Button look="text" onPress={onNotStuck}>
            It isn’t stuck any more
          </Button>
        </Goes>
      ),
    }
  }
  if (flag === 'needs_owner') return { kind: flag, because: 'It is in review, and nobody looks after it. Choose an owner at the right.' }
  if (flag === 'running_quiet') return { kind: flag, because: 'Its program may still be running, but nothing else has moved for a long time.' }
  return { kind: flag, because: '' }
}
