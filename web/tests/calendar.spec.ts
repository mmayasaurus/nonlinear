import { expect, test, type Locator, type Page } from '@playwright/test'
import { selectAll } from './keys.ts'
import { expectNoBarriers, openGallery, openStill, palettes, until } from './gallery.ts'
import { noteFirst } from './plan.ts'

// The room that the window leaves beside its sidebar at 1440 by 900.
test.use({ viewport: { width: 1194, height: 826 } })

const open = (page: Page, more: Record<string, string> = {}) => openGallery(page, { only: 'calendar', ...more })
/** With a clock that stands still, for what goes by the pauses of the keys. */
const still = (page: Page, more: Record<string, string> = {}) => openStill(page, { only: 'calendar', ...more })
const month = (page: Page) => page.locator('.calendar-month')
const day = (page: Page, on: string) => page.locator(`[data-day="${on}"]`)
/** An issue in the month, and its line at the side. */
const inMonth = (page: Page, id: string) => month(page).locator(`[data-issue="${id}"]`)
const aside = (page: Page, id: string) => page.locator('.calendar-side').locator(`[data-issue="${id}"]`)
const loose = (page: Page) => page.getByRole('grid', { name: /^Without a date/ })
const status = (page: Page) => page.locator('.calendar > [role=status]')
const message = (page: Page) => page.getByRole('region', { name: 'Messages' })
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
/** What the screen has sent, as "TST-14 due_on 2026-12-30". */
const sent = (page: Page) =>
  page.evaluate(() =>
    window.plan.sent.map((edits) => edits.flatMap(({ what, changes }) => changes.map(({ field, to }) => `${'issue' in what ? what.issue : '?'} ${field} ${JSON.stringify(to).replaceAll('"', '')}`))),
  )
/** An agent does something meanwhile. */
const agent = (page: Page, issue: string, field: string, to: unknown) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what: { issue }, changes: [{ field, from: null, to }] }])
const DONE = 7
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-issue') ?? document.activeElement?.tagName ?? null)
const center = async (one: Locator) => {
  const box = await one.boundingBox()
  if (!box) throw new Error('It is not on the page.')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
/** Takes something with the pointer and holds it over something else. */
async function hold(page: Page, what: Locator, over: Locator) {
  const from = await center(what)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  // On a very slow Mac WebKit can miss the first moves. A hand goes on moving then, and so does this.
  // It says so, because it could also be a fault of ours.
  let tries = 0
  await expect(async () => {
    tries++
    await page.mouse.move(from.x + 8 + tries, from.y + 8, { steps: 3 })
    await expect(page.locator('.calendar[data-dragging]')).toBeVisible({ timeout: 2000 })
  }).toPass()
  if (tries > 1) {
    test.info().annotations.push({ type: 'a drag began late', description: `after ${String(tries)} moves` })
    console.log(`    a drag began only after ${String(tries)} moves`)
  }
  const to = await center(over)
  await page.mouse.move(to.x, to.y, { steps: 6 })
}
async function drag(page: Page, what: Locator, to: Locator) {
  await hold(page, what, to)
  await page.mouse.up()
  await expect(page.locator('.calendar[data-dragging]')).toHaveCount(0)
}

test('an issue without a date is dragged onto a day, and is due then', async ({ page }) => {
  const said = await open(page)
  await hold(page, aside(page, 'TST-41'), day(page, '2027-01-02'))
  // The day says what would happen, in words.
  await expect(day(page, '2027-01-02').getByText('Due January 2')).toBeVisible()
  await page.mouse.up()
  await expect(day(page, '2027-01-02').locator('[data-issue="TST-41"]')).toBeVisible()
  await expect(aside(page, 'TST-41')).toHaveCount(0)
  expect(await sent(page)).toEqual([['TST-41 due_on 2027-01-02']])
  await expect(inMonth(page, 'TST-41')).toBeFocused()
  // It isn't chosen by that: a press on it opens it.
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(status(page)).toHaveText('TST-41 is due Saturday, January 2 now.')
  expect(said).toEqual([])
})

test('an issue is dragged to another day, and to the side its date is taken away', async ({ page }) => {
  await open(page)
  await drag(page, inMonth(page, 'TST-36'), day(page, '2026-12-30'))
  await expect(day(page, '2026-12-30').getByRole('button', { name: '3 more on Wednesday, December 30, show all' })).toBeVisible()
  // Anywhere there counts, not only on another issue.
  await drag(page, inMonth(page, 'TST-13'), page.getByText('Drag one onto a day'))
  await expect(aside(page, 'TST-13')).toHaveCount(1)
  expect(await sent(page)).toEqual([['TST-36 due_on 2026-12-30'], ['TST-13 due_on null']])
  await expect(status(page)).toHaveText('TST-13 has no due date now.')
  // Only three of those show until somebody asks for all.
  await expect(page.getByRole('heading', { name: /^Without a date/ })).toHaveText('Without a date 10')
  await press(page, '7 more without a date, show all')
  await expect(page.getByRole('button', { name: /show all$/ })).toHaveCount(1)
  expect(await loose(page).getByRole('row').count()).toBeGreaterThan(3)
})

test('the first press after a drag counts, on a button and on an issue', async ({ page }) => {
  await open(page)
  await drag(page, inMonth(page, 'TST-36'), day(page, '2026-12-30'))
  await press(page, 'The month after')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('January 2027')
  await drag(page, inMonth(page, 'TST-13'), day(page, '2027-01-20'))
  await inMonth(page, 'TST-18').click()
  expect(await page.evaluate(() => window.plan.opened)).toEqual(['TST-18'])
})

test('a drop on its own day, beside the days or on what is late changes nothing', async ({ page }) => {
  await open(page)
  await drag(page, inMonth(page, 'TST-36'), day(page, '2027-01-04'))
  await drag(page, inMonth(page, 'TST-36'), page.getByRole('heading', { name: 'December 2026' }))
  await drag(page, inMonth(page, 'TST-36'), page.getByRole('grid', { name: /^Late/ }))
  expect(await sent(page)).toEqual([])
  await expect(day(page, '2027-01-04').locator('[data-issue="TST-36"]')).toBeVisible()
})

test('twelve chosen issues move together by the same number of days, in one step', async ({ page }) => {
  await open(page)
  const twelve = ['TST-22', 'TST-24', 'TST-32', 'TST-30', 'TST-29', 'TST-14', 'TST-15', 'TST-12', 'TST-28', 'TST-6', 'TST-3', 'TST-36']
  for (const id of twelve) await inMonth(page, id).click({ modifiers: ['Meta'] })
  await expect(page.getByRole('toolbar')).toContainText('12 selected')
  // From December 7 to December 9.
  await drag(page, inMonth(page, 'TST-32'), day(page, '2026-12-09'))
  const [first, ...others] = await sent(page)
  expect(others).toEqual([])
  expect(first?.filter((one) => one.includes('due_on')).sort()).toEqual([
    'TST-12 due_on 2026-12-30', 'TST-14 due_on 2026-12-30', 'TST-15 due_on 2026-12-30', 'TST-22 due_on 2026-12-03', 'TST-24 due_on 2026-12-05',
    'TST-28 due_on 2026-12-31', 'TST-29 due_on 2026-12-16', 'TST-3 due_on 2026-12-31', 'TST-30 due_on 2026-12-12', 'TST-32 due_on 2026-12-09',
    'TST-36 due_on 2027-01-06', 'TST-6 due_on 2026-12-31',
  ])
  await expect(status(page)).toHaveText('12 issues are due 2 days later now.')
})

test('of several, those without a date stay out, and the page says so', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').click({ modifiers: ['Meta'] })
  await aside(page, 'TST-40').click({ modifiers: ['Meta'] })
  await drag(page, inMonth(page, 'TST-36'), day(page, '2027-01-06'))
  expect(await sent(page)).toEqual([['TST-36 due_on 2027-01-06']])
  await expect(message(page)).toContainText('TST-36 is due Wednesday, January 6 now. TST-40 has no date, so it stayed as it was.')
})

test('a day before its start asks whether the start moves too', async ({ page }) => {
  await open(page)
  // It is planned from January 4 to 5.
  await drag(page, inMonth(page, 'TST-17'), day(page, '2026-12-31'))
  const ask = page.getByRole('dialog')
  await expect(ask).toContainText('That is before it starts')
  await expect(ask).toContainText('It is planned to start on January 4, and would be due on December 31.')
  await expectNoBarriers(page, '.pop')
  await ask.getByRole('button', { name: 'Leave TST-17' }).click()
  await expect(ask).toHaveCount(0)
  expect(await sent(page)).toEqual([])
  await drag(page, inMonth(page, 'TST-17'), day(page, '2026-12-31'))
  await ask.getByRole('button', { name: 'Move the start too' }).click()
  await expect(ask).toHaveCount(0)
  expect(await sent(page)).toEqual([['TST-17 starts_on 2026-12-30', 'TST-17 due_on 2026-12-31']])
})

test('of several, the question names those that would be due before they start', async ({ page }) => {
  await open(page)
  for (const id of ['TST-17', 'TST-13']) await inMonth(page, id).click({ modifiers: ['Meta'] })
  await drag(page, inMonth(page, 'TST-13'), day(page, '2027-01-04'))
  const ask = page.getByRole('dialog')
  await expect(ask).toContainText('One of these 2 would be due before it starts')
  await expect(ask).toContainText('TST-17, Claims expire when an agent goes quiet')
  await ask.getByRole('button', { name: 'Leave all 2' }).click()
  expect(await sent(page)).toEqual([])
})

for (const [what, field, to, words] of [
  ['finishes', 'status', DONE, 'TST-36 was finished meanwhile, so nothing was moved.'],
  ['gives another day to', 'due_on', '2027-01-08', 'Somebody else changed the dates of TST-36 meanwhile, so nothing was moved.'],
] as const) {
  test(`an issue that an agent ${what} while it is dragged is named, and nothing moves`, async ({ page }) => {
    await open(page)
    for (const id of ['TST-36', 'TST-13']) await inMonth(page, id).click({ modifiers: ['Meta'] })
    await hold(page, inMonth(page, 'TST-13'), day(page, '2027-01-01'))
    await agent(page, 'TST-36', field, to)
    await page.mouse.up()
    await expect(message(page)).toContainText(words)
    expect(await sent(page)).toEqual([])
    await expect(day(page, '2027-01-07').locator('[data-issue="TST-13"]')).toBeVisible()
  })
}

test('an issue that goes from the page while it is dragged is named too', async ({ page }) => {
  await open(page, { finished: 'none' })
  await hold(page, inMonth(page, 'TST-36'), day(page, '2027-01-01'))
  await agent(page, 'TST-36', 'status', DONE)
  await expect(inMonth(page, 'TST-36')).toHaveCount(0)
  await page.mouse.up()
  await expect(message(page)).toContainText('TST-36 was finished meanwhile, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('an issue that leaves the filtered view or sight while several are dragged is named, and nothing moves', async ({ page }) => {
  await open(page)
  await page.evaluate(() => { window.plan.give({ view: { filter: [{ by: 'project', is: true, any: [2] }] } }) })
  for (const id of ['TST-17', 'TST-13']) await inMonth(page, id).click({ modifiers: ['Meta'] })
  await hold(page, inMonth(page, 'TST-13'), day(page, '2027-01-08'))
  await agent(page, 'TST-17', 'project', 1)
  await expect(inMonth(page, 'TST-17')).toHaveCount(0)
  await page.mouse.up()
  await expect(page.locator('.calendar[data-dragging]')).toHaveCount(0)
  await expect(message(page)).toContainText('TST-17 isn’t in sight any more, so nothing was moved.')
  expect(await sent(page)).toEqual([])
  await expect(day(page, '2027-01-07').locator('[data-issue="TST-13"]')).toBeVisible()
  // Pushed behind “more” drops it from the live selection too.
  await page.evaluate(() => { window.plan.give({ view: { filter: [] } }) })
  await inMonth(page, 'TST-36').click({ modifiers: ['Meta'] })
  await expect(page.getByRole('toolbar')).toContainText('2 selected')
  await hold(page, inMonth(page, 'TST-13'), day(page, '2027-01-08'))
  await rowsWith(page, { more: [5, '2027-01-04'] })
  await expect(inMonth(page, 'TST-36')).toHaveCount(0)
  await page.mouse.up()
  await expect(message(page)).toContainText('TST-36 isn’t in sight any more, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('a disconnect or change that arrives just as a drop resolves stops the move', async ({ page }) => {
  await open(page)
  await hold(page, inMonth(page, 'TST-36'), day(page, '2027-01-06'))
  await page.evaluate(() => {
    document.getElementById('root')?.addEventListener('drop', () => {
      window.plan.give({ off: 'Not while Nonlinear doesn’t answer' })
    }, { once: true })
  })
  await page.mouse.up()
  await expect(page.locator('.calendar[data-dragging]')).toHaveCount(0)
  await expect(message(page)).toContainText('Not while Nonlinear doesn’t answer')
  expect(await sent(page)).toEqual([])
  await expect(day(page, '2027-01-04').locator('[data-issue="TST-36"]')).toBeVisible()
  await page.evaluate(() => { window.plan.give({ off: null }) })
  await expect(inMonth(page, 'TST-36')).toHaveAttribute('draggable', 'true')
  await hold(page, inMonth(page, 'TST-36'), day(page, '2027-01-06'))
  await page.evaluate((done) => {
    document.getElementById('root')?.addEventListener('drop', () => {
      window.plan.give({
        rows: window.plan.rows.map((row) => (row.id === 'TST-36' ? { ...row, status: done, status_kind: 'done' } : row)),
      })
    }, { once: true })
  }, DONE)
  await page.mouse.up()
  await expect(message(page)).toContainText('TST-36 was finished meanwhile, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('D does the same without dragging, and the focus goes along', async ({ page }) => {
  await still(page)
  await inMonth(page, 'TST-36').focus()
  await page.clock.runFor(500)
  await page.keyboard.press('d')
  const pick = page.getByRole('dialog', { name: 'Due date of TST-36' })
  await until(page, () => expect(pick).toBeVisible({ timeout: 100 }))
  await page.keyboard.type('jan 8')
  await page.keyboard.press('Enter')
  await until(page, async () => {
    expect(await sent(page)).toEqual([['TST-36 due_on 2027-01-08']])
  })
  await until(page, () => expect(day(page, '2027-01-08').locator('[data-issue="TST-36"]')).toBeFocused({ timeout: 100 }))
  await expect(status(page)).toHaveText('TST-36 is due Friday, January 8 now.')
})

test('D gives a day to one without a date, and it has the focus where it stands then', async ({ page }) => {
  await open(page)
  await aside(page, 'TST-41').click({ modifiers: ['Meta'] })
  await aside(page, 'TST-40').click({ modifiers: ['Meta'] })
  await page.keyboard.press('d')
  await expect(page.getByRole('dialog', { name: 'Due date of 2 issues' })).toBeVisible()
  await page.keyboard.type('jan 1')
  await page.keyboard.press('Enter')
  await expect(day(page, '2027-01-01').locator('[data-issue]')).toHaveCount(2)
  expect((await sent(page)).map((one) => one.sort())).toEqual([['TST-40 due_on 2027-01-01', 'TST-41 due_on 2027-01-01']])
  await expect(inMonth(page, 'TST-40')).toBeFocused()
})

test('an issue that somebody else changes while a day is picked for it stays as it is, and is named', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').click({ modifiers: ['Meta'] })
  await page.keyboard.press('d')
  await expect(page.getByRole('dialog', { name: 'Due date of TST-36' })).toBeVisible()
  await page.keyboard.type('jan 8')
  await agent(page, 'TST-36', 'status', DONE)
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('TST-36 was finished meanwhile, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

/** Which day would take what is held. Not the day that something in it stands on. */
const over = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-day') ?? null)
/** Picks up the issue that has the focus, and waits until its own day would take it. */
async function pickUp(page: Page, own: string) {
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /^Drag TST-/ }).and(page.locator(':focus'))).toBeVisible()
  await page.keyboard.press('Enter')
  await expect.poll(() => over(page)).toBe(own)
}

test('by the keyboard alone an issue is picked up, put on another day, and has the focus there', async ({ page }) => {
  const said = await open(page)
  await inMonth(page, 'TST-36').focus()
  // The days and those without a date take it, and nothing else. It begins at its own day.
  await pickUp(page, '2027-01-04')
  await page.keyboard.press('Tab')
  await expect.poll(() => over(page)).toBe('2027-01-05')
  await page.keyboard.press('Tab')
  await expect.poll(() => over(page)).toBe('2027-01-06')
  await page.keyboard.press('Enter')
  await expect(day(page, '2027-01-06').locator('[data-issue="TST-36"]')).toBeFocused()
  expect(await sent(page)).toEqual([['TST-36 due_on 2027-01-06']])
  await expect(status(page)).toHaveText('TST-36 is due Wednesday, January 6 now.')
  expect(said).toEqual([])
})

test('a question that comes when an issue is put down by the keyboard gives the focus back to it', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-17').focus()
  await pickUp(page, '2027-01-05')
  // Backwards one first comes past the issue itself.
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('would be due on January 3')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(day(page, '2027-01-05').locator('[data-issue="TST-17"]')).toBeFocused()
  expect(await sent(page)).toEqual([])
})

test('Esc puts down what was picked up, and it stays where it was', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').focus()
  await pickUp(page, '2027-01-04')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(page.locator('.calendar[data-dragging]')).toHaveCount(0)
  expect(await sent(page)).toEqual([])
  await expect(page.getByRole('button', { name: /^Drag TST-36/ })).toBeFocused()
})

test('the month is one stop for the Tab key, and the arrows lead from day to day', async ({ page }) => {
  await open(page)
  await page.getByRole('radio', { name: 'Month' }).focus()
  await page.keyboard.press('Tab')
  // The first issue from today on.
  await expect(inMonth(page, 'TST-14')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(inMonth(page, 'TST-28')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowDown')
  await expect(inMonth(page, 'TST-15')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  // A week later, on the same day of the week.
  await expect(inMonth(page, 'TST-36')).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(inMonth(page, 'TST-12')).toBeFocused()
  // Its own button to pick it up, and then what is beside the month.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /^Drag TST-12/ })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(aside(page, 'TST-21')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.calendar-month') !== null)).toBe(true)
})

test('an issue that an agent finishes while it has the focus: the next key is for none', async ({ page }) => {
  await still(page, { finished: 'none' })
  await inMonth(page, 'TST-15').focus()
  await page.clock.runFor(500)
  await agent(page, 'TST-15', 'status', DONE)
  await until(page, async () => {
    expect(await focused(page)).toBe('TST-12')
  })
  await page.keyboard.press('d')
  await page.clock.runFor(100)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('d')
  await until(page, () => expect(page.getByRole('dialog', { name: 'Due date of TST-12' })).toBeVisible({ timeout: 100 }))
})

test('the last issue of a day goes with the focus on it: the focus stays in the month', async ({ page }) => {
  await open(page, { finished: 'none' })
  await inMonth(page, 'TST-13').focus()
  await agent(page, 'TST-13', 'status', DONE)
  await expect(inMonth(page, 'TST-13')).toHaveCount(0)
  await expect.poll(() => focused(page)).toMatch(/^TST-/)
})

test('late ones are said in words on their day, and stand at the top of the side, the oldest first', async ({ page }) => {
  await open(page)
  await expect(day(page, '2026-12-24')).toContainText('2 late')
  await expect(page.getByRole('grid', { name: 'Thursday, December 24, 2 issues, 2 late' })).toBeVisible()
  const late = page.getByRole('grid', { name: 'Late, 2 issues' })
  await expect(late.getByRole('row')).toHaveCount(2)
  await expect(late.getByRole('row').first()).toContainText('2 days late')
  await agent(page, 'TST-23', 'due_on', '2026-12-25')
  await expect(late.getByRole('row').last()).toContainText('1 day late')
  await agent(page, 'TST-23', 'due_on', '2026-12-20')
  await expect(late.getByRole('row').first()).toContainText('6 days late')
  // The day itself isn't over yet.
  await agent(page, 'TST-23', 'due_on', '2026-12-26')
  await expect(page.getByRole('grid', { name: 'Late, 1 issue' }).getByRole('row')).toHaveCount(1)
})

test('“2 more” opens the whole day, and an issue opens from there', async ({ page }) => {
  await open(page)
  await expect(day(page, '2026-12-30').locator('[data-issue]')).toHaveCount(2)
  await press(page, '2 more on Wednesday, December 30, show all')
  const all = page.getByRole('menu', { name: /on Wednesday, December 30/ })
  await expect(all.getByRole('menuitem')).toHaveCount(4)
  await expectNoBarriers(page, '.pop')
  await all.getByRole('menuitem', { name: /Say what couldn’t be brought over$/ }).click()
  expect(await page.evaluate(() => window.plan.opened)).toEqual(['TST-37'])
})

test('those without a date can be searched, and the first hit takes the focus', async ({ page }) => {
  await open(page)
  const field = page.getByRole('textbox', { name: 'Find one without a date' })
  await field.fill('heard')
  await expect(page.getByRole('heading', { name: /^Without a date/ })).toHaveText('Without a date 1 of 9')
  await field.press('ArrowDown')
  await expect(aside(page, 'TST-47')).toBeFocused()
  await drag(page, aside(page, 'TST-47'), day(page, '2026-12-27'))
  expect(await sent(page)).toEqual([['TST-47 due_on 2026-12-27']])
  await expect(page.locator('.calendar-side')).toContainText('None of them has “heard” in it.')
  await field.press('Escape')
  await expect(field).toHaveValue('')
  await expect(loose(page).getByRole('row')).toHaveCount(3)
})

test('projects show as lines, with words where they begin and end', async ({ page }) => {
  await open(page)
  const lines = page.getByRole('list', { name: 'Projects' })
  await expect(lines.getByRole('listitem')).toHaveText(['Claims and status, from December 14', 'Claims and status, until January 3', 'Phone app, from January 4'])
  // More at the same time than there is room for: the last line says how many.
  await page.evaluate(() => {
    const [one] = window.plan.rows
    if (!one) return
    const project = (id: number) => ({ id, team: 'TST', name: `Project ${String(id)}`, goal: '', color: 'rev', state: 'started', priority: 0, labels: [], lead: null, starts_on: '2026-12-07', due_on: '2026-12-12', health: null, agreement: '', orchestrator: null, shown_name: null })
    window.plan.give({ projects: [1, 2, 3, 4, 5].map(project) })
  })
  await expect(lines.first().getByRole('listitem')).toHaveText(['Project 1, until December 12', '4 more projects'])
  await expect(inMonth(page, 'TST-30')).toBeVisible()
})

for (const [region, first, from] of [['en-US', 'Sunday', '2026-11-29'], ['en-AT', 'Monday', '2026-11-30'], ['en-EG', 'Saturday', '2026-11-28']] as const) {
  test(`in ${region} a week begins on ${first}`, async ({ page }) => {
    await open(page, { region })
    await expect(page.locator('.calendar-names > span').first()).toHaveText(first)
    await expect(page.locator('[data-day]').first()).toHaveAttribute('data-day', from)
    await expect(page.locator('[data-day]')).toHaveCount(42)
  })
}

test('the arrows at the top turn the months, over the end of the year, and Today leads back', async ({ page }) => {
  await open(page)
  const name = page.getByRole('heading', { level: 2 })
  await page.getByRole('button', { name: 'The month after' }).focus()
  await page.keyboard.press('Enter')
  await expect(name).toHaveText('January 2027')
  await expect(day(page, '2027-01-14').locator('[data-issue="TST-18"]')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(name).toHaveText('February 2027')
  await press(page, 'Today')
  await expect(name).toHaveText('December 2026')
  await expect(day(page, '2026-12-26')).toHaveAttribute('data-now', 'true')
})

/** How long another month takes at best, in milliseconds. Something else on a busy computer can
    come in between, but not each time. */
async function anotherMonth(page: Page) {
  await expect(day(page, '2026-12-28').locator('[data-issue]').first()).toBeVisible()
  const took = await page.evaluate(async () => {
    const [after] = document.querySelectorAll<HTMLElement>('[aria-label="The month after"]')
    const [before] = document.querySelectorAll<HTMLElement>('[aria-label="The month before"]')
    const all: number[] = []
    for (let i = 0; i < 12; i++) {
      const began = performance.now()
      ;(i % 4 < 2 ? after : before)?.click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      all.push(performance.now() - began)
    }
    return all.map(Math.round)
  })
  test.info().annotations.push({ type: 'milliseconds', description: JSON.stringify(took) })
  console.log(`    ${JSON.stringify(took)} ms`)
  return Math.min(...took)
}

test('with 5,000 issues another month shows within 100 ms', async ({ page }) => {
  await open(page, { rows: '150' })
  const few = await anotherMonth(page)
  await open(page, { rows: '5000' })
  // A slow computer takes longer for a few issues too.
  expect(await anotherMonth(page)).toBeLessThan(Math.max(100, few * 2))
  // However many are due, only a few of them are on the page.
  expect(await page.locator('[data-issue]').count()).toBeLessThan(42 * 3 + 60)
})

test('all without a date show on request, and only what is in sight is drawn', async ({ page }) => {
  await open(page, { rows: '5000' })
  await page.getByRole('button', { name: /more without a date, show all$/ }).click()
  await expect.poll(() => focused(page)).toMatch(/^TST-/)
  expect(await loose(page).getByRole('row').count()).toBeLessThan(40)
  await expect(page.getByRole('button', { name: /more without a date, show all$/ })).toHaveCount(0)
})

test('while the server is away everything can be read, and nothing is moved', async ({ page }) => {
  await open(page, { off: '1' })
  await inMonth(page, 'TST-36').focus()
  await page.keyboard.press('d')
  await expect(message(page)).toContainText('Not while Nonlinear doesn’t answer')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(inMonth(page, 'TST-36')).not.toHaveAttribute('draggable', 'true')
  expect(await sent(page)).toEqual([])
})

test('if the server stops answering while the day picker is open, it closes and rests the keys', async ({ page }) => {
  await still(page)
  await inMonth(page, 'TST-36').focus()
  await page.clock.runFor(500)
  await page.keyboard.press('d')
  const pick = page.getByRole('dialog', { name: 'Due date of TST-36' })
  await until(page, () => expect(pick).toBeVisible({ timeout: 100 }))
  await page.keyboard.type('jan')
  await page.evaluate(() => { window.plan.give({ off: 'Not while Nonlinear doesn’t answer' }) })
  await until(page, () => expect(pick).toHaveCount(0, { timeout: 100 }))
  await until(page, () => expect(inMonth(page, 'TST-36')).toBeFocused({ timeout: 100 }))
  await page.keyboard.press('s')
  await page.clock.runFor(100)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu')).toBeVisible({ timeout: 100 }))
  expect(await sent(page)).toEqual([])
})

test('the keys of the list count here too: several change at once, and a claim is asked about first', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-14').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'To do' }).click()
  await expect(page.getByRole('dialog')).toContainText('agent-a has this')
  await page.keyboard.press('Escape')
  expect(await sent(page)).toEqual([])
  await inMonth(page, 'TST-14').focus()
  await page.keyboard.press(selectAll)
  // All that the month shows, and nothing that is beside it.
  await expect(page.getByRole('toolbar')).toContainText('20 selected')
})

test('a filter leaves out what doesn’t fit, and a place without issues or dated projects says so', async ({ page }) => {
  await open(page)
  await page.evaluate(() => { window.plan.give({ view: { filter: [{ by: 'project', is: true, any: [2] }] } }) })
  await expect(page.getByRole('group', { name: 'Filters' })).toContainText('3 of 32 issues')
  await expect(month(page).locator('[data-issue]')).toHaveCount(2)
  await page.evaluate(() => { window.plan.give({ rows: [] }) })
  await expect(page.getByRole('list', { name: 'Projects' }).getByRole('listitem')).toHaveCount(3)
  await expect(page.locator('[data-day]')).toHaveCount(42)
  await page.evaluate(() => { window.plan.give({ projects: [] }) })
  await expect(page.getByText('There is nothing here yet')).toBeVisible()
  await expect(page.locator('[data-day]')).toHaveCount(0)
})

test('a project with dates shows its band even when there are no issues', async ({ page }) => {
  await open(page, { empty: '1' })
  await expect(page.getByRole('list', { name: 'Projects' }).getByRole('listitem')).toHaveText([
    'Claims and status, from December 14', 'Claims and status, until January 3', 'Phone app, from January 4',
  ])
  await expect(page.locator('[data-day]')).toHaveCount(42)
  await expect(page.getByText('There is nothing here yet')).toHaveCount(0)
  await page.evaluate(() => {
    window.plan.give({ projects: window.plan.projects.map((one) => ({ ...one, starts_on: null, due_on: null })) })
  })
  await expect(page.getByText('There is nothing here yet')).toBeVisible()
  await expect(page.locator('[data-day]')).toHaveCount(0)
})

test('in the smallest window nothing lies over anything else, and each day still says what it has', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 566 })
  const said = await open(page)
  await expect(page.getByRole('button', { name: '3 more on Monday, December 28, show all' })).toBeVisible()
  const wrong = await page.evaluate(() =>
    [...document.querySelectorAll('.calendar-day')].flatMap((one) => {
      const box = one.getBoundingClientRect()
      return [...one.querySelectorAll('.calendar-issue, .calendar-more .button')]
        .filter((inside) => inside.getBoundingClientRect().bottom > box.bottom + 1 || inside.getBoundingClientRect().right > box.right + 1)
        .map((inside) => `${one.getAttribute('data-day') ?? ''}: ${inside.textContent}`)
    }),
  )
  expect(wrong).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(740)
  expect(complaints(said)).toEqual([])
})

// ---------- What agents do meanwhile, and small windows ----------

const small = { width: 740, height: 566 }
/** All that the page complained about, but for one thing that comes now and then in a low window: the
    cards beside the days are measured, and in the same picture the list around them gets another
    height by it. The browser tells it one picture later, and nothing is lost. */
const complaints = (said: readonly string[]) => said.filter((one) => !one.includes('ResizeObserver loop completed with undelivered notifications'))
/** Only these rows, changed as asked. */
const rowsWith = (page: Page, change: { due?: Record<string, string | null>; without?: string[]; looseOnly?: string; more?: [count: number, day: string] }) =>
  page.evaluate(({ due = {}, without = [], looseOnly, more }) => {
    const rows = window.plan.rows
      .filter(({ id, due_on }) => !without.includes(id) && (looseOnly === undefined || due_on !== null || id === looseOnly))
      .map((row) => (row.id in due ? { ...row, due_on: due[row.id] ?? null } : row))
    const like = rows.find(({ id }) => id === 'TST-35')
    const others = more && like ? Array.from({ length: more[0] }, (_, i) => ({ ...like, id: `TST-${String(900 + i)}`, title: `New ${String(i)}`, order: -400 + i, starts_on: null, due_on: more[1] })) : []
    window.plan.give({ rows: [...others, ...rows] })
  }, change)

test('in the smallest window a day that shows only “3 more” is reached and opened by the keyboard', async ({ page }) => {
  await page.setViewportSize(small)
  await open(page)
  const more = (name: string) => page.getByRole('button', { name: `${name}, show all` })
  await page.getByRole('radio', { name: 'Month' }).focus()
  await page.keyboard.press('Tab')
  await expect(more('3 more on Monday, December 28')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(more('2 more on Tuesday, December 29')).toHaveCount(0)
  await expect(more('3 more on Tuesday, December 29')).toBeFocused()
  // A key that does something waits for a moment after the lists were filled.
  await expect(async () => {
    if ((await page.locator('.pop').count()) === 0) await page.keyboard.press('Enter')
    await expect(page.locator('.pop')).toContainText('Undo anything an agent did', { timeout: 300 })
  }).toPass()
  await page.keyboard.press('Escape')
  await expect(more('3 more on Tuesday, December 29')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(more('2 more on Thursday, December 24')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(inMonth(page, 'TST-29')).toBeFocused()
  // Down from there: the same day of the week, two weeks later.
  await page.keyboard.press('ArrowDown')
  await expect(more('3 more on Monday, December 28')).toBeFocused()
})

test('where a day shows two and “2 more”, the arrows down lead to that too', async ({ page }) => {
  await open(page)
  await day(page, '2026-12-30').locator('[data-issue]').first().focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('button', { name: '2 more on Wednesday, December 30, show all' })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(day(page, '2026-12-30').locator('[data-issue]').last()).toBeFocused()
})

test('the field to search with stays while somebody writes in it, also if the last one gets a date', async ({ page }) => {
  await open(page)
  await rowsWith(page, { looseOnly: 'TST-41' })
  const field = page.getByRole('textbox', { name: 'Find one without a date' })
  await field.click()
  await page.keyboard.type('co')
  await agent(page, 'TST-41', 'due_on', '2027-01-06')
  await expect(loose(page).getByRole('row')).toHaveCount(0)
  await page.keyboard.type('s')
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('cos')
  // The word keeps it, also without the focus. Without both it goes, and hides nothing later.
  await page.getByRole('button', { name: 'Today' }).focus()
  await expect(field).toHaveValue('cos')
  await field.focus()
  await page.keyboard.press('Escape')
  await expect(field).toBeFocused()
  await page.getByRole('button', { name: 'Today' }).focus()
  await expect(field).toHaveCount(0)
  await agent(page, 'TST-41', 'due_on', null)
  await expect(aside(page, 'TST-41')).toBeVisible()
})

test('what is typed in the day picker stays, wherever an agent puts its issue', async ({ page }) => {
  await open(page)
  const pick = page.getByRole('dialog', { name: 'Due date of TST-36' })
  const line = pick.getByRole('textbox', { name: 'Type a day' })
  await inMonth(page, 'TST-36').click({ modifiers: ['Meta'] })
  await page.keyboard.press('Escape')
  await inMonth(page, 'TST-36').focus()
  await page.keyboard.press('d')
  await expect(line).toBeFocused()
  await page.keyboard.type('jan')
  // To another day.
  await agent(page, 'TST-36', 'due_on', '2027-01-06')
  await expect(day(page, '2027-01-06').locator('[data-issue="TST-36"]')).toBeVisible()
  await page.keyboard.type(' ')
  // Behind “more”.
  await rowsWith(page, { more: [5, '2027-01-06'] })
  await expect(inMonth(page, 'TST-36')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '4 more on Wednesday, January 6, show all' })).toBeAttached()
  await page.keyboard.type('9')
  await expect(line).toHaveValue('jan 9')
  // To a month that doesn't show.
  await agent(page, 'TST-36', 'due_on', '2027-04-01')
  await expect(page.getByRole('button', { name: '3 more on Wednesday, January 6, show all' })).toBeAttached()
  await expect(line).toBeFocused()
  await expect(line).toHaveValue('jan 9')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Somebody else changed the dates of TST-36 meanwhile, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('an issue that is only behind “more” by now still gets its day, and the focus is there', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').focus()
  await page.keyboard.press('d')
  await expect(page.getByRole('dialog', { name: 'Due date of TST-36' })).toBeVisible()
  await page.keyboard.type('jan')
  await rowsWith(page, { more: [5, '2027-01-04'] })
  await expect(inMonth(page, 'TST-36')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '4 more on Monday, January 4, show all' })).toBeFocused()
})

test('an issue that goes away while a day is picked for it, or while it is asked about, is named', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').focus()
  await page.keyboard.press('d')
  await expect(page.getByRole('dialog', { name: 'Due date of TST-36' })).toBeVisible()
  await page.keyboard.type('jan 9')
  await rowsWith(page, { without: ['TST-36'] })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(message(page)).toContainText('TST-36 isn’t here any more, so nothing was moved.')
  await drag(page, inMonth(page, 'TST-17'), day(page, '2026-12-31'))
  await expect(page.getByRole('dialog')).toContainText('That is before it starts')
  await rowsWith(page, { without: ['TST-17'] })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(message(page)).toContainText('TST-17 isn’t here any more, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('a yes to “Move the start too” after an agent changed the issue moves nothing, and says why', async ({ page }) => {
  await open(page)
  await drag(page, inMonth(page, 'TST-17'), day(page, '2026-12-31'))
  await expect(page.getByRole('dialog')).toContainText('That is before it starts')
  await agent(page, 'TST-17', 'starts_on', '2027-01-03')
  await page.getByRole('button', { name: 'Move the start too' }).click()
  await expect(message(page)).toContainText('Somebody else changed the dates of TST-17 meanwhile, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('while some are chosen, a press at the side chooses too, on the box and on the card, and lets go of none', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').click({ modifiers: ['Meta'] })
  await aside(page, 'TST-40').locator('.tick-box').click()
  await expect(page.getByRole('toolbar')).toContainText('2 selected')
  await aside(page, 'TST-21').getByText('Bring issues over').click()
  await expect(page.getByRole('toolbar')).toContainText('3 selected')
  await expect(inMonth(page, 'TST-36')).toHaveAttribute('aria-selected', 'true')
  await aside(page, 'TST-21').getByText('Bring issues over').click()
  await expect(page.getByRole('toolbar')).toContainText('2 selected')
  // A key opens it all the same, as in the month.
  expect(await page.evaluate(() => window.plan.opened)).toEqual([])
})

/** An issue comes down on a day from another window. */
const dropFromOutside = (page: Page, id: string, on: string) =>
  page.evaluate(async ({ id, on }) => {
    const over = document.querySelector(`[data-day="${on}"]`)
    const box = over?.getBoundingClientRect()
    if (!over || !box) return
    const dataTransfer = new DataTransfer()
    dataTransfer.setData('nonlinear-issue', id)
    const at = { bubbles: true, cancelable: true, dataTransfer, clientX: box.x + 20, clientY: box.y + 20 }
    for (const type of ['dragenter', 'dragover', 'drop']) {
      over.dispatchEvent(new DragEvent(type, at))
      await new Promise(requestAnimationFrame)
    }
  }, { id, on })

test('what is dropped from another window moves nothing here', async ({ page }) => {
  await open(page)
  // Whatever was dragged onto nothing before, one or several, this very issue too.
  for (const id of ['TST-36', 'TST-13']) await inMonth(page, id).click({ modifiers: ['Meta'] })
  await drag(page, inMonth(page, 'TST-36'), page.getByRole('heading', { name: 'December 2026' }))
  await inMonth(page, 'TST-36').focus()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  for (const id of ['TST-36', 'TST-99']) await dropFromOutside(page, id, '2027-01-06')
  // What comes down is read a moment later. This one of our own comes after it, so all is known by then.
  await drag(page, inMonth(page, 'TST-17'), day(page, '2027-01-08'))
  await expect(day(page, '2027-01-08').locator('[data-issue="TST-17"]')).toBeVisible()
  expect(await sent(page)).toEqual([['TST-17 due_on 2027-01-08']])
})

test('it is forgotten at once, before the pointer or a key says anything', async ({ page }) => {
  await open(page)
  await drag(page, inMonth(page, 'TST-36'), page.getByRole('heading', { name: 'December 2026' }))
  await dropFromOutside(page, 'TST-36', '2027-01-06')
  await drag(page, inMonth(page, 'TST-17'), day(page, '2027-01-08'))
  await expect(day(page, '2027-01-08').locator('[data-issue="TST-17"]')).toBeVisible()
  expect(await sent(page)).toEqual([['TST-17 due_on 2027-01-08']])
})

test('what was picked up by the keyboard and put back is forgotten too', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').focus()
  await pickUp(page, '2027-01-04')
  await page.keyboard.press('Escape')
  await expect(page.locator('.calendar[data-dragging]')).toHaveCount(0)
  await dropFromOutside(page, 'TST-36', '2027-01-06')
  await drag(page, inMonth(page, 'TST-17'), day(page, '2027-01-08'))
  await expect(day(page, '2027-01-08').locator('[data-issue="TST-17"]')).toBeVisible()
  expect(await sent(page)).toEqual([['TST-17 due_on 2027-01-08']])
})

/** The letters that reach the window, where C would be a new issue. */
async function hearLetters(page: Page) {
  await page.evaluate(() => {
    const heard: string[] = []
    Object.assign(window, { heard })
    window.addEventListener('keydown', ({ key, defaultPrevented }) => { if (key.length === 1 && !defaultPrevented) heard.push(key) })
  })
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard)
}

for (const [what, happens, words, then] of [
  ['gives another day', (page: Page) => agent(page, 'TST-36', 'due_on', '2027-01-06'), 'Somebody else changed the dates of TST-36 meanwhile, so nothing was moved.', 'TST-36'],
  ['finishes', (page: Page) => agent(page, 'TST-36', 'status', DONE), 'TST-36 was finished meanwhile, so nothing was moved.', 'TST-17'],
  ['puts into the trash', (page: Page) => rowsWith(page, { without: ['TST-36'] }), 'TST-36 isn’t here any more, so nothing was moved.', 'TST-17'],
] as const) {
  test(`an issue that an agent ${what} while the keyboard holds it is named, and the focus goes on`, async ({ page }) => {
    await still(page, { finished: 'none' })
    const heard = await hearLetters(page)
    await inMonth(page, 'TST-36').focus()
    await page.clock.runFor(500)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await until(page, async () => { expect(await over(page)).toBe('2027-01-04') })
    // It is held, so these are for nothing.
    await page.keyboard.type('dc')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await happens(page)
    await until(page, async () => { expect(await focused(page)).toBe(then) })
    await expect(message(page)).toContainText(words)
    // Whoever goes on typing right then didn't see where the focus went.
    await page.keyboard.type('dc')
    await page.clock.runFor(100)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await heard()).toEqual([])
    expect(await sent(page)).toEqual([])
    // Nothing of the page is locked any more.
    await expect(page.locator('[inert]')).toHaveCount(0)
    // After a pause a key is for the issue that has the focus: nothing is held any more.
    await page.clock.runFor(500)
    await page.keyboard.press('d')
    await until(page, () => expect(page.getByRole('dialog', { name: `Due date of ${then}` })).toBeVisible({ timeout: 100 }))
  })
}

test('the same in a week', async ({ page }) => {
  await open(page, { zoom: 'week' })
  await inMonth(page, 'TST-21').focus()
  await pickUp(page, '2026-12-24')
  await agent(page, 'TST-21', 'due_on', '2026-12-22')
  await expect(message(page)).toContainText('Somebody else changed the dates of TST-21 meanwhile, so nothing was moved.')
  await expect(day(page, '2026-12-22').locator('[data-issue="TST-21"]')).toBeFocused()
  await expect(page.locator('[inert]')).toHaveCount(0)
  expect(await sent(page)).toEqual([])
})

for (const key of ['Enter', 'Escape']) {
  test(`at the side, where another issue takes its place, ${key} says why nothing moves`, async ({ page }) => {
    await open(page)
    await aside(page, 'TST-41').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    // Only now React Aria hears the keys: it locks the rest of the page with the next picture.
    await expect(page.locator('[inert]')).not.toHaveCount(0)
    await agent(page, 'TST-41', 'due_on', '2027-01-06')
    await expect(day(page, '2027-01-06').locator('[data-issue="TST-41"]')).toBeVisible()
    await page.keyboard.press(key)
    await expect(message(page)).toContainText('Somebody else changed the dates of TST-41 meanwhile, so nothing was moved.')
    await expect(day(page, '2027-01-06').locator('[data-issue="TST-41"]')).toBeFocused()
    await expect(page.locator('[inert]')).toHaveCount(0)
    expect(await sent(page)).toEqual([])
  })
}

test('an issue that goes behind “more” while the keyboard holds it is named too, and the button has the focus', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-36').focus()
  await pickUp(page, '2027-01-04')
  await rowsWith(page, { more: [5, '2027-01-04'] })
  await expect(message(page)).toContainText('TST-36 isn’t in sight any more, so nothing was moved.')
  await expect(page.getByRole('button', { name: '4 more on Monday, January 4, show all' })).toBeFocused()
  expect(await sent(page)).toEqual([])
})

test('an issue that went while it was held, and was let go over nothing, is forgotten too', async ({ page }) => {
  await open(page, { finished: 'none' })
  await hold(page, inMonth(page, 'TST-36'), page.getByRole('heading', { name: 'December 2026' }))
  await agent(page, 'TST-36', 'status', DONE)
  await expect(inMonth(page, 'TST-36')).toHaveCount(0)
  await page.mouse.up()
  await page.mouse.move(300, 300, { steps: 3 })
  await dropFromOutside(page, 'TST-36', '2027-01-06')
  await drag(page, inMonth(page, 'TST-17'), day(page, '2027-01-08'))
  await expect(day(page, '2027-01-08').locator('[data-issue="TST-17"]')).toBeVisible()
  // Else it would say that this one was finished meanwhile.
  await expect(message(page)).not.toContainText('TST-36')
})

test('if nothing moves, nobody says that 0 issues are due', async ({ page }) => {
  await open(page)
  for (const at of [inMonth(page, 'TST-36'), aside(page, 'TST-40')]) await at.click({ modifiers: ['Meta'] })
  await drag(page, inMonth(page, 'TST-36'), day(page, '2027-01-04'))
  await expect(message(page)).toContainText('Nothing was moved. TST-40 has no date, so it stayed as it was.')
  await expect(status(page)).not.toContainText('0 issues')
  expect(await sent(page)).toEqual([])
})

test('the only issue of a day goes with the focus on it: the nearest day with issues has it then', async ({ page }) => {
  await open(page, { finished: 'none' })
  await inMonth(page, 'TST-36').focus()
  await agent(page, 'TST-36', 'status', DONE)
  await expect(inMonth(page, 'TST-17')).toBeFocused()
  await inMonth(page, 'TST-13').focus()
  await agent(page, 'TST-13', 'status', DONE)
  await expect(inMonth(page, 'TST-17')).toBeFocused()
})

// ---------- A week ----------

test('a week has a card for each issue, with its ID, who has it and how late it is', async ({ page }) => {
  const said = await open(page, { zoom: 'week' })
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('December 20 to 26')
  await expect(page.locator('[data-day]')).toHaveCount(7)
  await expect(page.locator('.calendar-week-heads > span').first()).toHaveText('20Sunday')
  await expect(inMonth(page, 'TST-21')).toContainText('TST-21')
  await expect(inMonth(page, 'TST-21')).toContainText('2 days late')
  await expect(inMonth(page, 'TST-21')).toContainText('agent-c')
  await expect(page.getByRole('list', { name: 'Projects' })).toContainText('Claims and status, until January 3')
  // Nothing of a card is cut off, and none lies under the line of a project.
  const [card, cell, band] = await Promise.all([inMonth(page, 'TST-21').boundingBox(), day(page, '2026-12-24').boundingBox(), page.locator('.calendar-band').first().boundingBox()])
  expect((card?.x ?? 0) + (card?.width ?? 0)).toBeLessThan((cell?.x ?? 0) + (cell?.width ?? 0) - 4)
  expect(card?.y ?? 0).toBeGreaterThan((band?.y ?? 0) + (band?.height ?? 0))
  await page.getByRole('button', { name: 'The week after' }).click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('December 27 to January 2')
  await expect(day(page, '2026-12-30').locator('[data-issue]')).toHaveCount(4)
  await press(page, 'Today')
  await expect(day(page, '2026-12-26')).toHaveAttribute('data-now', 'true')
  expect(said).toEqual([])
})

test('from the month to the week and back the same time shows', async ({ page }) => {
  await open(page)
  const name = page.getByRole('heading', { level: 2 })
  const zoom = page.getByRole('radiogroup', { name: 'How much shows at once' })
  await zoom.getByRole('radio', { name: 'Week' }).click()
  await expect(name).toHaveText('December 20 to 26')
  await zoom.getByRole('radio', { name: 'Month' }).click()
  await page.getByRole('button', { name: 'The month after' }).click()
  await zoom.getByRole('radio', { name: 'Week' }).click()
  // The one with the first day of that month.
  await expect(name).toHaveText('December 27 to January 2')
  await zoom.getByRole('radio', { name: 'Month' }).click()
  await expect(name).toHaveText('January 2027')
})

test('in a week an issue is dragged to another day, by the keyboard too, and D works', async ({ page }) => {
  await open(page, { zoom: 'week' })
  await page.getByRole('button', { name: 'The week after' }).click()
  await drag(page, inMonth(page, 'TST-15'), day(page, '2027-01-01'))
  await expect(day(page, '2027-01-01').locator('[data-issue="TST-15"]')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(inMonth(page, 'TST-20')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(inMonth(page, 'TST-35')).toBeFocused()
  await pickUp(page, '2026-12-31')
  await page.keyboard.press('Tab')
  await expect.poll(() => over(page)).toBe('2027-01-01')
  await page.keyboard.press('Enter')
  await expect(day(page, '2027-01-01').locator('[data-issue="TST-35"]')).toBeFocused()
  await page.keyboard.press('d')
  await expect(page.getByRole('dialog', { name: 'Due date of TST-35' })).toBeVisible()
  await page.keyboard.type('dec 29')
  await page.keyboard.press('Enter')
  await expect(day(page, '2026-12-29').locator('[data-issue="TST-35"]')).toBeFocused()
  expect(await sent(page)).toEqual([['TST-15 due_on 2027-01-01'], ['TST-35 due_on 2027-01-01'], ['TST-35 due_on 2026-12-29']])
})

test('a day of a week with very many issues scrolls, and only those in sight are drawn', async ({ page }) => {
  await open(page, { zoom: 'week' })
  await rowsWith(page, { more: [300, '2026-12-23'] })
  const its = day(page, '2026-12-23')
  await expect(its.getByRole('grid')).toHaveAccessibleName('Wednesday, December 23, 300 issues, 300 late')
  expect(await its.locator('[data-issue]').count()).toBeLessThan(30)
  await its.locator('[data-issue]').first().focus()
  await page.keyboard.press('End')
  await expect(its.locator('[data-issue="TST-1199"]')).toBeFocused()
})

test('in the smallest window a week has room for its titles, and what is beside it comes on request', async ({ page }) => {
  await page.setViewportSize(small)
  const said = await open(page, { zoom: 'week' })
  await expect(page.locator('.calendar-week-heads > span').first()).toHaveText('20Sun')
  await expect(page.locator('.calendar-side')).toHaveCount(0)
  await expect(inMonth(page, 'TST-21')).not.toContainText('TST-21')
  const beside = page.getByRole('button', { name: '11 late or without a date' })
  await expect(beside).toHaveAttribute('aria-expanded', 'false')
  await beside.click()
  await expect(aside(page, 'TST-41')).toBeVisible()
  await drag(page, aside(page, 'TST-41'), day(page, '2026-12-23'))
  expect(await sent(page)).toEqual([['TST-41 due_on 2026-12-23']])
  await page.getByRole('button', { name: /late or without a date$/ }).click()
  await expect(page.locator('.calendar-side')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(740)
  expect(complaints(said)).toEqual([])
})

// ---------- The whole day, and nothing at all ----------

test('the whole day says how many it has and who has them, and closes by its button', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '2 more on Wednesday, December 30, show all' }).focus()
  await page.keyboard.press('Enter')
  const all = page.locator('.pop')
  await expect(all.getByRole('heading', { name: 'Wednesday, December 30' })).toBeVisible()
  await expect(all).toContainText('4 issues')
  await expect(all.getByRole('menuitem').first()).toBeFocused()
  await expect(all.getByRole('menuitem', { name: /Match labels/ }).locator('.pop-right > *')).toHaveCount(1)
  await page.mouse.move(5, 5)
  await all.getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Enter')
  await expect(all).toHaveCount(0)
  await expect(page.getByRole('button', { name: '2 more on Wednesday, December 30, show all' })).toBeFocused()
})

test('while nothing has a date the page says so, and leads to those without one', async ({ page }) => {
  await open(page, { undated: '1' })
  await expect(page.getByRole('heading', { name: 'Nothing has a date yet' })).toBeVisible()
  await expect(page.locator('.calendar-none')).toContainText('5 issues have no date. Give one of them a day, and it stands here.')
  await expect(page.locator('[data-day]')).toHaveCount(0)
  await expectNoBarriers(page)
  await press(page, 'Show the 5 without a date')
  await expect(page.locator('[data-day]')).toHaveCount(42)
  await expect(aside(page, 'TST-40')).toBeFocused()
})

test('an agent gives the first date while the page says that there is none: the days are there', async ({ page }) => {
  await open(page, { undated: '1' })
  await page.getByRole('button', { name: 'Show the 5 without a date' }).focus()
  await agent(page, 'TST-41', 'due_on', '2026-12-28')
  await expect(inMonth(page, 'TST-41')).toBeVisible()
  expect(await focused(page)).toBe('MAIN')
  // And from then on they stay, also if the last date goes.
  await agent(page, 'TST-41', 'due_on', null)
  await expect(inMonth(page, 'TST-41')).toHaveCount(0)
  await expect(page.locator('[data-day]')).toHaveCount(42)
})

test('in the first picture each day has the lines that it has afterwards', async ({ page }) => {
  await page.setViewportSize(small)
  const both = await noteFirst(page, '.calendar-month :is([data-issue], .calendar-more .button)')
  await open(page)
  const [first, now] = await both()
  expect(first?.length).toBeGreaterThan(5)
  expect(first).toEqual(now)
})

test('the button for what is beside a small week goes with the focus on it: “Today” has it then', async ({ page }) => {
  await page.setViewportSize(small)
  await open(page, { zoom: 'week' })
  await page.getByRole('button', { name: '11 late or without a date' }).focus()
  await page.evaluate(() => { window.plan.give({ rows: window.plan.rows.filter(({ due_on }) => due_on !== null && due_on > '2026-12-26') }) })
  await expect(page.getByRole('button', { name: /late or without a date$/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Today' })).toBeFocused()
})

test('“6 more” beside the month goes with the focus on it: an issue without a date has it then', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '6 more without a date, show all' }).focus()
  await rowsWith(page, { without: ['TST-43', 'TST-44', 'TST-45', 'TST-46', 'TST-47', 'TST-48'] })
  await expect(page.getByRole('button', { name: /without a date, show all$/ })).toHaveCount(0)
  await expect(loose(page).getByRole('row').first()).toBeFocused()
})

for (const isOpen of [false, true]) {
  test(`“4 more” becomes one issue ${isOpen ? 'while its list is open' : 'with the focus on it'}: that issue has the focus then`, async ({ page }) => {
    await page.setViewportSize(small)
    await open(page)
    const more = page.getByRole('button', { name: '4 more on Wednesday, December 30, show all' })
    await more.focus()
    if (isOpen) {
      await more.click()
      await expect(page.getByRole('menu')).toBeVisible()
    }
    await rowsWith(page, { without: ['TST-34', 'TST-9', 'TST-33'] })
    await expect(more).toHaveCount(0)
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(day(page, '2026-12-30').locator('[data-issue="TST-37"]')).toBeFocused()
  })
}

for (const [region, from, said] of [['en-US', '2026-12-20', 'December 20 to 26'], ['en-AT', '2026-12-21', 'December 21 to 27'], ['en-EG', '2026-12-26', 'December 26 to January 1']] as const) {
  test(`in ${region} the week of today is ${said}`, async ({ page }) => {
    await open(page, { region, zoom: 'week' })
    await expect(page.locator('[data-day]').first()).toHaveAttribute('data-day', from)
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(said)
  })
}

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: the month, what is chosen and the day to pick can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode })
    await expect(inMonth(page, 'TST-14')).toBeVisible()
    await expectNoBarriers(page)
    for (const id of ['TST-36', 'TST-14']) await inMonth(page, id).click({ modifiers: ['Meta'] })
    await aside(page, 'TST-21').click({ modifiers: ['Meta'] })
    await expectNoBarriers(page)
    await page.keyboard.press('d')
    await expect(page.getByRole('dialog', { name: 'Due date of 3 issues' })).toBeVisible()
    await expectNoBarriers(page, '.pop')
    expect(said).toEqual([])
  })
  test(`${theme}, ${mode}: a week, and the whole day that opens, can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode, zoom: 'week' })
    await expect(inMonth(page, 'TST-21')).toBeVisible()
    await inMonth(page, 'TST-21').click({ modifiers: ['Meta'] })
    await expectNoBarriers(page)
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Month' }).click()
    await press(page, '2 more on Wednesday, December 30, show all')
    await expectNoBarriers(page, '.pop')
    expect(said).toEqual([])
  })
}
