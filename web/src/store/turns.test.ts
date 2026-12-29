import { expect, test } from 'vitest'
import { Lost } from './carrier.ts'
import { Turns } from './turns.ts'

test('a waiter that gives up leaves the turn for the next one', async () => {
  const turns = new Turns(1)
  expect(turns.take()).toBe(true)
  const first = new AbortController()
  const next = new AbortController()
  const leaves = turns.wait(first.signal)
  const stays = turns.wait(next.signal)
  first.abort()
  await expect(leaves).rejects.toBeInstanceOf(Lost)
  expect(turns.take()).toBe(false)
  turns.end()
  // The next one must have its turn already, even if it stops waiting now.
  next.abort()
  await expect(stays).resolves.toBeUndefined()
  expect(turns.take()).toBe(false)
})
