import type { ReactNode, RefObject } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TrashEmpty } from './trash.tsx'

// Show just the part of the dialog that can go away while it has the focus.
const dialog = {}
let back: ReturnTo | undefined
vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({ sub, ref }: { sub: ReactNode; ref?: RefObject<object | null> }) => {
    if (ref) ref.current = dialog
    return sub
  },
}))
vi.mock('../../parts/hanging.ts', async (original) => ({
  ...await original<typeof import('../../parts/hanging.ts')>(),
  useGoesAway: (where?: ReturnTo) => {
    back = where
    return { current: null }
  },
}))

test('the announcement hands focus back to the dialog it belongs to', () => {
  const html = renderToStaticMarkup(
    <TrashEmpty
      isOpen
      trash={{
        items: [], in_backups_until: null, backup_folder_unreadable: false, other_copies: 0, unfinished: false,
        files_that_stay: { sent_again: 0, maybe_of_a_newer_copy: 0 }, files_may_stay_longer: [],
      }}
      drafts={{ these: [], message: 'New words', shown: 'second', changed: true }}
      isRemoving={false}
      onClose={vi.fn()}
      onRemove={vi.fn()}
    />,
  )
  expect(html).toContain('role="alert"')
  expect(html).toContain('New words')
  expect(back?.()).toBe(dialog)
})
