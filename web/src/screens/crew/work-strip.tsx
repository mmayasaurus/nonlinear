import { Fragment, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Flag, flagKind, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { daysOver, Lasting, Overdue, useClock, When, when } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { Flag as FlagOfRow } from '../../wire/Flag.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Lately } from '../../wire/Lately.ts'
import type { PullMark } from '../../wire/PullMark.ts'
import { PullBadge } from '../issue/pulls.tsx'
import { counted } from '../said/said.ts'
import { HeardAt } from './heard.tsx'
import type { CrewLinks, PullSaid } from './types.ts'
import { checkWords, commentWords, pullKey, workPulls } from './pull-words.ts'
import { doingFor, runningAs } from './words.ts'
import './work-strip.css'

interface WorkStripProps {
  profile?: boolean
  /** The crew list brings only what an agent does now. `WindowOp::WorkOf` brings all of its work, so
      ask that for the one whose strip is open. */
  member: CrewMember
  running?: string | undefined
  /** Whether even the crew list has said what this agent is doing. */
  isKnown?: boolean
  /** All of its work isn't there: it is on its way, or why it couldn't be loaded. */
  missing?: 'loading' | { problem: string } | undefined
  links: Pick<CrewLinks, 'issue' | 'pull' | 'questions'>
  messageHref?: string | undefined
  rulesHref?: string | undefined
  /** What GitHub says about a pull request. Without it only how far along it is shows. A pull
      request goes with its issue, never with a name at GitHub. */
  saidOf?: (pull: PullMark) => PullSaid | undefined
  /** What a team calls the status of an issue. Without it the mark says its usual name. */
  statusName?: (row: IssueRow) => string | undefined
  /** It was asked to stop and hasn't stopped yet. */
  isAskedToStop?: boolean
  /** Puts a button to close it at its top. Beside a chat it has none. */
  onClose?: (() => void) | undefined
  /** Extra sections rendered below the agent's issues (e.g. Helpers and In the background). */
  extra?: ReactNode
  /** The name by which the window keeps how far it was scrolled. */
  place?: string
}

/** What an agent is working on: its issues and their pull requests. It is 320 pixels wide
    wherever it stands: beside the crew, the board, a chat, a room. It shows what it is given,
    so it is as live as that. */
export function WorkStrip(props: WorkStripProps) {
  // Another agent is another strip: it begins at its top, and not where the last one was left.
  return <Strip key={props.member.crew.id} {...props} />
}

function Strip({ profile, member, running, isKnown = true, missing, links, messageHref, rulesHref, saidOf, statusName, isAskedToStop, onClose, extra, place }: WorkStripProps) {
  const { last_heard, work } = member
  const crew = runningAs(member)
  const now = doingFor(member, isAskedToStop)
  const { onIssue, others } = workPulls(work)
  const pullLine = (mark: PullMark, isOver: boolean, withRepo = false) => {
    const pull = onIssue(mark)
    return <Pull key={pullKey(pull)} pull={pull} href={links.pull(pull)} said={saidOf?.(pull)} isOver={isOver} withRepo={withRepo} />
  }
  const line = (row: IssueRow, note: ReactNode, some: Partial<LineProps> = {}) => (
    <Line key={row.id} row={row} note={note} href={links.issue(row.id)} pullLine={pullLine} statusName={statusName?.(row)} {...some} />
  )
  const since = ({ claim }: IssueRow) => claim && <>for <Lasting since={claim.since} /></>
  // As the list says it: what it only owns, it doesn't have now.
  const isIdle = !running && work.has.length + work.checks.length === 0
  return (
    <aside className="work-strip" aria-label={`What ${crew.name} is working on`}>
      <Scroller className="work-all" place={place} label={`What ${crew.name} is working on`}>
        {!profile && <header className="work-head">
          <Portrait name={crew.name} face={crew.portrait} size={40} silent />
          <div className="work-who">
            <h2>
              <Words>{crew.name}</Words> <small>{crew.family}</small>
            </h2>
            {crew.strengths && <p className="work-strengths"><Words>{crew.strengths}</Words></p>}
            {isKnown && (
              <p>
                <Heard word={now.word} color={now.color} isOnShift={crew.on_shift} at={last_heard} />
              </p>
            )}
            {running && <p>{running}</p>}
          </div>
          {onClose && (
            <span className="work-close">
              <IconButton icon="close" label="Close" size={28} iconSize={15} onPress={onClose} />
            </span>
          )}
        </header>}
        {!profile && (messageHref || rulesHref) && (
          <div className="work-actions">
            {messageHref && <Button href={messageHref} size="small" icon="comment" label={`Message ${crew.name}`}>Message</Button>}
            {rulesHref && <Button href={rulesHref} size="small" label={`View rules for ${crew.name}`}>View rules</Button>}
          </div>
        )}
        {profile && isKnown && <div><Heard word={now.word} color={now.color} isOnShift={crew.on_shift} at={last_heard} />{running && <p>{running}</p>}</div>}
        {work.waiting_on_you > 0 && (
          <Asks href={links.questions(crew)}>
            <Icon name="waiting" size={17} color="ask" />
            <span>
              <Words>{crew.name}</Words> asks you{' '}
              {work.waiting_on_you === 1 ? 'something' : `${String(work.waiting_on_you)} things`}
            </span>
          </Asks>
        )}
        {profile && extra}
        {isKnown && isIdle && (
          <Empty title={`${crew.name} has no claims`}>
            {crew.on_shift
              ? 'The agent can claim an issue. You can also assign it as an owner.'
              : 'The agent can claim an issue when it returns. You can assign it as an owner now.'}
          </Empty>
        )}
        <Part title={profile ? 'Does now' : 'Claimed'}>{work.has.map((row) => line(row, since(row), { showsProof: true }))}</Part>
        <Part title="Checking">{work.checks.map((row) => line(row, since(row)))}</Part>
        <Part title="Also owns">{work.owns.map((row) => line(row, null))}</Part>
        <Part title="In the last day">
          {work.lately.map(({ row, what, at }) => (
            // The same issue can be let go and done on one day.
            <Fragment key={`${row.id} ${what} ${String(at)}`}>{line(row, <Became what={what} at={at} />, { isOver: true })}</Fragment>
          ))}
        </Part>
        <Part title="Other pull requests">
          {others.map((pull) => <li key={pullKey(pull)} className="work-other-pull">{pullLine(pull, false, true)}</li>)}
        </Part>
        {work.pulls_in_all > work.pulls.length && (
          <p className="work-rest">Showing the first {work.pulls.length} of {counted(work.pulls_in_all, 'pull request')} and any others on the issues above.</p>
        )}
        {!profile && extra}
        {/* It is there before it says something, or VoiceOver wouldn't read it. */}
        <div role="status">
          {missing === 'loading' && <p className="work-rest work-soon">Loading other issues and recent work…</p>}
          {typeof missing === 'object' && <p className="work-rest"><Words>{`Couldn’t load other issues and recent work. ${missing.problem}`}</Words></p>}
        </div>
      </Scroller>
    </aside>
  )
}

/** The way to its questions, if there is one. */
function Asks({ href, children }: { href: string | undefined; children: ReactNode }) {
  if (href === undefined) return <p className="work-asks">{children}</p>
  return (
    <Leads href={href} className="work-asks">
      {children}
      <span className="work-answer">Answer</span>
    </Leads>
  )
}

function Heard({ word, color, isOnShift, at }: { word: string; color: Color; isOnShift: boolean; at: number | null }) {
  if (!isOnShift) return at === null ? 'Hasn’t signed on yet' : <>{word}. <LastHeard at={at} /></>
  const isPlain = color === 'ink' || color === 'mut'
  return (
    <>
      <span className={isPlain ? undefined : 'work-loud'} style={isPlain ? undefined : { color: `var(--${color})` }}>
        {word}{at !== null && ','}
      </span>
      {at !== null && <> heard from <HeardAt at={at} /></>}
    </>
  )
}

/** "Last heard from at 5:47 PM", and on another day "Last heard from yesterday at 5:47 PM". It
    isn't the moment when its shift ended: nobody knows that one. */
function LastHeard({ at }: { at: number }) {
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return isToday ? <>Last heard from at <When at={at} form="time" /></> : <>Last heard from <When at={at} form="at" /></>
}

function Part({ title, children }: { title: string; children: readonly ReactNode[] }) {
  if (children.length === 0) return null
  return (
    <section>
      <h3><Words>{title}</Words></h3>
      <ul>{children}</ul>
    </section>
  )
}

const became = { done: 'done', let_go: 'let go', checked: 'checked it', sent_back: 'sent it back' }

/** "done at 1:52 PM", and for another day "finished yesterday". */
function Became({ what, at }: Pick<Lately, 'what' | 'at'>) {
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  if (isToday) return <>{became[what]} at <When at={at} form="time" /></>
  return <>{what === 'done' ? 'finished' : became[what]} <When at={at} form="on" /></>
}

interface LineProps {
  row: IssueRow
  note: ReactNode
  href: string | undefined
  pullLine: (pull: PullMark, over: boolean) => ReactNode
  statusName?: string | undefined
  /** How many lines of "done means" are met. */
  showsProof?: boolean
  /** Only what became of it. */
  isOver?: boolean
}

function Line({ row, note, href, pullLine, statusName, showsProof = false, isOver = false }: LineProps) {
  const [met, of] = row.done_means
  // "Overdue" comes from the window itself, and stands before the owner's own flag.
  const others = row.flags.filter((flag) => flag !== 'flagged')
  const words = (
    <>
      <span className="work-title"><Words>{row.title}</Words></span>
      <span className="work-note">
        {row.id}
        {note && <>, {note}</>}
      </span>
    </>
  )
  return (
    <li className={isOver ? 'work-line work-over' : 'work-line'}>
      <StatusMark kind={row.status_kind} {...(statusName !== undefined && { name: statusName })} />
      <div>
        {href === undefined ? <div className="work-issue">{words}</div> : <Leads href={href} className="work-issue">{words}</Leads>}
        {others.map((flag) => <Why key={flagKind(flag)} flag={flag} />)}
        {row.due_on !== null && row.finished_at === null && <Late on={row.due_on} />}
        {row.finished_at === null && row.flags.includes('flagged') && <Why flag="flagged" />}
        {showsProof && of > 0 && <Proof met={met} of={of} />}
        {row.pulls.map((pull) => pullLine(pull, isOver))}
        {row.pulls_in_all > row.pulls.length && (
          <p className="work-rest">And {counted(row.pulls_in_all - row.pulls.length, 'more pull request')}</p>
        )}
      </div>
    </li>
  )
}

/** Why an issue needs a look, in the words that a card has. */
function Why({ flag }: { flag: FlagOfRow }) {
  const kind = flagKind(flag)
  if (typeof flag === 'string') return <Flag kind={kind} />
  const [words, ids] = 'blocked' in flag ? ['Blocked by', flag.blocked.by] : ['Same files as', flag.same_files.with]
  return <Flag kind={kind}>{words} {ids.length === 1 ? ids[0] : `${String(ids.length)} issues`}</Flag>
}

function Late({ on }: { on: string }) {
  const isLate = useClock((now) => daysOver(on, now) > 0)
  return isLate ? <Flag kind="overdue"><Overdue on={on} /></Flag> : null
}

/** How many lines of "done means" are shown to work. With many of them the bits get narrower. */
function Proof({ met, of }: { met: number; of: number }) {
  return (
    <p className="work-proof">
      <span className="work-bits" aria-hidden="true">
        {Array.from({ length: of }, (_, i) => <i key={i} data-met={i < met || undefined} />)}
      </span>
      {met} of {of} shown to work
    </p>
  )
}

const states = {
  draft: { name: 'Draft', color: 'mut' },
  open: { name: 'Open', color: 'rev' },
  merged: { name: 'Merged', color: 'done' },
  closed: { name: 'Closed', color: 'mut' },
} satisfies Record<PullMark['state'], { name: string; color: Color }>

function Pull({ pull, href, said: { checks, comments = 0 } = {}, isOver, withRepo }: { pull: PullMark; href: string; said: PullSaid | undefined; isOver: boolean; withRepo: boolean }) {
  const { number, state } = pull
  const { name, color } = states[state]
  const badge = !checks && pull.status !== undefined && (state === 'open' || state === 'draft')
  const says = [checks && checkWords(checks), commentWords(comments)].filter((one) => one !== undefined)
  // What is over takes one quiet line, unless something about it is still open.
  if (isOver && !badge && says.length === 0) {
    return (
      <Leads href={href} className="work-pull-over">
        <Icon name="pr" size={15} />
        Pull request {number} is {name.toLowerCase()}
      </Leads>
    )
  }
  return (
    <Leads href={href} className="work-pull">
      <span className="work-pull-head">
        <Icon name="pr" size={15} color={color} />
        <strong>Pull request {number}</strong>
        <span>{name}</span>
      </span>
      {withRepo && <span className="work-rest"><Words>{pull.repo}</Words></span>}
      {badge && <PullBadge pull={pull} tinted={false} />}
      {says.map(({ icon, words, loud }) => (
        <span key={icon} className="work-pull-line" {...(loud && { 'data-loud': true, style: { color: `var(--${loud})` } })}>
          <Icon name={icon} size={15} />
          {words}
        </span>
      ))}
    </Leads>
  )
}
