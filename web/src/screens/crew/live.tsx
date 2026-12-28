import type { ScreenProps } from '../shell/screen.ts'
import { LiveAccounts } from './live-accounts.tsx'
import { LiveCrew } from './live-crew.tsx'
import { LiveHooks } from './live-hooks.tsx'

/** "Crew and accounts", with its three pages. */
export function CrewAndAccounts({ page }: ScreenProps) {
  if (page === 'accounts') return <LiveAccounts />
  return page === 'hooks' ? <LiveHooks /> : <LiveCrew />
}
