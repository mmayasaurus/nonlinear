import type { EffectCallback } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { Preferences } from './general.tsx'
import { General, NotificationsPage } from './live.tsx'

// Start the page's effects by hand, without asking the Mac or opening a window.
const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
const look = vi.fn<() => Promise<string>>()
const link = vi.fn(() => Promise.resolve({ path: '~/.local/bin/non', linked: false, problem: null }))
const store = {
  call: ({ window }: { window: unknown }) => {
    if (window === 'mac_shows') return look()
    if (window === 'non_link') return link()
    if (window === 'link_non') return Promise.reject(new Error('No answer.'))
    return Promise.resolve(false)
  },
  pref: () => undefined,
}
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useBasics: () => ({ copy: 'everyday' }),
  useNotNow: () => undefined,
  usePref: (_key: string, usual: unknown) => [usual, vi.fn()],
  useStanding: () => ({ is: 'here' }),
  useUnsaved: () => [],
}))
vi.mock('./owners-name.ts', () => ({ useOwnersName: () => ({ writing: {}, leave: () => undefined }) }))
vi.mock('./general.tsx', () => ({ Preferences: vi.fn(() => null) }))
vi.mock('./notifications.tsx', () => ({ Notifications: () => null }))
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
    renderToStaticMarkup(<NotificationsPage />)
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

test('General looks again on focus and after a lost answer about making the link', async () => {
  vi.stubGlobal('window', new EventTarget())
  look.mockResolvedValue('allowed')
  renderToStaticMarkup(<General />)
  const ends = effects.splice(0).map((start) => start())
  try {
    expect(link).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('focus'))
    expect(link).toHaveBeenCalledTimes(2)
    vi.mocked(Preferences).mock.lastCall?.[0].onLinkNon?.()
    // Closing the Mac’s question gives the window focus before its answer arrives.
    window.dispatchEvent(new Event('focus'))
    expect(link).toHaveBeenCalledTimes(2)
    await Promise.resolve()
    expect(link).toHaveBeenCalledTimes(3)
  } finally {
    for (const end of ends) end?.()
  }
})
