import { useState, type EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { useFollowing } from './following.ts'

const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { effects.push(start) },
}))

test('the first owner message found above keeps the place, a new one below goes to the end', () => {
  const getBoundingClientRect = () => ({ top: 0, bottom: 0 })
  const list = { scrollTop: 0, scrollHeight: 800, clientHeight: 200, clientWidth: 400, getBoundingClientRect, firstElementChild: { children: [], getBoundingClientRect }, addEventListener: vi.fn<(name: string, hear: () => void) => void>() }
  vi.stubGlobal('ResizeObserver', class { observe() {} })
  function Chat() {
    effects.length = 0
    const [step, setStep] = useState(0)
    const box = useFollowing(step === 0 ? 10 : 1, step === 2 ? 14 : 13, [undefined, 7, 14][step])
    box.current = list as unknown as HTMLDivElement
    if (step === 0) effects[0]?.()
    if (step === 1) {
      list.scrollTop = 0
      list.addEventListener.mock.calls[0]?.[1]()
      list.scrollHeight += 300
    }
    effects.at(-1)?.()
    if (step === 1) expect(list.scrollTop).toBe(300)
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
