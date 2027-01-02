import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { fonts } from '../../theme/fonts.ts'
import { themes } from '../../theme/palettes.ts'
import type { AgentWork } from '../../wire/AgentWork.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { addressOfTab, begin, change, current, mirror } from '../tabs/history.ts'
import { screens } from '../all.ts'
import { crewPages } from '../crew/settings-search.ts'
import { PreferencesHead } from '../preferences/head.tsx'
import { preferencesPages } from '../preferences/settings-search.ts'
import { tellings } from '../preferences/telling.ts'
import { isBuilt, type Built } from './screen.ts'
import {
  afterNavigation,
  bringSetting,
  buildSettingsGroups,
  entryFor,
  findSettings,
  isSettingsScreen,
  onShiftFrom,
  readReturnPlace,
  settingsTarget,
  type ReturnPlace,
  type SettingsGroup,
} from './settings-find.ts'
import { SettingsSide } from './settings-side.tsx'
import { nextAgentAfter } from './sidebar.tsx'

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
      { id: 'finding', name: 'Finding', href: '/preferences/finding' },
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
    ['Permissions', '/preferences/permissions'],
    ['Chats', '/preferences/chats'],
    ['Backups', '/preferences/backups'],
    ['Practice', '/preferences/practice'],
    ['Finding', '/preferences/finding'],
    ['Docs', '/preferences/docs'],
  ])
  expect(groups[1]?.pages.map(({ name, href }) => [name, href])).toEqual([
    ['Crew', '/crew'],
    ['Rules', '/crew/rules'],
    ['AI accounts', '/crew/accounts'],
    ['Hooks', '/crew/hooks'],
    ['Agent names in folders', '/crew/folders'],
    ['Tools and skills', '/crew/tools'],
    ['Your own models', '/crew/models'],
    ['Chat history', '/crew/conversations'],
    ['Worktrees', '/crew/worktrees'],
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
  expect(groups.map(({ title, pages }) => [title, pages.map(({ name }) => name)])).toEqual([
    ['Preferences', ['General', 'Appearance', 'Permissions', 'Chats', 'Backups', 'Practice', 'Finding', 'Docs']],
    ['Crew and accounts', ['Crew', 'Rules', 'AI accounts', 'Hooks', 'Agent names in folders', 'Tools and skills', 'Your own models', 'Chat history', 'Worktrees']],
  ])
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
  expect(font[0]).toMatchObject({ kind: 'setting', name: 'Font', href: '/preferences/look', settingId: 'font', choices: '?part=fonts' })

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
    ['send with', 'send-with'],
    ['command enter', 'send-with'],
    ['external disk', 'where-backups-are'],
    ['money', 'add-account'],
    ['api key', 'add-account'],
  ] as const) {
    const hits = findSettings(groups, query)
    expect(hits.some((hit) => hit.settingId === expectedId), query).toBe(true)
  }

  // Conditional settings carry a plain-English message for when they aren't on the page today.
  expect(findSettings(groups, 'Go back to an earlier time')[0]?.ifMissing).toBe('No backups to restore yet.')
  expect(findSettings(groups, 'Retired')[0]?.ifMissing).toBeTruthy()
  expect(findSettings(groups, 'Ask again')[0]?.ifMissing).toBeTruthy()
})

test('a page behind another one has no entry of its own, and the search finds it', () => {
  const groups = buildSettingsGroups(todayBuilt)
  // Every page that says so names a page that is there.
  const behind = groups.flatMap(({ pages }) => pages).filter((page) => 'behind' in page)
  expect(behind.map(({ name, behind: before }) => [name, before])).toEqual([
    ['Practice', { name: 'General', href: '/preferences' }],
    ['Agent names in folders', { name: 'Crew', href: '/crew' }],
  ])
  expect(findSettings(groups, 'Linear').some(({ href }) => href === '/preferences/practice')).toBe(true)
  expect(findSettings(groups, 'Practice')[0]).toMatchObject({ kind: 'page', name: 'Practice', href: '/preferences/practice' })

  const words = findSettings(groups, 'names in folders')
  expect(words[0]).toMatchObject({ kind: 'page', name: 'Agent names in folders', way: 'Crew and accounts, Crew', href: '/crew/folders' })
  for (const [query, id] of [
    ['Ask once for each new folder', 'ask-about-folders'],
    ['new folder question', 'ask-about-folders'],
    ['turn off folder', 'ask-about-folders'],
    ['folders', 'folders'],
  ] as const) {
    expect(findSettings(groups, query).find(({ settingId }) => settingId === id), query).toMatchObject({ way: 'Crew and accounts, Agent names in folders', href: '/crew/folders' })
  }

  const side = (current: string) => renderToStaticMarkup(<SettingsSide groups={groups} current={current} onBack={() => undefined} />)
  const open = side('/crew/folders')
  expect(open).not.toContain('href="/crew/folders"')
  // The entry before it is marked, but not as the page that one is on.
  expect(open).toMatch(/href="\/crew"[^>]*aria-current="true"/)
  expect(open).not.toContain('aria-current="page"')
  expect(side('/crew')).toMatch(/href="\/crew"[^>]*aria-current="page"/)
  expect(entryFor(groups, '/crew/folders')).toBe('/crew')
  expect(entryFor(groups, '/crew/hooks')).toBe('/crew/hooks')
  expect(entryFor(groups, '/somewhere')).toBe('/somewhere')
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
    { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=1' },
    { id: 2, name: 'agent-b', portrait: 'sheep-white', state: 'Stuck', color: 'stuck', loud: true, href: '/crew?agent=2' },
    { id: 3, name: 'agent-c', portrait: 'sheep-white', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew?agent=3' },
  ])
})

test('the search box names its results and only the first match is a Tab stop', () => {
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
})

test('only pages that save preferences show the saving state', () => {
  const look = renderToStaticMarkup(<PreferencesHead on="look" saving="saved" />)
  expect(look).toContain('Everything is saved')
  const backups = renderToStaticMarkup(<PreferencesHead on="backups" />)
  expect(backups).not.toContain('Everything is saved')
})

test('a setting that is present but cannot take focus is reported as missing', () => {
  const setting = { matches: () => true, focus: () => undefined, scrollIntoView: () => undefined }
  const frame = {
    closest: () => null,
    contains: () => true,
    querySelector: (selector: string) => selector === '[data-setting="retired"]' ? setting : null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement
  let check: FrameRequestCallback | undefined
  const disconnect = vi.fn()
  vi.stubGlobal('CSS', { escape: (s: string) => s })
  vi.stubGlobal('document', { activeElement: frame })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  vi.stubGlobal('MutationObserver', class {
    observe = vi.fn()
    disconnect = disconnect
  })
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    check = next
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  try {
    const missing = vi.fn()
    bringSetting(frame, { id: 'retired', name: 'Retired' }, missing)
    check?.(0)
    expect(missing).toHaveBeenCalledWith('Retired isn’t on this page right now.')
    expect(disconnect).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('afterNavigation forgets the saved step when a new page overwrites it from earlier in history', () => {
  for (const late of [false, true]) {
    let row = begin('/inbox')
    const browser = mirror(0)
    browser.show(current(row), false)
    const push = (address: string) => {
      row = change(row, { push: address })
      return browser.show(current(row), true)
    }
    const preferences = push('/preferences')
    push('/waiting')
    let before: ReturnPlace | undefined = { path: '/waiting', choices: '', step: current(row).at }
    expect(browser.go(current(row), -1)).toBe(true)
    const pop = () => {
      row = browser.pop(row, preferences)
      browser.show(current(row), false)
      before = afterNavigation(before, 'back', current(row).at)
    }
    if (!late) {
      pop()
      expect(before.step).toBe(2)
    }
    for (const page of ['/preferences/look', '/crew/hooks']) {
      push(page)
      before = afterNavigation(before, 'new', current(row).at)
    }
    if (late) pop()
    else expect(before?.step).toBeUndefined()
    const tab = current(row)
    expect(addressOfTab(tab)).toBe('/crew/hooks')
    const move = settingsTarget(before, tab.at, '/home', tab.entries)
    expect(move?.kind === 'by' ? addressOfTab(current(change(row, { by: move.steps }))) : move?.address).toBe('/waiting')
  }

  // Normal path: Inbox (0) -> Preferences (1) -> Appearance (2) -> Hooks (3) keeps step 0 and steps back cleanly.
  const inbox = { path: '/inbox', choices: '', step: 0 }
  const normal = afterNavigation(afterNavigation(afterNavigation(inbox, 'new', 1), 'new', 2), 'new', 3)
  expect(normal).toEqual(inbox)
  expect(settingsTarget(normal, 3, '/waiting')).toEqual({ kind: 'by', steps: -3 })
  expect(settingsTarget({ ...inbox, step: 1 }, 2, '/waiting', ['/inbox', '/preferences', '/crew/hooks'])).toEqual({ kind: 'by', steps: -2 })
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
