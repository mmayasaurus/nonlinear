import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { UndoChanged } from './undo-changed.tsx'

vi.mock('../../parts/hanging.ts', () => ({ useFocusBack: () => () => null }))
vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({ sub, children }: { sub: ReactNode; children: ReactNode }) => <>{sub}{children}</>,
}))

test('going back to an older limit warns about writing over the current one', () => {
  const limit = { what: 'new work', field: null, called: 'limit', now: '0', back: 'No limit', by: 'owner', at: 1, also: null }
  const page = renderToStaticMarkup(
    <UndoChanged isOpen since={[limit]} shown="one" ownerName="" faceOf={() => null} onKeep={() => undefined} onPutBack={() => undefined} />,
  )
  expect(page).toContain('the current value will be overwritten')
  expect(page).toContain('New work, limit')
  expect(page).toContain('Now: 0. Before: No limit.')
})
