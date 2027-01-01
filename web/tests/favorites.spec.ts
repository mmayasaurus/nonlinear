import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, inLooks } from './gallery.ts'
import { expectFocusKept, expectKeysInIt, expectSent, openYours, others, ZONE } from './yours.ts'

// All favorites have to be in sight: whatever is below the edge can't be dragged to.
test.use({ timezoneId: ZONE, viewport: { width: 1280, height: 900 } })

const list = (page: Page) => page.getByRole('grid', { name: 'Favorites' })
const line = (page: Page, key: string) => list(page).locator(`[data-key="${key}"]`)
const keys = (page: Page) => list(page).locator('[data-key]').evaluateAll((all) => all.map((one) => one.getAttribute('data-key')))
const heard = (page: Page) => page.locator('.favorites > [role=status]')

/** As a hand does it: in steps, and a moment over the place. It isn't let go yet. */
async function drag(page: Page, from: Locator, to: Locator, at = 0.5) {
  const [a, b] = [await from.boundingBox(), await to.boundingBox()]
  if (!a || !b) throw new Error('It is not on the page.')
  await page.mouse.move(a.x + 90, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + 96, a.y + a.height / 2 + 6, { steps: 3 })
  await page.mouse.move(b.x + 90, b.y + b.height * at, { steps: 8 })
  await page.mouse.move(b.x + 92, b.y + b.height * at)
}
/** It lands where the page shows that it would. So a hand waits for that, and then lets go. */
async function letGoAt(page: Page, shown: Locator) {
  await expect(shown).toBeVisible()
  await page.mouse.up()
}
const intoLater = (page: Page) => page.getByText('Into “Ideas for later”')
const aboveAll = (page: Page) => list(page).locator('.favorite-between[data-drop-target]:has(+ [data-key="folder 1"])')

test('a favorite is dragged into a folder, and a note says where it goes', async ({ page }) => {
  await openYours(page, 'favorites')
  await drag(page, line(page, 'favorite 3'), line(page, 'folder 2'))
  await letGoAt(page, intoLater(page))
  await expectSent(page, ['move', { what: { favorite: 3 }, into: 2, before: null }])
  await expect.poll(() => keys(page)).toEqual(['folder 1', 'favorite 1', 'favorite 2', 'folder 2'])
  await expect(line(page, 'folder 2')).toContainText('5')
  await expect(heard(page)).toHaveText('How claims work is in “Ideas for later” now')
})

test('the same with the keys alone', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 3').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Move How claims work' })).toBeFocused()
  await page.keyboard.press('Enter')
  // It begins at the first place that takes it. The arrows go on from there.
  for (let i = 0; i < 12 && !(await page.locator('[data-key="folder 2"][data-drop-target]').count()); i++) await page.keyboard.press('ArrowDown')
  await expect(page.locator('[data-key="folder 2"][data-drop-target]')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expectSent(page, ['move', { what: { favorite: 3 }, into: 2, before: null }])
  await expectFocusKept(page)
})

test('one that was moved with the keys has the focus', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 3').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Move How claims work' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.favorite-between[data-drop-target]')).toHaveCount(1)
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await keys(page)).indexOf('favorite 3')).toBe(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-key]')?.getAttribute('data-key'))).toBe('favorite 3')
})

test('a folder never goes into another one, and Esc lets go of what was taken', async ({ page }) => {
  await openYours(page, 'favorites')
  await drag(page, line(page, 'folder 2'), line(page, 'folder 1'))
  await expect(aboveAll(page)).toBeVisible()
  await expect(page.getByText('Into “Every morning”')).toHaveCount(0)
  await page.mouse.up()
  // It goes beside it.
  await expectSent(page, ['move', { what: { folder: 2 }, into: null, before: { folder: 1 } }])
  await openYours(page, 'favorites')
  await line(page, 'favorite 3').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expectSent(page)
  await expectFocusKept(page)
})

test('Enter opens one, and folds a folder', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'folder 1').focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => keys(page)).toEqual(['folder 1', 'folder 2'])
  await expect(line(page, 'folder 1')).toHaveAttribute('aria-label', 'Every morning, folder, closed, 3 in it')
  await expect(line(page, 'folder 1')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await line(page, 'favorite 5').click()
  await expectSent(page, ['open', '/favorite/5'])
  await expect(line(page, 'favorite 5')).toHaveAttribute('aria-label', 'agent-a, the page that is open')
})

test('a new folder has a name that no other one has', async ({ page }) => {
  await openYours(page, 'favorites')
  await page.getByRole('button', { name: 'New folder' }).click()
  const name = page.getByRole('textbox', { name: 'Folder name' })
  await expect(name).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('every MORNING')
  await page.keyboard.press('Enter')
  await expect(page.getByText('You already have a folder with this name.')).toBeVisible()
  await expectSent(page)
  await name.fill(' Someday ')
  await page.keyboard.press('Enter')
  await expectSent(page, ['folder', 'Someday'])
  await expect(list(page)).toContainText('Someday')
  await expect(page.getByRole('button', { name: 'New folder' })).toBeFocused()
})

test('until the server has a new folder, its name stays in the field', async ({ page }) => {
  await openYours(page, 'favorites', { save: 'refused' })
  await page.getByRole('button', { name: 'New folder' }).click()
  await expectKeysInIt(page)
  await page.keyboard.type('Someday')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.mouse.move(5, 5)
  await page.getByRole('button', { name: 'New folder' }).click()
  await expect(page.getByRole('textbox', { name: 'Folder name' })).toHaveValue('Someday')
})

test('a line that goes in another window leaves the focus on the next one', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 2').focus()
  // No time passes until Enter, however slow the computer is.
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
  await others(page, 'drop', 2)
  await expect(line(page, 'favorite 3')).toBeFocused()
  // Nobody can have seen yet that another one stands there.
  await page.keyboard.press('Enter')
  await expectSent(page)
  await page.clock.resume()
  // A folder that is taken away leaves its favorites.
  await others(page, 'dropFolder', 1)
  await expect.poll(() => keys(page)).toContain('favorite 3')
  await expectFocusKept(page)
  await others(page, 'empty')
  await expect(page.getByText('Select the star at the top of a page to add it here.')).toBeVisible()
  await expectFocusKept(page)
})

test('a folder is renamed from the menu beside the list, and the menu goes with the folder', async ({ page }) => {
  await openYours(page, 'favorites')
  const more = page.getByRole('button', { name: 'More about Ideas for later' })
  // The button shows while the pointer is on its line.
  await line(page, 'folder 2').hover()
  await more.click()
  await page.getByRole('menuitem', { name: 'Rename folder' }).press('Enter')
  const name = list(page).getByRole('textbox')
  await expect(name).toBeFocused()
  await name.fill('Someday')
  await name.press('Enter')
  await expectSent(page, ['rename', 2, 'Someday'])
  await expect(line(page, 'folder 2')).toBeFocused()
  await line(page, 'folder 2').hover()
  await page.getByRole('button', { name: 'More about Someday' }).click()
  await expect(page.getByRole('menu', { name: 'Someday' })).toBeVisible()
  await others(page, 'dropFolder', 2)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expectFocusKept(page)
})

test('the star and ⌥F put a page here', async ({ page }) => {
  await openYours(page, 'favorites')
  const star = page.getByRole('button', { name: 'Remove from Favorites', exact: true })
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await star.click()
  await expect(page.getByRole('button', { name: 'Add to Favorites', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Alt+KeyF')
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await expectSent(page, ['star', false], ['star', true])
})

test('who is on shift is one line of faces, and a press shows all', async ({ page }) => {
  await openYours(page, 'favorites')
  await page.getByRole('button', { name: /^On shift now ?: 5, show all/ }).click()
  await expect(page.getByRole('list', { name: 'Agents on shift' }).getByRole('link')).toHaveCount(5)
  await expectNoBarriers(page, '.pop')
})

test('while the server is away, everything can be opened and nothing can be moved', async ({ page }) => {
  await openYours(page, 'favorites', { off: '1' })
  await expect(page.getByRole('button', { name: 'Move How claims work' })).toHaveCount(0)
  await drag(page, line(page, 'favorite 3'), line(page, 'folder 2'))
  await page.mouse.up()
  await page.keyboard.press('Alt+KeyF')
  await page.mouse.move(5, 5)
  await line(page, 'favorite 3').click()
  await expectSent(page, ['open', '/favorite/3'])
})

for (const look of inLooks([{ mode: 'light' }, { mode: 'dark' }, { mode: 'light', icons: 'stamp', theme: 'madder' }] as Record<string, string>[])) {
  test(`it can be read: ${Object.values(look).join(', ')}`, async ({ page }) => {
    await openYours(page, 'favorites', { open: '1', theme: 'fleece', ...look })
    await expect(list(page)).toBeVisible()
    await expectNoBarriers(page)
  })
}

const place = (page: Page) => page.evaluate(() => document.activeElement?.closest('[data-key]')?.getAttribute('data-key'))

test('a favorite is dragged out of its folder', async ({ page }) => {
  await openYours(page, 'favorites')
  await drag(page, line(page, 'favorite 2'), line(page, 'folder 1'), 0.08)
  await letGoAt(page, aboveAll(page))
  await expectSent(page, ['move', { what: { favorite: 2 }, into: null, before: { folder: 1 } }])
  await expect.poll(() => keys(page)).toEqual(['favorite 2', 'folder 1', 'favorite 1', 'favorite 3', 'folder 2'])
})

test('and taken out of it with the keys', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 1').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Move Needs me today' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.favorite-between[data-drop-target]')).toHaveCount(1)
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expectSent(page, ['move', { what: { favorite: 1 }, into: null, before: { folder: 1 } }])
  await expect.poll(() => place(page)).toBe('favorite 1')
})

for (const [what, key, name] of [['a folder', 'folder 1', 'Every morning'], ['a favorite', 'favorite 2', 'Bring issues over from the old tracker']] as const) {
  test(`below an open last folder there is an end, and ${what} is dragged there`, async ({ page }) => {
    await openYours(page, 'favorites', { open: '1' })
    // The sidebar scrolls. Keep both the grip and the space below the last row in view.
    await list(page).evaluate((grid) => { grid.scrollIntoView({ block: 'center' }) })
    await expect(list(page)).toBeInViewport({ ratio: 1 })
    const [from, end] = [await line(page, key).boundingBox(), await line(page, 'favorite 7').boundingBox()]
    if (!from || !end) throw new Error('It is not on the page.')
    await page.mouse.move(from.x + 90, from.y + 15)
    await page.mouse.down()
    await page.mouse.move(from.x + 96, from.y + 21, { steps: 3 })
    await page.mouse.move(end.x + 90, end.y + end.height + 9, { steps: 8 })
    await page.mouse.move(end.x + 92, end.y + end.height + 9)
    await expect(list(page)).toHaveAttribute('data-drop-target', 'true')
    await page.mouse.up()
    await expectSent(page, ['move', { what: key.startsWith('folder') ? { folder: 1 } : { favorite: 2 }, into: null, before: null }])
    const [first] = (await keys(page)).slice(key.startsWith('folder') ? -4 : -1)
    expect(first).toBe(key)
    await expect(heard(page)).toHaveText(`${name} was moved`)
  })

  test(`${what} goes to that end with the keys, too`, async ({ page }) => {
    await openYours(page, 'favorites', { open: '1' })
    await line(page, key).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('button', { name: `Move ${name}` })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('.favorite-between[data-drop-target], .favorites-list[data-drop-target], .favorite[data-drop-target]')).toHaveCount(1)
    for (let i = 0; i < 20 && (await list(page).getAttribute('data-drop-target')) === null; i++) await page.keyboard.press('ArrowDown')
    await expect(list(page)).toHaveAttribute('data-drop-target', 'true')
    await page.keyboard.press('Enter')
    await expectSent(page, ['move', { what: key.startsWith('folder') ? { folder: 1 } : { favorite: 2 }, into: null, before: null }])
    await expect.poll(() => place(page)).toBe(key)
  })
}

test('the first press after a drag counts', async ({ page }) => {
  await openYours(page, 'favorites')
  await drag(page, line(page, 'favorite 3'), line(page, 'folder 2'))
  await letGoAt(page, intoLater(page))
  await expect.poll(() => keys(page)).toEqual(['folder 1', 'favorite 1', 'favorite 2', 'folder 2'])
  await page.getByRole('button', { name: 'New folder' }).click()
  await expect(page.getByRole('textbox', { name: 'Folder name' })).toBeFocused()
})

test('a line that goes while the keys hold it leaves the keys free', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 3').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Move How claims work' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.favorite-between[data-drop-target]')).toHaveCount(1)
  await others(page, 'drop', 3)
  await expect(line(page, 'favorite 3')).toHaveCount(0)
  await expect(page.locator('[data-drop-target]')).toHaveCount(0)
  await expectFocusKept(page)
  // Another line has the focus now, so the keys rest for a moment.
  await page.waitForTimeout(450)
  await page.keyboard.press('Alt+KeyF')
  await expectSent(page, ['star', false])
})

test('a new folder that is on its way isn’t made twice', async ({ page }) => {
  await openYours(page, 'favorites', { save: 'saving' })
  await page.getByRole('button', { name: 'New folder' }).click()
  await expectKeysInIt(page)
  await page.keyboard.type('Someday')
  await page.keyboard.press('Enter')
  await expectSent(page, ['folder', 'Someday'])
  // It stays open until the server has it, and the name in it.
  const name = page.getByRole('textbox', { name: 'Folder name' })
  await expect(name).toHaveValue('Someday')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.mouse.move(5, 5)
  await page.getByRole('button', { name: 'New folder' }).click()
  await expect(name).toHaveValue('Someday')
  await expectKeysInIt(page)
  await page.keyboard.press('Enter')
  await expectSent(page, ['folder', 'Someday'])
  await others(page, 'folderLands')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(list(page)).toContainText('Someday')
})

test('a no to a new folder is said, and its name stays', async ({ page }) => {
  await openYours(page, 'favorites', { save: 'refused' })
  await page.getByRole('button', { name: 'New folder' }).click()
  await expectKeysInIt(page)
  await page.keyboard.type('Someday')
  await page.keyboard.press('Enter')
  await expect(page.locator('.pop')).toContainText('Not saved. The disk of this Mac is full.')
  await expect(page.getByRole('textbox', { name: 'Folder name' })).toHaveValue('Someday')
  await expectNoBarriers(page, '.pop')
})

test('no folder is made from a window that is open when the server goes away', async ({ page }) => {
  await openYours(page, 'favorites')
  await page.getByRole('button', { name: 'New folder' }).click()
  await expectKeysInIt(page)
  await page.keyboard.type('Some')
  await others(page, 'away', true)
  const name = page.getByRole('textbox', { name: 'Folder name' })
  await name.pressSequentially('day')
  await name.press('Enter')
  await expect(name).toHaveValue('Someday')
  await expectSent(page)
})

test('when the last agent leaves, the focus isn’t lost with the line', async ({ page }) => {
  await openYours(page, 'favorites')
  const button = page.getByRole('button', { name: /^On shift now/ })
  await button.focus()
  await others(page, 'leave')
  await expect(button).toHaveCount(0)
  await expectFocusKept(page)
})

test('the list stays when the server goes away and comes back, and can be moved again', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 3').focus()
  await others(page, 'away', true)
  await expect(page.getByRole('button', { name: 'Move How claims work' })).toHaveCount(0)
  await expect(line(page, 'favorite 3')).toBeFocused()
  await others(page, 'away', false)
  await drag(page, line(page, 'favorite 3'), line(page, 'folder 2'))
  await letGoAt(page, intoLater(page))
  await expectSent(page, ['move', { what: { favorite: 3 }, into: 2, before: null }])
})

test('what is held when the server goes away isn’t moved', async ({ page }) => {
  await openYours(page, 'favorites')
  await line(page, 'favorite 3').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.locator('.favorite-between[data-drop-target]')).toHaveCount(1)
  await page.keyboard.press('Home')
  await others(page, 'away', true)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-drop-target]')).toHaveCount(0)
  await expectFocusKept(page)
  await page.keyboard.press('Alt+KeyF')
  await expectSent(page)
})

test('the name of a folder that nobody made is named when the sidebar goes', async ({ page }) => {
  await openYours(page, 'favorites')
  await page.getByRole('button', { name: 'New folder' }).click()
  await page.getByRole('textbox', { name: 'Folder name' }).fill('Someday')
  await page.keyboard.press('Escape')
  // Preferences have a sidebar of their own.
  await others(page, 'preferences')
  await expect(page.getByRole('status').filter({ hasText: '“Someday” wasn’t saved' })).toContainText('You left before the folder was created.')
  await expectSent(page)
})
