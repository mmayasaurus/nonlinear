import type { EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { toast } from '../../parts/toast.tsx'
import { useNotSaved } from './not-saved.ts'

const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))
vi.mock('../../parts/toast.tsx', () => ({ toast: vi.fn() }))

test('the Mac hears about words still in a field before it closes the window', () => {
  let words = ''
  function Field() {
    useNotSaved(() => ({ words, why: 'Not saved.' }), 'Save or clear the name.')
    return null
  }
  vi.stubGlobal('window', new EventTarget())
  const ask = (how: string) => {
    const detail = { how, state: 'done' }
    window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
    return detail.state
  }
  renderToStaticMarkup(<Field />)
  const ends = effects.splice(0).map((start) => start())
  try {
    expect(ask('begin')).toBe('done')
    words = 'Violet'
    expect(ask('begin')).toBe('needs_you')
    expect(ask('ask')).toBe('needs_you')
    expect(ask('last')).toBe('done')
    expect(toast).toHaveBeenCalledTimes(1)
    words = ''
    expect(ask('begin')).toBe('done')
  } finally {
    for (const end of ends) end?.()
    vi.unstubAllGlobals()
  }
})
