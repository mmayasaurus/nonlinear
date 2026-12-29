import { expect, test, type Locator, type Page } from '@playwright/test'
import type { View } from '../src/screens/issues/view.ts'
import type { PlannedRow } from '../src/screens/calendar/moves.ts'
import type { Edit } from '../src/wire/Edit.ts'
import type { ProjectView } from '../src/wire/ProjectView.ts'
import { selectAll } from './keys.ts'
import { expectNoBarriers, openGallery, openStill, palettes, until } from './gallery.ts'

/** What the gallery page of the calendar keeps for the tests, see `src/gallery/plan.tsx`. */
declare global {
  var plan: {
    sent: Edit[][]
    opened: string[]
    trashed: string[][]
    rows: readonly PlannedRow[]
    give: (given: { rows?: readonly PlannedRow[]; projects?: readonly ProjectView[]; view?: Partial<View>; off?: string | null }) => void
  }
}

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
  await page.mouse.move(from.x + 8, from.y + 8, { steps: 3 })
  await expect(page.locator('.calendar[data-dragging]')).toBeVisible()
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

test('by the keyboard alone an issue is picked up, put on another day, and has the focus there', async ({ page }) => {
  const said = await open(page)
  await inMonth(page, 'TST-36').focus()
  await page.keyboard.press('Tab')
  const take = page.getByRole('button', { name: /^Drag TST-36/ })
  await expect(take).toBeFocused()
  await page.keyboard.press('Enter')
  const over = () => page.evaluate(() => document.activeElement?.closest('[data-day]')?.getAttribute('data-day') ?? null)
  // The days and those without a date take it, and nothing else. It begins at its own day.
  await expect.poll(over).toBe('2027-01-04')
  await page.keyboard.press('Tab')
  await expect.poll(over).toBe('2027-01-05')
  await page.keyboard.press('Tab')
  await expect.poll(over).toBe('2027-01-06')
  await page.keyboard.press('Enter')
  await expect(day(page, '2027-01-06').locator('[data-issue="TST-36"]')).toBeFocused()
  expect(await sent(page)).toEqual([['TST-36 due_on 2027-01-06']])
  await expect(status(page)).toHaveText('TST-36 is due Wednesday, January 6 now.')
  expect(said).toEqual([])
})

test('a question that comes when an issue is put down by the keyboard gives the focus back to it', async ({ page }) => {
  await open(page)
  await inMonth(page, 'TST-17').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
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
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await expect(page.locator('.calendar[data-dragging]')).toHaveCount(0)
  expect(await sent(page)).toEqual([])
  await expect(page.getByRole('button', { name: /^Drag TST-36/ })).toBeFocused()
})

test('the month is one stop for the Tab key, and the arrows lead from day to day', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Today' }).focus()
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

test('with 5,000 issues another month shows within 100 ms', async ({ page }) => {
  await open(page, { rows: '5000' })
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
  // Something else on a busy computer can come in between, but not each time.
  expect(Math.min(...took)).toBeLessThan(100)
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

test('a filter leaves out what doesn’t fit, and a place without issues says so', async ({ page }) => {
  await open(page)
  await page.evaluate(() => { window.plan.give({ view: { filter: [{ by: 'project', is: true, any: [2] }] } }) })
  await expect(page.getByRole('group', { name: 'Filters' })).toContainText('3 of 32 issues')
  await expect(month(page).locator('[data-issue]')).toHaveCount(2)
  await page.evaluate(() => { window.plan.give({ rows: [] }) })
  await expect(page.getByText('There is nothing here yet')).toBeVisible()
  await expect(page.locator('[data-day]')).toHaveCount(0)
})

test('in the smallest window nothing lies over anything else, and each day still says what it has', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 566 })
  await open(page)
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
})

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
}
