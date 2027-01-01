import { randomUUID } from 'node:crypto'
import { expect, type Page, type Route } from '@playwright/test'
import { kindOf } from '../src/store/calls.ts'
import { isDraftKey, prefOf } from '../src/store/ops.ts'
import type { Call } from '../src/wire/Call.ts'
import { expectNoBarriers, inLooks } from './gallery.ts'

// What holds for every screen, whatever is on it.

/** The looks in which each screen is tried: a light one at full size, and a dark one with the
    font that needs the most room in the smallest window. All sides of all themes are only tried
    on the gallery. */
export const looks = inLooks([
  { name: 'Fleece, light', theme: 'fleece', colorScheme: 'light', size: 'usual' },
  { name: 'Black Sheep, dark, Lexend, in the smallest window', theme: 'black-sheep', font: 'lexend', colorScheme: 'dark', size: 'least' },
] as const)

/** All three at once: nothing keeps anybody out, no words are cut off, and all that can be pressed
    is big enough. */
export async function expectWellMade(page: Page) {
  await expectNoBarriers(page)
  await expectNothingCutOff(page)
  await expectBigEnough(page)
}

/** No words are wider or higher than what they stand in, where nothing scrolls. None stand outside
    of the window where nobody can scroll to them. And what is in a field of one line has room
    in it. */
export async function expectNothingCutOff(page: Page, what?: string, inside = 'body') {
  const cut = await page.evaluate((all) => {
    const found: string[] = []
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page')
    const scrolls = (how: string) => how === 'auto' || how === 'scroll'
    /** How far the words of this one stand outside of the window, if nothing brings them in. */
    const outside = (one: Element): string | undefined => {
      const words = [...one.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
      if (words.length === 0 || !one.checkVisibility({ visibilityProperty: true })) return undefined
      // What stands in something that scrolls can be scrolled to. What is fixed doesn't go with
      // the page, and the page itself only goes right and down.
      let isFixed = false
      for (let box: Element | null = one; box; box = box.parentElement) {
        const { position, overflowX, overflowY } = getComputedStyle(box)
        if (box !== one && box !== document.body && box !== document.documentElement && (scrolls(overflowX) || scrolls(overflowY))) return undefined
        if (position === 'fixed') isFixed = true
      }
      const range = document.createRange()
      for (const [side, far] of [['left', -1], ['top', -1], ['right', 1], ['bottom', 1]] as const) {
        let most = 0
        for (const node of words) {
          range.selectNodeContents(node)
          for (const box of range.getClientRects()) {
            const [at, edge] = side === 'left' || side === 'right' ? [box[side], innerWidth] : [box[side], innerHeight]
            const scrolled = isFixed ? 0 : side === 'left' ? scrollX : side === 'top' ? scrollY : undefined
            // To the right of a page and below it, somebody scrolls. The check of the page above
            // finds what makes it wider than the window.
            if (scrolled === undefined) continue
            most = Math.max(most, far === -1 ? -(at + scrolled) : at - edge)
          }
        }
        if (most > 1) return `${String(Math.round(most))} pixels out of the window at the ${side}: ${one.outerHTML.slice(0, 160)}`
      }
      return undefined
    }
    for (const one of document.querySelectorAll(`:is(${all}) *`)) {
      if (one.closest('.unseen, svg, [aria-hidden=true]')) continue
      if (one instanceof HTMLInputElement) {
        const hasWords = ['text', 'search', 'url', 'email', 'tel', 'number'].includes(one.type)
        const little = one.scrollWidth - one.clientWidth
        if (hasWords && one.checkVisibility() && little > 1) found.push(`${String(little)} pixels too little room for its text: ${one.outerHTML.slice(0, 160)}`)
      }
      if (one.closest('select, input, textarea')) continue
      // The thumb of a slider stands out at the ends of its track, and there is room for that.
      if (one.closest('.slider-track')) continue
      const out = outside(one)
      if (out !== undefined) found.push(out)
      // React Aria puts what only VoiceOver reads into boxes of one pixel.
      if (one.clientWidth <= 1) continue
      // The map is moved and not scrolled: there is always more of it than its frame shows.
      if (one.matches('.react-flow, .react-flow__renderer, .react-flow__pane')) continue
      const { overflowX, overflowY } = getComputedStyle(one)
      const [wide, high] = [one.scrollWidth - one.clientWidth, one.scrollHeight - one.clientHeight]
      // Beside the guide a head goes on over it, by a margin that takes it out of its box.
      const isMeant = [...one.children].some((child) => parseFloat(getComputedStyle(child).marginRight) <= 1 - wide)
      if (wide > 1 && !isMeant && overflowX !== 'auto' && overflowX !== 'scroll') {
        found.push(`${String(wide)} pixels too wide: ${one.outerHTML.slice(0, 160)}`)
      } else if (high > 1 && (overflowY === 'hidden' || overflowY === 'clip')) {
        found.push(`${String(high)} pixels too high: ${one.outerHTML.slice(0, 160)}`)
      }
    }
    return found
  }, inside)
  expect(cut, what).toEqual([])
}

/** All that can be pressed in there is at least 24 by 24 pixels. Gives back how many there were. */
export async function expectBigEnough(page: Page, inside = 'body'): Promise<number> {
  const { found, seen } = await page.evaluate((all) => {
    const found: string[] = []
    let seen = 0
    for (const one of document.querySelectorAll(
      [
        ...['button', 'input', 'textarea', 'select', 'a'],
        ...['link', 'button', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'option', 'tab', 'checkbox', 'radio', 'switch'].map((role) => `[role=${role}]`),
      ]
        .map((what) => `:is(${all}) ${what}`)
        .join(),
    )) {
      // Links within a line of text may be as low as the line.
      if (one.closest('.markdown p, .markdown li')) continue
      // Of a slider or a column edge the handle is what a hand drags. The field in it is only for the keys.
      // Where a color is picked, a press anywhere on the area or the strip counts, not only on the handle.
      const target = one.closest('label, .slider-thumb, .table-resizer, .looks-area, .looks-hue') ?? one
      // What only the keyboard reaches isn't in sight until it has the focus, and counts then.
      // React Aria puts one more "Dismiss" into a dialog that only VoiceOver finds.
      if (target.closest('[aria-hidden=true], [hidden], [inert], .unseen:not(:focus-within), [aria-label=Dismiss][tabindex="-1"]') || !target.checkVisibility({ visibilityProperty: true })) continue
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

/** A draft, or when somebody looked at the Inbox: nobody presses anything for these. */
const isByItself = (key: string) => isDraftKey(key) || key === 'inbox.visited'

/** Whatever a screen changes can be refused, and then somebody has to be able to read why. This
    has the server say no to the next change that the window sends, with a sentence of its own,
    and looks for that sentence: beside what was changed, in a message, or in the list behind
    the bar at the bottom. `change` does in the screen what changes something. What is only kept
    as a draft while somebody types doesn't count as the change, nor does what a window notes by
    itself.

    Try each thing that a screen can change with it. A screen that shows by itself what isn't
    saved (`useUnsavedHere`) and forgets one kind of it would be quiet otherwise, and nothing else
    would notice.

    Afterwards nothing of it is in the way of the next thing that a test does: the list is
    closed, the refused change is let go, and a message that would stay is closed. Only what a
    screen shows by itself stays there, for the screen to end. */
export async function expectRefusalIsSaid(page: Page, change: () => Promise<unknown>, { timeout = 10_000 } = {}) {
  const says = `The test said no to this, to see who says so (${randomUUID().slice(0, 8)}).`
  let refused = 0
  const refuse = async (route: Route) => {
    const { op } = route.request().postDataJSON() as Call
    if (refused > 0 || kindOf(op) !== 'changes' || isByItself(prefOf(op)?.key ?? '')) return route.fallback()
    refused += 1
    return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ stand_down: null, message: says, detail: null, notice: null }) })
  }
  await page.route('**/v1/call', refuse)
  try {
    await change()
    await expect.poll(() => refused, { message: 'the window sent nothing that changes something', timeout }).toBe(1)
    const sentence = page.getByText(says).first()
    const look = page.locator('.not-saved-bar').getByRole('button', { name: /^Review changes?$/ })
    await expect(sentence.or(look).first(), 'nothing in the window says that this wasn’t saved').toBeVisible({ timeout })
    if (!(await sentence.isVisible())) await look.click()
    await expect(sentence, 'the window says that something isn’t saved, but not why').toBeVisible({ timeout })
    // Wherever the sentence was read: if the change is in the window's list, it is let go there.
    const list = page.getByRole('dialog', { name: 'Not saved' })
    if (!(await list.isVisible()) && (await look.isVisible())) await look.click()
    const line = list.getByRole('listitem').filter({ hasText: says })
    if ((await line.count()) > 0) {
      await line.getByRole('button', { name: 'Discard change' }).click()
      await expect(line).toHaveCount(0)
    }
    // The list closes by itself with its last line. If others are left in it, they stay there.
    if ((await list.getByRole('listitem').count()) > 0) {
      await list.getByRole('button', { name: 'Close and keep changes' }).click({ timeout: 1_000 }).catch(() => undefined)
    }
    await expect(list).toHaveCount(0)
    const message = page.locator('.toast[data-stays]').filter({ hasText: says })
    if ((await message.count()) > 0) await message.getByRole('button', { name: 'Close' }).click()
  } finally {
    await page.unroute('**/v1/call', refuse)
  }
}
