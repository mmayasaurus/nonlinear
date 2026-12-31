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
  created_at: 1, description: '', estimate: null, created_by: 'agent-a', creator_is_person: false, done_means: [], found_at: null, away: null, suggestions, links: [],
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
      const pressUse = findPress(tree, 'Take it, Label Database')
      if (!pressUse) throw new Error('Take it button not found.')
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

test('a grouped-label suggestion names its group everywhere, including when another label came meanwhile', async () => {
  const groupedSuggestion: Suggestion = {
    id: 'label-1',
    field: 'labels',
    to: 1,
    by: null,
    why: { similar: { of: 5, have: 4, ids: ['TST-21'] } },
  }
  const baseProps = (issue: InTriage, seen: ReturnType<typeof useSeen>, onSettle: () => Promise<void>) => ({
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
    onSettle,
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
    hrefOf: (id: string) => `#${id}`,
    known,
    seen,
  })

  // 1. Rendered text and button labels include the group name, and a refusal toast does too.
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
  let refuse: ((why: Error) => void) | undefined
  let stage = 0
  let firstTree: ReactNode = null
  function RefusalHarness() {
    const [suggestions, setSuggestions] = useState<readonly Suggestion[]>([groupedSuggestion])
    const issue = issueWith(suggestions)
    const seen = useSeen(issue)
    const tree = Suggestions(baseProps(issue, seen, () => new Promise<void>((_yes, no) => { refuse = no })))
    flush()
    if (stage === 0) {
      stage = 1
      firstTree = tree
      const pressUse = findPress(tree, 'Take it, Label Kind › Bug')
      if (!pressUse) throw new Error('Take it button for Kind › Bug not found.')
      pressUse()
      setSuggestions([])
    }
    return null
  }
  renderToStaticMarkup(<RefusalHarness />)
  const firstMarkup = renderToStaticMarkup(<>{firstTree}</>)
  expect(firstMarkup).toContain('Kind › Bug')
  expect(firstMarkup).toContain('aria-label="Label Kind › Bug"')
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (!refuse) throw new Error('onSettle was not called.')
  refuse(new Error('Refused.'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(toasts).toEqual([{ text: 'Label Kind › Bug wasn’t set on TST-53.', note: 'Refused.', wrong: true, stays: true }])

  // 2. When another grouped label was added meanwhile, the warning names both with their groups.
  effects.length = 0
  cleanups.length = 0
  let warnedTree: ReactNode = null
  let warnStage = 0
  function WarnHarness() {
    const [labels, setLabels] = useState<number[]>([])
    const issue = { ...issueWith([groupedSuggestion]), labels }
    const seen = useSeen(issue)
    const tree = Suggestions(baseProps(issue, seen, () => Promise.resolve()))
    flush()
    if (warnStage === 0) {
      warnStage = 1
      setLabels([2])
    } else if (warnStage === 1) {
      warnStage = 2
      const pressUse = findPress(tree, 'Take it, Label Kind › Bug')
      if (!pressUse) throw new Error('Take it button for Kind › Bug not found.')
      pressUse()
    } else {
      warnedTree = tree
    }
    return null
  }
  renderToStaticMarkup(<WarnHarness />)
  expect(renderToStaticMarkup(<>{warnedTree}</>)).toContain('Label is Kind › Idea now. Press “Take it” again to add Kind › Bug.')
})
