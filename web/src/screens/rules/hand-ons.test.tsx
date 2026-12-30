import { isValidElement, useState, type EffectCallback, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { Draft } from '../../parts/drafts.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Kept } from '../team/kept.ts'
import { MoreOptions, TeamStep } from '../team/step.tsx'
import { NotYet } from '../team/written.tsx'

const layoutEffects: EffectCallback[] = []
const layoutCleanups: (() => void)[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { layoutEffects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

vi.mock('../panes/sending.tsx', () => ({
  useSendingTold: () => ({
    send: () => undefined,
    stateOf: (key: string) => (key === 'hand on' ? { isSending: false, problem: 'Somebody changed this meanwhile.' } : { isSending: false }),
  }),
}))

interface ToastCall {
  text: string
  note?: string
  wrong?: boolean
  onlyWayBack?: boolean
  action?: { name: string; onPress: () => void }
}
const toasts: ToastCall[] = []
vi.mock('../../parts/toast.tsx', () => ({
  toast: (message: ToastCall) => {
    toasts.push(message)
    return () => undefined
  },
}))

const { Rules } = await import('./rules.tsx')

const [team] = known.teams
if (!team) throw new Error('The made-up things have no team.')

function flushLayout() {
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

test('throwing away a refused hand-on draft uses the shared undoable disposal and keeps newer input on undo', () => {
  toasts.length = 0
  layoutEffects.length = 0
  layoutCleanups.length = 0
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)

  let drafts: Record<string, Draft> = { 'hand on': { from: '3', text: '10' } }
  let kept: Kept | undefined
  let undoFirst: (() => void) | undefined
  let undoSecond: (() => void) | undefined

  const write = (_about: string, name: string, text: string | null, shown = '') => {
    drafts = text === null
      ? Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name))
      : { ...drafts, [name]: { from: drafts[name]?.from ?? shown, text } }
  }

  let finished = false
  function Harness() {
    const [step, setStep] = useState(0)
    const rulesTree = Rules({
      team: team as TeamView,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: [],
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: () => Promise.resolve(1),
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 7,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({
        drafts,
        write: (name, text) => { write('', name, text) },
        putAway: () => undefined,
        throwAway: (name) => { write('', name, null) },
      }),
      write,
    })
    flushLayout()

    const stepEl = findElement<{ kept?: Kept }>(rulesTree, (el) => el.type === TeamStep)
    kept = stepEl?.props.kept
    const more = findElement<{ children?: ReactElement<Record<string, unknown>> }>(rulesTree, (el) => el.type === MoreOptions)
    const handOns = more?.props.children
    let dropHandOn: (() => void) | undefined
    if (handOns && typeof handOns.type === 'function') {
      const handOnsTree = (handOns.type as (props: Record<string, unknown>) => ReactNode)(handOns.props)
      const notYet = findElement<{ onDrop?: () => void }>(handOnsTree, (el) => el.type === NotYet)
      dropHandOn = notYet?.props.onDrop
    }

    if (step === 0) {
      if (!dropHandOn) throw new Error('NotYet.onDrop did not render.')
      // Hand-on draft belongs to `kept` for undo, and is never reported as a gone rule.
      expect(kept?.gone('hand on')).toBeNull()
      // Press "Throw mine away" -> removes draft and offers Undo that.
      dropHandOn()
      expect(drafts['hand on']).toBeUndefined()
      expect(toasts).toHaveLength(1)
      expect(toasts[0]?.text).toBe('Your words were thrown away')
      expect(toasts[0]?.onlyWayBack).toBe(true)
      expect(toasts[0]?.action?.name).toBe('Undo that')
      undoFirst = toasts[0]?.action?.onPress
      setStep(1)
    } else if (step === 1 && undoFirst) {
      const press = undoFirst
      undoFirst = undefined
      // After re-rendering without the draft, pressing Undo restores text and from.
      press()
      expect(drafts['hand on']).toEqual({ from: '3', text: '10' })
      setStep(2)
    } else if (step === 2) {
      if (!dropHandOn) throw new Error('NotYet.onDrop did not render after undo.')
      // Throw away again, then type a newer number before pressing Undo on the next render.
      toasts.length = 0
      dropHandOn()
      expect(drafts['hand on']).toBeUndefined()
      undoSecond = toasts[0]?.action?.onPress
      drafts = { 'hand on': { from: '7', text: '12' } }
      setStep(3)
    } else if (step === 3 && undoSecond) {
      const press = undoSecond
      undoSecond = undefined
      press()
      expect(drafts['hand on']).toEqual({ from: '7', text: '12' })
      expect(toasts.at(-1)?.text).toBe('Your earlier words didn’t come back.')
      finished = true
    }
    return null
  }

  try {
    renderToStaticMarkup(<Harness />)
  } finally {
    for (const stop of layoutCleanups.splice(0)) stop()
    vi.unstubAllGlobals()
  }
  expect(finished).toBe(true)
})
