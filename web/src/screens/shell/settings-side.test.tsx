import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { fonts } from '../../theme/fonts.ts'
import { themes } from '../../theme/palettes.ts'
import type { AgentWork } from '../../wire/AgentWork.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { addressOfTab, begin, change, current, mirror } from '../tabs/history.ts'
import { screens } from '../all.ts'
import { PreferencesHead } from '../preferences/head.tsx'
import { tellings } from '../preferences/telling.ts'
import { More } from '../settings/section.tsx'
import { settingById } from '../settings/table.ts'
import { isBuilt } from './screen.ts'
import {
  addressIn,
  afterNavigation,
  bringSetting,
  buildOutside,
  buildSettingsGroups,
  buildTeamGroups,
  entryFor,
  findSettings,
  isSettingsScreen,
  looksForSetting,
  onShiftFrom,
  readReturnPlace,
  settingsTarget,
  type ReturnPlace,
  type SettingsGroup,
} from './settings-find.ts'
import { SettingsSide } from './settings-side.tsx'
import { nextAgentAfter } from './sidebar.tsx'


const built = screens.filter(isBuilt)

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
          { id: 'night', name: 'Notices at night', section: 'Notices at night', words: ['sleep', 'bedtime'] },
          { id: 'urgent-night', name: 'Urgent still comes through', section: 'Notices at night' },
        ],
      },
      {
        id: 'accounts',
        name: 'AI accounts',
        href: '/crew/accounts',
        settings: [{ id: 'quiet-hours', name: 'Quiet hours', section: 'More options', words: ['night', 'agents'] }],
      },
    ],
  },
]

test('Settings is one list with eleven entries in three groups, and nothing else is one of its screens', () => {
  const groups = buildSettingsGroups(built)
  expect(groups.map(({ title, pages }) => [title, pages.filter(({ behind }) => !behind).map(({ name, href }) => `${name} ${href}`)])).toEqual([
    ['App', ['General /settings', 'Appearance /settings/appearance', 'Notifications /settings/notifications', 'Search /settings/search', 'Backups /settings/backups']],
    ['Agents', ['Permissions /settings/permissions', 'Chats and memory /settings/chats', 'Rules /settings/rules', 'Tools and skills /settings/tools']],
    ['AI', ['AI accounts /settings/accounts', 'Local models /settings/models']],
  ])
  expect(built.filter(isSettingsScreen).map(({ name }) => name)).toEqual([expect.any(Function), 'Settings'])
  expect(buildSettingsGroups(built.filter((line) => !isSettingsScreen(line)))).toEqual([])
})

test('findSettings finds pages and settings by name, way, and extra words, with direct names first', () => {
  const groups = buildSettingsGroups(built)
  expect(findSettings(groups, '')).toEqual([])
  expect(findSettings(groups, '   ')).toEqual([])
  expect(findSettings(groups, 'xyznothinghere')).toEqual([])

  // By page name.
  const backups = findSettings(groups, 'Backups')
  expect(backups[0]).toMatchObject({ kind: 'page', name: 'Backups', way: 'App', href: '/settings/backups' })

  // By setting name.
  const font = findSettings(groups, 'font')
  expect(font[0]).toMatchObject({ kind: 'setting', name: 'Fonts by area', href: '/settings/appearance', settingId: 'fonts-by-area', choices: '?setting=fonts-by-area' })

  // By extra words (synonyms), case- and order-insensitive.
  const dark = findSettings(groups, 'mode DARK')
  expect(dark.some((hit) => hit.settingId === 'light-or-dark' && hit.href === '/settings/appearance')).toBe(true)

  const autostart = findSettings(groups, 'autostart')
  expect(autostart.some((hit) => hit.settingId === 'start-by-itself' && hit.href === '/settings')).toBe(true)

  // As in SettingsFind: three hits for "night" with their ways.
  const night = findSettings(splitPrefs, 'night')
  expect(night.map(({ name, way, href }) => [name, way, href])).toEqual([
    ['Notices at night', 'Phones', '/preferences/phones'],
    ['Urgent still comes through', 'Phones, Notices at night', '/preferences/phones'],
    ['Quiet hours', 'AI accounts, More options', '/crew/accounts'],
  ])

  // Every switch in `tellings`, every font in `fonts`, and every theme in `themes` is found automatically.
  for (const { id, name } of tellings) {
    expect(findSettings(groups, name)[0]?.settingId, name).toBe(`tell-me.${id}`)
  }
  for (const { name } of fonts) {
    expect(findSettings(groups, name).some((hit) => hit.settingId === 'font'), name).toBe(true)
  }
  for (const { name } of themes) {
    expect(findSettings(groups, name).some((hit) => hit.settingId === 'theme'), name).toBe(true)
  }

  // Everyday words, `-` and `/` as spaces, and "colour" for "color".
  for (const [query, expectedId] of [
    ['an agent is stuck', 'tell-me.stuck'],
    ['somebody finished an issue', 'tell-me.finished'],
    ['sent back', 'tell-me.sent_back'],
    ['merged', 'tell-me.pull_merged'],
    ['trouble', 'tell-me.from_nonlinear'],
    ['needs somebody', 'tell-me.needs_somebody'],
    ['answer', 'tell-me.reported'],
    ['sound', 'tell-me'],
    // What it was called before.
    ['finding', 'finding.enabled'],
    ['hooks', 'manage-hooks'],
    ['agent names in folders', 'ask-about-folders'],
    ['memory and rules', 'chat-context'],
    ['bypass permissions', 'permissions'],
    ['the non command', 'the-command-non'],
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
  expect(settingById(findSettings(groups, 'Go back to an earlier time')[0]?.settingId ?? '')?.ifMissing).toBe('No backups to restore yet.')
  for (const id of ['retired', 'ask-again']) expect(settingById(id)?.ifMissing).toBeTruthy()

  // What moved into the app is found all the same, and says where it opens.
  const app = buildOutside(built)
  expect(findSettings(groups, 'Crew and accounts', app).find(({ kind }) => kind === 'app')).toMatchObject({ name: 'Crew', way: 'Opens in the app', href: '/crew' })
  expect(findSettings(groups, 'new agent', app).find(({ kind }) => kind === 'app')).toMatchObject({ name: 'Add an agent', way: 'Crew · Opens in the app', href: '/crew', choices: '?setting=add-agent' })
  expect(findSettings(groups, 'worktrees', app).find(({ kind }) => kind === 'app')).toMatchObject({ href: '/worktrees' })
})

test('Practice stands behind General: it has no entry of its own, and the search finds it', () => {
  const groups = buildSettingsGroups(built)
  const behind = groups.flatMap(({ pages }) => pages).filter((page) => page.behind)
  expect(behind.map(({ name, behind: before }) => [name, before])).toEqual([['Practice', { name: 'General', href: '/settings' }]])
  expect(findSettings(groups, 'Linear').some(({ href }) => href === '/settings/practice')).toBe(true)

  const side = (current: string) => renderToStaticMarkup(<SettingsSide groups={groups} current={current} onBack={() => undefined} />)
  const open = side('/settings/practice')
  expect(open).not.toContain('href="/settings/practice"')
  // The entry before it is marked, but not as the page that one is on.
  expect(open).toMatch(/href="\/settings"[^>]*aria-current="true"/)
  expect(open).not.toContain('aria-current="page"')
  expect(side('/settings')).toMatch(/href="\/settings"[^>]*aria-current="page"/)
  expect(entryFor(groups, '/settings/practice')).toBe('/settings')
  expect(entryFor(groups, '/settings/rules')).toBe('/settings/rules')
  expect(entryFor(groups, '/somewhere')).toBe('/somewhere')
})

test('a setting that the address names is looked for after a reload and in a new tab, and not on the way back', () => {
  const path = '/settings/search'
  const was = { path, named: 'finding.when' }
  const fresh = { came: 'back', path, isSeen: false, mayFocus: true } as const
  expect(looksForSetting('finding.when', fresh, was, true)).toBe(true)
  // Back and forward bring back where one was. Closing a tab leaves the focus with the tabs.
  expect(looksForSetting('finding.when', { ...fresh, isSeen: true }, { path: '/inbox', named: undefined }, false)).toBe(false)
  expect(looksForSetting('finding.when', { ...fresh, mayFocus: false }, was, false)).toBe(false)
  // Another choice on the same page takes no focus, and choosing the setting again does.
  expect(looksForSetting('finding.when', { ...fresh, came: 'instead' }, was, false)).toBe(false)
  expect(looksForSetting('finding.when', { ...fresh, came: 'instead' }, was, true)).toBe(true)
  expect(looksForSetting(undefined, fresh, was, true)).toBe(false)
})

test('a setting found on the open page keeps the project that the page is about', () => {
  const groups = buildTeamGroups({ name: 'Test', prefix: 'TST' })
  const path = '/team/TST/settings/reviews'
  const hit = findSettings(groups, 'number of reviews')[0]
  if (!hit) throw new Error('not found')
  expect(addressIn(hit, { path, choices: '?project=5&setting=team-done' })).toBe(`${path}?setting=team-review-first&project=5`)
  // From another page it is the whole team, and a form that stood over the page is no part of it.
  expect(addressIn(hit, { path: '/team/TST/settings/planning', choices: '?project=5' })).toBe(`${path}?setting=team-review-first`)
  const tools = findSettings(buildSettingsGroups(built), 'refresh tools')[0]
  if (!tools) throw new Error('not found')
  expect(addressIn(tools, { path: '/settings/tools', choices: '?show=skills&form=1' })).toBe('/settings/tools?setting=check-tools&show=skills')
  const side = (at: string) => renderToStaticMarkup(<SettingsSide groups={groups} current={at} choices="?project=5" onBack={() => undefined} />)
  expect(side(path)).toContain(`href="${path}?project=5"`)
  expect(side('/team/TST/settings/planning')).not.toContain('project=5')
})

test('More options stays open, and says why, while a protection in it is off', () => {
  const more = (stays?: string) => renderToStaticMarkup(<More holds={[]} stays={stays}><p>No memory limit</p></More>)
  expect(more()).not.toContain('No memory limit')
  const open = more('More options stays open while the memory limit is off.')
  expect(open).toContain('<p>No memory limit</p>')
  expect(open).toContain('More options stays open while the memory limit is off.')
  expect(open).toContain('aria-expanded="true"')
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
      title="Settings"
      groups={splitPrefs}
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
  expect(found).toMatch(/href="\/preferences\/phones\?setting=night"[^>]*tabindex="0"/)
  expect(found).toMatch(/href="\/crew\/accounts\?setting=quiet-hours"[^>]*tabindex="-1"/)
})

test('only pages that save preferences show the saving state', () => {
  const look = renderToStaticMarkup(<PreferencesHead on="appearance" saving="saved" />)
  expect(look).toContain('Everything is saved')
  const backups = renderToStaticMarkup(<PreferencesHead on="backups" />)
  expect(backups).not.toContain('Everything is saved')
})

/** A page with one row, and the little of a browser that leading to it needs. */
function pageWithRow() {
  class Box {
    top = 0
    isBusy = false
    takesFocus = true
    parentElement: Box | null = null
    isConnected = true
    scrollTop = 0
    scrollHeight = 100
    matches = (what: string) => !what.includes('aria-busy')
    querySelector = (): unknown => this.isBusy ? this : null
    contains = (other: unknown): boolean => other === this || (other instanceof Box && other.parentElement !== null && this.contains(other.parentElement))
    focus = () => { if (this.takesFocus) page.activeElement = this }
    scrollIntoView = vi.fn()
  }
  const body = new Box()
  const frame = new Box()
  const scroller = new Box()
  const row = new Box()
  scroller.parentElement = frame
  row.parentElement = scroller
  const page = { activeElement: body, body }
  const now: { row: Box | null } = { row }
  Object.assign(frame, {
    closest: () => null,
    querySelector: (what: string) => what.includes('data-setting') ? now.row : now.row?.isBusy ? now.row : null,
  })
  let onNext: (() => void) | undefined
  let onChange = () => {}
  let onSize = () => {}
  const heard = new Map<string, (event: unknown) => void>()
  const disconnect = vi.fn()
  vi.stubGlobal('CSS', { escape: (text: string) => text })
  for (const name of ['Node', 'Element', 'HTMLElement']) vi.stubGlobal(name, Box)
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', {
    addEventListener: (name: string, hears: (event: unknown) => void) => heard.set(name, hears),
    removeEventListener: (name: string) => heard.delete(name),
  })
  vi.stubGlobal('MutationObserver', class {
    constructor(hears: () => void) { onChange = hears }
    observe = vi.fn()
    disconnect = disconnect
  })
  vi.stubGlobal('ResizeObserver', class {
    constructor(hears: () => void) { onSize = hears }
    observe = vi.fn()
    disconnect = vi.fn()
  })
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => {
    onNext = next
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => { onNext = undefined })
  const missing = vi.fn()
  const picture = () => {
    const next = onNext
    onNext = undefined
    next?.()
  }
  return {
    Box, body, frame, scroller, row, page, now, missing, disconnect, picture,
    bring: () => bringSetting(frame as unknown as HTMLElement, { id: 'retired', name: 'Retired' }, missing),
    /** Something in the page was drawn anew. */
    changes: () => { onChange(); picture() },
    grows: () => { onSize() },
    happens: (type: string, target: unknown) => heard.get(type)?.({ type, target }),
  }
}

test('a setting that is present but cannot take focus is reported as missing', () => {
  try {
    const it = pageWithRow()
    it.row.takesFocus = false
    it.bring()
    it.picture()
    expect(it.missing).toHaveBeenCalledWith('Retired isn’t on this page right now.')
    expect(it.disconnect).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('a setting that still waits is in sight without the focus, and gets that with the answer', () => {
  try {
    const it = pageWithRow()
    it.row.isBusy = true
    it.bring()
    it.changes()
    expect(it.page.activeElement).toBe(it.frame)
    expect(it.row.scrollIntoView).toHaveBeenCalled()
    // The answer takes the place of what waited.
    const answer = new it.Box()
    answer.parentElement = it.scroller
    it.now.row = answer
    it.changes()
    expect(it.page.activeElement).toBe(answer)
    expect(it.missing).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

test('a setting stays in sight while more comes in above it, until somebody scrolls, presses or is elsewhere', () => {
  try {
    for (const hand of ['wheel', 'scroll', 'pointerdown', 'focus'] as const) {
      const it = pageWithRow()
      it.bring()
      expect(it.page.activeElement).toBe(it.row)
      it.row.scrollIntoView.mockClear()
      it.scroller.scrollHeight = 300
      it.grows()
      expect(it.row.scrollIntoView, hand).toHaveBeenCalledOnce()
      // What the page scrolls itself is nobody's hand, nor is the list of the settings beside it.
      it.happens('scroll', it.scroller)
      it.happens('wheel', it.body)
      it.grows()
      expect(it.row.scrollIntoView, hand).toHaveBeenCalledTimes(2)
      if (hand === 'focus') {
        it.page.activeElement = new it.Box()
        it.changes()
      } else {
        if (hand === 'scroll') it.scroller.scrollTop = 50
        it.happens(hand, it.scroller)
      }
      it.grows()
      it.changes()
      expect(it.row.scrollIntoView, hand).toHaveBeenCalledTimes(2)
      expect(it.missing).not.toHaveBeenCalled()
    }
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
