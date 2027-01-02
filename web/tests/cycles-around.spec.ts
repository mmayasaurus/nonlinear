import { expect, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { selectAll } from './keys.ts'
import { past as finished } from '../src/gallery/planning-samples.ts'
import { button, called, enter, expectGood, looks, open, others, test } from './planning.ts'

// The cycle that comes next, and those that are finished.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['CycleNext', 'CycleNextAlone', 'CycleOver', 'CycleOverNone'])
  })
}

const planned = (page: Page) => page.getByRole('region', { name: 'Planned work' })
const how = (page: Page) => page.getByRole('region', { name: 'Progress', exact: true })
const moved = (page: Page) => page.getByRole('region', { name: 'Carried over to cycle 7' })
const past = (page: Page) => page.getByRole('region', { name: 'Finished cycles' })

test('the next cycle says how much is planned, and what will come on top', async ({ page }) => {
  await open(page, 'CycleNext')
  await expect(page.getByRole('navigation', { name: 'Cycles' }).getByRole('link', { name: 'Cycle 8, next' })).toHaveAttribute('aria-current', 'page')
  await expect(planned(page)).toContainText('December 21 to January 3')
  await expect(planned(page).getByRole('heading')).toHaveText('Undo, and the board by keyboard')
  await expect(planned(page)).toContainText('16 are planned. You usually finish 9 to 14.')
  await expect(planned(page).getByRole('img')).toHaveAccessibleName('16 planned. You usually finish 9 to 14.')
  await expect(planned(page)).toContainText('8 issues in cycle 7 are still open. When that cycle ends on Sunday, unfinished issues carry over, except those in Backlog or Triage.')
  await expect(page.locator('.issue-group')).toHaveText([/To do\s*12/, /Backlog\s*4/])
  await expect(page.getByText('Cycle 7 will end today. Open issues will move here, except those in Backlog or Triage.')).toBeVisible()
  await enter(page, '8 issues in cycle 7 still open: show the issues')
  await enter(page, 'Start now…')
  expect(await called(page)).toEqual(['onShow cycle 7 open now', 'onBegin'])
})

test('its two days are one change, and only Start now can start it today', async ({ page }) => {
  await open(page, 'CycleNext')
  await enter(page, 'Last day: January 3')
  await expect(page.getByRole('menuitemradio', { name: /No end yet/ })).toHaveCount(0)
  await page.keyboard.type('Jan 10')
  await page.keyboard.press('Enter')
  expect(await called(page)).toEqual(['onDays 2026-12-21 to 2027-01-10 from 2026-12-21 to 2027-01-03'])
  await expect(button(page, 'Last day: January 10')).toBeFocused()

  await enter(page, 'First day: December 21')
  await page.keyboard.type('Dec 16 2026')
  await expect(page.getByText('Choose December 17 or later.')).toBeVisible()
  await page.keyboard.press('Enter')
  expect(await called(page)).toHaveLength(1)
  // One that begins after its end takes the end along, and stays as long as it was.
  await page.keyboard.press(selectAll)
  await page.keyboard.type('Jan 18 2027')
  await page.keyboard.press('Enter')
  expect((await called(page))[1]).toBe('onDays 2027-01-18 to 2027-02-07 from 2026-12-21 to 2027-01-10')
})

test('a day that stands there already is no change', async ({ page }) => {
  await open(page, 'CycleNext')
  await enter(page, 'Last day: January 3')
  await page.keyboard.type('Jan 3')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await called(page)).toEqual([])
})

test('when nothing runs, only what is planned stands there', async ({ page }) => {
  await open(page, 'CycleNextAlone')
  await expect(planned(page)).toContainText('No issues planned. Your usual range appears after three cycles with work.')
  await expect(planned(page)).not.toContainText('carry over')
  await expect(page.getByRole('region', { name: 'Start now' })).toHaveText('Start now…')
})

test('a finished cycle says how it went, with numbers that open their issues', async ({ page }) => {
  // So high that all of the list is drawn.
  await page.setViewportSize({ width: 1440, height: 1300 })
  await open(page, 'CycleOver')
  await expect(how(page)).toContainText('November 23 to December 6')
  await expect(how(page).locator('.cycle-sum p')).toHaveText('14 of 19 done, 4 carried over, 1 canceled')
  await expect(page.locator('.graph-name')).toHaveText(['19 in all', '4 begun', '14 done'])
  await expect(how(page)).toContainText('TST-70 was reopened on December 9. Finished cycle totals don’t change.')
  await enter(page, '14 of 19 done: show the issues')
  await enter(page, '4 carried over: show the issues')
  await enter(page, '1 canceled: show the issues')
  expect(await called(page)).toEqual(['onShow cycle 6 all 2026-12-06', 'onShowIssues Carried over, cycle 6: TST-15, TST-12, TST-17, TST-36', 'onShowIssues Canceled, cycle 6: TST-84'])
  await expect(page.locator('.issue-group')).toHaveText([/Done\s*14/, /Canceled\s*1/])
})

test('what moved on can be taken out again, once each, and the next line has the focus', async ({ page }) => {
  await open(page, 'CycleOver')
  await expect(moved(page).getByRole('listitem')).toHaveCount(4)
  await expect(moved(page).getByRole('link', { name: 'Waiting on you inbox' })).toHaveAttribute('href', '#TST-15')
  await button(page, 'Remove from cycle: TST-12').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(moved(page).getByRole('listitem')).toHaveCount(3)
  await expect(moved(page).getByRole('listitem').filter({ hasText: 'TST-17' })).toBeFocused()
  expect(await called(page)).toEqual(['onTakeOut TST-12'])
  // What it was in the finished cycle stays.
  await expect(how(page).locator('.cycle-sum p')).toHaveText('14 of 19 done, 4 carried over, 1 canceled')
})

test('after a no it stays where it is, and can be taken out again', async ({ page }) => {
  await open(page, 'CycleOver', { answers: 'no' })
  await enter(page, 'Remove from cycle: TST-15')
  await expect.poll(async () => {
    await page.keyboard.press('Enter')
    return (await called(page)).length
  }).toBeGreaterThan(1)
  await expect(moved(page).getByRole('listitem')).toHaveCount(4)
  await expect(moved(page).getByRole('status')).toHaveText('TST-15 is still in cycle 7. The server said no.')
  await expectNoBarriers(page)
})

test('why one is still in the cycle goes when another one is taken out', async ({ page }) => {
  await open(page, 'CycleOver', { answers: 'wait' })
  await enter(page, 'Remove from cycle: TST-15')
  await expect.poll(() => called(page)).toEqual(['onTakeOut TST-15'])
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent('gallery-next', { detail: 'no' })) })
  await expect(moved(page).getByRole('status')).toHaveText(/^TST-15 is still in cycle 7/)
  await enter(page, 'Remove from cycle: TST-12')
  await expect(moved(page).getByRole('status')).toHaveText('')
})

test('when the last one is taken out by somebody else, the page keeps the focus', async ({ page }) => {
  await open(page, 'CycleOver')
  await button(page, 'Remove from cycle: TST-15').focus()
  await others(page, { moved: { to: { id: 7, team: 'TST', number: 7, name: null, note: '', starts_on: '2026-12-07', ends_on: '2026-12-20', state: 'running' }, issues: ['TST-15'], rows: [] } })
  await expect(moved(page)).toHaveCount(0)
  await expect(page.locator('main')).toBeFocused()
})

const emptyMoved = { moved: { to: { id: 7, team: 'TST', number: 7, name: null, note: '', starts_on: '2026-12-07', ends_on: '2026-12-20', state: 'running' }, issues: ['TST-15'], rows: [] } }

/** A moved-on row goes away, and in the very moment in which it goes a key comes. Whether the page hears it. */
const hearsAKeyAfterTakeOut = (page: Page, trigger: 'others' | 'next') => page.evaluate(async ([how, detail]) => {
  let hears = false
  const listen = () => { hears = true }
  document.addEventListener('keydown', listen)
  window.dispatchEvent(how === 'next' ? new CustomEvent('gallery-next') : new CustomEvent('gallery-others', { detail }))
  while (document.querySelector('.cycle-moved [data-key="TST-15"]')) await new Promise((go) => { setTimeout(go) })
  await Promise.resolve()
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }))
  document.removeEventListener('keydown', listen)
  return hears
}, [trigger, emptyMoved] as const)

test('after a refused Remove from cycle, a removal elsewhere rests the keys for a moment', async ({ page }) => {
  await open(page, 'CycleOver', { answers: 'wait' })
  await enter(page, 'Remove from cycle: TST-15')
  await expect(button(page, 'Remove from cycle: TST-15')).toHaveAttribute('data-pending')
  await expect.poll(() => called(page)).toEqual(['onTakeOut TST-15'])
  await page.evaluate(() => { window.dispatchEvent(new CustomEvent('gallery-next', { detail: 'no' })) })
  await expect(button(page, 'Remove from cycle: TST-15')).not.toHaveAttribute('data-pending')
  await expect(button(page, 'Remove from cycle: TST-15')).toBeFocused()
  expect(await hearsAKeyAfterTakeOut(page, 'others')).toBe(false)
  await expect(page.locator('main')).toBeFocused()
})

test('a Remove from cycle that the owner sent lets the keys go on at once', async ({ page }) => {
  await open(page, 'CycleOver', { answers: 'never' })
  await enter(page, 'Remove from cycle: TST-15')
  await expect(button(page, 'Remove from cycle: TST-15')).toHaveAttribute('data-pending')
  expect(await hearsAKeyAfterTakeOut(page, 'others')).toBe(true)
  await expect(page.locator('main')).toBeFocused()

  await open(page, 'CycleOver', { answers: 'wait' })
  await enter(page, 'Remove from cycle: TST-15')
  await expect(button(page, 'Remove from cycle: TST-15')).toHaveAttribute('data-pending')
  await expect.poll(() => called(page)).toEqual(['onTakeOut TST-15'])
  expect(await hearsAKeyAfterTakeOut(page, 'next')).toBe(true)
  await expect(moved(page).getByRole('listitem').filter({ hasText: 'TST-12' })).toBeFocused()
})

test('a finished cycle that leaves the short list hands on the focus, and so does Show more', async ({ page }) => {
  await open(page, 'CycleOver')
  await past(page).getByRole('link').nth(1).focus()
  await others(page, { past: finished.filter(({ cycle }) => cycle.number !== 5) })
  await expect(past(page).getByRole('listitem').nth(1)).toBeFocused()
  await button(page, 'Show 2 more').focus()
  await others(page, { past: finished.slice(0, 3) })
  await expect(past(page)).toBeFocused()
})

test('the finished ones stand below each other, three at first, and lead to theirs', async ({ page }) => {
  await open(page, 'CycleOver')
  await expect(past(page).getByRole('link')).toHaveCount(3)
  await expect(past(page).getByRole('link', { name: /^Cycle 6 ?: 14 of 19 done$/ })).toHaveAttribute('aria-current', 'page')
  await enter(page, 'Show 3 more')
  await expect(past(page).getByRole('link')).toHaveCount(6)
  await expect(past(page).getByRole('listitem').nth(3)).toBeFocused()
  await expect(past(page).getByRole('link', { name: /^Cycle 5 ?: 9 of 17 done$/ })).toHaveAttribute('href', '#cycle-5')
  // An older finished cycle stays in the list, and those below it can still be opened and closed.
  const third = { id: 3, team: 'TST', number: 3, name: null, note: '', starts_on: '2026-10-12', ends_on: '2026-10-25', state: 'over' }
  await others(page, { cycle: third })
  await expect(past(page).getByRole('link')).toHaveCount(4)
  await expect(past(page).getByRole('link', { name: /^Cycle 3 ?: 10 of 12 done$/ })).toHaveAttribute('aria-current', 'page')
  // The gallery replaced the focused row from outside. Let the keys rest.
  await page.waitForTimeout(450)
  await enter(page, 'Show 2 more')
  await expect(past(page).getByRole('link')).toHaveCount(6)
  await enter(page, 'Show fewer')
  await expect(past(page).getByRole('link')).toHaveCount(4)
  // Even the oldest one stays visible without opening all the others.
  await others(page, { cycle: { ...third, id: 1, number: 1 } })
  await expect(past(page).getByRole('link')).toHaveCount(4)
  await expect(past(page).getByRole('link', { name: /^Cycle 1 / })).toHaveAttribute('aria-current', 'page')
})

test('while Nonlinear doesn’t answer nothing changes', async ({ page }) => {
  await open(page, 'CycleOver', { off: '1' })
  await enter(page, 'Remove from cycle: TST-15')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await open(page, 'CycleNext', { off: '1' })
  await enter(page, 'Start now…')
  await enter(page, 'First day: December 21')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await called(page)).toEqual([])
})

test('before any cycle has ended it says what will stand there', async ({ page }) => {
  await open(page, 'CycleOverNone')
  await expect(page.getByRole('heading', { name: 'No finished cycles yet' })).toBeVisible()
  await expect(page.getByText('After three cycles with open or completed issues, you’ll see how many issues you usually finish.')).toBeVisible()
})
