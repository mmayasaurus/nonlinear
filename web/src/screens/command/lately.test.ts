import { expect, test } from 'vitest'
import { Lost, Refused } from '../../store/carrier.ts'
import { fewBasics, row } from '../../store/listed.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { screens } from '../all.ts'
import { isBuilt } from '../shell/screen.ts'
import {
  canKeepAddress,
  keepInList,
  latelyIds,
  mergeLately,
  MOST_KEPT,
  MOST_SHOWN,
  normalizeAddress,
  resolveLately,
  sendPendingLately,
  splitAddress,
} from './lately.ts'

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
  projects: [project(1, 'Wool'), project(2, 'Fleece', 'OTH'), project(3, 'Wool', 'OTH')],
  crew: [{ id: 7, name: 'agent-a', family: 'one', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }],
}
const icons = { '/history': 'away', '/trash': 'trash', '/drafts': 'text' } as const

test('keeps newest first without duplicates up to 50 and merges pending in visit order', () => {
  let list: string[] = []
  for (let i = 1; i <= 60; i++) list = keepInList(list, `/preferences/p${String(i)}`)
  list = keepInList(list, '/preferences/p40')
  expect(list).toHaveLength(MOST_KEPT)
  expect(list.slice(0, 3)).toEqual(['/preferences/p40', '/preferences/p60', '/preferences/p59'])
  expect(list.filter((one) => one === '/preferences/p40')).toHaveLength(1)

  expect(mergeLately(['/inbox', '/waiting'], ['/waiting', '/trash'])).toEqual(['/waiting', '/trash', '/inbox'])
  // A newer saved visit stays ahead of an older visit that is still pending (never ordered by save time).
  expect(
    mergeLately(
      ['/mine', '/inbox'],
      [{ address: '/search?words=older', order: 1 }],
      { '/mine': 2 },
    ),
  ).toEqual(['/mine', '/search?words=older', '/inbox'])
  // Addresses exceeding 2,000 encoded chars (such as 240×糸) are never kept or offered.
  const longSearch = normalizeAddress(`/search?words=${'糸'.repeat(240)}`)
  expect(canKeepAddress(longSearch)).toBe(false)
  expect(['/a.b', '/v1/call', '/assets/a', '/frame', '/bad//path', '/%2f'].some(canKeepAddress)).toBe(false)
  expect(canKeepAddress(normalizeAddress('/search?words=糸'))).toBe(true)
  expect(normalizeAddress('/rooms?room=TST-1&post=c7')).toBe('/rooms?room=TST-1')
  expect(normalizeAddress('/issue/TST-1?view=code&line=31')).toBe('/issue/TST-1?view=code')
  expect(normalizeAddress('/issue/TST-1?found=done_means&line=31')).toBe('/issue/TST-1')
  expect(normalizeAddress('/chats?chat=3&said=42&words=wool')).toBe('/chats?chat=3')
  expect(normalizeAddress('/docs?doc=5&found=5.1.30.88')).toBe('/docs?doc=5')
  // An address from before leads to where its page is now.
  expect(normalizeAddress('/preferences/practice?away=1')).toBe('/settings/practice')
  expect(normalizeAddress('/crew/accounts')).toBe('/settings/accounts')

  expect(splitAddress('/team/TST/issues?view=list#top')).toEqual({ path: '/team/TST/issues', choices: '?view=list' })
  const recent = latelyIds(
    ['/issue/TST-1', '/issue/TST-2/history', '/waiting', '/issue/TST-2/file/7?version=2', '/issue/TST-2/file/7'],
    (id) => (id === 'TST-2' ? 'OTH-5' : id),
  )
  expect(recent.issues).toEqual(['TST-1', 'OTH-5'])
  expect(recent.files).toEqual([{ id: 7, issue: 'OTH-5' }])
})

test('permanent refusals leave the retry queue and later visits go on, while transient losses wait in order', async () => {
  const sent: string[] = []
  const queue = [
    { id: 3, address: '/waiting', order: 3 },
    { id: 2, address: '/mine', order: 2 },
    { id: 1, address: '/bad', order: 1 },
  ]
  const res = await sendPendingLately(queue, (address) => {
    sent.push(address)
    if (address === '/bad') return Promise.reject(new Refused(400, { message: 'Too long', detail: null, life: null }))
    return Promise.resolve()
  })
  expect(sent).toEqual(['/bad', '/mine', '/waiting'])
  expect(res.dropped.map(({ address }) => address)).toEqual(['/bad'])
  expect(res.saved.map(({ address }) => address)).toEqual(['/mine', '/waiting'])
  expect(res.halted).toBe(false)

  // A transient Lost stops the pass so earlier visits still save before later ones on reconnect.
  const retry: string[] = []
  const paused = await sendPendingLately(queue.slice(0, 2), (address) => {
    retry.push(address)
    return Promise.reject(new Lost('No answer'))
  })
  expect(retry).toEqual(['/mine'])
  expect(paused.dropped).toEqual([])
  expect(paused.saved).toEqual([])
  expect(paused.halted).toBe(true)
})

test('resolves up to 8 live places with current names, excluding current page and gone items', () => {
  const rows = new Map([
    ['TST-1', row('TST-1', { title: 'Renamed title', status_kind: 'review' })],
    ['OTH-3', row('OTH-3', { team: 'OTH', title: 'Moved here', status_kind: 'progress' })],
  ])
  const addresses = [
    '/issue/TST-1', // current page: omitted
    `/search?words=${encodeURIComponent('糸'.repeat(240))}`, // too long: omitted
    '/issue/TST-99', // gone/trashed: omitted
    '/project/99', // trashed project: omitted
    '/team/GONE/issues', // missing team: omitted
    '/new', // overlay: omitted
    '/welcome', // alone: omitted
    '/issue/TST-2', // moved to OTH-3
    '/project/1/brain?fact=17',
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
    ['/project/1/brain', 'Wool: Shared brain', 'Test'],
    ['/team/TST/issues?view=list', 'All issues', 'Test · List'],
    ['/settings/backups', 'Settings: Backups', undefined],
    ['/search?words=indigo', 'Search', '“indigo”'],
    ['/crew?agent=7', 'Crew', 'agent-a'],
    ['/team/OTH/settings/issue-fields', 'Other settings: Issue fields', undefined],
    ['/waiting', 'Waiting on you', undefined],
  ])
  expect(places.at(-1)?.replaces).toBe('go to /waiting')
  expect(places[2]?.replaces).toBeUndefined()
  const named = new Map([
    ['/docs?doc=5', { words: 'New name', icon: 'docs' as const }],
    ['/view/7', { words: 'Review', icon: 'list' as const }],
  ])
  expect(resolveLately(['/docs?doc=5', '/view/7', '/docs?doc=6', '/view/8'], '/inbox', {
    built, basics, rowOf: () => undefined, calledNow: (id) => id, icons, named,
  }).map(({ words }) => words)).toEqual(['New name', 'Review'])
})

test('deduplicates Inbox/Waiting entries keeping the last opened, distinguishes files by name, and tells like-named projects apart', () => {
  const rows = new Map([['TST-1', row('TST-1', { title: 'Dye wool', status_kind: 'progress' })]])
  const files = new Map([
    [7, { name: 'diagram.png', issue: 'TST-1' }],
    [8, { name: 'notes.md', issue: 'TST-1' }],
  ])
  const places = resolveLately(
    [
      '/inbox?open=15',
      '/inbox?open=12',
      '/waiting?open=check-TST-1',
      '/waiting?open=ask-3',
      '/issue/TST-1/file/7',
      '/issue/TST-1/file/8?version=2',
      '/project/1',
      '/project/3',
      '/preferences/backups?go_back=123',
      '/preferences/backups',
    ],
    '/mine',
    {
      built,
      basics,
      rowOf: (id) => rows.get(id),
      calledNow: (id) => id,
      icons,
      fileOf: (id) => files.get(id),
    },
  )
  expect(places.map(({ address, words, note, replaces }) => [address, words, note, replaces])).toEqual([
    ['/inbox?open=15', 'Inbox', undefined, 'go to /inbox'],
    ['/waiting?open=check-TST-1', 'Waiting on you', undefined, 'go to /waiting'],
    ['/issue/TST-1/file/7', 'diagram.png', 'TST-1, Dye wool', undefined],
    ['/issue/TST-1/file/8?version=2', 'notes.md', 'TST-1, Dye wool · Version 2', undefined],
    ['/project/1', 'Wool', 'Test', 'go to /project/1'],
    ['/project/3', 'Wool', 'Other', 'go to /project/3'],
    ['/settings/backups', 'Settings: Backups', undefined, 'go to /settings/backups'],
  ])
  // While already on any Inbox entry, Inbox is omitted from Lately.
  const onInbox = resolveLately(['/inbox?open=15', '/mine'], '/inbox?open=99', {
    built,
    basics,
    rowOf: (id) => rows.get(id),
    calledNow: (id) => id,
    icons,
  })
  expect(onInbox.map(({ address }) => address)).toEqual(['/mine'])
})

test('canonicalizes default sub-pages so current page and duplicates never appear twice', () => {
  const places = resolveLately(
    ['/preferences/general', '/settings', '/team/tst/issues', '/team/TST/issues'],
    '/preferences',
    { built, basics, rowOf: () => undefined, calledNow: (id) => id, icons },
  )
  expect(places.map(({ address }) => address)).toEqual(['/team/TST/issues'])
})
