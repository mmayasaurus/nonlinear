import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './nonlinear.ts'

test('showing a protected file lasts only for that view in that window', async ({ nonlinear, openWindow }) => {
  const picked = join(nonlinear.folder, '../picked')
  mkdirSync(picked)
  const words = 'only in this window'
  writeFileSync(join(picked, 'keys.env'), words)
  await nonlinear.stop()
  await nonlinear.startAgain()

  const page = await openWindow({ path: '/docs' })
  await page.getByRole('button', { name: 'Add a folder…' }).click()
  await page.getByRole('button', { name: 'Add this folder' }).click()
  const file = page.getByRole('button', { name: 'Show file anyway: keys.env' })
  await file.click()
  const show = page.getByRole('button', { name: 'Show it anyway' })
  await expect(show).toBeVisible()
  await expect(page.locator('body')).not.toContainText(words)
  await expect(page.getByRole('button', { name: 'New note' })).toHaveCount(0)
  await show.click()
  await expect(page.locator('.keys-text')).toContainText(words)

  const { pathname, search } = new URL(page.url())
  const other = await openWindow({ path: pathname + search })
  await expect(other.getByRole('button', { name: 'Show it anyway' })).toBeVisible()
  await expect(other.locator('body')).not.toContainText(words)
  await page.getByRole('button', { name: 'Close file' }).click()
  await file.click()
  await expect(show).toBeVisible()
  await expect(page.locator('body')).not.toContainText(words)
})
