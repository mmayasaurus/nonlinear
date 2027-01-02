import { useEffect, useState } from 'react'
import { RouterProvider } from 'react-aria-components'
import { Choices } from '../parts/choices.tsx'
import type { Drafting } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Backups } from '../screens/backups/backups.tsx'
import { AccountsPage } from '../screens/crew/accounts-page.tsx'
import { SampleCrewContext, useSampleChatPreferences } from './crew-context.tsx'
import { WhoIsThere } from '../screens/crew/who-is-there.tsx'
import { HooksPage } from '../screens/crew/hooks-page.tsx'
import { crewSearch } from '../screens/crew/settings-search.ts'
import type { CrewLinks } from '../screens/crew/types.ts'
import { WorkStrip } from '../screens/crew/work-strip.tsx'
import { Preferences } from '../screens/preferences/general.tsx'
import { PreferencesColumn, PreferencesHead } from '../screens/preferences/head.tsx'
import { permissionChoices } from '../screens/preferences/permissions.tsx'
import { PreferencesLook } from '../screens/preferences/look.tsx'
import { preferencesSearch } from '../screens/preferences/settings-search.ts'
import { tellings, type Telling } from '../screens/preferences/telling.ts'
import type { OnShiftAgent, SettingHit, SettingsGroup, SettingsOther } from '../screens/shell/settings-find.ts'
import { SettingsSide } from '../screens/shell/settings-side.tsx'
import { useSmallWindow } from '../screens/shell/sidebar.tsx'
import { usualLook, useLook, type Look, type RowHeight } from '../theme/look.ts'
import type { Snapshot } from '../wire/Snapshot.ts'
import { accounts, hookPlaces, members, retired, saidOf } from './crew-samples.ts'
import { FoldersInSettings } from './screens-waiting.tsx'
import { ToolsInSettings } from './tools.tsx'
import '../screens/shell/shell.css'

// Visual gallery for `SettingsSide` (stage 1 `today` and future split `prefs` / `crew` layouts,
// `find=night`, and small-window scrolling). Frame behavior (Esc, going back, focusing found
// settings, reload) is tested directly on `shell.tsx`.

const asked = new URLSearchParams(window.location.search)

const chatPages = [
  { id: 'permissions', name: 'Permissions', href: '/preferences/permissions', ...preferencesSearch.permissions },
  { id: 'chats', name: 'Chats', href: '/preferences/chats', ...preferencesSearch.chats },
] as const

const todayGroups: readonly SettingsGroup[] = [
  {
    title: 'Preferences',
    pages: [
      { id: 'general', name: 'General', href: '/preferences', ...preferencesSearch.general },
      { id: 'look', name: 'Appearance', href: '/preferences/look', ...preferencesSearch.look },
      ...chatPages,
      { id: 'backups', name: 'Backups', href: '/preferences/backups', ...preferencesSearch.backups },
      { id: 'finding', name: 'Finding', href: '/preferences/finding', ...preferencesSearch.finding },
    ],
  },
  {
    title: 'Crew and accounts',
    pages: [
      { id: 'crew', name: 'Crew', href: '/crew', ...crewSearch.crew },
      { id: 'accounts', name: 'AI accounts', href: '/crew/accounts', ...crewSearch.accounts },
      { id: 'hooks', name: 'Hooks', href: '/crew/hooks', ...crewSearch.hooks },
      { id: 'folders', name: 'Agent names in folders', href: '/crew/folders', behind: { name: 'Crew', href: '/crew' }, ...crewSearch.folders },
      { id: 'tools', name: 'Tools and skills', href: '/crew/tools', ...crewSearch.tools },
    ],
  },
]

const splitPrefsGroups: readonly SettingsGroup[] = [
  {
    title: 'You',
    pages: [
      { id: 'profile', name: 'Your profile', href: '/preferences/profile' },
      { id: 'look', name: 'Appearance', href: '/preferences/look', ...preferencesSearch.look },
      { id: 'notices', name: 'Notices', href: '/preferences/notices' },
      ...chatPages,
    ],
  },
  {
    title: 'This Mac',
    pages: [
      { id: 'general', name: 'General', href: '/preferences', ...preferencesSearch.general },
      { id: 'backups', name: 'Backups', href: '/preferences/backups', ...preferencesSearch.backups },
      { id: 'saved', name: 'Where work is saved', href: '/preferences/saved' },
      { id: 'finding', name: 'Finding', href: '/preferences/finding', ...preferencesSearch.finding },
      { id: 'versions', name: 'New versions', href: '/preferences/versions' },
    ],
  },
  {
    title: 'Phones and people',
    pages: [
      {
        id: 'phones',
        name: 'Phones',
        href: '/preferences/phones',
        settings: [
          { id: 'night', name: 'Notices at night', way: 'Notices at night', words: ['sleep', 'bedtime'] },
          { id: 'urgent-night', name: 'Urgent still comes through', way: 'Notices at night' },
        ],
      },
      { id: 'getsthere', name: 'How it gets there', href: '/preferences/getsthere' },
      { id: 'people', name: 'People', href: '/preferences/people' },
      { id: 'seewhat', name: 'Who can see what', href: '/preferences/seewhat' },
    ],
  },
]

const splitCrewGroups: readonly SettingsGroup[] = [
  {
    title: 'Crew',
    pages: [
      { id: 'crew', name: 'Who is there', href: '/crew', ...crewSearch.crew },
      { id: 'folders', name: 'Agent names in folders', href: '/crew/folders', behind: { name: 'Who is there', href: '/crew' }, ...crewSearch.folders },
      { id: 'does', name: 'Who does what', href: '/crew/does' },
      { id: 'ways', name: 'Ways of working', href: '/crew/ways' },
      { id: 'rules', name: 'Rules', href: '/crew/rules' },
    ],
  },
  {
    title: 'Accounts',
    pages: [
      {
        id: 'accounts',
        name: 'AI accounts',
        href: '/crew/accounts',
        ...crewSearch.accounts,
        settings: [
          ...(crewSearch.accounts.settings ?? []),
          { id: 'quiet-hours', name: 'Quiet hours', way: 'More options', words: ['night', 'agents'] },
        ],
      },
      { id: 'keys', name: 'API keys', href: '/crew/keys' },
      { id: 'own', name: 'Your own models', href: '/crew/own' },
    ],
  },
  {
    title: 'Tools',
    pages: [
      { id: 'tools', name: 'Tools and skills', href: '/crew/tools', ...crewSearch.tools },
      { id: 'worktrees', name: 'Worktrees', href: '/crew/worktrees' },
    ],
  },
]

const splitSearchGroups: readonly SettingsGroup[] = [...splitPrefsGroups, ...splitCrewGroups]

const liveAgents: readonly OnShiftAgent[] = [
  { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=1' },
  { id: 2, name: 'agent-c', portrait: 'skein-red', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=3' },
  { id: 3, name: 'agent-d', portrait: 'sheep-four-horns', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew?agent=4' },
  { id: 4, name: 'agent-b', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck', loud: true, href: '/crew?agent=2' },
]

const now = new Date().setHours(14, 30, 0, 0)
const snapshots: Snapshot[] = [
  { at: now - 20 * 60_000, dir: 'backups/1', bytes: 24_000_000 },
  { at: now - 80 * 60_000, dir: 'backups/2', bytes: 24_000_000 },
]

const crewLinks: CrewLinks = {
  issue: (id) => `/issue/${id}`,
  pull: ({ number }) => `https://example.com/pull/${String(number)}`,
  agent: (id) => `/crew?agent=${String(id)}`,
  questions: ({ name }) => `/waiting?agent=${name}`,
  accounts: '/crew/accounts',
}

const emptyDrafting: Drafting = {
  drafts: {},
  write: () => undefined,
  putAway: () => undefined,
  throwAway: () => undefined,
}

const nothing = () => undefined

export function SettingsSideGallery() {
  const mode = asked.get('mode')
  const [look, setLook] = useState<Look>({
    theme: asked.get('theme') ?? usualLook.theme,
    mode: mode === 'light' || mode === 'dark' ? mode : 'mac',
    font: asked.get('font') ?? usualLook.font,
  })
  useLook(look)

  const initialView = asked.get('view') === 'prefs' ? 'prefs' : asked.get('view') === 'crew' ? 'crew' : 'today'
  const [view, setView] = useState<'today' | 'prefs' | 'crew'>(initialView)
  const [where, setWhere] = useState<string>(initialView === 'crew' ? '/crew' : '/preferences')
  const [name, setName] = useState('Owner')
  const [draft, setDraft] = useState<string | null>(null)
  const [permission, setPermission] = useState<(typeof permissionChoices)[number]['id']>('ask')
  const chatPreferences = useSampleChatPreferences()
  const [atLogin, setAtLogin] = useState(false)
  const [tells, setTells] = useState<Telling[]>(tellings.filter(({ usual }) => usual).map(({ id }) => id))
  const [rowHeight, setRowHeight] = useState<RowHeight>('roomy')
  const isSmall = useSmallWindow()
  const usual = isSmall ? 224 : 236
  const [chosenWidth, setChosenWidth] = useState<number>()
  const shiftFold = useState(false)
  const [agents, setAgents] = useState<readonly OnShiftAgent[]>(liveAgents)

  // Lets a test change which agents are on shift while keeping focus in the foot list.
  useEffect(() => {
    const onAgents = (event: Event) => {
      if (event instanceof CustomEvent && Array.isArray(event.detail)) {
        setAgents(event.detail as OnShiftAgent[])
      }
    }
    window.addEventListener('gallery-agents', onAgents)
    return () => {
      window.removeEventListener('gallery-agents', onAgents)
    }
  }, [])

  const go = (to: string) => {
    if (to.startsWith('/preferences') && view === 'crew') setView('prefs')
    if (to.startsWith('/crew') && view === 'prefs') setView('crew')
    setWhere(to)
  }

  const choose = (hit: SettingHit, fromLink: boolean) => {
    if (!fromLink) go(hit.href)
  }

  const groups: readonly SettingsGroup[] =
    view === 'prefs' ? splitPrefsGroups : view === 'crew' ? splitCrewGroups : todayGroups
  const searchGroups: readonly SettingsGroup[] | undefined = view === 'today' ? undefined : splitSearchGroups
  const title = view === 'prefs' ? 'Preferences' : view === 'crew' ? 'Crew and accounts' : undefined
  const other: SettingsOther | undefined =
    view === 'prefs'
      ? { icon: 'crew', name: 'Crew and accounts', href: '/crew' }
      : view === 'crew'
        ? { icon: 'display', name: 'Preferences', href: '/preferences' }
        : undefined
  const showFoot = !asked.has('nofoot')

  const renderPage = () => {
    if (where === '/preferences') {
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
    if (where === '/preferences/look') {
      return (
        <PreferencesLook
          saving="saved"
          written={undefined}
          look={look}
          onLook={setLook}
          rowHeight={rowHeight}
          onRowHeight={setRowHeight}
        />
      )
    }
    if (where === '/preferences/permissions') return (
      <div className="prefs">
        <PreferencesHead on="permissions" />
        <PreferencesColumn label="Preferences, Permissions" place="permissions">
          <div className="permissions" data-setting="permissions">
            <h2>What agents can do without asking</h2>
            <Choices label="All chats" look="steps" choices={permissionChoices} value={permission} onChange={setPermission} />
          </div>
        </PreferencesColumn>
      </div>
    )
    if (where === '/preferences/chats') return chatPreferences
    if (where === '/preferences/backups') {
      return (
        <Backups
          snapshots={snapshots}
          bytes={48_000_000}
          failed={null}
          second={{ kind: 'cloud', name: 'iCloud Drive', lastCopy: now - 20 * 60_000, state: 'works' }}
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
    if (where === '/crew' || where.startsWith('/crew?')) {
      const agent = new URLSearchParams(where.split('?')[1] ?? '').get('agent')
      const chosen = members.find((one) => String(one.crew.id) === agent)
      return (
        <WhoIsThere
          contextSettings={<SampleCrewContext />}
          members={members}
          retired={retired}
          accounts={accounts}
          links={crewLinks}
          writing={emptyDrafting}
          chosen={chosen?.crew.id ?? null}
          beside={chosen && <WorkStrip member={chosen} links={crewLinks} saidOf={saidOf} onClose={() => { setWhere('/crew') }} />}
          onAdd={() => {
            toast({ text: 'Add an agent.' })
          }}
          onChange={nothing}
          onShowSignOn={nothing}
          onRetire={nothing}
          onBringBack={nothing}
          folders={{ ask: true, folders: 5, waiting: 1, href: '/crew/folders' }}
        />
      )
    }
    if (where === '/crew/folders') return <FoldersInSettings crewHref="/crew" askHref="/waiting?ask=" />
    if (where === '/crew/accounts') {
      return (
        <AccountsPage
          accounts={accounts}
          crew={members.map(({ crew }) => crew)}
          writing={emptyDrafting}
          askedAt={now}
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
    if (where === '/crew/hooks') {
      return (
        <HooksPage
          places={hookPlaces}
          onAdd={nothing}
          onTakeAway={nothing}
          onLookAgain={nothing}
        />
      )
    }
    if (where === '/crew/tools') return <ToolsInSettings more={Number(asked.get('more') ?? 0)} />
    const found = groups.flatMap((group) => group.pages).find((page) => page.href === where)
    const heading = found?.name ?? 'Settings'
    return (
      <div className="prefs">
        <PageHead title={heading} />
        <div className="prefs-column">
          <p>Placeholder page for {heading}.</p>
        </div>
      </div>
    )
  }

  return (
    <RouterProvider navigate={go}>
      <LinksProvider openLink={(url) => { toast({ text: `Opens ${url}` }) }} issue={() => undefined}>
        <div className="window">
          <div className="window-body">
            <SettingsSide
              title={title}
              groups={groups}
              searchGroups={searchGroups}
              current={where.split('?')[0] ?? where}
              other={other}
              initialQuery={asked.get('find') ?? ''}
              onBack={() => {
                toast({ text: 'Back to app.' })
              }}
              onChoose={choose}
              waiting={showFoot && !asked.has('nowaiting') ? { href: '/waiting', count: 4 } : undefined}
              onShift={{ agents: showFoot ? agents : [], fold: shiftFold }}
              width={chosenWidth ?? usual}
              isUsual={chosenWidth === undefined}
              onWidth={(next) => {
                setChosenWidth(next)
              }}
            />
            <main id="content" className="main" tabIndex={-1}>
              {renderPage()}
            </main>
          </div>
        </div>
        <Toasts />
      </LinksProvider>
    </RouterProvider>
  )
}
