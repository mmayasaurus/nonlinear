import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page } from '@playwright/test'
import { themes } from '../src/theme/palettes.ts'
import { isOnlySlow } from './said.ts'

/** The Macs of GitHub have three cores, and share them with others. */
export const isCI = process.env['CI'] !== undefined

/** So long the page may stand still for a text, in milliseconds. What the tests look for are texts
    that hold it up for many seconds. A slow Mac can take a second and a half for one that takes
    half a second here, so on GitHub there is three times as much. Here nobody waits longer. */
export const MOST = isCI ? 3_000 : 1_000

/** Keep the first look and, for layouts, the one with the least room for words. */
export function inLooks<const T extends readonly unknown[]>(all: T, hardest?: number): T[number][] {
  if (process.env['NO_EXTRA_LOOKS'] !== 'true') return all.slice()
  return all.filter((_, index) => index === 0 || index === hardest)
}

/** One side of each theme. */
export const palettes = inLooks(themes.flatMap(({ id }) =>
  (['light', 'dark'] as const).map((mode) => ({ theme: id, mode })),
))

/** One light and one dark palette, for screens that have no colors of their own. */
export const twoPalettes = palettes.filter(({ theme, mode }) =>
  (theme === 'fleece' && mode === 'light') || (theme === 'black-sheep' && mode === 'dark'),
)

/** Puts another palette on a gallery page that is open already, and updates its address too. */
export async function wear(page: Page, theme: string, mode: 'light' | 'dark') {
  await page.evaluate(([theme, mode]) => {
    const url = new URL(location.href)
    url.searchParams.set('theme', theme)
    url.searchParams.set('mode', mode)
    history.replaceState(null, '', url)
    document.documentElement.dataset['theme'] = `${theme}-${mode}`
  }, [theme, mode] as const)
  await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${mode}`)
}

/** What the page prints when a press was held back, see src/parts/press.ts. */
export const HELD = 'A press was held back'

/** A made-up paste writes nothing. It says whether the field was allowed to take it. */
export function paste(page: Page, names: string[], at = 'body', words?: string) {
  return page.evaluate(({ names, at, words }) => {
    const data = new DataTransfer()
    for (const name of names) data.items.add(new File(['x'], name, { type: 'image/png' }))
    if (words !== undefined) data.setData('text/plain', words)
    return document.querySelector(at)?.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  }, { names, at, words })
}

/** A press on what has just come up under a pointer that hasn't moved does nothing, and
    neither does the second half of a double press. A test that presses the same place again
    at once is no different from a hand. So each such press is said here, and nobody has to
    look for long why a click did nothing: move the pointer away first, or let 1.5 seconds go
    by with `page.clock.runFor(1500)`. */
export async function sayHeld(page: Page) {
  await page.addInitScript((words) => {
    window.addEventListener('nonlinear-press-held', (event) => {
      const { why, on } = (event as CustomEvent<{ why: string; on: string }>).detail
      console.info(`${words} (${why}): ${on}`)
    })
  }, HELD)
}

/** Every press that was held back since the page opened, as "came up: Continue". */
export function heldIn(said: readonly string[]): string[] {
  return said.flatMap((line) => (line.includes(HELD) ? [line.slice(line.indexOf('(') + 1).replace('): ', ': ')] : []))
}

/** The current log sink for a page that opens the gallery more than once. */
const galleryListening = new WeakMap<Page, { said: string[]; quiet: boolean }>()

/** Opens the gallery, and gives back everything that the page complains about. */
export async function openGallery(page: Page, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  const quiet = look['only'] === 'press'
  const existing = galleryListening.get(page)
  if (existing) {
    existing.said = said
    existing.quiet = quiet
  } else {
    const state = { said, quiet }
    galleryListening.set(page, state)
    await sayHeld(page)
    page.on('console', (message) => {
      if (!isOnlySlow(message)) state.said.push(`${message.type()}: ${message.text()}`)
      // Where held presses are what is tried, nobody has to read each one.
      if (message.text().startsWith(HELD) && !state.quiet) console.log(`    ${message.text()}`)
    })
    page.on('pageerror', (error) => state.said.push(`error: ${error.message}`))
    page.on('requestfailed', (request) => state.said.push(`failed: ${request.url()}`))
  }
  const query = new URLSearchParams({ mode: 'light', ...look })
  await page.goto(
    `http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`,
  )
  const standalone = look['only'] === 'rooms' || look['only'] === 'chats'
  await expect(standalone ? page.getByRole('main') : page.getByRole('heading', { name: 'Gallery' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

/** The same, and then the clock of the page stands still. It only goes on by `until` and by
    `page.clock.runFor`. After something has closed by itself, the keys rest for 0.4 seconds, and
    on a busy Mac a test alone can take that long. */
export async function openStill(page: Page, look: Record<string, string> = {}) {
  await page.clock.install()
  const said = await openGallery(page, look)
  await page.clock.pauseAt(Date.now() + 60_000)
  return said
}

/** Goes on from picture to picture until this is so. That is a moment for the page, and by far
    not so long that the keys are heard again. */
export async function until(page: Page, isSo: () => Promise<unknown>) {
  let took = 0
  await expect(async () => {
    await page.clock.runFor(8)
    took += 8
    await isSo()
  }).toPass({ intervals: [5] })
  expect(took, 'so many milliseconds for the page').toBeLessThan(300)
}

/** Something happens while somebody types, and takes away what they type in. These letters come
    right behind it, and `\n` is Enter. Then they come after the page has drawn it, which
    `isDrawn` looks for: until then the field is still there, and rightly takes them. And they come
    while the keys rest, for 0.4 seconds after that. The page's clock stands still for all of it,
    so a slow computer types neither before the one nor after the other. Only with
    `page.clock.install()`. */
export async function typeBehind(page: Page, happens: () => Promise<unknown>, isDrawn: () => Promise<unknown>, letters: string) {
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
  await happens()
  await until(page, isDrawn)
  await page.keyboard.type(letters)
  await page.clock.runFor(450)
  await page.clock.resume()
}

export const undoToast = (page: Page) => page.getByRole('region', { name: 'Messages', exact: true }).getByRole('button', { name: 'Undo', exact: true })

/** Goes to a button and presses it, as somebody with a keyboard does. */
export async function enter(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).focus()
  await page.keyboard.press('Enter')
}

type Node = Awaited<ReturnType<AxeBuilder['analyze']>>['incomplete'][number]['nodes'][number]

function isShort({ any }: Node): boolean {
  return any.some(({ data }) => {
    const { messageKey } = (data ?? {}) as { messageKey?: string }
    return messageKey === 'shortTextContent' || messageKey === 'nonBmp'
  })
}

/** Why axe couldn't tell, and what lies in its way: a computer that shows it differently is often
    not the one that somebody sits at. */
function why({ any }: Node): string {
  return any
    .map(({ data, relatedNodes }) => {
      const { messageKey } = (data ?? {}) as { messageKey?: string }
      return [messageKey, ...(relatedNodes ?? []).map(({ html }) => html.slice(0, 120))].join(' ')
    })
    .join(', ')
}

/** Half out of sight, at the edge of something that scrolls. */
function isCut(page: Page, { target }: Node): Promise<boolean> {
  return page.locator(target.join(' ')).evaluate((one) => {
    // Its box, and its lines: the letters of a line reach out of a box that is tight around them.
    const lines = document.createRange()
    lines.selectNodeContents(one)
    const all = [one.getBoundingClientRect(), ...lines.getClientRects()]
    const [top, bottom] = [Math.min(...all.map((it) => it.top)), Math.max(...all.map((it) => it.bottom))]
    for (let box = one.parentElement; box; box = box.parentElement) {
      if (box.scrollHeight <= box.clientHeight || getComputedStyle(box).overflowY !== 'auto') continue
      const edge = box.getBoundingClientRect()
      return top < edge.top || bottom > edge.bottom
    }
    return false
  })
}

/** Until nothing moves any more, for two seconds at most: something may turn for as long as it is
    there. On a slow computer the letters come late. Their lines get shorter, and rows move up. */
async function standsStill(page: Page) {
  const places = () =>
    page.evaluate(async () => {
      await document.fonts.ready
      return Array.from(document.querySelectorAll('body *'), (one) => {
        const { top, left, width, height } = one.getBoundingClientRect()
        return [top, left, width, height].map(Math.round).join(' ')
      }).join()
    })
  let before = await places()
  for (let same = 0, i = 0; same < 3 && i < 40; i++) {
    await new Promise((done) => setTimeout(done, 50))
    const now = await places()
    same = now === before ? same + 1 : 0
    before = now
  }
}

/** All that axe looks at whose answer goes by the colors: words on their ground, and links in a
    line of text that nothing but their color tells apart. */
const COLOR_RULES = ['color-contrast', 'link-in-text-block']

/** No barriers, and nothing of which axe can't tell whether its colors will do. With `onlyColors`
    it asks only what goes by the colors: for a page that was looked at whole in another theme. */
export async function expectNoBarriers(page: Page, inside?: string, { onlyColors = false } = {}) {
  // A page that doesn't wear the theme it is asked for would be the same one in each of them.
  const asked = new URL(page.url()).searchParams
  const [theme, mode] = [asked.get('theme'), asked.get('mode')]
  if (theme !== null && (mode === 'light' || mode === 'dark')) await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${mode}`)
  // What fades in is hard to read for a moment.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((one) => one.effect?.getComputedTiming().endTime !== Infinity)
        .map((one) => one.finished),
    ),
  )
  // axe gives up on words that lie over several things of the page behind them, although
  // what opens has a ground of its own. So the page behind goes away meanwhile, but not
  // what is looked at: toasts are a part of the page.
  const showOnly = (what: string | undefined) =>
    page.evaluate((selector) => {
      const root = document.getElementById('root')
      if (root) root.style.visibility = selector ? 'hidden' : ''
      for (const one of document.querySelectorAll<HTMLElement>(selector ?? '[data-looked-at]')) {
        one.style.visibility = selector ? 'visible' : ''
        one.toggleAttribute('data-looked-at', selector !== undefined)
      }
    }, what)
  const look = async () => {
    // What React Aria has just read out stays in the page for seven seconds, also if the button that
    // it was about is gone.
    // The words of a PDF are ink on a canvas. Over them lie the same ones without a color, to mark.
    const axe = new AxeBuilder({ page }).exclude('[data-live-announcer]').exclude('.pdf-text')
    if (onlyColors) axe.withRules(COLOR_RULES)
    if (inside) {
      axe.include(inside)
      await showOnly(inside)
    }
    // The letter in a portrait is a picture, and VoiceOver passes over it. To axe it is a word that
    // the name of its button lacks.
    const letters = (visibility: string) => page.locator('svg.portrait[aria-hidden="true"] > text').evaluateAll((all, to) => {
      for (const one of all) (one as SVGElement).style.visibility = to
    }, visibility)
    await letters('hidden')
    // The field above steers such a list with the arrows, and that scrolls it. axe knows this of a
    // combo box, but not of a search field.
    const steered = await page.evaluate(() => [...document.querySelectorAll('input[aria-controls]')].map((one) => `id="${one.getAttribute('aria-controls') ?? ''}"`))
    const { violations: found, incomplete, passes } = await axe.analyze()
    const violations = found.filter(({ id, nodes }) => id !== 'scrollable-region-focusable'
      || !nodes.every(({ html }) => html.includes('role="listbox"') && steered.some((list) => html.includes(list))))
    await letters('')
    if (inside) await showOnly(undefined)
    // Of a single letter, an arrow or a ⌘ axe can't tell whether it is text. The colors that
    // those have are in themes.test.ts.
    const unsure: string[] = []
    for (const { id, nodes } of incomplete.filter(({ id }) => COLOR_RULES.includes(id))) {
      for (const node of nodes) if (!isShort(node) && !(await isCut(page, node))) unsure.push(`${id}: ${node.html} (${why(node)})`)
    }
    return { violations, passes, unsure }
  }
  let { violations, passes, unsure } = await look()
  if (unsure.length > 0) {
    // It may have been looked at while it was still being arranged.
    await standsStill(page)
    ;({ violations, passes, unsure } = await look())
  }
  const short = (found: typeof violations) =>
    found.flatMap(({ id, nodes }) => nodes.map(({ html }) => `${id}: ${html.slice(0, 200)}`))
  // It did find words to look at.
  expect(passes.map(({ id }) => id)).toContain('color-contrast')
  expect(short(violations)).toEqual([])
  expect(unsure).toEqual([])
}

/** A Mac counts two presses as a double one if they come this close together. */
const DOUBLE = 500

export async function middle(one: Locator) {
  await one.scrollIntoViewIfNeeded()
  const box = await one.boundingBox()
  if (!box) throw new Error('It is not on the page.')
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
}

/** The pointer goes there, as a hand moves it. */
export async function pointAt(page: Page, one: Locator) {
  const { x, y } = await middle(one)
  await page.mouse.move(x, y)
  return { x, y }
}

/** A press where the pointer is, without moving it. `count`: what the Mac counts it as. */
export async function press(page: Page, count = 1) {
  await page.mouse.down({ clickCount: count })
  await page.mouse.up({ clickCount: count })
}

/** Two presses this far apart, as a hand does them: the pointer stays where it is. */
export async function twice(page: Page, gap: number) {
  await press(page)
  await page.clock.runFor(gap)
  await press(page, gap <= DOUBLE ? 2 : 1)
}

/** Whether the page still draws. One that goes round without end never answers, and everything
    that asks it would wait until the test is over. So this waits for five seconds at most. */
export async function goesOn(page: Page): Promise<boolean> {
  let limit: NodeJS.Timeout | undefined
  const never = new Promise<false>((done) => {
    limit = setTimeout(done, 5000, false)
  })
  const draws = page.evaluate(() => new Promise<true>((done) => {
    requestAnimationFrame(() => {
      done(true)
    })
  }))
  // It is only asked for once. If the page is closed while it goes round, nobody needs the answer.
  const isSo = await Promise.race([draws.catch(() => false), never])
  clearTimeout(limit)
  return isSo
}
