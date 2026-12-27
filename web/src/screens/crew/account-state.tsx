import { Icon } from '../../icons/icon.tsx'
import type { Account } from './types.ts'
import { programs } from './words.ts'

/** How an account is, in a few words. */
export function stateOf(account: Account): { is: 'plan' | 'paid' | 'own' | 'out' | 'unknown' | 'missing'; words: string } {
  const { installed, own_key, signed_in, family, program } = account
  if (!installed) return { is: 'missing', words: `${programs[program].name} isn’t on this Mac` }
  if (own_key) return { is: 'own', words: `Uses the key of your ${family} plan` }
  if (signed_in === 'plan') return { is: 'plan', words: 'Signed in with a plan' }
  if (signed_in === 'paid_key') return { is: 'paid', words: 'Runs on a paid key' }
  return signed_in === 'no' ? { is: 'out', words: 'Not signed in' } : { is: 'unknown', words: 'Not known' }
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
