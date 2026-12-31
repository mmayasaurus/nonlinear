import { useIsBuilt } from '../shell/around.ts'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { LiveAccounts } from './live-accounts.tsx'
import { LiveCrew } from './live-crew.tsx'
import { LiveFolders } from './live-folders.tsx'
import { LiveHouseRules } from '../house-rules/live.tsx'
import { LiveHooks } from './live-hooks.tsx'

/** "Crew and accounts", with its four pages, and the one behind "Crew". */
export function CrewAndAccounts({ page }: ScreenProps) {
  const isBuilt = useIsBuilt()
  if (page === 'folders') return <LiveFolders waitingHref={isBuilt('/waiting') ? addressOf('/waiting') : undefined} />
  if (page === 'accounts') return <LiveAccounts />
  if (page === 'rules') return <LiveHouseRules />
  return page === 'hooks' ? <LiveHooks /> : <LiveCrew />
}
