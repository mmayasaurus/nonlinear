import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { AskView } from '../../wire/AskView.ts'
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
  server.answers['ask_list'] = () => [ask]
  server.answers['waiting_on_you'] = () => ({ waiting: 1, waits_for_me: null, held_agents: 0 })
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

  expect(state.props?.about('TST-1')).toEqual({
    title: 'Dye the wool',
    hasProject: false,
    href: '/issue/TST-1',
  })
})
