import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Response } from '@playwright/test'
import type { Call } from '../src/wire/Call.ts'
import { expect, test } from './nonlinear.ts'

/** The keys rest for a moment after a dialog closes, so the first press can come too early. */
async function tick(box: Locator) {
  await expect(async () => {
    if (!(await box.isChecked())) await box.press('Space')
    await expect(box).toBeChecked({ timeout: 300 })
  }).toPass()
}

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
  await expect(listing.getByRole('heading', { name: '202 items' })).toBeVisible()
  await expect(rows).toHaveCount(200)
  await expect(rows.first()).toContainText('z-folder')
  await rows.last().scrollIntoViewIfNeeded()
  await expect(rows).toHaveCount(202)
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

test('a folder edit keeps a draft across navigation, joins an outside save and restores its exact bytes', async ({ nonlinear, openWindow }) => {
  const picked = join(nonlinear.folder, '../picked')
  mkdirSync(picked)
  const file = join(picked, 'one.txt')
  writeFileSync(file, 'one\r\ntwo\r\nthree\r\n')
  await nonlinear.stop()
  writeFileSync(join(nonlinear.folder, '../allow-docs-edits'), '')
  await nonlinear.startAgain()
  // Count only the conflicts and missing files that we cause below.
  const refusals: string[] = []
  const record = (response: Response) => {
    if (response.status() < 400) return
    if (response.status() === 400 && new URL(response.url()).pathname === '/v1/call') {
      const { op } = response.request().postDataJSON() as Call
      if (typeof op === 'object' && 'window' in op && typeof op.window === 'object') {
        if ('read_docs_folder' in op.window) {
          refusals.push(`read ${op.window.read_docs_folder.path}`)
          return
        }
        if ('write_docs_text' in op.window) {
          refusals.push(...Object.keys(op.window.write_docs_text.edit))
          return
        }
      }
    }
    refusals.push(`Unexpected ${String(response.status())}`)
  }
  const page = await openWindow({ path: '/docs', mayComplain: true })
  page.on('response', record)
  await page.getByRole('button', { name: 'Add a folder…' }).click()
  await page.getByRole('radio', { name: /^Read and write/ }).press('Space')
  await page.getByRole('button', { name: 'Add this folder' }).click()
  const open = page.locator('.folder-column').getByRole('link', { name: 'one.txt' })
  await open.click()
  const text = page.getByRole('textbox', { name: 'one.txt' })
  await expect(text).toBeVisible()
  const originalLocation = new URL(page.url())
  await text.fill('ONE\ntwo\nthree\n')
  // What comes up under a pointer that rests takes no press at first.
  await page.mouse.move(3, 3)
  await page.goBack()
  await expect(text).toHaveCount(0)
  writeFileSync(file, 'one\r\ntwo\r\nTHREE\r\n')
  await open.click()
  await expect(text).toHaveValue('ONE\ntwo\nthree\n')
  await text.press('Meta+s')
  await expect.poll(() => readFileSync(file, 'utf8')).toBe('ONE\r\ntwo\r\nTHREE\r\n')
  await expect(text).toHaveValue('ONE\ntwo\nTHREE\n')
  writeFileSync(file, 'one\r\ntwo\r\nTHREE\r\n')
  await page.getByRole('button', { name: 'Restore as draft' }).click()
  await expect(text).toHaveValue('ONE\ntwo\nTHREE\n')
  expect(readFileSync(file, 'utf8')).toBe('one\r\ntwo\r\nTHREE\r\n')
  const earlier = new Set(readdirSync(picked))
  await text.press('Meta+s')
  await expect.poll(() => readFileSync(file, 'utf8')).toBe('ONE\r\ntwo\r\nTHREE\r\n')
  await page.goBack()
  await page.getByRole('link', { name: 'Changes by Nonlinear' }).click()
  const copy = readdirSync(picked).find((entry) => !earlier.has(entry) && entry.startsWith('.nonlinear-'))
  if (!copy) throw new Error('The previous file is missing.')
  writeFileSync(join(picked, copy), 'Another program wrote here.')
  await page.getByRole('button', { name: 'Preview the previous version of one.txt' }).first().click()
  await page.getByRole('button', { name: 'Show other program’s version' }).click()
  await page.getByRole('button', { name: 'Compare with current file' }).click()
  const both = page.getByRole('dialog', { name: 'Compare versions' })
  await expect(both).toContainText('Another program wrote here.')
  await both.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Back to changes' }).click()
  await tick(page.getByRole('checkbox', { name: /one.txt/ }).first())
  await page.getByRole('button', { name: 'Restore 1 file' }).click()
  await expect.poll(() => readFileSync(file, 'utf8')).toBe('one\r\ntwo\r\nTHREE\r\n')

  // The newest entry is the restore. Its previous version can now be
  // compared with an outside save, including any changes during review.
  await expect(page.getByRole('checkbox', { name: /one.txt.*restored/ })).toBeVisible()
  writeFileSync(file, 'another edit')
  const versions = page.getByRole('button', { name: 'Preview the previous version of one.txt' })
  const sofar = await versions.count()
  await versions.first().click()
  await page.getByRole('button', { name: 'Compare with current file' }).click()
  const review = page.getByRole('dialog', { name: 'Compare versions' })
  await expect(review).toContainText('another edit')
  writeFileSync(file, 'still writing')
  await review.getByRole('button', { name: 'Restore this version' }).click()
  await expect(review).toContainText('The file changed again')
  expect(readFileSync(file, 'utf8')).toBe('still writing')
  await review.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Compare with current file' }).click()
  await expect(review).toContainText('still writing')
  await review.getByRole('button', { name: 'Restore this version' }).click()
  await expect.poll(() => readFileSync(file, 'utf8')).toBe('ONE\r\ntwo\r\nTHREE\r\n')

  // Recreate uses the reviewed version, and leaves the moved one alone.
  const moved = join(picked, 'elsewhere.txt')
  renameSync(file, moved)
  await expect(versions).toHaveCount(sofar + 1)
  await versions.first().click()
  // It can come up right under the pointer, and takes no press then.
  await page.mouse.move(3, 3)
  await page.getByRole('button', { name: 'Show edited version' }).click()
  await expect(page.getByRole('button', { name: 'Show previous version' })).toBeVisible()
  await page.getByRole('button', { name: 'Compare with current file' }).click()
  await page.getByRole('button', { name: 'Recreate missing file' }).click()
  await expect.poll(() => existsSync(file)).toBe(true)
  expect(readFileSync(moved, 'utf8')).toBe('ONE\r\ntwo\r\nTHREE\r\n')

  await page.goBack()
  await page.getByRole('button', { name: 'New file…' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('ONE.txt')
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(dialog).toContainText('already in use')
  await dialog.getByRole('textbox').fill('two.txt')
  // The refusal goes, and the button moves up under the pointer that rests there.
  await page.mouse.move(3, 3)
  await dialog.getByRole('button', { name: 'Create' }).click()
  const actions = page.getByRole('button', { name: 'File actions' })
  await actions.click()
  await page.getByRole('menuitem', { name: 'Rename…' }).click()
  await dialog.getByRole('textbox').fill('three.txt')
  await dialog.getByRole('button', { name: 'Rename' }).click()
  await expect(page.getByRole('textbox', { name: 'three.txt, as text' })).toBeVisible()
  await actions.click()
  await page.getByRole('menuitem', { name: 'Move to Trash…' }).click()
  await dialog.getByRole('button', { name: 'Move to Trash' }).click()
  await expect.poll(() => existsSync(join(nonlinear.folder, '../test-trash/three.txt'))).toBe(true)
  await page.getByRole('link', { name: 'Changes by Nonlinear' }).click()
  await tick(page.getByRole('checkbox', { name: /three.txt.*Trash/ }))
  await page.getByRole('button', { name: 'Restore 1 file' }).click()
  await expect.poll(() => existsSync(join(picked, 'three.txt'))).toBe(true)
  expect(readFileSync(file, 'utf8')).toBe('ONE\r\ntwo\r\nTHREE\r\n')

  expect(refusals).toEqual(['restore_over', 'read one.txt', 'create'])
  const again = await openWindow({ path: originalLocation.pathname + originalLocation.search, mayComplain: true })
  again.on('response', record)
  const writing = again.getByRole('textbox', { name: 'one.txt' })
  await writing.fill('A draft\n')
  const elsewhere = join(picked, 'another.txt')
  renameSync(file, elsewhere)
  await expect(again.getByText(/Your draft is still here/)).toBeVisible()
  await again.getByRole('button', { name: 'Recreate missing file' }).click()
  await expect(writing).toHaveValue('A draft\n')
  expect(readFileSync(file, 'utf8')).toBe('A draft\r\n')
  expect(refusals).toEqual(['restore_over', 'read one.txt', 'create', 'read one.txt'])
  expect(readFileSync(elsewhere, 'utf8')).toBe('ONE\r\ntwo\r\nTHREE\r\n')

  // A saved draft is still a draft until the file is written.
  const note = join(picked, 'words.md')
  writeFileSync(note, 'Two words.\n')
  originalLocation.searchParams.set('path', 'words.md')
  const window = await openWindow({ path: originalLocation.pathname + originalLocation.search })
  const title = window.locator('.file-frame-head')
  await expect(title).toContainText('outside Nonlinear')
  await title.getByRole('button', { name: 'Show as text' }).click()
  const body = window.locator('.file-edit textarea')
  await body.fill('Three words now.\n')
  const foot = window.locator('.page-foot')
  await expect(foot.getByRole('button', { name: '3 words' })).toBeVisible()
  await expect(foot).toContainText('Not saved yet')
  await expect(window.locator('html')).toHaveAttribute('data-bar-below', '')
  await expect(title).not.toContainText('Not saved yet')
  await body.press('Meta+s')
  await expect.poll(() => readFileSync(note, 'utf8')).toBe('Three words now.\n')
  await expect(title.getByRole('link', { name: 'you', exact: true })).toBeVisible()
  const replacement = join(picked, 'replacement.md')
  writeFileSync(replacement, readFileSync(note))
  renameSync(replacement, note)
  await expect(title.locator('.docs-edited')).toHaveText(/^Edited (?!.*(?:by |outside))/)
})
