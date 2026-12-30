import { expect, test, type Page } from '@playwright/test'
import { isOnlySlow } from './said.ts'

// The gallery shows one page alone by its name: `gallery.html?only=crew`. A name that nobody
// knows must not look like the gallery itself.

async function open(page: Page, query: string): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html${query}`)
  // Some show nothing until a test tells them what.
  await expect(page.locator('main').first()).toBeAttached()
  return said
}
const names = (page: Page) => page.getByRole('main').getByRole('listitem').getByRole('link')

test('a screen that nobody knows says so in its group too', async ({ page }) => {
  await open(page, '?only=nobody')
  await expect(page.getByRole('alert')).toHaveText('Nothing here is called “nobody”. These are the names:')
  for (const group of ['prefs', 'usage']) {
    await open(page, `?only=${group}&show=Nothing`)
    await expect(page.getByRole('alert'), group).toHaveText('Nothing here is called “Nothing”. These are the names:')
    await open(page, `?only=${group}`)
    await expect(page.getByRole('alert'), group).toHaveCount(0)
    expect(await names(page).count(), group).toBeGreaterThan(10)
  }
})
