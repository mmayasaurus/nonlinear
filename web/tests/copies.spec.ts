import { mkdirSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, Nonlinear, test } from './nonlinear.ts'

// Each test works on a copy of a finished data folder. Only the tests here look at how that goes.

test.use({ issues: 5 })

const title = async (from: Nonlinear) => (await from.call({ view: { id: 'TST-1' } })).title

test('no test sees what another one changed, whatever becomes of its copy', async ({ nonlinear, finished }) => {
  const from = await finished.with(5)
  const before = await title(nonlinear)
  await nonlinear.call({ edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: before, to: 'Changed by a test' }] }] })
  expect(await title(nonlinear)).toBe('Changed by a test')
  // One that is made from the same folder after that, beside it.
  const scratch = join(nonlinear.folder, '../another')
  mkdirSync(scratch)
  const other = await Nonlinear.start(scratch, from)
  try {
    expect(await title(other)).toBe(before)
    expect(other.address).not.toBe(nonlinear.address)
    expect(other.withKey('')).not.toBe(nonlinear.withKey(''))
    // And the change was saved, also if nobody could say goodbye.
    await nonlinear.kill()
    await nonlinear.startAgain()
    expect(await title(nonlinear)).toBe('Changed by a test')
    expect(await title(other)).toBe(before)
  } finally {
    await other.stop()
  }
})

test('the agents work in folders of the copy, and nothing in it leads back to the finished one', async ({ nonlinear, finished }) => {
  const from = await finished.with(5)
  const agent = await nonlinear.asAgent('agent-a')
  const { session } = await agent.call('whoami')
  expect(session?.folder).toBe(join(nonlinear.folder, 'crew-1'))
  expect(statSync(join(nonlinear.folder, 'crew-1')).isDirectory()).toBe(true)
  const history = JSON.stringify(await nonlinear.call({ window: { history: { issue: null, before: null, limit: 200 } } }))
  expect(history).not.toContain(from)
})

test('a copy has its first backup from the beginning, so none is made while a test runs', async ({ nonlinear, finished }) => {
  const from = await finished.with(5)
  const backups = readdirSync(join(from, 'backups'))
  expect(backups).toHaveLength(1)
  // One that had begun would be finished before the server stops.
  await nonlinear.stop()
  expect(readdirSync(join(nonlinear.folder, 'backups'))).toEqual(backups)
})
