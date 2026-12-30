import { isValidElement, useState, type EffectCallback, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { Draft } from '../../parts/drafts.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { MoreOptions } from '../team/step.tsx'
import { textOf, wordsOf } from './draft.ts'
import type { RuleView } from './made-of.ts'

const layoutEffects: EffectCallback[] = []
const layoutCleanups: (() => void)[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { layoutEffects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

const toasts: unknown[] = []
vi.mock('../../parts/toast.tsx', () => ({
  toast: (message: unknown) => {
    toasts.push(message)
    return () => undefined
  },
}))

const { RuleForm } = await import('./rule-form.tsx')
const { Rules } = await import('./rules.tsx')

const [firstTeam] = known.teams
if (!firstTeam) throw new Error('The made-up things have no team.')
const team: TeamView = firstTeam

const sampleRules: RuleView[] = [
  { id: 1, name: 'Chores go straight on', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 2, name: 'Database work', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
]

function flush() {
  for (const stop of layoutCleanups.splice(0)) stop()
  for (const start of layoutEffects.splice(0)) {
    const stop = start()
    if (typeof stop === 'function') layoutCleanups.push(stop)
  }
}

function findElement<P>(node: ReactNode, match: (element: ReactElement<P>) => boolean): ReactElement<P> | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findElement(child, match)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<P & { children?: ReactNode }>(node)) return undefined
  if (match(node as ReactElement<P>)) return node as ReactElement<P>
  return findElement(node.props.children, match)
}

function findRuleProps(tree: ReactNode, id: number): { onTurn: (on: boolean) => void; onChange: () => void } {
  const grid = findElement<{ children?: (rule: RuleView) => ReactNode; items?: readonly RuleView[] }>(
    tree,
    (el) => Array.isArray(el.props.items) && typeof el.props.children === 'function',
  )
  const item = grid?.props.items?.find((one) => one.id === id)
  if (!grid?.props.children || !item) throw new Error(`Rule ${String(id)} not found in GridList.`)
  const row = grid.props.children(item)
  const ruleEl = findElement<{ rule?: RuleView; onTurn?: (on: boolean) => void; onChange?: () => void }>(
    row,
    (el) => el.props.rule?.id === id && typeof el.props.onTurn === 'function',
  )
  if (!ruleEl?.props.onTurn || !ruleEl.props.onChange) throw new Error(`Rule ${String(id)} element not found.`)
  return { onTurn: ruleEl.props.onTurn, onChange: ruleEl.props.onChange }
}

afterEach(() => {
  for (const stop of layoutCleanups.splice(0)) stop()
  layoutEffects.length = 0
  toasts.length = 0
  vi.unstubAllGlobals()
})

function runTurn(removeAfter: boolean) {
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let stage = 0

  function Harness() {
    const [rules, setRules] = useState<readonly RuleView[]>(sampleRules)
    const tree = Rules({
      team,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(1),
      onTurn: () => new Promise<void>((_yes, no) => { refuse = no }),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    flush()
    if (stage === 0) {
      stage = 1
      findRuleProps(tree, 2).onTurn(false)
      if (removeAfter) setRules(sampleRules.filter((one) => one.id !== 2))
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  return async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (!refuse) throw new Error('onTurn was not called.')
    refuse(new Error('Refused.'))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

test('a refusal to toggle a rule shows a toast when that rule disappears before the answer comes', async () => {
  const refuse = runTurn(true)
  await refuse()
  expect(toasts).toEqual([{ text: '“Database work” wasn’t turned off.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to toggle a rule shows no duplicate toast while that rule is still in the list', async () => {
  const refuse = runTurn(false)
  await refuse()
  expect(toasts).toEqual([])
})

test('a refusal to save an open rule shows a toast when that rule disappears while the dialog stays open', async () => {
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let stage = 0
  const [, rule] = sampleRules
  if (!rule) throw new Error('Missing sample rule.')
  const edited = textOf({ ...wordsOf(rule), name: 'Mine' })
  const drafts: Record<string, Draft> = { '2': { from: textOf(wordsOf(rule)), text: edited } }

  function Harness() {
    const [rules, setRules] = useState<readonly RuleView[]>(sampleRules)
    const tree = Rules({
      team,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => new Promise<number>((_yes, no) => { refuse = no }),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    flush()
    if (stage === 0) {
      stage = 1
      findRuleProps(tree, 2).onChange()
    } else if (stage === 1) {
      stage = 2
      const form = findElement<{ onSave?: () => void }>(tree, (el) => el.type === RuleForm)
      if (!form?.props.onSave) throw new Error('RuleForm.onSave not found.')
      form.props.onSave()
      setRules(sampleRules.filter((one) => one.id !== 2))
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (!refuse) throw new Error('onSave was not called.')
  refuse(new Error('This rule isn’t there any more.'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(toasts).toEqual([{ text: 'Your change of “Mine” wasn’t saved.', note: 'This rule isn’t there any more.', wrong: true, stays: true }])
})

test('a refusal to change hand-ons shows a toast if its draft disappears before the answer comes', async () => {
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let stage = 0

  function Harness() {
    const [drafts, setDrafts] = useState<Record<string, Draft>>({ 'hand on': { from: '3', text: '10' } })
    const tree = Rules({
      team,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: sampleRules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(1),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => new Promise<void>((_yes, no) => { refuse = no }),
      useDrafts: () => ({ drafts, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    const more = findElement<{ children?: ReactElement<Record<string, unknown>> }>(tree, (el) => el.type === MoreOptions)
    const handOns = more?.props.children
    let onKeyDown: ((event: { key: string }) => void) | undefined
    if (handOns && typeof handOns.type === 'function') {
      const handOnsTree = (handOns.type as (props: Record<string, unknown>) => ReactNode)(handOns.props)
      const boxEl = findElement<{ onKeyDown?: (event: { key: string }) => void }>(handOnsTree, (el) => typeof el.props.onKeyDown === 'function')
      onKeyDown = boxEl?.props.onKeyDown
    }
    flush()
    if (stage === 0) {
      stage = 1
      if (!onKeyDown) throw new Error('HandOns.onKeyDown not found.')
      onKeyDown({ key: 'Enter' })
      setDrafts({})
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (!refuse) throw new Error('onHandOns was not called.')
  refuse(new Error('Refused.'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(toasts).toEqual([{ text: 'How often an issue may be handed on wasn’t changed.', note: 'Refused.', wrong: true, stays: true }])
})

test('a second hand-on save waits for the first and rebases onto 3 if the first is refused', async () => {
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  const asked: { count: number; from: number; yes: () => void; no: () => void }[] = []
  const putAwayCalls: [string, string][] = []
  let stage = 0

  function Harness() {
    const [drafts, setDrafts] = useState<Record<string, Draft>>({ 'hand on': { from: '3', text: '4' } })
    const tree = Rules({
      team,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: sampleRules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(1),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: (count, from) => new Promise<void>((yes, no) => {
        asked.push({ count, from, yes, no: () => { no(new Error('Refused.')) } })
      }),
      useDrafts: () => ({
        drafts,
        write: () => undefined,
        putAway: (name, text) => { putAwayCalls.push([name, text]) },
        throwAway: () => undefined,
      }),
      write: () => undefined,
    })
    const more = findElement<{ children?: ReactElement<Record<string, unknown>> }>(tree, (el) => el.type === MoreOptions)
    const handOns = more?.props.children
    let onKeyDown: ((event: { key: string }) => void) | undefined
    if (handOns && typeof handOns.type === 'function') {
      const handOnsTree = (handOns.type as (props: Record<string, unknown>) => ReactNode)(handOns.props)
      const boxEl = findElement<{ onKeyDown?: (event: { key: string }) => void }>(handOnsTree, (el) => typeof el.props.onKeyDown === 'function')
      onKeyDown = boxEl?.props.onKeyDown
    }
    flush()
    if (stage === 0) {
      stage = 1
      if (!onKeyDown) throw new Error('HandOns.onKeyDown not found.')
      onKeyDown({ key: 'Enter' })
      setDrafts({ 'hand on': { from: '3', text: '5' } })
    } else if (stage === 1) {
      stage = 2
      if (!onKeyDown) throw new Error('HandOns.onKeyDown not found.')
      onKeyDown({ key: 'Enter' })
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  // The second save must wait for the first instead of sending immediately with unconfirmed `from: 4`.
  expect(asked.map(({ count, from }) => ({ count, from }))).toEqual([{ count: 4, from: 3 }])
  asked[0]?.no()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))
  // After the first save is refused, the second starts from 3, not 4.
  expect(asked.map(({ count, from }) => ({ count, from }))).toEqual([{ count: 4, from: 3 }, { count: 5, from: 3 }])
  asked[1]?.yes()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(putAwayCalls).toEqual([['hand on', '5']])
})
