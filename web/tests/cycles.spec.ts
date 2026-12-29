import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'
import { button, called, enter, expectGood, looks, open, others } from './planning.ts'

// The two weeks that run now, beside the next two.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['CycleNow', 'CycleNowLast', 'CycleNowEmpty', 'CycleNowComes'])
  })
}

const now = (page: Page) => page.getByRole('region', { name: 'How it is going' })
const next = (page: Page) => page.getByRole('region', { name: 'The next cycle' })
const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)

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
    await expect(row(page, 'TST-15')).toContainText('Moved on for the third time')
    await expect(page.getByText(/Moved on/)).toHaveCount(1)
  }
})

test('it says how it is going, and every number opens its issues', async ({ page }) => {
  await open(page, 'CycleNow')
  await expect(now(page)).toContainText('December 7 to 20, 4 days left')
  await expect(now(page).getByRole('heading')).toHaveText('The old issues are here')
  await expect(now(page).locator('.cycle-sum p')).toHaveText('12 of 20 done, 5 begun')
  await expect(now(page)).toContainText('17 were in it at the start, and 3 came later.')
  await enter(page, '12 of 20 done: show the issues')
  await enter(page, '5 begun: show the issues')
  await enter(page, '17 were in it at the start: show the issues')
  await enter(page, '3 came later: show the issues')
  expect(await called(page)).toEqual(['onShow cycle 7 all now', 'onShow cycle 7 begun now', 'onShow cycle 7 all 2026-12-07', 'onShowIssues Came into this cycle later: TST-17, TST-35, TST-36'])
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
  await page.getByRole('slider', { name: 'Issues of this cycle, day by day' }).focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onShow cycle 7 all 2026-12-15'])
  await enter(page, 'Show as a table')
  await expect(page.getByRole('table', { name: 'Issues of this cycle, day by day' }).getByRole('row')).toHaveCount(11)
})

test('the next one says what usually gets done, and how much more is planned', async ({ page }) => {
  await open(page, 'CycleNow')
  await expect(next(page)).toContainText('December 21 to January 3')
  await expect(next(page)).toContainText('You usually finish 9 to 14. 16 are planned, 2 more than that.')
  await expect(next(page).getByRole('img')).toHaveAccessibleName('16 planned. Usually 9 to 14 are finished.')
  await expect(next(page)).toContainText('What isn’t done on Sunday moves on to it by itself.')
  await expect(next(page).getByRole('link', { name: 'Look at cycle 8' })).toHaveAttribute('href', '#next')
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
  await expect(now(page)).toContainText('17 were in it at the start.')
  await expect(next(page)).toContainText('How many you usually finish isn’t known yet. Nothing is planned yet.')
  await expect(next(page)).toContainText('What isn’t done today moves on to it by itself.')
  await expect(page.locator('.usual')).toHaveCount(0)
})

test('what a cycle is stands behind the little i', async ({ page }) => {
  await open(page, 'CycleNow')
  await enter(page, 'What a cycle is')
  await expect(page.getByRole('dialog', { name: 'What a cycle is' })).toContainText('What isn’t done moves on to the next one.')
  await page.keyboard.press('Escape')
  await expect(button(page, 'What a cycle is')).toBeFocused()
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

for (const font of ['atkinson', 'lexend']) {
  test(`the table fits beside the list in the smallest window too: ${font}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, 'CycleNow', { font })
    await button(page, 'Show as a table').click()
    await expect(page.getByRole('rowheader')).toHaveText(['Today', 'Dec 15', 'Dec 14', 'Dec 13', 'Dec 12', 'Dec 11', 'Dec 10', 'Dec 9', 'Dec 8', 'Dec 7'])
    await expectNothingCutOff(page)
    await expectBigEnough(page, '.cycle-side')
    await expectNoBarriers(page)
  })
}
