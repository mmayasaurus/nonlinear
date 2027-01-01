import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { JsonValue } from '../src/wire/serde_json/JsonValue.ts'
import { expectNoBarriers, inLooks, twoPalettes } from './gallery.ts'
import { undo } from './keys.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// Many chats on one page, with made-up models: `#many/…` of `gallery.html?only=chats`. How the
// page is made is tried without a browser in `src/screens/chats/layout.test.ts`. Here is what
// somebody sees and does.

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }

const [RUNS, SECOND, YARN, LETTER, CODE, WRITES] = ['How a claim runs out', 'A second opinion', 'Which name fits', 'Thank-you letter', 'How a claim is tested', 'Names for wool colors'] as const

/** Everything that the window says, and each style or script that its policy stops. */
async function open(page: Page, hash: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, sample }) => { console.error(`stopped: ${violatedDirective} ${sample}`) })
  })
  const query = new URLSearchParams({ only: 'chats', mode: 'light', ...look })
  await page.goto('about:blank')
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}#${hash}`)
  await expect(page.getByRole('main').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await expect(page.getByRole('textbox', { name: /^Write to/ }).first()).toBeVisible()
  return said
}
const chat = (at: Page | Locator, name: string) => at.getByRole('region', { name: `Chat: ${name}` })
const line = (at: Page | Locator, name: string) => chat(at, name).getByRole('textbox', { name: /^Write to/ })
const tab = (at: Page | Locator, name: string) => at.getByRole('tab', { name })
const tell = (page: Page, what: string, detail?: string) =>
  page.evaluate(([name, more]) => window.dispatchEvent(new CustomEvent(name ?? '', { detail: more })), [what, detail])
const kept = (page: Page) => page.evaluate(() => (window as unknown as { kept: JsonValue }).kept)
const did = (page: Page) => page.evaluate(() => (window as unknown as { did?: unknown[] }).did ?? [])

interface Box { x: number; y: number; width: number; height: number }
const boxOf = async (page: Page, name: string): Promise<Box> => (await chat(page, name).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
/** Waits until it is so: Dockview puts the chats in their places with the next picture. */
const stands = (page: Page, names: readonly string[], isSo: (...boxes: Box[]) => boolean, what: string) =>
  expect.poll(async () => isSo(...await Promise.all(names.map((name) => boxOf(page, name)))), { message: what }).toBe(true)
const isLeftOf = (a: Box, b: Box) => a.width > 0 && b.width > 0 && a.x + a.width <= b.x
const isAbove = (a: Box, b: Box) => a.height > 0 && b.height > 0 && a.y + a.height <= b.y

/** By the keyboard: "Arrange", and one of its lines. */
async function arrange(page: Page, name: string | RegExp, inside?: string | RegExp) {
  await page.getByRole('button', { name: 'Arrange' }).focus()
  await page.keyboard.press('Enter')
  await choose(page, page.getByRole('menuitem', { name, exact: true }))
  if (inside !== undefined) await choose(page, page.getByRole('menuitem', { name: inside }))
}
/** With the arrows, as everybody does. In a menu with a field to search in, the focus stays in that field. */
async function choose(page: Page, line: Locator) {
  await expect(line).toBeVisible()
  await expect(async () => {
    if (await line.getAttribute('data-focused') === null) await page.keyboard.press('ArrowDown')
    await expect(line).toHaveAttribute('data-focused', { timeout: 50 })
  }).toPass({ intervals: [0] })
  await page.keyboard.press('Enter')
}
/** Takes something with the pointer and holds it there. `at`: a part of the box, from 0 to 1. */
async function carry(page: Page, from: Locator, to: Locator, at: { x: number; y: number }) {
  const start = await from.boundingBox()
  if (!start) throw new Error('There is nothing to take.')
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2 + 12, start.y + start.height / 2 + 9)
  const box = await to.boundingBox()
  if (!box) throw new Error('There is nowhere to go.')
  await page.mouse.move(box.x + box.width * at.x, box.y + box.height * at.y, { steps: 4 })
}
const head = (page: Page, name: string) => chat(page, name).getByRole('heading', { name })
const landing = (page: Page) => page.locator('.chats-lands')

/** Marks the elements of a chat, to see whether they are the same ones later. */
const mark = (page: Page, name: string) => chat(page, name).evaluate((one) => {
  Object.assign(one, { isTheSame: true })
  Object.assign(one.querySelector('textarea') ?? {}, { isTheSame: true })
})
const isTheSame = (page: Page, name: string) => chat(page, name).evaluate((one) => 'isTheSame' in one && 'isTheSame' in (one.querySelector('textarea') ?? {}))

// ---------------------------------------------------------------- Moving

for (const [at, words, isSo] of [
  [{ x: 0.1, y: 0.5 }, `Left of ${SECOND}`, (moved: Box, other: Box) => isLeftOf(moved, other)],
  [{ x: 0.9, y: 0.5 }, `Right of ${SECOND}`, (moved: Box, other: Box) => isLeftOf(other, moved)],
  [{ x: 0.5, y: 0.1 }, `Above ${SECOND}`, (moved: Box, other: Box) => isAbove(moved, other)],
  [{ x: 0.5, y: 0.9 }, `Below ${SECOND}`, (moved: Box, other: Box) => isAbove(other, moved)],
] as const) {
  test(`a chat is moved by its head and by its tab: ${words}`, async ({ page }) => {
    await page.setViewportSize(BIG)
    const said = await open(page, 'many/runs,second/letter')
    // By its tab, one that isn't on the page yet.
    await carry(page, tab(page, LETTER), chat(page, SECOND), at)
    await expect(landing(page)).toContainText(words)
    await page.mouse.up()
    await stands(page, [LETTER, SECOND], isSo, words)
    await expect(landing(page)).toHaveCount(0)
    await expect(tab(page, LETTER)).toHaveAttribute('aria-selected', 'true')
    // By its head, one that is.
    await open(page, 'many/runs,second')
    await carry(page, head(page, RUNS), chat(page, SECOND), at)
    await expect(landing(page)).toContainText(words)
    await page.mouse.up()
    await stands(page, [RUNS, SECOND], isSo, words)
    expect(said).toEqual([])
  })
}

test('the drop preview stands where the chat really lands after moving a docked chat', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second')
  const matches = (preview: Box) => (box: Box) =>
    Math.abs(box.x - preview.x) < 2 && Math.abs(box.y - preview.y) < 2 && Math.abs(box.width - preview.width) < 2 && Math.abs(box.height - preview.height) < 2

  await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.9, y: 0.5 })
  await expect(landing(page)).toContainText(`Right of ${SECOND}`)
  const besidePreview = await landing(page).boundingBox()
  if (!besidePreview) throw new Error('There is no preview.')
  await page.mouse.up()
  await stands(page, [RUNS], matches(besidePreview), 'lands at the beside preview')

  await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.5, y: 0.5 })
  await expect(landing(page)).toContainText(`In the place of ${SECOND}`)
  const insteadPreview = await landing(page).boundingBox()
  if (!insteadPreview) throw new Error('There is no preview.')
  await page.mouse.up()
  await stands(page, [RUNS], matches(insteadPreview), 'lands at the full-room preview')
  expect(said).toEqual([])
})

const picture = (page: Page) => page.evaluate(() => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then))))
/** So much apart at most. The line around one that floats takes a pixel at each side. */
const isSame = (one: Box, other: Box, by = 3) =>
  Math.abs(one.x - other.x) < by && Math.abs(one.y - other.y) < by && Math.abs(one.width - other.width) < by && Math.abs(one.height - other.height) < by

for (const by of ['head', 'tab'] as const) {
  test(`one that will float at the edge is shown where it lands, all of it on the page: by its ${by}`, async ({ page }) => {
    await page.setViewportSize(BIG)
    const said = await open(page, 'many/runs,second/letter')
    const name = by === 'head' ? RUNS : LETTER
    const room = page.locator('.chats-room')
    for (const at of [{ x: 0.95, y: 0.92 }, { x: 0.02, y: 0.01 }]) {
      // The second time it floats already, so it is put back first.
      if (at.x < 0.5) {
        await line(page, name).focus()
        await arrange(page, 'Put it back beside the others')
        await stands(page, [name], ({ height }) => height > 700, 'beside the others')
      }
      await carry(page, by === 'head' ? head(page, name) : tab(page, name), room, at)
      await page.keyboard.down('Shift')
      await expect(landing(page)).toContainText('Floats here')
      const [preview, all] = [await landing(page).boundingBox(), await room.boundingBox()]
      if (!preview || !all) throw new Error('There is no preview.')
      expect(preview.x).toBeGreaterThanOrEqual(all.x - 0.5)
      expect(preview.y).toBeGreaterThanOrEqual(all.y - 0.5)
      expect(preview.x + preview.width).toBeLessThanOrEqual(all.x + all.width + 0.5)
      expect(preview.y + preview.height).toBeLessThanOrEqual(all.y + all.height + 0.5)
      await page.mouse.up()
      await page.keyboard.up('Shift')
      await stands(page, [name], (box) => isSame(box, preview), 'where the preview was')
    }
    expect(said).toEqual([])
  })
}

for (const [what, isShift, changes] of [
  ['the window gets lower', true, (page: Page) => page.setViewportSize({ width: BIG.width, height: BIG.height - 60 })],
  ['the window gets narrower', false, (page: Page) => page.setViewportSize({ width: BIG.width - 120, height: BIG.height })],
  ['another window puts one away', false, async (page: Page) => { await tell(page, 'gallery-kept', JSON.stringify({ ...await kept(page) as object, places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 1, share: 0.5 }] }, last: ['put away'] })) }],
] as const) {
  test(`a chat that is held still is shown where it lands now, after ${what}`, async ({ page }) => {
    await page.setViewportSize(BIG)
    await open(page, 'many/runs,second,yarn/letter')
    await carry(page, tab(page, LETTER), chat(page, SECOND), { x: what.endsWith('narrower') ? 0.4 : 0.7, y: isShift ? 0.8 : 0.5 })
    if (isShift) await page.keyboard.down('Shift')
    await expect(landing(page)).toContainText(isShift ? 'Floats here' : `In the place of ${SECOND}`)
    const before = await landing(page).boundingBox()
    await changes(page)
    await expect.poll(() => landing(page).boundingBox()).not.toEqual(before)
    for (let i = 0; i < 3; i++) await picture(page)
    const preview = await landing(page).boundingBox()
    if (!preview) throw new Error('There is no preview.')
    await expect(landing(page)).not.toContainText('No room here')
    await page.mouse.up()
    await stands(page, [LETTER], (box) => isSame(box, preview), 'where the preview was')
  })
}

test('the only chat on the page can’t float, and nothing says that it will', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs')
  const before = await kept(page)
  await carry(page, head(page, RUNS), chat(page, RUNS), { x: 0.5, y: 0.5 })
  await page.keyboard.down('Shift')
  await picture(page)
  await expect(landing(page)).toHaveCount(0)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  expect(await kept(page)).toEqual(before)
})

test('a chat takes the place of another one, goes into the tabs, and floats', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second/letter')
  await carry(page, tab(page, LETTER), chat(page, SECOND), { x: 0.5, y: 0.5 })
  await expect(landing(page)).toContainText(`In the place of ${SECOND}`)
  await page.mouse.up()
  await expect(chat(page, LETTER)).toBeVisible()
  await expect(chat(page, SECOND)).toBeHidden()
  await expect(tab(page, SECOND)).toHaveAttribute('aria-selected', 'false')
  // Its head to the tabs.
  await carry(page, head(page, LETTER), page.getByRole('tablist'), { x: 0.5, y: 0.5 })
  await expect(page.locator('.chats-held')).toContainText('Only in the tabs')
  await page.mouse.up()
  await expect(chat(page, LETTER)).toBeHidden()
  await expect(tab(page, LETTER)).toBeVisible()
  // With Shift it floats where it is let go.
  await tab(page, SECOND).click()
  await expect(chat(page, SECOND)).toBeVisible()
  await arrange(page, 'Put another chat beside it', LETTER)
  await expect(chat(page, LETTER)).toBeVisible()
  await carry(page, head(page, LETTER), chat(page, SECOND), { x: 0.5, y: 0.2 })
  await page.keyboard.down('Shift')
  await page.mouse.move(700, 300)
  await expect(landing(page)).toContainText('Floats here')
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(chat(page, LETTER).getByRole('button', { name: 'Put it back beside the others' })).toBeVisible()
  // It goes along by its head from then on.
  const before = await boxOf(page, LETTER)
  await carry(page, head(page, LETTER), page.getByRole('main'), { x: 0.6, y: 0.5 })
  await page.mouse.up()
  await stands(page, [LETTER], (box) => Math.abs(box.x - before.x) > 40 && box.width === before.width, 'it floats elsewhere')
  expect(said).toEqual([])
})

test('a floating chat carried over the tabs shows “Only in the tabs” before it is put away', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many', { kept: JSON.stringify({
    v: 1, tabs: [5, 1, 6], places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 1, share: 0.5 }] },
    floats: [{ chat: 6, left: 300, top: 120, width: 480, height: 420 }], windows: [], fills: null, now: 6, last: [],
  }) })
  await stands(page, [LETTER], ({ height }) => height > 0 && height < 500, 'it floats')
  const held = page.locator('.chats-held')
  // Over the room without Shift, the floating chat itself moves along without the held chip.
  await carry(page, head(page, LETTER), chat(page, SECOND), { x: 0.6, y: 0.5 })
  await expect(held).toHaveCount(0)
  await expect(landing(page)).toHaveCount(0)
  // Over the tab row, the held chip appears with “Only in the tabs”.
  const tabsBox = await page.getByRole('tablist').boundingBox()
  if (!tabsBox) throw new Error('There is no tab row.')
  await page.mouse.move(tabsBox.x + tabsBox.width / 2, tabsBox.y + tabsBox.height / 2, { steps: 4 })
  await expect(held).toContainText(LETTER)
  await expect(held).toContainText('Only in the tabs')
  await expect(landing(page)).toHaveCount(0)
  // Outside both the room and the tab row, the held chip stays without “Only in the tabs”.
  const newBtn = await page.getByRole('button', { name: 'New chat', exact: true }).boundingBox()
  if (!newBtn) throw new Error('There is no New chat button.')
  await page.mouse.move(newBtn.x + newBtn.width / 2, newBtn.y + newBtn.height / 2, { steps: 4 })
  await expect(held).toContainText(LETTER)
  await expect(held).not.toContainText('Only in the tabs')
  // Back over the room without Shift, live floating resumes.
  const roomBox = await page.locator('.chats-room').boundingBox()
  if (!roomBox) throw new Error('There is no room.')
  await page.mouse.move(roomBox.x + roomBox.width * 0.5, roomBox.y + roomBox.height * 0.5, { steps: 4 })
  await expect(held).toHaveCount(0)
  // Back over the tab row and release: puts it away into the tabs.
  await page.mouse.move(tabsBox.x + tabsBox.width / 2, tabsBox.y + tabsBox.height / 2, { steps: 4 })
  await expect(held).toContainText('Only in the tabs')
  await page.mouse.up()
  await expect(chat(page, LETTER)).toBeHidden()
  await expect(tab(page, LETTER)).toBeVisible()
  await expect(tab(page, LETTER)).toHaveAttribute('aria-selected', 'false')
  expect(said).toEqual([])
})

test('a dragged chat that goes to the trash ends the drag at once, rests keys, says so, and leaves the other chats alone', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second,yarn')
  await page.clock.pauseAt(Date.now() + 60_000)
  const newChat = page.getByRole('button', { name: 'New chat', exact: true })
  await newChat.focus()
  await expect(newChat).toBeFocused()
  // Drag RUNS (id 5) over the center of SECOND (id 1).
  await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.5, y: 0.5 })
  await expect(landing(page)).toContainText(`In the place of ${SECOND}`)
  await expect(page.locator('.chats-held')).toContainText(RUNS)
  // Another window trashes RUNS before release.
  const before = await kept(page)
  await tell(page, 'gallery-chat-goes', '5')
  await expect(chat(page, RUNS)).toHaveCount(0)
  await expect(landing(page)).toHaveCount(0)
  await expect(page.locator('.chats-held')).toHaveCount(0)
  await expect(page.getByText(`“${RUNS}” isn’t here any more, so nothing was moved.`)).toBeVisible()
  // Action keys rest until a pause has passed.
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
  await page.clock.runFor(500)
  // Releasing over SECOND does not drop or put SECOND away.
  await page.mouse.up()
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(chat(page, YARN)).toBeVisible()
  expect(await kept(page)).toEqual(before)
  // After the pause, action keys work again.
  await expect(newChat).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  expect(said).toEqual([])
})

test('Esc while a chat is held leaves everything as it was', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter')
  await expect(chat(page, RUNS).locator('.chat-head')).toHaveCSS('touch-action', 'none')
  await expect(tab(page, LETTER)).toHaveCSS('touch-action', 'none')
  const before = await kept(page)
  await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.5, y: 0.9 })
  await expect(landing(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(landing(page)).toHaveCount(0)
  await page.mouse.up()
  expect(await kept(page)).toEqual(before)
  // Also when a tab is dragged over itself and cancelled with Esc before the button is let go.
  const box = await tab(page, LETTER).boundingBox()
  if (!box) throw new Error('There is no tab.')
  // Two pixels are too few to carry it, and Esc says no all the same.
  for (const far of [12, 2]) {
    await page.mouse.move(box.x + 12, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + 12 + far, box.y + box.height / 2)
    await expect(page.locator('.chats-held')).toHaveCount(far > 5 ? 1 : 0)
    await page.keyboard.press('Escape')
    await expect(page.locator('.chats-held')).toHaveCount(0)
    await page.waitForTimeout(50)
    await page.mouse.up()
    await expect(chat(page, LETTER)).toBeHidden()
    expect(await kept(page), `${String(far)} pixels`).toEqual(before)
  }
  // A fresh click on that tab afterwards opens it as usual.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height + 40)
  await tab(page, LETTER).click()
  await expect(chat(page, LETTER)).toBeVisible()
})

test('Shift counts at the moment it is pressed or let go, also while the pointer stands still', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second/letter')
  await carry(page, tab(page, LETTER), chat(page, SECOND), { x: 0.9, y: 0.5 })
  await expect(landing(page)).toContainText(`Right of ${SECOND}`)
  await page.keyboard.down('Shift')
  await expect(landing(page)).toContainText('Floats here')
  await page.keyboard.up('Shift')
  await expect(landing(page)).toContainText(`Right of ${SECOND}`)
  await page.keyboard.down('Shift')
  await expect(landing(page)).toContainText('Floats here')
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(chat(page, LETTER).getByRole('button', { name: 'Put it back beside the others' })).toBeVisible()
  // And the other way round: holding Shift over a docking spot without moving docks a floating chat.
  await carry(page, head(page, LETTER), chat(page, SECOND), { x: 0.9, y: 0.5 })
  await expect(landing(page)).toHaveCount(0)
  await page.keyboard.down('Shift')
  await expect(landing(page)).toContainText(`Right of ${SECOND}`)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await stands(page, [SECOND, LETTER], isLeftOf, 'docked at the right')
  expect(said).toEqual([])
})

test('where there is no room it says so, and nothing happens', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'many/runs,second/letter')
  const before = await kept(page)
  await carry(page, tab(page, LETTER), chat(page, SECOND), { x: 0.9, y: 0.5 })
  await expect(landing(page)).toContainText('No room here')
  await page.mouse.up()
  expect(await kept(page)).toEqual(before)
})

test('in a small window that hides some, a chat lands where the page says, and the other one stays', async ({ page }) => {
  for (const way of ['pointer', 'keys'] as const) {
    await page.setViewportSize(BIG)
    await open(page, 'many/runs+second,yarn+letter,code+writes')
    await page.setViewportSize(SMALL)
    await stands(page, [RUNS, YARN], isLeftOf, 'only these two have room')
    await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(2)
    if (way === 'pointer') {
      await carry(page, head(page, RUNS), chat(page, YARN), { x: 0.9, y: 0.5 })
      await expect(landing(page)).toContainText(`Right of ${YARN}`)
      await page.mouse.up()
    } else {
      await line(page, RUNS).focus()
      await arrange(page, 'Move this chat to the right')
    }
    await stands(page, [YARN, RUNS], isLeftOf, `by the ${way}`)
    await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(2)
  }
})

test('the name under the pointer can be read everywhere, also at the right edge', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'many/runs,second/letter')
  await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.95, y: 0.5 })
  const held = page.locator('.chats-held')
  await expect(held).toBeInViewport({ ratio: 0.99 })
  await expect(held).toHaveText(RUNS)
  await expect.poll(() => held.locator('.title').evaluate((one) => one.scrollWidth - one.clientWidth)).toBeLessThanOrEqual(0)
  await page.keyboard.press('Escape')
  await page.mouse.up()
})

test('a chat that is moved isn’t built anew: words, focus, the place in it and a slow answer go along', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/writes,second/letter')
  const box = chat(page, WRITES).getByRole('group', { name: 'What was said' })
  await tell(page, 'gallery-words', `${Array.from({ length: 90 }, (_, i) => `Line ${String(i)}.`).join('\n\n')}\n\n`)
  await expect(box).toContainText('Line 89.')
  await line(page, WRITES).focus()
  await page.keyboard.type('Half a sent')
  await line(page, WRITES).evaluate((one: HTMLTextAreaElement) => { one.setSelectionRange(4, 6) })
  await box.evaluate((one) => { one.scrollTop = 400 })
  await expect.poll(() => box.evaluate((one) => Math.round(one.scrollTop))).toBe(400)
  /** How far below the top of the box one of the lines stands. */
  const reads = () => box.evaluate((one) => (Array.from(one.querySelectorAll('p')).find((p) => p.textContent === 'Line 20.')?.getBoundingClientRect().top ?? 9_999) - one.getBoundingClientRect().top)
  const from = await reads()
  await mark(page, WRITES)
  const isAsItWas = async (what: string, words: number) => {
    // The answer goes on in between.
    await tell(page, 'gallery-words', `Word ${String(words)}. `)
    await expect(box, what).toContainText(`Word ${String(words)}.`)
    expect(await isTheSame(page, WRITES), what).toBe(true)
    await expect(line(page, WRITES), what).toBeFocused()
    expect(await line(page, WRITES).evaluate((one: HTMLTextAreaElement) => [one.value, one.selectionStart, one.selectionEnd]), what).toEqual(['Half a sent', 4, 6])
    // Where the text breaks elsewhere, WebKit keeps the same words in sight.
    expect(Math.abs(await reads() - from), what).toBeLessThan(30)
  }
  // By the pointer nobody loses the keyboard.
  await carry(page, head(page, WRITES), chat(page, SECOND), { x: 0.9, y: 0.5 })
  await isAsItWas('while it is held', 1)
  await page.mouse.up()
  await stands(page, [SECOND, WRITES], isLeftOf, 'at the right')
  await isAsItWas('at the right', 2)
  await carry(page, head(page, WRITES), chat(page, SECOND), { x: 0.5, y: 0.1 })
  await page.mouse.up()
  await stands(page, [WRITES, SECOND], isAbove, 'above')
  await isAsItWas('above', 3)
  // By the keys: it fills the page and goes back.
  await page.keyboard.press('Shift+Meta+Enter')
  await expect(chat(page, SECOND)).toBeHidden()
  await isAsItWas('alone on the page', 4)
  await page.keyboard.press('Shift+Meta+Enter')
  await expect(chat(page, SECOND)).toBeVisible()
  await isAsItWas('beside the other one again', 5)
  // Floating, and back.
  await carry(page, head(page, WRITES), chat(page, SECOND), { x: 0.5, y: 0.5 })
  await page.keyboard.down('Shift')
  await page.mouse.move(800, 400)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(chat(page, WRITES).getByRole('button', { name: 'Put it back beside the others' })).toBeVisible()
  await isAsItWas('floating', 6)
  // Put away, and brought up again: only the keyboard was somewhere else meanwhile.
  await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).click()
  await expect(chat(page, WRITES)).toBeHidden()
  await tell(page, 'gallery-words', 'Word 7. ')
  await tab(page, WRITES).click()
  await expect(line(page, WRITES)).toBeFocused()
  await isAsItWas('brought up again', 8)
  expect(said).toEqual([])
})

test('the last chat on the page keeps everything when it is put away, as every other one does', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/writes')
  const box = chat(page, WRITES).getByRole('group', { name: 'What was said' })
  // A long message of one's own is folded, and somebody unfolds it.
  await tell(page, 'gallery-end')
  await line(page, WRITES).fill(Array.from({ length: 120 }, (_, i) => `My line ${String(i)}. ${'It has many words. '.repeat(12)}`).join('\n\n'))
  await page.keyboard.press('Enter')
  await chat(page, WRITES).getByRole('button', { name: 'Show all of it' }).click()
  await expect(box).toContainText('My line 119.')
  await tell(page, 'gallery-words', `${Array.from({ length: 90 }, (_, i) => `Line ${String(i)}.`).join('\n\n')}\n\n`)
  await expect(box).toContainText('Line 89.')
  await line(page, WRITES).focus()
  await page.keyboard.type('Half a sent')
  await line(page, WRITES).evaluate((one: HTMLTextAreaElement) => { one.setSelectionRange(4, 6) })
  await box.evaluate((one) => { one.scrollTop = 400 })
  await expect.poll(() => box.evaluate((one) => Math.round(one.scrollTop))).toBe(400)
  await mark(page, WRITES)
  const all = page.locator('.chat')
  for (const way of ['its cross', 'another window'] as const) {
    const before = await kept(page) as { last: string[] }
    if (way === 'its cross') await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).click()
    else await tell(page, 'gallery-kept', JSON.stringify({ ...before, places: null, now: null, last: [...before.last, 'put away'] }))
    await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()
    await expect(chat(page, WRITES)).toBeHidden()
    await expect(way === 'its cross' ? page.getByRole('button', { name: 'New chat', exact: true }) : page.getByRole('main')).toBeFocused()
    // Tab goes past it, and the answer goes on meanwhile.
    for (let i = 0; i < 15; i++) {
      await page.keyboard.press('Tab')
      expect(await page.evaluate(() => document.activeElement?.closest('.chat') !== null)).toBe(false)
    }
    await tell(page, 'gallery-words', `Word of ${way}. `)
    await tab(page, WRITES).click()
    await expect(line(page, WRITES)).toBeFocused()
    await expect(page.getByRole('heading', { name: 'Start a chat' })).toHaveCount(0)
    await expect(box, way).toContainText(`Word of ${way}.`)
    expect(await isTheSame(page, WRITES), way).toBe(true)
    await expect.poll(() => box.evaluate((one) => Math.round(one.scrollTop)), way).toBe(400)
    await expect(box, way).toContainText('My line 119.')
    expect(await line(page, WRITES).evaluate((one: HTMLTextAreaElement) => [one.value, one.selectionStart, one.selectionEnd]), way).toEqual(['Half a sent', 4, 6])
  }
  await page.keyboard.press(undo)
  await expect(line(page, WRITES)).toHaveValue('')
  // Once its tab is gone, or it stands in a window of its own, it isn't there any more.
  await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).click()
  await expect(all).toHaveCount(1)
  const now = await kept(page) as { last: string[] }
  await tell(page, 'gallery-kept', JSON.stringify({ ...now, windows: [2], last: [...now.last, 'in a window'] }))
  await expect(all).toHaveCount(0)
  // The keys rest for a moment after something went away by itself.
  await page.waitForTimeout(500)
  await tab(page, WRITES).click()
  await expect(all).toHaveCount(1)
  await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).click()
  await tab(page, WRITES).focus()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(all).toHaveCount(0)
  expect(said).toEqual([])
})

test('a chat that got another width while nobody saw it is still read at the same place', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/writes,second+letter')
  const box = chat(page, WRITES).getByRole('group', { name: 'What was said' })
  // A first message that takes many more lines in a narrow chat than in a wide one.
  await tell(page, 'gallery-words', `${'Many words that break elsewhere. '.repeat(120)}\n\n${Array.from({ length: 90 }, (_, i) => `Line ${String(i)}.`).join('\n\n')}\n\n`)
  await expect(box).toContainText('Line 89.')
  const top = () => box.evaluate((one) => {
    const edge = one.getBoundingClientRect().top
    const first = Array.from(one.querySelectorAll('p')).find((p) => p.getBoundingClientRect().top >= edge)
    return first?.textContent ?? ''
  })
  await box.evaluate((one) => {
    const there = Array.from(one.querySelectorAll('p')).find((p) => p.textContent === 'Line 20.')
    one.scrollTop += (there?.getBoundingClientRect().top ?? 0) - one.getBoundingClientRect().top - 5
  })
  await expect.poll(top).toBe('Line 20.')
  await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).click()
  await expect(chat(page, WRITES)).toBeHidden()
  // It comes up in a place that is far wider.
  await line(page, SECOND).focus()
  await page.keyboard.press('Shift+Meta+Enter')
  await tab(page, WRITES).click()
  await expect(chat(page, WRITES)).toBeVisible()
  await stands(page, [WRITES], ({ width }) => width > 1_000, 'it fills the page')
  await expect.poll(top).toMatch(/^Line (19|20|21)\.$/)
})

// ---------------------------------------------------------------- By the keyboard

/** What a screen reader hears after a chat was moved. */
const nowSaid = (page: Page) => page.getByRole('status').filter({ hasText: /^(How|A second|Thank|Which|Names)/ }).last()

test('a chat goes to every side by the keyboard too, and it says where it stands now', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second/letter')
  const now = nowSaid(page)
  await line(page, RUNS).focus()
  await arrange(page, 'Move this chat to the right')
  await stands(page, [SECOND, RUNS], isLeftOf, 'to the right')
  await expect(now).toHaveText(`${RUNS}: Place 2 of 2, right of ${SECOND}.`)
  await expect(page.getByRole('button', { name: 'Arrange' })).toBeFocused()
  await arrange(page, 'Move this chat up')
  await stands(page, [RUNS, SECOND], isAbove, 'up')
  await arrange(page, 'Move this chat down')
  await stands(page, [SECOND, RUNS], isAbove, 'down')
  await arrange(page, 'Move this chat to the left')
  await stands(page, [RUNS, SECOND], isLeftOf, 'to the left')
  await arrange(page, 'Another place', `Below ${SECOND}`)
  await stands(page, [SECOND, RUNS], isAbove, 'below')
  await arrange(page, 'Put another chat beside it', LETTER)
  await expect(chat(page, LETTER)).toBeVisible()
  await expect(now).toContainText('Place 3 of 3')
  expect(said).toEqual([])
})

test('floating, filling the page, the next chat, putting away and closing go by the keyboard too', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/second,runs,letter')
  const now = nowSaid(page)
  await line(page, LETTER).focus()
  await arrange(page, 'Float over the others')
  await expect(now).toHaveText(new RegExp(`^${LETTER}: It floats, \\d+ percent from the left and \\d+ percent from the top, \\d+ wide and \\d+ high\\.$`))
  await stands(page, [LETTER], ({ height }) => height < 500, 'it floats')
  const before = await boxOf(page, LETTER)
  await arrange(page, 'Move this chat to the left')
  await stands(page, [LETTER], ({ x }) => x < before.x - 20, 'floats further left')
  await arrange(page, 'Make this chat smaller')
  await stands(page, [LETTER], ({ width }) => width < before.width - 20, 'floats smaller')
  await arrange(page, 'Put it back beside the others')
  await expect(now).toContainText('Place 3 of 3')
  await arrange(page, /^Fill the page/)
  await expect(chat(page, SECOND)).toBeHidden()
  await arrange(page, 'Put it back beside the others')
  await expect(chat(page, SECOND)).toBeVisible()
  await arrange(page, 'Next chat')
  await expect(line(page, SECOND)).toBeFocused()
  await arrange(page, 'Put it away, it stays in the tabs')
  await expect(chat(page, SECOND)).toBeHidden()
  // The button is still there, so nobody is taken away from it.
  await expect(page.getByRole('button', { name: 'Arrange' })).toBeFocused()
  await arrange(page, 'Close its tab')
  await expect(page.getByRole('tab')).toHaveCount(2)
  await expect(now).toContainText('is closed. It is still in All chats.')
  expect(said).toEqual([])
})

test('whoever moves a floating chat by the keyboard hears where it is each time, and that it is at the edge', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many', { kept: JSON.stringify({
    v: 1, tabs: [5, 1], places: 5, floats: [{ chat: 1, left: 90, top: 100, width: 500, height: 420 }], windows: [], fills: null, now: 1, last: [],
  }) })
  await line(page, SECOND).focus()
  const now = nowSaid(page)
  const hears = async (what: string, words: RegExp) => {
    const before = await now.count() > 0 ? await now.textContent() : ''
    await arrange(page, what)
    await expect(now).toHaveText(words)
    expect(await now.textContent()).not.toBe(before)
  }
  await hears('Move this chat to the left', /: It floats, 3 percent from the left and 12 percent from the top, 500 wide and 420 high\.$/)
  await hears('Move this chat to the left', /: It floats, at the left edge and 12 percent from the top/)
  await hears('Make this chat bigger', /, 550 wide and 462 high\.$/)
  await hears('Move this chat down', /at the left edge and 17 percent from the top/)
  // There is no further left, and the line says so before.
  await page.getByRole('button', { name: 'Arrange' }).focus()
  await page.keyboard.press('Enter')
  const left = page.getByRole('menuitem', { name: 'Move this chat to the left' })
  await expect(left).toHaveAttribute('aria-disabled', 'true')
  await left.focus()
  await expect(page.getByText('It is at the edge already').first()).toBeVisible()
})

test('⇧⌘Enter: one that floats floats again after it filled the page, and one that is alone does nothing', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter')
  await line(page, RUNS).focus()
  await arrange(page, 'Float over the others')
  /** Whether it is where the page says that it floats. The line around it takes a pixel at each side. */
  const floats = async (what: string) => {
    const all = await page.locator('.chats-places').boundingBox()
    const [one] = ((await kept(page)) as { floats: { left: number; top: number; width: number; height: number }[] }).floats
    expect([all, one]).not.toContain(undefined)
    await stands(page, [RUNS], ({ x, y, width, height }) => [x - (all?.x ?? 0) - (one?.left ?? 0), y - (all?.y ?? 0) - (one?.top ?? 0), width - (one?.width ?? 0), height - (one?.height ?? 0)].every((by) => Math.abs(by) < 4), what)
    return one
  }
  const before = await floats('it floats')
  await line(page, RUNS).focus()
  await page.keyboard.press('Shift+Meta+Enter')
  await stands(page, [RUNS], ({ width }) => width > 1_000, 'it fills the page')
  await expect(chat(page, RUNS).getByRole('button', { name: 'Let it float again' })).toBeVisible()
  await page.keyboard.press('Shift+Meta+Enter')
  expect(await floats('it floats where it was')).toEqual(before)
  // Below it the other one has all of the page already.
  await expect(chat(page, SECOND).getByRole('button', { name: 'Fill the page' })).toHaveCount(0)
  // While one fills the page, nothing can stand beside it, and that is what the line says.
  await open(page, 'many/runs,second/letter')
  await line(page, SECOND).focus()
  await page.keyboard.press('Shift+Meta+Enter')
  await expect(chat(page, SECOND).getByRole('button', { name: 'Put it back beside the others' })).toBeVisible()
  await arrange(page, 'Put another chat beside it')
  await page.getByRole('menuitem', { name: LETTER }).focus()
  await expect(page.getByText('Not while it fills the page').first()).toBeVisible()

  await open(page, 'many/runs/letter')
  const alone = await kept(page)
  await line(page, RUNS).focus()
  await page.keyboard.press('Shift+Meta+Enter')
  await arrange(page, 'Put another chat beside it', LETTER)
  await stands(page, [RUNS, LETTER], isLeftOf, 'there is room beside it')
  expect((await did(page)).filter((one) => Array.isArray(one) && one[0] === 'keep')).toHaveLength(1)
  expect(alone).toMatchObject({ fills: null })
})

test('a docked chat that fills the page hides what floated over it, keeps it in the tabs, and brings it back after', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second,letter')
  await line(page, LETTER).focus()
  await arrange(page, 'Float over the others')
  await stands(page, [LETTER], ({ height }) => height > 0 && height < 500, 'it floats')
  const before = await boxOf(page, LETTER)
  await line(page, RUNS).focus()
  await page.keyboard.press('Shift+Meta+Enter')
  await stands(page, [RUNS], ({ width }) => width > 1_000, 'it fills the page')
  await expect(chat(page, SECOND)).toBeHidden()
  await expect(chat(page, LETTER)).toBeHidden()
  await expect(tab(page, LETTER)).toBeVisible()
  await expect(tab(page, LETTER)).toHaveAttribute('aria-selected', 'false')
  await page.keyboard.press('Shift+Meta+Enter')
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(chat(page, LETTER)).toBeVisible()
  await stands(page, [LETTER], (box) => Math.abs(box.x - before.x) < 2 && Math.abs(box.y - before.y) < 2 && Math.abs(box.width - before.width) < 2 && Math.abs(box.height - before.height) < 2, 'back at its floating place')
  expect(said).toEqual([])
})

/** The chats as Tab and a screen reader go through them. */
const inOrder = (page: Page) => page.getByRole('region', { name: /^Chat: / }).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')?.replace('Chat: ', '')))

test('after a move Tab and a screen reader go through the chats as they stand, and nothing written or marked is lost', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/writes,second,letter')
  const box = chat(page, WRITES).getByRole('group', { name: 'What was said' })
  await tell(page, 'gallery-words', `${Array.from({ length: 90 }, (_, i) => `Line ${String(i)}.`).join('\n\n')}\n\n`)
  await expect(box).toContainText('Line 89.')
  // First it goes along with the words. Whoever scrolls before that is taken along.
  await expect.poll(() => box.evaluate((one) => one.scrollHeight - one.scrollTop - one.clientHeight)).toBeLessThan(2)
  await box.evaluate((one) => { one.scrollTop = 400 })
  await expect.poll(() => box.evaluate((one) => Math.round(one.scrollTop))).toBe(400)
  for (const name of [WRITES, LETTER, SECOND]) {
    await line(page, name).fill('')
    await page.keyboard.type(`For ${name}`)
    await line(page, name).evaluate((one: HTMLTextAreaElement) => { one.setSelectionRange(1, 5) })
    await mark(page, name)
  }
  await expect.poll(() => inOrder(page)).toEqual([WRITES, SECOND, LETTER])
  const isAll = async (what: string) => {
    for (const name of [WRITES, LETTER, SECOND]) {
      expect(await isTheSame(page, name), what).toBe(true)
      expect(await line(page, name).evaluate((one: HTMLTextAreaElement) => [one.value, one.selectionStart, one.selectionEnd]), what).toEqual([`For ${name}`, 1, 5])
    }
    await expect.poll(() => box.evaluate((one) => Math.round(one.scrollTop)), what).toBe(400)
  }
  // Another one than the one that is written in goes to the end.
  await carry(page, head(page, WRITES), chat(page, LETTER), { x: 0.9, y: 0.5 })
  await page.mouse.up()
  await stands(page, [SECOND, LETTER, WRITES], (a, b, c) => isLeftOf(a, b) && isLeftOf(b, c), 'at the right')
  await expect.poll(() => inOrder(page)).toEqual([SECOND, LETTER, WRITES])
  await expect(line(page, SECOND)).toBeFocused()
  await isAll('another one went')
  // And now that one itself. An answer that is on its way goes on at the same place.
  await carry(page, head(page, SECOND), chat(page, WRITES), { x: 0.9, y: 0.5 })
  await page.mouse.up()
  await stands(page, [LETTER, WRITES, SECOND], (a, b, c) => isLeftOf(a, b) && isLeftOf(b, c), 'at the right of that')
  await expect.poll(() => inOrder(page)).toEqual([LETTER, WRITES, SECOND])
  await expect(line(page, SECOND)).toBeFocused()
  await isAll('the one that is written in went')
  await tell(page, 'gallery-words', 'Word 1. ')
  await expect(box).toContainText('Word 1.')
  await isAll('the answer went on')
  // Tab really goes like that.
  await line(page, LETTER).focus()
  const passed: string[] = []
  for (let i = 0; i < 60 && passed.length < 2; i++) {
    await page.keyboard.press('Tab')
    const at = await page.evaluate(() => (document.activeElement?.matches('.chat-write textarea') ? document.activeElement.closest('[aria-label^="Chat: "]')?.getAttribute('aria-label') ?? '' : ''))
    if (at !== '') passed.push(at)
  }
  expect(passed).toEqual([`Chat: ${WRITES}`, `Chat: ${SECOND}`])
  // Words that are marked stay marked, also in a chat that another one goes past.
  await tab(page, LETTER).focus()
  const words = await chat(page, LETTER).getByRole('group', { name: 'What was said' }).evaluate((one) => {
    document.getSelection()?.selectAllChildren(one.querySelector('p') ?? one)
    return document.getSelection()?.toString() ?? ''
  })
  expect(words.length).toBeGreaterThan(10)
  await carry(page, head(page, WRITES), chat(page, LETTER), { x: 0.1, y: 0.5 })
  await page.mouse.up()
  await expect.poll(() => inOrder(page)).toEqual([WRITES, LETTER, SECOND])
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe(words)
  expect(said).toEqual([])
})

/** One chat on the page, and three that float over it, each a little over the one before. */
const FLOATING = [SECOND, YARN, LETTER] as const
async function openFloating(page: Page) {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second,yarn,letter')
  const { tabs } = (await kept(page)) as { tabs: number[] }
  return { said, more: await openFloats(page, tabs) }
}
async function openFloats(page: Page, [under, ...over]: readonly number[]) {
  return open(page, 'many', { kept: JSON.stringify({
    v: 1, tabs: [under, ...over], places: under, floats: over.map((one, i) => ({ chat: one, left: 60 + i * 220, top: 60 + i * 90, width: 480, height: 460 })),
    windows: [], fills: null, now: under, last: [],
  }) })
}

test('Tab comes through all chats that float and out again, both ways, and the one it is in lies on top', async ({ page }) => {
  const { said, more } = await openFloating(page)
  await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(4)
  for (const [key, order] of [['Tab', [RUNS, ...FLOATING]], ['Shift+Tab', [...FLOATING].reverse().concat(RUNS as never)]] as const) {
    await page.getByRole('button', { name: 'New chat', exact: true }).focus()
    const passed: string[] = []
    let isOut = false
    // It ends at the button where it began.
    for (let i = 0; i < 120; i++) {
      await page.keyboard.press(key)
      const at = await page.evaluate(() => {
        const has = document.activeElement
        return { name: has?.closest('[aria-label^="Chat: "]')?.getAttribute('aria-label')?.replace('Chat: ', '') ?? '', isBack: has?.textContent === 'New chat' }
      })
      isOut = at.isBack
      if (isOut) break
      if (at.name !== '' && at.name !== passed.at(-1)) {
        passed.push(at.name)
        if (at.name === RUNS) continue
        await expect.poll(() => page.evaluate((name) => {
          const it = document.querySelector(`[aria-label="Chat: ${name}"]`)
          const box = it?.getBoundingClientRect()
          // The corner where the next one lies over it.
          return it && box ? it.contains(document.elementFromPoint(box.right - 60, box.bottom - 40)) : false
        }, at.name), { message: `${at.name} lies on top` }).toBe(true)
      }
    }
    expect(passed, key).toEqual(order)
    expect(isOut, `${key} comes out again`).toBe(true)
  }
  expect([...said, ...more]).toEqual([])
})

test('a floating chat that comes to the front changes nothing in any of them, nor their order', async ({ page }) => {
  await openFloating(page)
  await tell(page, 'gallery-comes', Array.from({ length: 60 }, (_, i) => `Line ${String(i)}.`).join('\n\n'))
  const all = [RUNS, ...FLOATING]
  const box = (name: string) => chat(page, name).getByRole('group', { name: 'What was said' })
  for (const [i, name] of all.entries()) {
    await expect(box(name)).toContainText('Line 59.')
    await expect.poll(() => box(name).evaluate((one) => one.scrollHeight - one.scrollTop - one.clientHeight)).toBeLessThan(2)
    await box(name).evaluate((one, top) => { one.scrollTop = top }, 300 + i * 50)
    await line(page, name).fill('')
    await line(page, name).focus()
    await page.keyboard.type(`For ${name}`)
    await line(page, name).evaluate((one: HTMLTextAreaElement) => { one.setSelectionRange(1, 5) })
    await mark(page, name)
  }
  const isAll = async (what: string) => {
    for (const [i, name] of all.entries()) {
      expect(await isTheSame(page, name), what).toBe(true)
      expect(await line(page, name).evaluate((one: HTMLTextAreaElement) => [one.value, one.selectionStart, one.selectionEnd]), what).toEqual([`For ${name}`, 1, 5])
      await expect.poll(() => box(name).evaluate((one) => Math.round(one.scrollTop)), what).toBe(300 + i * 50)
    }
    expect(await inOrder(page), what).toEqual(all)
  }
  for (const name of [LETTER, SECOND, YARN, RUNS, SECOND]) {
    await line(page, name).focus()
    await expect(tab(page, name)).toHaveAttribute('aria-current', 'true')
    await isAll(`${name} is used`)
  }
  // One that is moved is still at its place in the order.
  await arrange(page, 'Move this chat to the right')
  await expect(nowSaid(page)).toContainText('It floats')
  await isAll('one was moved')
})

for (const scale of [1, 2]) {
  test(`a floating chat is as wide while it is used as it is otherwise, with ${String(scale)} dots for a pixel`, async ({ browser }) => {
    const page = await browser.newPage({ deviceScaleFactor: scale })
    await openFloating(page)
    // Each has the width that was kept for it only once the page has been laid out.
    await stands(page, [SECOND], ({ width }) => width > 400, 'as wide as it was kept')
    const inside = () => chat(page, SECOND).evaluate((one) => { const { left, top, width, height } = one.getBoundingClientRect(); return [left, top, width, height] })
    await line(page, SECOND).focus()
    await expect(page.locator('[data-floats][data-now]')).toHaveCount(1)
    await expect(chat(page, SECOND).locator('xpath=ancestor::*[@data-stand]')).toHaveAttribute('data-now', 'true')
    const used = await inside()
    await line(page, LETTER).focus()
    await expect(chat(page, SECOND).locator('xpath=ancestor::*[@data-stand]')).not.toHaveAttribute('data-now')
    expect(await inside()).toEqual(used)
    await page.close()
  })
}

/** Three chats, one of them floating, and one more in the tabs. */
async function openWithOneFloating(page: Page) {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second,yarn/letter')
  await line(page, YARN).focus()
  await arrange(page, 'Float over the others')
  await stands(page, [YARN], ({ height }) => height > 0 && height < 500, 'it floats')
}

test('with a chat that floats, “Next chat”, a tab and “New chat” still lead to where one goes', async ({ page }) => {
  await openWithOneFloating(page)
  await arrange(page, 'Next chat')
  await expect.soft(line(page, RUNS)).toBeFocused()
  await tab(page, YARN).focus()
  await page.keyboard.press('Enter')
  await expect.soft(line(page, YARN)).toBeFocused()
  // One that was only a tab.
  await tab(page, LETTER).focus()
  await page.keyboard.press('Enter')
  await expect.soft(line(page, LETTER)).toBeFocused()

  await openWithOneFloating(page)
  await page.getByRole('button', { name: 'New chat', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('searchbox', { name: 'Which model?' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.soft(line(page, 'New chat')).toBeFocused()
})

test('with a chat that floats, whoever puts one away or closes it goes on in another one', async ({ page }) => {
  const isInALine = () => page.evaluate(() => document.activeElement?.matches('.chat-write textarea'))
  await openWithOneFloating(page)
  await chat(page, SECOND).getByRole('button', { name: 'Put away, it stays in the tabs' }).press('Enter')
  await expect(chat(page, SECOND)).toBeHidden()
  await expect.soft.poll(isInALine, { message: 'after one was put away' }).toBe(true)
  // By the cross of its tab, while somebody writes in it.
  await openWithOneFloating(page)
  await line(page, SECOND).focus()
  await tab(page, SECOND).locator('.chat-tab-close').click()
  await expect(tab(page, SECOND)).toHaveCount(0)
  await expect.soft.poll(isInALine, { message: 'after its tab was closed' }).toBe(true)
})

test('whoever drops a chat on the one in which they write goes on in the one they dropped', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second')
  await line(page, SECOND).focus()
  await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.5, y: 0.5 })
  await expect(landing(page)).toContainText(`In the place of ${SECOND}`)
  await page.mouse.up()
  await expect(chat(page, SECOND)).toBeHidden()
  await expect(line(page, RUNS)).toBeFocused()
})

test('whoever moves the chat in which they were writing can still take back their words', async ({ page }) => {
  await page.setViewportSize(BIG)
  for (const way of ['the pointer', '“Arrange”'] as const) {
    await open(page, 'many/runs,second')
    await line(page, RUNS).focus()
    await page.keyboard.type('Half a sentence')
    if (way === 'the pointer') {
      await carry(page, head(page, RUNS), chat(page, SECOND), { x: 0.9, y: 0.5 })
      await page.mouse.up()
    } else await arrange(page, 'Move this chat to the right')
    await stands(page, [SECOND, RUNS], isLeftOf, `by ${way}`)
    await expect.poll(() => inOrder(page)).toEqual([SECOND, RUNS])
    await line(page, RUNS).focus()
    await page.keyboard.press(undo)
    await expect(line(page, RUNS), `by ${way}`).toHaveValue('')
  }
})

test('Tab leads to the tabs, to the chats and to the lines between them', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter')
  await expect(page.getByRole('separator')).toHaveCount(1)
  await page.getByRole('main').focus()
  const passed: string[] = []
  // Never more than there is to press on this page.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    passed.push(await page.evaluate(() => {
      const at = document.activeElement
      return at?.getAttribute('role') ?? (at?.matches('.chat-write textarea') ? 'write' : at?.getAttribute('aria-label') ?? at?.tagName ?? '')
    }))
  }
  // One stop in the row of tabs, and none in what Dockview has for itself.
  expect(passed.filter((one) => one === 'tab').length).toBeLessThanOrEqual(2)
  expect(passed).toEqual(expect.arrayContaining(['tab', 'Arrange', 'separator', 'write', 'Put away, it stays in the tabs']))
  expect(passed.filter((one) => one === 'tabpanel' || one === 'tablist')).toEqual([])
})

test('the command menu finds the places by what somebody types', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter')
  await line(page, RUNS).focus()
  await page.keyboard.press('Meta+k')
  await page.keyboard.type('below a second')
  await expect(page.getByRole('menuitem', { name: `Move this chat below ${SECOND}` })).toBeVisible()
  await page.keyboard.press('Enter')
  await stands(page, [SECOND, RUNS], isAbove, 'below')
})

test('the tabs: one stop for Tab, the arrows go on, Enter brings up, and Delete closes', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter,code')
  const row = page.getByRole('tablist', { name: 'Open chats' })
  await expect(row).toHaveAttribute('aria-multiselectable', 'true')
  await expect(row.locator('[tabindex="0"]')).toHaveCount(1)
  await expect(tab(page, RUNS)).toHaveAttribute('aria-current', 'true')
  await tab(page, RUNS).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, SECOND)).toBeFocused()
  await page.keyboard.press('End')
  await expect(tab(page, CODE)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  // It comes up in the place that was used last, and has the keyboard.
  await expect(line(page, LETTER)).toBeFocused()
  await expect(chat(page, RUNS)).toBeHidden()
  await expect(tab(page, LETTER)).toHaveAttribute('aria-current', 'true')
  // One that is on the page only gets the keyboard.
  await tab(page, SECOND).focus()
  await page.keyboard.press('Enter')
  await expect(line(page, SECOND)).toBeFocused()
  await expect(chat(page, LETTER)).toBeVisible()
  await tab(page, SECOND).focus()
  await page.keyboard.press('Delete')
  await expect(tab(page, SECOND)).toHaveCount(0)
  await expect(tab(page, LETTER)).toBeFocused()
})

test('a tab with the focus stays in an overflowing row until focus leaves it', async ({ page }) => {
  // Two tabs have room here, and the third doesn't.
  await page.setViewportSize({ width: 860, height: 640 })
  await open(page, 'many/runs/second,letter')
  await expect(tab(page, RUNS)).toBeVisible()
  await expect(tab(page, LETTER)).toBeVisible()
  await expect(tab(page, SECOND)).toHaveCount(0)
  await tab(page, RUNS).focus()
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, LETTER)).toBeFocused()
  const current = (await kept(page)) as { tabs: number[] }
  const second = current.tabs[1]
  await tell(page, 'gallery-kept', JSON.stringify({
    ...current, floats: [{ chat: second, left: 40, top: 40, width: 400, height: 400 }], last: ['floats'],
  }))
  await expect(chat(page, SECOND)).toBeVisible()
  // Although the second opinion stands on the page now, the letter stays in the row while it has the focus.
  await expect(tab(page, LETTER)).toBeVisible()
  await expect(tab(page, LETTER)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(tab(page, RUNS)).toBeFocused()
  // Once the focus has left the letter, the second opinion gets its room.
  await expect(tab(page, SECOND)).toBeVisible()
  await expect(tab(page, LETTER)).toHaveCount(0)
})

test('when the focused tab’s chat goes to the trash, focus goes to the tab that stands there now or New chat and keys rest', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second/letter')
  await page.clock.pauseAt(Date.now() + 60_000)

  // Middle tab goes to the trash: focus moves to the next tab, and action keys rest first.
  await tab(page, SECOND).focus()
  await expect(tab(page, SECOND)).toBeFocused()
  await tell(page, 'gallery-chat-goes', '1')
  await expect(tab(page, SECOND)).toHaveCount(0)
  await expect(tab(page, LETTER)).toBeFocused()
  await page.keyboard.press('Delete')
  await page.clock.runFor(200)
  await expect(tab(page, LETTER)).toBeVisible()
  await expect(tab(page, LETTER)).toBeFocused()
  await page.clock.runFor(500)

  // Last tab goes to the trash: focus moves to the last remaining tab, and keys rest first.
  await tell(page, 'gallery-chat-goes', '6')
  await expect(tab(page, LETTER)).toHaveCount(0)
  await expect(tab(page, RUNS)).toBeFocused()
  await page.keyboard.press('Delete')
  await page.clock.runFor(200)
  await expect(tab(page, RUNS)).toBeVisible()
  await expect(tab(page, RUNS)).toBeFocused()
  await page.clock.runFor(500)

  // Only remaining tab goes to the trash: focus moves to New chat, and keys rest first.
  await tell(page, 'gallery-chat-goes', '5')
  await expect(tab(page, RUNS)).toHaveCount(0)
  const newChat = page.getByRole('button', { name: 'New chat', exact: true })
  await expect(newChat).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  expect(said).toEqual([])
})

test('closing a tab yourself moves focus right away without resting keys', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second/letter')
  await page.clock.pauseAt(Date.now() + 60_000)

  await tab(page, SECOND).focus()
  await page.keyboard.press('Delete')
  await expect(tab(page, SECOND)).toHaveCount(0)
  await expect(tab(page, LETTER)).toBeFocused()
  // No wait before closing the next tab with Delete.
  await page.keyboard.press('Delete')
  await expect(tab(page, LETTER)).toHaveCount(0)
  await expect(tab(page, RUNS)).toBeFocused()
  // Closing the last tab yourself still focuses New chat without resting keys.
  await page.keyboard.press('Delete')
  await expect(tab(page, RUNS)).toHaveCount(0)
  await page.clock.runFor(50)
  await expect(page.getByRole('button', { name: 'New chat', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  expect(said).toEqual([])
})

test('when the focused +N overflow button disappears, focus goes to a surviving tab or New chat and keys rest', async ({ page }) => {
  await page.clock.install()
  // At 860px wide, two tabs fit and the third sits behind +1.
  await page.setViewportSize({ width: 860, height: 640 })
  const said = await open(page, 'many/runs/second,letter')
  await page.clock.pauseAt(Date.now() + 60_000)

  const more = page.getByRole('button', { name: /more chats?$/ })
  await expect(more).toBeVisible()
  await more.focus()
  await expect(more).toBeFocused()

  // Widening the window fits all three tabs and removes +1: focus moves to a surviving tab and keys rest first.
  await page.setViewportSize(BIG)
  await expect(more).toHaveCount(0)
  await expect(tab(page, LETTER)).toBeFocused()
  await page.keyboard.press('Delete')
  await page.clock.runFor(200)
  await expect(tab(page, LETTER)).toBeVisible()
  await page.clock.runFor(500)

  // Narrow again so +1 returns, focus it, and have another window trash the overflowing tab.
  await page.setViewportSize({ width: 860, height: 640 })
  await expect(more).toBeVisible()
  await more.focus()
  await expect(more).toBeFocused()
  await tell(page, 'gallery-chat-goes', '1')
  await expect(more).toHaveCount(0)
  await expect(tab(page, LETTER)).toBeFocused()
  await page.keyboard.press('Delete')
  await page.clock.runFor(200)
  await expect(tab(page, LETTER)).toBeVisible()
  await page.clock.runFor(500)

  // Restore the trashed chat so +1 returns, focus it, and have another window close every tab.
  await tell(page, 'gallery-chat-comes', '1')
  await expect(more).toBeVisible()
  await more.focus()
  await expect(more).toBeFocused()
  const now = (await kept(page)) as { last: string[] }
  await tell(page, 'gallery-kept', JSON.stringify({ v: 1, tabs: [], places: null, floats: [], windows: [], fills: null, now: null, last: [...now.last, 'none'] }))
  await expect(more).toHaveCount(0)
  const newChat = page.getByRole('button', { name: 'New chat', exact: true })
  await expect(newChat).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  expect(said).toEqual([])
})

test('when Arrange, Fill the page, or Start a chat disappears externally while focused, focus recovers and keys rest', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs')
  await page.clock.pauseAt(Date.now() + 60_000)

  // Arrange disappears when another window puts away the only shown chat -> New chat gets focus and keys rest.
  const arrangeBtn = page.getByRole('button', { name: 'Arrange' })
  const newChat = page.getByRole('button', { name: 'New chat', exact: true })
  await arrangeBtn.focus()
  await expect(arrangeBtn).toBeFocused()
  await tell(page, 'gallery-kept', JSON.stringify({ v: 1, tabs: [5], places: null, floats: [], windows: [], fills: null, now: null, last: ['away'] }))
  await expect(arrangeBtn).toHaveCount(0)
  await expect(newChat).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
  await page.clock.runFor(50)

  // Start a chat disappears when another window opens two chats -> main gets focus and keys rest.
  const every = page.getByRole('button', { name: 'Every model…' })
  await every.focus()
  await expect(every).toBeFocused()
  await page.evaluate(() => {
    const all: string[] = []
    Object.assign(window, { heard: all })
    window.addEventListener('keydown', ({ key }) => { all.push(key) })
  })
  await tell(page, 'gallery-kept', JSON.stringify({
    v: 1, tabs: [5, 1], places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 1, share: 0.5 }] },
    floats: [], windows: [], fills: null, now: 5, last: ['away', 'two'],
  }))
  await expect(page.getByRole('heading', { name: 'Start a chat' })).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
  await page.keyboard.press('x')
  await page.clock.runFor(200)
  expect(await heard(page)).toEqual([])
  await page.clock.runFor(500)
  await page.keyboard.press('x')
  expect(await heard(page)).toEqual(['x'])

  // Fill the page disappears when narrowing drops the chat below 400px -> More about this chat gets focus and keys rest.
  const fill = chat(page, RUNS).getByRole('button', { name: 'Fill the page' })
  const moreOfRuns = chat(page, RUNS).getByRole('button', { name: `More about ${RUNS}` })
  await fill.focus()
  await expect(fill).toBeFocused()
  await page.setViewportSize({ width: 980, height: 640 })
  await expect(fill).toHaveCount(0)
  await expect(moreOfRuns).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.clock.runFor(50)

  // Widen again, focus Fill the page, and have another window close the second chat -> More about gets focus and keys rest.
  await page.setViewportSize(BIG)
  await expect(fill).toBeVisible()
  await fill.focus()
  await expect(fill).toBeFocused()
  await tell(page, 'gallery-kept', JSON.stringify({ v: 1, tabs: [5], places: 5, floats: [], windows: [], fills: null, now: 5, last: ['away', 'two', 'alone'] }))
  await expect(fill).toHaveCount(0)
  await expect(moreOfRuns).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toBeVisible()
  expect(said).toEqual([])
})

test('the line between two chats is dragged, and moved by the arrow keys in steps of 5 percent', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many/runs,second+letter')
  const bars = page.getByRole('separator', { name: 'Make bigger or smaller' })
  await expect(bars).toHaveCount(2)
  const upright = page.locator('[role=separator][aria-orientation=vertical]')
  await expect(upright).toHaveAttribute('aria-valuenow', '50')
  const before = await boxOf(page, RUNS)
  await upright.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(upright).toHaveAttribute('aria-valuenow', '60')
  await expect(upright).toHaveAttribute('aria-valuetext', `${RUNS} 60 percent, ${SECOND} and ${LETTER} 40 percent`)
  await expect(upright).toBeFocused()
  await stands(page, [RUNS], ({ width }) => width > before.width + 100, 'wider')
  await page.keyboard.press('End')
  await stands(page, [SECOND], ({ width }) => Math.abs(width - 320) < 1, 'never under 320 pixels')
  // Further than that it doesn't go, so one step back counts at once.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  const most = Number(await upright.getAttribute('aria-valuemax'))
  await expect(upright).toHaveAttribute('aria-valuenow', String(most))
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => most - Number(await upright.getAttribute('aria-valuenow'))).toBe(5)
  // With the pointer.
  const at = await upright.boundingBox()
  if (!at) throw new Error('There is no line.')
  await page.mouse.move(at.x + at.width / 2, at.y + 300)
  await page.mouse.down()
  await page.mouse.move(at.x - 300, at.y + 300, { steps: 5 })
  await page.mouse.up()
  await stands(page, [SECOND], ({ width }) => width > 580, 'dragged')
  const flat = page.locator('[role=separator][aria-orientation=horizontal]')
  await flat.focus()
  await page.keyboard.press('ArrowUp')
  await expect(flat).toHaveAttribute('aria-valuenow', '45')
  // What was dragged is kept, like what the keys did.
  await expect.poll(async () => JSON.stringify(await kept(page))).toContain('"share":0.45')
  expect(said).toEqual([])
})

/** What can come in at any moment: more of an answer, a chat that goes, and another window that puts
    one away. */
const comesIn = {
  'an answer goes on': (page: Page) => tell(page, 'gallery-words', 'More of it. '),
  'a chat in the tabs goes to the trash': (page: Page) => tell(page, 'gallery-chat-goes', '6'),
  'another window puts one away': async (page: Page) => {
    await tell(page, 'gallery-kept', JSON.stringify({ ...await kept(page) as object, places: { along: 'across', parts: [{ is: 2, share: 0.5 }, { is: 1, share: 0.5 }] }, last: ['put away'] }))
  },
} as const

for (const [what, comes] of Object.entries(comesIn)) {
  test(`a line between two chats stays in the hand while ${what}`, async ({ page }) => {
    await page.clock.install()
    await page.setViewportSize(BIG)
    const said = await open(page, `many/writes,second${what.startsWith('another') ? '+yarn' : ''}/letter`)
    const upright = page.locator('[role=separator][aria-orientation=vertical]')
    const shares = async () => ((await kept(page)) as { places: { parts: { share: number }[] } }).places.parts.map(({ share }) => share)
    for (const when of ['before it is let go', 'right after it was let go'] as const) {
      const at = await upright.boundingBox()
      if (!at) throw new Error('There is no line.')
      const by = when.startsWith('before') ? -150 : 250
      const [x, y] = [at.x + at.width / 2, at.y + 300]
      const [before, beside] = [await boxOf(page, WRITES), await boxOf(page, SECOND)]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + by, y, { steps: 5 })
      const isDragged = ({ width }: Box) => Math.abs(width - before.width - by) < 3
      await stands(page, [WRITES], isDragged, 'dragged')
      if (when.startsWith('before')) {
        await comes(page)
        await picture(page)
        await picture(page)
        expect(isDragged(await boxOf(page, WRITES)), when).toBe(true)
        // Without another move.
        await page.mouse.up()
      } else {
        // An answer that comes before the two pictures after which it is measured. This listens last.
        await page.evaluate(() => {
          window.addEventListener('pointerup', () => { window.dispatchEvent(new CustomEvent('gallery-words', { detail: 'And more. ' })) }, { once: true })
        })
        await page.mouse.up()
      }
      await expect.poll(async () => {
        const [first = 0, other = 0] = await shares()
        return Math.abs(first / (first + other) - (before.width + by) / (before.width + beside.width))
      }, { message: when }).toBeLessThan(0.01)
      await stands(page, [WRITES], isDragged, 'and it stays there')
    }
    if (what.startsWith('another')) await expect(chat(page, YARN)).toBeHidden()
    if (what.includes('trash')) await expect(tab(page, LETTER)).toHaveCount(0)
    expect(said).toEqual([])
    // By the keys each step counts, whatever comes in between. After the other window's change they
    // rest first, until there is a pause: the line stands between others now.
    if (what.startsWith('another')) await page.clock.runFor(500)
    await upright.focus()
    const now = Number(await upright.getAttribute('aria-valuenow'))
    await page.keyboard.press('ArrowLeft')
    await tell(page, 'gallery-words', 'Between. ')
    await page.keyboard.press('ArrowLeft')
    await expect(upright).toHaveAttribute('aria-valuenow', String(now - 10))
  })
}

test('what another window does to the lines meanwhile stays, but for the one in the hand', async ({ page }) => {
  await page.setViewportSize({ width: 1_900, height: 900 })
  await open(page, 'many/writes,second,yarn')
  const first = page.getByRole('separator').first()
  const names = [WRITES, SECOND, YARN]
  const widths = async () => (await Promise.all(names.map((name) => boxOf(page, name)))).map(({ width }) => width)
  let word = 0
  const sets = async (...shares: number[]) => {
    const now = (await kept(page)) as { last: string[] }
    await tell(page, 'gallery-kept', JSON.stringify({
      ...now, places: { along: 'across', parts: [2, 1, 17].map((is, i) => ({ is, share: shares[i] })) }, last: [...now.last, `other ${String(++word)}`],
    }))
    await picture(page)
    await picture(page)
  }
  const take = async (button: 'left' | 'right' = 'left') => {
    const at = await first.boundingBox()
    if (!at) throw new Error('There is no line.')
    await page.mouse.move(at.x + at.width / 2, at.y + 300)
    await page.mouse.down({ button })
    return at.x + at.width / 2
  }
  const all = (await widths()).reduce((a, b) => a + b)
  const near = (...parts: number[]) => expect.poll(async () => (await widths()).every((width, i) => Math.abs(width - (parts[i] ?? 0)) < 3)).toBe(true)
  await near(all / 3, all / 3, all / 3)
  // A press that opens a menu holds nothing.
  await take('right')
  await sets(0.3, 0.4, 0.3)
  await near(all * 0.3, all * 0.4, all * 0.3)
  await page.mouse.up({ button: 'right' })
  await sets(1 / 3, 1 / 3, 1 / 3)
  await near(all / 3, all / 3, all / 3)
  // Somebody only pressed the line, so it goes where the other window put it.
  await take()
  await sets(0.25, 0.35, 0.4)
  await near(all / 3, all / 3, all / 3)
  await page.mouse.up()
  await near(all * 0.25, all * 0.35, all * 0.4)
  // Somebody moves it, and the other window moves the next one.
  const x = await take()
  await page.mouse.move(x + 100, 400, { steps: 3 })
  await sets(0.25, 0.45, 0.3)
  await page.mouse.up()
  const share = (all * 0.25 + 100) / (all * 0.6)
  await near(all * 0.7 * share, all * 0.7 * (1 - share), all * 0.3)
})

test('a line that is taken again right after it was let go stays in the hand too', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize(BIG)
  await open(page, 'many/writes,second')
  const before = await boxOf(page, WRITES)
  const at = await page.getByRole('separator').boundingBox()
  if (!at) throw new Error('There is no line.')
  const [x, y] = [at.x + at.width / 2, at.y + 300]
  // No picture is drawn between the two, so the first one isn't measured yet.
  await page.clock.pauseAt(Date.now() + 60_000)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 100, y, { steps: 3 })
  await page.clock.runFor(100)
  await page.mouse.up()
  await page.mouse.down()
  await page.clock.runFor(100)
  await page.mouse.move(x - 160, y, { steps: 3 })
  await tell(page, 'gallery-words', 'More of it. ')
  await page.clock.runFor(100)
  const isDragged = ({ width }: Box) => Math.abs(width - before.width + 160) < 3
  expect(isDragged(await boxOf(page, WRITES))).toBe(true)
  await page.mouse.up()
  await page.clock.runFor(100)
  expect(JSON.stringify(await kept(page))).not.toContain('"share":0.5}')
  await tell(page, 'gallery-words', 'And more. ')
  await page.clock.runFor(100)
  expect(isDragged(await boxOf(page, WRITES))).toBe(true)
})

test('pulling a line marks no words, and marked words don’t come along in its place', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/writes,second')
  const pulls = async (by: number) => {
    const [before, at] = [await boxOf(page, WRITES), await page.getByRole('separator').boundingBox()]
    if (!at) throw new Error('There is no line.')
    const [x, y] = [at.x + at.width / 2, at.y + 300]
    await page.mouse.move(x, y)
    await page.mouse.down()
    // Down over the words too, as a hand does it.
    await page.mouse.move(x + by, y + 90, { steps: 5 })
    await expect.poll(async () => Math.abs((await boxOf(page, WRITES)).width - before.width - by)).toBeLessThan(3)
    await page.mouse.up()
    // The next press begins where this one ended, and is no second press on the same place.
    await picture(page)
  }
  const marked = () => page.evaluate(() => getSelection()?.toString() ?? '')
  await pulls(-120)
  expect(await marked()).toBe('')
  await pulls(60)
  expect(await marked()).toBe('')
  await page.evaluate(() => { getSelection()?.selectAllChildren(document.body) })
  expect(await marked()).not.toBe('')
  await pulls(-90)
})

/** The room for the chats gets lower or narrower. */
const roomChanges = {
  'the server says no to something': async (page: Page) => {
    await tell(page, 'gallery-answer', 'There are 4 more windows already. Close one of them, then try again.')
    await expect(page.getByText('There are 4 more windows already.')).toBeVisible()
  },
  'the window gets lower': (page: Page) => page.setViewportSize({ width: BIG.width, height: BIG.height - 40 }),
  'the window gets narrower': (page: Page) => page.setViewportSize({ width: BIG.width - 60, height: BIG.height }),
} as const

for (const [what, changes] of Object.entries(roomChanges)) {
  for (const along of ['x', 'y'] as const) {
    test(`a line that is dragged ${along === 'x' ? 'across' : 'up'} stays in the hand while ${what}`, async ({ page }) => {
      await page.setViewportSize(BIG)
      await open(page, along === 'x' ? 'many/writes,second' : 'many/writes+second', { wait: '1' })
      await line(page, SECOND).focus()
      await arrange(page, 'Open in a window of its own')
      const size = along === 'x' ? 'width' : 'height'
      const [before, beside] = [await boxOf(page, WRITES), await boxOf(page, SECOND)]
      const share = (before[size] - 90) / (before[size] + beside[size])
      const at = await page.locator('[data-line]').boundingBox()
      if (!at) throw new Error('There is no line.')
      const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(along === 'x' ? x - 90 : x, along === 'y' ? y - 90 : y, { steps: 3 })
      const isDragged = (box: Box) => Math.abs(box[size] - before[size] + 90) < 3
      await stands(page, [WRITES], isDragged, 'dragged')
      const [top, height] = await page.locator('.chats-room').evaluate((one) => [one.getBoundingClientRect().top, one.clientHeight])
      await changes(page)
      for (let i = 0; i < 4; i++) await picture(page)
      expect(isDragged(await boxOf(page, WRITES))).toBe(true)
      await page.mouse.up()
      const isShared = (one: Box, other: Box) => Math.abs(one[size] / (one[size] + other[size]) - share) < 0.01
      await expect.poll(async () => ((await kept(page)) as { places: { parts: { share: number }[] } }).places.parts[0]?.share).toBeCloseTo(share, 1)
      await expect(page.locator('[data-held]')).toHaveCount(0)
      for (let i = 0; i < 4; i++) await picture(page)
      expect(isShared(await boxOf(page, WRITES), await boxOf(page, SECOND))).toBe(true)
      // From then on they stand in the room that there is now.
      const room = await page.locator('.chats-room').boundingBox()
      const last = await boxOf(page, SECOND)
      if (!room) throw new Error('There is no room.')
      expect(Math.abs(room.y + room.height - last.y - last.height)).toBeLessThan(2)
      expect(Math.abs(room.x + room.width - last.x - last.width)).toBeLessThan(2)
      expect(what.includes('narrower') || room.y !== top || room.height !== height).toBe(true)
    })
  }
}

for (const what of ['a line', 'the edge of a floating chat'] as const) {
  test(`${what} is let go at once if the page never heard that the button was`, async ({ page }) => {
    await page.setViewportSize(BIG)
    await open(page, 'many', { kept: JSON.stringify({
      v: 1, tabs: [2, 5, 1, 6], places: { along: 'across', parts: [{ is: 2, share: 0.5 }, { is: 5, share: 0.5 }] },
      floats: what === 'a line' ? [] : [{ chat: 1, left: 300, top: 100, width: 400, height: 400 }], windows: [], fills: null, now: 2, last: [],
    }) })
    const name = what === 'a line' ? WRITES : SECOND
    await stands(page, [name], ({ width, height }) => width > 300 && (what === 'a line' || height < 500), 'it stands')
    const before = await boxOf(page, name)
    const [x, y] = what === 'a line' ? [before.x + before.width + 4, before.y + 300] : [before.x - 2, before.y + 200]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 1, y)
    await picture(page)
    await page.mouse.move(x - 80, y)
    const isHere = ({ width }: Box) => Math.abs(width - before.width - (what === 'a line' ? -80 : 80)) < 4
    await stands(page, [name], isHere, 'in the hand')
    await page.evaluate(() => { window.addEventListener('pointerup', (event) => { event.stopImmediatePropagation() }, { once: true, capture: true }) })
    await page.mouse.up()
    // The pointer comes back without the button.
    await page.mouse.move(x - 140, y + 20, { steps: 3 })
    await expect(page.locator('[data-held]')).toHaveCount(0)
    await page.mouse.move(x - 180, y + 20, { steps: 3 })
    for (let i = 0; i < 3; i++) await picture(page)
    expect(isHere(await boxOf(page, name))).toBe(true)
    await expect.poll(async () => {
      const { places, floats } = (await kept(page)) as { places: { parts: { share: number }[] }; floats: { width: number }[] }
      return what === 'a line' ? (places.parts[0]?.share ?? 1) < 0.49 : (floats[0]?.width ?? 0) > 470
    }).toBe(true)
    // And the page goes on.
    await tab(page, LETTER).focus()
    await page.keyboard.press('Enter')
    await expect(chat(page, LETTER)).toBeVisible()
  })
}

for (const [how, from] of [['moved by its head', 'head'], ['made bigger by its corner', 'corner'], ['made bigger at its edge', 'edge']] as const) {
  test(`a floating chat that is ${how} stays in the hand, whatever comes in`, async ({ page }) => {
    await page.setViewportSize(BIG)
    const said = await open(page, 'many', { kept: JSON.stringify({
      v: 1, tabs: [2, 5, 1, 6], places: { along: 'across', parts: [{ is: 2, share: 0.5 }, { is: 5, share: 0.5 }] },
      floats: [{ chat: 1, left: 300, top: 100, width: 400, height: 400 }], windows: [], fills: null, now: 1, last: [],
    }) })
    await stands(page, [SECOND], ({ height }) => height > 0 && height < 500, 'it floats')
    const before = await boxOf(page, SECOND)
    const [x, y] = from === 'head' ? [before.x + 150, before.y + 20] : from === 'corner' ? [before.x + before.width - 8, before.y + before.height - 8] : [before.x - 2, before.y + 200]
    const to = { head: { ...before, x: before.x - 100, y: before.y + 60 }, corner: { ...before, width: before.width + 100, height: before.height + 60 }, edge: { ...before, x: before.x - 100, width: before.width + 100 } }[from]
    const by = { x: from === 'corner' ? 100 : -100, y: from === 'edge' ? 0 : 60 }
    await page.mouse.move(x, y)
    await page.mouse.down()
    // Dockview takes the first move only for where it begins.
    await page.mouse.move(x + Math.sign(by.x), y)
    await picture(page)
    await page.mouse.move(x + Math.sign(by.x) + by.x, y + by.y)
    await stands(page, [SECOND], (box) => isSame(box, to), 'in the hand')
    await tell(page, 'gallery-words', 'More of it. ')
    await tell(page, 'gallery-chat-goes', '6')
    // Another window puts the chat below it away.
    await tell(page, 'gallery-kept', JSON.stringify({ ...await kept(page) as object, places: 2, last: ['put away'] }))
    await picture(page)
    await picture(page)
    expect(isSame(await boxOf(page, SECOND), to)).toBe(true)
    await page.mouse.up()
    await expect(chat(page, RUNS)).toBeHidden()
    await stands(page, [SECOND], (box) => isSame(box, to), 'where it was let go')
    const all = await page.locator('.chats-places').boundingBox()
    await expect.poll(async () => {
      const [one] = ((await kept(page)) as { floats: { left: number; top: number; width: number; height: number }[] }).floats
      return one && all && isSame({ x: one.left + all.x, y: one.top + all.y, width: one.width, height: one.height }, to, 4)
    }).toBe(true)
    expect(said).toEqual([])
  })
}

test('a floating chat gets another size at its edge, and that is kept', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter')
  await arrange(page, 'Float over the others')
  await stands(page, [RUNS], ({ height }) => height < 500, 'it floats')
  const keptWidth = async () => ((await kept(page)) as { floats: { width: number }[] }).floats[0]?.width ?? 0
  const drag = async (by: number) => {
    const { x, y } = await boxOf(page, RUNS)
    await page.mouse.move(x - 2, y + 200)
    await page.mouse.down()
    // Dockview takes the first move only for where it begins. The browser makes one of several
    // that come at once, and then nothing would be left of them.
    await page.mouse.move(x - 2 + Math.sign(by), y + 200)
    await picture(page)
    await page.mouse.move(x - 2 + by, y + 200)
    await picture(page)
    await page.mouse.up()
  }
  await drag(-120)
  await expect.poll(keptWidth).toBeGreaterThan(600)
  await drag(200)
  await expect.poll(keptWidth).toBeLessThan(460)
  // Never smaller than a chat can be.
  await drag(400)
  await expect.poll(keptWidth).toBe(320)
  await stands(page, [RUNS], ({ width }) => width > 315, 'wide enough')
})

test('the grip in the corner of a floating chat makes it bigger both ways', async ({ page }) => {
  await page.setViewportSize(BIG)
  const said = await open(page, 'many', { kept: JSON.stringify({
    v: 1, tabs: [5, 1], places: 5, floats: [{ chat: 1, left: 100, top: 100, width: 400, height: 400 }], windows: [], fills: null, now: 1, last: [],
  }) })
  await stands(page, [SECOND], ({ height }) => height > 0 && height < 500, 'it floats')
  await line(page, SECOND).focus()
  const before = await boxOf(page, SECOND)
  await carry(page, page.locator('.chat-grip'), page.getByRole('main'), { x: 0.7, y: 0.9 })
  await page.mouse.up()
  await stands(page, [SECOND], (box) => box.width > before.width + 200 && box.height > before.height + 200 && Math.abs(box.x - before.x) < 1 && Math.abs(box.y - before.y) < 1, 'bigger, at the same place')
  await expect(line(page, SECOND)).toBeFocused()
  await expect.poll(async () => ((await kept(page)) as { floats: { width: number }[] }).floats[0]?.width ?? 0).toBeGreaterThan(600)
  expect(said).toEqual([])
})

// ---------------------------------------------------------------- What is kept

test('the page looks the same after a restart', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second+yarn/letter')
  await line(page, SECOND).focus()
  await arrange(page, 'Float over the others')
  await page.getByRole('separator').first().focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => JSON.stringify(await kept(page))).toContain('0.45')
  const names = [RUNS, SECOND, YARN]
  const before = await Promise.all(names.map((name) => boxOf(page, name)))
  await open(page, 'many', { kept: JSON.stringify(await kept(page)) })
  await stands(page, names, (...boxes) => boxes.every((box, i) => Math.abs(box.x - (before[i]?.x ?? 0)) < 1.5 && Math.abs(box.width - (before[i]?.width ?? 0)) < 1.5), 'the same')
  await expect(page.getByRole('tab')).toHaveCount(4)
  // Nobody did anything yet, so nothing is written.
  expect(await did(page)).toEqual([])
})

test('at 960 by 640 two stand beside each other and the rest are tabs; six fit at 1440 by 900', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs+second,yarn+letter,code+writes')
  await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(6)
  const before = await kept(page)
  await page.setViewportSize(SMALL)
  await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(2)
  await stands(page, [RUNS], ({ width }) => width >= 320, 'wide enough')
  // The rest can be reached: in the row, or behind the button at its end.
  const more = page.getByRole('button', { name: /more chats?$/ })
  await more.click()
  await expect(page.getByRole('menuitem').first()).toBeVisible()
  const [shown, hidden] = [await page.locator('.chat-tab').count(), await page.getByRole('menuitem').count()]
  expect(shown + hidden).toBe(6)
  await page.keyboard.press('Escape')
  await page.setViewportSize(BIG)
  await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(6)
  expect(await kept(page)).toEqual(before)
})

test('of a page that is broken, what is left opens, and the broken one is set aside', async ({ page }) => {
  await page.setViewportSize(BIG)
  const broken = { v: 1, tabs: [1, 5, 99_999], places: { along: 'across', parts: [{ is: 99_999, share: 0.5 }, { is: 'nonsense', share: 2 }] }, floats: [{ chat: 1, left: 9_000, top: -900, width: 510, height: 480 }], windows: 'none', fills: null, now: null, last: [] }
  await open(page, 'many', { kept: JSON.stringify(broken) })
  await expect(page.getByRole('region', { name: /^Chat: / }).first()).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(2)
  expect(await did(page)).toEqual([['set aside', broken]])
  for (const one of await page.getByRole('region', { name: /^Chat: / }).all()) await expect(one).toBeInViewport({ ratio: 0.99 })
})

test('the cross at a chat puts it away, the cross at a tab closes it, and neither stops an answer', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/writes,second')
  await line(page, WRITES).focus()
  await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).press('Enter')
  await expect(chat(page, WRITES)).toBeHidden()
  // Whoever pressed it goes on in the other one.
  await expect(line(page, SECOND)).toBeFocused()
  await expect(page.getByRole('tab', { name: `${WRITES} Writing` })).toBeVisible()
  await tell(page, 'gallery-words', 'More of it.')
  await tell(page, 'gallery-end')
  // It ended while nobody saw it.
  await expect(page.getByRole('tab', { name: `${WRITES} New` })).toBeVisible()
  await tab(page, WRITES).click()
  await expect(chat(page, WRITES)).toContainText('More of it.')
  await expect(page.getByRole('tab', { name: `${WRITES} New` })).toHaveCount(0)
  await tab(page, SECOND).locator('.chat-tab-close').click()
  await expect(tab(page, SECOND)).toHaveCount(0)
  expect((await did(page)).filter((one) => one === 'stop')).toEqual([])
})

test('after the last tab is closed, the page offers to begin a chat', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs')
  await tab(page, RUNS).focus()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New chat', exact: true })).toBeFocused()
  // And one that is begun there stands on the page.
  await page.getByRole('option').first().or(page.locator('.first-chat').getByRole('button').first()).first().click()
  await expect(chat(page, 'New chat')).toBeVisible()
})

test('a new chat stands beside the others, and with Shift only in the tabs', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs')
  for (const [keys, count] of [['Enter', 2], ['Shift+Enter', 2]] as const) {
    await page.getByRole('button', { name: 'New chat', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('searchbox', { name: 'Which model?' })).toBeFocused()
    await page.keyboard.press(keys)
    await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: /^Chat: / })).toHaveCount(count)
    if (keys === 'Enter') await expect(line(page, 'New chat')).toBeFocused()
  }
  await expect(page.getByRole('tab')).toHaveCount(3)
})

test('what only goes into the tabs takes the place of nothing, also not of the one that is used', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second+letter')
  await line(page, SECOND).focus()
  await expect(tab(page, SECOND)).toHaveAttribute('aria-current', 'true')
  await page.getByRole('button', { name: 'New chat', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('searchbox', { name: 'Which model?' })).toBeFocused()
  await page.keyboard.press('Shift+Enter')
  await expect(page.getByRole('tab')).toHaveCount(4)
  await expect(tab(page, SECOND)).toHaveAttribute('aria-current', 'true')
  await line(page, SECOND).focus()
  await carry(page, head(page, LETTER), page.getByRole('tablist'), { x: 0.5, y: 0.5 })
  await page.mouse.up()
  await expect(chat(page, LETTER)).toBeHidden()
  await expect(tab(page, SECOND)).toHaveAttribute('aria-current', 'true')
  await expect(line(page, SECOND)).toBeFocused()
})

test('a chat that goes to the trash leaves the page, and Tab leads to the way back and to the tabs', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second')
  await chat(page, RUNS).getByRole('button', { name: /^More about/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Move to Trash' }).focus()
  await page.keyboard.press('Enter')
  await expect(chat(page, RUNS)).toHaveCount(0)
  await expect(tab(page, RUNS)).toHaveCount(0)
  await stands(page, [SECOND], ({ width }) => width > 1_000, 'it has all of the page')
  await expect(page.getByRole('main')).toBeFocused()
  const back = page.getByRole('button', { name: 'Put it back' })
  const passed = new Set<string>()
  for (let i = 0; i < 40 && passed.size < 2; i++) {
    await page.keyboard.press('Tab')
    if (await tab(page, SECOND).evaluate((one) => one === document.activeElement)) passed.add('tab')
    if (await back.evaluate((one) => one === document.activeElement)) passed.add('way back')
  }
  expect([...passed].sort()).toEqual(['tab', 'way back'])
  // Put back, it stands where it was.
  await back.focus()
  await page.keyboard.press('Enter')
  await stands(page, [RUNS, SECOND], isLeftOf, 'where it was')
})

/** Counts the keys that get as far as the window's own shortcuts would. */
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: string[] }).heard)

for (const [what, takesAway] of [
  ['the chat goes to the trash in another window', (page: Page) => tell(page, 'gallery-chat-goes', '1')],
  ['another window puts the chat away', async (page: Page) => { await tell(page, 'gallery-kept', JSON.stringify({ ...(await kept(page)) as object, places: 5, now: 5, last: ['anew'] })) }],
] as const) {
  test(`nothing that somebody types does anything after ${what}`, async ({ page }) => {
    const isKept = what.startsWith('another')
    await page.setViewportSize(BIG)
    await open(page, 'many/runs,second/letter')
    const main = page.getByRole('main')
    await line(main, RUNS).focus()
    await page.keyboard.type('Of this one')
    await line(main, SECOND).focus()
    await page.keyboard.type('Half a sent')
    await takesAway(page)
    await expect(chat(main, SECOND)).toBeHidden()
    await expect(main).toBeFocused()
    await page.evaluate(() => {
      const all: string[] = []
      Object.assign(window, { heard: all })
      window.addEventListener('keydown', ({ key }) => { if (key !== 'Shift' && key !== 'Meta' && key !== 'Control') all.push(key) })
    })
    const before = await kept(page)
    const keys = async () => {
      await page.keyboard.type('ence and the rest of it.')
      await page.keyboard.press('Enter')
      for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
      for (const key of [undo, 'Shift+Enter', 'Meta+Enter', 'Delete', 'ArrowDown']) await page.keyboard.press(key)
    }
    await keys()
    // Also after a pause to think.
    await page.waitForTimeout(700)
    await keys()
    await expect(main).toBeFocused()
    expect(await heard(page)).toEqual([])
    expect(await line(main, RUNS).inputValue()).toBe('Of this one')
    await expect(main.getByRole('tab')).toHaveCount(isKept ? 3 : 2)
    expect(await kept(page)).toEqual(before)
    expect((await did(page)).flat()).not.toContain('say')
    // Tab goes on as usual, and from then on every key counts.
    await page.keyboard.press('Tab')
    await expect(main).not.toBeFocused()
    await page.keyboard.press('x')
    expect(await heard(page)).toEqual(['Tab', 'x'])
    // What was begun is still with that chat.
    if (isKept) await tab(main, SECOND).click()
    else await tell(page, 'gallery-chat-comes', '1')
    await expect(line(main, SECOND)).toHaveValue('Half a sent')
  })
}

test('an answer that ended in a window of its own is nothing new', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/writes,second')
  await line(page, WRITES).focus()
  await arrange(page, 'Open in a window of its own')
  const its = page.getByRole('tab', { name: WRITES })
  await expect(its).toHaveAccessibleName(`${WRITES} In a window of its own Writing`)
  await tell(page, 'gallery-end')
  await expect(its).toHaveAccessibleName(`${WRITES} In a window of its own`)
})

// ---------------------------------------------------------------- Several windows

test('two windows change the page at the same moment, and nothing of either is lost', async ({ page }) => {
  await page.setViewportSize({ width: 1_300, height: 1_500 })
  await open(page, 'two/runs,second/letter,code', { slow: '1' })
  const [one, other] = [page.getByRole('main', { name: 'Window 1' }), page.getByRole('main', { name: 'Window 2' })]
  await tab(one, LETTER).focus()
  await page.keyboard.press('Delete')
  await tab(other, CODE).focus()
  await page.keyboard.press('Delete')
  // Each sees only its own so far.
  await expect(tab(one, CODE)).toBeVisible()
  await expect(tab(other, LETTER)).toBeVisible()
  await expect(async () => {
    await tell(page, 'gallery-take')
    for (const window of [one, other]) await expect(window.getByRole('tab')).toHaveCount(2, { timeout: 200 })
  }).toPass()
  await expect.poll(async () => ((await kept(page)) as { tabs: number[] }).tabs).toHaveLength(2)
})

test('two windows delayed for eleven seconds while waiting to save still keep both changes', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 1_300, height: 1_500 })
  const said = await open(page, 'two/runs,second/letter,code', { slow: '1' })
  const [one, other] = [page.getByRole('main', { name: 'Window 1' }), page.getByRole('main', { name: 'Window 2' })]
  await tab(one, LETTER).focus()
  await page.keyboard.press('Delete')
  await tab(other, CODE).focus()
  await page.keyboard.press('Delete')
  await expect(tab(one, LETTER)).toHaveCount(0)
  await expect(tab(other, CODE)).toHaveCount(0)
  await page.clock.fastForward(11_000)
  await expect(async () => {
    await tell(page, 'gallery-take')
    for (const window of [one, other]) await expect(window.getByRole('tab')).toHaveCount(2, { timeout: 200 })
  }).toPass()
  await expect.poll(async () => ((await kept(page)) as { tabs: number[] }).tabs).toHaveLength(2)
  expect(said).toEqual([])
})

for (const how of ['at once', 'one right after the other'] as const) {
  test(`when another window puts all chats away ${how}, the keyboard goes from their line to the page`, async ({ page }) => {
    await page.setViewportSize(BIG)
    await open(page, 'many/runs,second')
    await page.getByRole('separator').focus()
    const before = await kept(page) as { tabs: number[]; last: string[] }
    const none = { ...before, places: null, now: null, last: [...before.last, 'put away'] }
    const one = { ...before, places: before.tabs[0], now: before.tabs[0], last: [...before.last, 'one put away'] }
    await page.evaluate(async (pages) => {
      for (const detail of pages) {
        window.dispatchEvent(new CustomEvent('gallery-kept', { detail }))
        await new Promise((go) => { setTimeout(go) })
      }
    }, (how === 'at once' ? [none] : [one, none]).map((its) => JSON.stringify(its)))
    await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()
    await expect(page.getByRole('separator')).toHaveCount(0)
    await expect(page.getByRole('main')).toBeFocused()
  })
}

test('the keyboard stays somewhere when another window takes away the line that it was on', async ({ page }) => {
  await page.setViewportSize({ width: 1_300, height: 1_500 })
  await open(page, 'two/runs,second+letter')
  const [one, other] = [page.getByRole('main', { name: 'Window 1' }), page.getByRole('main', { name: 'Window 2' })]
  await one.locator('[role=separator][aria-orientation=horizontal]').focus()
  const putAway = (name: string) => chat(other, name).getByRole('button', { name: 'Put away, it stays in the tabs' }).evaluate((button: HTMLElement) => { button.click() })
  await putAway(LETTER)
  await expect(chat(one, LETTER)).toBeHidden()
  await expect(one.getByRole('separator')).toBeFocused()
  await putAway(SECOND)
  await expect(one.getByRole('separator')).toHaveCount(0)
  await expect(line(one, RUNS)).toBeFocused()
})

for (const isOwn of [false, true]) {
  test(`an arrow right after ${isOwn ? 'one’s own step took the line away moves the next one' : 'another window took the line away moves no other one'}`, async ({ page }) => {
    await page.clock.install()
    await page.setViewportSize({ width: 1_300, height: 1_500 })
    await open(page, 'two/runs,second+letter')
    await page.clock.pauseAt(Date.now() + 60_000)
    const one = page.getByRole('main', { name: 'Window 1' })
    const upright = one.locator('[role=separator][aria-orientation=vertical]')
    const stands = () => upright.getAttribute('aria-valuenow')
    await one.locator('[role=separator][aria-orientation=horizontal]').focus()
    await chat(isOwn ? one : page.getByRole('main', { name: 'Window 2' }), LETTER)
      .getByRole('button', { name: 'Put away, it stays in the tabs' })
      .evaluate((button: HTMLElement) => { button.click() })
    await expect(upright).toBeFocused()
    const before = await stands()
    await page.keyboard.press('ArrowRight')
    await page.clock.runFor(100)
    if (isOwn) {
      await expect.poll(stands).not.toBe(before)
      return
    }
    expect(await stands()).toBe(before)
    await page.clock.runFor(500)
    await page.keyboard.press('ArrowRight')
    await expect.poll(stands).not.toBe(before)
  })
}

test('when another window closes the focused tab, focus moves to the next or last tab or New chat and keys rest', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 1_300, height: 1_500 })
  const said = await open(page, 'two/runs,second/letter')
  await page.clock.pauseAt(Date.now() + 60_000)
  const [one, other] = [page.getByRole('main', { name: 'Window 1' }), page.getByRole('main', { name: 'Window 2' })]
  const closeInOther = (name: string) =>
    tab(other, name).locator('.chat-tab-close').evaluate((button: HTMLElement) => { button.click() })

  // Middle tab closed by the other window: focus moves to the next tab, and keys rest first.
  await tab(one, SECOND).focus()
  await expect(tab(one, SECOND)).toBeFocused()
  await closeInOther(SECOND)
  await expect(tab(one, SECOND)).toHaveCount(0)
  await expect(tab(one, LETTER)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(chat(one, LETTER)).toHaveCount(0)
  await expect(tab(one, LETTER)).toBeFocused()
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await page.clock.runFor(500)
  await expect(chat(one, LETTER)).toBeVisible()

  // Last tab closed by the other window: focus moves to the last remaining tab, and keys rest first.
  await tab(one, LETTER).focus()
  await expect(tab(one, LETTER)).toBeFocused()
  await closeInOther(LETTER)
  await expect(tab(one, LETTER)).toHaveCount(0)
  await expect(tab(one, RUNS)).toBeFocused()
  await page.keyboard.press('Delete')
  await page.clock.runFor(200)
  await expect(tab(one, RUNS)).toBeVisible()
  await expect(tab(one, RUNS)).toBeFocused()
  await page.clock.runFor(500)

  // Only remaining tab closed by the other window: focus moves to this window’s New chat button, and keys rest first.
  await closeInOther(RUNS)
  await expect(tab(one, RUNS)).toHaveCount(0)
  const newChat = one.getByRole('button', { name: 'New chat', exact: true })
  await expect(newChat).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(page.getByRole('dialog', { name: 'New chat' })).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await page.clock.runFor(500)
  await expect(page.getByRole('dialog', { name: 'New chat' })).toBeVisible()
  expect(said).toEqual([])
})

test('a chat in a window of its own stands there only', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/letter', { asks: 'second' })
  await chat(page, SECOND).getByRole('button', { name: /^More about/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Open in a window of its own' }).focus()
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toHaveCount(0)
  // Its menu went with it, so the keyboard goes on in the other chat.
  await expect(line(page, RUNS)).toBeFocused()
  await expect(page.getByRole('tab', { name: `${SECOND} In a window of its own` })).toHaveAttribute('aria-selected', 'false')
  await expect.poll(async () => (await did(page)).flat()).toContain('/chat/1')
  await expect.poll(async () => ((await kept(page)) as { windows: number[] }).windows).toEqual([1])
  const there = JSON.stringify(await kept(page))
  await line(page, RUNS).press('Meta+Alt+a')
  await expect.poll(async () => (await did(page)).flat().filter((one) => one === '/chat/1')).toHaveLength(2)
  expect(JSON.stringify(await kept(page))).toBe(there)
  // A press on its tab brings it back.
  await tab(page, SECOND).click()
  await expect(chat(page, SECOND)).toBeVisible()
  await expect.poll(async () => ((await kept(page)) as { windows: number[] }).windows).toEqual([])

  // Its own window: first as it was opened, then after it was brought back.
  await page.setViewportSize({ width: 620, height: 640 })
  await open(page, 'window/second', { kept: there })
  await expect(chat(page, SECOND)).toBeVisible()
  await chat(page, SECOND).getByRole('button', { name: 'Put it back into the big window' }).focus()
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'This chat is in the big window' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show it here' })).toBeFocused()
  await page.getByRole('button', { name: 'Show it here' }).click()
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(line(page, SECOND)).toBeFocused()
})

test('a chat in a window of its own moves focus on location changes, and rests keys when another window did it', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 620, height: 640 })
  const inOwn = { v: 1, tabs: [5, 1], places: 5, floats: [], windows: [1], fills: null, now: 5, last: ['start'] }
  const said = await open(page, 'window/second', { kept: JSON.stringify(inOwn) })
  await page.clock.pauseAt(Date.now() + 60_000)

  // Local action: “Put it back into the big window” focuses “Show it here”, and Enter undoes it without waiting.
  await chat(page, SECOND).getByRole('button', { name: 'Put it back into the big window' }).focus()
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toHaveCount(0)
  const showHere = page.getByRole('button', { name: 'Show it here' })
  await expect(showHere).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(line(page, SECOND)).toBeFocused()

  // Another window brings the chat back into the big window: focus moves to “Show it here” and keys rest first.
  await expect.poll(async () => ((await kept(page)) as { windows: number[] }).windows).toEqual([1])
  const current = (await kept(page)) as { tabs: number[]; last: string[] }
  await tell(page, 'gallery-kept', JSON.stringify({
    ...current, places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 1, share: 0.5 }] }, windows: [], now: 1, last: [...current.last, 'from-big'],
  }))
  await expect(chat(page, SECOND)).toHaveCount(0)
  await expect(showHere).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(chat(page, SECOND)).toHaveCount(0)
  await expect(showHere).toBeFocused()
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(line(page, SECOND)).toBeFocused()

  // Reverse external transition: another window returns it while “Show it here” has focus.
  await expect.poll(async () => ((await kept(page)) as { windows: number[] }).windows).toEqual([1])
  const backInBig = (await kept(page)) as { tabs: number[]; last: string[] }
  await tell(page, 'gallery-kept', JSON.stringify({
    ...backInBig, places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 1, share: 0.5 }] }, windows: [], now: 1, last: [...backInBig.last, 'big-again'],
  }))
  await expect(showHere).toBeFocused()
  await page.clock.runFor(500)
  await expect.poll(async () => ((await kept(page)) as { windows: number[] }).windows).toEqual([])
  const inOwnAgain = (await kept(page)) as { tabs: number[]; last: string[] }
  await tell(page, 'gallery-kept', JSON.stringify({
    ...inOwnAgain, places: 5, windows: [1], now: 5, last: [...inOwnAgain.last, 'own-again'],
  }))
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(line(page, SECOND)).toBeFocused()
  const putBack = chat(page, SECOND).getByRole('button', { name: 'Put it back into the big window' })
  await putBack.focus()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(chat(page, SECOND)).toBeVisible()
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toHaveCount(0)
  await expect(showHere).toBeFocused()
  expect(said).toEqual([])
})

test('closing the tab of a chat that is open in its own window leaves it open there, and putting it back works after', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 620, height: 640 })
  const inOwn = { v: 1, tabs: [5, 1], places: 5, floats: [], windows: [1], fills: null, now: 5, last: ['start'] }
  const said = await open(page, 'window/second', { kept: JSON.stringify(inOwn) })
  await page.clock.pauseAt(Date.now() + 60_000)

  await line(page, SECOND).focus()
  await expect(line(page, SECOND)).toBeFocused()
  // Another window closes SECOND’s tab: it stands in neither tabs nor windows.
  await tell(page, 'gallery-kept', JSON.stringify({ v: 1, tabs: [5], places: 5, floats: [], windows: [], fills: null, now: 5, last: ['start', 'closed'] }))
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'This chat is in the big window' })).toHaveCount(0)
  await expect(line(page, SECOND)).toBeFocused()
  expect(await did(page)).toEqual([])

  // Putting it back into the big window works right away without resting keys.
  const putBack = chat(page, SECOND).getByRole('button', { name: 'Put it back into the big window' })
  await putBack.focus()
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toHaveCount(0)
  const showHere = page.getByRole('button', { name: 'Show it here' })
  await expect(showHere).toBeFocused()
  await expect.poll(async () => ((await kept(page)) as { tabs: number[]; windows: number[] })).toMatchObject({ tabs: [5, 1], windows: [] })

  // Take it back here, close its tab again from another window, and then reopen it in the big window.
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toBeVisible()
  await expect(line(page, SECOND)).toBeFocused()
  const now = (await kept(page)) as { last: string[] }
  await tell(page, 'gallery-kept', JSON.stringify({ v: 1, tabs: [5], places: 5, floats: [], windows: [], fills: null, now: 5, last: [...now.last, 'closed-again'] }))
  await expect(chat(page, SECOND)).toBeVisible()
  await tell(page, 'gallery-kept', JSON.stringify({
    v: 1, tabs: [5, 1], places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 1, share: 0.5 }] },
    floats: [], windows: [], fills: null, now: 1, last: [...now.last, 'reopened'],
  }))
  await expect(chat(page, SECOND)).toHaveCount(0)
  await expect(showHere).toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(200)
  await expect(chat(page, SECOND)).toHaveCount(0)
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(chat(page, SECOND)).toBeVisible()
  expect(said).toEqual([])
})

test('a window that can’t be opened leaves the chat where it is, and says why', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second', { wait: '1' })
  await arrange(page, 'Open in a window of its own')
  await tell(page, 'gallery-answer', 'There are 4 more windows already. Close one of them, then try again.')
  await expect(page.getByText('There are 4 more windows already.')).toBeVisible()
  await expect(chat(page, RUNS)).toBeVisible()
})

// ---------------------------------------------------------------- For everybody

test('a tab that asks or writes says so to a screen reader too', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'many/runs,second/writes,letter', { asks: 'second' })
  await expect(page.getByRole('tab', { name: `${WRITES} Writing` })).toBeVisible()
  await expect(page.getByRole('tab', { name: `${SECOND} Asks you something` })).toBeVisible()
  await expect(page.getByRole('tablist')).toMatchAriaSnapshot(`
    - tablist "Open chats":
      - tab "${RUNS}" [selected]
      - tab "${SECOND} Asks you something" [selected]
      - tab "${WRITES} Writing"
      - tab /Thank-you letter/
  `)
})

for (const { theme, mode } of twoPalettes) {
  test(`no barriers with many chats: ${theme}, ${mode}`, async ({ page }) => {
    await page.setViewportSize(BIG)
    // The one that floats lies over nothing that has words: axe can't tell whether those can be read.
    const said = await open(page, 'many', { theme, mode, asks: 'letter', kept: JSON.stringify({
      v: 1, tabs: [20, 1, 5, 6, 2], places: { along: 'across', parts: [{ is: 5, share: 0.5 }, { is: 20, share: 0.5 }] }, floats: [{ chat: 1, left: 640, top: 60, width: 510, height: 480 }], windows: [2], fills: null, now: 1, last: [],
    }) })
    await stands(page, [SECOND], ({ width, height }) => width > 500 && height > 470 && height < 490, 'it floats')
    await expect(chat(page, SECOND).getByText(', Medium, Fast')).toBeVisible()
    await expectNoBarriers(page)
    await carry(page, tab(page, LETTER), chat(page, RUNS), { x: 0.1, y: 0.5 })
    await expect(landing(page)).toBeVisible()
    const { violations, passes } = await new AxeBuilder({ page }).include('.chats-lands').include('.chats-held').withRules('color-contrast').analyze()
    expect(violations.flatMap(({ nodes }) => nodes.map(({ html }) => html))).toEqual([])
    expect(passes.flatMap(({ nodes }) => nodes).length).toBeGreaterThan(1)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(said).toEqual([])
  })
}

test('nothing is cut off or too small to be pressed on the page without a chat, with one behind it', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'many/writes')
  await chat(page, WRITES).getByRole('button', { name: 'Put away, it stays in the tabs' }).click()
  await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()
  await expectNothingCutOff(page)
  await expectBigEnough(page)
})

for (const [name, size, look] of inLooks([['the widest letters', SMALL, { font: 'lexend' }], ['a big window', BIG, { mode: 'dark' }]] as const)) {
  test(`nothing is cut off or too small to be pressed: ${name}`, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, 'many/runs,second/letter,writes,code', look)
    await expectNothingCutOff(page)
    await expectBigEnough(page)
  })
}
