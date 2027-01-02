import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { WholeLook } from '../src/screens/yours/made-of.ts'
import { expectNoBarriers } from './gallery.ts'
import { expectFocusKept, expectKeysInIt, expectSent, openYours, others, sent, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE, viewport: { width: 1440, height: 1000 } })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const well = (page: Page, id: string) => page.locator(`[data-well=${id}]`)
const picker = (page: Page) => page.getByRole('group', { name: /^Pick a color for/ })
/** The picker of the color that is chosen. It hangs on that color, and comes with a press on it. */
async function openPicker(page: Page) {
  const one = picker(page)
  if (await one.count() === 0) await page.locator('[data-well][data-selected]').press('Enter')
  await expect(one).toBeVisible()
  return one
}
/** Nothing behind the picker can be pressed before it is closed. */
async function shut(page: Page) {
  if (await picker(page).count() === 0) return
  await page.keyboard.press('Escape')
  await expect(picker(page)).toHaveCount(0)
}
/** The fonts of the areas stand under "More options". */
async function openFonts(page: Page) {
  const more = button(page, /^More options/)
  if (await more.getAttribute('aria-expanded') !== 'true') await more.press('Enter')
}
/** What the window wears for a color. */
const wears = (page: Page, color: string) => page.evaluate((color) => getComputedStyle(document.documentElement).getPropertyValue(`--${color}`).trim().toLowerCase(), color)
const looks = async (page: Page) => (await sent(page)).filter(([what]) => what === 'look').map(([, look]) => look as WholeLook)
const lastOwn = async (page: Page) => Object.values((await looks(page)).at(-1)?.own ?? {})[0]
const saves = async (page: Page) => (await sent(page)).filter(([what]) => what === 'save').length
const readable = (page: Page) => page.locator('.looks-readable')

test('a color is typed as a number, and the window wears it at once', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const field = (await openPicker(page)).getByRole('textbox', { name: 'Hex color' })
  await field.fill('#744BBB')
  await page.keyboard.press('Enter')
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
  await expect.poll(() => lastOwn(page)).toEqual({ light: { acc: '#744bbb' }, dark: {} })
  await expect(button(page, 'Fleece, changed, your look')).toBeVisible()
  // What is no color changes nothing.
  await field.fill('violet')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue(/#744bbb/i)
  expect(await looks(page)).toHaveLength(1)
})

test('with the keys: each step is worn, and it is sent once the hand rests', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
  await well(page, 'prog').focus()
  await page.keyboard.press('Enter')
  const before = await wears(page, 'prog')
  await (await openPicker(page)).getByRole('slider', { name: /^Color/ }).focus()
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'prog')).not.toBe(before)
  const now = await wears(page, 'prog')
  // Not before the hand has rested for half a second.
  await page.clock.runFor(400)
  expect(await looks(page)).toEqual([])
  await page.clock.runFor(600)
  await expect.poll(async () => (await lastOwn(page))?.light.prog).toBe(now)
  expect(await looks(page)).toHaveLength(1)
})

test('with the pointer in the area: many steps, and one that is sent', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
  const box = await (await openPicker(page)).locator('.looks-area').boundingBox()
  if (!box) throw new Error('There is no area.')
  await page.mouse.move(box.x + 40, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 160, box.y + 60, { steps: 10 })
  await page.mouse.up()
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  expect(await looks(page)).toEqual([])
  await page.clock.runFor(1_000)
  await expect.poll(async () => (await lastOwn(page))?.light.acc).toBe(await wears(page, 'acc'))
  expect(await looks(page)).toHaveLength(1)
})

test('whoever leaves the page before the color was sent keeps it', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
  await (await openPicker(page)).getByRole('slider', { name: /^Color/ }).focus()
  // Held down: the key that ends it doesn't come.
  await page.keyboard.down('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  const now = await wears(page, 'acc')
  expect(await looks(page)).toEqual([])
  await shut(page)
  await others(page, 'leave')
  await expect(page.getByText('Another page')).toBeVisible()
  await expect.poll(async () => (await lastOwn(page))?.light.acc).toBe(now)
})

test('what can’t be read is said, mended, and brought back', async ({ page }) => {
  await openYours(page, 'look', { look: 'faint' })
  await expect(readable(page)).toContainText('3 colors have low contrastThey are too pale on the sidebar and on the page.')
  await expect(well(page, 'acc').getByRole('img', { name: 'Hard to read' })).toBeVisible()
  await expect((await openPicker(page))).toContainText(/Too pale for words: \d\.\d to 1/)
  const before = await wears(page, 'acc')
  await shut(page)
  await button(page, 'Improve contrast').focus()
  await page.keyboard.press('Enter')
  await expect(readable(page)).toContainText('All colors now have enough contrast. Accent, In progress and Done are a little darker, and still violet, gold and green.')
  await expect(readable(page)).toBeFocused()
  await expectNoBarriers(page)
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe(before)
  await expect(readable(page)).toContainText('3 colors have low contrast')
})

test('"Keep them" keeps them, and the note gets small', async ({ page }) => {
  await openYours(page, 'look', { look: 'faint' })
  await button(page, 'Keep them').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(readable(page)).toContainText('3 colors have low contrast.')
  expect(await looks(page)).toEqual([])
  await button(page, 'Improve contrast').click()
  await expect(readable(page)).toContainText('All colors now have enough contrast.')
})

for (const [what, light] of Object.entries({
  'all the same gray': { panel: '#808080', side: '#808080', ink: '#808080', acc: '#808080' },
  'white on white': { panel: '#ffffff', side: '#ffffff', ink: '#ffffff', acc: '#ffffff' },
  'a white page beside a black sidebar': { panel: '#ffffff', side: '#000000' },
})) {
  test(`the note can be read whatever somebody picked: ${what}`, async ({ page }) => {
    await openYours(page, 'look', { theme: 'fleece' })
    await others(page, 'look', { own: { fleece: { light, dark: {} } } })
    await expect(button(page, 'Improve contrast')).toBeVisible()
    await page.locator('.looks-pairs').scrollIntoViewIfNeeded()
    // How a color looks now is shown, and that is hard to read. Its words stand beside it once more.
    const { passes, violations } = await new AxeBuilder({ page }).include('.looks-readable').exclude('[data-faint]').analyze()
    expect(violations.flatMap(({ nodes }) => nodes.map(({ html }) => html))).toEqual([])
    expect(passes.find(({ id }) => id === 'color-contrast')?.nodes.length).toBeGreaterThan(4)
    await button(page, 'Improve contrast').click()
    await expect(readable(page)).toContainText('All colors now have enough contrast.')
    await expectNoBarriers(page)
  })
}

test('the dark side is changed while the window stays light', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await page.getByRole('radio', { name: 'Dark mode' }).click()
  await expect(page.getByText('Editing Rainy Sunday in dark mode. Your window stays in light mode.')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
  await button(page, 'Preview in dark mode').press('Enter')
  const preview = page.getByRole('img', { name: 'Preview in dark mode' }).locator('.wears')
  await expect(preview).toHaveAttribute('data-theme', 'fleece-dark')
  await expect(preview).toHaveCSS('background-color', 'rgb(31, 26, 53)')
  await expect(preview).toHaveCSS('color', 'rgb(242, 238, 255)')
  const side = await wears(page, 'panel')
  await page.keyboard.press('Escape')
  await well(page, 'panel').click()
  await (await openPicker(page)).getByRole('textbox').fill('#101010')
  await page.keyboard.press('Enter')
  await shut(page)
  expect(await wears(page, 'panel')).toBe(side)
  await expect(button(page, 'Rainy Sunday, changed, your look')).toBeVisible()
  await expectNoBarriers(page)
  await page.setViewportSize({ width: 960, height: 640 })
  const show = button(page, 'Preview in dark mode')
  await show.press('Enter')
  await expect(preview).toHaveCSS('background-color', 'rgb(16, 16, 16)')
  expect(await wears(page, 'panel')).toBe(side)
  await page.keyboard.press('Escape')
  await expect(show).toBeFocused()
})

test('another theme and back keeps the own colors, and "Reset to theme" takes them off', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await page.getByRole('radio', { name: 'Indigo' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
  await page.getByText('Fleece', { exact: true }).click()
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
  await button(page, 'Reset to theme').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#2e4a86')
  await expect.poll(() => lastOwn(page)).toMatchObject({ light: {} })
})

test('a look is saved with both sides, and has its name at once', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await (await openPicker(page)).getByRole('textbox').fill('#744bbb')
  await page.keyboard.press('Enter')
  await shut(page)
  await button(page, 'Save this look…').click()
  await page.getByRole('textbox', { name: 'Look name' }).fill('night SHIFT')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A look with this name already exists.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Look name' }).fill('Violet')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Violet, your look')).toBeVisible()
  const [, name, look] = (await sent(page)).find(([what]) => what === 'save') as [string, string, WholeLook]
  expect(name).toBe('Violet')
  expect(look.own['fleece']?.light).toEqual({ acc: '#744bbb' })
  expect(look.own['fleece']?.dark.acc).toMatch(/^#[0-9a-f]{6}$/)
  await expect(page.getByRole('radio', { name: 'Yours: Violet' })).toBeChecked()
})

test('while a look is on its way, its name stays in the field', async ({ page }) => {
  await openYours(page, 'look', { save: 'saving' })
  await button(page, 'Save this look…').click()
  await expectKeysInIt(page)
  await page.keyboard.type('Violet')
  await page.keyboard.press('Enter')
  await expect.poll(() => saves(page)).toBe(1)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('textbox', { name: 'Look name' })).toHaveValue('Violet')
  // Whatever Enter sent would be there before this is.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await saves(page)).toBe(1)
})

test('the saved looks: put on, another name, the trash, and back', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Rainy Sunday, your look').click()
  const list = page.getByRole('dialog', { name: 'Your saved looks' })
  await expect(list.getByRole('listitem')).toHaveText([/Rainy SundayCustom colors/, /Paper and inkLiterata for docs, compact rows/, /Night shiftYarn icons/])
  await expectNoBarriers(page, '.pop')

  await button(page, 'More about Night shift').click()
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  await expect(page.getByText('Night shift is in Trash.')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(list.locator('[data-key="2"]')).toBeFocused()
  await button(page, 'Undo').click()
  await expect(list.getByRole('listitem')).toHaveCount(3)

  await button(page, 'More about Paper and ink').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const field = page.getByRole('textbox', { name: 'New name for Paper and ink' })
  await expect(field).toBeFocused()
  await field.fill('Ink on paper')
  await page.keyboard.press('Enter')
  await expect(list.locator('[data-key="2"]')).toContainText('Ink on paper')
  await expect(list.locator('[data-key="2"]')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'black-sheep-light')
  await expect(button(page, 'Ink on paper, your look')).toBeVisible()
  expect((await sent(page)).map(([what, id]) => [what, typeof id === 'number' ? id : null])).toEqual([['trash', 3], ['undo', 3], ['name', 2], ['look', null]])
})

test('colors that nobody saved aren’t lost when a saved look is put on', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await (await openPicker(page)).getByRole('textbox').fill('#0a7a3c')
  await page.keyboard.press('Enter')
  await shut(page)
  await page.getByText('Rainy Sunday', { exact: true }).click()
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
  await expect(page.getByText('Your colors for Fleece weren’t saved as a look.')).toBeVisible()
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
})

test('a look that another window chose shows here, and a no brings back what was there', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece', save: 'saving' })
  await page.getByText('Madder', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'madder-light')
  await others(page, 'fail')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
  await expect(page.getByText('The last change wasn’t saved')).toBeVisible()
  await others(page, 'look', { theme: 'indigo' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
})

test('each part gets its font, and the window wears it', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const family = (job: string) => page.locator(`[data-job=${job}]`).evaluate((one) => getComputedStyle(one).fontFamily)
  const usual = await family('list')
  await button(page, 'Font for docs and messages: Use app font').focus()
  await page.keyboard.press('Enter')
  const list = page.getByRole('listbox', { name: 'Font for docs and messages' })
  await expect(list.getByRole('option', { name: 'Use app font' })).toBeFocused()
  await list.getByRole('option', { name: 'Literata' }).click()
  await expect(button(page, 'Font for docs and messages: Literata')).toBeVisible()
  await expect.poll(() => family('docs')).toContain('Literata')
  expect(await family('list')).toBe(usual)
  await expect.poll(async () => (await looks(page)).at(-1)?.fonts).toEqual({ docs: { built: 'literata' } })
  await page.keyboard.press('Escape')
  await expect(button(page, 'Font for docs and messages: Literata')).toBeFocused()

  await button(page, /^Font for code and files/).click()
  await page.getByRole('option', { name: 'Atkinson Hyperlegible Mono' }).click()
  await expect.poll(() => family('code')).toContain('Atkinson Hyperlegible Mono')
  await button(page, /^Font for the whole app/).click()
  await page.getByRole('option', { name: 'Inter' }).click()
  await expect.poll(() => family('list')).toContain('Inter')
  expect(await family('docs')).toContain('Literata')
  await button(page, 'Use one font everywhere').click()
  await expect.poll(async () => (await looks(page)).at(-1)?.fonts).toEqual({ app: { built: 'inter' } })
  await expect.poll(() => family('docs')).toContain('Inter')
})

test('a font of one’s own is added and used, and when it goes the usual one is back', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const choose = page.waitForEvent('filechooser')
  await button(page, 'Add a font file…').click()
  await (await choose).setFiles({ name: 'Grandma.ttf', mimeType: 'font/ttf', buffer: readFileSync('fonts/lexend/Lexend.ttf') })
  await button(page, /^Font for the whole app/).click()
  const own = page.getByRole('option', { name: 'Grandma' })
  await expect(own).toContainText('yours')
  await own.click()
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('own-20')
  await others(page, 'dropFont', 20)
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Atkinson Hyperlegible Next')
  await expect(button(page, 'Font for the whole app: Atkinson Hyperlegible Next')).toBeVisible()
})

test('a file that is no font for this says why, and nothing is sent', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const choose = page.waitForEvent('filechooser')
  await button(page, 'Add a font file…').click()
  await (await choose).setFiles({ name: 'Handwriting.woff2', mimeType: 'font/woff2', buffer: readFileSync('fonts/literata/Literata.woff2') })
  await expect(page.getByRole('alert')).toContainText('Handwriting.woff2 can’t be usedThis is a web font.')
  await expect(page.getByText('Only add fonts you have permission to use. Nothing has changed.')).toBeVisible()
  await expectNoBarriers(page)
  await expectSent(page)
  const again = page.waitForEvent('filechooser')
  await button(page, 'Choose another file…').click()
  await (await again).setFiles({ name: 'Grandma.ttf', mimeType: 'font/ttf', buffer: readFileSync('fonts/lexend/Lexend.ttf') })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await button(page, /^Font for the whole app/).click()
  await expect(page.getByRole('option', { name: 'Grandma' })).toBeVisible()
  await expectFocusKept(page)
})

test('icons and rows', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await expectNoBarriers(page)
  await page.getByRole('radio', { name: /^Stamp/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('radio', { name: 'Compact' }).click()
  await expect.poll(async () => (await looks(page)).map(({ icons, rows }) => [icons, rows])).toEqual([['stamp', 'roomy'], ['stamp', 'compact']])
})

test('nothing is changed while the server is away, and all of it can be looked at', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy', off: '1' })
  await page.getByText('Indigo', { exact: true }).click({ force: true })
  await button(page, 'Save this look…').click({ force: true })
  await page.getByRole('radio', { name: 'Dark mode' }).click()
  await openFonts(page)
  await button(page, /^Font for headings/).click({ force: true })
  await expect(page.locator('.pop')).toHaveCount(0)
  await expectSent(page)
})

const STILL = new Date('2026-12-16T15:00:00+01:00')
const color = async (page: Page) => (await openPicker(page)).getByRole('slider', { name: /^Color/ })
const lastLook = async (page: Page) => (await looks(page)).at(-1)

test('what another window chooses while a color is moved comes in at once, and each theme gets the color that was picked for it', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(STILL)
  await (await color(page)).focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  const mine = await wears(page, 'acc')
  await others(page, 'look', { theme: 'indigo', icons: 'yarn', rows: 'compact' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
  await expect.poll(() => wears(page, 'acc')).not.toBe(mine)
  const its = await wears(page, 'acc')
  expect(await looks(page)).toEqual([])
  // The hand is still on it. From here on it picks for the other theme, and the one before is done.
  await expect((await color(page))).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe(its)
  const now = await wears(page, 'acc')
  const fleece = { light: { acc: mine }, dark: {} }
  await expect.poll(() => lastLook(page)).toMatchObject({ theme: 'indigo', icons: 'yarn', rows: 'compact', own: { fleece } })
  await page.clock.runFor(1_000)
  await expect.poll(() => lastLook(page)).toMatchObject({ theme: 'indigo', icons: 'yarn', rows: 'compact', own: { fleece, indigo: { light: { acc: now }, dark: {} } } })
  expect(await looks(page)).toHaveLength(2)
})

test('two colors that are moved one right after the other are both kept', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(STILL)
  await (await color(page)).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  const accent = await wears(page, 'acc')
  await shut(page)
  await well(page, 'prog').focus()
  await page.keyboard.press('Enter')
  const before = await wears(page, 'prog')
  await (await color(page)).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'prog')).not.toBe(before)
  const gold = await wears(page, 'prog')
  await page.clock.runFor(1_000)
  await expect.poll(async () => (await lastOwn(page))?.light).toEqual({ acc: accent, prog: gold })
})

test('a color that is moved goes on top of a change that is still on its way', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece', save: 'saving' })
  await page.getByText('Madder', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'madder-light')
  const before = await wears(page, 'acc')
  await (await color(page)).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe(before)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'madder-light')
  await expect.poll(async () => (await looks(page)).length).toBe(2)
  expect(await lastLook(page)).toMatchObject({ theme: 'madder', own: { madder: { light: { acc: await wears(page, 'acc') } } } })
})

const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text })

test('"Reset to theme" gives the focus to the color, says what it did, and can be undone', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await well(page, 'done').click()
  await shut(page)
  await button(page, 'Reset to theme').focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => wears(page, 'acc')).toBe('#2e4a86')
  await expect(well(page, 'done')).toBeFocused()
  await expect(said(page, 'Restored the default colors for Fleece')).toContainText('Your custom light colors are off.')
  // Another window goes on meanwhile. Undo brings back the colors, and nothing else.
  await others(page, 'look', { icons: 'stamp' })
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
  await expect.poll(() => lastLook(page)).toMatchObject({ icons: 'stamp', own: { fleece: { light: { acc: '#744bbb' }, dark: { acc: '#ac95ef' } } } })
})

test('"Use one font everywhere" the same, and what comes after it goes into the same message', async ({ page }) => {
  await openYours(page, 'look', { look: 'fonts' })
  await openFonts(page)
  const before = (await page.locator('[data-job=head]').evaluate((one) => getComputedStyle(one).fontFamily))
  await button(page, 'Use one font everywhere').focus()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await lastLook(page))?.fonts).toEqual({})
  await expect(button(page, 'Font for the whole app: Atkinson Hyperlegible Next')).toBeFocused()
  await expect(said(page, 'One font now applies everywhere')).toContainText('4 areas had their own fonts.')
  await (await openPicker(page)).getByRole('textbox').fill('#0a7a3c')
  await page.keyboard.press('Enter')
  await shut(page)
  await button(page, 'Reset to theme').click()
  await expect(button(page, 'Undo')).toHaveCount(1)
  await expect(said(page, 'Restored the default colors for Fleece')).toContainText('Undo brings back what was before that, too.')
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
  await openFonts(page)
  await expect.poll(() => page.locator('[data-job=head]').evaluate((one) => getComputedStyle(one).fontFamily)).toBe(before)
})

test('"Keep them" and "Undo" stay', async ({ page }) => {
  await openYours(page, 'look', { look: 'faint' })
  await button(page, 'Keep them').click()
  await expect(readable(page)).toContainText('3 colors have low contrast.')
  await expect(page.getByRole('alert')).toHaveCount(0)
  const before = await wears(page, 'acc')
  await button(page, 'Improve contrast').click()
  await expect(readable(page)).toContainText('All colors now have enough contrast.')
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe(before)
})

test('a look can’t be called like a theme, and somebody else’s new name isn’t written over unseen', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Save this look…').click()
  await page.getByRole('textbox', { name: 'Look name' }).fill('fleece')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A look with this name already exists.')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'Rainy Sunday, your look').click()
  await button(page, 'More about Rainy Sunday').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const field = page.getByRole('textbox', { name: /^New name for/ })
  await field.fill('Indigo')
  await page.keyboard.press('Enter')
  await expect(page.getByText('This name is already in use.')).toBeVisible()
  await field.fill('Violet')
  await others(page, 'nameLook', 1, 'Sunday')
  await expect(page.getByText('The name changed while you were editing. It’s now “Sunday”.')).toBeVisible()
  await page.keyboard.press('Enter')
  await expectSent(page, ['name', 1, 'Violet', 'Sunday'])
})

test('a name that another look has is refused once', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Rainy Sunday, your look').click()
  await button(page, 'More about Night shift').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByRole('textbox', { name: 'New name for Night shift' }).fill('Madder')
  await page.getByRole('heading', { name: 'Your saved looks' }).click()
  await expect(page.getByText('“Night shift” wasn’t renamed')).toBeVisible()
  await expect(page.getByRole('textbox', { name: /^New name/ })).toHaveCount(0)
  await expect(page.locator('.toast')).toHaveCount(1)
  await expectSent(page)
})

test('a look whose font is gone says so in the list, and the page shows the usual one', async ({ page }) => {
  await openYours(page, 'look', { part: 'fonts', own: '1' })
  await openFonts(page)
  await button(page, /^Font for the whole app/).click()
  await page.getByRole('option', { name: 'By hand' }).click()
  await button(page, 'Save this look…').click()
  await expectKeysInIt(page)
  await page.keyboard.type('Letters')
  await page.keyboard.press('Enter')
  await button(page, 'Letters, your look').click()
  const line = page.getByRole('dialog', { name: 'Your saved looks' }).getByRole('listitem').filter({ hasText: 'Letters' })
  await expect(line).toContainText('By hand everywhere')
  await others(page, 'dropFont', 12)
  await expect(line).toContainText('A font that is gone')
  await expect(button(page, 'Font for the whole app: Atkinson Hyperlegible Next')).toHaveCount(1)
})

for (const { width, height } of [{ width: 1440, height: 900 }, { width: 960, height: 640 }]) {
  test(`a very long name of a look ends with “…”, and the list has all of it: ${String(width)}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openYours(page, 'look', { look: 'rainy' })
    const long = 'Rain on a Sunday with wool and tea '.repeat(6).trim()
    await others(page, 'nameLook', 1, long)
    const opener = button(page, `${long}, your look`)
    await expect(opener).toBeVisible()
    const bar = page.locator('.page-head')
    expect(await bar.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0)
    for (const one of [opener, ...(width > 1000 ? [button(page, 'Save this look…')] : [])]) {
      const box = await one.boundingBox()
      expect((box?.x ?? Infinity) + (box?.width ?? 0)).toBeLessThanOrEqual(width)
    }
    // All in one row, and cut on purpose: then it has a small label with all of it.
    expect((await opener.boundingBox())?.height).toBeLessThan(40)
    await opener.locator('.title').hover()
    await expect(opener.locator('.title')).toHaveAttribute('title', long)
    await opener.click()
    await expect(page.getByRole('dialog', { name: 'Your saved looks' }).getByText(long)).toBeVisible()
    expect(await page.locator('.pop').evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0)
  })
}

const ttf = readFileSync('fonts/lexend/Lexend.ttf')
const woff = readFileSync('fonts/literata/Literata.woff2')
/** Lets files go over the box, as the Mac does it. */
async function dropFiles(page: Page, files: { name: string; bytes: Buffer }[]) {
  const data = await page.evaluateHandle((files) => {
    const all = new DataTransfer()
    for (const { name, bytes } of files) all.items.add(new File([Uint8Array.from(atob(bytes), (one) => one.charCodeAt(0))], name))
    return all
  }, files.map(({ name, bytes }) => ({ name, bytes: bytes.toString('base64') })))
  const box = page.locator('.looks-drop')
  for (const type of ['dragenter', 'dragover', 'drop']) await box.dispatchEvent(type, { dataTransfer: data })
}

test('a font file is dropped', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  await dropFiles(page, [{ name: 'Grandma.ttf', bytes: ttf }])
  await expectSent(page, ['font', 'Grandma.ttf'])
  await button(page, /^Font for the whole app/).click()
  await expect(page.getByRole('option', { name: 'Grandma' })).toBeVisible()
})

test('several at once: the good ones go out together, and the others are named', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  await dropFiles(page, [{ name: 'A-Regular.ttf', bytes: ttf }, { name: 'A-Web.woff2', bytes: woff }, { name: 'A-Bold.ttf', bytes: ttf }, { name: 'A-Empty.ttf', bytes: Buffer.alloc(0) }])
  await expectSent(page, ['font', 'A-Regular.ttf', 'A-Bold.ttf'])
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('A-Web.woff2 can’t be usedThis is a web font.')
  await expect(alert).toContainText('A-Empty.ttf can’t be usedThis file is empty.')
  await expect(alert).not.toContainText('A-Bold')
  await expect(page.getByText('Nothing has changed.')).toHaveCount(0)
  await expectNoBarriers(page)

  const choose = page.waitForEvent('filechooser')
  await button(page, 'Choose other files…').click()
  const chooser = await choose
  expect(chooser.isMultiple()).toBe(true)
  await chooser.setFiles(['B-Regular.ttf', 'B-Italic.ttf'].map((name) => ({ name, mimeType: 'font/ttf', buffer: ttf })))
  await expectSent(page, ['font', 'A-Regular.ttf', 'A-Bold.ttf'], ['font', 'B-Regular.ttf', 'B-Italic.ttf'])
  await expect(alert).toHaveCount(0)
})

test('headings, the sidebar, lists and buttons each get a font of their own, and nothing else changes', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const all = ['head', 'side', 'list', 'docs', 'button', 'code']
  const families = () => page.evaluate((all) => all.map((job) => getComputedStyle(document.querySelector(`[data-job=${job}]`) as Element).fontFamily), all)
  for (const [job, name] of [['head', 'headings'], ['side', 'the sidebar and menus'], ['list', 'issue lists and cards'], ['button', 'buttons']] as const) {
    const before = await families()
    await button(page, `Font for ${name}: Use app font`).click()
    await page.getByRole('listbox', { name: `Font for ${name}` }).getByRole('option', { name: 'Literata' }).click()
    await expect.poll(async () => (await families())[all.indexOf(job)]).toContain('Literata')
    expect((await families()).filter((one, i) => one !== before[i])).toHaveLength(1)
    expect(await page.evaluate((job) => getComputedStyle(document.documentElement).getPropertyValue(`--font-${job}`), job)).toContain('Literata')
    await page.mouse.move(5, 5)
  }
})

test('a page that somebody colors dark has dark scroll bars, and the theme has its own again', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)
  await expect.poll(scheme).toBe('light')
  await well(page, 'panel').click()
  await (await openPicker(page)).getByRole('textbox').fill('#101010')
  await page.keyboard.press('Enter')
  await expect.poll(scheme).toBe('dark')
  await shut(page)
  await button(page, 'Reset to theme').click()
  await expect.poll(scheme).toBe('light')
})

test.describe('in the smallest window', () => {
  test.use({ viewport: { width: 960, height: 640 } })

  test('the picker hangs on its color, and the button to save is among the looks', async ({ page }) => {
    await openYours(page, 'look', { look: 'rainy' })
    await expect(picker(page)).toHaveCount(0)
    await well(page, 'done').click()
    await expect(page.getByRole('group', { name: 'Pick a color for Done' })).toBeVisible()
    await (await openPicker(page)).getByRole('textbox').fill('#0a6a3c')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await lastOwn(page))?.light.done).toBe('#0a6a3c')
    await page.keyboard.press('Escape')
    await expect(well(page, 'done')).toBeFocused()
    await shut(page)
    await button(page, 'Rainy Sunday, changed, your look').click()
    await expect(button(page, 'Save this look…')).toBeVisible()
  })

  test('the list of fonts hangs on its button', async ({ page }) => {
    await openYours(page, 'look', { look: 'fonts' })
    await openFonts(page)
    const opener = button(page, 'Font for docs and messages: Literata')
    await opener.click()
    await page.getByRole('option', { name: 'Inter' }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(button(page, 'Font for docs and messages: Inter')).toBeFocused()
    await expect(button(page, 'Add a font file…')).toBeVisible()
  })

  test('nothing is cut off, in a wide font and in the dark', async ({ page }) => {
    await openYours(page, 'look', { mode: 'dark', theme: 'marigold' })
    await openFonts(page)
    await others(page, 'look', { fonts: { app: { built: 'lexend' }, head: { built: 'shantell-sans' } } })
    await expect(page.locator('html')).toHaveAttribute('data-font', 'lexend')
    await expectNoBarriers(page)
    expect(await page.locator('.prefs-scroll').evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0)
  })
})

const pick = (page: Page, name: string) => page.getByText(name, { exact: true }).click()
const typeColor = async (page: Page, number: string) => {
  await (await openPicker(page)).getByRole('textbox').fill(number)
  await page.keyboard.press('Enter')
  await shut(page)
}
const lost = (page: Page) => page.getByText('Your colors for Fleece weren’t saved as a look.')

test('nor are they if another saved look was on in between', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await typeColor(page, '#0a7a3c')
  await pick(page, 'Night shift')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
  await expect(lost(page)).toHaveCount(0)
  await pick(page, 'Rainy Sunday')
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
  await expect(lost(page)).toBeVisible()
  await button(page, 'Undo').click()
  await pick(page, 'Fleece')
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
})

const headings = async (page: Page, name: string) => {
  await openFonts(page)
  await button(page, /^Font for headings/).click()
  await page.getByRole('listbox', { name: 'Font for headings' }).getByRole('option', { name }).click()
  await expect(button(page, `Font for headings: ${name}`)).toBeVisible()
}

for (const next of ['Rainy Sunday', 'Paper and ink']) {
  test(`a font that nobody saved comes back with Undo, too: ${next} goes on`, async ({ page }) => {
    await openYours(page, 'look', { look: 'rainy' })
    await headings(page, 'Nunito')
    await expect(button(page, 'Rainy Sunday, changed, your look')).toBeVisible()
    // Its message goes by itself after a while.
    await page.clock.pauseAt(STILL)
    await pick(page, next)
    await expect(button(page, `${next}, your look`)).toBeVisible()
    await expect(page.locator('.toast')).toContainText('Your font wasn’t saved as a look.')
    await button(page, 'Undo').click()
    await expect(button(page, 'Rainy Sunday, changed, your look')).toBeVisible()
    expect((await sent(page)).at(-1)).toEqual((await sent(page)).at(-3))
  })
}

test('all that is one’s own comes back with one Undo, and what is saved is no loss', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await typeColor(page, '#0a7a3c')
  await headings(page, 'Nunito')
  await page.getByRole('radio', { name: /^Stamp/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('radio', { name: 'Compact' }).click()
  await page.clock.pauseAt(STILL)
  const mine = await lastLook(page)
  await pick(page, 'Rainy Sunday')
  await expect(page.locator('.toast')).toContainText('Your colors for Fleece, font, icons and row height weren’t saved as a look.')
  await button(page, 'Undo').click()
  await expect.poll(() => lastLook(page)).toEqual(mine)
  await expect(button(page, 'Rainy Sunday, changed, your look')).toBeVisible()
  // Nothing of one's own is on now, so nothing is said.
  await openYours(page, 'look', { look: 'rainy' })
  await page.clock.pauseAt(STILL)
  for (const name of ['Paper and ink', 'Night shift', 'Rainy Sunday']) {
    await page.mouse.move(5, 5)
    await pick(page, name)
    await expect(button(page, `${name}, your look`)).toBeVisible()
    await expect(page.locator('.toast')).toHaveCount(0)
  }
})

for (const [look, theme, id] of [['Rainy Sunday', 'Fleece', 'fleece'], ['Paper and ink', 'Black Sheep', 'black-sheep']] as const) {
  test(`the tile of a theme takes off the saved look on it: ${look}`, async ({ page }) => {
    await openYours(page, 'look', { theme: 'indigo' })
    await pick(page, look)
    await expect(button(page, `${look}, your look`)).toBeVisible()
    await page.mouse.move(5, 5)
    // A message would go by itself after a while.
    await page.clock.pauseAt(STILL)
    await pick(page, theme)
    await expect(button(page, `${theme}, your look`)).toBeVisible()
    await expect(page.getByRole('radio', { name: theme, exact: true })).toBeChecked()
    expect(await lastLook(page)).toMatchObject({ theme: id, rows: 'roomy', fonts: {} })
    expect((await sent(page)).at(-1)?.[2]).toBeNull()
    await expect(page.locator('.toast')).toHaveCount(0)
  })
}

test('an Undo keeps the saved look that was chosen since', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Reset to theme').click()
  await pick(page, 'Night shift')
  await button(page, 'Undo').click()
  await expect.poll(async () => (await sent(page)).length).toBe(3)
  expect((await sent(page)).map(([, , on]) => on)).toEqual([1, 3, 3])
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
})

test('a change right after a saved look belongs to that look, before the server has it', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy', save: 'saving' })
  await pick(page, 'Night shift')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
  await page.getByRole('radio', { name: 'Compact' }).click()
  await expect.poll(async () => (await sent(page)).map(([, , on]) => on)).toEqual([3, 3])
  await expect(button(page, 'Night shift, changed, your look')).toBeVisible()
})

test('the Undo goes with the page: from somewhere else nobody sees what it would write over', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  // Or it would go by itself after a while.
  await page.clock.pauseAt(STILL)
  await button(page, 'Reset to theme').click()
  await expect(button(page, 'Undo')).toBeVisible()
  await others(page, 'leave')
  await expect(page.getByText('Another page')).toBeVisible()
  await expect(button(page, 'Undo')).toHaveCount(0)
})

test('an Undo while the server is away changes nothing, and stays for later', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Reset to theme').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#2e4a86')
  await others(page, 'away', true)
  await button(page, 'Undo').click()
  await expect(page.locator('.toast')).toContainText('Unavailable while Nonlinear isn’t responding')
  expect(await looks(page)).toHaveLength(1)
  await others(page, 'away', false)
  await page.mouse.move(5, 5)
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
})

test('nothing is sent from what is open when the server goes away: the name of a look, and another one', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Save this look…').click()
  const name = page.getByRole('textbox', { name: 'Look name' })
  await name.fill('Violet')
  await others(page, 'away', true)
  await name.press('Enter')
  await expect(name).toHaveValue('Violet')
  await expectSent(page)
  await others(page, 'away', false)
  await page.keyboard.press('Escape')
  await page.mouse.move(5, 5)
  await button(page, 'Rainy Sunday, your look').click()
  await button(page, 'More about Paper and ink').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const other = page.getByRole('textbox', { name: 'New name for Paper and ink' })
  await other.fill('Ink on paper')
  await others(page, 'away', true)
  await other.press('Enter')
  await expect(other).toHaveValue('Ink on paper')
  await expectSent(page)
})

test('a saved look says why it can’t be put on while the server is away', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy', off: '1' })
  await button(page, 'Rainy Sunday, your look').click()
  const one = page.getByRole('dialog', { name: 'Your saved looks' }).getByRole('button', { name: /^Paper and ink/ })
  await one.focus()
  await expect(one).toBeFocused()
  await expect(page.locator('.off-why')).toContainText('Unavailable while Nonlinear isn’t responding')
  await page.keyboard.press('Enter')
  await expectSent(page)
})

test('no second font is dropped while one is on its way', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  await others(page, 'adding', true)
  await expect(page.locator('.looks-drop')).toHaveAttribute('data-disabled', 'true')
})

test('if the core can use none of the files, nothing has changed, and that is said', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const choose = page.waitForEvent('filechooser')
  await button(page, 'Add a font file…').click()
  // It begins as a font does, and there is none in it.
  await (await choose).setFiles({ name: 'Broken.ttf', mimeType: 'font/ttf', buffer: Buffer.from([0, 1, 0, 0, 0, 0, 0, 0]) })
  await expect(page.getByRole('alert')).toContainText('Broken.ttf can’t be used')
  await expect(page.getByText('Only add fonts you have permission to use. Nothing has changed.')).toBeVisible()
})

test('a color that is moved when the server goes away goes out once it is back', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(STILL)
  await (await color(page)).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  const mine = await wears(page, 'acc')
  await others(page, 'away', true)
  await page.clock.runFor(2_000)
  expect(await looks(page)).toEqual([])
  expect(await wears(page, 'acc')).toBe(mine)
  await others(page, 'away', false)
  await page.clock.runFor(1_000)
  await expect.poll(async () => (await lastOwn(page))?.light.acc).toBe(mine)
})

test('a file that takes longer to be read doesn’t push out what is said of the next one', async ({ page }) => {
  await page.addInitScript(() => {
    const slice = Object.getOwnPropertyDescriptor(Blob.prototype, 'slice')?.value as (this: Blob, ...of: [number, number]) => Blob
    const held: (() => void)[] = []
    Object.assign(window, { letGo: () => { for (const one of held) one() } })
    Blob.prototype.slice = function (this: Blob, ...of: [number, number]) {
      const part = slice.apply(this, of)
      if (this instanceof File && this.name === 'Slow.txt') {
        const read = part.arrayBuffer.bind(part)
        part.arrayBuffer = () => new Promise<void>((then) => { held.push(then) }).then(read)
      }
      return part
    }
  })
  await openYours(page, 'look', {})
  await openFonts(page)
  const add = async (name: string, by: string) => {
    const choose = page.waitForEvent('filechooser')
    await button(page, by).click()
    await (await choose).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('Hello there') })
  }
  await add('Slow.txt', 'Add a font file…')
  await page.mouse.move(5, 5)
  await add('Next.txt', 'Add a font file…')
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Next.txt can’t be used')
  await page.evaluate(() => { (window as unknown as { letGo: () => void }).letGo() })
  await expect(alert).toContainText('Slow.txt can’t be used')
  await expect(alert).toContainText('Next.txt can’t be used')
})

test('what somebody changed after a saved look was put on stays when that is undone', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await typeColor(page, '#0a7a3c')
  await page.clock.pauseAt(STILL)
  await pick(page, 'Rainy Sunday')
  await expect(lost(page)).toBeVisible()
  // One color of the look, a font and the height of a row are chosen anew since.
  await well(page, 'done').click()
  await typeColor(page, '#0a6a3c')
  await headings(page, 'Nunito')
  await page.getByRole('radio', { name: 'Compact' }).click()
  await button(page, 'Undo').click()
  await expect.poll(() => lastLook(page)).toMatchObject({ fonts: { head: { built: 'nunito' } }, rows: 'compact', own: { fleece: { light: { acc: '#0a7a3c', done: '#0a6a3c' }, dark: {} } } })
  expect((await lastOwn(page))?.light).toEqual({ acc: '#0a7a3c', done: '#0a6a3c' })
})

test('a color that was picked after "Reset to theme" stays when that is undone', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Reset to theme').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#2e4a86')
  await typeColor(page, '#0a7a3c')
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
  await button(page, 'Undo').click()
  await expect.poll(async () => Object.keys((await lastOwn(page))?.light ?? {}).length).toBeGreaterThan(1)
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
})

test('a color that is moved when somebody leaves the page while the server is away waits, and goes out once it is back', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(STILL)
  await (await color(page)).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  const mine = await wears(page, 'acc')
  await others(page, 'away', true)
  await others(page, 'leave')
  await expect(page.getByText('Another page')).toBeVisible()
  await expectSent(page)
  // What another window chooses meanwhile stays: only that color goes on top.
  await others(page, 'look', { icons: 'stamp' })
  await others(page, 'away', false)
  await expect.poll(() => lastLook(page)).toMatchObject({ icons: 'stamp', own: { fleece: { light: { acc: mine }, dark: {} } } })
  await expect.poll(() => wears(page, 'acc')).toBe(mine)
  expect(await looks(page)).toHaveLength(1)
})

test('the number of a color that is typed when the server goes away waits, and goes out once it is back', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const field = (await openPicker(page)).getByRole('textbox')
  await field.fill('#0a7a3c')
  await others(page, 'away', true)
  // A press elsewhere closes the picker.
  await page.mouse.click(5, 5)
  await expect(picker(page)).toHaveCount(0)
  await expectSent(page)
  // It waits as a color that is moved does: the window wears it, and it goes out by itself.
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
  await others(page, 'away', false)
  await expect.poll(async () => (await lastOwn(page))?.light).toEqual({ acc: '#0a7a3c' })
  expect(await looks(page)).toHaveLength(1)
})

test('a name for a look that somebody writes when the server goes away stays when they press elsewhere, and is named when its window closes', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Rainy Sunday, your look').click()
  await button(page, 'More about Paper and ink').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const name = page.getByRole('textbox', { name: 'New name for Paper and ink' })
  await name.fill('Ink on paper')
  await others(page, 'away', true)
  await page.getByRole('heading', { name: 'Your saved looks' }).click()
  await expect(name).toHaveValue('Ink on paper')
  await page.mouse.click(5, 400)
  await expect(page.getByRole('dialog', { name: 'Your saved looks' })).toHaveCount(0)
  const why = page.getByRole('status').filter({ hasText: '“Ink on paper” wasn’t saved' })
  await expect(why).toContainText('“Paper and ink” wasn’t renamed. Unavailable while Nonlinear isn’t responding.')
  await expect(why).not.toContainText('before Enter')
  await expectSent(page)
})

test('a font that isn’t among those to choose from has its name all the same, if the page shows it', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  await others(page, 'look', { fonts: { app: { built: 'jetbrains-mono' }, head: { built: 'mac' }, side: { built: 'jetbrains-mono' }, code: { built: 'lexend' } } })
  // The whole app never has a font for code, and shows the usual one then.
  await expect(button(page, 'Font for the whole app: Atkinson Hyperlegible Next')).toBeVisible()
  await expect(button(page, 'Font for headings: System font')).toBeVisible()
  await expect(button(page, 'Font for the sidebar and menus: JetBrains Mono')).toBeVisible()
  await button(page, 'Font for code and files: Lexend').click()
  await expect(page.getByRole('option', { name: 'Lexend' })).toHaveAttribute('aria-selected', 'true')
})

test('only a button that opens a list says that it does', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const opener = button(page, /^Font for headings/)
  await expect(opener).toHaveAttribute('aria-expanded', 'false')
  await opener.click()
  await expect(page.locator('.looks-opener[aria-expanded=true]')).toHaveCount(1)
  await expect(page.locator('.looks-opener[aria-current]')).toHaveCount(0)
})

test('a look that is on its way lands, or is refused in words and can be sent again', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece', save: 'saving' })
  await button(page, 'Save this look…').click()
  const name = page.getByRole('textbox', { name: 'Look name' })
  await name.fill('Violet')
  await name.press('Enter')
  await others(page, 'refuseLook', 'The disk of this Mac is full.')
  await expect(page.getByRole('dialog')).toContainText('Not saved. The disk of this Mac is full.')
  await expect(name).toHaveValue('Violet')
  await name.press('Enter')
  await expect.poll(() => saves(page)).toBe(2)
  await expect(page.getByRole('dialog')).not.toContainText('Not saved.')
  await others(page, 'lookLands')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('radio', { name: 'Yours: Violet' })).toBeChecked()
})

test('with `save=refused` a look is refused at once, and can be sent again', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece', save: 'refused' })
  await button(page, 'Save this look…').click()
  const name = page.getByRole('textbox', { name: 'Look name' })
  await name.fill('Violet')
  await name.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('Not saved. The disk of this Mac is full.')
  await name.press('Enter')
  await expect.poll(() => saves(page)).toBe(2)
})

test('two looks never have the same number, also after one of them went to the trash', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const keep = async (name: string) => {
    // A press right where the last one was isn't always one.
    await page.mouse.move(5, 5)
    await button(page, 'Save this look…').click()
    await page.getByRole('textbox', { name: 'Look name' }).fill(name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await keep('One')
  await typeColor(page, '#0a7a3c')
  await keep('Two')
  await button(page, 'Two, your look').click()
  await button(page, 'More about One').click()
  await page.getByRole('menuitem', { name: 'Move to Trash' }).click()
  // The next row takes focus on the next frame. Only then does Escape reach the list.
  const list = page.getByRole('dialog', { name: 'Your saved looks' })
  await expect(list.getByRole('listitem').filter({ hasText: 'Two' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await typeColor(page, '#744bbb')
  await keep('Three')
  await button(page, 'Three, your look').click()
  const keys = await list.getByRole('listitem').evaluateAll((all) => all.map((one) => one.getAttribute('data-key')))
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys).toHaveLength(5)
})

test('two colors that wait for the server are both kept, and go out together', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(STILL)
  await well(page, 'prog').click()
  const before = await wears(page, 'prog')
  await (await color(page)).focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'prog')).not.toBe(before)
  const gold = await wears(page, 'prog')
  await shut(page)
  await well(page, 'acc').click()
  const field = page.getByRole('group', { name: 'Pick a color for Accent' }).getByRole('textbox')
  await field.fill('#0a7a3c')
  await others(page, 'away', true)
  await page.mouse.click(5, 5)
  await expect.poll(() => wears(page, 'acc')).toBe('#0a7a3c')
  await page.clock.runFor(1_000)
  await expectSent(page)
  await others(page, 'away', false)
  await page.clock.runFor(1_000)
  await expect.poll(async () => (await lastOwn(page))?.light).toEqual({ prog: gold, acc: '#0a7a3c' })
  expect(await looks(page)).toHaveLength(1)
})

/** The page is left, and what it had to say on the way out would be there by now. */
const expectNothingSaid = async (page: Page) => {
  await expect(page.getByText('Another page')).toBeVisible()
  await page.evaluate(() => new Promise<void>((then) => {
    requestAnimationFrame(() => { requestAnimationFrame(() => { setTimeout(then) }) })
  }))
  // Counted once: a message goes by itself after a while, and to wait for none would only wait for that.
  expect(await page.locator('.toast').count()).toBe(0)
}
const waits = (page: Page) => page.getByRole('status').filter({ hasText: 'Your color will be saved when Nonlinear responds.' })
/** Another window puts on another theme, which has an accent of its own. */
const indigo = { theme: 'indigo', own: { indigo: { light: { acc: '#aa3300' }, dark: {} } } }

for (const where of ['the page is left', 'the page stays open', 'the theme comes before the server goes']) {
  test(`a color that waits stays with its theme, whatever another window puts on: ${where}`, async ({ page }) => {
    await openYours(page, 'look', { theme: 'fleece' })
    await page.clock.pauseAt(STILL)
    await (await color(page)).focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
    const mine = await wears(page, 'acc')
    const isFirst = where.startsWith('the theme')
    if (isFirst) await others(page, 'look', indigo)
    await others(page, 'away', true)
    if (where === 'the page is left') {
      await others(page, 'leave')
      await expect(waits(page)).toBeVisible()
    }
    if (!isFirst) await others(page, 'look', indigo)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
    await expect.poll(() => wears(page, 'acc')).toBe('#aa3300')
    await others(page, 'away', false)
    await page.clock.runFor(1_000)
    await expect.poll(() => lastLook(page)).toMatchObject({ theme: 'indigo', own: { fleece: { light: { acc: mine }, dark: {} }, indigo: { light: { acc: '#aa3300' } } } })
    await expect.poll(() => wears(page, 'acc')).toBe('#aa3300')
    expect(await looks(page)).toHaveLength(1)
  })
}

test('nothing is said of a color on leaving while the server answers, or if none waits', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await others(page, 'away', true)
  await others(page, 'leave')
  await expectNothingSaid(page)
})

test('a saved look that was put on since stays as it is when something before it is undone', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await typeColor(page, '#0a7a3c')
  await page.getByRole('radio', { name: 'Compact' }).click()
  await page.clock.pauseAt(STILL)
  await pick(page, 'Rainy Sunday')
  await expect(button(page, 'Undo')).toBeVisible()
  await pick(page, 'Night shift')
  await button(page, 'Undo').click()
  await expect.poll(() => lastLook(page)).toMatchObject({ theme: 'indigo', rows: 'roomy', own: { fleece: { light: { acc: '#0a7a3c' } } } })
  await expect(button(page, 'Night shift, your look')).toBeVisible()
})

test('nor of a number that is no color, once its field was left', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const field = (await openPicker(page)).getByRole('textbox')
  await field.fill('#12')
  await expect(field).toHaveValue('#12')
  await page.mouse.click(5, 5)
  await expect(picker(page)).toHaveCount(0)
  await expect((await openPicker(page)).getByRole('textbox')).toHaveValue(/#2e4a86/i)
  await others(page, 'leave')
  await expectNothingSaid(page)
})

const notSaved = (page: Page, words: string) => page.getByRole('status').filter({ hasText: `“${words}” wasn’t saved` })

test('a number of a color that was typed and not sent is named when the page is left', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await (await openPicker(page)).getByRole('textbox').fill('#0a7a3c')
  await shut(page)
  await others(page, 'leave')
  await expect(notSaved(page, '#0a7a3c')).toContainText('You left before pressing Enter.')
  await expectSent(page)
})

test('nor is one gone without a word if Enter did nothing, because the server is away', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const field = (await openPicker(page)).getByRole('textbox')
  await field.fill('#0a7a3c')
  await others(page, 'away', true)
  await field.press('Enter')
  await expect(field).toBeFocused()
  await shut(page)
  await others(page, 'leave')
  await expect(notSaved(page, '#0a7a3c')).toContainText('Unavailable while Nonlinear isn’t responding.')
  await expectSent(page)
})

test('and nothing is said of one that was sent, or that was no color', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await typeColor(page, '#0a7a3c')
  const field = (await openPicker(page)).getByRole('textbox')
  // Not a whole one. A letter that no number has can't even be typed.
  await field.fill('#12')
  await expect(field).toHaveValue('#12')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue(/#0a7a3c/i)
  await shut(page)
  await others(page, 'leave')
  await expectNothingSaid(page)
})

test('the name of a look that nobody saved is named when the page is left, with the true reason', async ({ page }) => {
  for (const isAway of [false, true]) {
    await openYours(page, 'look', { theme: 'fleece' })
    await button(page, 'Save this look…').click()
    await page.getByRole('textbox', { name: 'Look name' }).fill('Violet')
    // Closing the window only closes it: the name is still there.
    await page.keyboard.press('Escape')
    if (isAway) await others(page, 'away', true)
    await others(page, 'leave')
    await expect(notSaved(page, 'Violet')).toContainText(isAway ? 'Unavailable while Nonlinear isn’t responding.' : 'You left before your look was saved.')
  }
})

test('nothing is said of the name of a look that is on its way', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece', save: 'saving' })
  await button(page, 'Save this look…').click()
  await page.getByRole('textbox', { name: 'Look name' }).fill('Violet')
  await page.keyboard.press('Enter')
  await expect.poll(() => saves(page)).toBe(1)
  await others(page, 'leave')
  await expectNothingSaid(page)
})

test('in a small window the name of a look stays when its window closes', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Save this look…').click()
  const name = page.getByRole('textbox', { name: 'Look name' })
  await name.fill('Violet')
  await page.keyboard.press('Escape')
  await expect(name).toHaveCount(0)
  await expect(button(page, 'Save this look…')).toBeFocused()
  await page.mouse.move(5, 5)
  await button(page, 'Save this look…').click()
  await expect(name).toHaveValue('Violet')
})

test('the button of the font that the list is about looks chosen', async ({ page }) => {
  await openYours(page, 'look', {})
  await openFonts(page)
  const ground = (name: RegExp) => button(page, name).evaluate((one) => getComputedStyle(one).backgroundColor)
  await button(page, /^Font for headings/).click()
  await page.mouse.move(5, 5)
  await expect.poll(async () => (await ground(/^Font for headings/)) === (await ground(/^Font for buttons/))).toBe(false)
  expect(await ground(/^Font for docs/)).toBe(await ground(/^Font for buttons/))
})

test('a look that goes while somebody gives it another name is said to be gone', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  const why = page.getByRole('status').filter({ hasText: '“Ink on paper” wasn’t saved' })
  await button(page, 'Rainy Sunday, your look').click()
  await button(page, 'More about Paper and ink').click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByRole('textbox', { name: 'New name for Paper and ink' }).fill('Ink on paper')
  await others(page, 'dropLook', 2)
  await expect(why).toContainText('“Paper and ink” is no longer available.')
})
