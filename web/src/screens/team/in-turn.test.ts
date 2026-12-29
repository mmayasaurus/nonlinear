import { expect, test } from 'vitest'
import { inTurn } from './in-turn.ts'

const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

function slow<T>() {
  const asked: { value: string; before: T | undefined; yes: (result: T) => void; no: () => void }[] = []
  const run = (key: string, value: string, rename?: (result: T) => string) =>
    inTurn<T>(key, async (before, moveTo) => {
      const result = await new Promise<T>((yes, no) => {
        asked.push({ value, before, yes, no: () => { no(new Error('No.')) } })
      })
      if (rename) moveTo(rename(result))
      return result
    })
  return { asked, run }
}

test('four calls under one key run one after another, and the fourth waits for the third', async () => {
  const { asked, run } = slow<string>()
  const one = run('team-1 2', 'A')
  const two = run('team-1 2', 'B')
  const three = run('team-1 2', 'C')
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A'])
  asked[0]?.yes('A')
  await expect(one).resolves.toBe('A')
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A', 'B'])
  const four = run('team-1 2', 'D')
  await turn()
  expect(asked).toHaveLength(2)
  asked[1]?.yes('B')
  await expect(two).resolves.toBe('B')
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A', 'B', 'C'])
  expect(asked[2]?.before).toBe('B')
  asked[2]?.yes('C')
  await expect(three).resolves.toBe('C')
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A', 'B', 'C', 'D'])
  expect(asked[3]?.before).toBe('C')
  asked[3]?.yes('D')
  await expect(four).resolves.toBe('D')
})

test('moving a line to its new key keeps queued calls ahead of new arrivals, and frees the old key', async () => {
  const { asked, run } = slow<{ id: number; text: string }>()
  const rename = ({ id }: { id: number }) => `team-1 ${String(id)}`
  const one = run('team-1 new', 'A', rename)
  const two = run('team-1 new', 'B', rename)
  const three = run('team-1 new', 'C', rename)
  await turn()
  asked[0]?.yes({ id: 7, text: 'A' })
  await one
  await turn()
  // Arriving under the new key joins behind C; a brand-new item under `new` starts its own line.
  const four = run('team-1 7', 'D', rename)
  const fresh = run('team-1 new', 'Fresh', rename)
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A', 'B', 'Fresh'])
  expect(asked[2]?.before).toBeUndefined()
  asked[2]?.yes({ id: 8, text: 'Fresh' })
  await fresh
  asked[1]?.yes({ id: 7, text: 'B' })
  await two
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A', 'B', 'Fresh', 'C'])
  expect(asked[3]?.before).toEqual({ id: 7, text: 'B' })
  asked[3]?.yes({ id: 7, text: 'C' })
  await three
  await turn()
  expect(asked.map((each) => each.value)).toEqual(['A', 'B', 'Fresh', 'C', 'D'])
  expect(asked[4]?.before).toEqual({ id: 7, text: 'C' })
  asked[4]?.yes({ id: 7, text: 'D' })
  await four
})
