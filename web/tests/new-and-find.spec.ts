import { expect, test, type Page } from '@playwright/test'
import { capsOfLine, keyGroups } from '../src/keys.ts'
import { expectNoBarriers, openGallery, palettes } from './gallery.ts'

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }

/** With PICTURES=<folder> it leaves a picture of each screen there, to lay beside the drawing.
    Playwright adds a style sheet for it, which the page's policy refuses. So look at what the
    page complained about before. */
async function picture(page: Page, name: string) {
  const folder = process.env['PICTURES']
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` })
}
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const lastDone = (page: Page) => page.getByRole('status', { name: 'The last shortcut' })

for (const [size, name] of [[BIG, 'Shortcuts'], [SMALL, 'ShortcutsSmall']] as const) {
  test(`${name}: every shortcut stands there with its keys, and all of it fits`, async ({ page }) => {
    await page.setViewportSize(size)
    const said = await openGallery(page)
    await press(page, 'See all shortcuts')
    const list = page.getByRole('dialog', { name: 'Shortcuts' })
    for (const { title, lines } of keyGroups) {
      await expect(list.getByRole('heading', { name: title })).toBeVisible()
      for (const line of lines) {
        const row = list.locator('.shortcuts-line', { has: page.getByText(line.words, { exact: true }) })
        await expect(row.locator('kbd')).toHaveText(capsOfLine(line))
      }
    }
    expect(await list.locator('.shortcuts').evaluate((one) => one.scrollHeight - one.clientHeight)).toBe(0)
    await expectNoBarriers(page, '.dialog-frame')
    expect(said).toEqual([])
    await picture(page, name)
    await page.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
  })
}

test('keys do what the list says, and nothing while somebody types or something is open', async ({ page }) => {
  await openGallery(page)
  await press(page, 'Let shortcuts count')
  const last = lastDone(page)
  await page.keyboard.press('s')
  await expect(last).toHaveText('status')
  await page.keyboard.press('g')
  await page.keyboard.press('a')
  await expect(last).toHaveText('all')
  // After G a letter that leads nowhere is used up.
  await page.keyboard.press('g')
  await page.keyboard.press('s')
  await page.keyboard.press('p')
  await expect(last).toHaveText('priority')

  const title = page.getByRole('textbox', { name: 'Title', exact: true }).first()
  await title.fill('')
  await title.pressSequentially('gw cs/?')
  await expect(title).toHaveValue('gw cs/?')
  await expect(last).toHaveText('priority')
  await page.keyboard.press('Meta+k')
  await expect(last).toHaveText('command')

  await page.getByRole('button', { name: 'Shortcuts count here' }).focus()
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await page.keyboard.press('s')
  await page.keyboard.press('Escape')
  await expect(page.locator('.veil')).toHaveCount(0)
  await expect(last).toHaveText('shortcuts')
})

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: the shortcuts can be read`, async ({ page }) => {
    await openGallery(page, { theme, mode })
    await press(page, 'See all shortcuts')
    await expectNoBarriers(page, '.dialog-frame')
  })
}
