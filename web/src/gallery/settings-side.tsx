import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { RouterProvider } from 'react-aria-components'
import { Button } from '../parts/button.tsx'
import type { Drafting } from '../parts/drafts.ts'
import { LinksProvider } from '../parts/link.tsx'
import { PageHead } from '../parts/page-head.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Backups } from '../screens/backups/backups.tsx'
import { AccountsPage } from '../screens/crew/accounts-page.tsx'
import { CrewPage } from '../screens/crew/crew-page.tsx'
import { HooksPage } from '../screens/crew/hooks-page.tsx'
import type { CrewLinks } from '../screens/crew/types.ts'
import { Preferences } from '../screens/preferences/general.tsx'
import { PreferencesLook, type RowHeight } from '../screens/preferences/look.tsx'
import { tellings, type Telling } from '../screens/preferences/telling.ts'
import {
  focusSetting,
  pageCatalog,
  type OnShiftAgent,
  type SettingHit,
  type SettingsGroup,
  type SettingsOther,
} from '../screens/shell/settings-find.ts'
import { SettingsSide } from '../screens/shell/settings-side.tsx'
import { usualLook, useLook, type Look } from '../theme/look.ts'
import type { Snapshot } from '../wire/Snapshot.ts'
import { accounts, hookPlaces, members, retired } from './crew-samples.ts'
import '../screens/shell/shell.css'

// Settings left list with real stage 1 pages and future split layouts:
// `gallery.html?only=settings` (SettingsToday), `&view=prefs` (SettingsGeneral),
// `&view=crew` (CrewList), `&find=night` (SettingsFind), `&from=app`, `&nofoot=1`.

const asked = new URLSearchParams(window.location.search)
const smallQuery = '(max-width: 1100px), (max-height: 700px)'
function onSmall(tell: () => void) {
  const query = window.matchMedia(smallQuery)
  query.addEventListener('change', tell)
  return () => {
    query.removeEventListener('change', tell)
  }
}

const WRITING =
  'textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], ' +
  'input:not([type=checkbox], [type=radio], [type=button], [type=range])'

const prefsMeta = pageCatalog['/preferences/:page?'] ?? {}
const crewMeta = pageCatalog['/crew/:page?'] ?? {}

const todayGroups: readonly SettingsGroup[] = [
  {
    title: 'Preferences',
    pages: [
      { id: 'general', name: 'General', href: '/preferences', ...prefsMeta['general'] },
      { id: 'look', name: 'Appearance', href: '/preferences/look', ...prefsMeta['look'] },
      { id: 'backups', name: 'Backups', href: '/preferences/backups', ...prefsMeta['backups'] },
    ],
  },
  {
    title: 'Crew and accounts',
    pages: [
      { id: 'crew', name: 'Crew', href: '/crew', ...crewMeta['crew'] },
      { id: 'accounts', name: 'AI accounts', href: '/crew/accounts', ...crewMeta['accounts'] },
      { id: 'hooks', name: 'Hooks', href: '/crew/hooks', ...crewMeta['hooks'] },
    ],
  },
]

const splitPrefsGroups: readonly SettingsGroup[] = [
  {
    title: 'You',
    pages: [
      { id: 'profile', name: 'Your profile', href: '/preferences/profile' },
      { id: 'look', name: 'Appearance', href: '/preferences/look', ...prefsMeta['look'] },
      { id: 'notices', name: 'Notices', href: '/preferences/notices' },
    ],
  },
  {
    title: 'This Mac',
    pages: [
      { id: 'general', name: 'General', href: '/preferences', ...prefsMeta['general'] },
      { id: 'backups', name: 'Backups', href: '/preferences/backups', ...prefsMeta['backups'] },
      { id: 'saved', name: 'Where work is saved', href: '/preferences/saved' },
      { id: 'finding', name: 'Finding', href: '/preferences/finding' },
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
      { id: 'crew', name: 'Who is there', href: '/crew', ...crewMeta['crew'] },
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
        ...crewMeta['accounts'],
        settings: [
          ...(crewMeta['accounts']?.settings ?? []),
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
      { id: 'tools', name: 'Tools and skills', href: '/crew/tools' },
      { id: 'worktrees', name: 'Worktrees', href: '/crew/worktrees' },
    ],
  },
]

const splitSearchGroups: readonly SettingsGroup[] = [...splitPrefsGroups, ...splitCrewGroups]

const liveAgents: readonly OnShiftAgent[] = [
  { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew' },
  { id: 2, name: 'agent-c', portrait: 'skein-red', state: 'Working', color: 'mut', loud: false, href: '/crew' },
  { id: 3, name: 'agent-d', portrait: 'sheep-four-horns', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew' },
  { id: 4, name: 'agent-b', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck', loud: true, href: '/crew' },
]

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
  const fromApp = asked.has('from')
  const [where, setWhere] = useState<string>(
    fromApp ? '/inbox' : initialView === 'crew' ? '/crew' : '/preferences',
  )
  const [beforeSettings, setBeforeSettings] = useState<string | undefined>(fromApp ? '/inbox' : undefined)
  const [name, setName] = useState('Owner')
  const [draft, setDraft] = useState<string | null>(null)
  const [atLogin, setAtLogin] = useState(false)
  const [tells, setTells] = useState<Telling[]>(tellings.filter(({ usual }) => usual).map(({ id }) => id))
  const [rowHeight, setRowHeight] = useState<RowHeight>('roomy')

  const isSmall = useSyncExternalStore(onSmall, () => window.matchMedia(smallQuery).matches)
  const mainRef = useRef<HTMLElement>(null)
  const pending = useRef<{ href: string; id?: string | undefined; name: string; focusLabel?: string | undefined }>(undefined)
  const lastWhere = useRef(where)

  const inSettings = where.startsWith('/preferences') || where.startsWith('/crew')

  const go = (to: string) => {
    if (to.startsWith('/preferences') && view === 'crew') setView('prefs')
    if (to.startsWith('/crew') && view === 'prefs') setView('crew')
    if (!to.startsWith('/preferences') && !to.startsWith('/crew')) {
      setBeforeSettings(to)
    } else if (!inSettings) {
      setBeforeSettings(where)
    }
    setWhere(to)
  }

  const leave = () => {
    setWhere(beforeSettings ?? '/waiting')
  }

  const choose = (hit: SettingHit) => {
    const frame = mainRef.current
    if (hit.href === where) {
      pending.current = undefined
      if (frame) {
        if (hit.settingId !== undefined && focusSetting(frame, { id: hit.settingId, name: hit.name, focusLabel: hit.focusLabel })) return
        frame.focus()
      }
      return
    }
    pending.current =
      hit.settingId !== undefined
        ? { href: hit.href, id: hit.settingId, name: hit.name, focusLabel: hit.focusLabel }
        : undefined
    go(hit.href)
  }

  useLayoutEffect(() => {
    if (lastWhere.current === where) return
    lastWhere.current = where
    const frame = mainRef.current
    if (!frame) return
    const target = pending.current
    pending.current = undefined
    if (target && target.href === where && focusSetting(frame, target)) return
    if (!frame.contains(document.activeElement)) frame.focus()
  }, [where])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.key !== 'Escape' || !inSettings) return
      if (document.querySelector('.veil, .pop') !== null) return
      const active = document.activeElement
      if (active instanceof Element && mainRef.current?.contains(active) === true && active.closest(WRITING) !== null) return
      event.preventDefault()
      leave()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  })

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
    if (!inSettings) {
      const pageName = where === '/inbox' ? 'Inbox' : 'Waiting on you'
      return (
        <div className="prefs">
          <PageHead title={pageName} />
          <div className="prefs-column">
            <p>You are in the app ({pageName}).</p>
            <p style={{ marginTop: 12 }}>
              <Button
                look="primary"
                onPress={() => {
                  go('/preferences')
                }}
              >
                Open settings
              </Button>
            </p>
          </div>
        </div>
      )
    }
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
          non={{ path: '~/.local/bin/non', works: true }}
          onMoveNon={() => {
            toast({ text: 'Choose a place for non.' })
          }}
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
    if (where === '/crew') {
      return (
        <CrewPage
          members={members}
          retired={retired}
          accounts={accounts}
          links={crewLinks}
          writing={emptyDrafting}
          onAdd={() => {
            toast({ text: 'Add an agent.' })
          }}
          onChange={nothing}
          onShowSignOn={nothing}
          onRetire={nothing}
          onBringBack={nothing}
        />
      )
    }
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
    const found = groups.flatMap((group) => group.pages).find((page) => page.href === where)
    const heading = found?.name ?? 'Settings'
    return (
      <div className="prefs">
        <PageHead title={heading} />
        <div className="prefs-column">
          <p data-setting={found?.settings?.[0]?.id}>Placeholder page for {heading}.</p>
        </div>
      </div>
    )
  }

  return (
    <RouterProvider navigate={go}>
      <LinksProvider openLink={(url) => { toast({ text: `Opens ${url}` }) }} issue={() => undefined}>
        <div className="window">
          <div className="window-body">
            {inSettings ? (
              <SettingsSide
                title={title}
                groups={groups}
                searchGroups={searchGroups}
                current={where}
                other={other}
                initialQuery={asked.get('find') ?? ''}
                onBack={leave}
                onChoose={choose}
                waiting={showFoot ? { href: '/waiting', count: 4 } : undefined}
                agents={showFoot ? liveAgents : []}
                width={isSmall ? 224 : 236}
              />
            ) : (
              <nav id="sidebar" className="side-frame" aria-label="Main" style={{ width: isSmall ? 224 : 236 }}>
                <div className="side">
                  <ul className="side-group">
                    <li>
                      <Button look="quiet" onPress={() => { go('/waiting') }}>Waiting on you</Button>
                    </li>
                    <li>
                      <Button look="quiet" onPress={() => { go('/inbox') }}>Inbox</Button>
                    </li>
                    <li>
                      <Button look="quiet" onPress={() => { go('/preferences') }}>Preferences</Button>
                    </li>
                  </ul>
                </div>
              </nav>
            )}
            <main ref={mainRef} id="content" className="main" tabIndex={-1}>
              {renderPage()}
            </main>
          </div>
        </div>
        <Toasts />
      </LinksProvider>
    </RouterProvider>
  )
}
