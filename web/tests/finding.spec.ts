import { expect, test, type Page } from '@playwright/test'
import { enter, openGallery } from './gallery.ts'
import { selectAll } from './keys.ts'

// Lists that the server fills, what stands below them, links, and picking from a row.

const keys = async (page: Page, ...pressed: string[]) => {
  for (const key of pressed) await page.keyboard.press(key)
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const status = (page: Page) => page.getByRole('status')

test('a list that the server fills: by number or words, and what was found is marked', async ({ page }) => {
  await openGallery(page)
  await enter(page, 'Add another')
  const lines = page.getByRole('menuitem')
  await expect(lines).toHaveCount(5)
  await expect(page.locator('.pop')).toContainText('Number or words')
  await page.keyboard.type('claim')
  await expect(lines).toHaveCount(4)
  await expect(page.locator('.pop mark')).toHaveText(['Claim', 'claim', 'claim', 'claim'])
  await expect(page.locator('.pop mark').first()).toHaveCSS('text-decoration-line', 'underline')
  // By its number too. The line doesn't have that in its `text`, so nothing here could find it.
  await keys(page, selectAll)
  await page.keyboard.type('29')
  await expect(lines).toHaveText([/End a claim with a handoff/])
  await keys(page, selectAll)
  await page.keyboard.type('zzz')
  await expect(page.locator('.pop')).toContainText('No issue has this number or these words.')
  // It starts anew each time.
  await keys(page, 'Escape', 'Escape')
  await expect(button(page, 'Add another')).toBeFocused()
  await keys(page, 'Enter')
  await expect(lines).toHaveCount(5)
  await page.keyboard.type('ended')
  await expect(lines).toHaveCount(1)
  await keys(page, 'ArrowDown', 'Enter')
  await expect(status(page)).toHaveText('Tied to TST-20')
  await expect(button(page, 'Add another')).toBeFocused()
  // Also if the line still had words in it when it closed.
  await keys(page, 'Enter')
  await expect(lines).toHaveCount(5)
})

test('Tab leads from a list to the link below it', async ({ page }) => {
  await openGallery(page)
  await page.getByRole('button', { name: 'Give it to… Give it to' }).focus()
  await keys(page, 'Enter')
  await expect(page.getByRole('option', { name: 'agent-a' })).toBeFocused()
  await expect(page.locator('.pop-foot')).toContainText('Whoever isn’t on shift can’t be given anything.')
  await keys(page, 'Tab')
  await expect(page.getByRole('link', { name: 'Crew and accounts' })).toBeFocused()
})

test('the command menu closes after a choice, and leads outside only through the app', async ({ page }) => {
  await openGallery(page)
  const start = page.url()
  await enter(page, 'The command menu')
  const search = page.getByRole('searchbox', { name: 'Find an issue, or say what to do' })
  await expect(search).toBeFocused()
  await page.keyboard.type('labels')
  await expect(page.getByRole('menuitem')).toHaveText([/^Match labels/, 'New issue', 'Read about it'])
  await keys(page, 'ArrowDown', 'ArrowUp', 'Enter')
  await expect(status(page)).toHaveText('It would open TST-34')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'The command menu')).toBeFocused()

  await keys(page, 'Enter')
  // The server's lines come a moment later and push this one down, so wait for all of them.
  await expect(page.getByRole('menuitem')).toHaveCount(7)
  await page.getByRole('menuitem', { name: 'Read about it' }).click()
  await expect(status(page)).toContainText('This would open https://example.com/help')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(page.url()).toBe(start)
})

test('links and buttons that lead somewhere, and what can\'t', async ({ page, context }) => {
  await openGallery(page)
  const opened: string[] = []
  context.on('page', (other) => opened.push(other.url()))
  const part = page.getByRole('region', { name: 'Finding' })
  const start = page.url()
  for (const [name, address] of [
    ['Pull request 33', 'https://example.com/pull/33'],
    ['Sign in with your plan', 'https://example.com/sign-in'],
  ] as const) {
    await part.getByRole('link', { name }).focus()
    await keys(page, 'Enter')
    await expect(status(page).getByText(address)).toBeVisible()
    await part.getByRole('link', { name }).click({ modifiers: ['Meta'] })
    await part.getByRole('link', { name }).click({ button: 'middle' })
  }
  expect(page.url()).toBe(start)
  expect(opened).toEqual([])
  for (const name of ['Leads nowhere', 'Nor does this']) {
    await expect(part.getByText(name)).toBeVisible()
    await expect(part.getByRole('link', { name })).toHaveCount(0)
    await expect(part.getByRole('button', { name })).toHaveCount(0)
  }
  // A page of the window itself. With 8b's router it opens without loading.
  await part.getByRole('link', { name: 'TST-2, One agent for each issue' }).click()
  expect(new URL(page.url()).hash).toBe('#TST-2')
  await part.getByRole('link', { name: 'All issues' }).focus()
  await keys(page, 'Enter')
  expect(new URL(page.url()).hash).toBe('#issues')
})

test('one of many: in lines, and in a row of marks or faces', async ({ page }) => {
  await openGallery(page)
  const part = page.getByRole('region', { name: 'One of many' })
  const lines = part.getByRole('radiogroup', { name: 'It works like' })
  await expect(lines.getByRole('radio', { name: /^In review/ })).toBeChecked()
  await lines.getByRole('radio', { name: /^In review/ }).focus()
  await keys(page, 'ArrowDown')
  await expect(lines.getByRole('radio', { name: /^Canceled/ })).toBeChecked()
  // By more than color: the ring is full.
  const rings = await lines.locator('.choice-ring').evaluateAll((all) => all.map((one) => getComputedStyle(one).borderTopWidth))
  expect(rings.map((width) => parseFloat(width) > 3)).toEqual([false, false, true, false])
  // What is off is passed by, and the first one follows.
  await keys(page, 'ArrowDown')
  await expect(lines.getByRole('radio', { name: /^To do/ })).toBeChecked()

  const marks = part.getByRole('radiogroup', { name: 'Mark', exact: true })
  await expect(marks).toContainText('Plum')
  await marks.getByRole('radio', { name: 'Plum' }).focus()
  await keys(page, 'ArrowRight')
  await expect(marks.getByRole('radio', { name: 'Moss' })).toBeChecked()
  await expect(marks).toContainText('Moss')
  const faces = part.getByRole('radiogroup', { name: 'Face' })
  await faces.getByRole('radio', { name: 'Brown sheep' }).click({ force: true })
  await expect(faces.getByRole('radio', { name: 'Brown sheep' })).toBeChecked()
  await expect(faces.getByRole('radio')).toHaveCount(6)
})
