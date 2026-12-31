import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, openGallery, openStill, twoPalettes, until } from './gallery.ts'
import { noteFirst } from './plan.ts'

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
  await what.scrollIntoViewIfNeeded()
  const box = await what.boundingBox()
  if (!box) throw new Error('It is not on the page.')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + by, y, { steps: 5 })
}
/** For a key that changes nothing. It can still rest for a moment after what an agent did. */
async function pressUntil(page: Page, key: string, words: string) {
  await expect(async () => {
    await page.keyboard.press(key)
    await expect(status(page)).toHaveText(words, { timeout: 300 })
  }).toPass()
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

test('a press that slips by less than 6 pixels doesn’t look like a move', async ({ page }) => {
  await open(page)
  const [it, words] = [bar(page, 'TST-15'), beside(page, 'TST-15')]
  const [was, said] = [await it.boundingBox(), await words.textContent()]
  // A day is 10 pixels wide, so 5 of them would round up to one.
  await hold(page, it, 5)
  expect(await it.boundingBox()).toEqual(was)
  await expect(words).toHaveText(said ?? '')
  await page.mouse.move((was?.x ?? 0) + (was?.width ?? 0) / 2 + 10, (was?.y ?? 0) + (was?.height ?? 0) / 2)
  await expect(words).not.toHaveText(said ?? '')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await sent(page)).toEqual([])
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
  ['changes the start of', 'starts_on', '2026-12-25', 'Somebody else changed the dates of TST-15 meanwhile, so nothing was moved.'],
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

test('an issue that an agent begins while its mark is dragged is named, and nothing moves', async ({ page }) => {
  await open(page)
  await hold(page, bar(page, 'TST-36'), -150)
  await agent(page, { issue: 'TST-36' }, 'began_at', new Date(2026, 11, 26, 12).getTime())
  await page.mouse.up()
  await expect(message(page)).toContainText('Somebody else changed the dates of TST-36 meanwhile, so nothing was moved.')
  expect(await sent(page)).toEqual([])
})

test('a project that is finished, canceled or put in the trash while dragged is named, and nothing moves', async ({ page }) => {
  await open(page)
  await hold(page, bar(page, 'project 1'), 50)
  await agent(page, { project: 1 }, 'state', 'completed')
  await page.mouse.up()
  await expect(message(page)).toContainText('Claims and status was finished meanwhile, so nothing was moved.')
  await agent(page, { project: 1 }, 'state', 'started')
  await expect(beside(page, 'project 1')).toContainText('Until January 3')
  await hold(page, bar(page, 'project 1'), 50)
  await agent(page, { project: 1 }, 'state', 'canceled')
  await page.mouse.up()
  await expect(message(page)).toContainText('Claims and status was canceled meanwhile, so nothing was moved.')
  await agent(page, { project: 1 }, 'state', 'started')
  await expect(beside(page, 'project 1')).toContainText('Until January 3')
  await hold(page, bar(page, 'project 1'), 50)
  await page.evaluate(() => {
    window.plan.give({ projects: window.plan.projects.filter(({ id }) => id !== 1) })
  })
  await expect(bar(page, 'project 1')).toHaveCount(0)
  // Before the pointer is let go: what comes up under it then may keep the release to itself.
  await expect(message(page)).toContainText('Claims and status isn’t here any more, so nothing was moved.')
  await page.mouse.up()
  expect(await sent(page)).toEqual([])
})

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
  await expect(line(page, 'project 1')).toHaveAttribute('aria-label', 'Claims and status, December 14 to January 3, 23 issues, 1 of them late, folded')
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
  const dialog = page.getByRole('dialog', { name: '9 issues without dates' })
  await expect(dialog.locator('.timeline-loose-row')).toHaveCount(9)
  await expectNoBarriers(page, '.pop')
  await dialog.getByPlaceholder('Find one').fill('Quiet')
  await expect(dialog.locator('.timeline-loose-row')).toHaveCount(1)
  await dialog.getByRole('button', { name: /Quiet hours/ }).click()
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
  await expect(message(page)).toContainText('Unavailable while Nonlinear isn’t responding')
  expect(await sent(page)).toEqual([])
})

test('if the server stops answering while a bar or its end is dragged, nothing moves', async ({ page }) => {
  await open(page)
  let count = 0
  for (const what of [bar, end]) {
    await hold(page, what(page, 'TST-15'), 40)
    await page.evaluate(() => { window.plan.give({ off: 'Unavailable while Nonlinear isn’t responding' }) })
    await page.mouse.up()
    count++
    await expect(message(page).getByText('Unavailable while Nonlinear isn’t responding')).toHaveCount(count)
    await expect(beside(page, 'TST-15')).toContainText('agent-b')
    expect(await sent(page)).toEqual([])
    await page.evaluate(() => { window.plan.give({ off: null }) })
    await expect(end(page, 'TST-15')).toBeVisible()
  }
})

test('dragging a future open-ended bar keeps a positive width and the right dates, without adding a due date', async ({ page }) => {
  await open(page, { zoom: 'week' })
  await agent(page, { issue: 'TST-35' }, 'due_on', null)
  await expect(bar(page, 'TST-35')).toHaveAttribute('data-end', 'open')
  await hold(page, bar(page, 'TST-35'), 96)
  expect((await bar(page, 'TST-35').boundingBox())?.width).toBe(32)
  await expect(beside(page, 'TST-35')).toHaveText('January 1')
  await page.mouse.up()
  expect(await sent(page)).toEqual([['TST-35 starts_on 2027-01-01']])
  await hold(page, bar(page, 'TST-35'), -256)
  expect((await bar(page, 'TST-35').boundingBox())?.width).toBe(96)
  await expect(beside(page, 'TST-35')).toHaveText('December 24 to 26')
  await page.mouse.up()
  expect(await sent(page)).toEqual([['TST-35 starts_on 2027-01-01'], ['TST-35 starts_on 2026-12-24']])
})

test('bars, marks and ends that can be dragged hold touch-action none', async ({ page }) => {
  await open(page)
  const touch = (what: Locator) => what.evaluate((one) => getComputedStyle(one).touchAction)
  expect([await touch(bar(page, 'TST-15')), await touch(bar(page, 'TST-36')), await touch(end(page, 'TST-15'))]).toEqual(['none', 'none', 'none'])
  // A bar that began without a planned start can only move its end.
  await agent(page, { issue: 'TST-14' }, 'due_on', null)
  await expect(bar(page, 'TST-14')).toHaveAttribute('data-end', 'open')
  expect(await touch(bar(page, 'TST-14'))).not.toBe('none')
  expect(await touch(end(page, 'TST-14'))).toBe('none')
})

/** How long it takes to open, and until the next picture is made, standing still and scrolling. A
    time with scrolling is that of standing still, about 17 ms, and on top of it what the page has
    to do for new lines. So it isn't counted in whole pictures. */
async function speed(page: Page) {
  await expect(page.locator('.timeline-line').first()).toBeVisible()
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
    /** How long it takes until the next picture is made, with all that the page has to do for it. */
    const pictures = async (by: number) => {
      const frames: number[] = []
      let moved = 0
      for (let i = 0; i < 30 && list; i++) {
        await new Promise(requestAnimationFrame)
        const [began, top] = [performance.now(), list.scrollTop]
        list.scrollTop += by
        if (list.scrollTop !== top) moved++
        await picture()
        frames.push(Math.round(performance.now() - began))
      }
      return { moved, frames: frames.sort((a, b) => a - b) }
    }
    const still = await pictures(0)
    return { opens, still: still.frames, ...(await pictures(200)) }
  })
  // At its end a list only stands still, however often it is scrolled.
  expect(took.moved, 'so many times the list moved').toBe(30)
  const [half, still] = [took.frames[15] ?? Infinity, took.still[15] ?? Infinity]
  test.info().annotations.push({ type: 'milliseconds', description: JSON.stringify(took) })
  console.log(`    opens ${JSON.stringify(took.opens)}, a picture ${String(half)} and ${String(still)} standing still, the slowest ${String(took.frames.at(-1))} ms`)
  // Something else on a busy computer can come in between, but not each time.
  return { opens: Math.min(...took.opens), half, still }
}

test('1,000 issues open within a second, and scroll as smoothly as 300', async ({ page }) => {
  // Enough for 30 times 200 pixels.
  await open(page, { rows: '300' })
  const few = await speed(page)
  await open(page, { rows: '1000' })
  const many = await speed(page)
  expect(many.opens).toBeLessThan(1000)
  // Up to 32 ms is fine on any computer. A slow one needs longer for any list, and leaves out
  // pictures then. That is no fault of the long list. Its fault would be that it has more to do for
  // the same new lines, so the waiting for the picture, which is the same for all, is left out.
  // The clock counts whole milliseconds, so two more say nothing.
  expect(many.half).toBeLessThanOrEqual(Math.max(32, many.still + 2 * Math.max(0, few.half - few.still) + 2))
  expect(await page.locator('.timeline-line').count()).toBeLessThan(60)
})

test('in the smallest window there is room for the days, and nothing is wider than it', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 566 })
  await open(page)
  await expect(page.locator('.timeline-now')).toBeInViewport()
  await expect(bar(page, 'TST-15')).toBeInViewport()
  // Where there is little room the words are shorter.
  await expect(beside(page, 'project 1')).toHaveText('Until Jan 3, 21% done')
  await expect(beside(page, 'TST-36')).toHaveText('Due January 4')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(740)
})

test('Esc lets go of a bar that is held, and it stays where it was', async ({ page }) => {
  await open(page)
  for (const what of [bar, end]) {
    await hold(page, what(page, 'TST-15'), 60)
    await expect(beside(page, 'TST-15')).toContainText('January 3')
    await page.keyboard.press('Escape')
    await expect(beside(page, 'TST-15')).toContainText('agent-b')
    // Going on with the pointer takes it up no more.
    await page.mouse.move(300, 300, { steps: 3 })
    await expect(beside(page, 'TST-15')).toContainText('agent-b')
    await page.mouse.up()
  }
  expect(await sent(page)).toEqual([])
  expect(await page.evaluate(() => window.plan.opened)).toEqual([])
  await drag(page, bar(page, 'TST-15'), 20)
  expect(await sent(page)).toHaveLength(1)
})

test('at the stop it is said why the end goes no further', async ({ page }) => {
  await open(page)
  await agent(page, { issue: 'TST-15' }, 'due_on', '2026-12-23')
  await expect(line(page, 'TST-15')).toHaveAttribute('aria-label', /, December 23, 3 days late$/)
  await line(page, 'TST-15').focus()
  await pressUntil(page, 'Alt+Shift+ArrowLeft', 'TST-15 ends on the day it begins, so its end can’t go back any further.')
  expect(await sent(page)).toEqual([])
})

test('an issue that is due before it starts says so, and an end that would still be too early isn’t sent', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    window.plan.give({ rows: window.plan.rows.map((row) => (row.id === 'TST-15' ? { ...row, starts_on: '2027-01-10', due_on: '2026-12-31' } : row)) })
  })
  await expect(beside(page, 'TST-15')).toHaveText('Due December 31, before it starts on January 10')
  await expect(line(page, 'TST-15')).toHaveAttribute('aria-label', /, due December 31, before it starts on January 10$/)
  await line(page, 'TST-15').focus()
  await pressUntil(page, 'Alt+Shift+ArrowRight', 'TST-15 would be due January 1, before it starts on January 10, so nothing was moved.')
  expect(await sent(page)).toEqual([])
  // As a whole it moves to where both fit.
  await page.keyboard.press('Alt+ArrowRight')
  await expect(status(page)).toHaveText('TST-15: January 1.')
  expect(await sent(page)).toEqual([['TST-15 due_on 2027-01-01', 'TST-15 starts_on 2027-01-01']])
})

test('week, month and quarter: the day in the middle stays, and a step goes as far as its name says', async ({ page }) => {
  const said = await open(page)
  const name = page.getByRole('heading', { level: 2 })
  const zoom = page.getByRole('radiogroup', { name: 'How much shows at once' })
  const pixels = async () => Math.round((await bar(page, 'TST-15').boundingBox())?.width ?? 0)
  const lines = page.locator('.timeline-rules > span:not(.timeline-now-line)')
  expect(await pixels()).toBe(60)
  /** The day in the middle of what shows, going by the bar of December 23 to 28. */
  const middle = async () => {
    const [box, its] = [await page.locator('.timeline-head-days').boundingBox(), await bar(page, 'TST-15').boundingBox()]
    return Math.floor(((box?.x ?? 0) + (box?.width ?? 0) / 2 - (its?.x ?? 0)) / ((its?.width ?? 1) / 6))
  }
  const before = await middle()
  await zoom.getByRole('radio', { name: 'Quarter' }).click()
  await expect.poll(pixels).toBe(24)
  expect(await middle()).toBe(before)
  await expect(page.locator('.timeline-head-days > span')).toHaveText(['26'])
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(name).toHaveText('December to June')
  await expect(lines).toHaveCount(7)
  await page.getByRole('button', { name: 'The quarter after' }).click()
  await expect(name).toHaveText('March to September')
  await page.getByRole('button', { name: 'Today' }).click()
  await zoom.getByRole('radio', { name: 'Week' }).click()
  await page.getByRole('button', { name: 'Today' }).click()
  await expect.poll(pixels).toBe(192)
  await expect(page.locator('.timeline-head strong').nth(1)).toHaveText('December 20')
  await page.getByRole('button', { name: 'The week after' }).click()
  await expect(page.locator('.timeline-head strong').nth(1)).toHaveText('December 27')
  expect(said).toEqual([])
})

test('in the zoom of weeks a drag goes by days too', async ({ page }) => {
  await open(page, { zoom: 'week' })
  await drag(page, bar(page, 'TST-15'), 64)
  expect(await sent(page)).toEqual([['TST-15 due_on 2026-12-30', 'TST-15 starts_on 2026-12-25']])
})

test('in the zoom of quarters a bar of a day or two is taken as a whole', async ({ page }) => {
  await open(page, { zoom: 'quarter' })
  await line(page, 'project 1').getByText('Claims and status').click()
  await expect(line(page, 'TST-15')).toHaveCount(0)
  // January 4 to 5.
  await expect(end(page, 'TST-17')).toHaveCount(0)
  await drag(page, bar(page, 'TST-17'), 8)
  expect(await sent(page)).toEqual([['TST-17 due_on 2027-01-07', 'TST-17 starts_on 2027-01-06']])
})

test('a project that goes on past the edge has its words on its bar, and one that begins later is named there', async ({ page }) => {
  await open(page, { zoom: 'week' })
  // So that the others are in sight. Only those are drawn.
  for (const name of ['Claims and status', 'Phone app']) await page.locator('.timeline-line').getByText(name).click()
  // From December 28 to January 25.
  await expect(line(page, 'project 3').locator('.timeline-inside')).toHaveText(/^Until January 25/)
  await expect(beside(page, 'project 3')).toHaveCount(0)
  await expect(line(page, 'project 5').locator('.timeline-ahead')).toHaveText('From January 20')
  await expect(bar(page, 'project 5')).toHaveCount(0)
  // While it is held it says there where it would be.
  await hold(page, bar(page, 'project 3'), 32)
  await expect(line(page, 'project 3').locator('.timeline-inside')).toHaveText('December 29 to January 26')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await sent(page)).toEqual([])
})

test('a folded project says that some of its issues are late', async ({ page }) => {
  await open(page)
  await expect(beside(page, 'project 1')).toHaveText('Until January 3, 21% done')
  await line(page, 'project 1').getByText('Claims and status').click()
  await expect(beside(page, 'project 1')).toHaveText('1 issue is late, until January 3, 21% done')
  await expect(line(page, 'project 1')).toHaveAttribute('aria-label', /, 1 of them late, folded$/)
  // Also one that is over: its issues can be open still.
  await agent(page, { project: 1 }, 'state', 'completed')
  await expect(beside(page, 'project 1')).toHaveText('1 issue is late, finished')
  await agent(page, { project: 1 }, 'state', 'canceled')
  await expect(beside(page, 'project 1')).toHaveText('1 issue is late, canceled')
  await line(page, 'project 1').getByText('Claims and status').click()
  await expect(beside(page, 'project 1')).toHaveText('Canceled')
})

test('a beginning that nobody planned has a dashed, pale bar, and words', async ({ page }) => {
  await open(page)
  await expect(beside(page, 'TST-14')).toHaveText('agent-a, began December 21')
  await expect(beside(page, 'TST-15')).toHaveText('agent-b')
  const look = (key: string) => bar(page, key).evaluate((one) => [getComputedStyle(one).borderTopStyle, getComputedStyle(one).backgroundColor])
  const [begun, planned] = [await look('TST-14'), await look('TST-15')]
  expect([begun[0], planned[0]]).toEqual(['dashed', 'solid'])
  expect(begun[1]).not.toBe(planned[1])
})

test('while nothing has a date the page says so, and hands on who wants to give one', async ({ page }) => {
  await open(page, { undated: '1' })
  await expect(page.getByRole('heading', { name: 'Nothing to draw yet' })).toBeVisible()
  await expect(page.locator('.timeline-line')).toHaveCount(0)
  await expectNoBarriers(page)
  await page.getByRole('button', { name: 'Give a project its dates…' }).click()
  await expect(message(page)).toContainText('This would ask for a project and its dates')
  await agent(page, { project: 1 }, 'due_on', '2027-01-20')
  await expect(bar(page, 'project 1')).toBeVisible()
})

test('in the first picture each bar stands where it stands afterwards', async ({ page }) => {
  const both = await noteFirst(page, '.timeline-bar, .timeline-mark')
  await open(page)
  const [first, now] = await both()
  expect(first?.length).toBeGreaterThan(5)
  expect(first).toEqual(now)
})

test('after a drag, however it ended, the next press on the bar or on its end opens the issue', async ({ page }) => {
  await open(page)
  const opened = () => page.evaluate(() => window.plan.opened.length)
  // Not at its middle: a press at the same place as one before is held back like a hand's.
  let at = 0
  const press = async (what: Locator) => {
    const box = await what.boundingBox()
    if (!box) throw new Error('It is not on the page.')
    await page.mouse.move(400, 700)
    await page.mouse.click(box.x + box.width / 2 + (at++ % 2 ? 1 : -1), box.y + box.height / 2)
  }
  let count = 0
  for (const [what, ends] of [[end, 'let go'], [bar, 'let go'], [end, 'Esc'], [bar, 'Esc'], [end, 'lost'], [bar, 'lost']] as const) {
    await hold(page, what(page, 'TST-15'), 20)
    if (ends === 'Esc') await page.keyboard.press('Escape')
    if (ends === 'lost') {
      await page.evaluate(() => {
        // The system takes the pointer away: every one that could be down.
        for (let pointerId = 0; pointerId < 5; pointerId++) window.dispatchEvent(new PointerEvent('pointercancel', { pointerId, pointerType: 'mouse', bubbles: true }))
      })
      await page.mouse.move(300, 700)
    }
    await page.mouse.up()
    expect(await opened(), `${ends}: the drag itself opens nothing`).toBe(count)
    for (const other of [bar, end]) {
      await press(other(page, 'TST-15'))
      count++
      await expect.poll(opened, `${ends}: the press after it`).toBe(count)
    }
  }
})

test('words beside a bar end with “…” where there is no room for all of them', async ({ page }) => {
  await page.setViewportSize({ width: 740, height: 566 })
  await open(page, { zoom: 'week' })
  await expect(beside(page, 'TST-14')).toBeVisible()
  const all = await page.evaluate(() => {
    const edge = document.querySelector('.timeline-head-days')?.getBoundingClientRect().right ?? 0
    // Those that begin past the edge can't be seen at all.
    return [...document.querySelectorAll<HTMLElement>('.timeline-beside')].filter((one) => one.getBoundingClientRect().left < edge).map((one) => {
      const words = one.querySelector<HTMLElement>('.timeline-words')
      return { is: one.textContent, over: one.getBoundingClientRect().right - edge, isCut: words !== null && words.scrollWidth > words.clientWidth, how: words && getComputedStyle(words).textOverflow }
    })
  })
  expect(all.filter(({ over }) => over > 1)).toEqual([])
  expect(all.filter(({ isCut }) => isCut).length).toBeGreaterThan(0)
  expect(all.filter(({ how }) => how !== 'ellipsis')).toEqual([])
})

test('an issue that is late and due before it starts says both', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    window.plan.give({ rows: window.plan.rows.map((row) => (row.id === 'TST-15' ? { ...row, starts_on: '2027-01-10', due_on: '2026-12-23' } : row)) })
  })
  await expect(beside(page, 'TST-15')).toHaveText('3 days late, and due before it starts on January 10')
  await expect(line(page, 'TST-15')).toHaveAttribute('aria-label', /, due December 23, before it starts on January 10, 3 days late$/)
})

test('Enter on the line of those without dates opens them too, and Esc comes back to it', async ({ page }) => {
  await open(page)
  const line = page.getByRole('row', { name: '9 issues without dates' })
  await line.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '9 issues without dates' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.timeline-loose-row')).toHaveCount(9)
  await expect(dialog.getByPlaceholder('Find one')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => line.evaluate((one) => one.contains(document.activeElement))).toBe(true)
})

test('“9 without dates” goes while its list is open: the next line has the focus', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '9 without dates' }).click()
  const dialog = page.getByRole('dialog', { name: '9 issues without dates' })
  await expect(dialog).toBeVisible()
  await page.evaluate(() => { window.plan.give({ rows: window.plan.rows.filter(({ due_on }) => due_on !== null) }) })
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('timeline-line'))).toBe(true)
})

for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: the lines, the bars and what stands beside them can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode })
    await expect(bar(page, 'TST-15')).toBeVisible()
    await expectNoBarriers(page)
    // Here the words of one project stand on the part of its bar that is done.
    await page.evaluate(() => {
      window.plan.give({ rows: window.plan.rows.map((row) => (row.project === 3 && row.id !== 'TST-23' ? { ...row, status_kind: 'done' } : row)) })
    })
    await page.getByRole('radio', { name: 'Week' }).click()
    await page.getByRole('button', { name: 'Today' }).click()
    await line(page, 'project 1').getByText('Claims and status').click()
    await expect(line(page, 'project 3').locator('.timeline-inside')).toContainText('% done')
    await expect(line(page, 'project 3').locator('.timeline-inside')).toBeInViewport()
    await expectNoBarriers(page)
    expect(said).toEqual([])
  })
}
