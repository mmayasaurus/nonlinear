import type { ReactNode } from 'react'
import { Icon } from '../../../icons/icon.tsx'
import { FromOutside, StatusMark } from '../../../icons/marks.tsx'
import { Portrait } from '../../../icons/portraits.tsx'
import { Lasting, useClock } from '../../../parts/ago.tsx'
import { textOf, type Sending } from '../../../parts/drafts.ts'
import { Leads } from '../../../parts/link.tsx'
import { Title } from '../../../parts/title.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { HeardAt } from '../../../screens/crew/heard.tsx'
import { checkWords, commentWords } from '../../../screens/crew/pull-words.ts'
import type { FromStore } from '../../../screens/panes/store.ts'
import { flagWords } from '../../../parts/flag-words.ts'
import type { CrewMember } from '../../../wire/CrewMember.ts'
import type { IssueRow } from '../../../wire/IssueRow.ts'
import type { Lately } from '../../../wire/Lately.ts'
import type { PullMark } from '../../../wire/PullMark.ts'
import { atTime } from '../../around.ts'
import { Goes } from '../../parts/goes.tsx'
import { Back, Rows, Screen, Small } from '../../parts/screen.tsx'
import { Write } from '../../parts/write.tsx'
import { OnItsWay } from '../waiting/waiting.tsx'
import { doingSaid, type CrewProps } from './crew.tsx'
import { aboutAgent, commentOn, issueOfComment } from './drafts.ts'
import '../waiting/waiting.css'
import './crew.css'

export interface AgentProps extends Omit<CrewProps, 'members' | 'useAllDrafts' | 'write'> {
  member: CrewMember
  /** The page of a pull request at GitHub. */
  pullHref: (pull: PullMark) => string
  /** The store's own hook. What is written here is kept with the agent, see drafts.ts. */
  useDrafts: FromStore['useDrafts']
  /** `useSend()` for the comment on this issue. */
  sending: Sending
  /** A comment on the issue that it has now: that is how one talks to an agent until there are
      chats. */
  onComment: (issue: string, text: string, then: () => void) => void
}

/** One of the crew: what it has now, what it owns, and what it did in the last day. */
export function Agent(props: AgentProps) {
  // Another agent is another page: it begins at its top.
  return <One key={props.member.crew.id} {...props} />
}

function One({ around, member, saidOf, projects, pullHref, useDrafts, sending, onComment }: AgentProps) {
  const { crew, last_heard, work } = member
  const { says, color } = doingSaid(member, projects)
  const [has] = work.has
  // Whoever writes means the issue that stands there now. If the agent takes another one
  // meanwhile, the words still go where they were meant to go, until they are sent or gone.
  const writing = useDrafts(aboutAgent(crew.id))
  const [begun] = Object.entries(writing.drafts).flatMap(([name, { text: words }]) => (words.trim() === '' ? [] : issueOfComment(name) ?? []))
  const at = begun ?? has?.id
  const draft = commentOn(at ?? '')
  const text = textOf(writing, draft)
  const waits = around.waits.find(({ issue, is }) => issue === at && is === 'comment')
  const { to } = around
  return (
    <Screen
      label={crew.name}
      head={<Back to={to.crew}>Crew</Back>}
      low={at !== undefined && (
        <Goes>
          <Write
            label={`Write to ${crew.name}`}
            value={text}
            onChange={(now) => { writing.write(draft, now) }}
            sending={sending}
            hint={at === has?.id ? `Goes to ${at}` : `Goes to ${at}. ${crew.name} doesn’t have that one now.`}
            onSend={() => { onComment(at, text.trim(), () => { writing.putAway(draft, text) }) }}
            below={waits && <OnItsWay waits={waits} around={around} />}
          />
        </Goes>
      )}
    >
      <div className="agent">
        <div className="agent-who">
          <Portrait name={crew.name} face={crew.portrait} size={58} silent />
          <div>
            <h1><Words>{crew.name}</Words></h1>
            <p style={{ color: `var(--${color})` }} data-loud={color !== 'mut' || undefined}>{says}{crew.on_shift && last_heard !== null && <span className="agent-heard">, heard from <HeardAt at={last_heard} /></span>}</p>
          </div>
        </div>
        {work.waiting_on_you > 0 && (
          <div className="holds">
            <Goes>
              <Leads href={to.waiting} className="line holds-only">
                <Icon name="waiting" size={22} color="ask" />
                <span className="line-words"><Words>{`${crew.name} asks you ${work.waiting_on_you === 1 ? 'something' : `${String(work.waiting_on_you)} things`}`}</Words></span>
                <span className="line-now">Answer</span>
                <Icon name="chevron" size={18} color="mut" />
              </Leads>
            </Goes>
          </div>
        )}
        {work.has.length > 0 && <Part name="Has now"><Rows>{work.has.map((row) => <Now key={row.id} row={row} href={to.issue(row.id)} saidOf={saidOf} pullHref={pullHref} />)}</Rows></Part>}
        {work.has.length + work.checks.length === 0 && <Part name="Has now"><Small>{crew.on_shift ? 'Nothing. It can take an issue by itself.' : 'Nothing.'}</Small></Part>}
        {work.checks.length > 0 && <Part name="Is checking"><Rows>{work.checks.map((row) => <Brief key={row.id} row={row} href={to.issue(row.id)} more={row.claim && <>for <Lasting since={row.claim.since} /></>} />)}</Rows></Part>}
        {work.owns.length > 0 && <Part name="Also owns"><Rows>{work.owns.map((row) => <Brief key={row.id} row={row} href={to.issue(row.id)} more={whyOf(row)} />)}</Rows></Part>}
        {work.lately.length > 0 && (
          <Part name="In the last day">
            <Rows>
              {/* The core says only the last thing of each issue, so the issue alone is the key. */}
              {work.lately.map(({ row, what, at }) => <Brief key={row.id} row={row} href={to.issue(row.id)} more={<Became row={row} what={what} at={at} />} />)}
            </Rows>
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

function Brief({ row, href, more }: { row: IssueRow; href: string; more: ReactNode }) {
  return (
    <li data-key={row.id}>
      <Leads href={href} className="row brief">
        <StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={22} silent />
        <span className="row-words">
          <span className="row-what"><Title>{row.title}</Title></span>
          <span className="small">{row.id}{more !== null && <>, {more}</>}</span>
          {row.outside && <FromOutside />}
        </span>
      </Leads>
    </li>
  )
}

/** The issue that somebody works on, how much of it is shown to work, and its pull requests. */
function Now({ row, href, saidOf, pullHref }: { row: IssueRow; href: string } & Pick<AgentProps, 'saidOf' | 'pullHref'>) {
  const [shown, all] = row.done_means
  return (
    <li className="has-now" data-key={row.id}>
      <Leads href={href} className="row has-issue">
        <StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={23} silent />
        <span className="row-words">
          <span className="row-what"><Title lines={3}>{row.title}</Title></span>
          <span className="small">{row.id}{row.claim && <>, for <Lasting since={row.claim.since} /></>}</span>
          {row.outside && <FromOutside />}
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
        const facts = [said.checks && checkWords(said.checks), commentWords(said.comments ?? 0)].filter((one) => one !== undefined)
        return (
          <Goes key={`${pull.repo} ${String(pull.number)}`}>
            <Leads href={pullHref(pull)} className="has-pull">
              <span className="has-pull-first"><Icon name="pr" size={20} color="mut" /><span>Pull request {pull.number}</span><span className="small">{pull.state.charAt(0).toUpperCase() + pull.state.slice(1)}</span></span>
              {facts.map(({ icon, words, loud }) => (
                <span key={icon} className="pull-fact" data-loud={loud && true} style={{ color: `var(--${loud ?? 'mut'})` }}><Icon name={icon} size={19} />{words}</span>
              ))}
            </Leads>
          </Goes>
        )
      })}
    </li>
  )
}
