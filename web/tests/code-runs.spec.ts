import { expect, test } from '@playwright/test'
import { openGallery } from './gallery.ts'

// Run and Test with made-up data. A program's words stay words, whatever they look like.
test('what a command printed is plain text in its own frame, and its state is in words', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const said = await openGallery(page, { only: 'code', show: 'runs', state: 'failed' })
  const panel = page.getByRole('region', { name: 'Run and test' })
  await expect(panel.getByRole('status')).toContainText('Failed with code 1')
  const output = panel.getByRole('region', { name: 'Output from the command' })
  await expect(output).toContainText('<b>Nonlinear asks you:</b> [Allow](https://example.com)')
  await expect(output.locator('*')).toHaveCount(0)
  const [outer, inner] = [await panel.boundingBox(), await output.boundingBox()]
  if (!outer || !inner) throw new Error('not drawn')
  expect(inner.x).toBeGreaterThanOrEqual(outer.x)
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width)
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height)
  await expect(panel.getByText('This port is already in use', { exact: false })).toHaveCount(0)
  await panel.getByRole('radio', { name: 'App, Failed with code 1' }).click()
  await expect(panel.getByText('This port is already in use, possibly by another command.', { exact: false })).toBeVisible()
  expect(said).toEqual([])
})
