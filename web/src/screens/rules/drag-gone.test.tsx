import { isValidElement, useState, type EffectCallback, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DragAndDropOptions } from 'react-aria-components/useDragAndDrop'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { TeamStep } from '../team/step.tsx'
import type { RuleView } from './made-of.ts'

const effects: EffectCallback[] = []
const layoutEffects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useLayoutEffect: (start: EffectCallback) => { layoutEffects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

let latestOptions: DragAndDropOptions | undefined
let virtualDragging = false
vi.mock('react-aria-components/useDragAndDrop', () => ({
  useDragAndDrop: (options: DragAndDropOptions) => {
    latestOptions = options
    return {
      dragAndDropHooks: {
        isVirtualDragging: () => virtualDragging,
      },
    }
  },
}))

const { Rules } = await import('./rules.tsx')

const [team] = known.teams
if (!team) throw new Error('The made-up things have no team.')

const sampleRules: RuleView[] = [
  { id: 1, name: 'Chores go straight on', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 2, name: 'Database work', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 3, name: 'Website things', only_if: [], then: [{ leave_triage: { to: 'To do' } }], on: true, times: 0, switched_off: null },
  { id: 4, name: 'Texts can wait', only_if: [], then: [{ leave_triage: { to: 'Backlog' } }], on: true, times: 0, switched_off: null },
]

afterEach(() => {
  vi.unstubAllGlobals()
  effects.length = 0
  layoutEffects.length = 0
  latestOptions = undefined
  virtualDragging = false
})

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

function runVanish(initial: readonly RuleView[], dragId: number, after: readonly RuleView[]) {
  const escapes: { key: string; bubbles: boolean; cancelable: boolean }[] = []
  const focused: string[] = []
  let said = ''

  class FakeKeyboardEvent {
    type: string
    key: string
    bubbles: boolean
    cancelable: boolean
    constructor(type: string, init: { key?: string; bubbles?: boolean; cancelable?: boolean } = {}) {
      this.type = type
      this.key = init.key ?? ''
      this.bubbles = init.bubbles ?? false
      this.cancelable = init.cancelable ?? false
    }
  }
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  vi.stubGlobal('KeyboardEvent', FakeKeyboardEvent)
  vi.stubGlobal('document', {
    activeElement: null,
    dispatchEvent: (event: FakeKeyboardEvent) => {
      if (event.type === 'keydown' && event.key === 'Escape') {
        escapes.push({ key: event.key, bubbles: event.bubbles, cancelable: event.cancelable })
        // Simulates React Aria's DragManager canceling virtual drag on Escape and firing the real onDragEnd.
        if (virtualDragging) {
          virtualDragging = false
          latestOptions?.onDragEnd?.({ type: 'dragend', x: 0, y: 0, keys: new Set([dragId]), dropOperation: 'cancel', isInternal: false })
        }
      }
      return true
    },
  })

  const fakeBox = Object.assign(new EventTarget(), {
    contains: () => false,
    querySelector: (selector: string) => {
      if (selector === '.rules-add') return { focus: () => { focused.push('.rules-add') } }
      const match = /^\[data-rule="(\d+)"\]$/.exec(selector)
      if (!match) return null
      const id = Number(match[1])
      if (!after.some((one) => one.id === id)) return null
      return {
        closest: (parent: string) => (parent === '[role="row"]' ? { focus: () => { focused.push(`row-${String(id)}`) } } : null),
      }
    },
  })

  let stage = 0
  function Harness() {
    const [rules, setRules] = useState<readonly RuleView[]>(initial)
    const tree = Rules({
      team: team as TeamView,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(5),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })

    // Attach our fake DOM box to the `.rules-box` ref so focus recovery can locate neighbor rows.
    const boxEl = findElement<{ className?: string; ref?: { current: unknown } }>(tree, (el) => el.props.className === 'rules-box')
    if (boxEl?.props.ref) boxEl.props.ref.current = fakeBox

    const stepEl = findElement<{ said?: string }>(tree, (el) => el.type === TeamStep)
    said = stepEl?.props.said ?? ''

    for (const start of layoutEffects.splice(0)) start()
    for (const start of effects.splice(0)) start()

    if (stage === 0) {
      stage = 1
      virtualDragging = true
      latestOptions?.onDragStart?.({ type: 'dragstart', x: 0, y: 0, keys: new Set([dragId]) })
      setRules(after)
    } else if (stage === 1) {
      stage = 2
      // React Aria's useDrag cleanup fires onDragEnd while isVirtualDragging() is still true.
      latestOptions?.onDragEnd?.({ type: 'dragend', x: 0, y: 0, keys: new Set([dragId]), dropOperation: 'cancel', isInternal: false })
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  return { escapes, focused, said }
}

test('when the rule held by the keyboard disappears, virtual drag ends at once, focus goes to a neighbor, and VoiceOver hears why', () => {
  // Middle rule disappears -> focuses the next rule (id 3).
  const middle = runVanish(sampleRules, 2, sampleRules.filter((one) => one.id !== 2))
  expect(middle.escapes).toEqual([{ key: 'Escape', bubbles: true, cancelable: true }])
  expect(middle.said).toBe('The rule “Database work” isn’t there any more, so nothing was moved.')
  expect(middle.focused).toEqual(['row-3'])

  // Last rule disappears -> focuses the rule before it (id 3).
  const last = runVanish(sampleRules, 4, sampleRules.filter((one) => one.id !== 4))
  expect(last.escapes).toEqual([{ key: 'Escape', bubbles: true, cancelable: true }])
  expect(last.said).toBe('The rule “Texts can wait” isn’t there any more, so nothing was moved.')
  expect(last.focused).toEqual(['row-3'])

  // Only rule disappears -> focuses the "Add a rule" button.
  const only = runVanish(sampleRules.slice(1, 2), 2, [])
  expect(only.escapes).toEqual([{ key: 'Escape', bubbles: true, cancelable: true }])
  expect(only.said).toBe('The rule “Database work” isn’t there any more, so nothing was moved.')
  expect(only.focused).toEqual(['.rules-add'])
})

test('canceling a keyboard move while the rule is still there neither dispatches Escape nor steals focus', () => {
  const escapes: unknown[] = []
  const focused: string[] = []
  let said = ''

  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  vi.stubGlobal('document', { activeElement: null, dispatchEvent: (event: unknown) => { escapes.push(event); return true } })
  const fakeBox = Object.assign(new EventTarget(), { contains: () => false, querySelector: () => ({ focus: () => { focused.push('stolen') } }) })

  let stage = 0
  function Harness() {
    const tree = Rules({
      team: team as TeamView,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: sampleRules,
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(5),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      write: () => undefined,
    })
    const boxEl = findElement<{ className?: string; ref?: { current: unknown } }>(tree, (el) => el.props.className === 'rules-box')
    if (boxEl?.props.ref) boxEl.props.ref.current = fakeBox
    const stepEl = findElement<{ said?: string }>(tree, (el) => el.type === TeamStep)
    said = stepEl?.props.said ?? ''
    for (const start of layoutEffects.splice(0)) start()
    for (const start of effects.splice(0)) start()

    if (stage === 0) {
      stage = 1
      latestOptions?.onDragStart?.({ type: 'dragstart', x: 0, y: 0, keys: new Set([2]) })
      latestOptions?.onDragEnd?.({ type: 'dragend', x: 0, y: 0, keys: new Set([2]), dropOperation: 'cancel', isInternal: false })
    }
    return null
  }
  renderToStaticMarkup(<Harness />)
  expect(escapes).toEqual([])
  expect(focused).toEqual([])
  expect(said).toBe('')
})
