import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { keyGroups } from '../../keys.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { screens } from '../all.ts'
import { oldAddresses } from '../settings/moves.ts'
import { find } from './router.tsx'
import { addressOf, entryOf, faults, homeOf, isAlways, lookUp, nameOf, samples, teamOf, type Built, type Line } from './screen.ts'

const Nothing = () => null
const team = (prefix: string, name: string): TeamView => ({ id: 1, prefix, name, statuses: [], related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [] })
const project = (id: number, of: string, name: string) => ({ id, team: of, name }) as ProjectView
const known = { teams: [team('TST', 'Tests'), team('WEB', 'Website')], projects: [project(7, 'WEB', 'Phone app')] }

const built: Built[] = [
  { address: '/waiting', name: 'Waiting on you', place: 'news', screen: Nothing },
  { address: '/team/:team/issues', name: 'All issues', place: 'team', screen: Nothing },
  { address: '/project/:project/:page?', name: ({ project: one }) => one?.name ?? '', pages: { issues: 'Issues', brain: 'Shared brain' }, screen: Nothing },
  { address: '/project/:project/settings', name: 'Settings', screen: Nothing },
  { address: '/issue/:issue', name: ({ issue, row }) => (row ? `${row.id}, ${row.title}` : (issue ?? '')), screen: Nothing },
  { address: '/issue/:issue/file/:file', name: 'A file', screen: Nothing },
]
/** What an address leads to, as the window finds it. */
function leads(path: string) {
  const found = find(built, path)
  return found ? lookUp(found.screen, found.parts, known, path) : { to: 'nowhere', why: 'address' }
}

test('an address finds its screen, with what its parts stand for', () => {
  expect(leads('/waiting')).toMatchObject({ to: 'screen', screen: { address: '/waiting' }, at: { words: {} } })
  expect(leads('/team/WEB/issues')).toMatchObject({ to: 'screen', at: { team: { name: 'Website' } } })
  expect(leads('/issue/TST-14')).toMatchObject({ to: 'screen', screen: { address: '/issue/:issue' }, at: { issue: 'TST-14' } })
  expect(leads('/issue/TST-14/file/3')).toMatchObject({ to: 'screen', at: { issue: 'TST-14', words: { file: '3' } } })
  // A project brings its team along.
  expect(leads('/project/7')).toMatchObject({ to: 'screen', at: { project: { name: 'Phone app' }, team: { prefix: 'WEB' }, page: 'issues' } })
  expect(leads('/project/7/brain')).toMatchObject({ to: 'screen', at: { page: 'brain' } })
  // A plain word goes before a part with a colon, wherever its line stands in the list.
  expect(leads('/project/7/settings')).toMatchObject({ to: 'screen', screen: { address: '/project/:project/settings' } })
})

test('an address is about one team, also if it names a project or an issue', () => {
  const of = (path: string) => {
    const there = leads(path)
    return 'at' in there ? teamOf(there.at, known.teams)?.prefix : undefined
  }
  expect(of('/team/WEB/issues')).toBe('WEB')
  expect(of('/project/7')).toBe('WEB')
  expect(of('/issue/WEB-3')).toBe('WEB')
  expect(of('/issue/web-3/file/1')).toBe('WEB')
  expect(of('/issue/NONE-3')).toBeUndefined()
  expect(of('/waiting')).toBeUndefined()
})

test('an address that leads nowhere says what is missing', () => {
  expect(leads('/nothing')).toEqual({ to: 'nowhere', why: 'address' })
  expect(leads('/waiting/more')).toEqual({ to: 'nowhere', why: 'address' })
  expect(leads('/team/NONE/issues')).toEqual({ to: 'nowhere', why: 'team', named: 'NONE' })
  expect(leads('/project/8')).toEqual({ to: 'nowhere', why: 'project', named: '8' })
  expect(leads('/project/seven')).toEqual({ to: 'nowhere', why: 'project', named: 'seven' })
  expect(leads('/project/7/plan')).toMatchObject({ to: 'nowhere', why: 'page', named: 'plan', screen: { address: '/project/:project/:page?' } })
  // What can't be the ID of an issue needs no question to the server.
  for (const odd of ['TST', 'TST-', '14', 'TST-0', 'TST-014', '1ST-4', 'TOOLONG8-1', 'TST-1-2', 'not-an-id']) {
    expect(leads(`/issue/${odd}`), odd).toEqual({ to: 'nowhere', why: 'issue', named: odd })
  }
  expect(leads('/issue/tst-14')).toMatchObject({ to: 'screen', at: { issue: 'tst-14' } })
  // Not a number that only looks like 7.
  for (const odd of ['07', '7.0', '7e0', '0x7', '-7', '%37']) expect(leads(`/project/${odd}`).to, odd).not.toBe('screen')
})

test('the same thing written in another way leads to the one right address', () => {
  expect(leads('/team/web/issues')).toEqual({ to: 'elsewhere', address: '/team/WEB/issues' })
  expect(leads('/Waiting')).toEqual({ to: 'elsewhere', address: '/waiting' })
  expect(leads('/waiting/')).toEqual({ to: 'elsewhere', address: '/waiting' })
  expect(leads('/project/7/issues')).toEqual({ to: 'elsewhere', address: '/project/7' })
  expect(leads('/team/W%45B/issues')).toEqual({ to: 'elsewhere', address: '/team/WEB/issues' })
})

test('a part that the server would not take is never put into an address', () => {
  expect(addressOf('/issue/:issue', { issue: 'TST-14' })).toBe('/issue/TST-14')
  expect(addressOf('/project/:project/:page?', { project: 7 })).toBe('/project/7')
  expect(addressOf('/project/:project/:page?', { project: 7, page: 'brain' })).toBe('/project/7/brain')
  for (const odd of ['a.b', 'a/b', 'a b', '', 'a%2Fb', '..', 'ä']) expect(() => addressOf('/issue/:issue', { issue: odd }), odd).toThrow()
  expect(() => addressOf('/issue/:issue')).toThrow('needs "issue"')
  // What the address itself has in such a place leads nowhere, and makes no address either.
  expect(leads('/issue/a.b').to).toBe('nowhere')
  expect(leads('/issue/a%20b').to).toBe('nowhere')
  expect(leads('/team/a.b/issues').to).toBe('nowhere')
})

test('a screen is called by what it shows', () => {
  const [, , ofProject, , ofIssue] = built
  if (!ofProject || !ofIssue) throw new Error('the lines of this test changed')
  const [one] = known.projects
  expect(nameOf(ofProject, { project: one, page: 'issues', words: {} })).toBe('Phone app')
  expect(nameOf(ofProject, { project: one, page: 'brain', words: {} })).toBe('Phone app: Shared brain')
  // A settings screen names its first page too, so General and Crew are announced as themselves.
  const ofPrefs: Built = { address: '/preferences/:page?', name: 'Preferences', settings: true, pages: { general: 'General', look: 'Appearance' }, screen: Nothing }
  expect(nameOf(ofPrefs, { page: 'general', words: {} })).toBe('Preferences: General')
  expect(nameOf(ofPrefs, { page: 'look', words: {} })).toBe('Preferences: Appearance')
  expect(nameOf(ofIssue, { issue: 'TST-14', words: {} })).toBe('TST-14')
  // A name that breaks is no reason for the window to.
  const broken = () => {
    throw new Error('no name')
  }
  expect(nameOf({ address: '/a', name: broken }, { words: {} })).toBe('This screen')
})

test('a list of screens that is wrong says what is wrong with it', () => {
  const says = (...lines: Line[]) => faults(lines).join('\n')
  expect(says(...built)).toBe('')
  expect(says({ address: 'waiting', name: '' })).toContain('small letters')
  expect(says({ address: '/Waiting', name: '' })).toContain('small letters')
  expect(says({ address: '/a.b', name: '' })).toContain('small letters')
  expect(says({ address: '/v1/call', name: '' })).toContain('"/v1"')
  expect(says({ address: '/assets/x', name: '' })).toContain('"/assets"')
  expect(says({ address: '/', name: '' })).toContain('at "/"')
  expect(says({ address: '/a/:page?/b', name: '', pages: { x: 'X' } })).toContain('only the last part')
  expect(says({ address: '/a/:page', name: '' })).toContain('needs "pages"')
  expect(says({ address: '/a', name: '', pages: { x: 'X' } })).toContain('needs ":page"')
  expect(says({ address: '/a/:page', name: '', pages: { 'x.y': 'X' } })).toContain('plain word')
  expect(says({ address: '/issue/:issue', name: '' }, { address: '/issue/:id', name: '' })).toContain('the same address')
  expect(says({ address: '/a', name: '', key: 'waiting' }, { address: '/b', name: '', key: 'waiting' })).toContain('leads to /a already')
  expect(says({ address: '/a', name: '', place: 'team' })).toContain('needs ":team"')
  expect(says({ address: '/a', name: '', place: 'project' })).toContain('needs ":project"')
  expect(says({ address: '/a/:issue', name: '', place: 'foot' })).toContain('always in the sidebar')
  expect(says({ address: '/a/:issue', name: '', key: 'waiting' })).toContain('a key can’t lead'.replace('’', "'"))
  expect(says({ address: '/a', name: '', key: 'shortcuts' }, { name: 'Shortcuts', key: 'shortcuts', always: Nothing })).toContain('leads to /a already')
})

test('a line that the window could not draw is refused, and not left out quietly', () => {
  const says = (...lines: Line[]) => faults(lines).join('\n')
  // An entry says its name before anything is known of what it leads to.
  for (const place of ['head', 'news', 'foot'] as const) {
    expect(says({ address: '/a', name: () => 'A', place, icon: 'inbox' }), place).toContain('needs a name that is always the same')
  }
  expect(says({ address: '/team/:team/a', name: () => 'A', place: 'team' })).toContain('needs a name that is always the same')
  expect(says({ address: '/a', name: ' ', place: 'foot' })).toContain('needs a name')
  // A button beside the team's name is nothing but its icon.
  expect(says({ address: '/a', name: 'A', place: 'head' })).toContain('needs an icon')
  // An entry leads to one address, and that has to be known.
  expect(says({ address: '/team/:team/file/:file', name: 'A', place: 'team' })).toContain('nothing but ":team"')
  expect(says({ address: '/project/:project/file/:file', name: 'A', place: 'project' })).toContain('nothing but ":project"')
  expect(says({ address: '/project/:project', name: 'A', place: 'project' }, { address: '/project/:project/more', name: 'B', place: 'project' })).toContain('already where a project leads')
  // What the window leads to by itself, by the name that the line has there.
  expect(says({ address: '/anywhere/:team/:page?', name: 'A', is: 'team-settings', pages: { x: 'X' } }, { address: '/elsewhere', name: 'B', is: 'new-team' })).toBe('')
  expect(says({ address: '/a', name: 'A', is: 'team-settings' })).toContain('"team-settings" needs ":team"')
  expect(says({ address: '/a/:team', name: 'A', is: 'new-project' })).toContain('"new-project" is about nothing that is there')
  expect(says({ address: '/a', name: 'A', is: 'new-team' }, { address: '/b', name: 'B', is: 'new-team' })).toContain('/a is "new-team" already')
})

test('the window begins at the first entry of the sidebar that is there', () => {
  const [waiting, all, ofProject] = built
  if (!waiting || !all || !ofProject) throw new Error('the lines of this test changed')
  expect(homeOf(built, 'TST')).toBe('/waiting')
  // By the order of the sidebar, not of the list, and never at something that stands over a screen.
  expect(homeOf([all, waiting], 'TST')).toBe('/waiting')
  expect(homeOf([{ address: '/new', name: '', place: 'news', over: true, screen: Nothing }, all], 'TST')).toBe('/team/TST/issues')
  expect(homeOf([all, ofProject], 'TST')).toBe('/team/TST/issues')
  // A team's place without a team, and what needs more than a team, is no place to begin.
  expect(homeOf([all, ofProject], undefined)).toBeUndefined()
  expect(homeOf([ofProject], 'TST')).toBeUndefined()
  expect(homeOf([], 'TST')).toBeUndefined()
  // From a page of the settings "Back to app" would lead back to that page.
  const crew: Built = { address: '/crew/:page?', name: '', place: 'foot', settings: true, pages: { crew: 'Crew' }, screen: Nothing }
  expect(homeOf([crew, { address: '/trash', name: '', place: 'foot', screen: Nothing }], 'TST')).toBe('/trash')
  expect(homeOf([crew], 'TST')).toBeUndefined()
  expect(entryOf(ofProject, 'TST')).toBeUndefined()
  expect(entryOf({ address: '/crew/:page?', name: '', pages: { crew: 'Crew' } }, undefined)).toBe('/crew')
})

test('the list of all screens is in order', () => {
  expect(faults(screens)).toEqual([])
})

test('the list has a line for all that the window leads to by itself', () => {
  const led = screens.flatMap((line) => (isAlways(line) || line.is === undefined ? [] : [line.is]))
  expect(led.sort()).toEqual(['first-start', 'new-project', 'new-team', 'team-settings'])
})

test('every key that leads somewhere is one of the list of shortcuts', () => {
  const there = new Set(keyGroups.flatMap(({ lines }) => lines.flatMap(({ does }) => does.map(({ id }) => id))))
  for (const line of screens) if (!isAlways(line) && line.key !== undefined) expect(there, line.address).toContain(line.key)
  // Each line under "Go to" in that list has a screen to go to.
  const go = keyGroups.flatMap(({ lines }) => lines.flatMap(({ does }) => does.filter(({ area }) => area === 'go').map(({ id }) => id)))
  const led = new Set(screens.flatMap((line) => (isAlways(line) || line.key === undefined ? [] : [line.key])))
  for (const id of go) expect(led, id).toContain(id)
})

const made = new URL('../addresses.txt', import.meta.url)

test('the addresses that the server is tried with are those of the list', () => {
  const now = `${samples(screens, oldAddresses).join('\n')}\n`
  if (process.env['MAKE_ADDRESSES'] !== undefined) writeFileSync(made, now)
  expect(readFileSync(made, 'utf8'), 'Run it again with MAKE_ADDRESSES=1, and commit web/src/screens/addresses.txt.').toBe(now)
  // Every form of every line: with and without the part that can be left out, and each page.
  expect(samples(built)).toEqual([
    '/issue/A1B2C3D-9007199254740991',
    '/issue/A1B2C3D-9007199254740991/file/A-b_9',
    '/issue/T-1',
    '/issue/T-1/file/a',
    '/project/1',
    '/project/1/brain',
    '/project/1/issues',
    '/project/1/settings',
    '/project/9007199254740991',
    '/project/9007199254740991/brain',
    '/project/9007199254740991/issues',
    '/project/9007199254740991/settings',
    '/team/A1B2C3D/issues',
    '/team/T/issues',
    '/waiting',
  ])
})
