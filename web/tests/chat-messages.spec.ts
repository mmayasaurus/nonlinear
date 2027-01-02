import { expect, expectWellMade, looks, test } from './nonlinear.ts'

// What the unit tests can't see: that nothing jumps, and that the keyboard gets everywhere.
for (const { name, ...look } of looks) {
  test(`around the message box: ${name}`, async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences/chats', mayComplain: true, ...look })
    await expect(page.getByRole('heading', { name: 'Around the message box' })).toBeVisible()
    await expectWellMade(page)
    const switchOf = page.getByRole('switch', { name: 'Changed files' })
    await expect(switchOf).not.toBeChecked()
    await switchOf.press('Space')
    await expect(switchOf).toBeChecked()
    await page.reload()
    await expect(page.getByRole('switch', { name: 'Changed files' })).toBeChecked()
  })
}
