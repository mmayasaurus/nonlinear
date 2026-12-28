import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { AgentWork } from '../../wire/AgentWork.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { screens } from '../all.ts'
import { CrewScreen } from '../crew/head.tsx'
import { PreferencesHead } from '../preferences/head.tsx'
import type { Built } from './screen.ts'
import {
  buildSettingsGroups,
  findSettings,
  isSettingsScreen,
  onShiftFrom,
  settingsTarget,
  type SettingsGroup,
} from './settings-find.ts'
import { SettingsSide } from './settings-side.tsx'

const Nothing = () => null

const todayBuilt: Built[] = screens
  .filter((line) => 'address' in line && (line.address === '/preferences/:page?' || line.address === '/crew/:page?'))
  .map((line) => ({ ...line, screen: Nothing }) as Built)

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
  // Only built screens appear.
  const onlyPrefs = buildSettingsGroups(todayBuilt.filter(({ address }) => address === '/preferences/:page?'))
  expect(onlyPrefs.map(({ title }) => title)).toEqual(['Preferences'])
  expect(todayBuilt.every(isSettingsScreen)).toBe(true)
  expect(isSettingsScreen({ address: '/inbox', name: 'Inbox', screen: Nothing })).toBe(false)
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

  const cli = findSettings(groups, 'cli')
  expect(cli.some((hit) => hit.settingId === 'command-non' && hit.href === '/preferences')).toBe(true)

  // As in SettingsFind: three hits for "night" with their ways.
  const night = findSettings(splitPrefs, 'night')
  expect(night.map(({ name, way, href }) => [name, way, href])).toEqual([
    ['Notices at night', 'Phones, Notices at night', '/preferences/phones'],
    ['Urgent still comes through', 'Phones, Notices at night', '/preferences/phones'],
    ['Quiet hours', 'AI accounts, More options', '/crew/accounts'],
  ])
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
  crew: { id, name, family: 'Claude', portrait: 'sheep-white', strengths: '', account: null, teams: [], teams_in_trash: [] },
  on_shift,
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
  expect(html).toContain('Back to app')
  expect(html).toContain('Find a setting')
  expect(html).toContain('Preferences')
  expect(html).toContain('Crew and accounts')
  // Current page is marked for VoiceOver and is the list's single Tab stop.
  expect(html).toMatch(/href="\/preferences\/look"[^>]*aria-current="page"/)
  expect(html).toMatch(/href="\/preferences\/look"[^>]*tabindex="0"/)
  expect(html).toMatch(/href="\/preferences"[^>]*tabindex="-1"/)
  expect(html).not.toMatch(/href="\/preferences"[^>]*aria-current="page"/)
  // Quiet awareness strip at the foot.
  expect(html).toContain('Waiting on you')
  expect(html).toContain('>4<')
  expect(html).toContain('agent-a')
  expect(html).toContain('Working')
  expect(html).toContain('agent-b')
  expect(html).toContain('Stuck')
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

