import { expect, test } from './nonlinear.ts'
import { file, has, row, statusNamed, two } from './real-parts.ts'

test('right-click changes status on a row and a card, and Undo takes each change back', async ({ nonlinear, openWindow }) => {
  const { first } = await two(nonlinear)
  const page = await openWindow({ path: '/team/TST/issues?view=list' })
  for (const layout of ['list', 'board']) {
    if (layout === 'board') await page.getByRole('radio', { name: 'Board' }).click({ force: true })
    const issue = row(page, first)
    await expect(issue).toHaveClass(layout === 'list' ? /issue-row/ : /issue-card/)
    await issue.click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Status', exact: true }).click()
    await page.getByRole('menuitemradio', { name: 'In progress' }).click()
    await has(nonlinear, first).toBe({ status: 'In progress' })
    await expect(issue).toBeFocused()
    await page.locator('.toast').getByRole('button', { name: 'Undo', exact: true }).click()
    await has(nonlinear, first).toBe({ status: 'To do' })
  }
})

test('the boxes select several issues, and the menu changes only the ones it names', async ({ nonlinear, openWindow }) => {
  const { first, second } = await two(nonlinear)
  const third = await file(nonlinear.call, 'Spin the yarn', { status: await statusNamed(nonlinear, 'To do') })
  const page = await openWindow({ path: '/team/TST/issues?view=board' })
  for (const id of [first, second]) {
    const card = row(page, id)
    await card.hover()
    await card.locator('.tick-box').click()
    await expect(card).toHaveAttribute('aria-selected', 'true')
  }
  await row(page, first).click({ button: 'right' })
  await expect(page.getByRole('menu', { name: '2 issues selected' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Priority', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'High' }).click()
  for (const id of [first, second]) await has(nonlinear, id).toBe({ priority: 2 })
  await has(nonlinear, third).toBe({ priority: 0 })
  await expect(page.getByRole('toolbar', { name: '2 issues selected' })).toBeVisible()
  await row(page, third).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Priority', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await has(nonlinear, third).toBe({ priority: 4 })
  for (const id of [first, second]) await has(nonlinear, id).toBe({ priority: 2 })
})

test('the menu key and the dots open the same row menu, and Undo brings an issue back from Trash', async ({ nonlinear, openWindow }) => {
  const { first, second } = await two(nonlinear)
  const page = await openWindow({ path: '/team/TST/issues?view=list' })
  const issue = row(page, first)
  await expect(issue).toBeVisible()
  await issue.press('Shift+F10')
  const trash = page.getByRole('menuitem', { name: 'Move to Trash', exact: true })
  await expect(trash).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(issue).toBeFocused()
  await issue.hover()
  await issue.getByRole('button', { name: `Actions for ${first}` }).click()
  await trash.click()
  await expect(issue).toHaveCount(0)
  await expect(row(page, second)).toBeVisible()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(issue).toBeVisible()
})
