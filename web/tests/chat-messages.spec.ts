import { expect, expectWellMade, looks, test } from './nonlinear.ts'

// What the unit tests can't see: that nothing jumps, and that the keyboard gets everywhere.
for (const { name, ...look } of looks) {
  test(`around the message box: ${name}`, async ({ openWindow }) => {
    const page = await openWindow({ path: '/preferences/chats', mayComplain: true, ...look })
    await expect(page.getByRole('heading', { name: 'Around the message box' })).toBeVisible()
    await expectWellMade(page)
    const switchOf = page.getByRole('switch', { name: 'Changed files' })
    await expect(switchOf).not.toBeChecked()
    // Whoever comes into a list is on its first line. From there the arrows and Tab lead to the switch.
    await page.getByRole('row', { name: 'Suggestions' }).focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('row', { name: 'Changed files' })).toBeFocused()
    while (!(await switchOf.evaluate((element) => element === document.activeElement))) await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await expect(switchOf).toBeChecked()
    await page.reload()
    await expect(page.getByRole('switch', { name: 'Changed files' })).toBeChecked()
  })
}
