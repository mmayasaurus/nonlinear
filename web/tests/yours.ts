import { expect, type Page } from '@playwright/test'
import { openGallery } from './gallery.ts'

/** Wednesday, December 16, 2026, 2:20 PM in Vienna. The pages of `gallery.html?only=yours` say
    days and hours, so their tests have a day and a place of their own, wherever they run. */
export const NOW = new Date('2026-12-16T14:20:00+01:00')
export const ZONE = 'Europe/Vienna'

/** Opens one of the pages of `src/gallery/yours.tsx`. Its clock begins at `NOW` and goes on. */
export async function openYours(page: Page, show: string, more: Record<string, string> = {}, at = NOW): Promise<string[]> {
  await page.clock.install({ time: at })
  return openGallery(page, { only: 'yours', show, ...more })
}

/** What the page sent, the oldest first. */
export const sent = (page: Page): Promise<unknown[][]> =>
  page.evaluate(() => {
    const calls = document.querySelector('[data-testid=calls]')?.textContent
    return (calls ? JSON.parse(calls) : (window as unknown as { yours: { sent: unknown[][] } }).yours.sent) as unknown[][]
  })

/** It sent this, and nothing else. */
export const expectSent = (page: Page, ...what: unknown[][]) => expect.poll(() => sent(page)).toEqual(what)

/** What somebody else does meanwhile, by its name in the gallery. */
export const others = (page: Page, name: string, ...what: unknown[]) =>
  page.evaluate(([name, what]) => {
    const { does } = (window as unknown as { yours: { does: Record<string, (...what: unknown[]) => void> } }).yours
    if (!does[name]) throw new Error(`Nobody can do "${name}" on this page.`)
    does[name](...what)
  }, [name, what] as const)

/** What the made-up server of the issue does. */
export const server = (page: Page, does: 'lands' | 'refuse') =>
  page.evaluate((does) => {
    ;(window as unknown as { madeUp: Record<string, () => void> }).madeUp[does]?.()
  }, does)

/** It goes away and comes back, on the page of an issue. The other pages have `others(page, 'away', …)`. */
export const serverIsAway = (page: Page, is: boolean) =>
  page.evaluate((is) => {
    ;(window as unknown as { madeUp: { off: (why: string | null) => void } }).madeUp.off(is ? 'Unavailable while Nonlinear isn’t responding' : null)
  }, is)

/** The focus is somewhere on the page, and not lost. */
export const expectFocusKept = (page: Page) => expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')

/** What is open has the keyboard. It is there a moment before that, and a key that is pressed then goes
    nowhere. `only`: so many things are open, one in the other. */
export async function expectKeysInIt(page: Page, only = 1) {
  // The list of fonts that stands on the page only looks like one that is open.
  const open = page.locator('.pop:not(.looks-list-here)')
  await expect(open).toHaveCount(only)
  await expect.poll(() => open.last().evaluate((one) => one.contains(document.activeElement))).toBe(true)
}
