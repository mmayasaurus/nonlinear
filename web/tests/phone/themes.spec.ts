import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes, wear } from '../gallery.ts'
import { open, tap } from './phone.ts'

// The phone in every theme, light and dark. It sets colored words on grounds where the Mac has
// none, so the list of rules in src/theme/rules.ts doesn't have all of them.

const shows = ['PhoneAsk', 'PhoneCheckOutside', 'PhoneListWaits', 'PhoneIssueRefused', 'PhoneCrew', 'PhoneCrewOne', 'PhoneInbox', 'PhonePasteOld', 'PhoneSettings']

async function expectAllPalettes(page: Page, inside?: string) {
  for (const [index, { theme, mode }] of palettes.entries()) {
    await wear(page, theme, mode)
    await expectNoBarriers(page, inside, { onlyColors: index > 0 })
  }
}

test('every theme, light and dark: all words can be read', async ({ page }) => {
  test.setTimeout(180_000) // axe looks at ten pages across all twelve palettes
  for (const show of shows) {
    await test.step(show, async () => {
      await open(page, show, palettes[0])
      // The iPhone's own bars are only drawn.
      await page.evaluate(() => { for (const one of document.querySelectorAll<HTMLElement>('.phone-frame > [aria-hidden]')) one.hidden = true })
      await expectAllPalettes(page)
    })
  }
  await test.step('PhoneRefused', async () => {
    await open(page, 'PhoneRefused', palettes[0])
    await tap(page, page.locator('.band'))
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectAllPalettes(page, '.sheet-frame')
  })
})
