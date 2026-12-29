import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { WholeLook } from '../src/screens/yours/made-of.ts'
import { expectNoBarriers } from './gallery.ts'
import { expectFocusKept, expectSent, openYours, others, sent, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE, viewport: { width: 1440, height: 1000 } })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const well = (page: Page, id: string) => page.locator(`[data-well=${id}]`)
const picker = (page: Page) => page.getByRole('group', { name: /^Pick a color for/ })
/** What the window wears for a color. */
const wears = (page: Page, color: string) => page.evaluate((color) => getComputedStyle(document.documentElement).getPropertyValue(`--${color}`).trim().toLowerCase(), color)
const looks = async (page: Page) => (await sent(page)).filter(([what]) => what === 'look').map(([, look]) => look as WholeLook)
const lastOwn = async (page: Page) => Object.values((await looks(page)).at(-1)?.own ?? {})[0]
const readable = (page: Page) => page.locator('.looks-readable')

test('a color is typed as a number, and the window wears it at once', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  const field = picker(page).getByRole('textbox', { name: 'The number of the color' })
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
  await page.getByRole('slider', { name: /^Color/ }).focus()
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight')
  await expect.poll(() => wears(page, 'prog')).not.toBe(before)
  const now = await wears(page, 'prog')
  expect(await looks(page)).toEqual([])
  await page.clock.runFor(1_000)
  await expect.poll(async () => (await lastOwn(page))?.light.prog).toBe(now)
  expect(await looks(page)).toHaveLength(1)
})

test('with the pointer in the area: many steps, and one that is sent', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
  const box = await picker(page).locator('.looks-area').boundingBox()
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
  await page.getByRole('slider', { name: /^Color/ }).focus()
  // Held down: the key that ends it doesn't come.
  await page.keyboard.down('ArrowRight')
  await expect.poll(() => wears(page, 'acc')).not.toBe('#2e4a86')
  const now = await wears(page, 'acc')
  expect(await looks(page)).toEqual([])
  await others(page, 'leave')
  await expect(page.getByText('Another page')).toBeVisible()
  await expect.poll(async () => (await lastOwn(page))?.light.acc).toBe(now)
})

test('what can’t be read is said, mended, and brought back', async ({ page }) => {
  await openYours(page, 'look', { look: 'faint' })
  await expect(readable(page)).toContainText('3 colors can’t be read wellThey are too pale on the sidebar and on the page.')
  await expect(well(page, 'acc').getByRole('img', { name: 'Hard to read' })).toBeVisible()
  await expect(picker(page)).toContainText(/Too pale for words: \d\.\d to 1/)
  const before = await wears(page, 'acc')
  await button(page, 'Fix it for me').focus()
  await page.keyboard.press('Enter')
  await expect(readable(page)).toContainText('Everything can be read now. Accent, In progress and Done are a little darker, and still violet, gold and green.')
  await expect(readable(page)).toBeFocused()
  await expectNoBarriers(page)
  await button(page, 'Undo').click()
  await expect.poll(() => wears(page, 'acc')).toBe(before)
  await expect(readable(page)).toContainText('3 colors can’t be read well')
})

test('"Keep them" keeps them, and the note gets small', async ({ page }) => {
  await openYours(page, 'look', { look: 'faint' })
  await button(page, 'Keep them').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(readable(page)).toContainText('3 colors can’t be read well.')
  expect(await looks(page)).toEqual([])
  await button(page, 'Fix it for me').click()
  await expect(readable(page)).toContainText('Everything can be read now.')
})

for (const [what, light] of Object.entries({
  'all the same gray': { panel: '#808080', side: '#808080', ink: '#808080', acc: '#808080' },
  'white on white': { panel: '#ffffff', side: '#ffffff', ink: '#ffffff', acc: '#ffffff' },
  'a white page beside a black sidebar': { panel: '#ffffff', side: '#000000' },
})) {
  test(`the note can be read whatever somebody picked: ${what}`, async ({ page }) => {
    await openYours(page, 'look', { theme: 'fleece' })
    await others(page, 'look', { own: { fleece: { light, dark: {} } } })
    await expect(button(page, 'Fix it for me')).toBeVisible()
    await page.locator('.looks-pairs').scrollIntoViewIfNeeded()
    // How a color looks now is shown, and that is hard to read. Its words stand beside it once more.
    const { passes, violations } = await new AxeBuilder({ page }).include('.looks-readable').exclude('[data-faint]').analyze()
    expect(violations.flatMap(({ nodes }) => nodes.map(({ html }) => html))).toEqual([])
    expect(passes.find(({ id }) => id === 'color-contrast')?.nodes.length).toBeGreaterThan(4)
    await button(page, 'Fix it for me').click()
    await expect(readable(page)).toContainText('Everything can be read now.')
    await expectNoBarriers(page)
  })
}

test('the dark side is changed while the window stays light', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await page.getByRole('radio', { name: 'Dark side' }).click()
  await expect(page.getByText('You change the dark side of Rainy Sunday. Your window stays light.')).toBeVisible()
  await expect(page.getByText('This is the dark side')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'fleece-light')
  const preview = page.getByRole('img', { name: 'How the dark side looks' }).locator('.wears')
  await expect(preview).toHaveAttribute('data-theme', 'fleece-dark')
  await expect(preview).toHaveCSS('background-color', 'rgb(31, 26, 53)')
  await expect(preview).toHaveCSS('color', 'rgb(242, 238, 255)')
  const side = await wears(page, 'panel')
  await well(page, 'panel').click()
  await picker(page).getByRole('textbox').fill('#101010')
  await page.keyboard.press('Enter')
  await expect(preview).toHaveCSS('background-color', 'rgb(16, 16, 16)')
  expect(await wears(page, 'panel')).toBe(side)
  await expect(button(page, 'Rainy Sunday, changed, your look')).toBeVisible()
  await expectNoBarriers(page)
})

test('another theme and back keeps the own colors, and "Back to the theme" takes them off', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await page.getByRole('radio', { name: 'Indigo' }).focus()
  await page.keyboard.press('Space')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'indigo-light')
  await page.getByText('Fleece', { exact: true }).click()
  await expect.poll(() => wears(page, 'acc')).toBe('#744bbb')
  await button(page, 'Back to the theme').click()
  await expect.poll(() => wears(page, 'acc')).toBe('#2e4a86')
  await expect.poll(() => lastOwn(page)).toMatchObject({ light: {} })
})

test('a look is saved with both sides, and has its name at once', async ({ page }) => {
  await openYours(page, 'look', { theme: 'fleece' })
  await picker(page).getByRole('textbox').fill('#744bbb')
  await page.keyboard.press('Enter')
  await button(page, 'Save this look…').click()
  await page.getByRole('textbox', { name: 'Name of the look' }).fill('night SHIFT')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Another look is called that already.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Name of the look' }).fill('Violet')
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
  await page.keyboard.type('Violet')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('textbox', { name: 'Name of the look' })).toHaveValue('Violet')
  expect((await sent(page)).filter(([what]) => what === 'save').length).toBeLessThan(2)
})

test('the saved looks: put on, another name, the trash, and back', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy' })
  await button(page, 'Rainy Sunday, your look').click()
  const list = page.getByRole('dialog', { name: 'Your saved looks' })
  await expect(list.getByRole('listitem')).toHaveText([/Rainy SundayYour own colors/, /Paper and inkLiterata for docs, tight rows/, /Night shiftYarn icons/])
  await expectNoBarriers(page, '.pop')

  await button(page, 'More about Night shift').click()
  await page.getByRole('menuitem', { name: 'Put it in the trash' }).click()
  await expect(page.getByText('Night shift is in the trash.')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(list.locator('[data-key="2"]')).toBeFocused()
  await button(page, 'Undo').click()
  await expect(list.getByRole('listitem')).toHaveCount(3)

  await button(page, 'More about Paper and ink').click()
  await page.getByRole('menuitem', { name: 'Change its name' }).click()
  const field = page.getByRole('textbox', { name: 'Another name for Paper and ink' })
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
  await picker(page).getByRole('textbox').fill('#0a7a3c')
  await page.keyboard.press('Enter')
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
  await openYours(page, 'look', { part: 'fonts' })
  const family = (job: string) => page.locator(`[data-job=${job}]`).evaluate((one) => getComputedStyle(one).fontFamily)
  const usual = await family('list')
  await button(page, 'Font for docs and messages: Same as the whole app').focus()
  await page.keyboard.press('Enter')
  const list = page.getByRole('listbox', { name: 'Font for docs and messages' })
  await expect(list.getByRole('option', { name: 'Same as the whole app' })).toBeFocused()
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
  await button(page, 'One font everywhere').click()
  await expect.poll(async () => (await looks(page)).at(-1)?.fonts).toEqual({ app: { built: 'inter' } })
  await expect.poll(() => family('docs')).toContain('Inter')
})

test('a font of one’s own is added and used, and when it goes the usual one is back', async ({ page }) => {
  await openYours(page, 'look', { part: 'fonts' })
  const choose = page.waitForEvent('filechooser')
  await button(page, 'Add a font file…').click()
  await (await choose).setFiles({ name: 'Grandma.ttf', mimeType: 'font/ttf', buffer: readFileSync('fonts/lexend/Lexend.ttf') })
  const own = page.getByRole('option', { name: 'Grandma' })
  await expect(own).toContainText('yours')
  await own.click()
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('own-20')
  await others(page, 'dropFont', 20)
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Atkinson Hyperlegible Next')
  await expect(button(page, 'Font for the whole app: Atkinson Hyperlegible Next')).toBeVisible()
})

test('a file that is no font for this says why, and nothing is sent', async ({ page }) => {
  await openYours(page, 'look', { part: 'fonts' })
  const choose = page.waitForEvent('filechooser')
  await button(page, 'Add a font file…').click()
  await (await choose).setFiles({ name: 'Handwriting.woff2', mimeType: 'font/woff2', buffer: readFileSync('fonts/literata/Literata.woff2') })
  await expect(page.getByRole('alert')).toContainText('Handwriting.woff2 can’t be usedIt is a font for websites.')
  await expect(page.getByText('Only add fonts you may use. Nothing has changed.')).toBeVisible()
  await expectNoBarriers(page)
  await expectSent(page)
  const again = page.waitForEvent('filechooser')
  await button(page, 'Choose another file…').click()
  await (await again).setFiles({ name: 'Grandma.ttf', mimeType: 'font/ttf', buffer: readFileSync('fonts/lexend/Lexend.ttf') })
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('option', { name: 'Grandma' })).toBeVisible()
  await expectFocusKept(page)
})

test('icons and rows', async ({ page }) => {
  await openYours(page, 'look', { part: 'icons', theme: 'fleece' })
  await expectNoBarriers(page)
  await page.getByRole('radio', { name: /^Stamp/ }).focus()
  await page.keyboard.press('Space')
  await page.getByRole('radio', { name: 'Tight' }).click()
  await expect.poll(async () => (await looks(page)).map(({ icons, rows }) => [icons, rows])).toEqual([['stamp', 'roomy'], ['stamp', 'compact']])
})

test('nothing is changed while the server is away, and all of it can be looked at', async ({ page }) => {
  await openYours(page, 'look', { look: 'rainy', off: '1' })
  await page.getByText('Indigo', { exact: true }).click({ force: true })
  await button(page, 'Save this look…').click({ force: true })
  await page.getByRole('radio', { name: 'Dark side' }).click()
  await page.getByRole('radio', { name: 'Fonts' }).click()
  await button(page, /^Font for headings/).click({ force: true })
  await expect(page.locator('.pop:not(.looks-list-here)')).toHaveCount(0)
  await expectSent(page)
})

test.describe('in the smallest window', () => {
  test.use({ viewport: { width: 960, height: 640 } })

  test('the picker hangs on its color, and the button to save is among the looks', async ({ page }) => {
    await openYours(page, 'look', { look: 'rainy' })
    await expect(picker(page)).toHaveCount(0)
    await well(page, 'done').click()
    await expect(page.getByRole('group', { name: 'Pick a color for Done' })).toBeVisible()
    await picker(page).getByRole('textbox').fill('#0a6a3c')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await lastOwn(page))?.light.done).toBe('#0a6a3c')
    await page.keyboard.press('Escape')
    await expect(well(page, 'done')).toBeFocused()
    await button(page, 'Rainy Sunday, changed, your look').click()
    await expect(button(page, 'Save this look…')).toBeVisible()
  })

  test('the list of fonts hangs on its button', async ({ page }) => {
    await openYours(page, 'look', { look: 'fonts', part: 'fonts' })
    const opener = button(page, 'Font for docs and messages: Literata')
    await opener.click()
    await page.getByRole('option', { name: 'Inter' }).click()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(button(page, 'Font for docs and messages: Inter')).toBeFocused()
    await expect(button(page, 'Add a font file…')).toBeVisible()
  })

  for (const part of ['colors', 'fonts', 'icons']) {
    test(`nothing is cut off, in a wide font and in the dark: ${part}`, async ({ page }) => {
      await openYours(page, 'look', { part, mode: 'dark', theme: 'marigold' })
      await others(page, 'look', { fonts: { app: { built: 'lexend' }, head: { built: 'shantell-sans' } } })
      await expect(page.locator('html')).toHaveAttribute('data-font', 'lexend')
      await expectNoBarriers(page)
      expect(await page.locator('.looks-scroll').evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0)
    })
  }
})
