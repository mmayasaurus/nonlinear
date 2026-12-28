import { expect, test, type Page } from '@playwright/test'
import { asked, expectInSight, expectMadeForAPhone, looks, meanwhile, open, tap } from './phone.ts'

// A new issue from the phone.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const title = (page: Page) => page.getByRole('textbox', { name: 'Title' })

for (const { name, ...look } of looks) {
  test(`${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said = await open(page, 'PhoneNew', look)
    await title(page).fill('Show the time of the last backup in the menu bar')
    await expectMadeForAPhone(page, look)
    await tap(page, button(page, /^Status/))
    await expectMadeForAPhone(page, look, '.sheet-frame')
    expect(said).toEqual([])
  })
}

test('a title is enough', async ({ page }) => {
  await open(page, 'PhoneNew')
  await expect(title(page)).toBeFocused()
  await expect(button(page, 'Create it')).toBeDisabled()
  await title(page).fill('Show the time\nof the last backup')
  await expect(title(page)).toHaveValue('Show the time of the last backup')
  await tap(page, button(page, 'Create it'))
  expect(await asked(page)).toEqual(['create ["Show the time of the last backup",null,3,[],1,null]'])
  await expect(page.getByRole('heading', { name: 'Issues' })).toBeVisible()
})

test('each value is chosen by a press', async ({ page }) => {
  await open(page, 'PhoneNew')
  await title(page).fill('A')
  for (const [pill, choice] of [['Status: To do', 'Backlog'], ['Priority: Medium', 'Urgent'], ['Project: Claims and status', 'No project'], ['Due', 'No date']] as const) {
    await tap(page, button(page, pill))
    await tap(page, page.getByRole('option', { name: choice }))
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await tap(page, button(page, 'Label'))
  await tap(page, page.getByRole('option', { name: 'Import' }))
  await tap(page, button(page, 'Done'))
  await expect(button(page, 'Label: Import')).toBeVisible()
  await tap(page, button(page, 'Create it'))
  expect(await asked(page)).toEqual(['create ["A",1,1,[2],null,null]'])
})

test('“Cancel” keeps what was written', async ({ page }) => {
  await open(page, 'PhoneNew')
  await title(page).fill('Half a thought')
  await page.getByRole('textbox', { name: 'What is it about?' }).fill('It is about\ntwo lines')
  await tap(page, page.getByRole('link', { name: 'Cancel' }))
  await tap(page, page.getByRole('link', { name: 'New issue' }))
  await expect(title(page)).toHaveValue('Half a thought')
  await expect(page.getByRole('textbox', { name: 'What is it about?' })).toHaveValue('It is about\ntwo lines')
})

test('a no of the Mac is said, and nothing is lost', async ({ page }) => {
  await open(page, 'PhoneNew', {}, { refuse: '1' })
  await title(page).fill('A')
  await tap(page, button(page, 'Create it'))
  await expect(page.getByText('Not made.')).toBeVisible()
  await expect(title(page)).toHaveValue('A')
})

test('“Create it” sits above the keyboard, also under a long text', async ({ page }) => {
  await open(page, 'PhoneNew', {}, { keyboard: '1' })
  await title(page).fill('A title that goes over two lines, because it is a long one')
  await page.getByRole('textbox', { name: 'What is it about?' }).fill(Array.from({ length: 30 }, (_, i) => `Line ${String(i)}`).join('\n'))
  const box = await button(page, 'Create it').boundingBox()
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844 - 292)
  await open(page, 'PhoneNew', { size: 'least' }, { keyboard: '1' })
  await title(page).fill('A title that goes over two lines')
  const small = await button(page, 'Create it').boundingBox()
  expect((small?.y ?? 0) + (small?.height ?? 0)).toBeLessThanOrEqual(568 - 260)
  await expectInSight(page, { size: 'least' }, 260)
})

test('while it is being made the fields rest, and after a no all of it can be changed again', async ({ page }) => {
  await open(page, 'PhoneNew', {}, { refuse: '1' })
  const text = page.getByRole('textbox', { name: 'What is it about?' })
  await title(page).fill('A')
  await text.fill('B')
  await meanwhile(page, 'holds')
  await tap(page, button(page, 'Create it'))
  // What went out is what stands there, so nothing is written that would be gone afterwards.
  await title(page).click()
  await page.keyboard.type(' later')
  await text.click()
  await page.keyboard.type(' later')
  await expect(title(page)).toHaveAttribute('readonly', '')
  await expect(title(page)).toHaveValue('A')
  await expect(text).toHaveValue('B')
  await button(page, 'Priority: Medium').click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await meanwhile(page, 'answers')
  await expect(page.getByText('Not made.')).toBeVisible()
  await title(page).fill('A, and later')
  await text.fill('B, and later')
  await tap(page, button(page, 'Priority: Medium'))
  await tap(page, page.getByRole('option', { name: 'Urgent' }))
  await expect(title(page)).toHaveValue('A, and later')
  await expect(text).toHaveValue('B, and later')
  await expect(button(page, 'Priority: Urgent')).toBeVisible()
})
