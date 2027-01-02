import { expect, test, vi } from 'vitest'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { TurnFile } from '../../wire/TurnFile.ts'
import { changedFiles, holds, moved, readAround, suggestWords } from './around.ts'
import { canLoadEarlier, isGoneFrom } from './words.ts'
import { suggestionsFor } from './suggestions.ts'

const page = (more: Partial<ChatPage>): ChatPage => ({
  chat: { id: 1, name: 'A chat', place: { account: { program: 'codex', account: null } }, model: 'model-a', used_at: 0, state: 'quiet', found: null, has_open_ask: false },
  tuning: {}, instructions: '', said: [], more: false, limit: null, ...more,
})
const work = { path: '/work', branch: null, own_copy: true, project: 1, folder: 'work', asking: false, mode: 'Ask me before anything', expired: false }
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
  const visible = (raw: Parameters<typeof readAround>[0]) => readAround(raw, false).below.find(({ id }) => id === 'permissions')?.on
  expect(visible(null)).toBe(false)
  expect(visible({ below: [['permissions', true]] })).toBe(true)
  const { above } = readAround({ above: [['running', false], ['from-later', true], ['running', true]] })
  expect(above).toEqual([{ id: 'running', on: false }, { id: 'suggestions', on: true }, { id: 'changed', on: false }, { id: 'tips', on: true }])
  expect(moved(above, 'changed', 'running', 'before').map(({ id }) => id)).toEqual(['changed', 'running', 'suggestions', 'tips'])
})

const reply = (id: number, count: number, files: TurnFile[]) => ({
  id, by: 'model' as const, state: 'whole' as const, model: 'model-a', at: 0, words: 'Done.', files: [],
  turn_use: {
    requested: 'model-a', agent: null, project: null, place: { account: { program: 'codex' as const, account: null } },
    tokens: null, instructions: 0, project_text: 0, earlier: 0, files: 0, file_text: 0,
    changed: { before: 1, after: 2, count, added: 0, removed: 0, by_command: false, at_least: false, files },
  },
})
const file = (path: string): TurnFile => ({ path, how: 'changed', lines: [1, 1] })

test('a count that isn’t whole says so', () => {
  const said = [reply(4, 2, [file('a'), file('b')]), reply(5, 1, [file('a')])]
  expect(changedFiles(page({ said }))).toEqual({ count: 2, atLeast: false })
  expect(changedFiles(page({ said, more: true })).atLeast).toBe(true)
  expect(changedFiles(page({ said: [reply(4, 301, [file('a')])] }))).toEqual({ count: 301, atLeast: true })
})

test('a suggestion sends nothing while a message is on its way', () => {
  const say = vi.fn()
  const write = vi.fn()
  suggestWords('Commit.', { sends: true, guard: { run: () => false }, say, write })
  expect(say).not.toHaveBeenCalled()
  suggestWords('Commit.', { sends: true, guard: { run: (start) => { start(); return true } }, say, write })
  expect(say).toHaveBeenCalledExactlyOnceWith('Commit.')
  expect(write).not.toHaveBeenCalled()
})

test('a link asks where a missing message is once older pages end or a load fails', () => {
  const said = [reply(4, 0, []), reply(6, 0, [])]
  expect(isGoneFrom(page({ said, more: true }), 3)).toBe(false)
  expect(canLoadEarlier(page({ said, more: true }), 3)).toBe(true)
  expect(canLoadEarlier(page({ said, more: true }), 3, 'Couldn’t load earlier messages.')).toBe(false)
  expect(isGoneFrom(page({ said }), 3)).toBe(true)
  expect(isGoneFrom(page({ said, more: true }), 5)).toBe(true)
  expect(isGoneFrom(page({ said }), 6)).toBe(false)
})
