import { useIsBuilt } from '../shell/around.ts'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { LiveAccounts } from './live-accounts.tsx'
import { LiveCrew } from './live-crew.tsx'
import { LiveFolders } from './live-folders.tsx'
import { LiveHouseRules } from '../house-rules/live.tsx'
import { KeepConversations } from '../chats/keep.tsx'
import { OwnModels } from './own-models.tsx'
import { LiveHooks } from './live-hooks.tsx'
import { LiveTools } from '../tools/live.tsx'

/** "Crew and accounts", with its five pages, and the one behind "Crew". */
export function CrewAndAccounts({ page }: ScreenProps) {
  const isBuilt = useIsBuilt()
  if (page === 'folders') return <LiveFolders waitingHref={isBuilt('/waiting') ? addressOf('/waiting') : undefined} />
  if (page === 'accounts') return <LiveAccounts />
  if (page === 'rules') return <LiveHouseRules />
  if (page === 'tools') return <LiveTools />
  if (page === 'conversations') return <KeepConversations />
  if (page === 'models') return <OwnModels />
  return page === 'hooks' ? <LiveHooks /> : <LiveCrew />
}
