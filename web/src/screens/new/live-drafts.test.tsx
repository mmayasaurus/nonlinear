import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { StoreProvider } from '../../store/hooks.tsx'
import { fewBasics, Listed } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { NewProject as MadeProject } from '../../wire/NewProject.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { NewProject } from '../project/live.tsx'
import { Around, type AroundAScreen } from '../shell/around.ts'
import { LiveDrafts } from './live-drafts.tsx'
import type { DraftOnPage, DraftsPageProps } from './drafts-page.tsx'

// Drafts and NewProject together, with the real store: a project draft keeps its team across
// switching teams in the sidebar, and drafts whose destination can't show the words keep Copy it.

const state = vi.hoisted(() => ({
  location: '/drafts',
  draftsProps: undefined as DraftsPageProps | undefined,
  fields: new Map<string, { value: string; onChange: (text: string) => void }>(),
  buttons: new Map<string, { onPress?: () => void; isDisabled?: boolean }>(),
  dialogText: '',
}))

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))

vi.mock('../shell/router.tsx', () => ({
  useAddress: () => {
    const [path = '/', search = ''] = state.location.split('?')
    return { path, choices: search === '' ? '' : `?${search}`, entry: 'test', came: 'new' as const, step: 1 }
  },
  useGo: () => ({
    to: (address: string) => { state.location = address },
    back: () => { state.location = '/drafts' },
    forward: () => undefined,
    by: () => undefined,
  }),
  useWords: (name: string) => {
    const [, search = ''] = state.location.split('?')
    const value = new URLSearchParams(search).get(name) ?? ''
    return [value, (to: string) => {
      const [path = '/'] = state.location.split('?')
      const next = new URLSearchParams(search)
      if (to === '') next.delete(name)
      else next.set(name, to)
      const query = next.toString()
      state.location = query === '' ? path : `${path}?${query}`
    }] as const
  },
}))

vi.mock('./drafts-page.tsx', () => ({
  DraftsPage: (props: DraftsPageProps) => {
    state.draftsProps = props
    return null
  },
}))

vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
    <>
      {children}
      {actions}
    </>
  ),
}))

vi.mock('../../parts/field.tsx', () => ({
  Field: ({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) => {
    state.fields.set(label, { value, onChange })
    return null
  },
}))

vi.mock('../../parts/button.tsx', async (original) => ({
  ...await original<typeof import('../../parts/button.tsx')>(),
  Button: ({ children, onPress, isDisabled }: { children: ReactNode; onPress?: () => void; isDisabled?: boolean }) => {
    if (typeof children === 'string') state.buttons.set(children, { ...(onPress && { onPress }), ...(isDisabled !== undefined && { isDisabled }) })
    return null
  },
}))

const stores: Store[] = []

beforeEach(() => {
  state.location = '/drafts'
  state.draftsProps = undefined
  state.fields.clear()
  state.buttons.clear()
  state.dialogText = ''
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { pathname: '/drafts' } }))
})

afterEach(() => {
  for (const store of stores.splice(0)) store.close()
  vi.unstubAllGlobals()
})

const secondTeam: TeamView = {
  id: 2, prefix: 'WEB', name: 'Website', statuses: fewBasics.teams[0]?.statuses ?? [], related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [],
}

const allBuilt: AroundAScreen['isBuilt'] = (address, page) => {
  if (address === '/crew/:page?') return false
  if (address === '/team/:team/settings/:page?') return page === undefined || ['general', 'planning', 'issue-fields', 'templates', 'reviews', 'github', 'automations'].includes(page)
  if (address === '/project/:project/:page?') return page === undefined || ['issues', 'brain'].includes(page)
  return true
}

async function openStore(teams: readonly TeamView[], more: Partial<typeof fewBasics> = {}) {
  const made: MadeProject[] = []
  const server = new Listed([], { teams: [...teams], ...more })
  server.answers['add_project'] = (op) => {
    if (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'add_project' in op.owner) {
      const project = op.owner.add_project
      made.push(project)
      const id = made.length
      server.basics = {
        ...server.basics,
        projects: [...server.basics.projects, { id, ...project, state: project.state ?? 'planned', health: null, agreement: '', orchestrator: null, shown_name: null, labels: [] }],
      }
      return id
    }
    return 1
  }
  const store = new Store(server, { first: 5, longest: 10 })
  stores.push(store)
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  return { server, store, made }
}

const around = (team: string | undefined, isBuilt: AroundAScreen['isBuilt'] = allBuilt): AroundAScreen => ({
  entry: 'test', instead: false, takeKeys: () => () => undefined, isBuilt, team,
})

function draw(store: Store, team: string | undefined, screen: ReactNode, isBuilt = allBuilt) {
  state.fields.clear()
  state.buttons.clear()
  return renderToStaticMarkup(
    <StoreProvider store={store} starting={() => null}>
      <Around value={around(team, isBuilt)}>{screen}</Around>
    </StoreProvider>,
  )
}

test('two teams: begin a project in the first, cancel, switch to the second, Go on writing in Drafts makes it in the first team', async () => {
  const [first] = fewBasics.teams
  if (!first) throw new Error('Expected a first team.')
  const { server, store, made } = await openStore([first, secondTeam])
  const close = vi.fn()

  // Begin a project in TST, then cancel.
  state.location = '/projects/new'
  draw(store, 'TST', <NewProject words={{}} close={close} />)
  state.fields.get('Name')?.onChange('Night shift')
  state.fields.get('Description')?.onChange('In the morning I see what they did.')
  await vi.waitFor(() => { expect(server.drafts.size).toBe(2) })
  state.buttons.get('Cancel')?.onPress?.()
  expect(close).toHaveBeenCalledTimes(1)

  // Also have another project draft in WEB, so WEB's own draft doesn't get mixed up with TST's.
  server.changeDraft('draft.team-WEB.new project name', 'Day shift')
  await vi.waitFor(() => { expect(store.allDrafts()).toHaveLength(3) })

  // Choose the other team (WEB) in the sidebar, and open Drafts.
  state.location = '/drafts'
  draw(store, 'WEB', <LiveDrafts />)
  const projectDraft = state.draftsProps?.drafts.find((one) => one.words.includes('Night shift'))
  expect(projectDraft).toBeDefined()
  expect(projectDraft?.onOpen).toBeDefined()
  projectDraft?.onOpen?.()

  // Drafts opens the project form for TST even though WEB is selected in the sidebar.
  expect(state.location).toBe('/projects/new?team=TST')
  draw(store, 'WEB', <NewProject words={{}} close={close} />)
  expect(state.fields.get('Name')?.value).toBe('Night shift')
  expect(state.fields.get('Description')?.value).toBe('In the morning I see what they did.')

  // Add it: the project is created in TST (not WEB), TST's draft is cleared, and WEB's stays.
  state.buttons.get('Add Night shift')?.onPress?.()
  await vi.waitFor(() => { expect(made).toHaveLength(1) })
  expect(made[0]).toMatchObject({ team: 'TST', name: 'Night shift', goal: 'In the morning I see what they did.' })
  await vi.waitFor(() => { expect([...server.drafts.keys()]).toEqual(['draft.team-WEB.new project name']) })
})

test('opening /projects/new for a team that is gone never falls back to the sidebar team', async () => {
  const { store } = await openStore([secondTeam])
  state.location = '/projects/new?team=TST'
  const html = draw(store, 'WEB', <NewProject words={{}} close={vi.fn()} />)
  expect(state.fields.size).toBe(0)
  expect(html).toContain('There is no team called')
  expect(html).toContain('TST')
})

test('Drafts keeps Copy it whenever the destination screen or page cannot show the draft’s words', async () => {
  const [first] = fewBasics.teams
  if (!first) throw new Error('Expected a first team.')
  const { server, store } = await openStore([first], { prefs: { 'welcome.step': 'over' } })
  server.changeDraft('draft.team-OLD.new project name', 'Lost project')
  server.changeDraft('draft.welcome.team', 'Leftover team')
  server.changeDraft('draft.TST-1.handoff', 'What I tried')
  server.changeDraft('draft.TST-1.done_means', 'One line')
  server.changeDraft('draft.team-TST.new status name', 'Review')
  await vi.waitFor(() => { expect(store.allDrafts()).toHaveLength(5) })

  const byWords = (text: string): DraftOnPage | undefined => state.draftsProps?.drafts.find((one) => one.words === text)

  // With statuses page built, Review can open; the others cannot show their words so onOpen is undefined (Copy it stays).
  draw(store, 'TST', <LiveDrafts />)
  expect(byWords('Lost project')?.onOpen).toBeUndefined()
  expect(byWords('Lost project')?.gone).toBeDefined()
  expect(byWords('Leftover team')?.onOpen).toBeUndefined()
  expect(byWords('What I tried')?.onOpen).toBeUndefined()
  expect(byWords('One line')?.onOpen).toBeUndefined()
  expect(byWords('Review')?.onOpen).toBeDefined()

  // If the team settings screen exists without its statuses page, Copy it stays for Review too.
  draw(store, 'TST', <LiveDrafts />, (address, page) => address === '/team/:team/settings/:page?' && page === undefined)
  expect(byWords('Review')?.onOpen).toBeUndefined()

  // In a backup copy that is only looked into, Copy it stays for every draft.
  const backup = await openStore([first], { copy: { backup: { of: 1 } } })
  backup.server.changeDraft('draft.team-TST.new project name', 'Old project')
  await vi.waitFor(() => { expect(backup.store.allDrafts()).toHaveLength(1) })
  draw(backup.store, 'TST', <LiveDrafts />)
  expect(byWords('Old project')?.onOpen).toBeUndefined()
})
