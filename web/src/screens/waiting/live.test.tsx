import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { Around, type AroundAScreen } from '../shell/around.ts'
import { WaitingOnYou } from './live.tsx'
import type { WaitingProps } from './waiting.tsx'

const state = vi.hoisted(() => ({
  props: undefined as WaitingProps | undefined,
  effects: [] as (() => (() => void) | undefined)[],
}))

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
  useEffect: (effect: () => (() => void) | undefined) => { state.effects.push(effect) },
}))

vi.mock('../shell/router.tsx', () => ({
  useChoice: () => ['', () => undefined] as const,
}))

vi.mock('./waiting.tsx', () => ({
  Waiting: (props: WaitingProps) => {
    state.props = props
    return null
  },
}))

const stores: Store[] = []
const cleanups: (() => void)[] = []

beforeEach(() => {
  state.props = undefined
  state.effects = []
})

afterEach(() => {
  for (const end of cleanups.splice(0)) end()
  for (const store of stores.splice(0)) store.close()
})

async function until(what: string, so: () => boolean) {
  const began = Date.now()
  while (!so()) {
    if (Date.now() - began > 4_000) throw new Error(`waited too long for: ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}

const around: AroundAScreen = {
  entry: 'test',
  instead: false,
  takeKeys: () => () => undefined,
  isBuilt: () => true,
  team: 'TST',
}

function draw(store: Store) {
  state.effects = []
  renderToStaticMarkup(
    <StoreProvider store={store} starting={() => null}>
      <Around value={around}>
        <WaitingOnYou />
      </Around>
    </StoreProvider>,
  )
  for (const effect of state.effects) {
    const end = effect()
    if (end) cleanups.push(end)
  }
}

test('Waiting on you looks up an older finished issue so its link, title and team-only note stay true', async () => {
  const old = { ...row('TST-1'), title: 'Dye the wool', project: null, finished_at: Date.now() - 15 * 24 * 60 * 60_000 }
  const server = new Listed([old])
  const ask: AskView = {
    id: 1, issue: 'TST-1', crew: 'agent-a', question: 'Blue or green?', choices: [], pick: null,
    reason: null, meanwhile: null, asked_at: 1, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false,
  }
  const hidden = { ...ask, id: 2, issue: 'TST-2' }
  const relayed = { ...ask, id: 3, answer: 'Blue', answered_at: 2, reported_by: 'agent-a' }
  server.answers['ask_list'] = () => [ask, hidden]
  server.answers['waiting'] = () => ({ asks: [ask, relayed, { ...ask, id: 4, answer: 'Green', answered_at: Date.now() }, { ...ask, id: 5, issue: null, crew: null, answer: 'Closed', answered_at: Date.now() }], checks: [] })
  server.answers['snoozed'] = () => [['TST-2', null]]
  server.answers['waiting_on_you'] = () => ({ waiting: 1, teams: [], waits_for_me: null, held_agents: 0 })
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  stores.push(store)
  store.start()
  await until('the store', () => store.standing().is === 'here')
  expect(store.row('TST-1')).toBeUndefined()

  draw(store)
  await until('ask_list', () => store.answered('ask_list').answer !== undefined)
  draw(store)
  await until('older row', () => {
    draw(store)
    return state.props?.about('TST-1') !== undefined
  })

  expect(state.props?.asks.map(({ id }) => id)).toEqual([1, 3, 4, 5])
  expect(state.props?.about('TST-1')).toEqual({
    title: 'Dye the wool',
    hasProject: false,
    href: '/issue/TST-1',
  })
})

test('Waiting on you fetches picture thumbnails for the open check, skips SVGs, big or mismatched versions, and revokes object URLs', async () => {
  const waiting = { ...row('TST-2'), status: 13, status_kind: 'needs_check', flags: ['needs_your_check' as const] }
  const photo = { id: 10, name: 'screen.png', version: 2, newest: 2, outside: false }
  const svg = { id: 11, name: 'diagram.svg', version: 1, newest: 1, outside: false }
  const big = { id: 12, name: 'huge.png', version: 1, newest: 1, outside: false }
  const stale = { id: 13, name: 'old.png', version: 1, newest: 2, outside: false }
  const check: IssueView = {
    status_outside: false, project_outside: false, labels_outside: [], creator_is_person: true,
    id: 'TST-2', team: 'TST', title: 'Show thumbnails', description: '', status: 'Needs a check', status_kind: 'needs_check',
    stuck: null, stuck_at: null, stuck_by: null, priority: 2, estimate: null, type: null, area: null, project: 1, parent: null,
    labels: [], owners: [], blocked_by: [], needs_owner: false, touches: [], starts_on: null, began_at: null, due_on: null, claim: null,
    own_proof_level: null, proof_level: 'owner', owner_accepts: true,
    who_checks: { who: 'owner', from: 'team', set_for: 'the team TST' }, waiting_check_by: null,
    outside: false, waiting: true, created_by: 'owner', created_at: 1, status_since: 1, updated_at: 2, finished_at: null, named_in: [], named_in_total: 0, related_by_name: 0, branch_name: 'tst-2',
    done_means: [
      { id: 1, text: 'Picture works', met_at: 2, by: 'agent-a', proof: null, attachment: photo, gone_file: null },
      { id: 2, text: 'SVG stays icon', met_at: 2, by: 'agent-a', proof: null, attachment: svg, gone_file: null },
      { id: 3, text: 'Big stays icon', met_at: 2, by: 'agent-a', proof: null, attachment: big, gone_file: null },
      { id: 4, text: 'Missing version stays icon', met_at: 2, by: 'agent-a', proof: null, attachment: stale, gone_file: null },
    ],
    attachments: [
      { id: 10, name: 'screen.png', outside: false, versions: [{ version: 2, sha: 'sha-png-2', size: 12, author: 'agent-a', author_is_person: false, at: 2 }] },
      { id: 11, name: 'diagram.svg', outside: false, versions: [{ version: 1, sha: 'sha-svg-1', size: 12, author: 'agent-a', author_is_person: false, at: 2 }] },
      { id: 12, name: 'huge.png', outside: false, versions: [{ version: 1, sha: 'sha-huge-1', size: 20 * 1024 * 1024 + 1, author: 'agent-a', author_is_person: false, at: 2 }] },
      { id: 13, name: 'old.png', outside: false, versions: [{ version: 2, sha: 'sha-old-2', size: 12, author: 'agent-a', author_is_person: false, at: 2 }] },
    ],
    comments: [], asks: [], handoffs: [], links: [], pulls: [],
  }
  const server = new Listed([waiting])
  server.answers['ask_list'] = () => []
  server.answers['waiting'] = () => ({ asks: [], checks: [check] })
  server.answers['snoozed'] = () => []
  server.answers['waiting_on_you'] = () => ({ waiting: 1, teams: [], waits_for_me: null, held_agents: 0 })
  server.answers['view'] = () => check
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  stores.push(store)
  const fetchFile = vi.spyOn(store, 'fetchFile').mockResolvedValue({ blob: new Blob(['png']), size: 3, isWhole: true })
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-png')
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  try {
    store.start()
    await until('the store', () => store.standing().is === 'here')
    draw(store)
    await until('check loaded', () => {
      draw(store)
      return (state.props?.checks.length ?? 0) === 1
    })
    await until('thumbnail fetched', () => createUrl.mock.calls.length === 1)
    expect(state.props?.fileHref(stale)).toBe('/issue/TST-2/file/13?version=1')
    expect(fetchFile).toHaveBeenCalledTimes(1)
    expect(fetchFile).toHaveBeenCalledWith('sha-png-2', expect.objectContaining({ until: expect.any(AbortSignal) as unknown }))
    for (const end of cleanups.splice(0)) end()
    expect(revokeUrl).toHaveBeenCalledWith('blob:test-png')
  } finally {
    createUrl.mockRestore()
    revokeUrl.mockRestore()
  }
})
