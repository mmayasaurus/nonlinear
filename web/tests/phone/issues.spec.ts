import { expect, test, type Page } from '@playwright/test'
import { expectMadeForAPhone, expectOnPage, inGroup, looks, meanwhile, open, press, tap } from './phone.ts'

// All issues on the phone, in the groups of the drawing, and the filter.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

for (const { name, ...look } of looks) {
  test(`${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said = await open(page, 'PhoneListWaits', look)
    await expectMadeForAPhone(page, look)
    await tap(page, button(page, 'Filter'))
    await expectMadeForAPhone(page, look, '.sheet-frame')
    await tap(page, button(page, /^Status/))
    await expect(page.getByRole('dialog', { name: 'Status' })).toBeVisible()
    await expectMadeForAPhone(page, look, '.sheet-frame')
    expect(said).toEqual([])
  })
}

test('what is stuck stands first, then the statuses in their order', async ({ page }) => {
  await open(page, 'PhoneList')
  await expect(page.locator('.phone-issues h2')).toHaveText([/^Stuck 1$/, /^In progress 3$/, /^In review 2$/, /^Needs a check 3$/, /^To do 1$/, /^Done \d$/])
  await expect(inGroup(page, 'Stuck').getByRole('link')).toHaveAccessibleName(/Bring issues over from another tracker TST-21, stuck/)
  await expect(inGroup(page, 'In progress')).toContainText(['TST-14, working, 12 min', 'TST-15, waiting on you', 'TST-34, quiet for'])
})

test('a line leads to its issue, and Search and New issue are at the bottom', async ({ page }) => {
  await open(page, 'PhoneList')
  await tap(page, page.getByRole('link', { name: 'New issue' }))
  await expect(page.getByRole('heading', { name: 'New issue' })).toBeVisible()
  await page.goBack()
  await tap(page, page.getByRole('link', { name: 'Search' }))
  await expect(page.getByRole('searchbox', { name: 'Search' })).toBeFocused()
  await page.goBack()
  await tap(page, page.getByRole('link', { name: /TST-14/ }))
  await expect(page.getByRole('heading', { level: 1, name: 'Two agents can’t claim the same issue' })).toBeVisible()
})

test('what waits to be sent stands at its issue', async ({ page }) => {
  await open(page, 'PhoneListWaits')
  await expect(page.getByRole('link', { name: /TST-14/ })).toContainText('Your comment waits to be sent')
})

test('the filter counts at once, says that it is on, and goes again', async ({ page }) => {
  await open(page, 'PhoneList')
  await expect(page.locator('.phone-issues li[data-key]').last()).toBeVisible()
  const all = await page.locator('.phone-issues li[data-key]').count()
  await tap(page, button(page, 'Filter'))
  await tap(page, button(page, /^Status/))
  await tap(page, page.getByRole('option', { name: /^In review/ }))
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText(`2 of ${String(all)} issues`)
  await tap(page, button(page, /^Filter$/))
  await expect(button(page, /^Status/)).toContainText('In review')
  await tap(page, button(page, 'Done'))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.phone-issues li[data-key]')).toHaveCount(2)
  await expect(button(page, 'Filter, some issues don’t show')).toBeVisible()
  await tap(page, button(page, 'Show all'))
  await expect(page.locator('.phone-issues li[data-key]')).toHaveCount(all)
})

test('a filter that nothing fits says so', async ({ page }) => {
  await open(page, 'PhoneList')
  await tap(page, button(page, 'Filter'))
  await tap(page, button(page, /^Flag/))
  await tap(page, page.getByRole('option', { name: /^Overdue/ }))
  await tap(page, button(page, /^Filter$/))
  await tap(page, button(page, /^Priority/))
  await tap(page, page.getByRole('option', { name: /^Low/ }))
  await tap(page, button(page, 'Done'))
  await expect(page.getByRole('heading', { name: 'No issue is like that' })).toBeVisible()
})

test('a title from outside says so, and VoiceOver hears who has an issue', async ({ page }) => {
  await open(page, 'PhoneList')
  await expect(page.getByRole('link', { name: /Draw the pencil icon set/ })).toContainText('From outside')
  await expect(page.getByText('From outside')).toHaveCount(1)
  await expect(page.getByRole('link', { name: /Two agents can’t claim the same issue.*agent-a has it/ })).toBeVisible()
  // Whoever isn't on shift still has it, and doesn't work on it.
  await meanwhile(page, 'leaves')
  await expect(page.getByRole('link', { name: /Two agents can’t claim the same issue/ })).toContainText('has it, 12 min')
})

test('the focus stays on the page after “Show all”, and goes back to the filter from its second page', async ({ page }) => {
  await open(page, 'PhoneList')
  const filter = page.getByRole('button', { name: /^Filter/ })
  await press(page, filter)
  const sheet = page.getByRole('dialog')
  await press(page, sheet.getByRole('button', { name: /^Status/ }))
  await press(page, sheet.getByRole('option', { name: /^In progress/ }))
  await press(page, sheet.getByRole('button', { name: 'Done' }))
  await expect(sheet).toHaveCount(0)
  await expect(filter).toBeFocused()
  await press(page, page.getByRole('button', { name: 'Show all' }))
  await expect(page.getByRole('button', { name: 'Show all' })).toHaveCount(0)
  await expectOnPage(page)
  await press(page, filter)
  await press(page, sheet.getByRole('button', { name: /^Status/ }))
  await press(page, sheet.getByRole('option', { name: /^In progress/ }))
  await press(page, sheet.getByRole('button', { name: 'Filter' }))
  await press(page, sheet.getByRole('button', { name: 'Show all' }))
  await expect(sheet.getByRole('button', { name: 'Show all' })).toHaveCount(0)
  await expect(sheet).toBeFocused()
})

test('a line that goes to another group keeps the focus', async ({ page }) => {
  await open(page, 'PhoneList')
  const link = page.getByRole('link', { name: /TST-14/ })
  await link.focus()
  await meanwhile(page, 'goes on')
  await expect(inGroup(page, 'In review').filter({ hasText: 'TST-14' })).toHaveCount(1)
  await expect(link).toBeFocused()
})

test('two groups can have one name, and each heading goes with its own group', async ({ page }) => {
  await open(page, 'PhoneListTwoTeams')
  const headings = page.locator('.phone-issues h2')
  // One team's "In review" is a kind of progress, and it calls a status "Stuck".
  await expect(headings).toHaveText([/^Stuck 1$/, /^In progress 3$/, /^In review 2$/, /^In review 2$/, /^Needs a check 3$/, /^Stuck 1$/, /^To do 1$/, /^Done \d$/])
  await meanwhile(page, 'next goes on')
  await expect(headings).toHaveText([/^Stuck 1$/, /^In progress 4$/, /^In review 1$/, /^In review 2$/, /^Needs a check 3$/, /^Stuck 1$/, /^To do 1$/, /^Done \d$/])
  await expect(inGroup(page, 'In progress').filter({ hasText: 'WEB-1' })).toHaveCount(1)
  await expect(inGroup(page, 'In review 1')).toContainText(['WEB-2'])
  await meanwhile(page, 'next goes on')
  await expect(headings).toHaveText([/^Stuck 1$/, /^In progress 5$/, /^In review 2$/, /^Needs a check 3$/, /^Stuck 1$/, /^To do 1$/, /^Done \d$/])
  await meanwhile(page, 'next goes on')
  await expect(headings).toHaveText([/^Stuck 1$/, /^In progress 6$/, /^In review 2$/, /^Needs a check 3$/, /^To do 1$/, /^Done \d$/])
})
