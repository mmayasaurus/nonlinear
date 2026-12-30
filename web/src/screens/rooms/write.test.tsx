import type { DependencyList, EffectCallback, ReactElement, RefObject } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import type { Draft, Drafting } from '../../parts/drafts.ts'
import type { AgentNow } from './made-of.ts'

// Runs useLayoutEffect with React's dependency-comparison semantics for Marked across re-renders.
interface HookSlot {
  deps: DependencyList | undefined
  cleanup: (() => void) | undefined
}
let tracking = false
let slots: HookSlot[] = []
let slotIndex = 0
let boxRef: { current: HTMLDivElement | null } = { current: null }

function sameDeps(a: DependencyList | undefined, b: DependencyList | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  return a.every((one, i) => Object.is(one, b[i]))
}

vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>()
  return {
    ...actual,
    useRef<T>(initial: T) {
      if (tracking) return boxRef as unknown as RefObject<T>
      return actual.useRef(initial)
    },
    useLayoutEffect(effect: EffectCallback, deps?: DependencyList) {
      if (!tracking) return
      const i = slotIndex++
      const prev = slots[i]
      if (!prev || !sameDeps(prev.deps, deps)) {
        prev?.cleanup?.()
        const cleanup = effect()
        slots[i] = { deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined }
      }
    },
  }
})

let capturedIcon: ReactElement | undefined
vi.mock('../../parts/field.tsx', () => ({
  Field({ icon }: { icon?: ReactElement }) {
    capturedIcon = icon
    return null
  },
}))

const { Write, WORDS, NAMES } = await import('./write.tsx')
const { whoCanBeNamed, writeGiven } = await import('./naming.ts')

const agentA: AgentNow = {
  id: 1, name: 'agent-a', family: 'Claude', portrait: null, shift: { working: ['TST-14'] },
  stuck: null, waiting_on_you: false, checks: null, leads: null, finished_at: null, used_up: null,
}

function makeDrafts(text: string, names = ''): Drafting {
  const drafts: Record<string, Draft> = {}
  if (text !== '') drafts[WORDS] = { from: '', text }
  if (names !== '') drafts[NAMES] = { from: '', text: names }
  return {
    drafts,
    write: () => undefined,
    putAway: () => undefined,
    throwAway: () => undefined,
  }
}

const realResizeObserver = globalThis.ResizeObserver

afterEach(() => {
  for (const slot of slots) slot.cleanup?.()
  slots = []
  slotIndex = 0
  tracking = false
  capturedIcon = undefined
  boxRef = { current: null }
  globalThis.ResizeObserver = realResizeObserver
})

test('typing letters after a name does not recreate the scroll listener or ResizeObserver', () => {
  let observed = 0
  let disconnected = 0
  let addedScroll = 0
  let removedScroll = 0

  class FakeResizeObserver {
    observe() { observed++ }
    unobserve() { /* unused */ }
    disconnect() { disconnected++ }
  }
  globalThis.ResizeObserver = FakeResizeObserver

  const fakeField = {
    clientWidth: 320,
    clientHeight: 40,
    scrollTop: 12,
    addEventListener(type: string) { if (type === 'scroll') addedScroll++ },
    removeEventListener(type: string) { if (type === 'scroll') removedScroll++ },
  } as unknown as HTMLTextAreaElement

  const fakeUnder = { style: { width: '', height: '' }, scrollTop: 0 } as unknown as HTMLDivElement
  const fieldRef: RefObject<HTMLTextAreaElement | null> = { current: fakeField }
  const can = whoCanBeNamed('everyone', [agentA], [])
  const here = { room: 'everyone' as const, name: 'Everyone', agents: [agentA], holder: undefined, status: undefined, hasCircle: false }

  const drawMarked = (text: string, hasUnder: boolean) => {
    capturedIcon = undefined
    const names = hasUnder ? writeGiven(text, [{ at: 0, key: 'crew 1' }]) : ''
    renderToStaticMarkup(
      <Write
        here={here}
        can={can}
        writing={makeDrafts(text, names)}
        saying={{ isSaving: false, refused: undefined }}
        files={[]}
        off={undefined}
        field={fieldRef}
        small={false}
        onSay={() => undefined}
        onAddFiles={() => undefined}
        onLeaveOut={() => undefined}
      />,
    )
    expect(capturedIcon).toBeDefined()
    boxRef.current = hasUnder ? fakeUnder : null
    tracking = true
    slotIndex = 0
    try {
      const html = renderToStaticMarkup(capturedIcon)
      if (hasUnder) expect(html).toContain('<mark><span>@agent-a</span></mark>')
      else expect(html).not.toContain('<mark>')
    } finally {
      tracking = false
    }
  }

  drawMarked('@agent-a ', true)
  expect(observed).toBe(1)
  expect(disconnected).toBe(0)
  expect(addedScroll).toBe(1)
  expect(removedScroll).toBe(0)
  expect(fakeUnder.style.width).toBe('320px')
  expect(fakeUnder.style.height).toBe('40px')
  expect(fakeUnder.scrollTop).toBe(12)

  // Typing more letters while a name is present keeps the same listener and observer.
  drawMarked('@agent-a h', true)
  drawMarked('@agent-a hi', true)
  drawMarked('@agent-a hi!', true)
  expect(observed).toBe(1)
  expect(disconnected).toBe(0)
  expect(addedScroll).toBe(1)
  expect(removedScroll).toBe(0)

  // Clearing the name tears down the listener and observer.
  drawMarked('', false)
  expect(disconnected).toBe(1)
  expect(removedScroll).toBe(1)
})
