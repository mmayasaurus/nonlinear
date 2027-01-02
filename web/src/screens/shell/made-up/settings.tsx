// Real stage 1 settings pages wired into the made-up Shell with sample data, so browser tests
// exercise `shell.tsx` directly (focus on a found setting, Esc while writing, ⌘-click, reload,
// and missing settings) without duplicating frame logic.
import { useEffect, useState } from 'react'
import { accounts, hookPlaces, members, retired } from '../../../gallery/crew-samples.ts'
import { sampleCompanyKeysEmpty } from '../../../gallery/keys-samples.ts'
import { PracticeExample } from '../../../gallery/practice.tsx'
import { FoldersInSettings, WorktreesInSettings } from '../../../gallery/screens-waiting.tsx'
import { ToolsInSettings } from '../../../gallery/tools.tsx'
import { Button } from '../../../parts/button.tsx'
import { Settings, SettingsLine } from '../../../parts/settings.tsx'
import type { Drafting } from '../../../parts/drafts.ts'
import { toast } from '../../../parts/toast.tsx'
import type { Snapshot } from '../../../wire/Snapshot.ts'
import { Backups } from '../../backups/backups.tsx'
import { AccountsPage } from '../../crew/accounts-page.tsx'
import { SampleCrewContext, useSampleChatPreferences } from '../../../gallery/crew-context.tsx'
import { WhoIsThere } from '../../crew/who-is-there.tsx'
import { AroundSettings } from '../../chats/around-settings.tsx'
import { CrewScreen } from '../../crew/head.tsx'
import { HooksPage } from '../../crew/hooks-page.tsx'
import type { CrewLinks } from '../../crew/types.ts'
import { HouseRulesPage } from '../../house-rules/house-rules.tsx'
import { KeysSection } from '../../keys/keys-section.tsx'
import { DocsPreferences } from '../../preferences/docs.tsx'
import { LiveFinding } from '../../preferences/live.tsx'
import { Preferences } from '../../preferences/general.tsx'
import { Permissions } from '../../preferences/permissions.tsx'
import { PreferencesHead } from '../../preferences/head.tsx'
import { Appearance, type AppearancePart } from '../../appearance/appearance.tsx'
import { usualWhole } from '../../appearance/wear.ts'
import type { WholeLook } from '../../yours/made-of.ts'
import { useChoice } from '../router.tsx'
import { tellings, type Telling } from '../../preferences/telling.ts'
import { QuickShortcut } from '../../quick/quick-keys.tsx'
import { useAddress } from '../router.tsx'
import type { ScreenProps } from '../screen.ts'

const initialParams = new URLSearchParams(window.location.search)
const initialSettingsMode = initialParams.get('settings')
const initialDelay = Math.max(0, Number(initialParams.get('delay') ?? '0') || 0)
const now = new Date().setHours(14, 30, 0, 0)
const snapshots: Snapshot[] = [
  { at: now - 20 * 60_000, dir: 'backups/1', bytes: 24_000_000 },
  { at: now - 80 * 60_000, dir: 'backups/2', bytes: 24_000_000 },
]
const crewLinks: CrewLinks = {
  issue: (id) => `/issue/${id}`,
  pull: ({ number }) => `https://example.com/pull/${String(number)}`,
  agent: (id) => `/crew/${String(id)}`,
  questions: ({ name }) => `/waiting?agent=${name}`,
  accounts: '/crew/accounts',
}
const nothing = () => undefined
const emptyDrafting: Drafting = {
  drafts: {},
  write: nothing,
  putAway: nothing,
  throwAway: nothing,
}
const agentWriting: Drafting = {
  ...emptyDrafting,
  drafts: { 'new name': { from: '', text: 'agent-x' } },
}
const accountWriting: Drafting = {
  ...emptyDrafting,
  drafts: { 'account name': { from: '', text: 'Claude 2' } },
}

function useSettingsMode(): string | null {
  const { choices } = useAddress()
  return new URLSearchParams(choices).get('settings') ?? initialSettingsMode
}

function useSettingsDelay(): number {
  const { choices } = useAddress()
  const raw = new URLSearchParams(choices).get('delay')
  return raw === null ? initialDelay : Math.max(0, Number(raw) || 0)
}

/** Delays rendering a page's body when `?delay=ms` is set, matching how wired pages like
    `LiveCrew` show only their head with `aria-busy="true"` until the server answers. */
function useLoaded(delay: number, key: string): boolean {
  const [loadedKey, setLoadedKey] = useState(delay > 0 ? '' : key)
  useEffect(() => {
    if (delay <= 0) return
    const timer = setTimeout(() => {
      setLoadedKey(key)
    }, delay)
    return () => {
      clearTimeout(timer)
    }
  }, [delay, key])
  return delay <= 0 || loadedKey === key
}

export function MadeUpPreferences({ page }: ScreenProps) {
  const mode = useSettingsMode()
  const chatPreferences = useSampleChatPreferences(<AroundSettings />)
  const pageId = page === 'look' || page === 'permissions' || page === 'chats' || page === 'backups' || page === 'practice' || page === 'finding' || page === 'docs' ? page : 'general'
  const isLoaded = useLoaded(useSettingsDelay(), pageId)
  const [name, setName] = useState('Owner')
  const [draft, setDraft] = useState<string | null>(null)
  const [atLogin, setAtLogin] = useState(false)
  const [sendWith, setSendWith] = useState<'usual' | 'command' | 'enter'>('usual')
  const [tells, setTells] = useState<Telling[]>(tellings.filter(({ usual }) => usual).map(({ id }) => id))
  const [look, setLook] = useState<WholeLook>(usualWhole)
  const [part, setPart] = useChoice<AppearancePart>('part', 'colors', ['colors', 'fonts', 'icons'])

  if (!isLoaded) {
    return (
      <div className="prefs" aria-busy="true">
        <PreferencesHead on={pageId} />
      </div>
    )
  }

  if (page === 'permissions') return <Permissions />
  if (page === 'chats') return chatPreferences
  if (page === 'finding') return <LiveFinding />
  if (page === 'docs') return <DocsPreferences saving="saved" />
  if (page === 'practice') return <PracticeExample page="Key" off={undefined} />
  if (page === 'look') {
    return (
      <Appearance
        saving="saved"
        part={part}
        onPart={setPart}
        look={look}
        on={null}
        saved={[]}
        own={[]}
        onWear={nothing}
        onLook={setLook}
        onLater={nothing}
        onSave={nothing}
        onName={nothing}
        onTrash={nothing}
        onAddFont={nothing}
      />
    )
  }
  if (page === 'backups') {
    const isEmpty = mode === 'empty'
    return (
      <Backups
        snapshots={isEmpty ? [] : snapshots}
        bytes={isEmpty ? 0 : 48_000_000}
        failed={isEmpty ? 'The disk is full.' : null}
        second={isEmpty ? null : { kind: 'cloud', name: 'iCloud Drive', lastCopy: now - 20 * 60_000, state: 'works' }}
        leftover={null}
        isRunning={false}
        onBackUp={() => {
          toast({ text: 'Backup started.' })
        }}
        onShowInFinder={nothing}
        onChooseSecond={nothing}
        onTakeAway={nothing}
        onLookInside={nothing}
      />
    )
  }
  const save = () => {
    if (draft !== null && draft.trim() !== '') setName(draft.trim())
    setDraft(null)
  }
  return (
    <Preferences
      saving="saved"
      name={{
        value: draft ?? name,
        onChange: setDraft,
        saveTyped: save,
        saveShown: save,
        reset: () => {
          setDraft(null)
        },
        isWritten: draft !== null,
      }}
      atLogin={atLogin}
      onAtLogin={setAtLogin}
      quick={<QuickShortcut keys={null} onChange={nothing} onNone={nothing} />}
      sendWith={sendWith}
      onSendWith={setSendWith}
      practice={<PracticeExample page="Find" off={undefined} />}
      non={{ path: '~/.local/bin/non', linked: true, problem: null }}
      tells={tells}
      onTell={(what, on) => {
        setTells(on ? [...tells, what] : tells.filter((one) => one !== what))
      }}
      mac="allowed"
      onMac={nothing}
    />
  )
}

const ruleKnown = { crew: members.map(({ crew }) => crew), retired, projects: [], teams: [], models: [] }
const saves = { sending: { isSaving: false, refused: undefined }, save: nothing, looksLike: undefined, letGo: nothing }

function MadeUpRules() {
  const [chosen, choose] = useState('')
  return (
    <HouseRulesPage
      rules={[{ id: 1, words: 'Explain new words the first time you use them', is_for: ['everybody'], on: true }]}
      known={ruleKnown}
      chosen={chosen}
      onChoose={choose}
      saved={null}
      off={undefined}
      useDrafts={() => emptyDrafting}
      useAllDrafts={() => []}
      useSaving={() => saves}
      useActs={() => ({ turn: nothing, trash: nothing, notTurned: undefined, notTrashed: undefined })}
      useVersions={() => ({ versions: [], problem: undefined })}
      write={nothing}
    />
  )
}

export function MadeUpCrew({ page }: ScreenProps) {
  const mode = useSettingsMode()
  const pageId = page === 'rules' || page === 'accounts' || page === 'hooks' || page === 'folders' || page === 'tools' || page === 'models' || page === 'conversations' || page === 'worktrees' ? page : 'crew'
  const isLoaded = useLoaded(useSettingsDelay(), pageId)
  if (!isLoaded) return <CrewScreen page={pageId} isLoading />
  if (page === 'rules') return <MadeUpRules />
  const isEmpty = mode === 'empty'
  if (page === 'accounts') {
    return (
      <AccountsPage
        accounts={isEmpty ? [] : accounts}
        keys={
          <KeysSection
            data={sampleCompanyKeysEmpty}
            onAdd={nothing}
            onEdit={nothing}
            onReplace={nothing}
            onModels={nothing}
            onRemove={nothing}
            onEnterKey={nothing}
            onConfirmNoKey={nothing}
            onAllLimit={nothing}
          />
        }
        crew={members.map(({ crew }) => crew)}
        writing={isEmpty ? accountWriting : emptyDrafting}
        askedAt={isEmpty ? null : now}
        onAdd={() => {
          toast({ text: 'Add an account.' })
        }}
        onSignIn={nothing}
        onNeverMind={nothing}
        onAskAgain={() => {
          toast({ text: 'Asked again.' })
        }}
      />
    )
  }
  if (page === 'hooks') {
    return (
      <HooksPage
        places={hookPlaces}
        onAdd={nothing}
        onTakeAway={nothing}
        onLookAgain={nothing}
      />
    )
  }
  if (page === 'models') return <CrewScreen page="models" action={<Button data-setting="add-model" onPress={nothing}>Add a model</Button>}>
    <Settings label="On this Mac" place="models">
      <SettingsLine name="No models yet" state="Choose a model file and the program that runs it." />
    </Settings>
  </CrewScreen>
  if (page === 'conversations') return <CrewScreen page="conversations">
    <Settings label="On this Mac" place="keep-conversations">
      <SettingsLine name="How long to keep conversations" action={<Button data-setting="keep-conversations" onPress={nothing}>For good</Button>} />
    </Settings>
  </CrewScreen>
  if (page === 'folders') return <FoldersInSettings crewHref="/crew" askHref="/waiting?open=ask-" isEmpty={isEmpty} />
  if (page === 'worktrees') return <WorktreesInSettings empty={isEmpty} />
  if (page === 'tools') return <ToolsInSettings isEmpty={isEmpty} />
  return (
    <WhoIsThere
      contextSettings={<SampleCrewContext />}
      members={members}
      retired={isEmpty ? [] : retired}
      accounts={accounts}
      links={crewLinks}
      writing={isEmpty ? agentWriting : emptyDrafting}
      onAdd={() => {
        toast({ text: 'Add an agent.' })
      }}
      onChange={nothing}
      onShowSignOn={nothing}
      onRetire={nothing}
      onBringBack={nothing}
      folders={{ ask: true, folders: isEmpty ? 0 : 5, waiting: isEmpty ? 0 : 1, href: '/crew/folders' }}
      talk="little"
      talkHref="#talk"
    />
  )
}
