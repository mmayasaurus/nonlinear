import { isValidElement, useState, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { InTriage, Suggestion } from './made-of.ts'
import { useSeen } from './seen.ts'

const effects: EffectCallback[] = []
const cleanups: (() => void)[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { effects.push(start) },
}))

const toasts: unknown[] = []
vi.mock('../../parts/toast.tsx', () => ({
  toast: (message: unknown) => {
    toasts.push(message)
    return () => undefined
  },
}))

const { Suggestions } = await import('./suggestions.tsx')

const [team] = known.teams
if (!team) throw new Error('The made-up things have no team.')

const labelSuggestion: Suggestion = {
  id: 'label-4',
  field: 'labels',
  to: 4,
  by: null,
  why: { similar: { of: 5, have: 4, ids: ['TST-21'] } },
}
const prioritySuggestion: Suggestion = {
  id: 'said-7',
  field: 'priority',
  to: 2,
  by: 'agent-b',
  why: { said: 'High priority.' },
}

const issueWith = (suggestions: readonly Suggestion[]): InTriage => ({
  id: 'TST-53', title: 'Something', type: null, project: null, labels: [], priority: 0, owners: [], outside: false,
  created_at: 1, description: '', estimate: null, created_by: 'agent-a', done_means: [], found_at: null, away: null, suggestions, links: [],
})

function findPress(node: ReactNode, label: string): (() => void) | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findPress(child, label)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ label?: string; onPress?: () => void; children?: ReactNode }>(node)) return undefined
  if (node.props.label === label && typeof node.props.onPress === 'function') return node.props.onPress
  return findPress(node.props.children, label)
}

function flush() {
  for (const stop of cleanups.splice(0)) stop()
  for (const start of effects.splice(0)) {
    const stop = start()
    if (typeof stop === 'function') cleanups.push(stop)
  }
}

function runSettle(steps: readonly (readonly Suggestion[])[]) {
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
  let refuse: ((why: Error) => void) | undefined
  let stage = 0

  function Harness() {
    const [suggestions, setSuggestions] = useState<readonly Suggestion[]>(steps[0] ?? [])
    const issue = issueWith(suggestions)
    const seen = useSeen(issue)
    const tree = Suggestions({
      issue,
      team: team as TeamView,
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
      onSettle: () => new Promise<void>((_yes, no) => { refuse = no }),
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
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
      waiting: [issue],
      sent: {},
      row: () => undefined,
      hrefOf: (id) => `#${id}`,
      known,
      seen,
    })
    flush()
    if (stage === 0) {
      stage = 1
      const pressUse = findPress(tree, 'Use it, Label Database')
      if (!pressUse) throw new Error('Use it button not found.')
      pressUse()
    }
    const next = steps[stage]
    if (next !== undefined) {
      stage++
      setSuggestions(next)
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  return {
    refuse: async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (!refuse) throw new Error('onSettle was not called.')
      refuse(new Error('Refused.'))
      await new Promise((resolve) => setTimeout(resolve, 0))
    },
  }
}

test('a refusal to settle a suggestion shows a toast when that suggestion disappears while another remains', async () => {
  const { refuse } = runSettle([[labelSuggestion, prioritySuggestion], [prioritySuggestion]])
  await refuse()
  expect(toasts).toEqual([{ text: 'Label Database wasn’t set on TST-53.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to settle the last suggestion shows a toast when all suggestions disappear', async () => {
  const { refuse } = runSettle([[labelSuggestion], []])
  await refuse()
  expect(toasts).toEqual([{ text: 'Label Database wasn’t set on TST-53.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to settle a suggestion shows a toast if it disappeared and came back while pending', async () => {
  const { refuse } = runSettle([[labelSuggestion], [], [labelSuggestion]])
  await refuse()
  expect(toasts).toEqual([{ text: 'Label Database wasn’t set on TST-53.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to settle a suggestion shows no duplicate toast while that suggestion stays displayed', async () => {
  const { refuse } = runSettle([[labelSuggestion, prioritySuggestion]])
  await refuse()
  expect(toasts).toEqual([])
})
