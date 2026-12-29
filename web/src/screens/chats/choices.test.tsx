import { useState, type EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { settings, useWish, type ChatChange } from './wish.ts'

// Run the effects by hand so the chat can leave between two answers.
const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

afterEach(() => {
  effects.length = 0
  vi.useRealTimers()
})

const has = { tuning: { effort: 'medium' }, instructions: '' }
const high = { tuning: { effort: 'high' } }

test('leaving a chat hands the last choice to the store even while an earlier one waits', () => {
  const send = vi.fn()
  function Chat() {
    effects.length = 0
    const [first, setFirst] = useState(true)
    const wish = useWish(settings, has, '1', { isSaving: true, refused: undefined }, send)
    if (first) {
      wish.want({ tuning: { effort: 'low' } })
      wish.want(high)
      setFirst(false)
    }
    return null
  }
  renderToStaticMarkup(<Chat />)
  for (const end of effects.map((start) => start())) end?.()
  expect(send).toHaveBeenCalledExactlyOnceWith(high, expect.any(Function))
})

test.each([undefined, 'New'])('the accepted effort stays when another switch arrives (instructions %s)', (instructions) => {
  vi.useFakeTimers({ toFake: ['queueMicrotask'] })
  const send = (_change: ChatChange, yes: () => void) => { yes() }
  function Chat() {
    effects.length = 0
    const [step, setStep] = useState(0)
    const tuning = step < 2 ? has.tuning : { effort: step < 4 ? 'medium' : 'low', paid: true }
    const shown = step < 2 ? '' : instructions ?? ''
    const wish = useWish(settings, { instructions: shown, tuning }, '1', undefined, send)
    if (step === 0) wish.want(instructions ? { ...high, instructions } : high)
    if (step === 1) {
      for (const start of effects) start()
      vi.runAllTicks()
    }
    if (step === 3) expect(wish.now.tuning).toEqual({ effort: 'high', paid: true })
    if (step < 4) setStep(step + 1)
    const effort = wish.now.tuning['effort']
    return typeof effort === 'string' ? effort : null
  }
  expect(renderToStaticMarkup(<Chat />)).toBe('low')
})
