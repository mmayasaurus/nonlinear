import { useRef, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Goes } from '../goes.tsx'
import { listed } from '../../parts/listed.ts'
import type { Agent, LastKnown, Limit, PlanAccount } from '../usage-and-files.ts'
import { around, atTime, capital, headline, isKnown, isUsedUp, many, percent, quoted, runsOut, tooEarly, troubles } from './words.ts'

export interface PlansProps {
  /** In the order in which they stand under "AI accounts". */
  accounts: readonly PlanAccount[]
  /** The IDs of those that are being asked just now. */
  asking: readonly string[]
  /** Asks one again, or all of them. All: every one that can be asked, but not one that
      Nonlinear has stopped asking. Without it there is no button: nobody can be asked yet. */
  onAsk?: ((account?: string) => void) | undefined
  /** Leads to "AI accounts". Without it nothing does: that page isn't there yet. */
  accountsHref?: string | undefined
  /** Opens a list with these issues. `title` says what they have in common. */
  onShowIssues: (issues: string[], title: string) => void
  /** Why nothing can be asked now. */
  off?: string | undefined
}

const MINUTE = 60_000
/** When an account answered, if its answer has a time. */
const answeredAt = ({ answer }: PlanAccount) => ('at' in answer ? answer.at : undefined)
/** Whether "Ask again" for all asks this one. */
const isAsked = ({ answer }: PlanAccount) => answer.kind !== 'cannot_ask' && answer.kind !== 'used_model'

/** How full the AI plans are, with what needs a look at the very top. */
export function Plans({ accounts, asking, onAsk, accountsHref, onShowIssues, off }: PlansProps) {
  // As one text, because the clock only draws again what has changed.
  const top = JSON.parse(useClock((now) => JSON.stringify(headline(accounts, now)))) as ReturnType<typeof headline>
  const asked = accounts.filter(isAsked)
  const early = useClock((now) => tooEarly(asked, now))
  if (accounts.length === 0) {
    return (
      <section aria-label="How full your plans are">
        <Empty title="No AI account is here yet" actions={accountsHref !== undefined && <Button href={accountsHref}>Look at AI accounts</Button>}>
          As soon as one is, this says how much of its plan is left.
        </Empty>
      </section>
    )
  }
  // Each account is asked by itself. One time stands for all only if they answered together.
  const times = accounts.flatMap((account) => answeredAt(account) ?? [])
  const oldest = Math.min(...times)
  const isTogether = times.length > 0 && Math.max(...times) - oldest < MINUTE
  return (
    <section aria-label="How full your plans are">
      <h2 className="unseen">How full your plans are</h2>
      <div className="usage-now">
        <Icon name={top.look === 'done' ? 'check' : 'away'} size={20} color={top.look} />
        <p>
          <strong>{top.first}</strong> {top.rest}
        </p>
        <span className="usage-asked">
          {isTogether && <span>Asked <Ago at={oldest} />.</span>}
          {onAsk && (
            <Button
              look="text"
              off={off ?? (early === '' ? undefined : early)}
              isPending={asked.length > 0 && asked.every(({ id }) => asking.includes(id))}
              onPress={() => { onAsk() }}
            >
              Ask again
            </Button>
          )}
        </span>
      </div>
      <ul className="plans">
        {accounts.map((account) => (
          <Account
            key={account.id}
            account={account}
            isAsking={asking.includes(account.id)}
            saysWhen={!isTogether}
            onAsk={onAsk && (() => { onAsk(account.id) })}
            accountsHref={accountsHref}
            onShowIssues={onShowIssues}
            off={off}
          />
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

interface AccountProps extends Pick<PlansProps, 'accountsHref' | 'onShowIssues' | 'off'> {
  account: PlanAccount
  isAsking: boolean
  /** Its own time stands at it, because the accounts didn't answer together. */
  saysWhen: boolean
  onAsk: (() => void) | undefined
}

function Account({ account, isAsking, saysWhen, onAsk, accountsHref, onShowIssues, off }: AccountProps) {
  const { answer, name } = account
  const line = useRef<HTMLLIElement>(null)
  const at = answeredAt(account)
  const early = useClock((now) => tooEarly([account], now))
  // It goes when the account answers. Then its line has the focus. With another kind of answer it
  // is another button: after one that used a model, it takes from the plan.
  const again = onAsk && (
    <Goes key={answer.kind} to={line}>
      <Button look="text" off={off ?? (early === '' ? undefined : early)} isPending={isAsking} label={`Ask again: ${name}`} onPress={onAsk}>Ask again</Button>
    </Goes>
  )
  return (
    <li ref={line} tabIndex={-1} className="plan" data-single={answer.kind === 'cannot_ask' || answer.kind === 'asking' || undefined}>
      <div className="plan-who">
        <h3><Words>{name}</Words></h3>
        <Faces agents={account.agents} />
        {/* While it is asked, also where the numbers of before still stand. */}
        {isAsking && answer.kind !== 'asking' ? <small>Asking…</small>
          : saysWhen && at !== undefined && answer.kind !== 'no_answer' && <small>Asked <Ago at={at} short /></small>}
      </div>
      <div className="plan-says">
        <Answer account={account} again={again} accountsHref={accountsHref} onShowIssues={onShowIssues} />
      </div>
    </li>
  )
}

interface AnswerProps extends Pick<PlansProps, 'accountsHref' | 'onShowIssues'> {
  account: PlanAccount
  /** "Ask again" for this account. */
  again: ReactNode
}

function Answer({ account, again, accountsHref, onShowIssues }: AnswerProps) {
  const { answer, program } = account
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
          <p>It may not be signed in any more.{accountsHref !== undefined && <> <TextLink look="words" href={accountsHref}>Look at AI accounts</TextLink></>}</p>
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
    case 'used_model':
      return (
        <>
          <Said icon="away" look="prog" more={again}>{program} used a model to answer that, so Nonlinear has stopped asking it</Said>
          <p>
            That took a little from this plan, and asking again would take more.
            {answer.shows !== null && <> In {program} itself, <code>{answer.shows}</code> shows how much is left.</>}
          </p>
          <Before last={answer.last} />
        </>
      )
    case 'paid_key':
      return (
        <>
          <Said icon="key" look="stuck">Runs on a paid key</Said>
          <p>
            So there is no limit to show, and each request costs money.
            {accountsHref !== undefined && <> <TextLink look="words" href={accountsHref}>Sign in with your plan</TextLink></>}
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
  // When it has begun again, how much of it is used isn't known until the next answer. And a
  // number that is none is never drawn as if it were 0.
  const isShown = useClock((now) => isKnown(limit, now))
  const width = `${String(Math.max(0, Math.min(100, limit.used)))}%`
  return (
    <div className="limit" data-bad={isBad || undefined}>
      <span className="limit-name"><Words>{limit.name}</Words></span>
      <svg className="limit-bar" aria-hidden="true">
        {isShown && <rect width={width} height="8" rx="4" />}
      </svg>
      {isShown ? <strong className="limit-used">{percent(limit.used)} used</strong> : <span className="limit-used muted">Not known</span>}
      <span className="limit-again">
        {limit.full_again === null ? 'It didn’t say when it is full again'
          : isOver ? <>Began again <When at={limit.full_again} form="at" /></>
            : <>Full again <When at={limit.full_again} form="at" /></>}
      </span>
    </div>
  )
}

/** What the limits that are used up or run out mean for the work. Each one is named: the color
    of its bar alone says nothing to whoever can't see it. */
function OnIt({ account, limits, onShowIssues }: { account: PlanAccount; limits: Limit[]; onShowIssues: PlansProps['onShowIssues'] }) {
  const canPay = account.credits === true
  const said = useClock((now) =>
    troubles(limits, now).map((one) => {
      const name = quoted(one.limit.name)
      if (one.is === 'runs_out') return `At this speed ${name} runs out ${around(one.at, now)}`
      // Only the server knows whether this limit stops everybody. And with credits somebody can go on.
      return one.limit.stops_all === true && !canPay ? `${name} is used up, so nobody can go on with it now` : `${name} is used up`
    }).join('\n'))
  if (said === '') return null
  const lines = said.split('\n').map((line) => <Said key={line} icon="away" look="stuck">{line}</Said>)
  const { agents, issues } = account.working
  if (issues.length === 0 && account.credits === null) return lines
  const who = agents.length > 3 ? many(agents.length, 'agent') : listed(agents)
  return (
    <>
      {lines}
      <p>
        {issues.length > 0 && agents.length > 0 && `${who} ${agents.length === 1 ? 'has' : 'have'} ${many(issues.length, 'issue')} on it. `}
        {account.credits === false && 'No credits are left to go on with. '}
        {canPay && 'It could go on with credits, and those cost money. '}
        {issues.length > 0 && (
          <Button look="text" onPress={() => { onShowIssues([...issues], `Being worked on with ${account.name}`) }}>Show the issues</Button>
        )}
      </p>
    </>
  )
}
