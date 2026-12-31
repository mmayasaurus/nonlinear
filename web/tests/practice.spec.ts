import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, twoPalettes } from './gallery.ts'

async function show(page: Page, state: string, look: Record<string, string> = {}) {
  const query = new URLSearchParams({ only: 'prefs', show: 'Practice' + state, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.locator('.practice, .practice-find').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function useKeys(page: Page, control: Locator, key = 'Enter') {
  await expect(control).toBeVisible()
  for (let n = 0; n < 25 && !(await control.evaluate((one) => one === document.activeElement)); n++) await page.keyboard.press('Tab')
  await expect(control).toBeFocused()
  await page.keyboard.press(key)
}

test('from the Mac’s question to the report with the keyboard', async ({ page }) => {
  await show(page, 'Key')
  await expect(page.locator('input, textarea')).toHaveCount(0)
  await useKeys(page, button(page, 'Paste the key…'))
  await expect(button(page, 'Choose teams')).toBeFocused()
  await page.keyboard.press('Enter')
  const search = page.getByRole('textbox', { name: 'Find a team' })
  await expect(search).toBeFocused()
  await page.keyboard.type('200')
  await useKeys(page, page.getByRole('checkbox', { name: /Team 200/ }), 'Space')
  await expect(page.locator('.practice-foot')).toContainText('5,000 issues')
  await useKeys(page, button(page, 'Continue'))
  await expect(page.getByRole('textbox', { name: 'Find a person' })).toBeFocused()
  await expect(page.getByText('person2@example.com')).toBeVisible()
  await page.keyboard.type('person300@')
  await expect(page.getByText('Person 300', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /matched automatically/ }).click()
  await expect(page.locator('.practice-line').filter({ hasText: 'Canceled' })).toContainText('0 issues')
  await useKeys(page, page.getByRole('button', { name: /Ready to check/ }))
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await useKeys(page, button(page, 'Create practice copy'))
  await expect(button(page, 'Stop')).toBeVisible()
  await useKeys(page, button(page, 'Stop'))
  await useKeys(page, button(page, 'Resume'))
  await page.evaluate(() => window.dispatchEvent(new Event('practice-done')))
  await expect(page.getByRole('table')).toHaveCount(2)
  await expect(page.getByText('draft-header.png', { exact: false })).toBeVisible()
  await useKeys(page, button(page, 'Save report…'))
  await expect(button(page, 'Save report…')).toBeFocused()
  for (const name of ['Run again…', 'Discard practice copy…']) {
    await useKeys(page, button(page, name))
    await expect(button(page, 'Cancel')).toBeFocused()
    await expect(page.getByRole('dialog')).toContainText('3 new issues')
    await page.keyboard.press('Escape')
    await expect(button(page, name)).toBeFocused()
  }
  await show(page, 'Compare')
  const open = page.getByRole('link', { name: 'Open in Linear' })
  await expect(open).toBeVisible()
  await useKeys(page, button(page, 'Wrong'))
  await page.getByRole('textbox').fill('A file is missing.')
  await useKeys(page, button(page, 'Next'))
  await expect(open).toHaveCount(0)
  await useKeys(page, button(page, 'Previous'))
  await expect(page.getByRole('textbox')).toHaveValue('A file is missing.')
})

test('a rejected key, a stopped run and a wait', async ({ page }) => {
  await show(page, 'KeyWrong')
  await expect(page.getByRole('alert')).toContainText('didn’t accept')
  await useKeys(page, button(page, 'Paste another key…'))
  await useKeys(page, button(page, 'Forget key on this Mac'))
  await expect(button(page, 'Paste the key…')).toBeFocused()
  await show(page, 'Stopped')
  await expect(page.getByRole('alert')).toContainText('connection')
  await useKeys(page, button(page, 'Discard practice copy…'))
  await expect(button(page, 'Cancel')).toBeFocused()
  await useKeys(page, button(page, 'Discard copy'))
  await expect(button(page, 'Choose teams')).toBeVisible()
  await show(page, 'Waits')
  await expect(page.getByRole('heading', { name: /Waiting for Linear until/ })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await expect(button(page, 'Stop')).toHaveAttribute('data-off', 'true')
})

for (const look of twoPalettes) {
  test(`Practice in the smallest window, ${look.mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    for (const state of ['Find', 'KeySmall', 'Teams', 'WhoSmall', 'Runs', 'Report', 'Again', 'Away', 'CompareSmall']) {
      await show(page, state, look)
      // The bar with the buttons stays at the bottom. At the end nothing is under it.
      await page.locator('.practice-scroll').evaluateAll((all) => { for (const one of all) one.scrollTo(0, one.scrollHeight) })
      await expectNoBarriers(page, state === 'Again' || state === 'Away' ? '.dialog' : 'main')
      expect(await page.locator('main, .prefs-scroll, .practice-scroll, .dialog-body').evaluateAll((items) =>
        items.every((one) => one.scrollWidth <= one.clientWidth + 1)), state).toBe(true)
    }
  })
}
