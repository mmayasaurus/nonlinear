import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page, Route } from '@playwright/test'
import type { Store } from '../src/store/store.ts'
import type { Edit } from '../src/wire/Edit.ts'
import { expect, test } from './nonlinear.ts'

// Before the app closes a window, and before it quits, it asks the page whether everything in
// it is saved. This is the page's side of that, asked with the app's own script and answered by
// a real store with a real server. The app's side is in crates/app/tests/tries.rs.

test.use({ issues: 5 })

/** The function that the app runs in a page: see crates/app/src/leaving.rs. */
const asks = readFileSync(join(import.meta.dirname, '../../crates/app/src/leaving.js'), 'utf8').trim()
const asked = (page: Page, how: 'begin' | 'ask' | 'stayed' | 'last', closing = false) =>
  page.evaluate<string>(`(${asks})(${JSON.stringify(how)}, ${JSON.stringify(closing)})`)

/** The bench has finished the first one long ago, so nobody works on it any more. */
const free = 'TST-3'
const change = (field: Edit['changes'][number]['field'], from: Edit['changes'][number]['from'], to: Edit['changes'][number]['to']): Edit[] => [
  { what: { issue: free }, changes: [{ field, from, to }] },
]
/** What a screen would do. It hears of nothing. */
const edit = (page: Page, edits: Edit[]) =>
  page.evaluate((all) => {
    const { store } = window as unknown as { store: Store }
    store.edit(JSON.parse(all) as Edit[]).catch(() => undefined)
  }, JSON.stringify(edits))

const here = (page: Page) => expect(page.getByText('here', { exact: true })).toBeVisible()
const bar = (page: Page) => page.locator('.not-saved-bar')

interface Sent {
  request_id: string
  op: { edit?: Edit[] }
}
const sentBy = (route: Route) => route.request().postDataJSON() as Sent

/** Holds back every edit, so that the test says when it arrives. */
async function holdEdits(page: Page): Promise<Route[]> {
  const held: Route[] = []
  await page.route('**/v1/call', (route) => {
    if (sentBy(route).op.edit === undefined) return route.continue()
    held.push(route)
    return undefined
  })
  return held
}

test('a window with nothing unsaved may go, and a page without a store has nothing to say', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  expect(await asked(page, 'begin')).toBe('done')
  const empty = await page.context().newPage()
  expect(await empty.evaluate<string>(`(${asks})("begin")`)).toBe('none')
})

test('after the last answer when going back, no letter can arrive before the window goes', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const field = page.getByRole('textbox', { name: 'A comment' })
  await field.focus()
  expect(await asked(page, 'begin')).toBe('done')
  await expect(field).toBeFocused()
  for (const how of ['begin', 'ask'] as const) {
    await field.focus()
    expect(await asked(page, how, true)).toBe('done')
    await page.keyboard.type('late')
    // The focus stays where it is, so that nothing is sent because a field was left.
    await expect(field).toBeFocused()
    // If the answer took too long to arrive, the window stays and takes letters again.
    await asked(page, 'stayed', true)
    await expect(field).toHaveValue('')
  }
  await field.focus()
  await page.keyboard.type('here')
  await expect(field).toHaveValue('here')
})

test('what is on its way gets there in its order while the app waits, and then the window may go', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const { title } = await nonlinear.call({ view: { id: free } })
  const held = await holdEdits(page)
  await edit(page, change('title', title, 'First'))
  await edit(page, change('title', 'First', 'Second'))
  expect(await asked(page, 'begin')).toBe('saving')
  // The second one waits for the answer to the first, so they can't arrive the wrong way round.
  await expect.poll(() => held.length).toBe(1)
  expect(await asked(page, 'ask')).toBe('saving')
  await held[0]?.continue()
  await expect.poll(() => held.length).toBe(2)
  expect(JSON.stringify(held[1] && sentBy(held[1]).op)).toContain('"from":"First","to":"Second"')
  await held[1]?.continue()
  await expect.poll(() => asked(page, 'ask')).toBe('done')
  expect((await nonlinear.call({ view: { id: free } })).title).toBe('Second')
})

test('a no at the last moment is heard: the window says that it needs somebody, and shows why', async ({ nonlinear, openWindow }) => {
  // The browser writes down each answer that is a no.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title, priority } = await nonlinear.call({ view: { id: free } })
  // Somebody else is first.
  await nonlinear.call({ edit: change('title', title, 'Theirs') })
  await edit(page, change('title', title, 'Mine'))
  await asked(page, 'begin')
  await expect.poll(() => asked(page, 'ask')).toBe('needs_you')
  await page.getByRole('button', { name: 'Use mine' }).click()
  await expect.poll(() => asked(page, 'begin')).toBe('done')

  // Something short is said once and is gone from the list. If the no comes while the window is
  // about to close, the window stays for it all the same.
  const held = await holdEdits(page)
  await edit(page, change('priority', priority, 9))
  expect(await asked(page, 'begin')).toBe('saving')
  await held[0]?.continue()
  await expect.poll(() => asked(page, 'ask')).toBe('needs_you')
  await expect(page.locator('.toast')).toContainText('The priority of TST-3 isn’t saved.')
  expect(await asked(page, 'ask')).toBe('needs_you')
  // Whoever closes it once more has seen it.
  expect(await asked(page, 'begin')).toBe('done')
})

test('a window that stays because something took too long says so in its bar', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const { title } = await nonlinear.call({ view: { id: free } })
  const held = await holdEdits(page)
  await edit(page, change('title', title, 'Mine'))
  expect(await asked(page, 'begin')).toBe('saving')
  await expect(bar(page)).toHaveCount(0)
  expect(await asked(page, 'stayed')).toBe('saving')
  await expect(bar(page)).toContainText('1 change is only in this window until Nonlinear responds')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  const list = page.getByRole('dialog', { name: 'Not saved' })
  await expect(list).toContainText('Nonlinear hasn’t confirmed the save. This window keeps your change and retries automatically.')
  await expect(list.getByRole('button', { name: 'Discard change' })).toHaveCount(0)
  await held[0]?.continue()
  await expect(list).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  expect(await asked(page, 'begin')).toBe('done')
})

test('who leaves all the same has what was written put into its draft, and the server gets that', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const { title } = await nonlinear.call({ view: { id: free } })
  await holdEdits(page)
  await edit(page, change('title', title, 'What I wrote'))
  await page.evaluate((id) => {
    const { store } = window as unknown as { store: Store }
    store.call({ comment: { id, body: 'And a comment' } }).catch(() => undefined)
  }, free)
  await asked(page, 'last')
  await expect.poll(() => asked(page, 'last')).toBe('done')
  const drafts = await nonlinear.call({ window: 'drafts' })
  expect(drafts.find(({ key }) => key === `draft.${free}.title`)?.value).toEqual({ from: title, text: 'What I wrote' })
})

test('a page that is thrown away sends edits that were never sent as one, and goes on as before if it stays after all', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const { title, priority } = await nonlinear.call({ view: { id: free } })
  const held = await holdEdits(page)
  await edit(page, change('priority', priority, 1))
  await edit(page, change('title', title, 'First'))
  await edit(page, change('title', 'First', 'Second'))
  await expect.poll(() => held.length).toBe(1)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await expect.poll(() => held.length).toBe(3)
  const [first, again, one] = held.map(sentBy)
  // The same request once more, and the two that waited as one.
  expect(again?.request_id).toBe(first?.request_id)
  expect(JSON.stringify(one?.op)).toContain(`"from":${JSON.stringify(title)},"to":"Second"`)
  // They arrive the other way round.
  for (const route of [...held].reverse()) await route.continue()
  await page.unroute('**/v1/call')
  await expect(page.getByRole('row', { name: free })).toContainText('Second')
  await expect.poll(() => page.evaluate(() => (window as unknown as { store: Store }).store.hasUnsaved())).toBe(false)
  const history = await nonlinear.call({ window: { history: { by: 'everyone', issue: free, before: null, limit: 50 } } })
  expect(history.filter(({ what }) => what === 'issue.title').map(({ after }) => after)).toEqual(['Second'])
  expect((await nonlinear.call({ view: { id: free } })).priority).toBe(1)
})
