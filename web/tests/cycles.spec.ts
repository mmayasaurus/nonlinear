import { expect, type Page } from '@playwright/test'
import { inCycle } from '../src/gallery/planning-samples.ts'
import { button, called, enter, expectGood, looks, open, others, test } from './planning.ts'

// The two weeks that run now, beside the next two.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['CycleNow', 'CycleNowFirst', 'CycleNowLast', 'CycleNowEmpty', 'CycleNowComes'])
  })
}

const now = (page: Page) => page.getByRole('region', { name: 'Progress', exact: true })
const next = (page: Page) => page.getByRole('region', { name: 'The next cycle' })
const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)

test('when the next cycle goes, its tab gives the focus to the current tab', async ({ page }) => {
  await open(page, 'CycleNow')
  await page.getByRole('link', { name: 'Cycle 8, next' }).focus()
  await others(page, { next: null })
  await expect(page.getByRole('link', { name: 'Cycle 7, now' })).toBeFocused()
})

test('Choose issues gives the focus to the page when the first issue arrives', async ({ page }) => {
  await open(page, 'CycleNowEmpty')
  await button(page, 'Choose issues…').focus()
  await others(page, { rows: inCycle.slice(0, 1) })
  await expect(page.locator('main')).toBeFocused()
})

test('the running cycle is a list as any other, with its groups and its names', async ({ page }) => {
  await open(page, 'CycleNow')
  const list = page.getByRole('grid', { name: 'Issues of this cycle' })
  await expect(list).toBeVisible()
  await expect(page.locator('.issue-group')).toHaveText([/Stuck\s*1/, /In progress\s*2/, /In review\s*1/, /Needs a check\s*1/, /To do\s*3/, /Done\s*12/])
  await expect(row(page, 'TST-14')).toContainText('agent-a')
  await expect(row(page, 'TST-14').locator('.issue-row-when')).toBeHidden()
  // Its keys are those of every list.
  await row(page, 'TST-14').focus()
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onOpen TST-14'])
  await page.getByRole('radio', { name: 'Board' }).click()
  await expect(page.locator('.issue-board')).toBeVisible()
  await expect(now(page)).toBeVisible()
})

test('what has moved on for the third time says so, on a row and on a card', async ({ page }) => {
  for (const layout of ['list', 'board']) {
    await open(page, 'CycleNow', { layout })
    await expect(row(page, 'TST-15')).toContainText('Carried over for the third time')
    await expect(page.getByText(/Carried over for/)).toHaveCount(1)
  }
})

/** The page's own clock stands still until the test moves it on. */
const stopClock = (page: Page) => page.evaluate(() => {
  const from = performance.now()
  const moved = { by: 0 }
  performance.now = () => from + moved.by
  Object.assign(window, { goOn: (by: number) => { moved.by += by } })
})
const goOn = (page: Page, by: number) => page.evaluate((ms) => { (window as unknown as { goOn: (by: number) => void }).goOn(ms) }, by)

test('a change of what has moved on counts as a change by others, and the keys rest', async ({ page }) => {
  await open(page, 'CycleNow', { layout: 'board' })
  await stopClock(page)
  await row(page, 'TST-12').focus()
  await goOn(page, 500)
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('gallery-others', {
      detail: { movedOn: new Map([['TST-15', 3], ['TST-14', 3], ['TST-12', 1]]) },
    }))
  })
  await expect(row(page, 'TST-14')).toContainText('Carried over for the third time')
  await page.keyboard.press('ArrowLeft')
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-issue'))).toMatch(/^TST-(14|15|21)$/)
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual([])
  // The pause itself goes by real time, and begins again with each key that comes too early.
  await goOn(page, 401)
  await page.waitForTimeout(450)
  await page.keyboard.press('Enter')
  expect(await called(page)).toHaveLength(1)
})

test('it says how it is going, and every number opens its issues', async ({ page }) => {
  await open(page, 'CycleNow')
  await expect(now(page)).toContainText('December 7 to 20, 4 days left')
  await expect(now(page).getByRole('heading')).toHaveText('The old issues are here')
  await expect(now(page).locator('.cycle-sum p')).toHaveText('12 of 20 done, 5 begun')
  await expect(now(page)).toContainText('17 issues at the start, 3 added later.')
  await enter(page, '12 of 20 done: show the issues')
  await enter(page, '5 begun: show the issues')
  await enter(page, '17 issues at the start: show the issues')
  await enter(page, '3 added later: show the issues')
  const calls = await called(page)
  expect(calls.slice(0, 2)).toEqual(['onShow cycle 7 all now', 'onShow cycle 7 begun now'])
  expect(calls[2]).toMatch(/^onShowIssues Issues at the start of the cycle: (TST-\d+, ){16}TST-\d+$/)
  expect(calls[3]).toBe('onShowIssues Added after the cycle started: TST-17, TST-35, TST-36')
})

test('on its first day no issue is counted twice', async ({ page }) => {
  await open(page, 'CycleNowFirst')
  await expect(now(page).locator('.cycle-sum p')).toHaveText('0 of 10 done')
  await expect(now(page)).toContainText('No issues at the start, 10 added later.')
})

test('a cycle that somebody empties says that nothing is in it any more', async ({ page }) => {
  await open(page, 'CycleNow')
  const sum = (issues: number) => ({ issues, points: issues, without: 0 })
  await others(page, { flow: { begun_known_from: null, emptied: 0, points: [
    { day: '2026-12-15', all: sum(3), begun: sum(0), done: sum(0) }, { day: '2026-12-16', all: sum(0), begun: sum(0), done: sum(0) },
  ] } })
  await expect(now(page)).toContainText('This cycle no longer has any issues.')
  await open(page, 'CycleNowEmpty')
  await expect(now(page)).toContainText('Add an issue to this cycle to track it here day by day.')
  await expect(page.getByRole('heading', { name: 'No issues in this cycle yet' })).toBeVisible()
  await expect(page.locator('main')).toContainText('Choose what to finish by December 20.')
  await enter(page, 'Choose issues…')
  expect(await called(page)).toEqual(['onChoose'])
})

test('today is the day of the workspace, and not that of the Mac', async ({ page }) => {
  await open(page, 'CycleNowLast')
  // The Mac has flown to the other end of the world, where it is Thursday already.
  await page.clock.setFixedTime(new Date(2026, 11, 17, 9))
  await others(page, { usual: [9, 14] })
  await expect(now(page)).toContainText('December 7 to 16, ends today')
  await expect(page.locator('.graph-dates')).toContainText('Today')
  await others(page, { today: '2026-12-15' })
  await expect(now(page)).toContainText('December 7 to 16, 1 day left')
  await expect(next(page)).toContainText('When this cycle ends on Wednesday')
})

test('what ends in many weeks says its date and not only a weekday', async ({ page }) => {
  await open(page, 'CycleNow')
  await others(page, { cycle: { ...later, id: 7, number: 7, starts_on: '2026-12-07', ends_on: '2027-01-31', state: 'running' } })
  await expect(next(page)).toContainText('When this cycle ends on January 31, unfinished issues carry over automatically, except those in Backlog or Triage.')
})

test('the graph has room until its last day, and its names stand in that room', async ({ page }) => {
  await open(page, 'CycleNow')
  await expect(page.locator('.graph-dates span')).toHaveText(['Dec 7', 'Today', 'Dec 20'])
  const at = await page.locator('.graph-area').evaluate((area) => {
    const plot = area.querySelector('.graph-plot')?.getBoundingClientRect()
    const line = area.querySelector('.graph-line[data-line=done]')?.getBoundingClientRect()
    const names = [...area.querySelectorAll('.graph-name')].map((one) => one.getBoundingClientRect().right)
    return { share: ((line?.width ?? 0)) / (plot?.width ?? 1), isInside: Math.max(...names) <= area.getBoundingClientRect().right }
  })
  expect(at.share).toBeCloseTo(9 / 13, 1)
  expect(at.isInside).toBe(true)
  await page.getByRole('slider', { name: 'Daily progress on issues in this cycle' }).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onShow cycle 7 all 2026-12-15'])
  await enter(page, 'Show as a table')
  await expect(page.getByRole('table', { name: 'Daily progress on issues in this cycle' }).getByRole('row')).toHaveCount(11)
})

test('the next one says what usually gets done, and how much more is planned', async ({ page }) => {
  await open(page, 'CycleNow')
  await expect(next(page)).toContainText('December 21 to January 3')
  await expect(next(page)).toContainText('You usually finish 9 to 14. 16 are planned, 2 above your usual range.')
  await expect(next(page).getByRole('img')).toHaveAccessibleName('16 planned. You usually finish 9 to 14.')
  await expect(next(page)).toContainText('When this cycle ends on Sunday, unfinished issues carry over automatically, except those in Backlog or Triage.')
  await expect(next(page).getByRole('link', { name: 'View cycle 8' })).toHaveAttribute('href', '#next')
  await enter(page, '16 are planned: show the issues')
  expect(await called(page)).toEqual(['onShow cycle 8 all now'])
  // The mark of what is planned stands behind the end of what is usual.
  const [range, mark] = [await page.locator('.usual-range').boundingBox(), await page.locator('.usual-mark').boundingBox()]
  expect(mark?.x).toBeGreaterThan((range?.x ?? 0) + (range?.width ?? 0))
})

test('a tab stands only where there is a page', async ({ page }) => {
  await open(page, 'CycleNow')
  const tabs = page.getByRole('navigation', { name: 'Cycles' }).getByRole('link')
  await expect(tabs).toHaveText(['Cycle 7, now', 'Cycle 8, next', 'Finished'])
  await expect(tabs.first()).toHaveAttribute('aria-current', 'page')
  await open(page, 'CycleNowLast')
  await expect(tabs).toHaveText(['Cycle 7, now'])
  await expect(next(page).getByRole('link')).toHaveCount(0)
})

test('on its last day it says today, and what isn’t known isn’t guessed', async ({ page }) => {
  await open(page, 'CycleNowLast')
  await expect(now(page)).toContainText('December 7 to 16, ends today')
  await expect(now(page).getByRole('heading')).toHaveText('Cycle 7')
  await expect(now(page)).toContainText('17 issues at the start.')
  await expect(next(page)).toContainText('Your usual range appears after three cycles with work. No issues planned.')
  await expect(next(page)).toContainText('When this cycle ends today, unfinished issues carry over automatically, except those in Backlog or Triage.')
  await expect(page.locator('.usual')).toHaveCount(0)
})

test('what a cycle is stands behind the little i', async ({ page }) => {
  await open(page, 'CycleNow')
  await enter(page, 'About cycles')
  await expect(page.getByRole('dialog', { name: 'About cycles' })).toContainText('Issues in Backlog or Triage stay put.')
  await page.keyboard.press('Escape')
  await expect(button(page, 'About cycles')).toBeFocused()
})

const later = { id: 8, team: 'TST', number: 8, name: null, note: '', starts_on: '2026-12-21', ends_on: '2027-01-03', state: 'next' }

for (const [what, focus, change, to] of [
  ['the graph, and the numbers go', (page: Page) => page.getByRole('slider'), { flow: null }, now],
  ['"5 begun", and there is nothing begun', (page: Page) => button(page, '5 begun: show the issues'), { flow: null }, now],
  ['"View cycle 8", and there is no next one', (page: Page) => page.getByRole('link', { name: 'View cycle 8' }), { next: null }, (page: Page) => page.getByRole('group', { name: 'About cycles' })],
  ['what is planned, and there is no next one', (page: Page) => button(page, '16 are planned: show the issues'), { next: null }, (page: Page) => page.getByRole('group', { name: 'About cycles' })],
  ['an issue, and the next cycle begins', (page: Page) => row(page, 'TST-14'), { cycle: { ...later, state: 'running' } }, (page: Page) => page.locator('main')],
  ['a number beside it, and the next cycle begins', (page: Page) => button(page, '5 begun: show the issues'), { cycle: { ...later, state: 'running' } }, (page: Page) => page.locator('main')],
] as const) {
  test(`the focus never falls out of the page: on ${what}`, async ({ page }) => {
    await open(page, 'CycleNow')
    await focus(page).focus()
    await others(page, change)
    await expect(to(page)).toBeFocused()
  })
}

test('in the smallest window the numbers stand above the list, in two halves', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'CycleNow')
  await expect(now(page)).toHaveText('The old issues are here4 days left12 of 20 done, 5 begun')
  await expect(next(page)).toHaveText('Next: cycle 8From December 2116 are planned. You usually finish 9 to 14.View cycle 8')
  await expect(page.getByRole('slider')).toHaveCount(0)
  const [left, right, list] = [await now(page).boundingBox(), await next(page).boundingBox(), await page.getByRole('grid').boundingBox()]
  expect(left?.y).toBe(right?.y)
  const edge = await next(page).evaluate((one) => { const { borderLeftWidth, borderLeftStyle, borderLeftColor } = getComputedStyle(one); return [borderLeftWidth, borderLeftStyle, borderLeftColor, getComputedStyle(one.closest('.issues-strip') ?? one).borderBottomColor] })
  expect(edge.slice(0, 2)).toEqual(['1px', 'solid'])
  expect(edge[2]).toBe(edge[3])
  expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThanOrEqual(right?.x ?? 0)
  expect(list?.y).toBeGreaterThanOrEqual((left?.y ?? 0) + (left?.height ?? 0))
  expect(list?.width).toBeGreaterThan(700)
  await enter(page, '12 of 20 done: show the issues')
  expect(await called(page)).toEqual(['onShow cycle 7 all now'])
})

test('numbers that change by themselves leave the focus where it is', async ({ page }) => {
  await open(page, 'CycleNow')
  await button(page, '16 are planned: show the issues').focus()
  await others(page, { next: { planned: 13, cycle: { id: 8, team: 'TST', number: 8, name: null, note: '', starts_on: '2026-12-21', ends_on: '2027-01-03', state: 'next' } } })
  await expect(next(page)).toContainText('You usually finish 9 to 14. 13 are planned.')
  await expect(button(page, '13 are planned: show the issues')).toBeFocused()
})

test('if the numbers go for a while, the focus stays beside them', async ({ page }) => {
  await open(page, 'CycleNow')
  await button(page, 'Show as a table').focus()
  await others(page, { flow: null })
  await expect(now(page)).toContainText('Counting…')
  await expect(now(page)).toBeFocused()
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  test('two quick taps on a number open its issues once, and a later one opens them again', async ({ page }) => {
    await open(page, 'CycleNow')
    const count = button(page, '12 of 20 done: show the issues')
    // In the page itself: from here two taps can come too far apart on a Mac that is busy.
    const taps = (gap: number) => count.evaluate(async (it, gap) => {
      const { x, y, width, height } = it.getBoundingClientRect()
      const at = { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, clientX: x + width / 2, clientY: y + height / 2 }
      for (const wait of [gap, 0]) {
        it.dispatchEvent(new PointerEvent('pointerdown', { ...at, buttons: 1 }))
        it.dispatchEvent(new PointerEvent('pointerup', at))
        it.dispatchEvent(new PointerEvent('click', { ...at, detail: 1 }))
        await new Promise((go) => { setTimeout(go, wait) })
      }
    }, gap)
    await taps(100)
    expect(await called(page)).toHaveLength(1)
    await page.waitForTimeout(700)
    await taps(700)
    expect(await called(page)).toHaveLength(3)
    await enter(page, '12 of 20 done: show the issues')
    await page.keyboard.press('Enter')
    expect(await called(page)).toHaveLength(5)
  })
})
