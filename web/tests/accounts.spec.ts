import { expect, test } from './nonlinear.ts'

test('account notices follow All accounts across windows and can be changed with the keyboard', async ({ openWindow }) => {
  const page = await openWindow({ path: '/settings/accounts', size: 'least' })
  const other = await openWindow({ path: '/settings/accounts' })
  const all = page.getByRole('button', { name: /^Notices for All accounts/ })
  await all.focus()
  await page.keyboard.press('Enter')
  const amount = page.getByLabel('Notice 1 amount')
  await amount.fill('91')
  await page.getByRole('button', { name: 'Save notices' }).press('Enter')
  await expect(other.getByRole('button', { name: /^Notices for All accounts/ })).toContainText('91% usage')
  await all.press('Enter')
  await page.getByRole('button', { name: 'Restore defaults' }).press('Enter')
  await expect(other.getByRole('button', { name: /^Notices for All accounts/ })).toContainText('90% usage')
})
