import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { KeysFile } from './keys-file.tsx'
import type { OpenKeys } from './made-of.ts'

const nothing = () => undefined
const writing = { value: '', onChange: nothing, isWritten: false, save: nothing, saveTyped: nothing, saveShown: nothing, reset: nothing, state: undefined }

test('what is in a file that may hold passwords isn’t even asked for before somebody wants to see it', () => {
  // Also if a store hands it over too soon, none of it is on the page.
  const useKeys = vi.fn((): OpenKeys => ({ text: 'PASSWORD=not-a-real-one', writing, isSaving: false, onSave: nothing }))
  const page = renderToStaticMarkup(
    <KeysFile path="Work/keys.env" name="keys.env" useKeys={useKeys} onShowInFinder={nothing} onOpenIn={nothing} onClose={nothing} />,
  )
  expect(useKeys.mock.calls).toEqual([['Work/keys.env', false]])
  expect(page).toContain('keys.env may hold passwords. Show it?')
  expect(page).not.toContain('not-a-real-one')
})
