import { expect, test } from 'vitest'
import { fewBasics, row } from '../../store/listed.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { screens } from '../all.ts'
import { isBuilt } from '../shell/screen.ts'
import { keepInList, latelyIssueIds, mergeLately, MOST_KEPT, MOST_SHOWN, resolveLately, splitAddress } from './lately.ts'

const built = screens.filter(isBuilt)
const project = (id: number, name: string, team = 'TST'): ProjectView => ({
  id, team, name, goal: '', color: '#3b82f6', lead: null, starts_on: null, due_on: null, health: null,
  agreement: '', orchestrator: null, shown_name: null, state: 'started', priority: 0, labels: [],
})
const [baseTeam] = fewBasics.teams
if (!baseTeam) throw new Error('missing base team')
const basics = {
  ...fewBasics,
  teams: [
    ...fewBasics.teams,
    { ...baseTeam, id: 2, prefix: 'OTH', name: 'Other' },
  ],
  projects: [project(1, 'Wool'), project(2, 'Fleece', 'OTH')],
  crew: [{ id: 7, name: 'agent-a', family: 'one', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }],
}
const icons = { '/history': 'away', '/trash': 'trash', '/drafts': 'text' } as const

test('keeps newest first without duplicates up to 50 and merges pending ahead of server', () => {
  let list: string[] = []
  for (let i = 1; i <= 60; i++) list = keepInList(list, `/preferences/p${String(i)}`)
  list = keepInList(list, '/preferences/p40')
  expect(list).toHaveLength(MOST_KEPT)
  expect(list.slice(0, 3)).toEqual(['/preferences/p40', '/preferences/p60', '/preferences/p59'])
  expect(list.filter((one) => one === '/preferences/p40')).toHaveLength(1)

  expect(mergeLately(['/inbox', '/waiting'], ['/waiting', '/trash'])).toEqual(['/waiting', '/trash', '/inbox'])
  expect(splitAddress('/team/TST/issues?view=list#top')).toEqual({ path: '/team/TST/issues', choices: '?view=list' })
  expect(latelyIssueIds(['/issue/TST-1', '/issue/TST-2/history', '/waiting'], (id) => (id === 'TST-2' ? 'OTH-5' : id))).toEqual(['TST-1', 'OTH-5'])
})

test('resolves up to 8 live places with current names, excluding current page and gone items', () => {
  const rows = new Map([
    ['TST-1', row('TST-1', { title: 'Renamed title', status_kind: 'review' })],
    ['OTH-3', row('OTH-3', { team: 'OTH', title: 'Moved here', status_kind: 'progress' })],
  ])
  const addresses = [
    '/issue/TST-1', // current page: omitted
    '/issue/TST-99', // gone/trashed: omitted
    '/project/99', // trashed project: omitted
    '/team/GONE/issues', // missing team: omitted
    '/new', // overlay: omitted
    '/welcome', // alone: omitted
    '/issue/TST-2', // moved to OTH-3
    '/project/1/brain',
    '/team/TST/issues?view=list',
    '/preferences/backups',
    '/search?words=indigo',
    '/crew?agent=7',
    '/team/OTH/settings/labels',
    '/waiting',
    '/inbox',
    '/trash', // 9th live item: capped at 8
  ]
  const places = resolveLately(addresses, '/issue/TST-1', {
    built,
    basics,
    rowOf: (id) => rows.get(id),
    calledNow: (id) => (id === 'TST-2' ? 'OTH-3' : id),
    icons,
  })
  expect(places).toHaveLength(MOST_SHOWN)
  expect(places.map(({ address, words, note }) => [address, words, note])).toEqual([
    ['/issue/OTH-3', 'OTH-3, Moved here', undefined],
    ['/project/1/brain', 'Wool: Shared brain', undefined],
    ['/team/TST/issues?view=list', 'All issues', 'Test · List'],
    ['/preferences/backups', 'Preferences: Backups', undefined],
    ['/search?words=indigo', 'Search', '“indigo”'],
    ['/crew?agent=7', 'Crew and accounts: Crew', 'agent-a'],
    ['/team/OTH/settings/labels', 'Settings of Other: Labels', undefined],
    ['/waiting', 'Waiting on you', undefined],
  ])
  expect(places.at(-1)?.replaces).toBe('go to /waiting')
  expect(places[2]?.replaces).toBeUndefined()
})

test('canonicalizes default sub-pages so current page and duplicates never appear twice', () => {
  const places = resolveLately(
    ['/preferences/general', '/preferences', '/team/tst/issues', '/team/TST/issues'],
    '/preferences',
    { built, basics, rowOf: () => undefined, calledNow: (id) => id, icons },
  )
  expect(places.map(({ address }) => address)).toEqual(['/team/TST/issues'])
})
