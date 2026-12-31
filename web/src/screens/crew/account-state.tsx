import { Icon } from '../../icons/icon.tsx'
import { TextLink } from '../../parts/link.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import { programs, untried } from './words.ts'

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
  const note = !programs[one.program].tried || one.own_key ? [status, untried].filter(Boolean).join(' · ') : status
  return { id: one.label, name: one.label, ...(note !== undefined && { note }) }
}

export function companyOf(one: AccountView) {
  return one.own_key ? 'Z.ai (GLM)' : one.family === 'Gemini' ? 'Google (Gemini)' : programs[one.program].maker
}

export function accountChoices(accounts: readonly AccountView[]) {
  if (accounts.length <= 6) return accounts.map(accountChoice)
  return accounts.toSorted((a, b) => companyOf(a).localeCompare(companyOf(b))).map((one) => {
    const choice = accountChoice(one)
    return { ...choice, note: [companyOf(one), choice.note].filter(Boolean).join(' · ') }
  })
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
  if ((is === 'unknown' && !programs[account.program].tried) || is === 'own') return untried
  if (is === 'plan') return words
  return (
    <>
      {is === 'unknown' ? 'Nobody knows whether it is signed in.' : `${words}. It can’t start before that.`}{' '}
      <TextLink href={href} look="words">Look at AI accounts</TextLink>
    </>
  )
}
