import type { Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { expect, expectWellMade, looks, test } from './nonlinear.ts'
import { expectNothingCutOff } from './well-made.ts'

const sign = (page: Page) => page.getByRole('button', { name: 'Open guide for this screen' })
const panel = (page: Page) => page.getByRole('complementary', { name: 'Guide' })
const search = (page: Page) => panel(page).getByLabel('Search the guide')
const lead = (page: Page, detail: string) =>
  page.evaluate((path) => window.dispatchEvent(new CustomEvent('nonlinear:go', { detail: path })), detail)
/** What a Mac web view actually sends for ⌘? (`⇧⌘/`). Returns whether the page prevented it. */
const pressGuide = (page: Page, { repeat = false }: { repeat?: boolean } = {}) =>
  page.evaluate((isRepeat) => {
    const event = new KeyboardEvent('keydown', { key: '/', code: 'Slash', metaKey: true, shiftKey: true, repeat: isRepeat, bubbles: true, cancelable: true })
    return !(document.activeElement ?? window).dispatchEvent(event)
  }, repeat)
/** The app's Help menu event. Returns whether the page took it (`preventDefault`). */
const helpMenu = (page: Page, detail: { open: true } | null = null) =>
  page.evaluate((given) => !window.dispatchEvent(new CustomEvent('nonlinear:guide', { cancelable: true, detail: given })), detail)

test('only a press opens the guide, which follows the screen until another article is chosen', async ({ openWindow }) => {
  const page = await openWindow({ path: '/trash' })
  const guide = panel(page)
  await expect(sign(page)).toBeVisible()
  await expect(search(page)).toHaveCount(0)
  for (let turn = 0; turn < 4; turn++) {
    const path = turn % 2 ? '/trash' : '/preferences'
    await lead(page, path)
    await expect.poll(() => new URL(page.url()).pathname).toBe(path)
    await expect(guide).toHaveCount(0)
  }
  await sign(page).press('Enter')
  await expect(guide.getByRole('heading', { name: 'Trash', exact: true })).toBeFocused()
  await expect(guide).toMatchAriaSnapshot(`
    - complementary "Guide":
      - button "All articles"
      - button "Close guide"
  `)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Preferences' }).click()
  await expect(guide).toContainText('no article')
  await expect(page.getByRole('main')).toBeFocused()
  await lead(page, '/trash')
  await guide.getByRole('button', { name: 'Bring something back from the trash' }).click()
  const article = guide.getByRole('heading', { name: 'Bring something back from the trash' })
  await expect(article).toBeFocused()
  await lead(page, '/preferences')
  await expect(article).toBeVisible()
  const link = guide.getByRole('link', { name: 'Trash' })
  await link.press('Enter')
  await expect(page).toHaveURL(/\/trash$/)
  await expect(link).toBeFocused()
  await guide.getByRole('button', { name: 'Back to Trash' }).press('Enter')
  await expect(guide.getByRole('heading', { name: 'Trash', exact: true })).toBeFocused()
  // It is open only where somebody opened it.
  const other = await openWindow({ path: '/trash' })
  await expect(sign(other)).toBeVisible()
  await expect(panel(other)).toHaveCount(0)
})

test('search, no matches and all articles stay in the guide, and Escape stays out of settings', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/preferences' })
  const guide = panel(page)
  await sign(page).click()
  await search(page).focus()
  await page.keyboard.type('captain')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(guide.getByRole('heading', { name: /Nothing in the guide/ })).toBeVisible()
  await guide.getByRole('button', { name: 'Try another word' }).click()
  await expect(search(page)).toBeFocused()
  await page.keyboard.type('recover')
  await expect(guide.getByRole('list', { name: 'Guide search results' })).toContainText('Bring something back')
  await guide.getByRole('button', { name: /Bring something back/ }).click()
  await guide.getByRole('link', { name: 'claim', exact: true }).click()
  await expect(guide.getByRole('heading', { name: /Claims:/ })).toBeFocused()
  await guide.getByRole('button', { name: 'All articles' }).click()
  await expect(guide.getByRole('heading', { name: 'Issues and the board' })).toBeVisible()
  await search(page).press('Escape')
  await expect(page).toHaveURL(/\/preferences$/)
  await expect(sign(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await guide.getByRole('button', { name: 'Close guide' }).press('Enter')
  await expect(sign(page)).toBeFocused()
})

test('the guide goes above a dialog without taking its focus or dismissing it', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/trash' })
  const guide = panel(page)
  await sign(page).press('Enter')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'New issue' }).click()
  const dialog = page.getByRole('dialog', { name: 'New issue' })
  const title = dialog.getByRole('textbox', { name: 'Title' })
  await expect(title).toBeFocused()
  await expect(guide).toHaveAttribute('data-react-aria-top-layer')
  // With room for both, the dialog moves aside just far enough.
  await page.setViewportSize({ width: 1200, height: 900 })
  const start = (one: typeof guide) => one.evaluate((el) => el.getBoundingClientRect().left)
  const end = await dialog.evaluate((el) => el.getBoundingClientRect().right)
  // 16 px, and the line around the dialog.
  expect(await start(guide) - end).toBe(17)
  await expect(guide).toContainText('no article')
  await search(page).fill('recover')
  await guide.getByRole('button', { name: /Bring something back/ }).click()
  await page.keyboard.press('Escape')
  await expect(guide).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Open guide for this screen' })).toBeFocused()
  await page.keyboard.press('Enter')
  await search(page).fill('captain')
  await guide.getByRole('button', { name: 'Close guide' }).click()
  await expect(title).toHaveValue('')
  await expect(dialog).toBeVisible()
  // Opened by ⌘? or the Help menu over New issue, closing restores focus and caret position.
  await title.fill('Dye the wool')
  await title.evaluate((el) => { (el as HTMLTextAreaElement).setSelectionRange(3, 3) })
  const caret = () => title.evaluate((el) => [(el as HTMLTextAreaElement).selectionStart, (el as HTMLTextAreaElement).selectionEnd])
  expect(await pressGuide(page)).toBe(true)
  await expect(guide).toBeVisible()
  expect(await pressGuide(page)).toBe(true)
  await expect(guide).toHaveCount(0)
  await expect(title).toBeFocused()
  expect(await caret()).toEqual([3, 3])
  expect(await helpMenu(page)).toBe(true)
  await expect(guide).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(guide).toHaveCount(0)
  await expect(title).toBeFocused()
  expect(await caret()).toEqual([3, 3])
  // The hand comes from elsewhere: what comes up under a pointer that rests takes no press at once.
  await page.mouse.move(5, 5)
  expect(await pressGuide(page)).toBe(true)
  await expect(guide).toBeVisible()
  await guide.getByRole('button', { name: 'Close guide' }).click()
  await expect(guide).toHaveCount(0)
  await expect(title).toBeFocused()
  expect(await caret()).toEqual([3, 3])
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  for (const [path, name] of [['/projects/new', 'Add a project'], ['/teams/new', 'Add a team']] as const) {
    await lead(page, path)
    const box = page.getByRole('dialog', { name })
    await expect(box.getByRole('button', { name: 'Open guide for this screen' })).toBeVisible()
    await box.getByRole('button', { name: 'Close', exact: true }).press('Enter')
    await expect(box).toHaveCount(0)
  }
})

test('the guide is local, also in a backup after the server goes away', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'shell', path: '/trash?copy=backup', mayComplain: true })
  await expect(sign(page)).toBeVisible()
  await nonlinear.kill()
  await expect(page.getByRole('status', { name: 'Nonlinear doesn’t answer' })).toBeVisible()
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('recover') || request.postData()?.includes('recover')) requests.push(request.method())
  })
  await sign(page).press('Enter')
  await search(page).fill('recover')
  await panel(page).getByRole('button', { name: /Bring something back/ }).click()
  await expect(panel(page).getByRole('heading', { name: 'Steps' })).toBeVisible()
  await expect(panel(page).locator('a[href="/new"], a[href$="/new"]')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('⌘? and the Help menu toggle the guide, restore focus, and stay quiet behind menus', async ({ openWindow }) => {
  const page = await openWindow({ path: '/trash' })
  const guide = panel(page)
  await expect(sign(page)).toBeVisible()
  await page.keyboard.press('?')
  const list = page.getByRole('dialog', { name: 'Shortcuts' })
  await expect(list).toBeVisible()
  await expect(list.locator('.shortcuts-line', { hasText: 'Open the guide for this screen' }).locator('kbd')).toHaveText(['⌘', '?'])
  await expect(list.getByText('Looking for how something works?')).toBeVisible()
  await expect(list.getByText('Read in Docs')).toHaveCount(0)
  await list.getByRole('button', { name: 'Open the guide' }).click()
  await expect(list).toHaveCount(0)
  await expect(guide.getByRole('heading', { name: 'Trash', exact: true })).toBeFocused()
  // ⌘? works while typing in the guide, and closes it.
  await search(page).focus()
  expect(await pressGuide(page)).toBe(true)
  await expect(guide).toHaveCount(0)
  // After ⌘? twice from a field, focus returns there so typing goes to the field, not the page.
  await lead(page, '/search')
  const find = page.getByRole('searchbox', { name: 'Search everything' })
  await expect(find).toBeFocused()
  await page.keyboard.type('wool')
  expect(await pressGuide(page)).toBe(true)
  await expect(guide).toBeVisible()
  // Held down, repeats are prevented without toggling the guide.
  expect(await pressGuide(page, { repeat: true })).toBe(true)
  await expect(guide).toBeVisible()
  // Help menu "open" (when showing a hidden window) leaves an already-open guide open.
  expect(await helpMenu(page, { open: true })).toBe(true)
  await expect(guide).toBeVisible()
  expect(await pressGuide(page)).toBe(true)
  await expect(guide).toHaveCount(0)
  await expect(find).toBeFocused()
  await page.keyboard.press('c')
  await expect(find).toHaveValue('woolc')
  await expect(page.getByRole('dialog', { name: 'New issue' })).toHaveCount(0)
  // The Help menu toggles it, and does nothing behind another menu.
  expect(await helpMenu(page)).toBe(true)
  await expect(guide).toBeVisible()
  expect(await helpMenu(page)).toBe(true)
  await expect(guide).toHaveCount(0)
  await page.getByRole('button', { name: 'Test, go to another team' }).click()
  await expect(page.getByRole('menu', { name: 'Test, go to another team' })).toBeVisible()
  expect(await helpMenu(page)).toBe(true)
  await expect(guide).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('⌘K opens the guide for this screen and lists From the guide last', async ({ openWindow }) => {
  const page = await openWindow({ path: '/trash' })
  const guide = panel(page)
  const menu = page.getByRole('dialog', { name: 'Command menu' })
  await expect(sign(page)).toBeVisible()
  await page.keyboard.press('Meta+k')
  await expect(menu).toBeVisible()
  await menu.getByRole('menuitem', { name: /Open the guide for this screen/ }).click()
  await expect(menu).toHaveCount(0)
  await expect(guide.getByRole('heading', { name: 'Trash', exact: true })).toBeFocused()
  // Choosing this screen's own article from ⌘K keeps following the screen, with no Back row.
  await page.keyboard.press('Meta+k')
  await expect(menu).toBeVisible()
  await page.keyboard.type('trash')
  const trashGroup = menu.getByRole('group').last()
  await expect(trashGroup.getByRole('presentation').first()).toHaveText('From the guide')
  await trashGroup.getByRole('menuitem', { name: /^Trash/ }).click()
  await expect(menu).toHaveCount(0)
  await expect(guide.getByRole('heading', { name: 'Trash', exact: true })).toBeFocused()
  await expect(guide.getByRole('button', { name: 'Back to Trash' })).toHaveCount(0)
  await lead(page, '/preferences')
  await expect(guide).toContainText('no article')
  await lead(page, '/trash')
  // From the guide skips body-only matches ("work" matches only Claims' search words).
  await page.keyboard.press('Meta+k')
  await expect(menu).toBeVisible()
  await page.keyboard.type('work')
  const workGroup = menu.getByRole('group').last()
  await expect(workGroup.getByRole('presentation').first()).toHaveText('From the guide')
  await expect(workGroup.getByRole('menuitem')).toHaveCount(1)
  await expect(workGroup.getByRole('menuitem')).toContainText('Claims: one agent at a time')
  // The first one takes the words away.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('.veil')).toHaveCount(0)
  await page.keyboard.press('Meta+k')
  await expect(menu).toBeVisible()
  await page.keyboard.type('recover')
  const lastGroup = menu.getByRole('group').last()
  await expect(lastGroup.getByRole('presentation').first()).toHaveText('From the guide')
  await lastGroup.getByRole('menuitem', { name: /Bring something back from the trash/ }).click()
  await expect(menu).toHaveCount(0)
  await expect(guide.getByRole('heading', { name: 'Bring something back from the trash', exact: true })).toBeFocused()
})

for (const { name, ...look } of looks) {
  test(`the guide beside the page or over it, with less motion: ${name}`, async ({ openWindow }) => {
    const page = await openWindow({ path: '/trash', ...look })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await sign(page).press('Enter')
    const guide = panel(page)
    await expect(guide).toHaveCSS('animation-name', 'none')
    await expect(guide).toHaveCSS('width', look.size === 'least' ? '372px' : '384px')
    if (look.size === 'least') {
      // The page lies under the shade there, so only the guide is looked at.
      await expectNoBarriers(page, '.guide')
      await expectNothingCutOff(page)
      // What lies there takes no keys either. The head isn't covered.
      const covered = page.locator('main [inert]')
      await expect(covered.filter({ hasText: 'trash' })).toHaveCount(1)
      await expect(page.locator('main [inert] .page-head')).toHaveCount(0)
      await page.locator('.guide-shade').click({ position: { x: 20, y: 30 } })
      await expect(guide).toHaveCount(0)
      await expect(covered).toHaveCount(0)
    } else {
      await expectWellMade(page)
      await expect(page.locator('.guide-shade')).toBeHidden()
      await guide.getByRole('button', { name: 'Bring something back from the trash' }).click()
      await expectWellMade(page)
    }
  })
}
