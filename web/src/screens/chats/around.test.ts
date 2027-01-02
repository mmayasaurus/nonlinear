import { expect, test } from 'vitest'
import type { ChatPage } from '../../wire/ChatPage.ts'
import { holds, moved, readAround } from './around.ts'
import { suggestionsFor } from './suggestions.ts'

const page = (more: Partial<ChatPage>): ChatPage => ({
  chat: { id: 1, name: 'A chat', place: { account: { program: 'codex', account: null } }, model: 'model-a', used_at: 0, state: 'quiet', found: null, has_open_ask: false },
  tuning: {}, instructions: '', said: [], more: false, limit: null, ...more,
})
const work = { path: '/work', branch: null, own_copy: true, project: 1, folder: 'work', asking: false, mode: 'Ask me before anything' }
const given = { left: undefined, own: [], hidden: [], cannot: [] }
const ids = (facts: Parameters<typeof suggestionsFor>[0]) => suggestionsFor(facts).map(({ id }) => id)

test('suggestions ask no model', async () => {
  // They come from a plain function, at once. Nothing it is given could ask anybody.
  const { chat } = page({})
  const full = page({
    chat: { ...chat, work: { ...work, facts: { uncommitted: true, untested: true } } },
    fill: { used: 600, of: 1000, cutoff: null, parts: [], shortened: 0 },
  })
  expect(ids({ ...given, page: full, left: 5 })).toEqual(['shorten', 'commit', 'test'])
  // What a chat can't do, or what was put away, leaves its place to the next one.
  expect(ids({ ...given, page: full, left: 5, hidden: ['commit'], cannot: ['refresh'] })).toEqual(['test', 'account'])
  expect(ids({ ...given, page: page({}) })).toEqual([])
  const source = await import('./suggestions.ts?raw')
  expect(source.default).not.toMatch(/store|fetch|\bcall\(/)
})

test('nothing moves while one types', () => {
  const first = holds(undefined, '1', false, ['a'])
  expect(holds(first, '1', false, ['b']).shows).toEqual(['a'])
  expect(holds(first, '2', true, ['b']).shows).toEqual(['a'])
  expect(holds(first, '2', false, ['b']).shows).toEqual(['b'])
})

test('a saved order keeps what came later and leaves out what nobody knows', () => {
  const { above } = readAround({ above: [['running', false], ['from-later', true], ['running', true]] })
  expect(above).toEqual([{ id: 'running', on: false }, { id: 'suggestions', on: true }, { id: 'changed', on: false }])
  expect(moved(above, 'changed', 'running', 'before').map(({ id }) => id)).toEqual(['changed', 'running', 'suggestions'])
})
