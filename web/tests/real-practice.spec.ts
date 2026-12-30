import { expect, test } from './nonlinear.ts'

test('Practice before the first copy, without a key', async ({ openWindow, nonlinear }) => {
  const page = await openWindow({ path: '/preferences', mayComplain: true })
  await page.getByRole('link', { name: 'Fill it from Linear…' }).click()
  await expect(page.getByText('No key saved yet.')).toBeVisible()
  await expect(page.getByRole('main').locator('input, textarea')).toHaveCount(0)
  const paste = page.getByRole('button', { name: 'Paste the key…' })
  const cancelled = page.waitForResponse((response) => response.url().endsWith('/v1/call') &&
    response.request().postData()?.includes('"ask_linear_key"') === true)
  await paste.press('Enter')
  expect(await (await cancelled).json()).toMatchObject({ ok: null })
  await expect(paste).toBeFocused()
  await expect(paste).toBeEnabled()
  for (const window of ['linear_key', 'practice_look', 'practice_report', 'practice_progress'] as const) {
    expect(await nonlinear.call({ window })).toBeNull()
  }
  await expect(nonlinear.call({ window: 'practice_teams' })).rejects.toThrow(/key first/)
  for (const window of ['practice_open', 'practice_throw_away', { practice_agents: true }] as const) {
    await expect(nonlinear.call({ window })).rejects.toThrow(/no practice copy/)
  }
  await nonlinear.call({ window: { practice_start: { teams: ['TST'] } } })
  const other = await openWindow({ path: '/preferences/practice', mayComplain: true })
  await expect(other.getByRole('alert')).toContainText('key first')
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('key first')
  await expect(page.getByRole('button', { name: 'Go on' })).toBeVisible()
})
