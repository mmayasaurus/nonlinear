import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { TextLink } from '../../parts/link.tsx'
import type { Agent, LastKnown, Limit, PlanAccount } from '../usage-and-files.ts'
import { around, atTime, capital, headline, isUsedUp, listed, many, percent, runsOut } from './words.ts'

export interface PlansProps {
  /** In the order in which they stand under "AI accounts". */
  accounts: readonly PlanAccount[]
  /** When they were asked the last time. */
  askedAt: number | null
  /** The IDs of those that are being asked just now. */
  asking: readonly string[]
  /** Asks one again, or all of them. */
  onAsk: (account?: string) => void
  /** Leads to "AI accounts". */
  accountsHref: string
  /** Opens a list with these issues. `title` says what they have in common. */
  onShowIssues: (issues: string[], title: string) => void
  /** Why nothing can be asked now. */
  off?: string | undefined
}

/** How full the AI plans are, with what needs a look at the very top. */
export function Plans({ accounts, askedAt, asking, onAsk, accountsHref, onShowIssues, off }: PlansProps) {
  // As one text, because the clock only draws again what has changed.
  const top = JSON.parse(useClock((now) => JSON.stringify(headline(accounts, now)))) as ReturnType<typeof headline>
  if (accounts.length === 0) {
    return (
      <section aria-label="How full your plans are">
        <Empty title="No AI account is here yet" actions={<Button href={accountsHref}>Look at AI accounts</Button>}>
          As soon as one is, this says how much of its plan is left.
        </Empty>
      </section>
    )
  }
  return (
    <section aria-label="How full your plans are">
      <h2 className="unseen">How full your plans are</h2>
      <div className="usage-now">
        <Icon name={top.look === 'done' ? 'check' : 'away'} size={20} color={top.look} />
        <p>
          <strong>{top.first}</strong> {top.rest}
        </p>
        <span className="usage-asked">
          {askedAt !== null && <span>Asked <Ago at={askedAt} />.</span>}
          <Button look="text" off={off} isPending={asking.length >= accounts.length} onPress={() => { onAsk() }}>
            Ask again
          </Button>
        </span>
      </div>
      <ul className="plans">
        {accounts.map((account) => (
          <li key={account.id} className="plan" data-single={account.answer.kind === 'cannot_ask' || account.answer.kind === 'asking' || undefined}>
            <div className="plan-who">
              <h3>{account.name}</h3>
              <Faces agents={account.agents} />
            </div>
            <div className="plan-says">
              <Answer
                account={account}
                isAsking={asking.includes(account.id)}
                onAsk={() => { onAsk(account.id) }}
                accountsHref={accountsHref}
                onShowIssues={onShowIssues}
                off={off}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Faces({ agents, size = 22 }: { agents: readonly Agent[]; size?: number }) {
  return (
    <span className="faces">
      {agents.map(({ name, portrait }) => <Portrait key={name} name={name} face={portrait} size={size} />)}
    </span>
  )
}

interface AnswerProps extends Pick<PlansProps, 'accountsHref' | 'onShowIssues' | 'off'> {
  account: PlanAccount
  isAsking: boolean
  onAsk: () => void
}

function Answer({ account, isAsking, onAsk, accountsHref, onShowIssues, off }: AnswerProps) {
  const { answer, name, program } = account
  const again = <Button look="text" off={off} isPending={isAsking} label={`Ask again: ${name}`} onPress={onAsk}>Ask again</Button>
  switch (answer.kind) {
    case 'limits':
      return (
        <>
          {answer.limits.map((limit) => <LimitBar key={limit.name} limit={limit} />)}
          {answer.limits.length === 0 && <p>{program} says that this plan has no limit.</p>}
          <OnIt account={account} limits={answer.limits} onShowIssues={onShowIssues} />
        </>
      )
    case 'no_answer':
      return (
        <>
          <Said icon="away" look="prog" more={again}>Didn’t answer <AtTime at={answer.at} /></Said>
          <p>It may not be signed in any more. <TextLink look="words" href={accountsHref}>Look at AI accounts</TextLink></p>
          <Before last={answer.last} />
        </>
      )
    case 'odd':
      return (
        <>
          <Said icon="away" look="prog" more={again}>{program} answered in a way Nonlinear doesn’t know yet</Said>
          <p>
            So there is no number here, instead of a wrong one.
            {answer.shows !== null && <> In {program} itself, <code>{answer.shows}</code> shows it.</>}
          </p>
          <Before last={answer.last} />
        </>
      )
    case 'paid_key':
      return (
        <>
          <Said icon="key" look="stuck">Runs on a paid key</Said>
          <p>
            So there is no limit to show, and each request costs money.{' '}
            <TextLink look="words" href={accountsHref}>Sign in with your plan</TextLink>
          </p>
        </>
      )
    case 'cannot_ask':
      return <p className="muted">Nonlinear can’t ask {program} how much is left.</p>
    case 'asking':
      return <p className="muted">Asking how much is left…</p>
  }
}

function Said({ icon, look, children, more }: { icon: IconName; look: 'prog' | 'stuck'; children: ReactNode; more?: ReactNode }) {
  return (
    <p className="plan-said">
      <strong data-look={look}><Icon name={icon} size={17} />{' '}<span>{children}</span></strong> {more}
    </p>
  )
}

function AtTime({ at, begins = false }: { at: number; begins?: boolean }) {
  return useClock((now) => (begins ? capital(atTime(at, now)) : atTime(at, now)))
}

function Before({ last }: { last: LastKnown | null }) {
  if (!last || last.limits.length === 0) return null
  return (
    <p className="muted">
      <AtTime at={last.at} begins /> it was: {last.limits.map(({ name, used }) => `${name} ${percent(used)} used`).join(', ')}
    </p>
  )
}

/** One limit: a bar, and the same in words. */
function LimitBar({ limit }: { limit: Limit }) {
  const isBad = useClock((now) => isUsedUp(limit, now) || runsOut(limit, now) !== undefined)
  const isOver = useClock((now) => limit.full_again !== null && limit.full_again <= now)
  const width = `${String(Math.max(0, Math.min(100, limit.used)))}%`
  return (
    <div className="limit" data-bad={isBad || undefined}>
      <span className="limit-name">{limit.name}</span>
      <svg className="limit-bar" aria-hidden="true">
        {/* When it has begun again, how much of it is used isn't known until the next answer. */}
        {!isOver && <rect width={width} height="8" rx="4" />}
      </svg>
      {isOver ? <span className="limit-used muted">Not known</span> : <strong className="limit-used">{percent(limit.used)} used</strong>}
      <span className="limit-again">
        {limit.full_again === null ? 'It didn’t say when it is full again'
          : isOver ? <>Began again <When at={limit.full_again} form="at" /></>
            : <>Full again <When at={limit.full_again} form="at" /></>}
      </span>
    </div>
  )
}

/** What a limit that runs out means for the work. */
function OnIt({ account, limits, onShowIssues }: { account: PlanAccount; limits: Limit[]; onShowIssues: PlansProps['onShowIssues'] }) {
  const said = useClock((now) => {
    const full = limits.find((limit) => isUsedUp(limit, now))
    if (full) return 'It is used up, so nobody can go on with it now'
    const first = Math.min(...limits.map((limit) => runsOut(limit, now) ?? Infinity))
    return first === Infinity ? '' : `At this speed it runs out ${around(first, now)}`
  })
  if (said === '') return null
  const { agents, issues } = account.working
  if (issues.length === 0 && account.credits === null) return <Said icon="away" look="stuck">{said}</Said>
  const who = agents.length > 3 ? many(agents.length, 'agent') : listed(agents)
  return (
    <>
      <Said icon="away" look="stuck">{said}</Said>
      <p>
        {issues.length > 0 && agents.length > 0 && `${who} ${agents.length === 1 ? 'has' : 'have'} ${many(issues.length, 'issue')} on it. `}
        {account.credits === false && 'No credits are left to go on with. '}
        {account.credits === true && 'It could go on with credits, and those cost money. '}
        {issues.length > 0 && (
          <Button look="text" onPress={() => { onShowIssues([...issues], `Being worked on with ${account.name}`) }}>Show the issues</Button>
        )}
      </p>
    </>
  )
}
