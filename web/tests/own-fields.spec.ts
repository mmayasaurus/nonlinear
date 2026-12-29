import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { expectFocusKept, expectSent, openYours, others, server, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE })

const field = (page: Page, id: number) => page.locator(`[data-fact="own ${String(id)}"]`)
const value = (page: Page, id: number) => field(page, id).getByRole('button').first()
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true })

test('the number beside a choice takes it', async ({ page }) => {
  await openYours(page, 'issue')
  await expect(value(page, 1)).toHaveText('How much it helps: Pick one')
  await value(page, 1).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu', { name: 'How much it helps' })).toBeVisible()
  await expectNoBarriers(page, '.pop')
  await page.keyboard.press('2')
  await expectSent(page, ['fill', 1, null, 12])
  await expect(value(page, 1)).toHaveText('How much it helps: Some')
  await expect(value(page, 1)).toBeFocused()

  await value(page, 1).click()
  await page.getByRole('menuitem', { name: 'Leave it empty' }).click()
  await expectSent(page, ['fill', 1, null, 12], ['fill', 1, 12, null])
  await expect(value(page, 1)).toHaveText('How much it helps: Pick one')
})

test('a number: Enter saves it, what is none says so, and nothing is never 0', async ({ page }) => {
  await openYours(page, 'issue')
  await expect(field(page, 2)).toContainText('by agent-b')
  await value(page, 2).click()
  const input = page.getByRole('textbox', { name: 'A number' })
  await expect(input).toBeFocused()
  await input.fill('many')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Write a number, such as 4 or 2.5.')).toBeVisible()
  await expectSent(page)
  await input.fill('2,5')
  await page.keyboard.press('Enter')
  await expectSent(page, ['fill', 2, 4, 2.5])
  await expect(value(page, 2)).toHaveText('Hours saved: 2.5')
  await expect(field(page, 2)).not.toContainText('by agent-b')
  await expect(value(page, 2)).toBeFocused()

  await page.mouse.move(5, 5)
  await value(page, 2).click()
  await input.fill('')
  await save(page).click()
  await expectSent(page, ['fill', 2, 4, 2.5], ['fill', 2, 2.5, null])
  await expect(value(page, 2)).toHaveText('Hours saved: Empty')
})

test('a tick is one press', async ({ page }) => {
  await openYours(page, 'issue')
  const box = page.getByRole('checkbox', { name: 'Show me first' })
  await expect(box).toBeChecked()
  await box.focus()
  await page.keyboard.press('Space')
  await expectSent(page, ['fill', 3, true, null])
  await expect(box).not.toBeChecked()
})

test('a link leads to its page, and the pencil beside it changes it', async ({ page }) => {
  await openYours(page, 'issue')
  await expect(field(page, 4).getByRole('link', { name: 'How claims work' })).toBeVisible()
  await field(page, 4).getByRole('button', { name: 'Change Where to read more' }).click()
  const input = page.getByRole('textbox', { name: 'An address' })
  await input.fill('example.com')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Write a whole address. It begins with https://')).toBeVisible()
  await input.fill('https://example.com/other')
  await page.keyboard.press('Enter')
  await expectSent(page, ['fill', 4, 'https://example.com/how-claims-work', 'https://example.com/other'])
  await expect(field(page, 4).getByRole('link', { name: 'example.com/other' })).toBeVisible()
  await expectFocusKept(page)
})

test('what is typed stays a draft, also when somebody else fills the field in meanwhile', async ({ page }) => {
  await openYours(page, 'issue')
  await value(page, 5).click()
  const input = page.getByRole('textbox', { name: 'What stands there' })
  await input.fill('The front desk')
  await others(page, 'fill', 5, 'Somebody on the phone', 'agent-b')
  await expect(page.getByText('Somebody changed it while you were writing. Now it says “Somebody on the phone”.')).toBeVisible()
  await expect(input).toHaveValue('The front desk')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  // It is still there, and the page says that it isn't saved.
  await expect(field(page, 5)).toContainText('Go on writing')
  await field(page, 5).getByRole('button', { name: 'Go on writing' }).click()
  await expect(input).toHaveValue('The front desk')
  await save(page).click()
  await expectSent(page, ['fill', 5, 'Somebody on the phone', 'The front desk'])
  await expect(value(page, 5)).toHaveText('Who asked for it: The front desk')
})

test('while a change is on its way there is no second one, and a no leaves the words', async ({ page }) => {
  await openYours(page, 'issue', { save: 'saving' })
  await value(page, 5).click()
  await page.getByRole('textbox', { name: 'What stands there' }).fill('The front desk')
  await page.keyboard.press('Enter')
  await expect(field(page, 5)).toContainText('Saving…')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expectSent(page, ['fill', 5, null, 'The front desk'])
  await server(page, 'refuse')
  await expect(field(page, 5)).toContainText('Not saved.')
  await expect(value(page, 5)).toHaveText('Who asked for it: Empty')
  await page.mouse.move(5, 5)
  await value(page, 5).click()
  await expect(page.getByRole('textbox', { name: 'What stands there' })).toHaveValue('The front desk')
})

test('a day, and several choices in one change', async ({ page }) => {
  await openYours(page, 'issue', { all: '1' })
  await value(page, 6).click()
  await page.keyboard.type('Dec 28')
  await page.keyboard.press('Enter')
  await expect(value(page, 6)).toHaveText('Try it on: December 28')

  await value(page, 7).click()
  await page.getByRole('menuitemcheckbox', { name: 'New people' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Big teams' }).click()
  await page.keyboard.press('Escape')
  await expect(value(page, 7)).toHaveText('Good for: New people and Big teams')
  await expectSent(page, ['fill', 6, null, '2026-12-28'], ['fill', 7, null, [71, 73]])
})

test('a field that goes while its window is open leaves the focus on the page', async ({ page }) => {
  await openYours(page, 'issue')
  await value(page, 5).click()
  await expect(page.getByRole('textbox', { name: 'What stands there' })).toBeFocused()
  await others(page, 'dropField', 5)
  await expect(field(page, 5)).toHaveCount(0)
  await expectFocusKept(page)
})

test('when it starts, beside the others', async ({ page }) => {
  await openYours(page, 'issue')
  await page.locator('[data-fact=starts_on]').getByRole('button').click()
  await page.keyboard.type('Dec 21')
  await page.keyboard.press('Enter')
  await expectSent(page, ['starts', null, '2026-12-21'])
  await expect(page.locator('[data-fact=starts_on]')).toContainText('December 21')
})

test('nothing can be changed while the server is away', async ({ page }) => {
  await openYours(page, 'issue', { off: '1' })
  for (const id of [1, 2, 5]) await value(page, id).click({ force: true })
  await page.getByRole('checkbox', { name: 'Show me first' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.pop')).toHaveCount(0)
  await expectSent(page)
})

for (const size of [{ width: 1440, height: 900 }, { width: 960, height: 640 }]) {
  test(`nothing is cut off at ${String(size.width)} pixels`, async ({ page }) => {
    await page.setViewportSize(size)
    await openYours(page, 'issue', { all: '1', font: 'lexend' })
    const wide = await page.locator('.issue-aside').evaluate((box) => box.scrollWidth - box.clientWidth)
    expect(wide).toBeLessThanOrEqual(0)
  })
}
