import { expect, test, type Page } from '@playwright/test'
import { expectMadeForAPhone, looks, open, tap } from './phone.ts'

// All issues on the phone, in the groups of the drawing, and the filter.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const group = (page: Page, name: RegExp) => page.locator('.phone-issues').filter({ has: page.getByRole('heading', { name }) })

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
  await expect(group(page, /^Stuck/).getByRole('link')).toHaveAccessibleName(/Bring issues over from another tracker TST-21, stuck/)
  await expect(group(page, /^In progress/)).toContainText('TST-14, working, 12 min')
  await expect(group(page, /^In progress/)).toContainText('TST-15, waiting on you')
  await expect(group(page, /^In progress/)).toContainText('TST-34, quiet for')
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
  const all = await page.locator('.phone-issues li').count()
  await tap(page, button(page, 'Filter'))
  await tap(page, button(page, /^Status/))
  await tap(page, page.getByRole('option', { name: /^In review/ }))
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText(`2 of ${String(all)} issues`)
  await tap(page, button(page, /^Filter$/))
  await expect(button(page, /^Status/)).toContainText('In review')
  await tap(page, button(page, 'Done'))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.phone-issues li')).toHaveCount(2)
  await expect(button(page, 'Filter, some issues don’t show')).toBeVisible()
  await tap(page, button(page, 'Show all'))
  await expect(page.locator('.phone-issues li')).toHaveCount(all)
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
