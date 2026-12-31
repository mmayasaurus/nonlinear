import { Icon } from '../../icons/icon.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { limitOf } from '../usage/from-server.ts'
import { isKnown, NEARLY_FULL, percent } from '../usage/words.ts'
import { TextLink } from '../../parts/link.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import { programs, untried } from './words.ts'

// A usual sign-in can be on the list before its program has ever been installed.
export function isListed(one: AccountView) {
  return one.installed || one.id !== null || !programs[one.program].usual
}

/** How an account is, in a few words. */
export function stateOf(account: AccountView): { is: 'plan' | 'paid' | 'own' | 'out' | 'unknown' | 'missing'; words: string } {
  const { installed, own_key, signed_in, family, program } = account
  if (program === 'other') return { is: 'unknown', words: 'Start in Terminal' }
  if (!installed) return { is: 'missing', words: `${programs[program].name} isn’t on this Mac` }
  if (own_key) return { is: 'own', words: `Uses the key of your ${family} plan` }
  if (signed_in === 'plan') return { is: 'plan', words: 'Signed in with a plan' }
  if (signed_in === 'paid_key') return { is: 'paid', words: 'Runs on a paid key' }
  return signed_in === 'no' ? { is: 'out', words: 'Not signed in' } : { is: 'unknown', words: 'Not known' }
}

/** How an account appears when choosing what an agent runs on. */
export function accountChoice(one: AccountView) {
  const { is, words } = stateOf(one)
  const status = is === 'paid' ? 'Runs on a paid key. Each request costs money.' : is === 'plan' || is === 'own' ? undefined : words
  const note = !programs[one.program].tried || (one.own_key && one.program !== 'claude') ? [status, untried].filter(Boolean).join(' · ') : status
  return { id: one.label, name: one.label, right: one.allowances && <AccountUsage account={one} />, ...(note !== undefined && { note }) }
}

export function companyOf(one: AccountView) {
  return one.own_key ? 'Z.ai (GLM)' : one.family === 'Gemini' ? 'Google (Gemini)' : programs[one.program].maker
}

export function accountChoices(accounts: readonly AccountView[]) {
  if (accounts.length <= 6) return accounts.map(accountChoice)
  return accounts.toSorted((a, b) => companyOf(a).localeCompare(companyOf(b))).map((one) => {
    return { ...accountChoice(one), group: companyOf(one) }
  })
}

/** Show the fullest current limit by name. A limit can apply to just one model. */
function AccountUsage({ account }: { account: AccountView }) {
  const limits = account.allowances?.allowances.map(limitOf) ?? []
  const index = useClock((now) => {
    let fullest = -1
    let used = -1
    limits.forEach((limit, i) => {
      if (!limit.allowance?.costs_money && isKnown(limit, now) && limit.used > used) {
        fullest = i
        used = limit.used
      }
    })
    return fullest
  })
  const limit = limits[index]
  if (!limit || limit.used === null) return null
  const warn = limit.used >= NEARLY_FULL
  return (
    <span className="account-usage" data-warn={warn || undefined}>
      <span><svg aria-hidden="true" width="56" height="6"><rect width={`${String(Math.min(100, limit.used))}%`} height="6" rx="3" /></svg> {percent(limit.used)} used</span>
      <span>{limit.name}{limit.full_again !== null && <> · Resets <When at={limit.full_again} form="at" /></>}</span>
    </span>
  )
}

export function AskAccounts({ ask }: { ask: () => void }) {
  return <Button size="snug" look="text" onPress={ask}>Ask again</Button>
}

/** "Runs on a paid key", loud, because it costs money. */
export function PaidWords() {
  return (
    <span className="paid-words">
      <Icon name="key" size={17} />
      Runs on a paid key
    </span>
  )
}

/** How an agent on this account runs: what it costs, or why it can't start. With the way to
    "AI accounts" where something is to do there. */
export function HowItRuns({ account, href }: { account: AccountView; href: string }) {
  const { is, words } = stateOf(account)
  if (is === 'paid') {
    return (
      <>
        <PaidWords />
        <span className="agent-costs">Each request costs money.</span>
        <TextLink href={href} look="words">Sign in with your plan</TextLink>
      </>
    )
  }
  const warn = !programs[account.program].tried || (is === 'own' && account.program !== 'claude')
  if (is === 'plan') return warn ? `${words}. ${untried}` : words
  return (
    <>
      {is === 'own' ? `${words}.` : is === 'unknown' ? account.program === 'other' ? 'Start this command in Terminal.' : 'Nonlinear can’t confirm the sign-in.' : `${words}. It can’t start before that.`} {warn && untried}{' '}
      <TextLink href={href} look="words">Look at AI accounts</TextLink>
    </>
  )
}
