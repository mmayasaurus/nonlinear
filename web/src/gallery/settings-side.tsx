import { useEffect, useState } from 'react'
import { RouterProvider } from 'react-aria-components'
import { Choices } from '../parts/choices.tsx'
import type { Drafting } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Backups } from '../screens/backups/backups.tsx'
import { AccountsPage } from '../screens/crew/accounts-page.tsx'
import { useSampleChatPreferences } from './crew-context.tsx'
import { HooksPage } from '../screens/crew/hooks-page.tsx'
import { Preferences } from '../screens/preferences/general.tsx'
import { PreferencesColumn, PreferencesHead } from '../screens/preferences/head.tsx'
import { permissionChoices } from '../screens/preferences/permissions.tsx'
import { PreferencesLook } from '../screens/preferences/look.tsx'
import { Notifications } from '../screens/preferences/notifications.tsx'
import { SETTINGS, settingsPageNames } from '../screens/settings/table.ts'
import { tellings, type Telling } from '../screens/preferences/telling.ts'
import { buildSettingsGroups, type OnShiftAgent, type SettingHit } from '../screens/shell/settings-find.ts'
import { SettingsSide } from '../screens/shell/settings-side.tsx'
import { useSmallWindow } from '../screens/shell/sidebar.tsx'
import { usualLook, useLook, type Look, type RowHeight } from '../theme/look.ts'
import type { Snapshot } from '../wire/Snapshot.ts'
import { accounts, hookPlaces, members } from './crew-samples.ts'
import { ToolsInSettings } from './tools.tsx'
import '../screens/shell/shell.css'

// The list at the left of Settings with its pages. `at=` is the page, `find=` what is searched for. Frame behavior (Esc, going back, focusing found
// settings, reload) is tested directly on `shell.tsx`.

const asked = new URLSearchParams(window.location.search)

/** The list as the window builds it from the table. */
const groups = buildSettingsGroups([{ address: SETTINGS, name: 'Settings', settings: true, pages: settingsPageNames, screen: () => null }])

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

  const [where, setWhere] = useState<string>(asked.get('at') ?? '/settings')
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
    setWhere(to)
  }

  const choose = (hit: SettingHit, fromLink: boolean) => {
    if (!fromLink) go(hit.href)
  }

  const showFoot = !asked.has('nofoot')

  const renderPage = () => {
    if (where === '/settings') {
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
        />
      )
    }
    if (where === '/settings/appearance') {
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
    if (where === '/settings/permissions') return (
      <div className="prefs">
        <PreferencesHead on="permissions" saving="saved" />
        <PreferencesColumn label="Settings, Permissions" place="permissions">
          <div className="permissions" data-setting="permissions">
            <h2>What agents can do without asking</h2>
            <Choices label="All chats" look="steps" choices={permissionChoices} value={permission} onChange={setPermission} />
          </div>
        </PreferencesColumn>
      </div>
    )
    if (where === '/settings/chats') return chatPreferences
    if (where === '/settings/backups') {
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
    if (where === '/settings/notifications') return (
      <Notifications saving="saved" mac="allowed" onMac={nothing} tells={tells} onTell={(what, on) => {
        setTells(on ? [...tells, what] : tells.filter((one) => one !== what))
      }} />
    )
    if (where === '/settings/accounts') {
      return (
        <AccountsPage
          accounts={accounts}
          crew={members.map(({ crew }) => crew)}
          writing={emptyDrafting}
          askedAt={now}
          activity={<HooksPage places={hookPlaces} onAdd={nothing} onTakeAway={nothing} onLookAgain={nothing} />}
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
    if (where === '/settings/tools') return <ToolsInSettings more={Number(asked.get('more') ?? 0)} />
    const found = groups.flatMap((group) => group.pages).find((page) => page.href === where)
    const heading = found?.name ?? (where.startsWith('/crew') ? 'Crew' : 'Settings')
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
              title="Settings"
              groups={groups}
              current={where.split('?')[0] ?? where}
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
