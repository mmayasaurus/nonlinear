import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { ChatPermissionDialog } from './permissions.tsx'

const change = vi.fn()
let raw: number | string
vi.mock('../../store/hooks.tsx', () => ({
  useBasics: () => ({ crew: [] }),
  usePrefValue: () => undefined,
  usePreferences: () => new Map(),
}))
vi.mock('../chats/context.tsx', () => ({
  useLayers: () => ({ key: 'chat-context.work.permission.chat.1', raw }),
  useChange: () => ({ change, forget: vi.fn() }),
}))
vi.mock('../../parts/dialog.tsx', () => ({ Dialog: ({ actions }: { actions: ReactNode }) => actions }))
vi.mock('../../parts/button.tsx', () => ({
  Button: ({ look, onPress }: { look?: string; onPress: () => void }) => {
    if (look === 'primary') onPress()
    return null
  },
}))

test('accepting an unchanged Go ahead keeps the exact deadline or Always', () => {
  const row = { id: 1, name: '', model: '', place: { brought: {} }, used_at: 0, state: 'quiet', found: null, has_open_ask: false } as const
  for (raw of [Date.now() + 3 * 3_600_000, 'go']) {
    const close = vi.fn()
    renderToStaticMarkup(<ChatPermissionDialog row={row} close={close} />)
    expect(change).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledOnce()
  }
})
