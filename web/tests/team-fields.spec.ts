import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { expectSent, openYours, others, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE })

const list = (page: Page) => page.getByRole('grid', { name: 'Own fields' })
const line = (page: Page, id: number) => list(page).locator(`[data-key="${String(id)}"]`)
const keys = (page: Page) => list(page).locator('[data-key]').evaluateAll((all) => all.map((one) => Number(one.getAttribute('data-key'))))
const more = async (page: Page, name: string, what: string) => {
  await page.getByRole('button', { name: `More about ${name}` }).click()
  await page.getByRole('menuitem', { name: what }).click()
}

test('each field says its kind, where it is filled in, and whether agents may', async ({ page }) => {
  await openYours(page, 'fields')
  await expect(line(page, 1)).toContainText('How much it helpsOne choice: A lot, Some, A little14 issues')
  await expect(page.getByRole('switch', { name: 'Agents may fill in Show me first' })).not.toBeChecked()
  await expect(page.getByRole('link', { name: '4 issues', exact: true })).toHaveAttribute('href', /issues-4$/)
  await expectNoBarriers(page)
})

test('agents may, or may not', async ({ page }) => {
  await openYours(page, 'fields')
  // As somebody with a keyboard comes there: down to the line, then along what stands in it.
  await line(page, 1).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  for (const what of ['Move Show me first', '7 issues', 'Agents may fill in Show me first']) {
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: what }).or(page.getByRole('link', { name: what })).or(page.getByRole('switch', { name: what }))).toBeFocused()
  }
  await page.keyboard.press('Space')
  await expectSent(page, ['agents', 3, true])
  await expect(page.getByRole('switch', { name: 'Agents may fill in Show me first' })).toBeChecked()
})

test('a field moves by its grip: with the pointer, and with the keys', async ({ page }) => {
  await openYours(page, 'fields')
  const grip = page.getByRole('button', { name: 'Move Who asked for it' })
  const [a, b] = [await grip.boundingBox(), await line(page, 1).boundingBox()]
  if (!a || !b) throw new Error('It is not on the page.')
  await page.mouse.move(a.x + 12, a.y + 12)
  await page.mouse.down()
  await page.mouse.move(a.x + 14, a.y + 4, { steps: 3 })
  await page.mouse.move(b.x + 40, b.y + 4, { steps: 8 })
  await page.mouse.move(b.x + 42, b.y + 4)
  await page.mouse.up()
  await expectSent(page, ['move', 5, 1])
  await expect.poll(() => keys(page)).toEqual([5, 1, 2, 3, 4])

  await line(page, 5).focus()
  await page.keyboard.press('Tab')
  await expect(grip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.field-between[data-drop-target]')).toHaveCount(1)
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect.poll(() => keys(page)).toEqual([1, 2, 3, 4, 5])
  await expectSent(page, ['move', 5, 1], ['move', 5, null])
  // The line that moved has it, or its grip.
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-key]')?.getAttribute('data-key'))).toBe('5')
  await expect(page.getByText('Who asked for it is number 5 of 5 now')).toHaveCount(1)
})

test('another name is written in its place: Enter saves it, Esc doesn’t', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  const field = page.getByRole('textbox', { name: 'Another name for Hours saved' })
  await expect(field).toBeFocused()
  await field.fill('show me FIRST')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Another one is called that already.')).toBeVisible()
  await field.fill('')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A field needs a name.')).toBeVisible()
  await expectSent(page)
  await field.fill('Hours it saves')
  await page.keyboard.press('Enter')
  await expectSent(page, ['name', 2, 'Hours it saves', 'Hours saved'])
  await expect(line(page, 2)).toBeFocused()

  await more(page, 'Hours it saves', 'Change its name')
  await expect(page.getByRole('textbox')).toBeFocused()
  await page.keyboard.type('Something else')
  await page.keyboard.press('Escape')
  await expectSent(page, ['name', 2, 'Hours it saves', 'Hours saved'])
  await expect(line(page, 2)).toBeFocused()
})

test('leaving the name with a press saves it, and an empty one is said', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  await page.getByRole('textbox').fill('Hours')
  await page.getByText('Fields that you add yourself.').click()
  await expectSent(page, ['name', 2, 'Hours', 'Hours saved'])
  await more(page, 'Hours', 'Change its name')
  await page.getByRole('textbox').fill('')
  await page.getByText('Fields that you add yourself.').click()
  await expect(page.getByText('“Hours” keeps its name')).toBeVisible()
  await expectSent(page, ['name', 2, 'Hours', 'Hours saved'])
})

test('a field goes to the trash, the next one has the focus, and Undo brings it back', async ({ page }) => {
  await openYours(page, 'fields')
  const more = page.getByRole('button', { name: 'More about Hours saved' })
  await line(page, 2).focus()
  for (let i = 0; i < 6 && !(await more.evaluate((one) => one === document.activeElement)); i++) await page.keyboard.press('Tab')
  await expect(more).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByRole('menuitem', { name: 'Put it in the trash' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expectSent(page, ['trash', 2])
  await expect(line(page, 2)).toHaveCount(0)
  await expect(line(page, 3)).toBeFocused()
  await expect(page.getByText('Hours saved is in the trash.')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(line(page, 2)).toHaveCount(1)
})

test('one that goes in another window, and none at all', async ({ page }) => {
  await openYours(page, 'fields')
  await line(page, 2).focus()
  await others(page, 'drop', 2)
  await expect(line(page, 3)).toBeFocused()
  await openYours(page, 'fields', { none: '1' })
  await expect(page.getByText('There is no field of your own yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Add a field' }).click()
  await expectSent(page, ['add'])
})

test('nothing can be changed while the server is away', async ({ page }) => {
  await openYours(page, 'fields', { off: '1' })
  await page.getByRole('switch', { name: 'Agents may fill in Hours saved' }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'More about Hours saved' }).click({ force: true })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add a field' }).click({ force: true })
  await expectSent(page)
})

test('it can be read in the dark, and nothing is cut off in the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await openYours(page, 'fields', { all: '1', mode: 'dark', theme: 'fleece', font: 'lexend' })
  await expectNoBarriers(page)
  expect(await page.locator('.settings').evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0)
})

test('a name that somebody writes isn’t gone without a word if its field goes meanwhile', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  await expect(page.getByRole('textbox')).toBeFocused()
  await page.keyboard.type('Hours it saves')
  await others(page, 'drop', 2)
  await expect(page.getByRole('status').filter({ hasText: '“Hours it saves” wasn’t saved' })).toContainText('“Hours saved” isn’t there any more.')
  await expect(line(page, 3)).toBeFocused()
  await expectSent(page)
})

test('a name that another one has is refused once, and nobody hears that the field is gone', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  await page.getByRole('textbox').fill('Show me first')
  await page.getByText('Fields that you add yourself.').click()
  await expect(page.getByText('“Hours saved” keeps its name')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(page.locator('.toast')).toHaveCount(1)
  await expect(page.getByText('isn’t there any more')).toHaveCount(0)
  await expectSent(page)
})

test('nothing is said if nothing was written yet', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  await expect(page.getByRole('textbox')).toBeFocused()
  await others(page, 'drop', 2)
  await expect(line(page, 2)).toHaveCount(0)
  await expect(line(page, 3)).toBeFocused()
  await expect(page.getByText('wasn’t saved')).toHaveCount(0)
})

test('somebody else gave it another name meanwhile: that is said, and goes along', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  const input = page.getByRole('textbox')
  await others(page, 'name', 2, 'Hours in all')
  // Nothing was written yet, so it is simply the new one.
  await expect(input).toHaveValue('Hours in all')
  await input.fill('Hours it saves')
  await others(page, 'name', 2, 'Time saved')
  await expect(page.getByText('Somebody changed it while you were writing. Now it is “Time saved”.')).toBeVisible()
  await expect(input).toHaveValue('Hours it saves')
  await input.press('Enter')
  await expectSent(page, ['name', 2, 'Hours it saves', 'Time saved'])
})

const grips = async (page: Page, from: string, to: number) => {
  const [a, b] = [await page.getByRole('button', { name: `Move ${from}` }).boundingBox(), await line(page, to).boundingBox()]
  if (!a || !b) throw new Error('It is not on the page.')
  await page.mouse.move(a.x + 12, a.y + 12)
  await page.mouse.down()
  await page.mouse.move(a.x + 14, a.y + 4, { steps: 3 })
  await page.mouse.move(b.x + 40, b.y + 4, { steps: 8 })
  await page.mouse.move(b.x + 42, b.y + 4)
  await page.mouse.up()
}

test('the first press after a drag counts', async ({ page }) => {
  await openYours(page, 'fields')
  await grips(page, 'Who asked for it', 1)
  await expect.poll(() => keys(page)).toEqual([5, 1, 2, 3, 4])
  await expect(list(page).locator('[data-dragging]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add a field' }).click()
  await expectSent(page, ['move', 5, 1], ['add'])
})

test('a field that goes while the keys hold it leaves the keys free', async ({ page }) => {
  await openYours(page, 'fields')
  await line(page, 3).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Move Show me first' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.field-between[data-drop-target]')).toHaveCount(1)
  await others(page, 'drop', 3)
  await expect(line(page, 3)).toHaveCount(0)
  await expect(page.locator('[data-drop-target]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add a field' }).focus()
  await page.keyboard.press('Enter')
  await expectSent(page, ['add'])
})

test('a name that is being written when the server goes away isn’t sent, and stays', async ({ page }) => {
  await openYours(page, 'fields')
  await more(page, 'Hours saved', 'Change its name')
  const input = page.getByRole('textbox')
  await input.fill('Hours it saves')
  await others(page, 'away', true)
  await input.press('Enter')
  await expect(input).toHaveValue('Hours it saves')
  await page.getByText('Fields that you add yourself.').click()
  await expect(input).toHaveValue('Hours it saves')
  await expectSent(page)
  await others(page, 'away', false)
  await input.press('Enter')
  await expectSent(page, ['name', 2, 'Hours it saves', 'Hours saved'])
})

test('what is held when the server goes away isn’t moved', async ({ page }) => {
  await openYours(page, 'fields')
  await line(page, 5).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('.field-between[data-drop-target]')).toHaveCount(1)
  await page.keyboard.press('Home')
  await others(page, 'away', true)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-drop-target]')).toHaveCount(0)
  await expect(line(page, 5)).toBeVisible()
  await page.getByRole('link', { name: '3 issues', exact: true }).focus()
  await expect(page.getByRole('link', { name: '3 issues', exact: true })).toBeFocused()
  await expectSent(page)
})
