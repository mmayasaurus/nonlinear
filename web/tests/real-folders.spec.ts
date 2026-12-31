import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Call } from '../src/wire/Call.ts'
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
  const show = page.getByRole('button', { name: 'Show file anyway', exact: true })
  await expect(show).toBeVisible()
  await expect(page.locator('body')).not.toContainText(words)
  await expect(page.getByRole('button', { name: 'New note' })).toHaveCount(0)
  await show.press('Enter')
  await expect(page.locator('.keys-text')).toContainText(words)
  await expect(page.getByRole('button', { name: 'Close file' })).toBeFocused()

  const { pathname, search } = new URL(page.url())
  const other = await openWindow({ path: pathname + search })
  await expect(other.getByRole('button', { name: 'Show file anyway', exact: true })).toBeVisible()
  await expect(other.locator('body')).not.toContainText(words)
  await page.getByRole('button', { name: 'Close file' }).click()
  await file.click()
  await expect(show).toBeVisible()
  await expect(page.locator('body')).not.toContainText(words)
})

test('paging keeps the file in the tree and a second window sees new settings', async ({ nonlinear, openWindow }) => {
  const picked = join(nonlinear.folder, '../picked')
  mkdirSync(picked)
  for (let i = 199; i >= 0; i--) writeFileSync(join(picked, `file-${String(i)}.txt`), '')
  mkdirSync(join(picked, 'z-folder'))
  writeFileSync(join(picked, 'z-last.txt'), '\0')
  await nonlinear.stop()
  await nonlinear.startAgain()

  const page = await openWindow({ path: '/docs' })
  await page.getByRole('button', { name: 'Add a folder…' }).click()
  await page.getByRole('button', { name: 'Add this folder' }).click()
  const listing = page.locator('.folder-column')
  const rows = listing.locator('tbody tr')
  await expect(rows).toHaveCount(10)
  await listing.getByRole('button', { name: 'Show 100 more' }).press('Enter')
  await expect(rows).toHaveCount(110)
  await listing.getByRole('button', { name: 'Show 90 more' }).press('Enter')
  await expect(rows).toHaveCount(200)
  await expect(rows.first()).toContainText('z-folder')
  await listing.getByRole('button', { name: 'Load more' }).press('Enter')
  await expect(rows).toHaveCount(202)
  await expect(rows.nth(200)).toBeFocused()
  let reads = 0
  let checks = 0
  page.on('request', (request) => {
    if (!request.postData()?.includes('read_docs_folder')) return
    const { op } = request.postDataJSON() as Call
    if (typeof op !== 'object' || !('window' in op) || typeof op.window !== 'object' || !('read_docs_folder' in op.window)) return
    const { path, visible } = op.window.read_docs_folder
    if (path === 'z-last.txt') reads++
    if (path === '' && visible.includes('z-last.txt')) checks++
  })
  await rows.last().getByRole('link', { name: 'z-last.txt' }).click()
  const frame = page.locator('.file-frame')
  await expect(frame).toContainText('z-last.txt')
  await expect(frame).toContainText('1 byte')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Open in…' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show in Finder' })).toBeVisible()
  const tree = page.getByRole('treegrid')
  await tree.getByRole('row').first().press('End')
  await expect(tree.locator('[aria-current="page"]')).toContainText('z-last.txt')

  await expect.poll(() => checks).toBeGreaterThanOrEqual(2)
  expect(reads).toBe(1)
  writeFileSync(join(picked, 'z-last.txt'), 'Readable now')
  await expect(frame).toContainText('Readable now')

  await page.getByRole('button', { name: 'More about this folder' }).click()
  await page.getByRole('menuitem', { name: 'Folder settings' }).click()
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible()
  const { pathname, search } = new URL(page.url())
  const other = await openWindow({ path: pathname + search })
  await other.getByRole('button', { name: /^More options/ }).click()
  const hidden = other.getByRole('switch', { name: 'Show hidden files' })
  await expect(hidden).not.toBeChecked()
  await page.getByRole('button', { name: /^More options/ }).click()
  await page.getByRole('switch', { name: 'Show hidden files' }).press('Space')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(other.getByText(/Folder settings changed in another window/)).toBeVisible()
  await expect(hidden).toBeChecked()
})
