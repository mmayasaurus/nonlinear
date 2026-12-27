import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'

/** Opens one of the screens in `src/gallery/prefs.tsx`, and gives back what the page
    complains about. */
async function open(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'prefs', mode: 'light', show, ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main').or(page.getByRole('dialog')).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const pages = ['Preferences', 'PreferencesOff', 'PreferencesUnasked', 'PreferencesLook']
const dialogs = ['TellMe', 'TellMeOff']

for (const mode of ['light', 'dark'] as const) {
  test(`${mode}: every screen can be read, also in the smallest window`, async ({ page }) => {
    test.slow() // axe looks at each of them
    for (const [width, height] of [[1440, 900], [960, 640]] as const) {
      await page.setViewportSize({ width, height })
      for (const show of [...pages, ...dialogs]) {
        await test.step(`${show}, ${String(width)}`, async () => {
          const said = await open(page, show, { mode })
          await expectNoBarriers(page, dialogs.includes(show) ? '.dialog-frame' : undefined)
          // Nothing stands out at the right, where nobody would find it.
          const wide = await page.evaluate(() =>
            [...document.querySelectorAll('main, .prefs-scroll, .dialog-body')].filter(
              (one) => one.scrollWidth > one.clientWidth,
            ).length,
          )
          expect(wide).toBe(0)
          expect(said).toEqual([])
          page.removeAllListeners()
        })
      }
    }
  })
}

test('a name is saved when its field is left, and an empty one never', async ({ page }) => {
  await open(page, 'Preferences')
  const name = page.getByRole('textbox', { name: 'Your name' })
  await name.fill('   ')
  await name.press('Tab')
  await expect(page.getByText('Your agents have to call you something. Write a name.')).toBeVisible()
  await name.press('Escape')
  await expect(name).toHaveValue('Sam')
  await name.fill('Robin ')
  await name.press('Tab')
  await expect(name).toHaveValue('Robin')
})

test('what the Mac tells is chosen by the keyboard, and is off while nothing answers', async ({ page }) => {
  await open(page, 'Preferences')
  const finished = page.getByRole('switch', { name: 'Somebody finished an issue' })
  await expect(finished).not.toBeChecked()
  await finished.focus()
  await page.keyboard.press('Space')
  await expect(finished).toBeChecked()

  await open(page, 'Preferences', { off: '' })
  await finished.focus()
  await page.keyboard.press('Space')
  await expect(finished).not.toBeChecked()
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
})

test('the Mac isn’t asked before a yes, and Esc is no yes', async ({ page }) => {
  await open(page, 'TellMe')
  const ask = page.getByRole('dialog', { name: 'Should your Mac tell you when an agent needs you?' })
  await expect(ask).toContainText('agent-b got stuck')
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(page.getByText('The Mac would ask now.')).toHaveCount(0)
})
