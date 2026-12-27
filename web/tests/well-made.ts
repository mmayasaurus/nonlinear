import { randomUUID } from 'node:crypto'
import { expect, type Page, type Route } from '@playwright/test'
import { kindOf } from '../src/store/calls.ts'
import { isDraftKey, prefOf } from '../src/store/ops.ts'
import type { Call } from '../src/wire/Call.ts'
import { expectNoBarriers } from './gallery.ts'

// What holds for every screen, whatever is on it.

/** The looks in which each screen is tried: a light and a dark one, the smallest window, and the
    font that needs the most room. All eight palettes are only tried on the gallery. */
export const looks = [
  { name: 'Fleece, light', theme: 'fleece', colorScheme: 'light', size: 'usual' },
  { name: 'Black Sheep, dark', theme: 'black-sheep', colorScheme: 'dark', size: 'usual' },
  { name: 'Lexend, in the smallest window', font: 'lexend', colorScheme: 'light', size: 'least' },
] as const

/** All three at once: nothing keeps anybody out, no words are cut off, and all that can be pressed
    is big enough. */
export async function expectWellMade(page: Page) {
  await expectNoBarriers(page)
  await expectNothingCutOff(page)
  await expectBigEnough(page)
}

/** No words are wider or higher than what they stand in, where nothing scrolls. */
export async function expectNothingCutOff(page: Page, what?: string) {
  const cut = await page.evaluate(() => {
    const found: string[] = []
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page')
    for (const one of document.querySelectorAll('body *')) {
      if (one.closest('.unseen, svg, select, input, textarea, [aria-hidden=true]')) continue
      // React Aria puts what only VoiceOver reads into boxes of one pixel.
      if (one.clientWidth <= 1) continue
      const { overflowX, overflowY } = getComputedStyle(one)
      const [wide, high] = [one.scrollWidth - one.clientWidth, one.scrollHeight - one.clientHeight]
      if (wide > 1 && overflowX !== 'auto' && overflowX !== 'scroll') {
        found.push(`${String(wide)} pixels too wide: ${one.outerHTML.slice(0, 160)}`)
      } else if (high > 1 && (overflowY === 'hidden' || overflowY === 'clip')) {
        found.push(`${String(high)} pixels too high: ${one.outerHTML.slice(0, 160)}`)
      }
    }
    return found
  })
  expect(cut, what).toEqual([])
}

/** All that can be pressed in there is at least 24 by 24 pixels. Gives back how many there were. */
export async function expectBigEnough(page: Page, inside = 'body'): Promise<number> {
  const { found, seen } = await page.evaluate((all) => {
    const found: string[] = []
    let seen = 0
    for (const one of document.querySelectorAll(
      ['button', 'input', 'textarea', '[role=link]', 'a'].map((what) => `:is(${all}) ${what}`).join(),
    )) {
      // Links within a line of text may be as low as the line.
      if (one.closest('.markdown p, .markdown li')) continue
      const target = one.closest('label') ?? one
      if (target.closest('[aria-hidden=true], [hidden]') || !target.checkVisibility()) continue
      target.scrollIntoView({ block: 'center' })
      const { x, y, width, height } = target.getBoundingClientRect()
      seen++
      // Not what it measures, but what a press half a pixel within 24 by 24 really hits.
      const [middleX, middleY] = [x + width / 2, y + height / 2]
      const hits = [[-11.5, 0], [11.5, 0], [0, -11.5], [0, 11.5]].every(([dx = 0, dy = 0]) => {
        const hit = document.elementFromPoint(middleX + dx, middleY + dy)
        return hit && (target.contains(hit) || hit.closest('.field-box')?.contains(target))
      })
      if (!hits) found.push(`${String(width)} by ${String(height)}: ${target.outerHTML.slice(0, 160)}`)
    }
    return { found, seen }
  }, inside)
  expect(found).toEqual([])
  return seen
}

/** Whatever a screen changes can be refused, and then somebody has to be able to read why. This
    has the server say no to the next change that the window sends, with a sentence of its own,
    and looks for that sentence: beside what was changed, in a message, or in the list behind
    the bar at the bottom. `change` does in the screen what changes something. What is only kept
    as a draft while somebody types doesn't count as the change.

    Try each thing that a screen can change with it. A screen that shows by itself what isn't
    saved (`useUnsavedHere`) and forgets one kind of it would be quiet otherwise, and nothing else
    would notice. */
export async function expectRefusalIsSaid(page: Page, change: () => Promise<unknown>, { timeout = 10_000 } = {}) {
  const says = `The test said no to this, to see who says so (${randomUUID().slice(0, 8)}).`
  let refused = 0
  const refuse = async (route: Route) => {
    const { op } = route.request().postDataJSON() as Call
    if (refused > 0 || kindOf(op) !== 'changes' || isDraftKey(prefOf(op)?.key ?? '')) return route.fallback()
    refused += 1
    return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: says, detail: null, notice: null }) })
  }
  await page.route('**/v1/call', refuse)
  try {
    await change()
    await expect.poll(() => refused, { message: 'the window sent nothing that changes something', timeout }).toBe(1)
    const sentence = page.getByText(says).first()
    const look = page.locator('.not-saved-bar').getByRole('button', { name: /^Look at/ })
    await expect(sentence.or(look).first(), 'nothing in the window says that this wasn’t saved').toBeVisible({ timeout })
    if (!(await sentence.isVisible())) await look.click()
    await expect(sentence, 'the window says that something isn’t saved, but not why').toBeVisible({ timeout })
  } finally {
    await page.unroute('**/v1/call', refuse)
  }
}
