import type { Page, Route } from '@playwright/test'
import type { Store } from '../src/store/store.ts'
import type { Edit } from '../src/wire/Edit.ts'
import { MOST } from './gallery.ts'
import { expect, test, type Asks } from './nonlinear.ts'
import { letters } from './texts.ts'

// "Not saved" is never quiet: what the window says and asks when something isn't, with a real
// server. The page for development stands in for a screen.

test.use({ issues: 5 })

/** What a screen would do. It hears of nothing. */
const edit = (page: Page, edits: Edit[]) =>
  page.evaluate((all) => {
    const { store } = window as unknown as { store: Store }
    store.edit(JSON.parse(all) as Edit[]).catch(() => undefined)
  }, JSON.stringify(edits))

/** The bench has finished the first one long ago, so nobody works on it any more. */
const free = 'TST-3'
const change = (field: Edit['changes'][number]['field'], from: Edit['changes'][number]['from'], to: Edit['changes'][number]['to']) => [
  { what: { issue: free }, changes: [{ field, from, to }] },
]
const bar = (page: Page) => page.locator('.not-saved-bar')
const list = (page: Page) => page.getByRole('dialog', { name: 'Not saved' })
const here = (page: Page) => expect(page.getByText('here', { exact: true })).toBeVisible()

async function issue(asks: Asks) {
  return asks.call({ view: { id: free } })
}

test('something short that is refused is said once, with the server’s own sentence', async ({ nonlinear, openWindow }) => {
  // The browser writes down each answer that is a no.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { priority } = await issue(nonlinear)
  // From here on the test says what time it is.
  await page.clock.install()
  await edit(page, change('priority', priority, 9))
  const said = page.locator('.toast')
  await expect(said).toContainText('The priority of TST-3 isn’t saved.')
  await expect(said.locator('.toast-note')).not.toHaveText('')
  await expect(bar(page)).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { store: Store }).store.hasUnsaved())).toBe(false)
  // Whoever looked elsewhere for a while still finds it: nothing else in the window says it.
  await page.clock.fastForward('05:00')
  await expect(said).toContainText('The priority of TST-3 isn’t saved.')
  await said.getByRole('button', { name: 'Close' }).click()
  await expect(said).toHaveCount(0)
})

test('a text that is refused stays, until it is saved or let go', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  const long = 'Much too long. '.repeat(100)
  await edit(page, change('title', title, long))
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await expect(list(page).getByRole('heading', { name: 'The title of TST-3' })).toBeVisible()
  await expect(list(page)).toContainText(long.trim())
  // Closing decides nothing.
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await list(page).getByRole('button', { name: 'Save it again' }).click()
  // It is refused again, and is still there.
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await list(page).getByRole('button', { name: 'Let it go' }).click()
  await expect(list(page)).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  expect((await issue(nonlinear)).title).toBe(title)
})

test('a very long text comes in parts, and all of it can be reached', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  const log = Array.from({ length: 3_000 }, (_, i) => `Line ${String(i)} of a log.\n`).join('')
  await edit(page, change('title', title, log))
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  const text = list(page).getByRole('group', { name: 'The title of TST-3: title' })
  await expect(text).toContainText('Line 1000 of a log.')
  await expect(text).not.toContainText('Line 2999 of a log.')
  await expect(text).toContainText('This is only the beginning.')
  await text.getByRole('button', { name: /^Show the other [\d,]+ characters$/ }).click()
  await expect(text.getByRole('button')).toHaveCount(0)
  expect(await text.evaluate((box) => box.textContent)).toBe(log)
})

test('no text holds the window up when the list opens', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  await edit(page, change('title', title, letters(0, 200_000)['vowel signs and bengali'] ?? ''))
  const look = bar(page).getByRole('button', { name: 'Look at it' })
  await look.focus()
  const took = await look.evaluate(async (button) => {
    const began = performance.now()
    ;(button as HTMLElement).click()
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    return performance.now() - began
  })
  expect(took).toBeLessThan(MOST)
  await expect(list(page)).toContainText('This is only the beginning.')
})

test('two texts: both are shown with who it was, and either can win, or both', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id: free, anyway: true, with: [] } })
  const { description } = await issue(nonlinear)
  await agent.call({ edit: change('description', description, 'By the agent.') })
  // Nobody is typing, so it is asked at once.
  await edit(page, change('description', description, 'By me.'))
  const both = page.getByRole('alertdialog', { name: 'agent-a changed the description before you' })
  await expect(both.getByRole('region', { name: 'There now' })).toContainText('By the agent.')
  await expect(both.getByRole('region', { name: 'Yours' })).toContainText('By me.')
  // Without an answer nothing is lost.
  await page.keyboard.press('Escape')
  await expect(both).toHaveCount(0)
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await both.getByRole('button', { name: /Put both in/ }).click()
  await expect(both).toHaveCount(0)
  await expect.poll(async () => (await issue(nonlinear)).description).toBe('By the agent.\n\nBy me.')
  // Another time theirs wins, and mine is a draft.
  await edit(page, change('description', description, 'By me again.'))
  await page.getByRole('alertdialog').getByRole('button', { name: 'Keep what’s there' }).click()
  await expect
    .poll(() => nonlinear.call({ window: 'drafts' }))
    .toMatchObject([{ key: 'draft.TST-3.description', value: { text: 'By me again.' } }])
  await expect(bar(page)).toHaveCount(0)
})

test('two short values are two buttons, and one press decides', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { priority } = await issue(nonlinear)
  await nonlinear.call({ edit: change('priority', priority, 1) })
  await edit(page, change('priority', priority, 3))
  const both = page.getByRole('alertdialog', { name: 'You changed the priority in another window' })
  await expect(both.getByRole('button', { name: /^Keep Urgent/ })).toBeVisible()
  await both.getByRole('button', { name: /^Change it to Medium/ }).click()
  await expect(both).toHaveCount(0)
  await expect.poll(async () => (await issue(nonlinear)).priority).toBe(3)
})

test('whoever is typing isn’t interrupted by a question', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  await nonlinear.call({ edit: change('title', title, 'By somebody else') })
  const field = page.getByRole('textbox', { name: 'A comment' })
  await field.pressSequentially('Half a ')
  await edit(page, change('title', title, 'Mine'))
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await page.keyboard.type('sentence')
  await expect(field).toHaveValue('Half a sentence')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Use mine' }).click()
  await expect.poll(async () => (await issue(nonlinear)).title).toBe('Mine')
})

test('while Nonlinear is away the window says how much is only here', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  await edit(page, change('title', title, 'Typed meanwhile'))
  await expect(bar(page)).toContainText('1 change is only in this window until Nonlinear answers')
  await nonlinear.startAgain()
  await expect(bar(page)).toHaveCount(0)
  // Now it is on its way.
  await expect.poll(async () => (await issue(nonlinear)).title).toBe('Typed meanwhile')
})

test('after going back to a backup nothing typed goes there by itself', async ({ nonlinear, openWindow }) => {
  const before = await nonlinear.copyData()
  const { title } = await issue(nonlinear)
  await nonlinear.call({ edit: change('title', title, 'After the backup') })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('row', { name: free })).toContainText('After the backup')
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  await edit(page, change('title', 'After the backup', 'Typed meanwhile'))
  await nonlinear.startAgain({ folder: before })
  await here(page)
  await expect(page.getByRole('row', { name: free })).toContainText(title)
  await expect(bar(page)).toContainText('1 change isn’t saved')
  expect((await issue(nonlinear)).title).toBe(title)
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await expect(list(page)).toContainText('such as from a backup')
  await expect(list(page)).toContainText('Typed meanwhile')
  await list(page).getByRole('button', { name: 'Save it again' }).click()
  await expect.poll(async () => (await issue(nonlinear)).title).toBe('Typed meanwhile')
})

test('a window that is over keeps what is only in it, to be copied', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  await edit(page, change('title', title, 'Typed too late'))
  await nonlinear.startAgain({ key: `nlw_${'b'.repeat(43)}` })
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await expect(list(page)).toContainText('Typed too late')
  await expect(list(page)).toContainText('Copy it before you close the window')
  await expect(list(page).getByRole('button', { name: 'Save it again' })).toHaveCount(0)
  expect((await issue(nonlinear)).title).toBe(title)
})

test('what a screen shows by itself isn’t said twice, and comes up once that is gone', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const field = page.getByRole('textbox', { name: 'The title of TST-1', exact: true })
  await field.fill('Much too long. '.repeat(100))
  await field.press('Enter')
  await expect(page.getByLabel('What isn’t saved of TST-1')).toHaveText(/^refused: .+/)
  await expect(bar(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(bar(page)).toContainText('1 change isn’t saved')
})

test('a form says itself why it was refused, and a form that is gone leaves it to the window', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const form = page.getByRole('group', { name: 'A new team' })
  const open = page.getByRole('button', { name: 'Add a team' })
  const add = async (name: string) => {
    await form.getByRole('textbox').fill(name)
    await form.getByRole('button', { name: 'Add it' }).click()
  }
  await open.click()
  await add('TST')
  await expect(form.getByRole('alert')).not.toHaveText('')
  await expect(bar(page)).toHaveCount(0)
  // Closed on purpose: nobody has to hear of it again.
  await form.getByRole('button', { name: 'Not now' }).click()
  await expect(form).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  // Another try after a no, and it closes by itself.
  await open.click()
  await add('TST')
  await expect(form.getByRole('alert')).not.toHaveText('')
  await add('NEW')
  await expect(form).toHaveCount(0)
  expect((await nonlinear.call({ window: 'basics' })).teams.map(({ prefix }) => prefix)).toEqual(['NEW', 'TST'])
  // It goes before anybody has read why.
  await open.click()
  await add('TST')
  await expect(form.getByRole('alert')).not.toHaveText('')
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(form).toHaveCount(0)
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await expect(list(page).getByRole('heading', { name: 'A new team' })).toBeVisible()
})

test('the Mac’s menu doesn’t take a window away from what isn’t saved', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  // Whoever gets a `true` loads the address: see `go` in crates/app/src/app.rs.
  const mayGo = () =>
    page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail: '/licenses' })))
  expect(await mayGo()).toBe(true)
  await expect(page.locator('.toast')).toHaveCount(0)
  const { title } = await issue(nonlinear)
  await edit(page, change('title', title, 'Much too long. '.repeat(100)))
  await expect(bar(page)).toBeVisible()
  expect(await mayGo()).toBe(false)
  await expect(page.locator('.toast')).toContainText('something in it isn’t saved yet')
})

test('what a form has sent while Nonlinear is away is in the bar, and saved later', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  await page.getByRole('button', { name: 'Add a team' }).click()
  const form = page.getByRole('group', { name: 'A new team' })
  await form.getByRole('textbox').fill('NEW')
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  await form.getByRole('button', { name: 'Add it' }).click()
  await expect(bar(page)).toContainText('1 change is only in this window until Nonlinear answers')
  await nonlinear.startAgain()
  // It closes by itself once the team is there.
  await expect(form).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  expect((await nonlinear.call({ window: 'basics' })).teams).toHaveLength(2)
})

test('two lists of lines: both are shown, each line by itself', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  // Only the owner changes what counts as done: here, in another window.
  const lines = (await issue(nonlinear)).done_means.map(({ id, text }) => ({ id, text }))
  await nonlinear.call({ edit: change('done_means', lines, [{ text: 'The other window’s line' }]) })
  await edit(page, change('done_means', lines, [{ text: 'My first line' }, { text: 'My second line' }]))
  const both = page.getByRole('alertdialog', { name: 'You changed the list of what done means in another window' })
  await expect(both.getByRole('region', { name: 'There now' })).toContainText('The other window’s line')
  await expect(both.getByRole('region', { name: 'Yours' })).toContainText('My first line')
  await expect(both.getByRole('region', { name: 'Yours' })).toContainText('My second line')
  // Theirs stays, and my lines are a draft.
  await both.getByRole('button', { name: 'Keep what’s there' }).click()
  await expect
    .poll(async () => (await nonlinear.call({ window: 'drafts' })).map(({ key, value }) => ({ key, value })))
    .toEqual([{ key: 'draft.TST-3.done_means', value: { from: '', text: 'My first line\nMy second line' } }])
  expect((await issue(nonlinear)).done_means.map(({ text }) => text)).toEqual(['The other window’s line'])
})

test('letting words go is one press, and can be taken back for a while', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  const long = 'Much too long. '.repeat(100)
  await edit(page, change('title', title, long))
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await list(page).getByRole('button', { name: 'Let it go' }).click()
  await expect(list(page)).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  const said = page.locator('.toast')
  await expect(said).toContainText('The title of TST-3 was let go.')
  await said.getByRole('button', { name: 'Undo' }).click()
  // It is back as it was, with its words.
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Look at it' }).click()
  await expect(list(page)).toContainText(long.trim())
  await list(page).getByRole('button', { name: 'Let it go' }).click()
  await expect(bar(page)).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { store: Store }).store.hasUnsaved())).toBe(false)
})

test('a form that is sent twice before the answer is there sends one thing', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const held: Route[] = []
  await page.route('**/v1/call', (route) => {
    if (!JSON.stringify(route.request().postDataJSON()).includes('add_team')) return route.continue()
    held.push(route)
    return undefined
  })
  await page.getByRole('button', { name: 'Add a team' }).click()
  const field = page.getByRole('group', { name: 'A new team' }).getByRole('textbox', { name: 'Its prefix' })
  await field.fill('NEW')
  // Enter twice, as somebody does who sees nothing happen at once.
  await field.press('Enter')
  await field.press('Enter')
  await expect.poll(() => held.length).toBe(1)
  await held[0]?.continue()
  await expect(page.getByRole('group', { name: 'A new team' })).toHaveCount(0)
  expect(held).toHaveLength(1)
  const { teams } = await nonlinear.call({ window: 'basics' })
  expect(teams.filter(({ prefix }) => prefix === 'NEW')).toHaveLength(1)
})
