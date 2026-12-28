import { expect, test } from 'vitest'
import { differing } from './both-values.tsx'

const only = (pieces: { text: string; differs: boolean }[] | undefined) =>
  pieces?.filter(({ differs }) => differs).map(({ text }) => text.trim())
const all = (pieces: { text: string }[] | undefined) => pieces?.map(({ text }) => text).join('')

test('only what differs is marked, and both texts stay whole', () => {
  const one = 'Make it one step. The database decides.\n\nThen say so.'
  const other = 'Make it one step. Tell the second one.\n\nThen say so. Twice.'
  const [first, second] = differing(one, other) ?? []
  expect(only(first)).toEqual(['The database decides.'])
  expect(only(second)).toEqual(['Tell the second one.', 'Twice.'])
  expect(all(first)).toBe(one)
  expect(all(second)).toBe(other)
})

test('nothing is marked if all of it would be', () => {
  expect(differing('One thing.', 'Quite another.')).toBeUndefined()
  expect(differing('', 'Something.')).toBeUndefined()
})

test('two long texts that are hard to compare don\'t hold up the window', () => {
  // The same few sentences over and over, each time in another order. Without a limit this
  // takes about six seconds.
  const mixed = (step: number) =>
    Array.from({ length: 20_000 }, (_, i) => `Say ${String((i * i * step + i) % 97)}.`).join(' ')
  const began = process.cpuUsage()
  expect(differing(mixed(3), mixed(5))).toBeUndefined()
  const { user, system } = process.cpuUsage(began)
  expect((user + system) / 1_000).toBeLessThan(3_000)
})
