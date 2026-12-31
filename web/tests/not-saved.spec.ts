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

async function endClaim(nonlinear: Asks) {
  const { claim } = await issue(nonlinear)
  const had = claim && { crew: claim.crew, since: claim.since }
  await nonlinear.call({ owner: { end_claim: { id: free, move_to: null, had } } })
}

/** An agent changes a field of the free issue, and lets the issue go again. */
async function changedBy(nonlinear: Asks & { asAgent: (name: string) => Promise<Asks> }, name: string, field: 'title' | 'description', from: string, to: string) {
  const agent = await nonlinear.asAgent(name)
  await agent.call({ claim: { id: free, anyway: true, with: [] } })
  await agent.call({ edit: change(field, from, to) })
  await endClaim(nonlinear)
}

test('Change anyway joins labels after the preview changed', async ({ nonlinear, openWindow }) => {
  const label = (name: string, group: string | null) =>
    nonlinear.call({ owner: { add_label_to_team: { team: 'TST', name, group, color: null } } })
  const from = await label('Old size', null)
  const into = await label('Large', 'Size for joining')
  const small = await label('Small', 'Size for joining')
  const preview = await nonlinear.call({ window: { before_join: { from, into } } })
  await nonlinear.call({ edit: change('labels', null, { add: [from, small], remove: [] }) })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  await page.evaluate((join) => {
    const { store } = window as unknown as { store: Store }
    store.call({ owner: { join_labels: join } }).catch(() => undefined)
  }, { from, into, seen: preview.mark })
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('1 issue has multiple labels in this group.')
  await question.getByRole('button', { name: 'Change anyway' }).click()
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).labels.some(({ id }) => id === from)).toBe(false)
  await expect(question).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
})

test('a claim that came after the press is named and ends only after a yes', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id: free, anyway: true, with: [] } })
  const view = await issue(nonlinear)
  const { teams } = await nonlinear.call({ window: 'basics' })
  const statuses = teams.find(({ prefix }) => prefix === view.team)?.statuses
  const from = statuses?.find(({ name }) => name === view.status)
  const to = statuses?.find(({ kind }) => kind === 'todo')
  if (!from || !to) throw new Error('The two statuses are missing.')
  await edit(page, change('status', from.id, to.id))
  const question = page.getByRole('alertdialog', { name: 'agent-a has TST-3 now' })
  await expect(question).toContainText('This will end the claim.')
  expect((await issue(nonlinear)).claim?.crew).toBe('agent-a')
  await question.getByRole('button', { name: 'Change it to ' + to.name }).click()
  await expect.poll(async () => (await issue(nonlinear)).claim).toBeNull()
  await expect(question).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
})

test('something short that is refused is said once, with the server’s own sentence', async ({ nonlinear, openWindow }) => {
  // The browser writes down each answer that is a no.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { priority } = await issue(nonlinear)
  // From here on the test says what time it is.
  await page.clock.install()
  await edit(page, change('priority', priority, 9))
  const said = page.locator('.toast')
  await expect(said).toContainText('Not saved: The priority of TST-3.')
  await expect(said.locator('.toast-note')).not.toHaveText('')
  await expect(bar(page)).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { store: Store }).store.hasUnsaved())).toBe(false)
  // Whoever looked elsewhere for a while still finds it: nothing else in the window says it.
  await page.clock.fastForward('05:00')
  await expect(said).toContainText('Not saved: The priority of TST-3.')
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page).getByRole('heading', { name: 'The title of TST-3' })).toBeVisible()
  await expect(list(page)).toContainText(long.trim())
  // It doesn't promise more than is so.
  await expect(list(page)).toContainText('This window holds changes until you save or discard them. Closing it sooner could lose those changes.')
  // Closing decides nothing.
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await expect(bar(page)).toContainText('1 change isn’t saved')
  // So soon after the first, a press at the same place is the second half of a double one.
  await page.mouse.move(5, 5)
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  // It is refused again, and is still there.
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await list(page).getByRole('button', { name: 'Discard change' }).click()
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  const text = list(page).getByRole('group', { name: 'The title of TST-3: title' })
  await expect(text).toContainText('Line 1000 of a log.')
  await expect(text).not.toContainText('Line 2999 of a log.')
  await expect(text).toContainText('This is only the beginning.')
  await text.getByRole('button', { name: /^Show the other [\d,]+ characters$/ }).click()
  await expect(text.getByRole('button')).toHaveCount(0)
  expect(await text.evaluate((box) => box.textContent)).toBe(log)
})

test('no text holds the window up when the list opens', { tag: '@clock' }, async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  await edit(page, change('title', title, letters(0, 200_000)['vowel signs and bengali'] ?? ''))
  const look = bar(page).getByRole('button', { name: 'Review change', exact: true })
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
  const [there, mine] = [both.getByRole('region', { name: 'Current' }), both.getByRole('region', { name: 'Yours' })]
  await expect(there).toContainText('By the agent.')
  await expect(mine).toContainText('By me.')
  // It names its issue, and says what becomes of the two.
  await expect(both).toContainText(`TST-3, ${(await issue(nonlinear)).title}`)
  await expect(both).toContainText('Choose a value to keep. History keeps the previous value. If you choose the other value, your edit is discarded.')
  // Each side says whose it is, by its note and by its face.
  await expect(there.locator('h3 small')).toContainText('agent-a')
  await expect(there.locator('h3 small')).not.toContainText('Not saved yet')
  await expect(mine.locator('h3 small')).toHaveText('Not saved yet')
  await expect(mine.locator('.portrait')).toHaveText('Y')
  await expect(there.locator('.portrait')).not.toHaveText('Y')
  // Without an answer nothing is lost.
  await page.keyboard.press('Escape')
  await expect(both).toHaveCount(0)
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await both.getByRole('button', { name: /Keep both/ }).click()
  await expect(both).toHaveCount(0)
  await expect.poll(async () => (await issue(nonlinear)).description).toBe('By the agent.\n\nBy me.')
  // Another time theirs wins. Mine is put away, and the window says so until somebody has read it.
  await edit(page, change('description', description, 'By me again.'))
  await page.getByRole('alertdialog').getByRole('button', { name: 'Keep current' }).click()
  const said = page.locator('.toast[data-stays]')
  await expect(said).toContainText('Your edits were discarded.')
  await expect(said).toContainText('The description of TST-3.')
  await expect(bar(page)).toHaveCount(0)
  expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
  // Whoever wants it after all gets it back, written over what the question showed.
  await said.getByRole('button', { name: 'Undo' }).click()
  await expect
    .poll(() => nonlinear.call({ window: 'drafts' }))
    .toMatchObject([{ key: 'draft.TST-3.description', value: { from: 'By the agent.\n\nBy me.', text: 'By me again.' } }])
  await expect(said).toHaveCount(0)
})

test('two short values are two buttons, and one press decides', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { priority } = await issue(nonlinear)
  await nonlinear.call({ edit: change('priority', priority, 1) })
  await edit(page, change('priority', priority, 3))
  const both = page.getByRole('alertdialog', { name: 'You changed the priority in another window' })
  await expect(both.getByRole('button', { name: /^Keep Urgent/ })).toBeVisible()
  // It names its issue, and each answer says what it is.
  await expect(both).toContainText(`TST-3, ${(await issue(nonlinear)).title}`)
  await expect(both.getByRole('button', { name: /^Keep Urgent/ })).toContainText('You set it')
  await expect(both.getByRole('button', { name: /^Change it to Medium/ })).toContainText('That’s what you wanted.')
  await both.getByRole('button', { name: /^Change it to Medium/ }).click()
  await expect(both).toHaveCount(0)
  await expect.poll(async () => (await issue(nonlinear)).priority).toBe(3)
})

for (const field of ['description', 'title'] as const) {
  test(`a question that is looked at later shows the ${field} that is there by then, and the answer is for that`, async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ shows: 'dev', mayComplain: true })
    await here(page)
    const was = (await issue(nonlinear))[field]
    await changedBy(nonlinear, 'agent-a', field, was, 'Written by agent-a.')
    await edit(page, change(field, was, 'Mine.'))
    const first = page.getByRole('alertdialog', { name: `agent-a changed the ${field} before you` })
    await expect(first.getByRole('region', { name: 'Current' })).toContainText('Written by agent-a.')
    await page.keyboard.press('Escape')
    // Somebody else changes it once more, and the owner looks only then.
    await changedBy(nonlinear, 'agent-b', field, 'Written by agent-a.', 'Written by agent-b.')
    await expect(page.getByRole('row', { name: free })).toContainText(field === 'title' ? 'Written by agent-b.' : '')
    await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
    // The text, the name and the time are of one moment, and that is now. Not the name of the
    // first one who changed it, and not the text of the refusal.
    const both = page.getByRole('alertdialog', { name: `agent-b changed the ${field} before you` })
    const there = both.getByRole('region', { name: 'Current' })
    await expect(there).toContainText('Written by agent-b.')
    await expect(there).not.toContainText('Written by agent-a.')
    await expect(there.locator('h3 small')).toContainText('agent-b')
    // And once more while they look at it: it shows that too, and says so.
    await nonlinear.call({ edit: change(field, 'Written by agent-b.', 'Written elsewhere.') })
    const then = page.getByRole('alertdialog', { name: `You changed the ${field} in another window` })
    await expect(then.getByRole('region', { name: 'Current' })).toContainText('Written elsewhere.')
    await expect(then).toContainText('This changed again while you were reviewing it.')
    // The two sides are both the owner's then, and don't look the same.
    await expect(then.getByRole('region', { name: 'Yours' }).locator('.portrait')).toHaveText('Y')
    await expect(then.getByRole('region', { name: 'Current' }).locator('.portrait')).not.toHaveText('Y')
    await expect(then.getByRole('region', { name: 'Current' }).locator('h3 small')).toContainText('You, in another window')
    // The answer is for what was shown, and for nothing else. It stays, and mine is put away.
    await then.getByRole('button', { name: 'Keep current' }).click()
    const said = page.locator('.toast[data-stays]')
    await expect(said).toContainText('Your edits were discarded.')
    expect((await issue(nonlinear))[field]).toBe('Written elsewhere.')
    expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
    // Undo still goes by what the question showed, even after another change.
    await nonlinear.call({ edit: change(field, 'Written elsewhere.', 'Written last.') })
    await expect(page.getByRole('row', { name: free })).toContainText(field === 'title' ? 'Written last.' : '')
    await said.getByRole('button', { name: 'Undo' }).click()
    await expect
      .poll(() => nonlinear.call({ window: 'drafts' }))
      .toMatchObject([{ key: `draft.TST-3.${field}`, value: { from: 'Written elsewhere.', text: 'Mine.' } }])
    expect((await issue(nonlinear))[field]).toBe('Written last.')
  })
}

/** The first issue's title, in the field of the page for development. */
const titleField = (page: Page) => page.getByRole('textbox', { name: 'The title of TST-1', exact: true })
const savedTitle = async (asks: Asks) => (await asks.call({ view: { id: 'TST-1' } })).title
const hasUnsaved = (page: Page) => page.evaluate(() => (window as unknown as { store: Store }).store.hasUnsaved())

/** The owner types a title, and somebody changes it meanwhile. Then the owner saves, by Enter
    or by going on to the next field, and the window asks. */
async function asksAboutTheTitle(page: Page, nonlinear: Asks, saves: 'Enter' | 'leaving') {
  const field = titleField(page)
  const before = await field.inputValue()
  await field.fill('What the owner types')
  await nonlinear.call({ edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: before, to: 'Written meanwhile' }] }] })
  await expect(page.getByRole('row', { name: 'TST-1' })).toContainText('Written meanwhile')
  if (saves === 'Enter') await field.press('Enter')
  else await page.getByRole('textbox', { name: 'A comment' }).focus()
  // The screen with the field shows it by itself.
  await expect(page.getByLabel('What isn’t saved of TST-1')).toContainText('changed:')
  return field
}

/** That screen goes, the window asks, and the owner keeps what is there. Then back to the field. */
async function keepsWhatIsThere(page: Page) {
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Keep current' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
}

for (const saves of ['Enter', 'leaving'] as const) {
  for (const emptied of [false, true]) {
    test(`after “Keep current” the field shows what is there, and leaving it asks nothing and changes nothing (saved by ${saves}${emptied ? ', the field emptied with Esc before the answer' : ''})`, async ({ nonlinear, openWindow }) => {
      const page = await openWindow({ shows: 'dev', mayComplain: true })
      await here(page)
      const field = await asksAboutTheTitle(page, nonlinear, saves)
      if (emptied) {
        await field.press('Escape')
        await expect(field).toHaveValue('Written meanwhile')
      }
      await keepsWhatIsThere(page)
      // The answer is seen: the field has what somebody chose to keep.
      await expect(field).toHaveValue('Written meanwhile')
      const said = page.locator('.toast[data-stays]')
      await expect(said).toContainText('Your edits were discarded.')
      await expect(said).toContainText('The title of TST-1.')
      await expect.poll(() => hasUnsaved(page)).toBe(false)
      // The owner clicks into the field and goes on, as on the way to something else. Whatever
      // that sent would be in the line of changes at once.
      await field.focus()
      await page.getByRole('textbox', { name: 'A comment' }).focus()
      expect(await hasUnsaved(page)).toBe(false)
      await expect(page.getByLabel('What isn’t saved of TST-1')).toHaveText('')
      await expect(page.getByRole('alertdialog')).toHaveCount(0)
      expect(await savedTitle(nonlinear)).toBe('Written meanwhile')
      // Enter in the field sends nothing either: nothing is written in it.
      await field.press('Enter')
      expect(await hasUnsaved(page)).toBe(false)
      expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
      // The message is still there, and takes the text back into the field. Then Enter saves it,
      // and nobody is asked a second time.
      await said.getByRole('button', { name: 'Undo' }).click()
      await expect(field).toHaveValue('What the owner types')
      await field.press('Enter')
      await expect.poll(() => savedTitle(nonlinear)).toBe('What the owner types')
      await expect(page.getByLabel('What isn’t saved of TST-1')).toHaveText('')
    })
  }
}

test('after “Keep current” a field for one word shows what is there too, Enter sends nothing, and Undo brings the word back', async ({ nonlinear, openWindow }) => {
  const savedArea = async () => (await nonlinear.call({ view: { id: 'TST-1' } })).area
  // An issue without an area: its field shows nothing, and the owner writes into that.
  await nonlinear.call({ edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'area', from: await savedArea(), to: null }] }] })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const field = page.getByRole('textbox', { name: 'The area of TST-1' })
  await expect(field).toHaveValue('')
  await field.fill('mine')
  await nonlinear.call({ edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'area', from: null, to: 'theirs' }] }] })
  await field.press('Enter')
  await expect(page.getByLabel('What isn’t saved of TST-1')).toContainText('changed:')
  // The screen goes, the window asks, and the owner keeps what is there. Two words are never
  // put into one, so the question has the two buttons that every other value has.
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  const asks = page.getByRole('alertdialog')
  await expect(asks.getByRole('button')).toHaveCount(2)
  await asks.getByRole('button', { name: /^Keep theirs/ }).click()
  await expect(asks).toHaveCount(0)
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(field).toHaveValue('theirs')
  const said = page.locator('.toast[data-stays]')
  await expect(said).toContainText('Your edits were discarded.')
  await expect(said).toContainText('The area of TST-1.')
  await expect.poll(() => hasUnsaved(page)).toBe(false)
  // Enter in the field, and leaving it: nothing is written in it, so nothing is sent.
  await field.press('Enter')
  await page.getByRole('textbox', { name: 'A comment' }).focus()
  expect(await hasUnsaved(page)).toBe(false)
  await expect(page.getByLabel('What isn’t saved of TST-1')).toHaveText('')
  expect(await nonlinear.call({ window: 'drafts' })).toEqual([])
  expect(await savedArea()).toBe('theirs')
  // Somebody takes the area away again. Undo brings the word back over “theirs”,
  // so the owner sees both choices before the word can take the empty area's place.
  await nonlinear.call({ edit: [{ what: { issue: 'TST-1' }, changes: [{ field: 'area', from: 'theirs', to: null }] }] })
  await expect(field).toHaveValue('')
  await said.getByRole('button', { name: 'Undo' }).click()
  await expect(field).toHaveValue('mine')
  await field.press('Enter')
  await expect(page.getByLabel('What isn’t saved of TST-1')).toContainText('changed:')
  expect(await savedArea()).toBeNull()
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(asks.getByRole('button', { name: /^Keep none/ })).toBeVisible()
  await asks.getByRole('button', { name: /^Change it to mine/ }).click()
  await expect.poll(savedArea).toBe('mine')
  await expect(asks).toHaveCount(0)
})

test('a draft of another day isn’t saved because somebody clicks through its field, and Enter saves it', async ({ nonlinear, openWindow }) => {
  const before = await savedTitle(nonlinear)
  await nonlinear.call({ window: { set_draft: { key: 'draft.TST-1.title', there: null, value: { from: before, text: 'Begun yesterday' } } } })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const field = titleField(page)
  await expect(field).toHaveValue('Begun yesterday')
  await field.focus()
  await page.getByRole('textbox', { name: 'A comment' }).focus()
  // Whatever that sent would be in the line of changes at once.
  expect(await hasUnsaved(page)).toBe(false)
  expect(await savedTitle(nonlinear)).toBe(before)
  await expect(field).toHaveValue('Begun yesterday')
  await field.press('Enter')
  await expect.poll(() => savedTitle(nonlinear)).toBe('Begun yesterday')
})

test('both in one is made of the text that was shown, also if the question was opened late', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { description } = await issue(nonlinear)
  await changedBy(nonlinear, 'agent-a', 'description', description, 'Written by agent-a.')
  await edit(page, change('description', description, 'Mine.'))
  await expect(page.getByRole('alertdialog')).toContainText('Written by agent-a.')
  await page.keyboard.press('Escape')
  await changedBy(nonlinear, 'agent-b', 'description', 'Written by agent-a.', 'Written by agent-b.')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  const both = page.getByRole('alertdialog', { name: 'agent-b changed the description before you' })
  await both.getByRole('button', { name: /Keep both/ }).click()
  await expect(both).toHaveCount(0)
  await expect.poll(async () => (await issue(nonlinear)).description).toBe('Written by agent-b.\n\nMine.')
  // It was saved at once: nobody was asked a second time.
  await expect(bar(page)).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('a short question that is looked at later offers what is there by then', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { priority } = await issue(nonlinear)
  await nonlinear.call({ edit: change('priority', priority, 1) })
  await edit(page, change('priority', priority, 3))
  await expect(page.getByRole('alertdialog').getByRole('button', { name: /^Keep Urgent/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await nonlinear.call({ edit: change('priority', 1, 2) })
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  const both = page.getByRole('alertdialog', { name: 'You changed the priority in another window' })
  await expect(both.getByRole('button', { name: /^Keep High/ })).toBeVisible()
  await expect(both.getByRole('button', { name: /^Keep Urgent/ })).toHaveCount(0)
  // And the answer is for that: it isn't refused once more.
  await both.getByRole('button', { name: /^Change it to Medium/ }).click()
  await expect.poll(async () => (await issue(nonlinear)).priority).toBe(3)
  await expect(bar(page)).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('a question waits until it can say who it was, and the bar is there meanwhile', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { description } = await issue(nonlinear)
  await changedBy(nonlinear, 'agent-a', 'description', description, 'By the agent.')
  // The history doesn't come for a while.
  let letGo: () => void = () => undefined
  const held = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/v1/call', async (route) => {
    if (JSON.stringify(route.request().postDataJSON()).includes('"history"')) await held
    await route.fallback()
  })
  await edit(page, change('description', description, 'By me.'))
  await expect(bar(page)).toContainText('1 change isn’t saved')
  // No question without a name, which VoiceOver would read first.
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  // Something else happens meanwhile, which has nothing to do with this issue. So the two
  // answers are not of one moment, and no word about this issue brings them anew.
  await nonlinear.call({ window: { set_pref: { key: 'list', value: { by: 'priority' } } } })
  letGo()
  await expect(page.getByRole('alertdialog', { name: 'agent-a changed the description before you' })).toBeVisible()
  await expect(bar(page)).toHaveCount(0)
})

for (const width of [460, 640]) {
  test(`in the smallest window nothing that stays lies on the buttons of a form that is ${String(width)} wide`, async ({ nonlinear, openWindow }) => {
    const page = await openWindow({ shows: 'dev', mayComplain: true, size: 'least', path: `/?width=${String(width)}` })
    await here(page)
    // Two things that are refused stay at the bottom until somebody closes them.
    for (const id of ['TST-3', 'TST-4']) {
      const { priority } = await nonlinear.call({ view: { id } })
      await edit(page, [{ what: { issue: id }, changes: [{ field: 'priority', from: priority, to: 9 }] }])
    }
    await expect(page.locator('.toast')).toHaveCount(2)
    await page.getByRole('button', { name: 'A long form' }).click()
    const form = page.getByRole('dialog', { name: 'A new issue' })
    await form.getByRole('textbox', { name: 'Title' }).fill('Begun')
    // Nonlinear goes away, so what is typed is only in this window, and the bar says so.
    await nonlinear.kill()
    await expect(page.getByText('away', { exact: true })).toBeVisible()
    await form.getByRole('textbox', { name: 'Title' }).fill('Begun, and Nonlinear is away')
    await expect(bar(page)).toBeVisible()
    // Each point of each button of the foot is the button's own.
    const covered = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.dialog-foot button')].map((button) => {
          const { left, right, top, bottom } = button.getBoundingClientRect()
          let [hit, all] = [0, 0]
          for (let x = left + 2; x < right - 2; x += 3) {
            for (let y = top + 2; y < bottom - 2; y += 3) {
              all += 1
              if (!button.contains(document.elementFromPoint(x, y))) hit += 1
            }
          }
          return `${button.textContent}: ${String(hit)} of ${String(all)} points covered`
        }),
      )
    await expect.poll(covered).toEqual([expect.stringMatching(/^Not now: 0 of [1-9]/), expect.stringMatching(/^Create it: 0 of [1-9]/)])
    // And all of the form can still be reached.
    await form.getByRole('textbox', { name: 'Six' }).fill('The last field')
    await expect.poll(covered).toEqual([expect.stringMatching(/^Not now: 0 of [1-9]/), expect.stringMatching(/^Create it: 0 of [1-9]/)])
    // When the things at the bottom are gone, the form has its room back.
    const height = async () => (await form.boundingBox())?.height ?? 0
    const small = await height()
    for (const left of [1, 0]) {
      await page.locator('.toast').getByRole('button', { name: 'Close' }).first().click()
      await expect(page.locator('.toast')).toHaveCount(left)
    }
    await expect.poll(height).toBeGreaterThan(small)
  })
}

test('what is there may be nothing, and then that is said', async ({ nonlinear, openWindow }) => {
  const { description } = await issue(nonlinear)
  await nonlinear.call({ edit: change('description', description, 'Something.') })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  // Somebody empties it, and the owner writes into what was there.
  await nonlinear.call({ edit: change('description', 'Something.', '') })
  await edit(page, change('description', 'Something.', 'Mine.'))
  const there = page.getByRole('alertdialog').getByRole('region', { name: 'Current' })
  await expect(there.locator('.both-nothing')).toHaveText('Nothing')
  await expect(page.getByRole('alertdialog').getByRole('region', { name: 'Yours' })).toContainText('Mine.')
})

test('a text that is written from right to left stands at the right, line by line', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { description, title } = await issue(nonlinear)
  const [hebrew, english] = ['שלום עולם!', 'And a line in English.']
  await nonlinear.call({ edit: change('description', description, 'By somebody else.') })
  await edit(page, change('description', description, `${hebrew}\n${english}`))
  /** Where the letters of a line stand in their box: how far from its left and its right edge. */
  const edges = (box: ReturnType<Page['locator']>, line: string) =>
    box.evaluate((inside, words) => {
      const walker = document.createTreeWalker(inside, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = (node.textContent ?? '').indexOf(words)
        if (at === -1) continue
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + words.length)
        const [letters, all] = [range.getBoundingClientRect(), inside.getBoundingClientRect()]
        const { paddingLeft, paddingRight } = getComputedStyle(inside)
        return {
          left: Math.round(letters.left - all.left - Number.parseFloat(paddingLeft)),
          right: Math.round(all.right - letters.right - Number.parseFloat(paddingRight)),
        }
      }
      throw new Error(`no such line: ${words}`)
    }, line)
  const mine = page.getByRole('alertdialog').getByRole('group', { name: 'Yours, the text' })
  await expect(mine).toContainText(english)
  expect((await edges(mine, hebrew)).right).toBeLessThan(3)
  expect((await edges(mine, hebrew)).left).toBeGreaterThan(50)
  expect((await edges(mine, english)).left).toBeLessThan(3)
  await page.keyboard.press('Escape')
  // The same in the list of what isn't saved.
  await edit(page, change('title', title, `${hebrew} ${'Much too long. '.repeat(100)}`))
  await bar(page).getByRole('button', { name: 'Review changes' }).click()
  const text = list(page).getByRole('group', { name: /^The title of TST-3: / })
  await expect(text).toContainText('Much too long.')
  expect((await edges(text, hebrew)).right).toBeLessThan(3)
})

test('a choice that can’t be read any more is said once, and the window is there all the same', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true, path: '/' })
  await here(page)
  // The server leaves such a one out and names it. Here the test names one for it.
  let named = 0
  await page.route('**/v1/call', async (route) => {
    if (!JSON.stringify(route.request().postDataJSON()).includes('"window":"basics"')) return route.fallback()
    const answer = await route.fetch()
    const said = (await answer.json()) as { ok: { unread: string[] } }
    said.ok.unread = ['list.height']
    await route.fulfill({ response: answer, json: said })
    named += 1
  })
  await page.reload()
  await here(page)
  const said = page.locator('.toast')
  await expect(said).toHaveCount(1)
  await expect(said).toContainText('Couldn’t read the saved value for “list.height”.')
  await expect(said.locator('.toast-note')).toHaveText('Nonlinear is using the default. Choose again to save your preference.')
  await expect(page.getByRole('row').first()).toBeVisible()
  // It stays until somebody has read it, and isn't said a second time when the basics come anew.
  await said.getByRole('button', { name: 'Close' }).click()
  await expect(said).toHaveCount(0)
  const before = named
  const project = { team: 'TST', name: 'Made meanwhile', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null }
  await nonlinear.call({ owner: { add_project: project } })
  const isThere = () => (window as unknown as { store: Store }).store.basics()?.projects.some(({ name }) => name === 'Made meanwhile')
  await expect.poll(() => page.evaluate(isThere)).toBe(true)
  expect(named).toBeGreaterThan(before)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
  // An answer that is still on its way when the test ends would count as a fault.
  await page.unrouteAll({ behavior: 'wait' })
  await expect(said).toHaveCount(0)
})

test('a question that had to wait doesn’t come up over somebody who has begun to type meanwhile', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { description } = await issue(nonlinear)
  await nonlinear.call({ edit: change('description', description, 'By somebody else.') })
  let letGo: () => void = () => undefined
  const held = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/v1/call', async (route) => {
    if (JSON.stringify(route.request().postDataJSON()).includes('"history"')) await held
    await route.fallback()
  })
  // Nobody is typing when it is refused, so the question is on its way. It can't say yet who it was.
  await edit(page, change('description', description, 'By me.'))
  await expect(bar(page)).toContainText('1 change isn’t saved')
  const field = page.getByRole('textbox', { name: 'A comment' })
  await field.pressSequentially('Half a ')
  letGo()
  await page.keyboard.type('sentence')
  await expect(field).toHaveValue('Half a sentence')
  // Long enough for the two answers to be there: the question could come now, and doesn't.
  await expect.poll(() => page.evaluate(() => (window as unknown as { store: Store }).store.answered({ window: { history: { by: 'everyone', issue: 'TST-3', before: null, limit: 50 } } }).answer !== undefined)).toBe(true)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(bar(page)).toContainText('1 change isn’t saved')
  // It is one press away.
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(page.getByRole('alertdialog', { name: 'You changed the description in another window' })).toBeVisible()
})

test('a question shows what is there now also where that is nothing, and for what a row doesn’t have', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { estimate } = await issue(nonlinear)
  expect(estimate).toBeNull()
  await nonlinear.call({ edit: change('estimate', null, 3) })
  await edit(page, change('estimate', null, 5))
  const both = page.getByRole('alertdialog', { name: 'You changed the estimate in another window' })
  await expect(both.getByRole('button', { name: /^Keep 3/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await nonlinear.call({ edit: change('estimate', 3, 8) })
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(both.getByRole('button', { name: /^Keep 8/ })).toBeVisible()
  await expect(both.getByRole('button', { name: /^Keep 3/ })).toHaveCount(0)
  // Somebody takes it away while the question is open.
  await nonlinear.call({ edit: change('estimate', 8, null) })
  await expect(both.getByRole('button', { name: /^Keep 8/ })).toHaveCount(0)
  await expect(both).toContainText('This changed again while you were reviewing it.')
  await both.getByRole('button').last().click()
  await expect.poll(async () => (await issue(nonlinear)).estimate).toBe(5)
  await expect(bar(page)).toHaveCount(0)
})

test('the proof level changes again while the question is open', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  await nonlinear.call({ edit: change('proof_level', null, 'agent') })
  await edit(page, change('proof_level', null, 'owner'))
  const both = page.getByRole('alertdialog')
  await expect(both.getByRole('button', { name: /^Keep agent/ })).toBeVisible()
  // The issue goes back to the team's rules. The level of its own is now empty.
  await nonlinear.call({ edit: change('proof_level', 'agent', null) })
  await expect(both.getByRole('button', { name: /^Keep none/ })).toBeVisible()
  await expect(both).toContainText('This changed again while you were reviewing it.')
  await both.getByRole('button', { name: /^Change it to owner/ }).click()
  await expect.poll(async () => (await issue(nonlinear)).own_proof_level).toBe('owner')
  await expect(bar(page)).toHaveCount(0)
})

test('retrying the blockers leaves the later title alone', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  let refused = false
  await page.route('**/v1/call', (route) => {
    if (refused || !JSON.stringify(route.request().postDataJSON()).includes('"edit_issue"')) return route.continue()
    refused = true
    return route.fulfill({ status: 400, json: { message: 'Try again.', detail: null } })
  })
  await page.evaluate(({ id, title }) => {
    const { store } = window as unknown as { store: Store }
    const changes = [{ field: 'title' as const, from: title, to: 'First' }]
    store.call({ edit_issue: { id, changes, blocked_by: ['TST-2'], not_blocked_by: [] } }).catch(() => undefined)
    store.edit([{ what: { issue: id }, changes: [{ field: 'title', from: 'First', to: 'Second' }] }]).catch(() => undefined)
  }, { id: free, title })
  await expect.poll(async () => (await issue(nonlinear)).title).toBe('Second')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(async () => (await issue(nonlinear)).blocked_by).toContain('TST-2')
  expect((await issue(nonlinear)).title).toBe('Second')
})

test('Save it again uses the new list of files for edit_issue', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { touches } = await issue(nonlinear)
  let refused = false
  await page.route('**/v1/call', (route) => {
    if (refused || !JSON.stringify(route.request().postDataJSON()).includes('"edit_issue"')) return route.continue()
    refused = true
    return route.fulfill({ status: 400, json: { message: 'Try again.', detail: null } })
  })
  await page.evaluate(({ id, from }) => {
    const { store } = window as unknown as { store: Store }
    store.call({ edit_issue: { id, changes: [{ field: 'touches', from, to: ['mine.rs'] }], blocked_by: [], not_blocked_by: [] } }).catch(() => undefined)
  }, { id: free, from: touches })
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await nonlinear.call({ edit: change('touches', touches, ['other.rs']) })
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  await expect.poll(async () => (await issue(nonlinear)).touches).toEqual(['mine.rs'])
  await expect(bar(page)).toHaveCount(0)
})

test('a question about a project shows what is there now, also if that changes while it is open', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const project = { team: 'TST', name: 'A project', goal: 'Old', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null }
  const id = await nonlinear.call({ owner: { add_project: project } })
  const goal = (from: string, to: string): Edit[] => [{ what: { project: id }, changes: [{ field: 'goal', from, to }] }]
  await nonlinear.call({ edit: goal('Old', 'First') })
  await edit(page, goal('Old', 'Mine'))
  const both = page.getByRole('alertdialog')
  await expect(both).toContainText('First')
  await expect(both).not.toContainText('while you were reviewing it')
  await nonlinear.call({ edit: goal('First', 'Latest') })
  await expect(both).toContainText('Latest')
  await expect(both).not.toContainText('First')
  await expect(both).toContainText('This changed again while you were reviewing it.')
  await both.getByRole('button', { name: 'Use mine' }).click()
  // It goes by what was shown, so nobody is asked a second time.
  await expect(bar(page)).toHaveCount(0)
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).projects.find((one) => one.id === id)?.goal).toBe('Mine')
})

test('no question comes up over something else that is open', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title, description } = await issue(nonlinear)
  await edit(page, change('title', title, 'Much too long. '.repeat(100)))
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page)).toBeVisible()
  // The list is open, and now somebody else has been first with something.
  await nonlinear.call({ edit: change('description', description, 'By somebody else.') })
  await edit(page, change('description', description, 'By me.'))
  await expect(list(page).getByRole('heading', { name: 'The description of TST-3' })).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  // From the list it is one press away.
  await list(page).getByRole('button', { name: 'Compare both' }).click()
  await expect(page.getByRole('alertdialog', { name: 'You changed the description in another window' })).toBeVisible()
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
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
  await expect(bar(page)).toContainText('1 change is only in this window until Nonlinear responds')
  // What only waits can't be sent again: it goes by itself. It can be let go, or a window
  // could never be closed while Nonlinear is away.
  const leave = () => page.evaluate(() => (window as unknown as { store: Store }).store.leave())
  expect(await leave()).toBe('needs_you')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page).getByRole('heading', { name: 'The title of TST-3' })).toBeVisible()
  await expect(list(page).getByRole('button', { name: 'Retry save' })).toHaveCount(0)
  await list(page).getByRole('button', { name: 'Discard change' }).click()
  await expect(bar(page)).toHaveCount(0)
  const said = page.locator('.toast')
  await expect(said).toContainText('The title of TST-3 was discarded.')
  await expect(said.locator('.toast-note')).toHaveText('This change wasn’t saved and won’t be retried.')
  expect(await leave()).toBe('done')
  await said.getByRole('button', { name: 'Undo' }).click()
  await expect(bar(page)).toContainText('1 change is only in this window until Nonlinear responds')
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page)).toContainText('possibly a backup')
  await expect(list(page)).toContainText('Typed meanwhile')
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  const question = page.getByRole('alertdialog')
  await expect(question.getByRole('region', { name: 'Current' })).toContainText(title)
  await question.getByRole('button', { name: 'Use mine' }).click()
  await expect.poll(async () => (await issue(nonlinear)).title).toBe('Typed meanwhile')
})

test('after going back to a backup an answer about a folder can’t be saved again: its number can be another folder’s', async ({ nonlinear, openWindow }) => {
  const before = await nonlinear.copyData()
  const { title } = await issue(nonlinear)
  await nonlinear.call({ edit: change('title', title, 'After the backup') })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('row', { name: free })).toContainText('After the backup')
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    const { store } = window as unknown as { store: Store }
    store.call({ window: { answer_name_folder: { id: 1, counts: true, seen: null } } }).catch(() => undefined)
  })
  await nonlinear.startAgain({ folder: before })
  await here(page)
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page)).toContainText('Your answer about a name in a folder')
  await expect(list(page)).toContainText('check “Waiting on you”')
  await expect(list(page).getByRole('button', { name: 'Retry save' })).toHaveCount(0)
  await list(page).getByRole('button', { name: 'Discard change' }).click()
  await expect(bar(page)).toHaveCount(0)
})

test('an earlier comment stays in Not saved beside the backup draft, also after Undo', async ({ nonlinear, openWindow }) => {
  const key = 'draft.TST-1.comment'
  await nonlinear.call({ window: { set_draft: { key, there: null, value: { from: '', text: 'From the backup' } } } })
  const before = await nonlinear.copyData()
  await nonlinear.call({ window: { set_draft: { key, there: 'From the backup', value: null } } })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  const field = page.getByLabel('A comment')
  await field.fill('Written while away')
  await nonlinear.startAgain({ folder: before })
  await here(page)
  await expect(field).toHaveValue('From the backup')
  const look = bar(page).getByRole('button', { name: 'Review change', exact: true })
  await look.click()
  await expect(list(page)).toContainText('Written while away')
  await expect(list(page).locator('time')).toBeVisible()
  await list(page).getByRole('button', { name: 'Discard change' }).click()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await look.click()
  await expect(list(page)).toContainText('Written while away')
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  await expect.poll(() => nonlinear.call({ window: 'drafts' })).toMatchObject([{ key, value: { text: 'From the backup\n\nWritten while away' } }])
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page)).toContainText('Typed too late')
  await expect(list(page)).toContainText('Copy it before closing the window')
  await expect(list(page).getByRole('button', { name: 'Retry save' })).toHaveCount(0)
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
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
  await expect(page.locator('.toast')).toContainText('it has unsaved changes')
})

test('a form says its change is from before until the owner decides in Not saved', async ({ nonlinear, openWindow }) => {
  const before = await nonlinear.copyData()
  const { title } = await issue(nonlinear)
  await nonlinear.call({ edit: change('title', title, 'After the backup') })
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('row', { name: free })).toContainText('After the backup')
  await page.getByRole('button', { name: 'Add a team' }).click()
  const form = page.getByRole('group', { name: 'A new team' })
  await form.getByRole('textbox').fill('NEW')
  await nonlinear.stop()
  await expect(page.getByText('away', { exact: true })).toBeVisible()
  const add = form.getByRole('button', { name: 'Add it' })
  await add.click()
  await nonlinear.startAgain({ folder: before })
  await here(page)
  await expect(form.getByRole('alert')).toContainText('possibly a backup')
  await add.click()
  await expect(bar(page)).toContainText('1 change isn’t saved')
  expect((await nonlinear.call({ window: 'basics' })).teams).toHaveLength(1)
  const look = bar(page).getByRole('button', { name: 'Review change', exact: true })
  await look.click()
  await list(page).getByRole('button', { name: 'Discard change' }).click()
  await expect(form.getByRole('alert')).toBeEmpty()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(form.getByRole('alert')).toContainText('possibly a backup')
  await form.getByRole('button', { name: 'Not now' }).click()
  await look.click()
  await expect(list(page)).toContainText('NEW')
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).teams).toHaveLength(2)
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
  await expect(bar(page)).toContainText('1 change is only in this window until Nonlinear responds')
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
  const both = page.getByRole('alertdialog', { name: 'You changed the requirements under “Done means” in another window' })
  await expect(both.getByRole('region', { name: 'Current' })).toContainText('The other window’s line')
  await expect(both.getByRole('region', { name: 'Yours' })).toContainText('My first line')
  await expect(both.getByRole('region', { name: 'Yours' })).toContainText('My second line')
  // Theirs stays, and my lines are a draft.
  await both.getByRole('button', { name: 'Keep current' }).click()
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
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await list(page).getByRole('button', { name: 'Discard change' }).click()
  await expect(list(page)).toHaveCount(0)
  await expect(bar(page)).toHaveCount(0)
  const said = page.locator('.toast')
  await expect(said).toContainText('The title of TST-3 was discarded.')
  await said.getByRole('button', { name: 'Undo' }).click()
  // It is back as it was, with its words.
  await expect(bar(page)).toContainText('1 change isn’t saved')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page)).toContainText(long.trim())
  await list(page).getByRole('button', { name: 'Discard change' }).click()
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

test('a comment that is sent twice before the answer is there is one comment, and its button says that it is on its way', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await here(page)
  const held: Route[] = []
  await page.route('**/v1/call', (route) => {
    if (!JSON.stringify(route.request().postDataJSON()).includes('"comment":{"id"')) return route.continue()
    held.push(route)
    return undefined
  })
  const field = page.getByRole('textbox', { name: 'A comment' })
  await field.fill('Said once')
  const send = page.getByRole('button', { name: 'Send the comment' })
  await send.click()
  await expect.poll(() => held.length).toBe(1)
  // The text stays in the field until the server has it. So the button says what goes on.
  await expect(field).toHaveValue('Said once')
  await expect(send).toHaveAttribute('data-pending', 'true')
  // A second press, as of somebody who sees the words still standing there.
  await send.dispatchEvent('click')
  await send.focus()
  await page.keyboard.press('Enter')
  await held[0]?.continue()
  await expect(field).toHaveValue('')
  await expect(send).not.toHaveAttribute('data-pending', 'true')
  expect(held).toHaveLength(1)
  const comments = await nonlinear.call({ comments: { id: 'TST-1' } })
  expect(comments.filter(({ body }) => body === 'Said once')).toHaveLength(1)
})

test('a comment whose answer expired is put away with one notice', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const message = 'That was done on Monday. The answer is no longer kept. Look at what is there now.'
  // Keep the saved comment in the store until the form and the notice have both drawn.
  let letGo: () => void = () => undefined
  const held = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: unknown }
    if (JSON.stringify(op).includes('"rows"')) await held
    if (!op || typeof op !== 'object' || !('comment' in op)) return route.continue()
    await route.fetch()
    await route.fulfill({ status: 400, json: { message, detail: { done: true } } })
  })
  const field = page.getByLabel('A comment')
  await field.fill('Only once')
  await page.getByRole('button', { name: 'Send the comment' }).click()
  try {
    await expect(field).toHaveValue('')
    await expect(page.locator('.toast')).toContainText(message)
    await expect(page.getByText(message, { exact: true })).toHaveCount(1)
  } finally {
    letGo()
  }
  await expect(page.getByText(/isn.t saved|Retry save/)).toHaveCount(0)
  expect((await nonlinear.call({ comments: { id: 'TST-1' } })).filter(({ body }) => body === 'Only once')).toHaveLength(1)
})

test('a second press after a fault posts the comment only once', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const requests: string[] = []
  await page.route('**/v1/call', async (route) => {
    const call = route.request().postDataJSON() as { request_id: string; op: unknown }
    if (!call.op || typeof call.op !== 'object' || !('comment' in call.op)) return route.continue()
    requests.push(call.request_id)
    if (requests.length > 1) return route.continue()
    await route.fetch()
    await route.fulfill({ status: 500, json: { message: 'A fault.', detail: null } })
  })
  const field = page.getByLabel('A comment')
  const send = page.getByRole('button', { name: 'Send the comment' })
  await field.fill('Only once')
  await send.click()
  await expect(page.getByText('A fault.', { exact: true })).toBeVisible()
  await field.fill('More words')
  await send.click()
  await expect(page.getByRole('alert').filter({ hasText: 'may already' })).toBeVisible()
  expect(requests).toHaveLength(1)
  await field.fill('Only once')
  await send.click()
  await expect(field).toHaveValue('')
  expect(requests).toHaveLength(2)
  expect(requests[1]).toBe(requests[0])
  expect((await nonlinear.call({ comments: { id: 'TST-1' } })).filter(({ body }) => body === 'Only once')).toHaveLength(1)
})

test('a comment that is saved again from the list, when its form is long gone, is no draft any more', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  // The first try runs into a fault on its way: nobody knows whether it was done.
  let faults = 1
  await page.route('**/v1/call', (route) => {
    if (faults === 0 || !JSON.stringify(route.request().postDataJSON()).includes('"comment":{"id"')) return route.continue()
    faults -= 1
    const message = 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.'
    return route.fulfill({ status: 500, json: { message, detail: null } })
  })
  const field = page.getByRole('textbox', { name: 'A comment' })
  await field.fill('Said after all')
  await expect(page.getByLabel('The draft')).toHaveText('saved')
  await page.getByRole('button', { name: 'Send the comment' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Nonlinear encountered an error but is still running.' })).toBeVisible()
  // The words are still a draft, and the form goes. From now on the window has the change.
  expect(await nonlinear.call({ window: 'drafts' })).toHaveLength(1)
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(field).toHaveCount(0)
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await list(page).getByRole('button', { name: 'Retry save' }).click()
  const posted = async () => (await nonlinear.call({ comments: { id: 'TST-1' } })).filter(({ body }) => body === 'Said after all').length
  await expect.poll(posted).toBe(1)
  // What was to happen once the comment is posted happens now: the words are no draft any more.
  await expect.poll(() => nonlinear.call({ window: 'drafts' })).toEqual([])
  await expect.poll(() => hasUnsaved(page)).toBe(false)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Go elsewhere' }).click()
  await expect(field).toHaveValue('')
  expect(await posted()).toBe(1)
})

test('a screen that shows what isn’t saved of its thing shows each of them, and the window says none of them twice', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title, description } = await nonlinear.call({ view: { id: 'TST-1' } })
  // Two things of the first issue are refused. Its screen shows by itself what isn't saved of it.
  await edit(page, [{ what: { issue: 'TST-1' }, changes: [{ field: 'title', from: title, to: 'Much too long. '.repeat(100) }] }])
  await edit(page, [{ what: { issue: 'TST-1' }, changes: [{ field: 'description', from: `${description} and not this`, to: 'Another one.' }] }])
  const shown = page.getByLabel('What isn’t saved of TST-1')
  await expect(shown).toContainText('refused: ')
  await expect(shown).toContainText('changed: ')
  await expect(bar(page)).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('“Current” is what the server has, also while another change of the owner’s to that field waits', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { title } = await issue(nonlinear)
  await changedBy(nonlinear, 'agent-a', 'title', title, 'Written by agent-a.')
  await edit(page, change('title', title, 'Mine.'))
  const both = page.getByRole('alertdialog', { name: 'agent-a changed the title before you' })
  const there = both.getByRole('region', { name: 'Current' })
  await expect(there).toContainText('Written by agent-a.')
  // The owner changes the same title once more from elsewhere in the window, and that gets no
  // answer for now. The window shows it everywhere at once.
  const held: Route[] = []
  await page.route('**/v1/call', (route) => {
    if (!JSON.stringify(route.request().postDataJSON()).includes('Mine, another way.')) return route.continue()
    held.push(route)
    return undefined
  })
  await edit(page, change('title', 'Written by agent-a.', 'Mine, another way.'))
  await expect.poll(() => held.length).toBe(1)
  await expect(page.getByRole('row', { name: free })).toContainText('Mine, another way.')
  // Not as what is there: under the agent's name stands what the agent wrote.
  await expect(there).toContainText('Written by agent-a.')
  await expect(there).not.toContainText('Mine, another way.')
  await expect(there.locator('h3 small')).toContainText('agent-a')
  await expect(both).not.toContainText('This changed again while you were reviewing it.')
  // Once the server has it, that is what is there.
  await held[0]?.continue()
  await expect(page.getByRole('alertdialog').getByRole('region', { name: 'Current' })).toContainText('Mine, another way.')
})

test('a question about one of several issues that were changed together is about that one, and the others are saved', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const [other, { title }] = [await nonlinear.call({ view: { id: 'TST-4' } }), await issue(nonlinear)]
  await changedBy(nonlinear, 'agent-a', 'title', title, 'Written by agent-a.')
  // Two titles in one call. The one that the agent changed is the second of them.
  await edit(page, [
    { what: { issue: 'TST-4' }, changes: [{ field: 'title', from: other.title, to: 'Mine for the other one.' }] },
    { what: { issue: free }, changes: [{ field: 'title', from: title, to: 'Mine.' }] },
  ])
  const both = page.getByRole('alertdialog', { name: 'agent-a changed the title before you' })
  // It names that issue, and shows that issue's two titles.
  await expect(both).toContainText('TST-3, Written by agent-a.')
  await expect(both.getByRole('region', { name: 'Current' })).toContainText('Written by agent-a.')
  await expect(both.getByRole('region', { name: 'Yours' })).toContainText('Mine.')
  await expect(both).not.toContainText('Mine for the other one.')
  await expect(both).not.toContainText(other.title)
  await both.getByRole('button', { name: 'Keep current' }).click()
  const said = page.locator('.toast[data-stays]')
  await expect(said).toContainText('Your edits were discarded.')
  await expect(said).toContainText('The title of TST-3.')
  // Nobody asked about the other issue: its title is saved.
  await expect.poll(async () => (await nonlinear.call({ view: { id: 'TST-4' } })).title).toBe('Mine for the other one.')
  expect((await issue(nonlinear)).title).toBe('Written by agent-a.')
  await expect(bar(page)).toHaveCount(0)
})

test('a proof after the question makes Use mine ask again', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const lines = (await issue(nonlinear)).done_means.map(({ id, text }) => ({ id, text }))
  await nonlinear.call({ edit: change('done_means', lines, [{ text: 'It holds' }, { text: 'It runs' }]) })
  await edit(page, change('done_means', lines, [{ text: 'It runs' }]))
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('It holds')
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id: free, anyway: true, with: [] } })
  const seen = await agent.call({ view: { id: free } })
  expect(seen.done_means[0]?.text).toBe('It holds')
  // The proof arrives after the press but before the edit reaches the server.
  let proved = false
  await page.route('**/v1/call', async (route) => {
    if (!proved && JSON.stringify(route.request().postDataJSON()).includes('"field":"done_means"')) {
      proved = true
      await agent.call({ prove: { id: free, line: 1, text: 'Checked', attachment: null } })
      await endClaim(nonlinear)
    }
    await route.continue()
  })
  await question.getByRole('button', { name: 'Use mine' }).click()
  await expect(question).toContainText('It holds (met)')
  expect((await issue(nonlinear)).done_means[0]?.proof).toBe('Checked')
})

test('two missing event numbers cannot identify an author', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const { description } = await issue(nonlinear)
  await changedBy(nonlinear, 'agent-a', 'description', description, 'By the agent.')
  await page.route('**/v1/call', async (route) => {
    const response = await route.fetch()
    const json = await response.json() as { newest?: unknown }
    delete json.newest
    await route.fulfill({ response, json })
  })
  await edit(page, change('description', description, 'Mine.'))
  const question = page.getByRole('alertdialog')
  await expect(question).toContainText('By the agent.')
  await expect(question).not.toContainText('agent-a')
})

test('a new answer takes the refused one out of Not saved while the old question is still on screen', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await here(page)
  const agent = await nonlinear.asAgent('agent-a')
  const ask = await agent.call({ ask: { issue: free, question: 'Which day?', choices: [], pick: null, reason: null, meanwhile: null } })
  await page.evaluate(() => {
    const { store } = window as unknown as { store: Store }
    store.watch('ask_list', { parts: ['asks'] })
  })
  const questions = () => page.evaluate(() => (window as unknown as { store: Store }).store.answered('ask_list').answer)
  await expect.poll(questions).toContainEqual(expect.objectContaining({ id: ask }))
  let wait = false
  let letGo: () => void = () => undefined
  const held = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: unknown }
    if (JSON.stringify(op).includes('"Monday"')) return route.fulfill({ status: 400, json: { message: 'Try again.', detail: null } })
    if (wait && op === 'ask_list') await held
    return route.continue()
  })
  const answer = (text: string) => page.evaluate(({ ask, text }) => {
    const { store } = window as unknown as { store: Store }
    return store.call({ owner: { answer: { ask, answer: text } } }).catch(() => undefined)
  }, { ask, text })
  await answer('Monday')
  await bar(page).getByRole('button', { name: 'Review change', exact: true }).click()
  await expect(list(page)).toContainText(`Your answer to question ${String(ask)}`)
  wait = true
  try {
    await answer('Tuesday')
    await expect(list(page)).toHaveCount(0)
    await expect(bar(page)).toHaveCount(0)
    expect(await questions()).toContainEqual(expect.objectContaining({ id: ask }))
    await expect(page.getByRole('list', { name: 'Not saved' })).toBeEmpty()
    await expect.poll(() => page.evaluate(() => (window as unknown as { store: Store }).store.unsaved().map(({ state }) => state))).toEqual(['said'])
  } finally {
    letGo()
  }
  await expect.poll(questions).not.toContainEqual(expect.objectContaining({ id: ask }))
  await expect.poll(() => page.evaluate(() => (window as unknown as { store: Store }).store.unsaved().length)).toBe(0)
  await expect(page.getByRole('list', { name: 'Not saved' })).toBeEmpty()
})
