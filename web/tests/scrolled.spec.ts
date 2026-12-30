import { expect, test, type Locator, type Page } from '@playwright/test'
import { openGallery } from './gallery.ts'

// Agents change a list while somebody scrolls it or holds something down. Their own scrolling
// always wins, and nothing moves under a press. The same in every kind of list: see
// `src/parts/scrolled.ts`.

test.use({ viewport: { width: 1194, height: 700 } })

interface Kind {
  open: (page: Page) => Promise<unknown>
  list: (page: Page) => Locator
  line: string
  /** Many new lines come above the one that has the focus, in this very moment. */
  above: string
}
/** So many as in the list and on the board of the issues. */
const issues = (layout: 'list' | 'board'): Kind => ({
  open: (page) => openGallery(page, { only: 'issues', layout, rows: '200' }),
  list: (page) => page.locator(layout === 'list' ? '.issue-list' : '.issue-cards').first(),
  line: '[data-issue]',
  above: 'issues',
})
/** A screen alone, as it stands in the window. */
const openScreen = async (page: Page, only: string, more = '') => {
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?mode=light&only=${only}${more}`)
  await page.evaluate(() => document.fonts.ready)
}
const kinds: Record<string, Kind> = {
  'the list of issues': issues('list'),
  'the board': issues('board'),
  'the inbox': {
    open: (page) => openScreen(page, 'Inbox', '&many=60'),
    list: (page) => page.getByRole('listbox'),
    line: '.pane-item',
    above: 'lines-above',
  },
  'My issues': {
    open: async (page) => {
      await page.setViewportSize({ width: 1194, height: 420 })
      await openScreen(page, 'MyIssues')
    },
    list: (page) => page.getByRole('grid', { name: 'My issues' }),
    line: '[data-issue]',
    above: 'mine-above',
  },
}

/** Longer than a list puts a line into sight again. */
const pictures = (page: Page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
  })
const focused = (page: Page) => page.evaluate(() => document.activeElement?.closest('[data-key]')?.getAttribute('data-key') ?? document.activeElement?.tagName)
const top = (list: Locator) => list.evaluate((one) => Math.round(one.scrollTop))
/** How much of the line with the focus shows in its list, in pixels. */
const shows = (list: Locator) =>
  list.evaluate((one) => {
    const [its, box] = [document.activeElement?.getBoundingClientRect(), one.getBoundingClientRect()]
    return its && one.contains(document.activeElement) ? Math.round(Math.min(its.bottom, box.bottom) - Math.max(its.top, box.top)) : -1
  })

/** Everything in one turn, so the browser can't say yet that something was scrolled. */
const inOneTurn = (list: Locator, what: { above: string; to?: number; by?: 'wheel' | 'touchmove' | 'scrollbar' }) =>
  list.evaluate((one, { above, to, by }) => {
    if (by === 'wheel') one.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 }))
    if (by === 'touchmove') one.dispatchEvent(new Event('touchmove', { bubbles: true }))
    if (to !== undefined) one.scrollTop = to < 0 ? one.scrollHeight : to
    if (above !== 'issues') {
      window.dispatchEvent(new CustomEvent('gallery-do', { detail: above }))
      return
    }
    const { rows, give } = window.gallery
    // Of the same group as the first one, and before it.
    const like = rows.find(({ id }) => id === (one.getAttribute('data-first') ?? one.querySelector('[data-issue]')?.getAttribute('data-issue')))
    if (!like) throw new Error('Nothing says which issue is the first one.')
    give({ rows: [...Array.from({ length: 30 }, (_, i) => ({ ...like, id: `NEW-${String(i)}`, order: -1000 - i })), ...rows] })
  }, what)

for (const [name, { open, list, line, above }] of Object.entries(kinds)) {
  const start = async (page: Page) => {
    await open(page)
    const its = list(page)
    // The second one, so that something is above it.
    await its.locator(line).nth(1).focus()
    await pictures(page)
    // Far down it isn't drawn any more, and what comes in above is like that one.
    await its.evaluate((one, sel) => { one.setAttribute('data-first', one.querySelector(sel)?.getAttribute('data-key') ?? '') }, line)
    return { its, id: await focused(page) }
  }

  test(`${name}: a line that others push out of sight comes back into sight`, async ({ page }) => {
    const { its, id } = await start(page)
    await inOneTurn(its, { above })
    await expect.poll(() => its.evaluate((one) => one.scrollTop)).toBeGreaterThan(100)
    await pictures(page)
    expect(await focused(page)).toBe(id)
    expect(await shows(its)).toBeGreaterThan(20)
  })

  for (const by of ['wheel', 'touchmove', 'scrollbar'] as const) {
    test(`${name}: whoever scrolls away by ${by} in the moment of a change stays there`, async ({ page }) => {
      const { its, id } = await start(page)
      await inOneTurn(its, { above, to: -1, by })
      const there = await top(its)
      expect(there).toBeGreaterThan(50)
      await pictures(page)
      expect(await top(its)).toBe(there)
      expect(await focused(page)).toBe(id)
      // The next change doesn't bring them back either.
      if (above === 'issues') await page.evaluate(() => { window.gallery.give({ rows: window.gallery.rows.slice(1) }) })
      await pictures(page)
      expect(await top(its)).toBe(there)
    })
  }

  // In the inbox a scroll in the very first picture after that is undone, and always was.
  if (name !== 'the inbox') {
    test(`${name}: whoever scrolls away right after the focus came to a line stays there`, async ({ page }) => {
      const { its } = await start(page)
      const there = await its.evaluate(async (one, sel) => {
        const w = window as unknown as { trace?: string[] }
        w.trace = []
        const say = (what: string) => w.trace?.push(`${performance.now().toFixed(1)} ${what} top ${String(one.scrollTop)}`)
        const real = Element.prototype.scrollIntoView
        Element.prototype.scrollIntoView = function (...all) { say(`scrollIntoView before ${String(this.className).slice(0, 30)}`); real.apply(this, all); say('after') }
        one.addEventListener('scroll', () => { say('scroll event') })
        let n = 0
        const each = () => { say(`picture ${String(n)}`); if (++n < 12) requestAnimationFrame(each) }
        requestAnimationFrame(each)
        one.querySelectorAll<HTMLElement>(sel)[2]?.focus()
        say('focused')
        await new Promise(requestAnimationFrame)
        say('scrolls')
        one.scrollTop = one.scrollHeight
        return Math.round(one.scrollTop)
      }, line)
      expect(there).toBeGreaterThan(50)
      await pictures(page)
      process.stdout.write(`TRACE ${name}\n${(await page.evaluate(() => (window as unknown as { trace?: string[] }).trace ?? [])).join('\n')}\n`)
      // Its end can still move until the list has measured the lines there.
      expect(await top(its)).toBeGreaterThan(there / 2)
      expect(await shows(its)).toBeLessThanOrEqual(0)
    })
  }

  test(`${name}: whoever goes to another line in the moment of a change keeps that one in sight`, async ({ page }) => {
    const { its } = await start(page)
    // Away from the first one, and back up by hand.
    await its.evaluate((one) => { one.scrollTop = one.scrollHeight })
    await pictures(page)
    const last = await its.evaluate((one, sel) => {
      const { top, bottom } = one.getBoundingClientRect()
      const seen = [...one.querySelectorAll<HTMLElement>(sel)].filter((it) => it.getBoundingClientRect().top >= top && it.getBoundingClientRect().bottom <= bottom)
      seen.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      seen.at(-1)?.focus()
      return document.activeElement?.closest('[data-key]')?.getAttribute('data-key')
    }, line)
    await inOneTurn(its, { above })
    await pictures(page)
    expect(await focused(page)).toBe(last)
    expect(await shows(its)).toBeGreaterThan(20)
  })

  test(`${name}: a press whose end nobody said holds nothing still once a key is pressed`, async ({ page }) => {
    const { its, id } = await start(page)
    // As with a menu of the system: the button goes up there, and the page never hears of it.
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, buttons: 2, button: 2, pointerType: 'mouse' })))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    await pictures(page)
    await inOneTurn(its, { above })
    await expect.poll(() => shows(its)).toBeGreaterThan(20)
    expect(await focused(page)).toBe(id)
  })

  test(`${name}: nothing moves while a button of the mouse is down, and after that the line comes back into sight`, async ({ page }) => {
    const { its, id } = await start(page)
    await page.mouse.move(1, 1)
    await page.mouse.down()
    // The press is on an empty place, and takes the focus along.
    await its.locator(`[data-key="${id ?? ''}"]`).focus()
    await pictures(page)
    await inOneTurn(its, { above })
    await pictures(page)
    expect(await top(its)).toBe(0)
    await page.mouse.up()
    await expect.poll(() => shows(its)).toBeGreaterThan(20)
    expect(await focused(page)).toBe(id)
  })

  test(`${name}: whoever scrolls away while a button is down stays there after it`, async ({ page }) => {
    const { its, id } = await start(page)
    await page.mouse.move(1, 1)
    await page.mouse.down()
    await its.locator(`[data-key="${id ?? ''}"]`).focus()
    await pictures(page)
    await inOneTurn(its, { above })
    await pictures(page)
    await its.evaluate((one) => { one.scrollTop = one.scrollHeight })
    // Its end can still move until the list has measured the lines there.
    await pictures(page)
    const there = await top(its)
    expect(there).toBeGreaterThan(50)
    await page.mouse.up()
    await pictures(page)
    expect(await top(its)).toBe(there)
  })
}

for (const layout of ['list', 'board'] as const) {
  const { open, list, line } = issues(layout)
  /** The last one has the focus, and stands at the end. */
  const atTheEnd = async (page: Page) => {
    await open(page)
    const its = list(page)
    await its.locator(line).first().focus()
    await page.keyboard.press('End')
    await pictures(page)
    await pictures(page)
    expect(await shows(its)).toBeGreaterThan(20)
    return { its, id: await focused(page), from: await top(its) }
  }

  test(`the ${layout}: whoever scrolls up from the end while changes keep coming stays there`, async ({ page }) => {
    const { its, id, from } = await atTheEnd(page)
    await its.evaluate(async (one) => {
      const has = document.activeElement?.getAttribute('data-issue')
      const status = window.gallery.rows.find((row) => row.id === has)?.status
      // Two others of the same group change places, about every 50 milliseconds.
      const [first, second] = window.gallery.rows.filter((row) => row.status === status && row.id !== has).slice(-5, -3)
      if (!first || !second) throw new Error('There are too few issues in the last group.')
      for (let picture = 0; picture < 60; picture++) {
        await new Promise(requestAnimationFrame)
        if (picture % 3 === 0) {
          const isTurned = picture % 2 === 0
          const order = new Map([[first.id, isTurned ? second.order : first.order], [second.id, isTurned ? first.order : second.order]])
          window.gallery.give({ rows: window.gallery.rows.map((row) => ({ ...row, order: order.get(row.id) ?? row.order })) })
        }
        // The changes have been coming for a while when the hand begins, and go on after it.
        if (picture >= 20 && picture < 40) one.scrollTop -= 25
      }
    })
    await pictures(page)
    // The first of the 20 steps may be lost: a list that got shorter goes up in the same way.
    expect(from - await top(its)).toBeGreaterThan(450)
    expect(await focused(page)).toBe(id)
  })

  test(`the ${layout}: whoever scrolls up from the end in the moment of a change stays there`, async ({ page }) => {
    const { its, id, from } = await atTheEnd(page)
    await its.evaluate((one) => {
      const { rows, give } = window.gallery
      const like = rows.find((row) => row.id === document.activeElement?.getAttribute('data-issue'))
      if (!like) throw new Error('No issue has the focus.')
      // React draws at once what comes in such an event. So the change is there before the browser
      // says that something was scrolled. The new one comes last, so nothing in sight moves by it.
      window.addEventListener('change', () => {
        one.scrollTop -= 300
        give({ rows: [...rows, { ...like, id: 'NEW-1', order: 90_000 }] })
      }, { once: true })
      window.dispatchEvent(new Event('change'))
    })
    await pictures(page)
    expect(from - await top(its)).toBeGreaterThan(250)
    expect(await focused(page)).toBe(id)
  })
}

test('nothing moves while something is dragged, also after the browser has taken the pointer for it', async ({ page }) => {
  await openGallery(page, { only: 'issues', layout: 'board', rows: '200' })
  const its = page.locator('.issue-cards').first()
  await its.locator('[data-issue]').nth(1).focus()
  await pictures(page)
  // As WebKit tells of a drag: the pointer is gone, and only the end of the drag is said.
  await page.evaluate(() => {
    const { body } = document
    body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, buttons: 1, pointerType: 'mouse' }))
    body.dispatchEvent(new DragEvent('dragstart', { bubbles: true }))
    body.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerType: 'mouse' }))
  })
  await inOneTurn(its, { above: 'issues' })
  await pictures(page)
  expect(await top(its)).toBe(0)
  await page.evaluate(() => document.body.dispatchEvent(new DragEvent('dragend', { bubbles: true })))
  await expect.poll(() => shows(its)).toBeGreaterThan(20)
})

test('whoever has scrolled the board sideways stays there, too', async ({ page }) => {
  await page.setViewportSize({ width: 726, height: 574 })
  await openGallery(page, { only: 'issues', layout: 'board', rows: '200' })
  const board = page.locator('.issue-board')
  // With the columns of what is finished, the first one can go out of sight.
  for (let strips = await page.locator('.issue-strip').count(); strips > 0; strips--) await page.locator('.issue-strip').first().click()
  // The last one that was opened has the focus now, and is brought into sight.
  await pictures(page)
  await board.evaluate((one) => { one.scrollLeft = 0 })
  const its = page.locator('.issue-cards').first()
  await its.locator('[data-issue]').nth(1).focus()
  await pictures(page)
  await board.evaluate((one) => { one.scrollLeft = one.scrollWidth })
  const left = () => board.evaluate((one) => Math.round(one.scrollLeft))
  const there = await left()
  expect(there).toBeGreaterThan(200)
  await expect(its).not.toBeInViewport()
  await pictures(page)
  await inOneTurn(its, { above: 'issues' })
  await pictures(page)
  expect(await left()).toBe(there)
  // Also in the same moment as they scroll.
  await board.evaluate((one) => { one.scrollLeft = 0 })
  await its.locator('[data-issue]').first().focus()
  await pictures(page)
  await page.evaluate(() => {
    const one = document.querySelector('.issue-board')
    if (one) one.scrollLeft = one.scrollWidth
    const { rows, give } = window.gallery
    const [like] = rows
    if (like) give({ rows: [...Array.from({ length: 30 }, (_, i) => ({ ...like, id: `MORE-${String(i)}`, order: -5000 - i })), ...rows] })
  })
  await pictures(page)
  expect(await left()).toBe(there)
})

test('a finger that stays on the page holds everything still, too', async ({ page }) => {
  await openGallery(page, { only: 'issues', layout: 'board', rows: '200' })
  const its = page.locator('.issue-cards').first()
  await its.locator('[data-issue]').nth(1).focus()
  await pictures(page)
  const finger = (kind: string, touches: number) =>
    page.evaluate(([type, count]) => {
      // The Mac's WebKit has no fingers of its own.
      document.body.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: Array.from({ length: count }) }))
    }, [kind, touches] as const)
  await finger('touchstart', 1)
  await inOneTurn(its, { above: 'issues' })
  await pictures(page)
  expect(await top(its)).toBe(0)
  await finger('touchend', 0)
  await expect.poll(() => shows(its)).toBeGreaterThan(20)
})

test.describe('a line that agents move or take away', () => {
  const list = (page: Page, name: 'Open lines' | 'Done lines') => page.getByRole('grid', { name })
  const agent = (page: Page, id: string, to: 'open' | 'done' | null) =>
    page.evaluate((detail) => {
      window.dispatchEvent(new CustomEvent('gallery-line', { detail }))
    }, { id, to })
  const start = async (page: Page) => {
    await openGallery(page, { only: 'lines' })
    await page.locator('.gallery-line[data-key="LIN-2"]').focus()
    await pictures(page)
  }

  test('to another list, while somebody has scrolled away from it: neither list moves', async ({ page }) => {
    await start(page)
    await list(page, 'Open lines').evaluate((one) => { one.scrollTop = 700 })
    await pictures(page)
    await agent(page, 'LIN-2', 'done')
    // Longer than it looks for a line that isn't drawn.
    for (let i = 0; i < 5; i++) await pictures(page)
    expect([await top(list(page, 'Open lines')), await top(list(page, 'Done lines'))]).toEqual([700, 0])
    // The line is far down there. The page has the keyboard, and no other line got it.
    expect(await focused(page)).toBe('MAIN')
  })

  test('for good, while somebody has scrolled away from it: the list stays, and the next one has the focus', async ({ page }) => {
    await start(page)
    await list(page, 'Open lines').evaluate((one) => { one.scrollTop = 700 })
    await pictures(page)
    await agent(page, 'LIN-2', null)
    await expect.poll(() => focused(page)).toBe('LIN-3')
    await pictures(page)
    expect(await top(list(page, 'Open lines'))).toBe(700)
  })

  test('for good, by keys and the wheel as somebody uses them: the list stays, and the next one has the focus', async ({ page }) => {
    await openGallery(page, { only: 'lines' })
    await page.locator('.gallery-line[data-key="LIN-1"]').focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    expect(await focused(page)).toBe('LIN-3')
    await pictures(page)
    await list(page, 'Open lines').hover()
    await page.mouse.wheel(0, 700)
    await expect.poll(() => top(list(page, 'Open lines'))).toBe(700)
    await pictures(page)
    await agent(page, 'LIN-3', null)
    await expect.poll(() => focused(page)).toBe('LIN-4')
    await pictures(page)
    expect(await top(list(page, 'Open lines'))).toBe(700)
  })

  test('to another list, after a press whose end nobody said: the keyboard goes along', async ({ page }) => {
    await start(page)
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, buttons: 2, button: 2, pointerType: 'mouse' })))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    await agent(page, 'LIN-2', 'done')
    await expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused()
  })

  test('to another list, while a button of the mouse is down: it comes into sight after that', async ({ page }) => {
    await start(page)
    await page.mouse.move(1, 1)
    await page.mouse.down()
    await page.locator('.gallery-line[data-key="LIN-2"]').focus()
    await pictures(page)
    await agent(page, 'LIN-2', 'done')
    for (let i = 0; i < 5; i++) await pictures(page)
    expect(await top(list(page, 'Done lines'))).toBe(0)
    await page.mouse.up()
    await expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused()
    await expect.poll(() => shows(list(page, 'Done lines'))).toBeGreaterThan(20)
  })

  test('in a plain list: nothing moves under a press, and whoever scrolls away meanwhile stays there', async ({ page }) => {
    await page.setViewportSize({ width: 1194, height: 420 })
    await openGallery(page, { only: 'shared' })
    const files = page.getByRole('list', { name: 'Files on their way' })
    const y = () => page.evaluate(() => Math.round(window.scrollY))
    for (const isAway of [false, true]) {
      const gone = isAway ? 'claims.rs' : 'board.png'
      const next = isAway ? 'film.mov' : 'claims.rs'
      await files.getByRole('listitem', { name: gone, exact: true }).getByRole('button').focus()
      // The line stands at the lower edge, and the next one is below it.
      await files.getByRole('listitem', { name: gone, exact: true }).evaluate((one) => { window.scrollBy(0, one.getBoundingClientRect().bottom - window.innerHeight) })
      await pictures(page)
      await page.mouse.move(1, 1)
      await page.mouse.down()
      await files.getByRole('listitem', { name: gone, exact: true }).getByRole('button').focus()
      await pictures(page)
      const before = await y()
      await page.evaluate((name) => { window.dispatchEvent(new CustomEvent('gallery-file-goes', { detail: name })) }, gone)
      await expect(files.getByRole('listitem', { name: next, exact: true })).toBeFocused()
      if (!isAway) await pictures(page)
      expect(await y()).toBe(before)
      if (isAway) await page.evaluate(() => { window.scrollTo(0, 0) })
      // Longer than a hand counts as moving.
      await page.waitForFunction((since) => performance.now() - since > 400, await page.evaluate(() => performance.now()))
      await page.mouse.up()
      await pictures(page)
      if (isAway) expect(await y()).toBe(0)
      else await expect(files.getByRole('listitem', { name: next, exact: true })).toBeInViewport()
    }
  })

  test('in a plain list: whoever has scrolled away stays there', async ({ page }) => {
    await page.setViewportSize({ width: 1194, height: 420 })
    await openGallery(page, { only: 'shared' })
    const files = page.getByRole('list', { name: 'Files on their way' })
    await files.getByRole('listitem', { name: 'board.png', exact: true }).getByRole('button').focus()
    await pictures(page)
    // Not quite to the end: the page gets shorter by a line.
    await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - 200) })
    await expect(files).not.toBeInViewport()
    await pictures(page)
    // What stands in the middle of the window, and where. The line that goes is above it, and WebKit
    // keeps in place what is in sight, so the number of the scroll place says nothing.
    const middle = await page.evaluateHandle(() => document.elementFromPoint(400, 210))
    const where = () => middle.evaluate((one) => Math.round(one?.getBoundingClientRect().top ?? Number.NaN))
    const before = await where()
    await page.evaluate(() => { window.dispatchEvent(new CustomEvent('gallery-file-goes', { detail: 'board.png' })) })
    await expect(files.getByRole('listitem', { name: 'claims.rs', exact: true })).toBeFocused()
    await pictures(page)
    expect(await where()).toBe(before)
    // And when the next one goes, too.
    await page.evaluate(() => { window.dispatchEvent(new CustomEvent('gallery-file-goes', { detail: 'claims.rs' })) })
    await expect(files.getByRole('listitem', { name: 'film.mov', exact: true })).toBeFocused()
    await pictures(page)
    expect(await where()).toBe(before)
  })
})
