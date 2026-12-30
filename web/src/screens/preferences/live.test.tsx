import type { EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { PreferencesScreen } from './live.tsx'

// Start the page's effects by hand, without asking the Mac or opening a window.
const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
const look = vi.fn<() => Promise<string>>()
const link = vi.fn(() => Promise.resolve({ path: '~/.local/bin/non', linked: false, on_path: false, problem: null }))
const store = {
  call: ({ window }: { window: unknown }) => window === 'mac_shows' ? look() : window === 'non_link' ? link() : Promise.resolve(false),
  pref: () => undefined,
}
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useBasics: () => ({ copy: 'everyday' }),
  useNotNow: () => undefined,
  useStanding: () => ({ is: 'here' }),
  useUnsaved: () => [],
}))
vi.mock('./owners-name.ts', () => ({ useOwnersName: () => ({ writing: {}, leave: () => undefined }) }))
vi.mock('./general.tsx', () => ({ Preferences: () => null }))
vi.mock('./tell-me.tsx', () => ({ TellMe: () => null, TellMeOff: () => null }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  look.mockReset()
  link.mockClear()
})

for (const after of ['answers', 'silent', 'away', 'heard']) {
  test(`the Mac is asked again after a missed answer about notices: ${after}`, async () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', new EventTarget())
    look.mockRejectedValue(new Error('No answer.'))
    if (after === 'answers') look.mockRejectedValueOnce(new Error('No answer.')).mockResolvedValue('off')
    renderToStaticMarkup(<PreferencesScreen words={{}} close={vi.fn()} />)
    const ends = effects.splice(0).map((start) => start())
    const leave = () => { for (const end of ends.splice(0)) end?.() }
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(look).toHaveBeenCalledTimes(1)
      if (after === 'away') leave()
      if (after === 'heard') window.dispatchEvent(new CustomEvent('nonlinear:notices', { detail: 'off' }))
      await vi.advanceTimersByTimeAsync(60_000)
      expect(look).toHaveBeenCalledTimes(after === 'silent' ? 3 : after === 'answers' ? 2 : 1)
    } finally {
      leave()
    }
  })
}

test('General looks at the link again when the window comes to the front', () => {
  vi.stubGlobal('window', new EventTarget())
  look.mockResolvedValue('allowed')
  renderToStaticMarkup(<PreferencesScreen words={{}} close={vi.fn()} />)
  const ends = effects.splice(0).map((start) => start())
  try {
    expect(link).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('focus'))
    expect(link).toHaveBeenCalledTimes(2)
  } finally {
    for (const end of ends) end?.()
  }
})
