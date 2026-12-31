import { expect, test } from '@playwright/test'
import { openScreen as open } from './usage-and-files.ts'

// This is measured without Playwright's recording. That copies the whole page again and again,
// and with half a million lines it took ten times as long as the page itself.
test.use({ trace: 'off' })

test('no text takes long: half a million lines, one line without an end, odd letters', async ({ page }) => {
  for (const show of ['FileSlowShort', 'FileSlowOne', 'FileSlowLines']) {
    const begin = Date.now()
    await open(page, show)
    await expect(page.locator('.text-view')).toBeVisible()
    // On a quiet Mac it is less than two seconds.
    expect(Date.now() - begin, `${show} until it is there`).toBeLessThan(15_000)
    const slowest = await page.locator('.text-view').evaluate(async (view) => {
      let most = 0
      for (let i = 0; i <= 10; i++) {
        const before = performance.now()
        view.scrollTo(i * 100, (view.scrollHeight * i) / 10)
        await new Promise<void>((next) => { requestAnimationFrame(() => { setTimeout(next, 0) }) })
        most = Math.max(most, performance.now() - before)
      }
      return most
    })
    // On a quiet Mac it is a tenth of that.
    expect(slowest, show).toBeLessThan(2_000)
  }
  await open(page, 'FileSlowOne')
  await expect(page.locator('.text-cut')).toContainText('Lines longer than 1,000 characters are truncated here.')
})
