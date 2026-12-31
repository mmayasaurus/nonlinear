import { expect, test, type Page } from '@playwright/test'
import { MOST, openGallery } from './gallery.ts'
import { letters, oddTexts } from './texts.ts'

// Two texts side by side, of any length and kind. The window with them has to come up fast, and
// all of both can be reached: somebody picks one of them there.
//
// `BOTH=500 npx playwright test tests/both.spec.ts` looks through that many odd texts and says
// how long each of the slowest took.

/** Shows these two, and says for how long nothing else happened, in milliseconds. */
const show = (page: Page, one: string, other: string) =>
  page.evaluate(
    async (texts) => {
      const event = (detail?: string[]) => window.dispatchEvent(new CustomEvent('gallery-both', { detail }))
      const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      event()
      // The last one fades out.
      while (document.querySelector('[role=alertdialog]')) await picture()
      const began = performance.now()
      event(texts)
      await picture()
      return Math.round(performance.now() - began)
    },
    [one, other],
  )

/** Something else on a busy computer can come in between once. */
async function measure(page: Page, one: string, other: string) {
  const took = await show(page, one, other)
  if (took < MOST) return took
  await openGallery(page, { only: 'both' })
  return show(page, one, other)
}

const many = (piece: string, length = 49_000) => piece.repeat(Math.ceil(length / piece.length)).slice(0, length)
/** An ordinary description, and what somebody else made of it: every tenth sentence is new. */
const ordinary = (whose: string) =>
  Array.from({ length: 400 }, (_, i) => {
    const isNew = i % 10 === 3
    return `The ${isNew ? whose : 'agent'} looks at step ${String(i)} again, and says what it found.${i % 5 === 4 ? '\n\n' : ' '}`
  }).join('')

const rows: Record<string, readonly [string, string]> = {
  'a long ordinary description': [ordinary('first one'), ordinary('second one')],
  'one long line': ['a'.repeat(1_000_000), 'b'.repeat(1_000_000)],
  'a long log': [many('2026-12-26 10:12:33 a line of a log\n', 1_000_000), many('2026-12-26 10:12:33 another line\n', 1_000_000)],
  'letters both ways': [many('\u05d0a'), many('\u05d1b')],
  'words both ways': [many('\u05e9\u05dc\u05d5\u05dd hello '), many('\u05e9\u05dc\u05d5\u05dd there ')],
  'very many short sentences': [many('Yes. No. '), many('No. Yes. Yes. ')],
  'an accent on each letter': [many('a\u0301'), many('b\u0301')],
  'one sentence of Thai': [many('\u0e01_\u0e02'), many('\u0e02_\u0e01')],
}
/** An odd text against another one, or against itself with one sentence more, so that most of it
    stands there without a mark. */
const pairs = [
  (text: string) => ({ how: 'all new', one: text, other: `x ${text.slice(1)}` }),
  (text: string) => ({ how: 'one sentence more', one: `${text}. And`, other: `${text}. Then one more` }),
]

test('the window with both texts comes up fast, whatever they are', { tag: '@clock' }, async ({ page }) => {
  const asked = process.env['BOTH']
  const most = Number(asked ?? 10)
  test.setTimeout(120_000 + most * 3_000)
  // The smallest window that the app has.
  await page.setViewportSize({ width: 960, height: 640 })
  await openGallery(page, { only: 'both' })
  const took: [number, string][] = []
  for (const [name, [one, other]] of Object.entries(rows)) took.push([await measure(page, one, other), name])
  const odd: [string, string][] = [0, 12].flatMap((size) =>
    Object.entries(letters(size)).map(([name, text]): [string, string] => [`${name}, words of ${String(size)}`, text]),
  )
  for (const { name, texts } of oddTexts(most)) odd.push([name, texts[0] ?? ''])
  for (const [i, [name, text]] of odd.entries()) {
    // Both ways for each of them take twice as long, and that is only for whoever looks for more.
    for (const pair of asked === undefined ? pairs.slice(i % 2, (i % 2) + 1) : pairs) {
      const { how, one, other } = pair(text)
      took.push([await measure(page, one, other), `${name}, ${how}`])
    }
  }
  const slowest = took.toSorted(([one], [other]) => other - one).map(([ms, name]) => `${String(ms).padStart(6)} ms  ${name}`)
  if (asked !== undefined) process.stdout.write(`${slowest.slice(0, 25).join('\n')}\n`)
  expect(slowest.slice(0, took.filter(([ms]) => ms >= MOST).length)).toEqual([])
})

test('all of both texts can be reached, and what differs is marked further down too', async ({ page }) => {
  await openGallery(page, { only: 'both' })
  const log = Array.from({ length: 3_000 }, (_, i) => `Line ${String(i)} of a log.\n`).join('')
  await show(page, `${log}The end of one.`, `${log}The end of the other.`)
  const one = page.getByRole('group', { name: 'One, the text' })
  const other = page.getByRole('group', { name: 'Other, the text' })
  await expect(one).toContainText('Line 1000 of a log.')
  await expect(one).not.toContainText('Line 2999 of a log.')
  await expect(one).toContainText('This is only the beginning. There are more differences below.')
  await expect(page.locator('mark')).toHaveCount(0)
  const more = one.getByRole('button', { name: /^Show the other [\d,]+ characters$/ })
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(more).toHaveCount(0)
  await expect(one.locator('mark')).toHaveText(['The end of one.'])
  expect(await one.evaluate((box) => box.textContent)).toBe(`${log}The end of one.`)
  // The button is gone, and the keys go on in the text. The other one is as it was.
  await expect(one).toBeFocused()
  await expect(other).not.toContainText('Line 2999 of a log.')
  await other.getByRole('button').click()
  await expect(other.locator('mark')).toHaveText(['The end of the other.'])
})

test('where the browser takes long for each letter, all of it comes in several parts', { tag: '@clock' }, async ({ page }) => {
  await openGallery(page, { only: 'both' })
  const [text, another] = [many('\u05d0a'), many('\u05d1b')]
  await show(page, text, another)
  const one = page.getByRole('group', { name: 'One, the text' })
  const more = one.getByRole('button', { name: /^Show / })
  for (let parts = 1; (await more.count()) > 0; parts++) {
    expect(parts).toBeLessThan(10)
    // The last thing that is said is how much is left.
    const before = await more.textContent()
    // The button comes back to where the pointer rests, and nobody turned a wheel: a hand has
    // to move for that too.
    await page.mouse.move(0, 0)
    const began = await page.evaluate(() => performance.now())
    await more.click()
    if (parts > 1) expect((await page.evaluate(() => performance.now())) - began).toBeLessThan(3 * MOST)
    await expect(one.getByText(before ?? '', { exact: true })).toHaveCount(0)
  }
  expect(await one.evaluate((box) => box.textContent)).toBe(text)
})
