import { expect, test } from '@playwright/test'
import { expectNoBarriers, palettes } from '../gallery.ts'
import { open, tap } from './phone.ts'

// The phone in every theme, light and dark. It sets colored words on grounds where the Mac has
// none, so the list of rules in src/theme/rules.ts doesn't have all of them.

const shows = ['PhoneAsk', 'PhoneCheckOutside', 'PhoneListWaits', 'PhoneIssueRefused', 'PhoneCrew', 'PhoneCrewOne', 'PhoneInbox', 'PhonePasteOld', 'PhoneSettings']

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: all words can be read`, async ({ page }) => {
    test.slow() // axe looks at ten pages
    for (const show of shows) {
      await test.step(show, async () => {
        await open(page, show, { theme, mode })
        // The iPhone's own bars are only drawn.
        await page.evaluate(() => { for (const one of document.querySelectorAll<HTMLElement>('.phone-frame > [aria-hidden]')) one.hidden = true })
        await expectNoBarriers(page)
      })
    }
    await open(page, 'PhoneRefused', { theme, mode })
    await tap(page, page.locator('.band'))
    await expect(page.getByRole('dialog')).toBeVisible()
    await expectNoBarriers(page, '.sheet-frame')
  })
}
