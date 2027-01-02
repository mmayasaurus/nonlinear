import { Switch } from '../../parts/tick.tsx'
import { usePref } from '../../store/hooks.tsx'
import { Section, Setting } from './section.tsx'
import { LiveBackups } from '../backups/live.tsx'
import { AroundSettings } from '../chats/around-settings.tsx'
import { CrewContext, LongChat } from '../chats/context.tsx'
import { KeepConversations } from '../chats/keep.tsx'
import { LiveAccounts } from '../crew/live-accounts.tsx'
import { LiveFolders } from '../crew/live-folders.tsx'
import { OwnModels } from '../crew/own-models.tsx'
import { LiveHouseRules } from '../house-rules/live.tsx'
import { LivePractice } from '../practice/live.tsx'
import { ChatPreferences } from '../preferences/chat-preferences.tsx'
import { AppearancePage, General, LiveFinding, NotificationsPage, useWhatIsSaved } from '../preferences/live.tsx'
import { Permissions } from '../preferences/permissions.tsx'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { LiveTools } from '../tools/live.tsx'
import type { SettingsPageId } from './table.ts'

/** Settings: each page of ./table.ts with what the store has. */
export function SettingsScreen({ page = 'general' }: ScreenProps) {
  switch (page as SettingsPageId) {
    case 'general': return <General />
    case 'appearance': return <AppearancePage />
    case 'notifications': return <NotificationsPage />
    case 'search': return <LiveFinding />
    case 'backups': return <LiveBackups />
    case 'permissions': return <PermissionsPage />
    case 'chats': return <ChatsPage />
    case 'rules': return <LiveHouseRules />
    case 'tools': return <LiveTools />
    case 'accounts': return <LiveAccounts />
    case 'models': return <OwnModels />
    case 'practice': return <LivePractice />
  }
}

function PermissionsPage() {
  const isBuilt = useIsBuilt()
  return <Permissions {...useWhatIsSaved()} folders={<LiveFolders waitingHref={isBuilt('/waiting') ? addressOf('/waiting') : undefined} />} />
}

function ChatsPage() {
  const [show, setShow] = usePref<boolean>('chat.usage', true)
  return <ChatPreferences {...useWhatIsSaved()}><LongChat />
    <Section name="Usage">
      <Setting id="usage-warnings" name="Show usage warnings in chats" hint="Only you see them. Turning them off doesn’t change your notifications.">
        <Switch label="Show usage warnings in chats" isSelected={show} onChange={setShow}>{''}</Switch>
      </Setting>
    </Section><AroundSettings /><CrewContext /><KeepConversations /></ChatPreferences>
}
