import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { TooltipTrigger } from 'react-aria-components/Tooltip'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { fonts } from '../../theme/fonts.ts'
import { themes } from '../../theme/palettes.ts'
import type { AgentWork } from '../../wire/AgentWork.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { screens } from '../all.ts'
import { Backups } from '../backups/backups.tsx'
import { AccountsPage } from '../crew/accounts-page.tsx'
import { CrewPage } from '../crew/crew-page.tsx'
import { CrewScreen } from '../crew/head.tsx'
import { crewPages } from '../crew/settings-search.ts'
import { PreferencesHead } from '../preferences/head.tsx'
import { preferencesPages } from '../preferences/settings-search.ts'
import { tellings } from '../preferences/telling.ts'
import { isBuilt, type Built } from './screen.ts'
import {
  afterNavigation,
  bringSetting,
  buildSettingsGroups,
  findSettings,
  isSettingsScreen,
  onShiftFrom,
  readReturnPlace,
  settingsTarget,
  type SettingsGroup,
} from './settings-find.ts'
import { SettingsSide } from './settings-side.tsx'
import { AgentsOnShift, nextAgentAfter, RovingLink } from './sidebar.tsx'

const Nothing = () => null

/** With every page that is drawn, also those that the window doesn't have yet. */
const todayPages: Readonly<Record<string, Readonly<Record<string, string>>>> = { '/preferences/:page?': preferencesPages, '/crew/:page?': crewPages }
const todayBuilt: Built[] = screens.flatMap((line) => {
  const pages = 'address' in line ? todayPages[line.address] : undefined
  return pages ? [{ ...line, pages, screen: Nothing } as Built] : []
})

const splitPrefs: readonly SettingsGroup[] = [
  {
    title: 'You',
    pages: [
      { id: 'profile', name: 'Your profile', href: '/preferences/profile' },
      { id: 'appearance', name: 'Appearance', href: '/preferences/look' },
      { id: 'notices', name: 'Notices', href: '/preferences/notices' },
    ],
  },
  {
    title: 'This Mac',
    pages: [
      { id: 'general', name: 'General', href: '/preferences' },
      { id: 'backups', name: 'Backups', href: '/preferences/backups' },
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
      {
        id: 'accounts',
        name: 'AI accounts',
        href: '/crew/accounts',
        settings: [{ id: 'quiet-hours', name: 'Quiet hours', way: 'More options', words: ['night', 'agents'] }],
      },
    ],
  },
]

test('buildSettingsGroups makes the two groups of SettingsToday in order, with each page address', () => {
  const groups = buildSettingsGroups(todayBuilt)
  expect(groups.map(({ title }) => title)).toEqual(['Preferences', 'Crew and accounts'])
  expect(groups[0]?.pages.map(({ name, href }) => [name, href])).toEqual([
    ['General', '/preferences'],
    ['Appearance', '/preferences/look'],
    ['Backups', '/preferences/backups'],
  ])
  expect(groups[1]?.pages.map(({ name, href }) => [name, href])).toEqual([
    ['Crew', '/crew'],
    ['AI accounts', '/crew/accounts'],
    ['Hooks', '/crew/hooks'],
  ])
  // Only built screens with `settings: true` appear, and no address fallback makes a non-settings screen count.
  const onlyPrefs = buildSettingsGroups(todayBuilt.filter(({ address }) => address === '/preferences/:page?'))
  expect(onlyPrefs.map(({ title }) => title)).toEqual(['Preferences'])
  expect(todayBuilt.every(isSettingsScreen)).toBe(true)
  expect(isSettingsScreen({ address: '/inbox', name: 'Inbox', screen: Nothing })).toBe(false)
  expect(isSettingsScreen({ address: '/preferences/:page?', name: 'Preferences', screen: Nothing })).toBe(false)
  const custom: Built = { address: '/extra/:page?', name: 'Extra', settings: true, pages: { one: 'One' }, screen: Nothing }
  expect(isSettingsScreen(custom)).toBe(true)
  expect(buildSettingsGroups([...todayBuilt, custom]).map(({ title }) => title)).toEqual([
    'Preferences',
    'Crew and accounts',
    'Extra',
  ])
})

test('the window lists and finds only pages that have real data', () => {
  const groups = buildSettingsGroups(screens.filter(isBuilt))
  expect(groups.map(({ title, pages }) => [title, pages.map(({ name }) => name)])).toEqual([['Preferences', ['General', 'Appearance']]])
  expect(findSettings(groups, 'Back up now')).toEqual([])
})

test('findSettings finds pages and settings by name, way, and extra words, with direct names first', () => {
  const groups = buildSettingsGroups(todayBuilt)
  expect(findSettings(groups, '')).toEqual([])
  expect(findSettings(groups, '   ')).toEqual([])
  expect(findSettings(groups, 'xyznothinghere')).toEqual([])

  // By page name.
  const backups = findSettings(groups, 'Backups')
  expect(backups[0]).toMatchObject({ kind: 'page', name: 'Backups', way: 'Preferences', href: '/preferences/backups' })

  // By setting name.
  const font = findSettings(groups, 'font')
  expect(font[0]).toMatchObject({ kind: 'setting', name: 'Font', href: '/preferences/look', settingId: 'font' })

  // By extra words (synonyms), case- and order-insensitive.
  const dark = findSettings(groups, 'mode DARK')
  expect(dark.some((hit) => hit.settingId === 'light-or-dark' && hit.href === '/preferences/look')).toBe(true)

  const autostart = findSettings(groups, 'autostart')
  expect(autostart.some((hit) => hit.settingId === 'start-by-itself' && hit.href === '/preferences')).toBe(true)

  // As in SettingsFind: three hits for "night" with their ways.
  const night = findSettings(splitPrefs, 'night')
  expect(night.map(({ name, way, href }) => [name, way, href])).toEqual([
    ['Notices at night', 'Phones, Notices at night', '/preferences/phones'],
    ['Urgent still comes through', 'Phones, Notices at night', '/preferences/phones'],
    ['Quiet hours', 'AI accounts, More options', '/crew/accounts'],
  ])

  // Every switch in `tellings`, every font in `fonts`, and every theme in `themes` is found automatically.
  for (const { name } of tellings) {
    expect(findSettings(groups, name).some((hit) => hit.settingId === 'tell-me'), name).toBe(true)
  }
  for (const { name } of fonts) {
    expect(findSettings(groups, name).some((hit) => hit.settingId === 'font'), name).toBe(true)
  }
  for (const { name } of themes) {
    expect(findSettings(groups, name).some((hit) => hit.settingId === 'theme'), name).toBe(true)
  }

  // Everyday words, `-` and `/` as spaces, and "colour" for "color".
  for (const [query, expectedId] of [
    ['an agent is stuck', 'tell-me'],
    ['somebody finished an issue', 'tell-me'],
    ['sent back', 'tell-me'],
    ['merged', 'tell-me'],
    ['trouble', 'tell-me'],
    ['needs somebody', 'tell-me'],
    ['answer', 'tell-me'],
    ['sound', 'tell-me'],
    ['inter', 'font'],
    ['nunito', 'font'],
    ['shantell', 'font'],
    ['mac font', 'font'],
    ['font size', 'font'],
    ['text size', 'font'],
    ['bigger text', 'font'],
    ['larger text', 'font'],
    ['smaller text', 'font'],
    ['row spacing', 'row-height'],
    ['backup location', 'where-backups-are'],
    ['dark theme', 'light-or-dark'],
    ['Light/dark', 'light-or-dark'],
    ['colour', 'theme'],
    ['start at login', 'start-by-itself'],
    ['autostart', 'start-by-itself'],
    ['log-in', 'start-by-itself'],
    ['external disk', 'where-backups-are'],
    ['money', 'add-account'],
    ['api key', 'add-account'],
  ] as const) {
    const hits = findSettings(groups, query)
    expect(hits.some((hit) => hit.settingId === expectedId), query).toBe(true)
  }

  // Conditional settings carry a plain-English message for when they aren't on the page today.
  expect(findSettings(groups, 'Go back to an earlier time')[0]?.ifMissing).toBe('There is no backup to go back to yet.')
  expect(findSettings(groups, 'Retired')[0]?.ifMissing).toBeTruthy()
  expect(findSettings(groups, 'Ask again')[0]?.ifMissing).toBeTruthy()
})

test('readReturnPlace reads a valid ReturnPlace from history state and ignores malformed values', () => {
  expect(readReturnPlace({ path: '/inbox', choices: '?view=board', step: 2 })).toEqual({
    path: '/inbox',
    choices: '?view=board',
    step: 2,
  })
  expect(readReturnPlace({ path: '/waiting', choices: '', step: undefined })).toEqual({
    path: '/waiting',
    choices: '',
    step: undefined,
  })
  expect(readReturnPlace(null)).toBeUndefined()
  expect(readReturnPlace({})).toBeUndefined()
  expect(readReturnPlace({ path: 'http://evil', choices: '', step: 1 })).toBeUndefined()
  expect(readReturnPlace({ path: '/inbox', choices: 123, step: 1 })).toBeUndefined()
  expect(readReturnPlace({ path: '/inbox', choices: '', step: 'bad' })).toBeUndefined()
})

test('settingsTarget returns to where one was before settings, or to the first screen', () => {
  // After visiting several settings pages, step back to the screen before settings.
  expect(settingsTarget({ path: '/inbox', choices: '', step: 1 }, 4, '/waiting')).toEqual({ kind: 'by', steps: -3 })
  // Preserves choices when stepping forward or replacing isn't safe.
  expect(settingsTarget({ path: '/team/TST/issues', choices: '?view=board', step: 3 }, 1, '/waiting')).toEqual({
    kind: 'to',
    address: '/team/TST/issues?view=board',
  })
  expect(settingsTarget({ path: '/team/TST/issues', choices: '?view=board', step: 2 }, 2, '/waiting')).toEqual({
    kind: 'to',
    address: '/team/TST/issues?view=board',
  })
  // Opened directly in settings: goes to the first screen.
  expect(settingsTarget(undefined, 0, '/waiting')).toEqual({ kind: 'to', address: '/waiting' })
  expect(settingsTarget(undefined, 2, undefined)).toBeUndefined()
})

const blankWork: AgentWork = {
  has: [],
  checks: [],
  owns: [],
  lately: [],
  pulls: [],
  pulls_in_all: 0,
  waiting_on_you: 0,
  held_by: [],
  all: 0,
}

const makeRow = (flags: IssueRow['flags']): IssueRow =>
  ({ id: 'TST-1', team: 'TST', title: 'Work', status: 1, status_kind: 'progress', flags }) as IssueRow

const makeMember = (id: number, name: string, on_shift: boolean, work: Partial<AgentWork> = {}): CrewMember => ({
  crew: { id, name, family: 'Claude', portrait: 'sheep-white', strengths: '', account: null, teams: [], teams_in_trash: [], on_shift },
  working: on_shift && (work.has?.length ?? 0) > 0,
  last_heard: 1_000,
  work: { ...blankWork, ...work },
})

test('onShiftFrom lists only agents on shift with calm or loud states as drawn', () => {
  const members: CrewMember[] = [
    makeMember(1, 'agent-a', true, { has: [makeRow([])] }),
    makeMember(2, 'agent-b', true, { has: [makeRow(['stuck'])] }),
    makeMember(3, 'agent-c', true, { waiting_on_you: 2 }),
    makeMember(4, 'agent-d', false, { has: [makeRow(['stuck'])] }),
  ]
  expect(onShiftFrom(members, '/crew')).toEqual([
    { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew' },
    { id: 2, name: 'agent-b', portrait: 'sheep-white', state: 'Stuck', color: 'stuck', loud: true, href: '/crew' },
    { id: 3, name: 'agent-c', portrait: 'sheep-white', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew' },
  ])
})

test('SettingsSide renders SettingsToday with Settings landmark, current page, roving tabindex, and foot', () => {
  const groups = buildSettingsGroups(todayBuilt)
  const html = renderToStaticMarkup(
    <SettingsSide
      groups={groups}
      current="/preferences/look"
      onBack={() => undefined}
      waiting={{ href: '/waiting', count: 4 }}
      agents={[
        { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew' },
        { id: 2, name: 'agent-b', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck', loud: true, href: '/crew' },
      ]}
    />,
  )
  expect(html).toContain('aria-label="Settings"')
  expect(html).not.toContain('<section')
  expect(html).not.toContain('role="region"')
  expect(html).toContain('role="group"')
  // Status region stays mounted even before anyone types in "Find a setting".
  expect(html).toContain('role="status"')
  expect(html).not.toContain('aria-activedescendant')
  expect(html).toContain('Back to app')
  expect(html).toContain('Find a setting')
  expect(html).toContain('Preferences')
  expect(html).toContain('Crew and accounts')
  // Current page is marked for VoiceOver and is the list's single Tab stop.
  expect(html).toMatch(/href="\/preferences\/look"[^>]*aria-current="page"/)
  expect(html).toMatch(/href="\/preferences\/look"[^>]*tabindex="0"/)
  expect(html).toMatch(/href="\/preferences"[^>]*tabindex="-1"/)
  expect(html).not.toMatch(/href="\/preferences"[^>]*aria-current="page"/)
  // Quiet awareness strip at the foot: agents share one roving Tab stop.
  expect(html).toContain('Waiting on you')
  expect(html).toContain('>4<')
  expect(html).toContain('agent-a')
  expect(html).toContain('Working')
  expect(html).toContain('agent-b')
  expect(html).toContain('Stuck')
  expect(html).toMatch(/data-agent-id="1"[^>]*tabindex="0"/)
  expect(html).toMatch(/data-agent-id="2"[^>]*tabindex="-1"/)
})

test('SettingsSide renders split areas with a heading, three groups, cross-area link, and search states', () => {
  const split = renderToStaticMarkup(
    <SettingsSide
      title="Preferences"
      groups={splitPrefs}
      current="/preferences"
      other={{ icon: 'crew', name: 'Crew and accounts', href: '/crew' }}
      onBack={() => undefined}
    />,
  )
  expect(split).toContain('aria-label="Preferences"')
  expect(split).toContain('>Preferences<')
  expect(split).toContain('Phones and people')
  expect(split).toContain('Crew and accounts')
  expect(split).not.toContain('Waiting on you')

  const found = renderToStaticMarkup(
    <SettingsSide
      title="Preferences"
      groups={splitPrefs.slice(0, 2)}
      searchGroups={splitPrefs}
      current="/preferences"
      initialQuery="night"
      onBack={() => undefined}
    />,
  )
  expect(found).toContain('3 found')
  expect(found).not.toContain('<section')
  // Active hit is exposed via aria-activedescendant and aria-controls on the search input.
  expect(found).toMatch(/aria-activedescendant="[^"]+-hit-0"/)
  expect(found).toMatch(/aria-controls="[^"]+-hits"/)
  expect(found).toMatch(/id="[^"]+-hit-0"/)
  expect(found).toContain('Notices at ')
  expect(found).toContain('Quiet hours')
  expect(found).toContain('data-dimmed="true"')
  expect(found).not.toContain('aria-current="page"')
  expect(found).toMatch(/href="\/preferences\/phones"[^>]*tabindex="0"/)
  expect(found).toMatch(/href="\/crew\/accounts"[^>]*tabindex="-1"/)

  const none = renderToStaticMarkup(
    <SettingsSide
      title="Preferences"
      groups={splitPrefs}
      current="/preferences"
      initialQuery="xyznothing"
      onBack={() => undefined}
    />,
  )
  expect(none).toContain('Nothing found')
})

test('PreferencesHead and CrewScreen show the page name with no top tabs', () => {
  const general = renderToStaticMarkup(<PreferencesHead on="general" saving="saved" />)
  expect(general).toContain('<h1>General</h1>')
  expect(general).toContain('Everything is saved')
  expect(general).not.toContain('<nav')
  expect(general).not.toContain('Appearance')

  const look = renderToStaticMarkup(<PreferencesHead on="look" saving="saved" />)
  expect(look).toContain('<h1>Appearance</h1>')
  expect(look).toContain('Everything is saved')
  expect(look).not.toContain('<nav')

  const backups = renderToStaticMarkup(<PreferencesHead on="backups" />)
  expect(backups).toContain('<h1>Backups</h1>')
  expect(backups).not.toContain('Everything is saved')
  expect(backups).not.toContain('<nav')

  const crew = renderToStaticMarkup(<CrewScreen page="crew">Body</CrewScreen>)
  expect(crew).toContain('<h1>Crew</h1>')
  expect(crew).not.toContain('<nav')
  expect(crew).not.toContain('AI accounts')

  const accounts = renderToStaticMarkup(<CrewScreen page="accounts">Body</CrewScreen>)
  expect(accounts).toContain('<h1>AI accounts</h1>')
  expect(accounts).not.toContain('<nav')

  const hooks = renderToStaticMarkup(<CrewScreen page="hooks">Body</CrewScreen>)
  expect(hooks).toContain('<h1>Hooks</h1>')
  expect(hooks).not.toContain('<nav')
})

test('buttons whose labels change keep stable data-setting attributes', () => {
  const emptyDrafts = { drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }
  const backupFailed = renderToStaticMarkup(
    <Backups
      snapshots={[]}
      bytes={0}
      failed="The disk is full."
      second={null}
      leftover={null}
      isRunning={false}
      onBackUp={() => undefined}
      onShowInFinder={() => undefined}
      onChooseSecond={() => undefined}
      onTakeAway={() => undefined}
      onLookInside={() => undefined}
    />,
  )
  expect(backupFailed).toContain('Try again')
  expect(backupFailed).toContain('data-setting="back-up-now"')

  const crewWriting = renderToStaticMarkup(
    <CrewPage
      members={[]}
      retired={[]}
      accounts={[]}
      links={{ issue: () => '', pull: () => '', agent: () => '', questions: () => '', accounts: '/crew/accounts' }}
      writing={{ ...emptyDrafts, drafts: { 'new name': { from: '', text: 'agent-x' } } }}
      onAdd={() => undefined}
      onChange={() => undefined}
      onShowSignOn={() => undefined}
      onRetire={() => undefined}
      onBringBack={() => undefined}
    />,
  )
  expect(crewWriting).toContain('Go on writing')
  expect(crewWriting).toContain('data-setting="add-agent"')

  const accountsWriting = renderToStaticMarkup(
    <AccountsPage
      accounts={[]}
      crew={[]}
      writing={{ ...emptyDrafts, drafts: { 'account name': { from: '', text: 'Claude 2' } } }}
      askedAt={null}
      onAdd={() => undefined}
      onSignIn={() => undefined}
      onNeverMind={() => undefined}
      onAskAgain={() => undefined}
    />,
  )
  expect(accountsWriting).toContain('Go on writing')
  expect(accountsWriting).toContain('data-setting="add-account"')
})

test('CrewScreen marks itself aria-busy while loading and omits it when loaded', () => {
  const loading = renderToStaticMarkup(<CrewScreen page="crew" isLoading />)
  expect(loading).toContain('aria-busy="true"')
  const loaded = renderToStaticMarkup(<CrewScreen page="crew">Body</CrewScreen>)
  expect(loaded).not.toContain('aria-busy')
})

test('bringSetting waits while a page is loading, focuses when content arrives, reports missing only once loaded, and gives up on user input', () => {
  type Listener = (event: unknown) => void
  let active: unknown = null
  const listeners = new Map<string, Set<Listener>>()
  const rafs = new Map<number, () => void>()
  let rafId = 0
  let observerCb: (() => void) | undefined
  let disconnected = false

  class FakeObserver {
    constructor(cb: () => void) {
      observerCb = cb
      disconnected = false
    }
    observe() {
      return
    }
    disconnect() {
      disconnected = true
    }
  }

  vi.stubGlobal('CSS', { escape: (s: string) => s })
  vi.stubGlobal('MutationObserver', FakeObserver)
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
    const id = ++rafId
    rafs.set(id, cb)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafs.delete(id)
  })
  vi.stubGlobal('document', {
    get activeElement() {
      return active
    },
  })
  vi.stubGlobal('window', {
    addEventListener: (name: string, fn: Listener) => {
      const set = listeners.get(name) ?? new Set()
      set.add(fn)
      listeners.set(name, set)
    },
    removeEventListener: (name: string, fn: Listener) => {
      listeners.get(name)?.delete(fn)
    },
  })

  const flushRaf = () => {
    const pending = [...rafs.values()]
    rafs.clear()
    for (const fn of pending) fn()
  }
  const fire = (name: string, event: unknown) => {
    for (const fn of [...(listeners.get(name) ?? [])]) fn(event)
  }

  const makeFrame = (state: { loading: boolean; hasSetting: boolean }) => {
    const settingEl = {
      matches: () => true,
      focus: () => {
        active = settingEl
      },
      scrollIntoView: () => undefined,
    }
    const frame = {
      focus: () => {
        active = frame
      },
      contains: (node: unknown) => node === frame || (state.hasSetting && node === settingEl),
      querySelector: (selector: string) => {
        if (selector === '[aria-busy="true"]') return state.loading ? {} : null
        if (selector === '[data-setting="retired"]') return state.hasSetting ? settingEl : null
        return null
      },
      querySelectorAll: () => [],
    }
    return { frame: frame as unknown as HTMLElement, settingEl }
  }

  try {
    // 1. Page starts loading (aria-busy), then arrives with the setting: focuses it, never says missing.
    active = null
    const state1 = { loading: true, hasSetting: false }
    const { frame: frame1, settingEl: el1 } = makeFrame(state1)
    const missing1: string[] = []
    bringSetting(frame1, { id: 'retired', name: 'Retired', ifMissing: 'Nobody is retired right now.' }, (msg) => {
      missing1.push(msg)
    })
    flushRaf()
    expect(active).toBe(frame1)
    expect(missing1).toEqual([])
    expect(disconnected).toBe(false)

    state1.loading = false
    state1.hasSetting = true
    observerCb?.()
    flushRaf()
    expect(active).toBe(el1)
    expect(missing1).toEqual([])
    expect(disconnected).toBe(true)

    // 2. Page starts loading, then finishes WITHOUT the setting: says missing only after loaded.
    active = null
    const state2 = { loading: true, hasSetting: false }
    const { frame: frame2 } = makeFrame(state2)
    const missing2: string[] = []
    bringSetting(frame2, { id: 'retired', name: 'Retired', ifMissing: 'Nobody is retired right now.' }, (msg) => {
      missing2.push(msg)
    })
    flushRaf()
    expect(missing2).toEqual([])
    state2.loading = false
    observerCb?.()
    flushRaf()
    expect(missing2).toEqual(['Nobody is retired right now.'])
    expect(disconnected).toBe(true)

    // 3. User types or presses while page is loading: gives up, so late arrival neither focuses nor says missing.
    active = null
    const state3 = { loading: true, hasSetting: false }
    const { frame: frame3 } = makeFrame(state3)
    const missing3: string[] = []
    bringSetting(frame3, { id: 'retired', name: 'Retired', ifMissing: 'Nobody is retired right now.' }, (msg) => {
      missing3.push(msg)
    })
    fire('keydown', { key: 'a', repeat: false })
    expect(disconnected).toBe(true)
    state3.loading = false
    state3.hasSetting = true
    observerCb?.()
    flushRaf()
    expect(active).toBe(frame3)
    expect(missing3).toEqual([])

    // The page already has focus and the setting cannot take it.
    const { frame, settingEl } = makeFrame({ loading: false, hasSetting: true })
    active = frame
    settingEl.focus = () => undefined
    const missing: string[] = []
    bringSetting(frame, { id: 'retired', name: 'Retired' }, (msg) => missing.push(msg))
    flushRaf()
    expect(missing).toEqual(['Retired isn’t on this page right now.'])
  } finally {
    vi.unstubAllGlobals()
  }
})

test('afterNavigation forgets the saved step when a new page overwrites it from earlier in history', () => {
  // Reviewer's steps: Inbox (0) -> Preferences (1) -> Waiting on you (2) -> ⌘[ (1) -> Appearance (2) -> Hooks (3) -> Back to app.
  const waiting = { path: '/waiting', choices: '', step: 2 }
  // ⌘[ back to Preferences (step 1, came: 'back') keeps the step because forward entry still exists.
  const afterBack = afterNavigation(waiting, 'back', 1)
  expect(afterBack).toEqual(waiting)
  // Opening Appearance (step 2, came: 'new') overwrites step 2: forget the step, keep the address.
  const afterAppearance = afterNavigation(afterBack, 'new', 2)
  expect(afterAppearance).toEqual({ path: '/waiting', choices: '', step: undefined })
  // Opening Hooks (step 3, came: 'new') keeps the address without a step, so Back to app goes straight to /waiting.
  const afterHooks = afterNavigation(afterAppearance, 'new', 3)
  expect(settingsTarget(afterHooks, 3, '/waiting')).toEqual({ kind: 'to', address: '/waiting' })

  // Normal path: Inbox (0) -> Preferences (1) -> Appearance (2) -> Hooks (3) keeps step 0 and steps back cleanly.
  const inbox = { path: '/inbox', choices: '', step: 0 }
  const normal = afterNavigation(afterNavigation(afterNavigation(inbox, 'new', 1), 'new', 2), 'new', 3)
  expect(normal).toEqual(inbox)
  expect(settingsTarget(normal, 3, '/waiting')).toEqual({ kind: 'by', steps: -3 })
})

test('nextAgentAfter moves focus to the agent standing in that spot, or returns undefined when none are left', () => {
  const four = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
  // Middle agent (2, index 1) goes off shift -> agent now at index 1 (3) takes focus.
  expect(nextAgentAfter(four, [{ id: 1 }, { id: 3 }, { id: 4 }], 2)).toBe(3)
  // Last agent (4, index 3) goes off shift -> new last agent (3) takes focus.
  expect(nextAgentAfter(four, [{ id: 1 }, { id: 2 }, { id: 3 }], 4)).toBe(3)
  // Order changes while focused agent stays -> stays on the same agent.
  expect(nextAgentAfter(four, [{ id: 4 }, { id: 2 }, { id: 1 }, { id: 3 }], 2)).toBe(2)
  // Only agent goes off shift -> undefined (caller focuses "Waiting on you").
  expect(nextAgentAfter([{ id: 1 }], [], 1)).toBeUndefined()
})

test('AgentsOnShift keeps the same RovingLink subtree mounted across isRow layout changes', () => {
  const agents = [
    { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut' as const, loud: false, href: '/crew' },
    { id: 2, name: 'agent-b', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck' as const, loud: true, href: '/crew' },
  ]

  function pathToLink(isRow: boolean) {
    const types: unknown[] = []
    let triggerProps: { isDisabled?: boolean; isOpen?: boolean } | undefined
    let linkProps: { className?: string; 'aria-label'?: string; 'data-agent-id'?: number } | undefined

    function expand(node: ReactNode): boolean {
      if (Array.isArray(node)) return (node as readonly ReactNode[]).some(expand)
      if (!isValidElement<Record<string, unknown>>(node)) return false
      if (node.type === RovingLink) {
        types.push(node.type)
        linkProps = node.props
        return true
      }
      if (node.type === TooltipTrigger) {
        types.push(node.type)
        triggerProps = node.props
        return expand(node.props['children'] as ReactNode)
      }
      types.push(node.type)
      if (typeof node.type === 'function') {
        return expand((node.type as (props: Record<string, unknown>) => ReactNode)(node.props))
      }
      return expand(node.props['children'] as ReactNode)
    }

    function Inspect() {
      const tree = AgentsOnShift({ agents, isRow }) as ReactElement<{ children?: ReactNode }>
      const items = tree.props.children as readonly ReactElement<{ children?: ReactNode }>[]
      const first = items[0]
      if (!first) throw new Error('Expected first agent item.')
      types.push(tree.type, first.type)
      expand(first.props.children)
      return null
    }
    renderToStaticMarkup(<Inspect />)
    return { types, triggerProps, linkProps }
  }

  const list = pathToLink(false)
  const row = pathToLink(true)
  // Identical element types down to RovingLink mean React keeps the focused <a> mounted on resize.
  expect(list.types).toEqual(row.types)
  expect(list.types.at(-1)).toBe(RovingLink)
  expect(list.triggerProps?.isDisabled).toBe(true)
  expect(list.triggerProps?.isOpen).toBe(false)
  expect(row.triggerProps?.isDisabled).toBe(false)
  expect(list.linkProps).toMatchObject({ className: 'set-side-agent', 'data-agent-id': 1 })
  expect(list.linkProps?.['aria-label']).toBeUndefined()
  expect(row.linkProps).toMatchObject({ className: 'side-face', 'aria-label': 'agent-a: Working', 'data-agent-id': 1 })
})

