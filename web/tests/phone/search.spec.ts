import { expect, test, type Page } from '@playwright/test'
import { expectInSight, expectMadeForAPhone, expectOnPage, looks, meanwhile, open, tap } from './phone.ts'

// Search on the phone: only in what it holds, and it says so.

const field = (page: Page) => page.getByRole('searchbox', { name: 'Search' })
const HOLDS = 'This phone holds all open work, and what was finished in the last 14 days. Older items are on your Mac.'

for (const { name, ...look } of looks) {
  test(`${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said = await open(page, 'PhoneSearch', look, { typed: 'undo' })
    await expectMadeForAPhone(page, look)
    said.push(...(await open(page, 'PhoneSearch', look, { typed: 'zzz' })))
    await expectMadeForAPhone(page, look)
    expect(said).toEqual([])
  })
}

test('it finds what the phone holds, marks the words, and has the newest first', async ({ page }) => {
  await open(page, 'PhoneSearch')
  await expect(field(page)).toBeFocused()
  await field(page).fill('undo')
  await expect(page.getByRole('heading', { name: '3 found' })).toBeVisible()
  await expect(page.locator('.rows > li')).toHaveText([/Undo anything an agent did.*TST-6, needs your review/s, /agent-a, .*On TST-6: “40 changes, each undo tried.”/s, /Work without the internet.*undo brings it back/s])
  await expect(page.locator('mark')).toHaveText(['Undo', 'undo', 'undo'])
  await expect(page.getByText(HOLDS)).toBeVisible()
})

test('with nothing found it says what the phone doesn’t hold', async ({ page }) => {
  await open(page, 'PhoneSearch', {}, { typed: 'xylophone' })
  await expect(page.getByRole('heading', { name: '0 found' })).toBeVisible()
  await expect(page.getByText('Nothing found for “xylophone”')).toBeVisible()
  await expect(page.getByText(HOLDS)).toBeVisible()
})

test('the cross empties it, and the field keeps the focus', async ({ page }) => {
  await open(page, 'PhoneSearch', {}, { typed: 'undo' })
  await tap(page, page.getByRole('button', { name: 'Clear search' }))
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toBeFocused()
  await tap(page, page.getByRole('link', { name: 'Cancel' }))
  await expect(page.getByRole('heading', { name: 'Issues' })).toBeVisible()
})

test('the keyboard covers nothing', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneSearch', { size }, { keyboard: '1', typed: 'undo' })
    await expectInSight(page, { size }, size === 'usual' ? 292 : 260)
  }
})

test('a hit keeps the focus while others come and go, and then hands it on', async ({ page }) => {
  await open(page, 'PhoneSearch', {}, { typed: 'undo' })
  const lines = page.locator('.rows > li')
  await expect(lines).toHaveCount(3)
  const comment = page.getByRole('link', { name: /each undo tried/ })
  await comment.focus()
  await meanwhile(page, 'finds another')
  await expect(lines).toHaveCount(4)
  await expect(comment).toBeFocused()
  for (const left of [3, 2]) {
    await meanwhile(page, 'loses the newest')
    await expect(lines).toHaveCount(left)
    await expect(comment).toBeFocused()
  }
  await meanwhile(page, 'loses the newest')
  await expect(lines).toHaveCount(1)
  await expect(lines).toBeFocused()
  await meanwhile(page, 'loses the newest')
  await expect(page.getByText('Nothing found for “undo”')).toBeVisible()
  await expectOnPage(page)
})
