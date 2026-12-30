import { isValidElement, useState, type DependencyList, type EffectCallback, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { shown as sampleShown } from '../../gallery/lead-samples.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Covers, PlanShown } from './made-of.ts'

// Drive effects and ResizeObserver by hand so we can inspect every render before paint.
interface PendingLayout {
  index: number
  start: EffectCallback
  deps: DependencyList | undefined
}
const pendingLayout: PendingLayout[] = []
const layoutSlots: { deps: DependencyList | undefined; stop: (() => void) | undefined }[] = []
let layoutCursor = 0

function sameDeps(a: DependencyList | undefined, b: DependencyList | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  return a.every((one, i) => Object.is(one, b[i]))
}

vi.mock('react', async (original) => {
  const real = await original<typeof import('react')>()
  const later = (start: EffectCallback, deps?: DependencyList) => {
    const index = layoutCursor++
    const prev = layoutSlots[index]
    if (!prev || !sameDeps(prev.deps, deps)) {
      pendingLayout.push({ index, start, deps })
    }
  }
  return {
    ...real,
    useLayoutEffect: later,
    useEffect: later,
    useEffectEvent: <T extends (...args: never[]) => unknown>(fn: T): T => {
      const box = real.useRef(fn)
      box.current = fn
      const stable = real.useRef(((...args: Parameters<T>) => box.current(...args)) as T)
      return stable.current
    },
  }
})

// Provide minimal browser globals for yes.tsx's module-level matchMedia and press.ts.
let now = 1000
const resizeListeners = new Set<() => void>()
class FakeResizeObserver {
  private readonly cb: () => void
  constructor(cb: () => void) {
    this.cb = cb
  }
  observe() {
    resizeListeners.add(this.cb)
  }
  disconnect() {
    resizeListeners.delete(this.cb)
  }
}

vi.hoisted(() => {
  if (typeof globalThis.window === 'undefined') {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    })
  }
})

const restPressesMock = vi.fn<() => void>()
vi.mock('../../parts/press.ts', async (original) => ({
  ...await original<typeof import('../../parts/press.ts')>(),
  restPresses: () => { restPressesMock() },
}))

const { Yes } = await import('./yes.tsx')

const crew: CrewView[] = [
  ...known.crew,
  { id: 6, name: 'agent-f', family: 'model', portrait: 'skein-red', strengths: '', account: 'Codex', teams: [], teams_in_trash: [], on_shift: true },
].map((one, i) => ({ ...one, account: ['Claude, account 1', 'Claude, account 2', 'Codex', 'GLM', 'Codex', 'Codex'][i] ?? null }))

interface FakeBox {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
  firstElementChild: object
  listeners: Set<() => void>
  addEventListener: (name: string, fn: () => void) => void
  removeEventListener: (name: string, fn: () => void) => void
  scroll: (to: number) => void
  getBoundingClientRect: () => { top: number; bottom: number; height: number }
}

function makeBox(clientHeight: number, scrollHeight: number): FakeBox {
  const listeners = new Set<() => void>()
  const box: FakeBox = {
    scrollTop: 0,
    clientHeight,
    scrollHeight,
    firstElementChild: {},
    listeners,
    addEventListener(name, fn) { if (name === 'scroll') listeners.add(fn) },
    removeEventListener(name, fn) { if (name === 'scroll') listeners.delete(fn) },
    scroll(to) {
      box.scrollTop = to
      for (const fn of [...listeners]) fn()
    },
    getBoundingClientRect: () => ({ top: 0, bottom: box.clientHeight, height: box.clientHeight }),
  }
  return box
}

/** The unfolded lines, whose last one ends so far below the top of what scrolls around them. */
const linesIn = (box: FakeBox, end: number) => ({
  lastElementChild: { getBoundingClientRect: () => ({ top: end - 20 - box.scrollTop, bottom: end - box.scrollTop, height: 20 }) },
})

function flushLayout() {
  for (const { index, start, deps } of pendingLayout.splice(0)) {
    layoutSlots[index]?.stop?.()
    const stop = start()
    layoutSlots[index] = { deps, stop: typeof stop === 'function' ? stop : undefined }
  }
}

function fireResize() {
  for (const cb of [...resizeListeners]) cb()
}

function findAll<P>(node: ReactNode, match: (el: ReactElement<P>) => boolean, out: ReactElement<P>[] = []): ReactElement<P>[] {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) findAll(child, match, out)
    return out
  }
  if (!isValidElement<P & { children?: ReactNode }>(node)) return out
  if (match(node as ReactElement<P>)) out.push(node as ReactElement<P>)
  findAll(node.props.children, match, out)
  return out
}

function findOne<P>(node: ReactNode, match: (el: ReactElement<P>) => boolean): ReactElement<P> | undefined {
  return findAll(node, match)[0]
}

type BoxRef = { current: HTMLElement | null } | undefined

function attachRef(next: BoxRef, box: FakeBox | ReturnType<typeof linesIn>) {
  if (next) next.current = box as unknown as HTMLElement
}

function resetHarness() {
  pendingLayout.length = 0
  for (const slot of layoutSlots.splice(0)) slot.stop?.()
  layoutCursor = 0
  resizeListeners.clear()
  now = 1000
  vi.useRealTimers()
  restPressesMock.mockClear()
}

afterEach(() => {
  resetHarness()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const manyMeans = (count: number): PlanShown => ({
  ...sampleShown,
  seal: `seal-${String(count)}`,
  goal: {
    ...sampleShown.goal,
    done_means: Array.from({ length: count }, (_, i) => ({ id: 100 + i, text: `Goal proof line ${String(i + 1)}` })),
  },
})

function inspectYes(tree: ReactNode) {
  const planDiv = findOne<{ className?: string; ref?: BoxRef }>(tree, (el) => el.props.className === 'lead-yes-plan')
  const coversDiv = findOne<{ className?: string; ref?: BoxRef }>(tree, (el) => el.props.className === 'lead-yes-covers')
  const means = findOne<{ 'aria-label'?: string; ref?: BoxRef }>(tree, (el) => el.props['aria-label'] === 'Done means')
  const statusSpan = findOne<{ className?: string; children?: ReactNode }>(tree, (el) => el.props.className === 'lead-yes-first')
  const toggleBtn = findOne<{ 'aria-expanded'?: boolean; onPress?: () => void; children?: ReactNode }>(
    tree,
    (el) => typeof el.props.children === 'string' && el.props.children.startsWith('Done means ('),
  )
  const yesBtn = findOne<{ off?: string; isPending?: boolean; onPress?: () => void; children?: ReactNode }>(
    tree,
    (el) => el.props.children === 'Yes, start',
  )
  const coversList = findOne<{ covers?: Covers; set?: (some: Partial<Covers>) => void; isDisabled?: boolean }>(
    tree,
    (el) => typeof el.props.set === 'function' && el.props.covers !== undefined,
  )
  return { planDiv, coversDiv, means, status: statusSpan?.props.children, toggleBtn, yesBtn, coversList }
}

test('unfolding overflowing Done means never flashes Yes pressable before ResizeObserver, and closing or double-pressing does not bypass scrolling', () => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(performance, 'now').mockImplementation(() => now)

  const shown = manyMeans(12)
  const stepsBox = makeBox(500, 450)
  const restBox = makeBox(500, 400)
  const saidYes: [string, Covers][] = []

  let finished = false
  function Harness() {
    layoutCursor = 0
    const [step, setStep] = useState(0)
    const tree = Yes({
      shown,
      crew,
      ownerName: 'Owner',
      sending: undefined,
      off: undefined,
      onYes: (seal, covers) => { saidYes.push([seal, covers]) },
      onNo: () => undefined,
    })
    const { planDiv, coversDiv, means, status, toggleBtn, yesBtn } = inspectYes(tree)
    const isOpen = toggleBtn?.props['aria-expanded'] === true
    // Reflect the DOM height: folded fits (450 <= 500), unfolded overflows (900 > 500).
    stepsBox.scrollHeight = isOpen ? 900 : 450
    attachRef(planDiv?.props.ref, stepsBox)
    attachRef(means?.props.ref, linesIn(stepsBox, stepsBox.scrollHeight - 40))
    attachRef(coversDiv?.props.ref, restBox)

    if (step === 0) {
      flushLayout()
      fireResize()
      setStep(1)
    } else if (step === 1) {
      // Folded fits, but Done means hasn't been opened yet.
      expect(status).toBe('Open “Done means” first.')
      expect(yesBtn?.props.off).toBe('Open “Done means” first.')
      now += 700
      // Press Done means to open it.
      toggleBtn?.props.onPress?.()
      setStep(2)
    } else if (step === 2) {
      // Immediately after opening (BEFORE ResizeObserver runs!), Yes must NOT be pressable for even one frame.
      expect(isOpen).toBe(true)
      expect(yesBtn?.props.off).toBeDefined()
      expect(status).toBeTruthy()
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      // Run layout effects (still before ResizeObserver).
      flushLayout()
      setStep(3)
    } else if (step === 3) {
      // After layout effect, overflow is already detected before paint.
      expect(isOpen).toBe(true)
      expect(status).toBe('Scroll to the end of “Done means” first.')
      expect(yesBtn?.props.off).toBe('Scroll to the end of “Done means” first.')
      // Close at once without scrolling!
      toggleBtn?.props.onPress?.()
      setStep(4)
    } else if (step === 4) {
      expect(isOpen).toBe(false)
      flushLayout()
      fireResize()
      setStep(5)
    } else if (step === 5) {
      // Even though folded fits again and ResizeObserver ran, Done means was never read to its end while open.
      expect(status).toBe('Open “Done means” first.')
      expect(yesBtn?.props.off).toBe('Open “Done means” first.')
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      // Double press: open then close immediately.
      toggleBtn?.props.onPress?.()
      setStep(6)
    } else if (step === 6) {
      expect(isOpen).toBe(true)
      expect(yesBtn?.props.off).toBeDefined()
      flushLayout()
      toggleBtn?.props.onPress?.()
      setStep(7)
    } else if (step === 7) {
      expect(isOpen).toBe(false)
      flushLayout()
      fireResize()
      setStep(8)
    } else if (step === 8) {
      expect(status).toBe('Open “Done means” first.')
      expect(yesBtn?.props.off).toBe('Open “Done means” first.')
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      // Now open and scroll to the end while open.
      toggleBtn?.props.onPress?.()
      setStep(9)
    } else if (step === 9) {
      expect(isOpen).toBe(true)
      flushLayout()
      stepsBox.scroll(400) // 400 + 500 >= 900
      setStep(10)
    } else if (step === 10) {
      expect(status).toBe('Read “Done means” first.')
      flushLayout()
      // Scrolling away before a look is over begins it anew.
      vi.advanceTimersByTime(500)
      stepsBox.scroll(0)
      setStep(11)
    } else if (step === 11) {
      expect(status).toBe('Scroll to the end of “Done means” first.')
      flushLayout()
      vi.advanceTimersByTime(1000)
      stepsBox.scroll(400)
      setStep(12)
    } else if (step === 12) {
      expect(status).toBe('Read “Done means” first.')
      flushLayout()
      vi.advanceTimersByTime(599)
      setStep(13)
    } else if (step === 13) {
      expect(status).toBe('Read “Done means” first.')
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      // Scrolled away in the very moment in which the look is over, before the page has heard of it.
      stepsBox.scrollTop = 0
      vi.advanceTimersByTime(1)
      setStep(14)
    } else if (step === 14) {
      expect(status).toBe('Scroll to the end of “Done means” first.')
      flushLayout()
      stepsBox.scroll(400)
      setStep(15)
    } else if (step === 15) {
      flushLayout()
      vi.advanceTimersByTime(600)
      setStep(16)
    } else if (step === 16) {
      expect(status).toBeUndefined()
      expect(yesBtn?.props.off).toBeUndefined()
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(1)
      finished = true
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(finished).toBe(true)
})

test('in a small window where folded overflows, opening, closing, and scrolling only the folded plan does not unlock Yes', () => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(performance, 'now').mockImplementation(() => now)

  const shown = manyMeans(12)
  const stepsBox = makeBox(300, 500)
  const restBox = makeBox(300, 500)
  const saidYes: [string, Covers][] = []

  let finished = false
  function Harness() {
    layoutCursor = 0
    const [step, setStep] = useState(0)
    const tree = Yes({
      shown,
      crew,
      ownerName: 'Owner',
      sending: undefined,
      off: undefined,
      onYes: (seal, covers) => { saidYes.push([seal, covers]) },
      onNo: () => undefined,
    })
    const { planDiv, coversDiv, means, status, toggleBtn, yesBtn } = inspectYes(tree)
    const isOpen = toggleBtn?.props['aria-expanded'] === true
    stepsBox.scrollHeight = isOpen ? 900 : 500
    attachRef(planDiv?.props.ref, stepsBox)
    attachRef(means?.props.ref, linesIn(stepsBox, stepsBox.scrollHeight - 40))
    attachRef(coversDiv?.props.ref, restBox)

    if (step === 0) {
      flushLayout()
      fireResize()
      setStep(1)
    } else if (step === 1) {
      expect(status).toBe('Open “Done means” and scroll to the end first.')
      now += 700
      // Open Done means, then close at once without scrolling.
      toggleBtn?.props.onPress?.()
      setStep(2)
    } else if (step === 2) {
      flushLayout()
      toggleBtn?.props.onPress?.()
      setStep(3)
    } else if (step === 3) {
      flushLayout()
      fireResize()
      // Scroll both folded panes all the way to the end.
      stepsBox.scroll(200) // 200 + 300 === 500
      restBox.scroll(200) // 200 + 300 === 500
      setStep(4)
    } else if (step === 4) {
      // Folded plan and covers reached their ends, but Done means was never read while open.
      expect(status).toBe('Open “Done means” first.')
      expect(yesBtn?.props.off).toBe('Open “Done means” first.')
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      // Open Done means again; scrollTop is 200, scrollHeight is 900 (200 + 300 < 900).
      toggleBtn?.props.onPress?.()
      setStep(5)
    } else if (step === 5) {
      flushLayout()
      setStep(6)
    } else if (step === 6) {
      expect(status).toBe('Scroll to the end of “Done means” first.')
      expect(yesBtn?.props.off).toBe('Scroll to the end of “Done means” first.')
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      flushLayout()
      // Now scroll to the end while Done means is open.
      stepsBox.scroll(600) // 600 + 300 === 900
      setStep(7)
    } else if (step === 7) {
      expect(status).toBe('Read “Done means” first.')
      flushLayout()
      vi.advanceTimersByTime(600)
      setStep(8)
    } else if (step === 8) {
      expect(status).toBeUndefined()
      expect(yesBtn?.props.off).toBeUndefined()
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(1)
      finished = true
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(finished).toBe(true)
})

test('when unfolded Done means fits in the window, it counts as read after a look, and not when it is folded before that', () => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(performance, 'now').mockImplementation(() => now)

  const shown = manyMeans(4)
  const stepsBox = makeBox(500, 350)
  const restBox = makeBox(500, 350)
  const saidYes: [string, Covers][] = []

  let finished = false
  function Harness() {
    layoutCursor = 0
    const [step, setStep] = useState(0)
    const tree = Yes({
      shown,
      crew,
      ownerName: 'Owner',
      sending: undefined,
      off: undefined,
      onYes: (seal, covers) => { saidYes.push([seal, covers]) },
      onNo: () => undefined,
    })
    const { planDiv, coversDiv, means, status, toggleBtn, yesBtn } = inspectYes(tree)
    const isOpen = toggleBtn?.props['aria-expanded'] === true
    // Fits both folded (350) and unfolded (450 <= 500).
    stepsBox.scrollHeight = isOpen ? 450 : 350
    attachRef(planDiv?.props.ref, stepsBox)
    attachRef(means?.props.ref, linesIn(stepsBox, stepsBox.scrollHeight - 40))
    attachRef(coversDiv?.props.ref, restBox)

    if (step === 0) {
      flushLayout()
      setStep(1)
    } else if (step === 1) {
      // Measured in layout effect without ResizeObserver.
      expect(status).toBe('Open “Done means” first.')
      now += 700
      toggleBtn?.props.onPress?.()
      setStep(2)
    } else if (step === 2) {
      flushLayout()
      setStep(3)
    } else if (step === 3) {
      // Unfolded fits and was measured in layout effect (without ResizeObserver).
      expect(status).toBe('Read “Done means” first.')
      expect(yesBtn?.props.off).toBe('Read “Done means” first.')
      // Folded before a look is over: it wasn't read, however long somebody waits then.
      flushLayout()
      vi.advanceTimersByTime(500)
      toggleBtn?.props.onPress?.()
      setStep(4)
    } else if (step === 4) {
      flushLayout()
      vi.advanceTimersByTime(1000)
      setStep(5)
    } else if (step === 5) {
      expect(isOpen).toBe(false)
      expect(status).toBe('Open “Done means” first.')
      toggleBtn?.props.onPress?.()
      setStep(6)
    } else if (step === 6) {
      flushLayout()
      setStep(6.5)
    } else if (step === 6.5) {
      flushLayout()
      vi.advanceTimersByTime(600)
      setStep(7)
    } else if (step === 7) {
      expect(status).toBeUndefined()
      expect(yesBtn?.props.off).toBeUndefined()
      // Closing after it was read while open keeps it read.
      toggleBtn?.props.onPress?.()
      setStep(8)
    } else if (step === 8) {
      flushLayout()
      setStep(9)
    } else if (step === 9) {
      expect(isOpen).toBe(false)
      expect(status).toBeUndefined()
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(1)
      finished = true
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(finished).toBe(true)
})

test('reverting a displayed crew change (A -> B -> A) does not resurrect forgotten Covers, unfolded, or taken state and still rests Yes', () => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.spyOn(performance, 'now').mockImplementation(() => now)

  const shown = manyMeans(4)
  const crewA = crew
  const crewB = crew.map((one) => (one.id === 3 ? { ...one, account: 'Claude, account 2' } : one))
  const stepsBox = makeBox(500, 350)
  const restBox = makeBox(500, 350)
  const saidYes: [string, Covers][] = []

  let finished = false
  function Harness() {
    layoutCursor = 0
    const [step, setStep] = useState(0)
    const activeCrew = step >= 4 && step < 6 ? crewB : crewA
    const tree = Yes({
      shown,
      crew: activeCrew,
      ownerName: 'Owner',
      sending: undefined,
      off: undefined,
      onYes: (seal, covers, then) => {
        saidYes.push([seal, covers])
        then()
      },
      onNo: () => undefined,
    })
    const { planDiv, coversDiv, means, status, toggleBtn, yesBtn, coversList } = inspectYes(tree)
    const isOpen = toggleBtn?.props['aria-expanded'] === true
    stepsBox.scrollHeight = isOpen ? 450 : 350
    attachRef(planDiv?.props.ref, stepsBox)
    attachRef(means?.props.ref, linesIn(stepsBox, stepsBox.scrollHeight - 40))
    attachRef(coversDiv?.props.ref, restBox)

    if (step === 0) {
      flushLayout()
      fireResize()
      setStep(1)
    } else if (step === 1) {
      // On A: override Covers and open Done means.
      coversList?.props.set?.({ free: 'everything', merge: 'by_itself' })
      toggleBtn?.props.onPress?.()
      setStep(2)
    } else if (step === 2) {
      flushLayout()
      fireResize()
      setStep(2.5)
    } else if (step === 2.5) {
      flushLayout()
      vi.advanceTimersByTime(600)
      setStep(3)
    } else if (step === 3) {
      expect(coversList?.props.covers?.free).toBe('everything')
      expect(coversList?.props.covers?.merge).toBe('by_itself')
      expect(isOpen).toBe(true)
      expect(restPressesMock).toHaveBeenCalledTimes(2)
      // Changing Covers reset the 600ms rest; pressing before it elapses does nothing.
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(0)
      now += 700
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(1)
      // Transition A -> B.
      setStep(4)
    } else if (step === 4) {
      flushLayout()
      fireResize()
      setStep(5)
    } else if (step === 5) {
      // On B: overrides are forgotten, Done means folds, and taken from A does not block B.
      expect(coversList?.props.covers?.free).toBe('in_its_copy')
      expect(coversList?.props.covers?.merge).toBe('owner_presses')
      expect(isOpen).toBe(false)
      expect(yesBtn?.props.isPending).toBe(false)
      expect(restPressesMock).toHaveBeenCalledTimes(3)
      // Revert B -> A!
      setStep(6)
    } else if (step === 6) {
      flushLayout()
      fireResize()
      setStep(7)
    } else if (step === 7) {
      // Back on A: forgotten overrides, Done means state, and taken state must NOT come back.
      expect(coversList?.props.covers?.free).toBe('in_its_copy')
      expect(coversList?.props.covers?.merge).toBe('owner_presses')
      expect(isOpen).toBe(false)
      expect(status).toBe('Open “Done means” first.')
      expect(yesBtn?.props.isPending).toBe(false)
      expect(restPressesMock).toHaveBeenCalledTimes(4)
      // Open Done means again so it is read. Only the timers go on here, and not the clock that Yes
      // looks at, so that its own rest can be seen.
      toggleBtn?.props.onPress?.()
      setStep(8)
    } else if (step === 8) {
      flushLayout()
      fireResize()
      setStep(8.5)
    } else if (step === 8.5) {
      flushLayout()
      vi.advanceTimersByTime(600)
      setStep(9)
    } else if (step === 9) {
      expect(status).toBeUndefined()
      // Toggling Done means does not rest presses again.
      expect(restPressesMock).toHaveBeenCalledTimes(4)
      // Still within 600ms of the B -> A change: Yes rests for a moment.
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(1)
      // After A_LOOK, Yes sends the default covers (not the resurrected overrides).
      now += 700
      yesBtn?.props.onPress?.()
      expect(saidYes).toHaveLength(2)
      expect(saidYes[1]?.[1].free).toBe('in_its_copy')
      expect(saidYes[1]?.[1].merge).toBe('owner_presses')
      setStep(10)
    } else if (step === 10) {
      expect(yesBtn?.props.isPending).toBe(true)
      finished = true
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(finished).toBe(true)
})
