import { afterEach, expect, test, vi } from 'vitest'
import { answerIn, focusOnceFree } from './hanging.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('only a press on an answer or a choice belongs to its popup', () => {
  class Key extends Event {
    key = 'Enter'
  }
  class Part extends EventTarget {
    what = ''
    closest(selector: string) {
      if (selector === '.pop') return { getAttribute: () => 'this popup' }
      return selector.split(', ').includes(this.what) ? this : null
    }
    matches() { return false }
  }
  vi.stubGlobal('Element', Part)
  vi.stubGlobal('KeyboardEvent', Key)
  const press = (what: string, event: Event) => {
    const part = new Part()
    part.what = what
    part.dispatchEvent(event)
    return answerIn(event)
  }
  expect(press('dialog', new Key('keydown'))).toBeNull()
  expect(press('p', new Event('pointerdown'))).toBeNull()
  expect(press('p', new Event('click'))).toBeNull()
  expect(press('button', new Key('keydown'))).toBe('this popup')
  expect(press('button', Object.assign(new Key('keyup'), { key: ' ' }))).toBe('this popup')
  expect(press('button', Object.assign(new Key('keydown'), { key: 's' }))).toBeNull()
  expect(press('[role=option]', new Event('click'))).toBe('this popup')
})

test('focusOnceFree falls back to main if the target is hidden or disconnected once inert clears', () => {
  for (const state of ['shown', 'hidden', 'gone'] as const) {
    let fire: (() => void) | undefined
    let disconnected = false
    vi.stubGlobal('MutationObserver', class {
      constructor(cb: () => void) { fire = cb }
      observe() { /* no-op */ }
      disconnect() { disconnected = true }
    })
    let focusedMain = 0
    let focusedTarget = 0
    vi.stubGlobal('document', {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      querySelector: (selector: string) => (selector === 'main' ? { focus: () => { focusedMain += 1 } } : null),
    })
    let inert = true
    const target = {
      isConnected: true,
      closest: (selector: string) => (selector === '[inert]' && inert ? {} : null),
      getClientRects: () => (state === 'shown' ? [{}] : []),
      focus: () => { focusedTarget += 1 },
    } as unknown as HTMLElement

    focusOnceFree(target)
    inert = false
    if (state === 'gone') (target as unknown as { isConnected: boolean }).isConnected = false
    fire?.()

    expect(disconnected, state).toBe(true)
    expect(focusedTarget, state).toBe(state === 'shown' ? 1 : 0)
    expect(focusedMain, state).toBe(state === 'shown' ? 0 : 1)
  }
})

test('ifShown rejects hidden and disconnected elements', async () => {
  const { ifShown } = await import('./stays-shown.ts')
  const shown = { isConnected: true, getClientRects: () => [{}] } as unknown as HTMLElement
  const hidden = { isConnected: true, getClientRects: () => [] } as unknown as HTMLElement
  const gone = { isConnected: false, getClientRects: () => [{}] } as unknown as HTMLElement
  expect(ifShown(shown)).toBe(shown)
  expect(ifShown(hidden)).toBeNull()
  expect(ifShown(gone)).toBeNull()
  expect(ifShown(null)).toBeNull()
})
