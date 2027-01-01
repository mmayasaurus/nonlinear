import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { InTriage } from './made-of.ts'
import type { ShownProps } from './shown.tsx'
import { QUESTION } from './sort.ts'
import { TAKE, takingIn } from './taking.ts'
import { Triage } from './triage.tsx'

const pickers: { label: string; value: unknown; onChange: (picked: number) => void }[] = []
vi.mock('../../parts/picker.tsx', () => ({
  Picker: (props: { label: string; value: unknown; onChange: (picked: number) => void }) => {
    pickers.push(props)
    return null
  },
}))

const { Answers } = await import('./answers.tsx')

const [baseTeam] = known.teams
if (!baseTeam) throw new Error('The made-up things have no team.')

const issue: InTriage = {
  id: 'TST-53', title: 'Something', type: null, project: null, labels: [], priority: 0, owners: [], outside: false,
  created_at: 1, description: '', estimate: null, created_by: 'agent-a', creator_is_person: false, done_means: [], found_at: null, away: null, suggestions: [], links: [],
}

function propsFor(team: TeamView, drafts: Record<string, { from: string; text: string }> = {}) {
  const written: [string, string][] = []
  const thrown: string[] = []
  const props: ShownProps = {
    issue,
    team,
    today: '2026-12-16',
    refused: undefined,
    settings: { on: true, agents_wait: true, needs: [], sorted_by: null },
    isAsking: false,
    types: ['bug'],
    rulesHref: '#rules',
    returnTo: () => null,
    rests: () => false,
    off: undefined,
    found: [],
    onSearch: () => undefined,
    onAnswer: () => undefined,
    onSettle: () => Promise.resolve(),
    onRelate: () => Promise.resolve(),
    onEdit: () => undefined,
    onWait: () => Promise.resolve(),
    onSent: () => undefined,
    open: issue.id,
    onOpen: () => undefined,
    onJudge: () => Promise.resolve(),
    onPutAway: () => Promise.resolve(),
    onAskBack: () => Promise.resolve(),
    useKeys: () => undefined,
    useDrafts: () => ({
      drafts,
      write: (name, text) => { written.push([name, text]) },
      putAway: () => undefined,
      throwAway: (name) => { thrown.push(name) },
    }),
    useAllDrafts: () => [],
    write: () => undefined,
    waiting: [issue],
    sent: {},
    row: () => undefined,
    hrefOf: (id) => `#${id}`,
    known,
  }
  return { props, written, thrown }
}

test('a draft stays in sight after the last issue leaves a team with Triage turned off', () => {
  const { props } = propsFor(baseTeam)
  const drafts = [{ about: issue.id, name: QUESTION, from: '', text: 'Which one?' }]
  const page = renderToStaticMarkup(<Triage {...props} teams={[]} waiting={[]} useAllDrafts={() => drafts} onEdit={() => Promise.resolve()} />)
  expect(page).toContain('Which one?')
})

test('choosing a second todo status keeps that status in the draft instead of falling back to the first', () => {
  const team: TeamView = {
    ...baseTeam,
    statuses: [...baseTeam.statuses, { id: 10, name: 'Ready next', kind: 'todo', hidden: false }],
  }
  pickers.length = 0
  const { props, written, thrown } = propsFor(team)
  renderToStaticMarkup(<Answers {...props} />)
  const where = pickers.find(({ label }) => label === 'Destination')
  if (!where) throw new Error('The destination picker did not render.')
  where.onChange(10)
  expect(thrown).toEqual([])
  expect(written).toHaveLength(1)
  expect(written[0]?.[0]).toBe(TAKE)
  expect(takingIn(written[0]?.[1]).to).toBe('Ready next')

  // With that choice in the draft, the picker stays on it and "Take it" sends it.
  pickers.length = 0
  const sent: unknown[] = []
  let takePress: (() => void) | undefined
  const second = propsFor(team, { [TAKE]: { from: '', text: written[0]?.[1] ?? '' } })
  second.props.onAnswer = (answer) => { sent.push(answer) }
  second.props.useKeys = (_where, act) => {
    takePress = () => { act('take') }
  }
  renderToStaticMarkup(<Answers {...second.props} />)
  expect(pickers.find(({ label }) => label === 'Destination')?.value).toBe(10)
  takePress?.()
  expect(sent).toEqual([{ take: { to: 'Ready next' } }])
})

test('choosing the default status clears a previous status choice, also when only backlog statuses are shown', () => {
  const team: TeamView = {
    ...baseTeam,
    statuses: [
      { id: 2, name: 'Backlog', kind: 'backlog', hidden: false },
      { id: 11, name: 'Later', kind: 'backlog', hidden: false },
    ],
  }
  pickers.length = 0
  const first = propsFor(team)
  renderToStaticMarkup(<Answers {...first.props} />)
  pickers.find(({ label }) => label === 'Destination')?.onChange(11)
  expect(takingIn(first.written[0]?.[1]).to).toBe('Later')

  pickers.length = 0
  const second = propsFor(team, { [TAKE]: { from: '', text: JSON.stringify({ to: 'Later', given: {}, from: {} }) } })
  renderToStaticMarkup(<Answers {...second.props} />)
  pickers.find(({ label }) => label === 'Destination')?.onChange(2)
  expect(second.written).toEqual([])
  expect(second.thrown).toEqual([TAKE])
})
