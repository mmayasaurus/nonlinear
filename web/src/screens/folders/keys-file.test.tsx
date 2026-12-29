import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { KeysFile } from './keys-file.tsx'
import type { OpenKeys } from './made-of.ts'

const nothing = () => undefined
const folder = { id: 1, agents: 'no', agents_see_keys: false } as const

test('what is in a file that may hold passwords isn’t even asked for before somebody wants to see it', () => {
  // Also if a store hands it over too soon, none of it is on the page.
  const useKeys = vi.fn((): OpenKeys => ({ text: 'PASSWORD=not-a-real-one', onSave: () => Promise.resolve() }))
  const page = renderToStaticMarkup(
    <KeysFile folder={folder} path="Work/keys.env" name="keys.env" useKeys={useKeys} onShowInFinder={nothing} onOpenIn={nothing} onClose={nothing} />,
  )
  expect(useKeys.mock.calls).toEqual([['Work/keys.env', false]])
  expect(page).toContain('keys.env may hold passwords. Show it?')
  expect(page).not.toContain('not-a-real-one')
})
