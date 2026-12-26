import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('the page opens, prints nothing, and has no barriers', async ({ page }) => {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  page.on('requestfailed', (request) => said.push(`failed: ${request.url()}`))

  await page.goto(`http://127.0.0.1:${process.env['WINDOW_PORT'] ?? ''}/`)
  await expect(page).toHaveTitle('Nonlinear')
  await expect(page.getByRole('heading', { name: 'Nonlinear' })).toBeVisible()

  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  expect(said).toEqual([])
})
