import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { type Locator, type Page, type Route } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, type Asks, type Nonlinear } from './nonlinear.ts'

// What the tests of the real screens have in common.

/** The window starts listening for keys in an effect after the first paint. */
export async function waitForKeys(first: Locator) {
  await expect(first).toBeVisible()
  const page = first.page()
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0))))
}

export const plan = 'case "$1" in --version) echo "2.1.0"; exit;; esac\necho \'{"loggedIn": true, "authMethod": "claude.ai"}\''
export const noPlan = 'case "$1" in --version) echo "2.1.0"; exit;; esac\necho \'{"loggedIn": false, "authMethod": "none"}\'; exit 1'

export const asks = (title: string, more: Partial<NewIssue> = {}): NewIssue => ({
  team: 'TST', title, description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [],
  done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [], ...more,
})
export const file = (call: Asks['call'], title: string, more?: Partial<NewIssue>) => call({ create: { issue: asks(title, more), anyway: true } })
/** Saves a file as an agent's program does, and puts it on an issue. */
export async function attach(nonlinear: Nonlinear, to: string, name: string, content: string | Buffer, by: Asks = nonlinear) {
  // Nobody can attach what somebody else has only uploaded.
  const key = by.key ?? new URL(nonlinear.withKey()).hash.slice('#key='.length)
  const response = await fetch(`${nonlinear.address}/v1/blobs`, { method: 'PUT', headers: { Authorization: `Bearer ${key}` }, body: new Uint8Array(Buffer.from(content)) })
  const { ok: { sha } } = (await response.json()) as { ok: { sha: string } }
  return by.call({ attach: { issue: to, name, sha } })
}
export const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
export const column = (page: Page, name: string) => page.locator('.issue-column').filter({ has: page.getByRole('heading', { level: 2, name }) })
/** What the server has. */
export const there = (nonlinear: Nonlinear, id: string) => nonlinear.call({ view: { id } })
export const has = (nonlinear: Nonlinear, id: string) => ({
  toBe: (what: Partial<Awaited<ReturnType<typeof there>>>) => expect.poll(() => there(nonlinear, id)).toMatchObject(what),
})
export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, level: 1 })
/** In whatever menu is open. */
export const choose = async (page: Page, name: string) => {
  const line = page.locator('.pop').getByRole('menuitemradio', { name }).or(page.locator('.pop').getByRole('menuitemcheckbox', { name }))
  // What has just come up under a pointer that hasn't moved takes no press.
  await page.mouse.move(3, 3)
  await line.click()
}
export const statusNamed = async (nonlinear: Nonlinear, name: string) => {
  const { teams } = await nonlinear.call({ window: 'basics' })
  const found = teams[0]?.statuses.find((one) => one.name === name)?.id
  if (found === undefined) throw new Error(`There is no status ${name}`)
  return found
}
/** One that was finished so long ago that no window has it by itself. Do this before a window opens. */
export async function finishedLongAgo(nonlinear: Nonlinear, title: string) {
  const [todo, done] = [await statusNamed(nonlinear, 'To do'), await statusNamed(nonlinear, 'Done')]
  const id = await file(nonlinear.call, title, { status: todo })
  await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'status', from: todo, to: done }] }] })
  await nonlinear.stop()
  const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
  database.prepare('UPDATE issues SET finished_at = finished_at - ?').run(15 * 24 * 60 * 60_000)
  database.close()
  await nonlinear.startAgain()
  return id
}
/** Moves an issue to the first status of a kind, as the owner. */
export async function moveTo(nonlinear: Nonlinear, id: string, kind: string) {
  const { status, team } = await there(nonlinear, id)
  const statuses = (await nonlinear.call({ window: 'basics' })).teams.find(({ prefix }) => prefix === team)?.statuses ?? []
  const [from, to] = [statuses.find(({ name }) => name === status)?.id, statuses.find((one) => one.kind === kind)?.id]
  if (from === undefined || to === undefined) throw new Error(`There is no way from ${status} to ${kind}`)
  await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'status', from, to }] }] })
}
/** Changes the past, while the server is stopped: no test can wait for days. */
export async function inThePast(nonlinear: Nonlinear, change: (database: DatabaseSync) => void) {
  await nonlinear.stop()
  const database = new DatabaseSync(join(nonlinear.folder, 'nonlinear.db'), { timeout: 5_000 })
  try {
    change(database)
  } finally {
    database.close()
  }
  await nonlinear.startAgain()
}
/** Two issues that somebody can take. */
export async function two(nonlinear: Nonlinear) {
  const todo = await statusNamed(nonlinear, 'To do')
  const first = await file(nonlinear.call, 'Dye the wool', { status: todo })
  const second = await file(nonlinear.call, 'Card the fleece', { status: todo })
  return { first, second }
}

export const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
export const part = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
export const fact = (page: Page, name: string) => page.locator(`[data-fact=${name}]`)
export const pathOf = (page: Page) => new URL(page.url()).pathname

/** Holds a call that has these words, until the test says what becomes of it: `on` lets it go,
    `no` refuses it, `lost` breaks the connection. With `reach` the server gets it at once, and
    only its answer waits. `times`: so many of them are held, and all others go on. */
export async function hold(page: Page, words: string, { reach = false, times = 1 } = {}) {
  type How = 'on' | 'no' | 'lost'
  let go!: (how: How) => void
  const said = new Promise<How>((resolve) => { go = resolve })
  let count = 0
  await page.route('**/v1/call', async (route: Route) => {
    if (!(route.request().postData() ?? '').includes(words) || ++count > times) return route.fallback()
    const got = reach ? await route.fetch() : undefined
    const how = await said
    // Whoever asked may be gone by then.
    const nobody = () => undefined
    if (how === 'no') return route.fulfill({ status: 400, json: { stand_down: null, message: 'The test said no.', detail: null, notice: null } }).catch(nobody)
    if (how === 'lost') return route.abort().catch(nobody)
    return (got ? route.fulfill({ response: got }) : route.continue()).catch(nobody)
  })
  return { go, isHeld: () => expect.poll(() => count).toBeGreaterThan(0), count: () => count }
}

/** The server does what the next call with these words says, and then says that it broke. */
export async function breaks(page: Page, words: string) {
  let isDone = false
  await page.route('**/v1/call', async (route) => {
    if (isDone || !(route.request().postData() ?? '').includes(words)) return route.fallback()
    isDone = true
    await route.fetch()
    await route.fulfill({ status: 500, json: { stand_down: null, message: 'It broke.', detail: null, notice: null } })
  })
}
