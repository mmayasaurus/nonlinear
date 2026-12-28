import { Fragment, type ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import type { IconName } from '../../../icons/icons.ts'
import { StatusMark } from '../../../icons/marks.tsx'
import { Portrait } from '../../../icons/portraits.tsx'
import { Lasting, useClock } from '../../../parts/ago.tsx'
import { textOf, type Drafting, type Sending } from '../../../parts/drafts.ts'
import { Leads } from '../../../parts/link.tsx'
import { Title } from '../../../parts/title.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { HeardAt } from '../../../screens/crew/heard.tsx'
import { flagWords } from '../../../parts/flag-words.ts'
import type { CrewMember } from '../../../wire/CrewMember.ts'
import type { IssueRow } from '../../../wire/IssueRow.ts'
import type { Lately } from '../../../wire/Lately.ts'
import type { PullMark } from '../../../wire/PullMark.ts'
import { atTime } from '../../around.ts'
import { Back, Screen, Small } from '../../parts/screen.tsx'
import { Write } from '../../parts/write.tsx'
import { COMMENT } from '../issue/issue.tsx'
import { OnItsWay } from '../waiting/waiting.tsx'
import { doingSaid, type CrewProps } from './crew.tsx'
import { checksSaid, commentsSaid } from './pull.ts'
import '../waiting/waiting.css'
import './crew.css'

export interface AgentProps extends Omit<CrewProps, 'members'> {
  member: CrewMember
  /** The page of a pull request at GitHub. */
  pullHref: (pull: PullMark) => string
  /** The drafts of the issue that it has now. */
  writing: Drafting
  sending: Sending
  /** A comment on the issue that it has now: that is how one talks to an agent until there are
      chats. */
  onComment: (issue: string, text: string, then: () => void) => void
}

/** One of the crew: what it has now, what it owns, and what it did in the last day. */
export function Agent({ around, member, saidOf, pullHref, writing, sending, onComment }: AgentProps) {
  const { crew, on_shift, last_heard, work } = member
  const { says, color } = doingSaid(member)
  const [has] = work.has
  const text = textOf(writing, COMMENT)
  const waits = around.waits.find(({ issue, is }) => issue === has?.id && is === 'comment')
  const { to } = around
  return (
    <Screen
      label={crew.name}
      head={<Back to={to.crew}>Crew</Back>}
      low={has && (
        <Write
          label={`Write to ${crew.name}`}
          value={text}
          onChange={(now) => { writing.write(COMMENT, now) }}
          sending={sending}
          onSend={() => { onComment(has.id, text.trim(), () => { writing.putAway(COMMENT, text) }) }}
          below={waits && <OnItsWay waits={waits} around={around} />}
        />
      )}
    >
      <div className="agent">
        <div className="agent-who">
          <Portrait name={crew.name} face={crew.portrait} size={58} silent />
          <div>
            <h1><Words>{crew.name}</Words></h1>
            <p style={{ color: `var(--${color})` }} data-loud={color !== 'mut' || undefined}>{says}{on_shift && last_heard !== null && <span className="agent-heard">, heard from <HeardAt at={last_heard} /></span>}</p>
          </div>
        </div>
        {work.waiting_on_you > 0 && (
          <div className="holds">
            <Leads href={to.waiting} className="line holds-only">
              <Icon name="waiting" size={22} color="ask" />
              <span className="line-words"><Words>{`${crew.name} asks you ${work.waiting_on_you === 1 ? 'something' : `${String(work.waiting_on_you)} things`}`}</Words></span>
              <span className="line-now">Answer</span>
              <Icon name="chevron" size={18} color="mut" />
            </Leads>
          </div>
        )}
        {work.has.length > 0 && <Part name="Has now">{work.has.map((row) => <Now key={row.id} row={row} href={to.issue(row.id)} saidOf={saidOf} pullHref={pullHref} />)}</Part>}
        {work.has.length + work.checks.length === 0 && <Part name="Has now"><Small>{on_shift ? 'Nothing. It can take an issue by itself.' : 'Nothing.'}</Small></Part>}
        {work.checks.length > 0 && <Part name="Is checking"><Briefs>{work.checks.map((row) => <Brief key={row.id} row={row} href={to.issue(row.id)} more={row.claim && <>for <Lasting since={row.claim.since} /></>} />)}</Briefs></Part>}
        {work.owns.length > 0 && <Part name="Also owns"><Briefs>{work.owns.map((row) => <Brief key={row.id} row={row} href={to.issue(row.id)} more={whyOf(row)} />)}</Briefs></Part>}
        {work.lately.length > 0 && (
          <Part name="In the last day">
            <Briefs>
              {work.lately.map(({ row, what, at }) => (
                <Fragment key={`${row.id} ${what} ${String(at)}`}><Brief row={row} href={to.issue(row.id)} more={<Became row={row} what={what} at={at} />} /></Fragment>
              ))}
            </Briefs>
          </Part>
        )}
        {work.all > work.has.length + work.checks.length + work.owns.length + work.lately.length && <Small>The rest is on your Mac.</Small>}
      </div>
    </Screen>
  )
}

function whyOf({ flags }: IssueRow): string | null {
  const [flag] = flags
  if (flag === undefined) return null
  if (typeof flag === 'object' && 'blocked' in flag && flag.blocked.by.length > 1) return `blocked by ${String(flag.blocked.by.length)} issues`
  const words = flagWords(flag)
  return words.charAt(0).toLowerCase() + words.slice(1)
}

function Became({ row, what, at }: Lately) {
  const on = useClock((now) => atTime(at, now))
  if (row.flags.includes('needs_your_check')) return 'waits for your check'
  const words = { done: 'done', let_go: 'let go', checked: 'checked', sent_back: 'sent back' }[what]
  return <>{words} {on}</>
}

function Part({ name, children }: { name: string; children: ReactNode }) {
  return <section className="agent-part"><h2>{name}</h2>{children}</section>
}
function Briefs({ children }: { children: ReactNode }) {
  return <ul className="rows">{children}</ul>
}

function Brief({ row, href, more }: { row: IssueRow; href: string; more: ReactNode }) {
  return (
    <li data-key={row.id}>
      <Leads href={href} className="row brief">
        <StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={22} silent />
        <span className="row-words">
          <span className="row-what"><Title>{row.title}</Title></span>
          <span className="small">{row.id}{more !== null && <>, {more}</>}</span>
        </span>
      </Leads>
    </li>
  )
}

/** The issue that somebody works on, how much of it is shown to work, and its pull requests. */
function Now({ row, href, saidOf, pullHref }: { row: IssueRow; href: string } & Pick<AgentProps, 'saidOf' | 'pullHref'>) {
  const [shown, all] = row.done_means
  return (
    <div className="has-now">
      <Leads href={href} className="row has-issue">
        <StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={23} silent />
        <span className="row-words">
          <span className="row-what"><Title lines={3}>{row.title}</Title></span>
          <span className="small">{row.id}{row.claim && <>, for <Lasting since={row.claim.since} /></>}</span>
          {all > 0 && (
            <>
              {all <= 12 && <span className="bits" aria-hidden="true">{Array.from({ length: all }, (_, i) => <span key={i} data-on={i < shown || undefined} />)}</span>}
              <span className="small">{shown} of {all} shown to work</span>
            </>
          )}
        </span>
      </Leads>
      {row.pulls.map((pull) => {
        const said = saidOf?.(pull) ?? {}
        const checks = checksSaid(said)
        const running = said.checks?.running ?? 0
        const comments = commentsSaid(said)
        const fact = (icon: IconName, words: string, color: string) => <span className="pull-fact" data-loud={color !== 'mut' || undefined} style={{ color: `var(--${color})` }}><Icon name={icon} size={19} />{words}</span>
        return (
          <Leads key={`${pull.repo} ${String(pull.number)}`} href={pullHref(pull)} className="has-pull">
            <span className="has-pull-first"><Icon name="pr" size={20} color="mut" /><span>Pull request {pull.number}</span><span className="small">{pull.state.charAt(0).toUpperCase() + pull.state.slice(1)}</span></span>
            {checks && fact(checks.color === 'stuck' ? 'blocked' : 'check', `${checks.says.charAt(0).toUpperCase()}${checks.says.slice(1)}${running > 0 ? `, ${String(running)} ${running === 1 ? 'is' : 'are'} running` : ''}`, checks.color)}
            {comments && fact('comment', comments.says, comments.color)}
          </Leads>
        )
      })}
    </div>
  )
}
