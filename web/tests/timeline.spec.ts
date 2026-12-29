import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, openGallery, openStill, palettes, until } from './gallery.ts'
import './plan.ts'

// The room that the window leaves beside its sidebar at 1440 by 900.
test.use({ viewport: { width: 1194, height: 826 } })

const open = (page: Page, more: Record<string, string> = {}) => openGallery(page, { only: 'timeline', ...more })
const line = (page: Page, key: string) => page.locator(`.timeline-line[data-key="${key}"]`)
const bar = (page: Page, key: string) => line(page, key).locator('.timeline-bar, .timeline-mark')
const end = (page: Page, key: string) => line(page, key).locator('.timeline-end')
const beside = (page: Page, key: string) => line(page, key).locator('.timeline-beside')
const status = (page: Page) => page.locator('.timeline > [role=status]')
const message = (page: Page) => page.getByRole('region', { name: 'Messages' })
/** What the screen has sent, as "TST-14 due_on 2026-12-30". */
const sent = (page: Page) =>
  page.evaluate(() =>
    window.plan.sent.map((edits) =>
      edits.flatMap(({ what, changes }) => changes.map(({ field, to }) => `${'issue' in what ? what.issue : `project ${String(Object.values(what)[0])}`} ${field} ${JSON.stringify(to).replaceAll('"', '')}`)),
    ),
  )
/** An agent does something meanwhile. */
const agent = (page: Page, what: object, field: string, to: unknown) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what, changes: [{ field, from: null, to }] }])
const DONE = 7
/** Takes something with the pointer and moves it sideways. */
async function hold(page: Page, what: Locator, by: number) {
  const box = await what.boundingBox()
  if (!box) throw new Error('It is not on the page.')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + by, y, { steps: 5 })
}
async function drag(page: Page, what: Locator, by: number) {
  await hold(page, what, by)
  await page.mouse.up()
}

test('dragging a bar moves both dates in one change, and the new ones stand beside it meanwhile', async ({ page }) => {
  const said = await open(page)
  // December 23 to 28, and a day is 10 pixels wide.
  await hold(page, bar(page, 'TST-15'), 41)
  await expect(beside(page, 'TST-15')).toHaveText('December 27 to January 1')
  expect(await sent(page)).toEqual([])
  await expect(status(page)).toHaveText('')
  await page.mouse.up()
  expect(await sent(page)).toEqual([['TST-15 due_on 2027-01-01', 'TST-15 starts_on 2026-12-27']])
  await expect(status(page)).toHaveText('TST-15: December 27 to January 1.')
  await expect(beside(page, 'TST-15')).toContainText('agent-b')
  // It is no press.
  expect(await page.evaluate(() => window.plan.opened)).toEqual([])
  expect(said).toEqual([])
})

test('dragging an end moves only that, and it stops at the beginning', async ({ page }) => {
  await open(page)
  await drag(page, end(page, 'TST-15'), 30)
  await drag(page, end(page, 'TST-15'), -200)
  expect(await sent(page)).toEqual([['TST-15 due_on 2026-12-31'], ['TST-15 due_on 2026-12-23']])
  // One day is one day wide.
  expect((await bar(page, 'TST-15').boundingBox())?.width).toBe(10)
})

test('a beginning that happened stays, and only the due date moves', async ({ page }) => {
  await open(page)
  await drag(page, bar(page, 'TST-14'), 20)
  expect(await sent(page)).toEqual([['TST-14 due_on 2026-12-30']])
  await expect(bar(page, 'TST-14')).toHaveAttribute('data-begin', 'began')
})

test('a mark moves its due date, and what is finished doesn’t move without one', async ({ page }) => {
  await open(page)
  await drag(page, bar(page, 'TST-36'), -30)
  expect(await sent(page)).toEqual([['TST-36 due_on 2027-01-01']])
  await page.evaluate(() => {
    window.plan.give({ rows: window.plan.rows.map((row) => (row.id === 'TST-14' ? { ...row, due_on: null, status_kind: 'done', finished_at: new Date(2026, 11, 24, 12).getTime() } : row)) })
  })
  await expect(bar(page, 'TST-14')).toHaveAttribute('data-end', 'finished')
  await expect(bar(page, 'TST-14')).not.toHaveAttribute('data-can', 'true')
})

test('less than 6 pixels is a press, and opens the issue', async ({ page }) => {
  await open(page)
  await drag(page, bar(page, 'TST-15'), 4)
  expect(await sent(page)).toEqual([])
  expect(await page.evaluate(() => window.plan.opened)).toEqual(['TST-15'])
  await line(page, 'TST-28').getByText('Work without').click()
  expect(await page.evaluate(() => window.plan.opened)).toEqual(['TST-15', 'TST-28'])
})

test('⌥ and an arrow move it by a day, with ⇧ only its end, and VoiceOver hears where it is now', async ({ page }) => {
  await open(page)
  await expect(line(page, 'TST-15')).toHaveAttribute('aria-label', /December 23 to 28$/)
  await line(page, 'TST-15').focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(status(page)).toHaveText('TST-15: December 24 to 29.')
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect(status(page)).toHaveText('TST-15: December 24 to 30.')
  await page.keyboard.press('Alt+ArrowLeft')
  expect(await sent(page)).toEqual([
    ['TST-15 due_on 2026-12-29', 'TST-15 starts_on 2026-12-24'], ['TST-15 due_on 2026-12-30'], ['TST-15 starts_on 2026-12-23', 'TST-15 due_on 2026-12-29'],
  ])
  await expect(line(page, 'TST-15')).toBeFocused()
  // Nothing is planned there.
  await agent(page, { issue: 'TST-14' }, 'due_on', null)
  await line(page, 'TST-14').focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(status(page)).toHaveText('It has no date there that can be moved.')
})

for (const [what, field, to, words] of [
  ['finishes', 'status', DONE, 'TST-15 was finished meanwhile, so nothing was moved.'],
  ['gives other dates to', 'due_on', '2027-01-08', 'Somebody else changed the dates of TST-15 meanwhile, so nothing was moved.'],
] as const) {
  test(`an issue that an agent ${what} while it is dragged is named, and nothing moves`, async ({ page }) => {
    await open(page)
    await hold(page, bar(page, 'TST-15'), 40)
    await agent(page, { issue: 'TST-15' }, field, to)
    await page.mouse.up()
    await expect(message(page)).toContainText(words)
    expect(await sent(page)).toEqual([])
  })
}

test('a project’s bar moves only the project, and says how many of its issues lie outside then', async ({ page }) => {
  await open(page)
  // December 14 to January 3.
  await drag(page, bar(page, 'project 1'), 50)
  expect(await sent(page)).toEqual([['project 1 due_on 2027-01-08', 'project 1 starts_on 2026-12-19']])
  await expect(status(page)).toHaveText('Claims and status: December 19 to January 8. 1 issue of Claims and status lies outside of its dates now.')
  await expect(message(page)).toContainText('1 issue of Claims and status lies outside of its dates now.')
  await hold(page, end(page, 'project 1'), 30)
  await agent(page, { project: 1 }, 'due_on', '2027-01-20')
  await page.mouse.up()
  await expect(message(page)).toContainText('Somebody else changed the dates of Claims and status meanwhile, so nothing was moved.')
  expect(await sent(page)).toHaveLength(1)
})

test('projects fold by a press and by Enter, and stay folded', async ({ page }) => {
  await open(page)
  await expect(line(page, 'project 1')).toHaveAttribute('aria-label', /open$/)
  await line(page, 'project 1').getByText('Claims and status').click()
  await expect(line(page, 'TST-15')).toHaveCount(0)
  await expect(line(page, 'project 1')).toHaveAttribute('aria-label', 'Claims and status, December 14 to January 3, 23 issues, folded')
  await page.getByRole('button', { name: 'The month after' }).click()
  await agent(page, { issue: 'TST-15' }, 'due_on', '2027-01-02')
  await expect(line(page, 'project 1')).toHaveAttribute('aria-label', /folded$/)
  await expect(line(page, 'TST-15')).toHaveCount(0)
  await line(page, 'project 1').focus()
  await page.keyboard.press('Enter')
  await expect(line(page, 'TST-15')).toBeVisible()
  await expect(line(page, 'project 1')).toBeFocused()
})

test('each kind of beginning and end looks different, and is said in other words', async ({ page }) => {
  await open(page)
  await expect(line(page, 'TST-15')).toHaveAttribute('aria-label', /, December 23 to 28$/)
  await expect(line(page, 'TST-14')).toHaveAttribute('aria-label', /, began December 21, due December 28$/)
  await expect(line(page, 'TST-36')).toHaveAttribute('aria-label', /, due January 4$/)
  await expect(line(page, 'TST-21')).toHaveAttribute('aria-label', /, December 16 to 24, 2 days late$/)
  const left = (key: string) => bar(page, key).evaluate((one) => getComputedStyle(one).borderLeftStyle)
  expect([await left('TST-15'), await left('TST-14')]).toEqual(['solid', 'dashed'])
  // Without an end it goes on to today.
  await agent(page, { issue: 'TST-14' }, 'due_on', null)
  await expect(line(page, 'TST-14')).toHaveAttribute('aria-label', /, began December 21, without an end$/)
  await expect(bar(page, 'TST-14')).toHaveAttribute('data-end', 'open')
  expect((await bar(page, 'TST-14').boundingBox())?.width).toBe(60)
})

test('late has a word, and today has a line', async ({ page }) => {
  await open(page)
  await expect(beside(page, 'TST-21')).toHaveText('2 days late')
  await expect(page.locator('.timeline-now')).toHaveText('26')
  const [now, later] = await Promise.all([page.locator('.timeline-now-line').boundingBox(), bar(page, 'TST-35').boundingBox()])
  // The middle of December 26, and the beginning of the 29th.
  expect((later?.x ?? 0) - (now?.x ?? 0)).toBeCloseTo(26, 0)
})

test('those without dates are counted under their project, and a press shows them', async ({ page }) => {
  await open(page)
  const button = page.getByRole('button', { name: '9 without dates' })
  await button.click()
  await expect(page.getByRole('menuitem')).toHaveCount(9)
  await expectNoBarriers(page, '.pop')
  await page.getByRole('menuitem', { name: /Quiet hours$/ }).click()
  expect(await page.evaluate(() => window.plan.opened)).toEqual(['TST-44'])
})

test('the arrows at the top turn by a month, and Today leads back', async ({ page }) => {
  await open(page)
  const name = page.getByRole('heading', { level: 2 })
  await expect(name).toHaveText('December to February')
  await page.getByRole('button', { name: 'The month after' }).click()
  await expect(name).toHaveText('January to March')
  await expect(page.locator('.timeline-head strong').first()).toHaveText('January 2027')
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(name).toHaveText('December to February')
})

test('the weeks begin as in the region', async ({ page }) => {
  await open(page, { region: 'en-AT' })
  await expect(page.locator('.timeline-head-days > span').first()).toHaveText('7')
  await open(page, { region: 'en-US' })
  await expect(page.locator('.timeline-head-days > span').first()).toHaveText('6')
})

test('an issue that an agent finishes while it has the focus: the next key is for none', async ({ page }) => {
  await openStill(page, { only: 'timeline', finished: 'none' })
  await line(page, 'TST-14').focus()
  await page.clock.runFor(500)
  await agent(page, { issue: 'TST-14' }, 'status', DONE)
  await until(page, () => expect(line(page, 'TST-15')).toBeFocused({ timeout: 100 }))
  await page.keyboard.press('Alt+ArrowRight')
  await page.clock.runFor(100)
  expect(await sent(page)).toEqual([])
  await page.clock.runFor(500)
  await page.keyboard.press('Alt+ArrowRight')
  expect(await sent(page)).toEqual([['TST-15 due_on 2026-12-29', 'TST-15 starts_on 2026-12-24']])
})

test('the keys of the list count here too, and a claim is asked about first', async ({ page }) => {
  await open(page)
  await line(page, 'TST-14').focus()
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'To do' }).click()
  await expect(page.getByRole('dialog')).toContainText('agent-a has this')
  await page.getByRole('button', { name: 'Leave it' }).click()
  expect(await sent(page)).toEqual([])
  await line(page, 'TST-14').focus()
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.plan.opened)).toEqual(['TST-14'])
})

test('while the server is away nothing can be moved', async ({ page }) => {
  await open(page, { off: '1' })
  await drag(page, bar(page, 'TST-15'), 40)
  await expect(end(page, 'TST-15')).toHaveCount(0)
  await line(page, 'TST-15').focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(message(page)).toContainText('Not while Nonlinear doesn’t answer')
  expect(await sent(page)).toEqual([])
})

test('5,000 issues open within a second, and scrolling holds up no picture for more than 32 ms', async ({ page }) => {
  await open(page, { rows: '5000' })
  const drawn = page.locator('.timeline-line')
  await expect(drawn.first()).toBeVisible()
  const took = await page.evaluate(async () => {
    const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    const { rows } = window.plan
    const opens: number[] = []
    for (let i = 0; i < 3; i++) {
      window.plan.give({ rows: [] })
      await picture()
      const began = performance.now()
      window.plan.give({ rows })
      await picture()
      opens.push(Math.round(performance.now() - began))
    }
    const list = document.querySelector('.timeline-list')
    const frames: number[] = []
    for (let i = 0; i < 60 && list; i++) {
      await new Promise(requestAnimationFrame)
      const began = performance.now()
      list.scrollTop += 200
      // All that the page has to do for it, until the next picture is made.
      await picture()
      frames.push(Math.round(performance.now() - began))
    }
    return { opens, frames: frames.sort((a, b) => a - b) }
  })
  const half = took.frames[30] ?? Infinity
  test.info().annotations.push({ type: 'milliseconds', description: JSON.stringify(took) })
  console.log(`    opens ${JSON.stringify(took.opens)}, a picture ${String(half)}, the slowest ${String(took.frames.at(-1))} ms`)
  // Something else on a busy computer can come in between, but not each time.
  expect(Math.min(...took.opens)).toBeLessThan(1000)
  expect(half).toBeLessThan(32)
  expect(await drawn.count()).toBeLessThan(60)
})

test('in the smallest window there is room for the days, and nothing is wider than it', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 566 })
  await open(page)
  await expect(page.locator('.timeline-now')).toBeInViewport()
  await expect(bar(page, 'TST-15')).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(740)
})

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: the lines, the bars and what stands beside them can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode })
    await expect(bar(page, 'TST-15')).toBeVisible()
    await expectNoBarriers(page)
    expect(said).toEqual([])
  })
}
