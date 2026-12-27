import { expect, type Page } from '@playwright/test'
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
