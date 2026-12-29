import { expect, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, sayHeld } from '../gallery.ts'
import { expectNothingCutOff } from '../well-made.ts'
import { isOnlySlow } from '../said.ts'

// What the tests of all the phone's screens share. The screens stand in the gallery, with made-up
// data: `gallery.html?only=phone&show=PhoneAsk`.

/** The two sizes of an iPhone that count, and what its own bars take of them. */
export const sizes = {
  usual: { width: 390, height: 844, top: 54, bottom: 34 },
  least: { width: 320, height: 568, top: 20, bottom: 0 },
} as const
type Size = keyof typeof sizes

export interface Look {
  size?: Size
  mode?: 'light' | 'dark'
  theme?: string
  font?: string
  /** `large`: the end of the iPhone's usual slider. `largest`: that of its Accessibility. */
  text?: 'large' | 'largest'
}

/** Each screen is looked at in all of these. */
export const looks: (Look & { name: string })[] = [
  { name: 'light', size: 'usual', mode: 'light' },
  { name: 'dark', size: 'usual', mode: 'dark', theme: 'black-sheep' },
  { name: 'the smallest iPhone', size: 'least', mode: 'light', font: 'lexend' },
  { name: 'the smallest iPhone, dark, large letters', size: 'least', mode: 'dark', text: 'large' },
  { name: 'large letters', size: 'usual', mode: 'light', text: 'large' },
  { name: 'the largest letters', size: 'usual', mode: 'light', text: 'largest' },
]

/** Opens one page of the phone, and gives back everything that the browser complains about. */
export async function open(page: Page, show: string, { size = 'usual', mode = 'light', theme = 'fleece', font, text }: Look = {}, more: Record<string, string> = {}, at = ''): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const { width, height } = sizes[size]
  await page.setViewportSize({ width, height })
  const query = new URLSearchParams({ only: 'phone', show, mode, theme, ...(size === 'least' && { size }), ...(font && { font }), ...(text && { text }), ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}${at === '' ? '' : `#${at}`}`)
  await expect(page.locator('.phone')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  // What scrolls says so once it has been measured with these letters.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0)))))
  return said
}

/** What the pages asked for, the oldest first. */
export const asked = (page: Page) => page.evaluate(() => (window as unknown as { called?: string[] }).called ?? [])

/** A press that comes from somewhere else, as a thumb does. What has just come up under a finger
    that stays where it is takes no press, see src/parts/press.ts. */
export async function tap(page: Page, one: Locator) {
  await page.mouse.move(2, 2)
  await one.click()
}

/** The same with the keyboard: what is pressed has the focus then. */
export async function press(page: Page, one: Locator) {
  await one.focus()
  await page.keyboard.press('Enter')
}

/** Somebody else does something meanwhile: on the Mac, or an agent. See `meanwhile` in
    src/gallery/phone.tsx. */
export const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)

/** The page itself has the focus: Tab goes on in it, and VoiceOver reads on from there. */
export const expectOnPage = (page: Page) => expect(page.getByRole('main')).toBeFocused()

/** A sheet that has been there for a minute, and from now on the clock of the page stands still. In
    the first half second after it came up, a timer of React Aria gives it a focus that was lost.
    Nobody reads that fast, and a test would pass by it. Needs `page.clock.install()`. */
export async function readSheet(page: Page) {
  await expect(page.locator('.sheet')).toBeVisible()
  await page.clock.pauseAt(Date.now() + 60_000)
}

/** The lines of one group of a list, below the title that begins so. They stand in one flat list,
    so that a line that goes to another group stays the same one. */
export const inGroup = (page: Page, name: string) => page.locator(`xpath=//li[@data-key][preceding-sibling::li[h2][1][starts-with(normalize-space(.), "${name}")]]`)

/** Words whose own field has gone. */
export const wereWriting = (page: Page) => page.getByRole('region', { name: 'You were writing' })

/** Everything that can be pressed has 44 by 44 pixels, and a press on the edge of those lands on
    it. Links within a text that somebody wrote may be as low as their line. */
export async function expectForFingers(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const found: string[] = []
    // What lies behind a sheet can't be pressed as long as that is there.
    const within = document.querySelector('.sheet-frame') ?? document.querySelector('.phone')
    const all = within?.querySelectorAll<HTMLElement>(':is(button, a, input, textarea, video, [role=link], [role=button], [role=tab], [role=radio], [role=switch], [role=checkbox])')
    for (const one of all ?? []) {
      // React Aria puts a button of one pixel into each sheet, for VoiceOver alone.
      if (one.matches('button[aria-label=Dismiss]')) continue
      if (one.closest('.markdown, [aria-hidden=true], [hidden]') || !one.checkVisibility({ visibilityProperty: true })) continue
      // The box around a field is what a finger aims at, and so is the label of a switch.
      const target = one.closest<HTMLElement>('.field-box, label') ?? one
      if (one.matches('input') && target === one && one.getBoundingClientRect().width <= 1) continue
      target.scrollIntoView({ block: 'center' })
      const { x, y, width, height } = target.getBoundingClientRect()
      const says = `${String(Math.round(width))} by ${String(Math.round(height))}: ${one.outerHTML.slice(0, 160)}`
      if (width < 43.9 || height < 43.9) { found.push(says); continue }
      const [middleX, middleY] = [x + width / 2, y + height / 2]
      for (const [dx, dy] of [[-21, 0], [21, 0], [0, -21], [0, 21]] as const) {
        const hit = document.elementFromPoint(middleX + dx, middleY + dy)
        if (!hit || !(target.contains(hit) || hit.contains(target))) { found.push(`something lies over it, ${says}`); break }
      }
    }
    return found
  })).toEqual([])
}

/** No words and nothing to press stand under the notch, behind the home bar or beside the
    screen. What scrolls is brought up first: nothing may be out of reach. */
export async function expectInSight(page: Page, { size = 'usual' }: Look = {}, keyboard = 0) {
  const { width, height, top, bottom } = sizes[size]
  await expect.poll(() => page.evaluate(({ width, height, top, below }) => {
    const found: string[] = []
    const within = document.querySelector('.sheet-frame') ?? document.querySelector('.phone')
    for (const one of within?.querySelectorAll<HTMLElement>('*') ?? []) {
      if (one.closest('.unseen, [aria-hidden=true], [hidden], svg *') || !one.checkVisibility({ visibilityProperty: true })) continue
      const hasWords = [...one.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '')
      if (!hasWords && !one.matches('button, a, input, textarea, img, video')) continue
      one.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const own = one.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(one)
      const words = hasWords ? range.getBoundingClientRect() : own
      // The box of the letters is higher than their line, where the lines stand close.
      const [top_, bottom] = getComputedStyle(one).display === 'inline' ? [words.top, words.bottom] : [Math.max(own.top, words.top), Math.min(own.bottom, words.bottom)]
      const box = { left: words.left, right: words.right, top: top_, bottom, width: words.width, height: bottom - top_ }
      if (box.width <= 1 || box.height <= 1) continue
      // More than what fits can only be read by scrolling, so its beginning counts.
      const isTall = box.height > height - top - below
      if (box.left < -1 || box.right > width + 1 || box.top < top - 1 && !isTall || (!isTall && box.bottom > height - below + 1)) {
        found.push(`${[box.left, box.top, box.right, box.bottom].map(Math.round).join(', ')}: ${one.outerHTML.slice(0, 140)}`)
      }
    }
    return found
  }, { width, height, top, below: keyboard > 0 ? keyboard : bottom })).toEqual([])
}

/** The field that is written in stands wholly between the notch and the keyboard. The gallery's
    keyboard is as high as an iPhone's of that size. */
export const keyboards = { usual: 292, least: 260 }
export async function expectAboveKeyboard(page: Page, field: Locator, size: 'usual' | 'least') {
  await field.click()
  await expect(field).toBeFocused()
  await expectUncovered(field, size)
}

/** The same for something to press beside it. A slow computer may move it a moment later. */
export async function expectUncovered(one: Locator, size: 'usual' | 'least') {
  await expect.poll(async () => {
    const box = await one.boundingBox()
    if (!box) return 'It isn’t there.'
    const isBelowNotch = box.y >= sizes[size].top - 1
    return isBelowNotch && box.y + box.height <= sizes[size].height - keyboards[size] ? 'in sight' : `from ${String(box.y)} to ${String(box.y + box.height)}`
  }).toBe('in sight')
}

/** All of it, for one page. `inside`: what lies over the page, such as a sheet. */
export async function expectMadeForAPhone(page: Page, look: Look, inside?: string) {
  // The iPhone's own bars are only drawn, and axe can't tell that nothing of ours is under them.
  // Nor can it tell what a camera sees. The words over that stand on a veil: white on it has more
  // than 9 to 1 even over a white picture.
  await page.evaluate(() => { for (const one of document.querySelectorAll<HTMLElement>('.phone-frame > [aria-hidden], .scan-sees')) one.hidden = true })
  await expectNoBarriers(page, inside)
  await expectNothingCutOff(page)
  await expectForFingers(page)
  await expectInSight(page, look)
}
