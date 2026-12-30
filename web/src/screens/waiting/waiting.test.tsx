import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { ReactNode } from 'react'
import { Waiting, type WaitingProps } from './waiting.tsx'

// Only the heading. The list in a window can still be catching up.
vi.mock('../panes/panes.tsx', () => ({
  Screen: ({ sub }: { sub: ReactNode }) => sub,
  useStaysOpen: () => null,
  Panes: () => null,
  PaneList: () => null,
}))

test('the heading uses the same count as the hold, even before every question arrives', () => {
  const props = {
    waiting: 7, asks: [{ id: 1, issue: null, question: 'Please look.', answered_at: null, asked_at: 1 }],
    checks: [], crew: [], knowsAll: false, useUnsaved: () => [],
  } as unknown as WaitingProps
  expect(renderToStaticMarkup(<Waiting {...props} />)).toBe('7 things')
})
