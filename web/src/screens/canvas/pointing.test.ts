import { expect, test, vi } from 'vitest'
import { usePointing } from './pointing.ts'

// The hook alone, drawn once: there is no page here that could draw it.
vi.mock('react', () => ({ useRef: (current: unknown) => ({ current }), useEffect: (run: () => unknown) => { run() } }))

test('a selection ends when its window is closed, also if that only hides it, and is back with it', async () => {
  vi.useFakeTimers()
  const window = new EventTarget()
  vi.stubGlobal('window', window)
  const said: number[][] = []
  usePointing((on) => { said.push(on.map(({ thing }) => thing)) }, [{ thing: 3, within: { x: 0, y: 0, w: 1, h: 1 } }])
  vi.advanceTimersByTime(300)
  // As the app asks (`leaving.js`), and as the store answers.
  const leaves = async (how: string, state?: string) => {
    window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail: { how, state } }))
    await Promise.resolve()
  }
  const comes = () => { window.dispatchEvent(new Event('focus')) }
  comes()
  expect(said).toEqual([[3]])
  await leaves('begin', 'saving')
  await leaves('ask', 'done')
  expect(said).toEqual([[3], []])
  comes()
  expect(said).toEqual([[3], [], [3]])
  // It stays after all.
  await leaves('begin', 'saving')
  await leaves('ask', 'needs_you')
  await leaves('stayed')
  expect(said.slice(3)).toEqual([[], [3]])
  vi.useRealTimers()
})

test('what was selected just before the window went away isn’t told after it', async () => {
  vi.useFakeTimers()
  const window = new EventTarget()
  vi.stubGlobal('window', window)
  const said: number[][] = []
  usePointing((on) => { said.push(on.map(({ thing }) => thing)) }, [{ thing: 3, within: { x: 0, y: 0, w: 1, h: 1 } }])
  vi.advanceTimersByTime(100)
  window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail: { how: 'ask', state: 'done' } }))
  await Promise.resolve()
  vi.advanceTimersByTime(1000)
  expect(said).toEqual([])
  window.dispatchEvent(new Event('focus'))
  expect(said).toEqual([[3]])
  vi.useRealTimers()
})
