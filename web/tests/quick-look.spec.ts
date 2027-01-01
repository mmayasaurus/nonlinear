import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, openGallery, openStill, twoPalettes, until } from './gallery.ts'

// A look at an issue with Space, over the list and the board. `real.spec.ts` tries it with what a
// server has, from the command menu and in My issues.

const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
const look = (page: Page, id: string) => page.getByRole('region', { name: `A look at ${id}` })
const anyLook = (page: Page) => page.locator('.look')
/** For a clock that stands still. */
const shows = (page: Page, id: string) => until(page, () => expect(look(page, id)).toBeVisible({ timeout: 100 }))
const isGone = (page: Page) => until(page, () => expect(anyLook(page)).toHaveCount(0, { timeout: 100 }))
const hasFocus = (page: Page, id: string) => until(page, () => expect(row(page, id)).toBeFocused({ timeout: 100 }))
const others = (page: Page, issue: string, field: string, to: unknown) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what: { issue }, changes: [{ field, from: null, to }] }])
const sent = (page: Page) => page.evaluate(() => window.gallery.sent.flat().map(({ what, changes }) => `${'issue' in what ? what.issue : '?'} ${changes.map(({ field, to }) => `${field} ${JSON.stringify(to)}`).join()}`))

test.use({ viewport: { width: 1280, height: 1000 } })

test('pressed once it stays, held it goes with the key, and every key of the row is for the issue that shows', async ({ page }) => {
  await openStill(page, { only: 'issues' })
  await row(page, 'TST-21').focus()
  await page.clock.runFor(500)
  await page.keyboard.press('Space')
  await shows(page, 'TST-21')
  await expect(look(page, 'TST-21')).toContainText('Keep trying, or hand it over?')
  await expect(look(page, 'TST-21')).toContainText('It stops after the first page every time.')
  // It takes no focus, chooses nothing, and has nothing to write in. The mouse can open and close it.
  await hasFocus(page, 'TST-21')
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(anyLook(page).locator('input, textarea, [contenteditable]')).toHaveCount(0)

  await page.keyboard.press('ArrowDown')
  await shows(page, 'TST-14')
  await expect(anyLook(page)).not.toContainText('hand it over?')
  await page.keyboard.press('p')
  await until(page, () => expect(page.getByRole('menuitemradio', { name: 'Low' })).toBeVisible({ timeout: 100 }))
  await expect(anyLook(page)).toHaveCount(1)
  await page.clock.runFor(1_500)
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await until(page, () => expect(anyLook(page)).toContainText('Low', { timeout: 100 }))
  expect(await sent(page)).toEqual(['TST-14 priority 4'])

  // Esc closes only this: what is chosen stays chosen.
  await hasFocus(page, 'TST-14')
  await page.clock.runFor(500)
  await page.keyboard.press('x')
  await page.keyboard.press('Escape')
  await isGone(page)
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('1 issue selected')
  await hasFocus(page, 'TST-14')

  // What doesn't fit can be read without a mouse, and the way back is the same as anywhere.
  await page.setViewportSize({ width: 1280, height: 640 })
  await page.keyboard.press('Space')
  await shows(page, 'TST-14')
  await until(page, () => expect(anyLook(page).getByRole('group')).toHaveAttribute('tabindex', '0', { timeout: 100 }))
  await page.keyboard.press('Tab')
  await expect(anyLook(page).getByRole('group')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await hasFocus(page, 'TST-14')
  await page.clock.runFor(500)
  await page.keyboard.press('Space')
  await isGone(page)

  // Held, it repeats, and goes when it is let go.
  await page.keyboard.down('Space')
  await shows(page, 'TST-14')
  await page.clock.runFor(500)
  await page.keyboard.down('Space')
  await expect(look(page, 'TST-14')).toBeVisible()
  await page.keyboard.up('Space')
  await isGone(page)

  await page.keyboard.press('Space')
  await shows(page, 'TST-14')
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.gallery.opened)).toEqual(['TST-14'])
})

test('it never goes over to another issue by itself, and no key counts on a line that nobody has seen', async ({ page }) => {
  await openStill(page, { only: 'issues', layout: 'board', finished: 'none', hand: '' })
  await row(page, 'TST-17').focus()
  await page.clock.runFor(500)
  await page.keyboard.press('Space')
  await shows(page, 'TST-17')
  // An agent finishes it, and the next card gets the focus.
  await others(page, 'TST-17', 'status', 7)
  await isGone(page)
  await hasFocus(page, 'TST-23')
  await page.keyboard.press('Space')
  await page.keyboard.press('Alt+ArrowRight')
  await page.clock.runFor(500)
  await expect(anyLook(page)).toHaveCount(0)
  expect(await sent(page)).toEqual([])
  // Two columns on the way are one change, and the look makes room for it.
  await page.keyboard.press('Space')
  await shows(page, 'TST-23')
  await page.keyboard.down('Alt')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await isGone(page)
  expect(await sent(page)).toEqual([])
  await page.keyboard.up('Alt')
  expect(await sent(page)).toHaveLength(1)
  await hasFocus(page, 'TST-23')
  // Somebody reads in it when it goes: the keys go back to the lists, and rest for what nobody has seen.
  await page.clock.runFor(500)
  await page.keyboard.press('Space')
  await shows(page, 'TST-23')
  await page.keyboard.press('Tab')
  await expect(anyLook(page).getByRole('group')).toBeFocused()
  await others(page, 'TST-23', 'status', 7)
  await isGone(page)
  await until(page, () => expect(page.locator('[data-issue]:focus')).toHaveCount(1, { timeout: 100 }))
  await page.keyboard.press('Enter')
  expect(await page.evaluate(() => window.gallery.opened)).toEqual([])
  // Whoever goes somewhere else has left it.
  await page.clock.runFor(500)
  await page.keyboard.press('Space')
  await until(page, () => expect(anyLook(page)).toHaveCount(1, { timeout: 100 }))
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await isGone(page)
})

test('where a card can’t go by keys a message says why, once', async ({ page }) => {
  await openStill(page, { only: 'issues', layout: 'board', hand: '' })
  const view = (now: Record<string, unknown>) => page.evaluate((next) => {
    window.gallery.give({ view: next })
  }, now)
  const says = async (words: string) => {
    await until(page, () => expect(page.getByText(words)).toHaveCount(1, { timeout: 100 }))
    await hasFocus(page, 'TST-17')
  }
  await view({ sortBy: 'priority' })
  await row(page, 'TST-17').focus()
  await page.clock.runFor(500)
  await page.keyboard.down('Alt')
  await page.keyboard.down('ArrowDown')
  await page.keyboard.down('ArrowDown')
  await says('The most urgent ones come first')
  // Also while it is held, and it still goes to another column.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowUp')
  await says('The most urgent ones come first')
  expect(await sent(page)).toEqual([])
  await page.keyboard.up('Alt')
  expect(await sent(page)).toHaveLength(1)
  await view({ groupBy: 'priority' })
  await until(page, () => expect(row(page, 'TST-17')).toBeVisible({ timeout: 100 }))
  await row(page, 'TST-17').focus()
  await page.clock.runFor(500)
  await page.keyboard.press('Alt+ArrowRight')
  await says('Cards move when they are grouped by status.')
  expect(await sent(page)).toHaveLength(1)
})

for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: in the smallest window it stands in sight, reads well, and never over its row`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    for (const [layout, keys] of [['list', ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'End']], ['board', ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowLeft']]] as const) {
      await openGallery(page, { only: 'issues', theme, mode, layout })
      await expect(row(page, 'TST-21')).toBeVisible()
      await page.waitForTimeout(500)
      await row(page, layout === 'list' ? 'TST-21' : 'TST-17').focus()
      // Not let go: on a busy computer that can come late, and then it counts as held.
      await page.keyboard.down('Space')
      await expect(anyLook(page)).toBeVisible()
      for (const key of ['', ...keys]) {
        if (key !== '') await page.keyboard.press(key)
        await expect(async () => {
          const [its, over] = await page.evaluate(() => {
            const at = document.activeElement
            const there = document.querySelector('.look')
            if (there?.getAttribute('aria-label') !== `A look at ${at?.getAttribute('data-issue') ?? 'nothing'}`) throw new Error('It shows another one')
            return [at, there].map((one) => one?.getBoundingClientRect().toJSON() as DOMRect)
          })
          if (!its || !over) throw new Error('Nothing shows')
          const isClear = over.top >= its.bottom || over.bottom <= its.top || over.left >= its.right || over.right <= its.left
          expect(isClear, `${layout}, after ${key}`).toBe(true)
          expect(Math.min(over.left, over.top, 960 - over.right, 640 - over.bottom)).toBeGreaterThanOrEqual(0)
          expect(Math.min(over.width, over.height - 180)).toBeGreaterThan(0)
        }).toPass({ timeout: 5_000 })
      }
      // At the end: it hides the page for a moment, and the row loses the focus by that.
      await expectNoBarriers(page, '.look')
      if (layout === 'list') {
        // And the one with an open question, which has a ground of its own.
        await page.keyboard.up('Space')
        await openGallery(page, { only: 'issues', theme, mode, layout })
        await row(page, 'TST-21').focus()
        await page.keyboard.down('Space')
        await expect(look(page, 'TST-21').getByRole('region', { name: 'agent-c is asking' })).toBeVisible()
        await expectNoBarriers(page, '.look')
      }
      await page.keyboard.up('Space')
    }
  })
}
