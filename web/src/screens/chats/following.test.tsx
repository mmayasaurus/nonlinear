import { useState, type EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { useFollowing } from './following.ts'

const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { effects.push(start) },
}))

test('older messages and a change of width keep the place, a new owner message goes to the end', () => {
  const getBoundingClientRect = () => ({ top: 0, bottom: 0 })
  let top = 0
  const list = {
    get scrollTop() { return top },
    set scrollTop(value: number) { top = Math.trunc(value) },
    scrollHeight: 800, clientHeight: 200, clientWidth: 480, getBoundingClientRect,
    firstElementChild: { children: [], isConnected: true, getBoundingClientRect: () => ({ top: (list.clientWidth === 480 ? 0 : 91.5) - top }) },
    addEventListener: vi.fn<(name: string, hear: () => void) => void>(),
  }
  let resize: () => void
  vi.stubGlobal('ResizeObserver', class {
    constructor(hear: () => void) { resize = hear }
    observe() {}
  })
  function Chat() {
    effects.length = 0
    const [step, setStep] = useState(0)
    const { box } = useFollowing(step === 0 ? 10 : 1, step === 2 ? 14 : 13, [undefined, 7, 14][step])
    box.current = list as unknown as HTMLDivElement
    if (step === 0) effects[0]?.()
    if (step === 1) {
      list.scrollTop = 0
      list.addEventListener.mock.calls[0]?.[1]()
      list.scrollHeight += 300
    }
    effects.at(-1)?.()
    if (step === 1) {
      expect(list.scrollTop).toBe(300)
      const scroll = list.addEventListener.mock.calls[0]?.[1]
      scroll?.()
      // WebKit scrolls by whole pixels, but a line can move by half a pixel more.
      for (const width of [320, 480, 320, 480]) {
        list.clientWidth = width
        resize()
        scroll?.()
        expect(list.scrollTop).toBe(width === 480 ? 300 : 391)
      }
    }
    if (step < 2) setStep(step + 1)
    return null
  }
  try {
    renderToStaticMarkup(<Chat />)
  } finally {
    vi.unstubAllGlobals()
  }
  expect(list.scrollTop).toBe(list.scrollHeight)
})
