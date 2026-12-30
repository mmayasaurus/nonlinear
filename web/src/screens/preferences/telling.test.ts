import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { happenedInWords, tellings } from './telling.ts'

test('there is a switch for every kind of notice that the Mac can show, by its own name', () => {
  const kinds = /export type InboxKind = (.*);/.exec(readFileSync(new URL('../../wire/InboxKind.ts', import.meta.url), 'utf8'))?.[1] ?? ''
  // `other` is written by a later version, and never told.
  const names = [...kinds.matchAll(/"(\w+)"/g)].flatMap(([, name = '']) => (name === 'other' ? [] : [name]))
  expect(names).toContain('new_folder')
  expect(tellings.map(({ id }) => id).sort()).toEqual(names.sort())
})

test('a new folder is told at first, and what the page says of it names neither the folder nor the name', () => {
  expect(tellings.find(({ id }) => id === 'new_folder')).toMatchObject({ name: 'An agent is in a new folder', usual: true })
  expect(happenedInWords({ what: 'new_folder', by: 'agent-a', at: 0 })).toBe('Nonlinear asked you about a new folder')
})
