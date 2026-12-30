import { expect, test, type Page } from '@playwright/test'
import { MOST, openGallery } from './gallery.ts'
import { letters } from './texts.ts'

// Anybody can write a title, a name or a reason, and WebKit takes long for some words of 500
// letters: 20 of them in lines of their own take five seconds. So every part puts what it is
// given into `Words`. `src/gallery/any-parts.tsx` has all places where such a text can stand.

/** Those that took longest of all kinds, each in its own way. */
const HARDEST = ['hebrew and arabic', 'latin and tags', 'vowel signs and bengali']
/** No piece of a word that went through `Words` is as long as this. */
const PIECE = 100

const hard = (kind: string, seed: number) => (letters(0, 500, seed)[kind] ?? '').slice(0, 500)

/** Shows the part with each of these texts in it, and says what of them stands there. */
const show = (page: Page, place: string, texts: string[]) =>
  page.evaluate(
    async ([place, texts, longest]) => {
      const event = (detail: object | null) => window.dispatchEvent(new CustomEvent('gallery-place', { detail }))
      const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      const over = () => document.querySelector('.pop, .veil, .toast') !== null
      // The page draws a change when it gets to it, and on a slow computer two of them at once. Then
      // a part would stay from the last time, and one that takes the focus as it comes wouldn't.
      const holds = (many: number) => (document.querySelector('main')?.childElementCount ?? many) === many
      event(null)
      // What was open fades out.
      do await picture()
      while (over() || !holds(0))
      const began = performance.now()
      event({ place, texts })
      do await picture()
      while (!holds(texts.length))
      const took = Math.round(performance.now() - began)
      const read = () => {
        const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        const range = document.createRange()
        const shown: string[] = []
        while (all.nextNode()) {
          range.selectNodeContents(all.currentNode)
          if (range.getClientRects().length > 0) shown.push(all.currentNode.textContent ?? '')
        }
        // A style can show a text too.
        for (const one of document.body.querySelectorAll('*')) {
          for (const pseudo of ['::before', '::after']) shown.push(getComputedStyle(one, pseudo).content)
        }
        return shown
      }
      const areThere = (shown: string[]) => texts.every((text) => shown.join('').includes(text))
      // What shows a little later: a tooltip, for one. On a slow computer that can be a while.
      const until = performance.now() + 3000
      await picture()
      let shown = read()
      while (!areThere(shown) && performance.now() < until) {
        await picture()
        shown = read()
      }
      return {
        took,
        isOver: over(),
        isThere: areThere(shown),
        // WebKit keeps the pieces of a word together there too, but Firefox takes them apart.
        apart: [...document.querySelectorAll('wbr')].filter((one) =>
          /flex|grid/.test(getComputedStyle(one.parentElement ?? one).display),
        ).length,
        tooLong: shown.flatMap((piece) => piece.split(/\s+/)).filter((word) => word.length > longest).length,
      }
    },
    [place, texts, PIECE] as const,
  )

// Every place shares `<AnyWords>`: check each slot once with the hardest script, and time twenty
// items across all three scripts on two representative slots.
test('every place in every part puts a text that somebody wrote into `Words`', { tag: '@clock' }, async ({ page }) => {
  test.slow()
  await openGallery(page, { only: 'parts' })
  const places = JSON.parse((await page.locator('main').getAttribute('data-places')) ?? '[]') as string[]
  expect(places.length).toBeGreaterThan(50)
  const slowest: [number, string][] = []
  let timed = 0
  for (const place of places) {
    const worst = 'vowel signs and bengali'
    const { isOver, isThere, tooLong, apart } = await show(page, place, [hard(worst, 0)])
    expect.soft({ isThere, tooLong, apart }, `${place}: ${worst}`).toEqual({ isThere: true, tooLong: 0, apart: 0 })
    if (isOver || timed >= 2 || tooLong + apart > 0) continue
    timed++
    for (const kind of HARDEST) {
      const { took } = await show(page, place, Array.from({ length: 20 }, (_, n) => hard(kind, n)))
      slowest.push([took, `${place}: ${kind}`])
    }
  }
  slowest.sort(([one], [other]) => other - one)
  if (process.env['PLACES'] !== undefined) process.stdout.write(`${slowest.slice(0, 12).map(([ms, name]) => `${String(ms).padStart(6)} ms  ${name}`).join('\n')}\n`)
  expect(slowest.filter(([ms]) => ms >= MOST)).toEqual([])
})
