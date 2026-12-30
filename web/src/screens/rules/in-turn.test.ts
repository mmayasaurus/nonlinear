import { expect, test } from 'vitest'
import { saveHandOnsInTurn, saveInTurn } from './in-turn.ts'
import type { RuleDraft } from './made-of.ts'

const draft = (name: string, more: Partial<RuleDraft> = {}): RuleDraft => ({ id: null, name, only_if: [], then: [], before: null, from: null, ...more })

/** A server that answers when the test says so. */
function slow() {
  const asked: { draft: RuleDraft; yes: (id: number) => void; no: () => void }[] = []
  const save = (sent: RuleDraft) => new Promise<number>((yes, no) => { asked.push({ draft: sent, yes, no: () => { no(new Error('No.')) } }) })
  return { asked, save }
}
const turn = () => new Promise((resolve) => setTimeout(resolve, 0))

test('the next one waits, goes on from what was saved, and is the same rule', async () => {
  const { asked, save } = slow()
  const first = saveInTurn('rules-1', 'new', draft('Mine', { before: 3 }), save)
  const second = saveInTurn('rules-1', 'new', draft('Mine, and more', { before: 3 }), save)
  const other = saveInTurn('rules-2', 'new', draft('Of another team'), save)
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['Mine', 'Of another team'])
  asked[0]?.yes(7)
  await expect(first).resolves.toBe(7)
  await turn()
  // It has its number, and its place is saved already.
  expect(asked[2]?.draft).toMatchObject({ id: 7, name: 'Mine, and more', before: null, from: { name: 'Mine', on: true } })
  // From here on it is gone on with under its number.
  const third = saveInTurn('rules-1', '7', draft('Mine, and still more', { id: 7 }), save)
  await turn()
  expect(asked).toHaveLength(3)
  asked[2]?.yes(7)
  await second
  await turn()
  expect(asked[3]?.draft).toMatchObject({ id: 7, from: { name: 'Mine, and more' } })
  asked[3]?.yes(7)
  await third
  asked[1]?.yes(1)
  await other
})

test('the same words go out once, and after a no the next one goes out as it was written', async () => {
  const { asked, save } = slow()
  const both = [saveInTurn('rules-1', '2', draft('Mine', { id: 2 }), save), saveInTurn('rules-1', '2', draft('Mine ', { id: 2 }), save)]
  await turn()
  asked[0]?.yes(2)
  await expect(Promise.all(both)).resolves.toEqual([2, 2])
  expect(asked).toHaveLength(1)

  const refused = saveInTurn('rules-1', '2', draft('A', { id: 2 }), save).catch(() => 'no')
  const next = saveInTurn('rules-1', '2', draft('B', { id: 2 }), save)
  await turn()
  asked[1]?.no()
  await expect(refused).resolves.toBe('no')
  await turn()
  expect(asked[2]?.draft).toEqual(draft('B', { id: 2 }))
  asked[2]?.yes(2)
  await next
  // Nothing waits for what is over.
  const last = saveInTurn('rules-1', '2', draft('C', { id: 2 }), save)
  await turn()
  expect(asked[3]?.draft).toEqual(draft('C', { id: 2 }))
  asked[3]?.yes(2)
  await last
})

test('a fourth save waits for the third, and goes on from it', async () => {
  const { asked, save } = slow()
  const first = saveInTurn('rules-1', '2', draft('A', { id: 2 }), save)
  const second = saveInTurn('rules-1', '2', draft('B', { id: 2 }), save)
  const third = saveInTurn('rules-1', '2', draft('C', { id: 2 }), save)
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A'])
  asked[0]?.yes(2)
  await first
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A', 'B'])
  // While the second is on its way, the third is already waiting behind it.
  const fourth = saveInTurn('rules-1', '2', draft('D', { id: 2 }), save)
  await turn()
  expect(asked).toHaveLength(2)
  asked[1]?.yes(2)
  await second
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A', 'B', 'C'])
  expect(asked[2]?.draft).toMatchObject({ id: 2, name: 'C', from: { name: 'B' } })
  asked[2]?.yes(2)
  await third
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A', 'B', 'C', 'D'])
  expect(asked[3]?.draft).toMatchObject({ id: 2, name: 'D', from: { name: 'C' } })
  asked[3]?.yes(2)
  await fourth
})

test('a fourth save under a new rule’s number still waits for the third that was queued before it', async () => {
  const { asked, save } = slow()
  const first = saveInTurn('rules-1', 'new', draft('A'), save)
  const second = saveInTurn('rules-1', 'new', draft('B'), save)
  const third = saveInTurn('rules-1', 'new', draft('C'), save)
  await turn()
  asked[0]?.yes(7)
  await expect(first).resolves.toBe(7)
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A', 'B'])
  const fourth = saveInTurn('rules-1', '7', draft('D', { id: 7 }), save)
  await turn()
  expect(asked).toHaveLength(2)
  asked[1]?.yes(7)
  await second
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A', 'B', 'C'])
  expect(asked[2]?.draft).toMatchObject({ id: 7, name: 'C', from: { name: 'B' } })
  asked[2]?.yes(7)
  await third
  await turn()
  expect(asked.map((one) => one.draft.name)).toEqual(['A', 'B', 'C', 'D'])
  expect(asked[3]?.draft).toMatchObject({ id: 7, name: 'D', from: { name: 'C' } })
  asked[3]?.yes(7)
  await fourth
})

test('three queued saves of a new rule never create a second rule when the second save is refused', async () => {
  const { asked, save } = slow()
  const first = saveInTurn('rules-1', 'new', draft('A', { before: 3 }), save)
  const second = saveInTurn('rules-1', 'new', draft('B', { before: 3 }), save).catch(() => 'no')
  const third = saveInTurn('rules-1', 'new', draft('C', { before: 3 }), save)
  await turn()
  expect(asked[0]?.draft).toMatchObject({ id: null, name: 'A', before: 3 })
  asked[0]?.yes(7)
  await expect(first).resolves.toBe(7)
  await turn()
  expect(asked[1]?.draft).toMatchObject({ id: 7, name: 'B', before: null, from: { name: 'A' } })
  asked[1]?.no()
  await expect(second).resolves.toBe('no')
  await turn()
  expect(asked[2]?.draft).toMatchObject({ id: 7, name: 'C', before: null, from: { name: 'A' } })
  asked[2]?.yes(7)
  await expect(third).resolves.toBe(7)
})

function slowHandOns() {
  const asked: { count: number; from: number; yes: () => void; no: () => void }[] = []
  const save = (count: number, from: number) => new Promise<void>((yes, no) => {
    asked.push({ count, from, yes, no: () => { no(new Error('No.')) } })
  })
  return { asked, save }
}

test('hand-on saves wait in turn, rebase after a refusal, and still catch an outside change', async () => {
  const { asked, save } = slowHandOns()
  // 3 -> 4 -> 5: first is refused, so second starts from 3 instead of 4.
  const first = saveHandOnsInTurn('rules-1 hand on', 4, 3, save).catch(() => 'no')
  const second = saveHandOnsInTurn('rules-1 hand on', 5, 3, save)
  const third = saveHandOnsInTurn('rules-1 hand on', 6, 3, save)
  await turn()
  expect(asked.map(({ count, from }) => [count, from])).toEqual([[4, 3]])
  asked[0]?.no()
  await expect(first).resolves.toBe('no')
  await turn()
  expect(asked.map(({ count, from }) => [count, from])).toEqual([[4, 3], [5, 3]])
  asked[1]?.yes()
  await second
  await turn()
  // 5 succeeded, so 6 goes on from 5; a duplicate of 6 is skipped.
  expect(asked.map(({ count, from }) => [count, from])).toEqual([[4, 3], [5, 3], [6, 5]])
  const dup = saveHandOnsInTurn('rules-1 hand on', 6, 3, save)
  // A stale draft whose `from` was never part of this line keeps its own `from`.
  const stale = saveHandOnsInTurn('rules-1 hand on', 8, 2, save)
  asked[2]?.yes()
  await third
  await dup
  await turn()
  expect(asked.map(({ count, from }) => [count, from])).toEqual([[4, 3], [5, 3], [6, 5], [8, 2]])
  asked[3]?.yes()
  await stale
})
