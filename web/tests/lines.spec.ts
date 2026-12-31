import { expect, test, type Page } from '@playwright/test'
import { goesOn, openGallery, openStill, until } from './gallery.ts'

// Lists that draw only what is in sight, and whose lines agents move while somebody uses the
// keyboard there. The element of a line that goes is used again for another line, so it isn't
// enough to ask whether it is still on the page.

test.use({ viewport: { width: 1280, height: 1000 } })

const open = (page: Page) => openGallery(page, { only: 'lines' })
const list = (page: Page, name: 'Open lines' | 'Done lines') => page.getByRole('grid', { name })
const line = (page: Page, id: string) => page.locator(`.gallery-line[data-key="${id}"]`)
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-key') ?? document.activeElement?.tagName)
/** An agent moves a line, or takes it away. */
const agent = (page: Page, id: string, to: 'open' | 'done' | null) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-line', { detail }))
  }, { id, to })
const inSight = (page: Page, id: string) =>
  line(page, id).evaluate((one) => {
    const [me, box] = [one.getBoundingClientRect(), one.closest('[role=grid]')?.getBoundingClientRect()]
    return box !== undefined && me.top >= box.top - 1 && me.bottom <= box.bottom + 1
  })
const pop = (page: Page) => page.locator('.pop')
/** Longer than a list puts a line into sight again. */
const pictures = (page: Page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame)
  })

test('a line that an agent moves to another list keeps the focus, also far down there', async ({ page }) => {
  await open(page)
  // Whoever presses a line has seen it, so a key is for it at once, whatever agents do.
  await line(page, 'LIN-2').click()
  await agent(page, 'LIN-2', 'done')
  await expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused()
  expect(await inSight(page, 'LIN-2')).toBe(true)
  // It is the line's own menu that opens now.
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible()
})

test('agents who change something again and again don’t cut that off', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  // Each time another line goes as well, while the focus is still on its way far down.
  await page.evaluate(async () => {
    const move = (id: string, to: string | null) => window.dispatchEvent(new CustomEvent('gallery-line', { detail: { id, to } }))
    move('LIN-2', 'done')
    for (let i = 0; i < 30; i++) {
      // Faster than the pictures at first, and then one in each.
      await new Promise((done) => (i < 15 ? setTimeout(done) : requestAnimationFrame(done)))
      move(`LIN-${String(20 + i)}`, null)
    }
  })
  await expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused()
})

test('a line that goes far down in its own list keeps the focus', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-2', 'open')
  await expect(line(page, 'LIN-2')).toBeFocused()
  await expect.poll(() => inSight(page, 'LIN-2')).toBe(true)
  await expect(line(page, 'LIN-60')).toBeVisible()
})

test('a menu on a line that goes to another list closes, and the line gets the focus there', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible()
  await agent(page, 'LIN-2', 'done')
  await expect(pop(page)).toHaveCount(0)
  await expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused()
  expect(await inSight(page, 'LIN-2')).toBe(true)
})

const isFocused = (page: Page, id: string) => until(page, async () => {
  expect(await focused(page)).toBe(id)
})
/** Somebody goes to a line and looks at it, for longer than a pause. Only then a key there is
    for that line, whatever agents do around it. */
const looksAt = async (page: Page, id: string) => {
  await line(page, id).focus()
  await page.clock.runFor(500)
}
/** S does nothing now, and after a pause it opens the menu of this line. */
/** Until this line has the focus, however many pictures that takes. For tests in which nothing
    rests: `isFocused` allows only a moment of the page's clock, so that resting keys aren't
    heard again meanwhile, and on a busy Mac the way to a line can take longer than that. */
const comes = (page: Page, id: string) =>
  expect(async () => {
    await page.clock.runFor(16)
    expect(await focused(page)).toBe(id)
  }).toPass({ intervals: [5] })

async function rests(page: Page, id: string) {
  for (const key of ['s', 'd', 'n']) await page.keyboard.press(key)
  await page.clock.runFor(100)
  await expect(pop(page)).toHaveCount(0)
  await expect(line(page, id)).toHaveCount(1)
  await page.clock.runFor(500)
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: `For ${id}` })).toBeVisible({ timeout: 100 }))
}

test('when the line that has the focus goes, the next one has it, and the keys rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-3').focus()
  await agent(page, 'LIN-3', null)
  await isFocused(page, 'LIN-4')
  await rests(page, 'LIN-4')
})

test('with a menu open on it, the next one has the focus too, and the keys rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-3').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-3' })).toBeVisible({ timeout: 100 }))
  await agent(page, 'LIN-3', null)
  await isFocused(page, 'LIN-4')
  await rests(page, 'LIN-4')
})

test('a line that goes to another list and is gone the next moment makes the keys rest as well', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  // It is far down there, so the focus is still on its way when it goes for good.
  await agent(page, 'LIN-2', 'done')
  await agent(page, 'LIN-2', null)
  await until(page, async () => {
    expect(await focused(page)).toMatch(/^LIN-/)
  })
  await rests(page, await focused(page) ?? '')
})

test('a key that comes while the focus is on its way is lost, so the keys rest: the rest of a word follows it', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-2', 'done')
  await expect.poll(() => focused(page)).toBe('BODY')
  await page.keyboard.press('q')
  await until(page, () => expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused({ timeout: 100 }))
  await rests(page, 'LIN-2')
})

test('somebody closes the menu of a line just as an agent takes that line away: the keys rest on the next one', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible({ timeout: 100 }))
  await page.keyboard.press('Escape')
  await agent(page, 'LIN-2', null)
  await isFocused(page, 'LIN-3')
  await rests(page, 'LIN-3')
})

test('a line that an agent takes away and puts back before the focus is back takes the next key at once', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await looksAt(page, 'LIN-2')
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible({ timeout: 100 }))
  await page.keyboard.press('Escape')
  await agent(page, 'LIN-2', null)
  await expect(line(page, 'LIN-2')).toHaveCount(0)
  await agent(page, 'LIN-2', 'open')
  // It is at the end of the list now, far down, so the way there takes some pictures.
  await comes(page, 'LIN-2')
  // It is the same line that somebody worked on, so nothing is meant for another one.
  await page.keyboard.press('n')
  await until(page, () => expect(page.getByRole('dialog', { name: 'Note on LIN-2' })).toBeVisible({ timeout: 100 }))
})

test('whoever presses another line while theirs is moved isn’t taken back to it', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible({ timeout: 100 }))
  await page.keyboard.press('Escape')
  await agent(page, 'LIN-2', 'done')
  await expect(list(page, 'Open lines').locator('[data-key="LIN-2"]')).toHaveCount(0)
  await line(page, 'LIN-5').click()
  await page.clock.runFor(300)
  await expect(line(page, 'LIN-5')).toBeFocused()
})

test('whoever closes the menu of a line that stays goes on at once', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await looksAt(page, 'LIN-2')
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible({ timeout: 100 }))
  await page.keyboard.press('Escape')
  await agent(page, 'LIN-9', null)
  await comes(page, 'LIN-2')
  await page.keyboard.press('n')
  await until(page, () => expect(page.getByRole('dialog', { name: 'Note on LIN-2' })).toBeVisible({ timeout: 100 }))
})

test('whoever is somewhere else when an agent takes their line away can’t have seen it go: when they come back, however late, the keys rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await looksAt(page, 'LIN-2')
  await page.getByRole('button', { name: 'Somewhere else' }).focus()
  await agent(page, 'LIN-2', null)
  await expect(line(page, 'LIN-2')).toHaveCount(0)
  await page.clock.runFor(2000)
  await line(page, 'LIN-5').focus()
  await rests(page, 'LIN-5')

  // If another line went, they come back to their own, and go on at once.
  await openStill(page, { only: 'lines' })
  await looksAt(page, 'LIN-2')
  await page.getByRole('button', { name: 'Somewhere else' }).focus()
  await agent(page, 'LIN-9', null)
  await expect(line(page, 'LIN-9')).toHaveCount(0)
  await page.clock.runFor(500)
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible({ timeout: 100 }))
})

test('an arrow to where an agent has just taken a line away goes on, and the keys after it rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-3', null)
  await expect(line(page, 'LIN-3')).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-4')
  await rests(page, 'LIN-4')
})

test('an arrow is never held back, also not while the keys rest for another reason', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-2', null)
  await isFocused(page, 'LIN-3')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-4')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-5')
  await rests(page, 'LIN-5')
})

test('a press that never ended doesn’t make a line seen that the keyboard goes to later', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await page.getByRole('checkbox', { name: 'Marked' }).focus()
  // As when the system opens a menu of its own at a press: nothing says that the press is over.
  await page.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  await page.clock.runFor(500)
  await agent(page, 'LIN-1', null)
  await expect(line(page, 'LIN-1')).toHaveCount(0)
  await page.keyboard.press('Tab')
  await isFocused(page, 'LIN-2')
  await rests(page, 'LIN-2')
})

test('a key that is only held goes through while the keys rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-2', null)
  await isFocused(page, 'LIN-3')
  const heard = page.evaluate(() => new Promise((done) => {
    document.addEventListener('keydown', ({ key }) => {
      done(key)
    }, { once: true })
  }))
  await page.keyboard.press('Shift')
  expect(await heard).toBe('Shift')
  await rests(page, 'LIN-3')
})

test('an arrow past a line that somebody took away by hand takes the next key at once', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-3').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowUp')
  await isFocused(page, 'LIN-2')
  // D takes away what is chosen: LIN-3.
  await page.keyboard.press('d')
  await expect(line(page, 'LIN-3')).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-4')
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-4' })).toBeVisible({ timeout: 100 }))
})

const chosen = (page: Page) => page.getByRole('status').filter({ hasText: 'chosen' })

test('when an agent takes away the last chosen line, the keys rest: they were for that one', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-3')
  await expect(chosen(page)).toHaveText('1 chosen')
  await agent(page, 'LIN-2', null)
  await expect(chosen(page)).toHaveText('0 chosen')
  // S and D would be for the line with the focus now.
  await rests(page, 'LIN-3')
})

test('if only one of several chosen lines goes, a key is still for the others', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-4')
  await expect(chosen(page)).toHaveText('2 chosen')
  // Somebody looks at where they are, for longer than a pause.
  await page.clock.runFor(500)
  await agent(page, 'LIN-2', null)
  await expect(chosen(page)).toHaveText('1 chosen')
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For 1 chosen' })).toBeVisible({ timeout: 100 }))
})

test('whoever takes the chosen lines away by hand goes on at once', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('x')
  await page.keyboard.press('ArrowDown')
  await isFocused(page, 'LIN-3')
  await page.keyboard.press('d')
  await expect(chosen(page)).toHaveText('0 chosen')
  await expect(line(page, 'LIN-2')).toHaveCount(0)
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-3' })).toBeVisible({ timeout: 100 }))
})

test('whoever goes to a text while the keys rest writes all of it, new lines too', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-2', null)
  await isFocused(page, 'LIN-3')
  const text = page.getByRole('textbox', { name: 'Description' })
  await text.click()
  await page.keyboard.type('It was snowed in')
  await page.keyboard.press('Enter')
  await page.keyboard.type('and sent back')
  await expect(text).toHaveValue('It was snowed in\nand sent back')
  // A box to tick isn't written in: Space would tick it.
  const box = page.getByRole('checkbox', { name: 'Marked' })
  await box.focus()
  await page.keyboard.press('Space')
  await expect(box).not.toBeChecked()
  // On a line the keys still rest: each of these letters opens or takes away something there.
  await line(page, 'LIN-3').focus()
  await rests(page, 'LIN-3')
  await page.keyboard.press('Escape')
  await box.focus()
  await page.keyboard.press('Space')
  await expect(box).toBeChecked()
})

test('whoever goes to another line while the focus is on its way has it there, and it stays', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-2').focus()
  await agent(page, 'LIN-2', 'done')
  // The page draws that one turn later, so the next question can come before it.
  await expect.poll(() => focused(page)).toBe('BODY')
  await line(page, 'LIN-5').focus()
  await page.clock.runFor(500)
  await isFocused(page, 'LIN-5')
  await agent(page, 'LIN-5', 'done')
  await until(page, () => expect(list(page, 'Done lines').locator('[data-key="LIN-5"]')).toBeFocused({ timeout: 100 }))
})

test('without any line the page has the focus, and what agents do then doesn’t make the keys rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-1').focus()
  await page.evaluate(() => {
    for (let i = 1; i <= 120; i++) window.dispatchEvent(new CustomEvent('gallery-line', { detail: { id: `LIN-${String(i)}`, to: null } }))
  })
  await expect(page.locator('.gallery-line')).toHaveCount(0)
  await page.clock.runFor(2000)
  await expect(page.getByRole('main')).toBeFocused()
  await agent(page, 'LIN-7', 'open')
  await expect(line(page, 'LIN-7')).toBeVisible()
  const heard = page.evaluate(() => new Promise((done) => {
    document.addEventListener('keydown', ({ key }) => {
      done(key)
    }, { once: true })
  }))
  await page.keyboard.press('k')
  expect(await heard).toBe('k')
})

test('whoever takes a line away by hand goes on at once with the next one', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-3').focus()
  await page.keyboard.press('d')
  await isFocused(page, 'LIN-4')
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-4' })).toBeVisible({ timeout: 100 }))
})

test('whoever takes away many lines at once by hand goes on at the next one, and the page goes on', async ({ page }) => {
  test.setTimeout(30_000)
  await open(page)
  await line(page, 'LIN-1').focus()
  for (let i = 1; i <= 8; i++) {
    await page.keyboard.press('x')
    if (i < 8) await page.keyboard.press('ArrowDown')
  }
  for (let i = 1; i < 8; i++) await page.keyboard.press('ArrowUp')
  await expect(line(page, 'LIN-1')).toBeFocused()
  await expect(page.getByText('8 chosen')).toBeVisible()
  // The list draws a little more in the direction in which it was scrolled last. After a way up
  // it draws just these eight. So the next one is new, and gets the element of the one with the focus.
  await expect(async () => {
    const drawn = await list(page, 'Open lines').evaluate(async (one) => {
      for (const top of [30, 0]) {
        one.scrollTop = top
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
      }
      return [...one.querySelectorAll('.gallery-line')].map((it) => it.getAttribute('data-key')).sort()
    })
    expect(drawn).toEqual(Array.from({ length: 8 }, (_, i) => `LIN-${String(i + 1)}`))
  }).toPass()
  // In a turn of its own: a page that goes round wouldn't answer the key either.
  await page.evaluate(() => {
    setTimeout(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true, cancelable: true })))
  })
  expect(await goesOn(page), 'the page still draws').toBe(true)
  await expect(line(page, 'LIN-9')).toBeFocused()
  await expect(line(page, 'LIN-1')).toHaveCount(0)
})

test('somebody who is somewhere else isn’t called back', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  const other = page.getByRole('button', { name: 'Somewhere else' })
  await other.focus()
  await agent(page, 'LIN-2', 'done')
  await agent(page, 'LIN-3', null)
  await expect(line(page, 'LIN-3')).toHaveCount(0)
  await expect(other).toBeFocused()
  // Nor whoever let go of it without going anywhere, by a press on an empty place.
  await line(page, 'LIN-5').focus()
  await line(page, 'LIN-5').evaluate((one) => {
    one.blur()
  })
  await agent(page, 'LIN-5', 'done')
  await expect(list(page, 'Open lines').locator('[data-key="LIN-5"]')).toHaveCount(0)
  await page.evaluate(async () => {
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
  })
  expect(await focused(page)).toBe('BODY')
})

test('while somebody is in another app, a line that an agent moves keeps the focus too', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  // As WebKit does it when the window isn't the one in front any more: nothing gets the
  // focus instead, and to the page it is still where it was.
  await line(page, 'LIN-2').evaluate((one) => {
    one.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
  })
  expect(await focused(page)).toBe('LIN-2')
  await agent(page, 'LIN-2', 'done')
  await expect(list(page, 'Done lines').locator('[data-key="LIN-2"]')).toBeFocused()
})

test('whoever goes to another line while the focus is on its way back from a menu stays there', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-61').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-61' })).toBeVisible({ timeout: 100 }))
  // React Aria tells a list that the focus comes back, and the list takes it when it is drawn next.
  // On a slow computer somebody can be on another line by then. Here they always are.
  await page.evaluate(() => {
    window.addEventListener('react-aria-focus-scope-restore', () => {
      queueMicrotask(() => {
        document.querySelector<HTMLElement>('.gallery-line[data-key="LIN-2"]')?.focus()
        document.body.dataset['went'] = document.activeElement?.getAttribute('data-key') ?? ''
      })
    }, { once: true, capture: true })
  })
  await page.keyboard.press('Escape')
  await until(page, () => expect(page.locator('body')).toHaveAttribute('data-went', 'LIN-2', { timeout: 100 }))
  await page.clock.runFor(200)
  expect(await focused(page)).toBe('LIN-2')
  // The next key is for that line, and what it opens hangs there.
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible({ timeout: 100 }))
  await agent(page, 'LIN-2', 'done')
  await until(page, () => expect(pop(page)).toHaveCount(0, { timeout: 100 }))
  await comes(page, 'LIN-2')
})

test('a menu that has closed gives the focus back to nobody who has gone on meanwhile', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-61').focus()
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'For LIN-61' })).toBeVisible()
  // The focus comes back with the next picture, and on a slow computer that takes half a second.
  // Before it somebody goes to another line, and an agent moves that one far down.
  await page.evaluate(() => {
    const watch = new MutationObserver(() => {
      if (document.querySelector('.pop')) return
      watch.disconnect()
      document.querySelector<HTMLElement>('.gallery-line[data-key="LIN-2"]')?.focus()
      document.body.dataset['went'] = document.activeElement?.getAttribute('data-key') ?? ''
      window.dispatchEvent(new CustomEvent('gallery-line', { detail: { id: 'LIN-2', to: 'open' } }))
    })
    watch.observe(document.body, { childList: true, subtree: true })
  })
  await page.keyboard.press('Escape')
  await expect(page.locator('body')).toHaveAttribute('data-went', 'LIN-2')
  await expect(line(page, 'LIN-2')).toBeFocused()
  // It is far down there, and not still where it was.
  await expect(line(page, 'LIN-60')).toBeVisible()
  await expect.poll(() => inSight(page, 'LIN-2')).toBe(true)
})

test('of two menus that close before the next picture, the later one gives the focus back', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-61').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-61' })).toBeVisible({ timeout: 100 }))
  await page.keyboard.press('Escape')
  // From here no picture comes, as the clock stands still. The menus close all the same.
  await expect(pop(page)).toHaveCount(0)
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'For LIN-2' })).toBeVisible()
  await agent(page, 'LIN-2', 'open')
  await expect(pop(page)).toHaveCount(0)
  await comes(page, 'LIN-2')
})

test('if a menu and the one beside it have both gone, the first one gives the focus back', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-61').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-61' })).toBeVisible({ timeout: 100 }))
  for (const key of ['ArrowDown', 'ArrowRight']) await page.keyboard.press(key)
  await until(page, () => expect(page.getByRole('menuitem', { name: 'agent-b' })).toBeFocused({ timeout: 100 }))
  const was = await line(page, 'LIN-61').elementHandle()
  // From here no picture comes. The one beside closes by itself, as its line goes off.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('gallery-giving', { detail: 'off' })))
  await expect(pop(page)).toHaveCount(1)
  // Somebody presses beside the other one, and only that closes it.
  await page.mouse.click(5, 5)
  await expect(pop(page)).toHaveCount(0)
  // An agent moves the line, and its element shows another one.
  await agent(page, 'LIN-61', 'open')
  await expect.poll(() => was.getAttribute('data-key')).not.toBe('LIN-61')
  await comes(page, 'LIN-61')
  await expect.poll(() => inSight(page, 'LIN-61')).toBe(true)
})

test('if the line of a menu goes while the menu beside it is open, the keys go on in the first one', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-61').focus()
  await page.keyboard.press('s')
  await until(page, () => expect(page.getByRole('menu', { name: 'For LIN-61' })).toBeVisible({ timeout: 100 }))
  for (const key of ['ArrowDown', 'ArrowRight']) await page.keyboard.press(key)
  await until(page, () => expect(page.getByRole('menuitem', { name: 'agent-b' })).toBeFocused({ timeout: 100 }))
  // React Aria looks with the next picture whether the focus has left the first menu.
  await page.clock.runFor(50)
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('gallery-giving', { detail: 'gone' })))
  await expect(pop(page)).toHaveCount(1)
  await until(page, async () => {
    expect(await page.evaluate(() => document.activeElement?.closest('[role=menu]')?.getAttribute('aria-label'))).toBe('For LIN-61')
  })
  // The second menu closed by itself, so the keys rest until there is a pause.
  await page.clock.runFor(450)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Change it' })).toBeFocused()
  await page.keyboard.press('Enter')
  await until(page, () => expect(page.getByText('Changed LIN-61')).toBeVisible({ timeout: 100 }))
  await until(page, async () => {
    expect(await focused(page)).toBe('LIN-61')
  })
})

test('a menu in a small window takes nobody back who has gone on after it and the one beside it have closed', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  await line(page, 'LIN-61').focus()
  await page.keyboard.press('n')
  const more = page.getByRole('button', { name: 'More' })
  await until(page, () => expect(more).toBeVisible({ timeout: 100 }))
  await more.focus()
  for (const [key, name] of [['Enter', 'Show it to'], ['ArrowRight', 'agent-b']] as const) {
    await page.keyboard.press(key)
    await until(page, () => expect(page.getByRole('menuitem', { name })).toBeFocused({ timeout: 100 }))
    // React Aria looks with the next picture whether the focus has left the small window.
    await page.clock.runFor(50)
  }
  // From here no picture comes. Both menus close, and what is left is the small window itself.
  // Somebody goes on to something in there, and that is gone.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(pop(page)).toHaveCount(1)
  await page.evaluate(() => {
    const other = document.querySelector('.popup')?.appendChild(document.createElement('button'))
    other?.focus()
    if (document.activeElement !== other) throw new Error('It did not get the focus.')
    other.remove()
  })
  await page.clock.runFor(100)
  expect(await focused(page)).toBe('BODY')
})

test('what hangs on a line closes when that line goes out of sight, and the keys rest', async ({ page }) => {
  await openStill(page, { only: 'lines' })
  const open = async (id: string) => {
    await line(page, id).focus()
    await page.keyboard.press('s')
    await until(page, () => expect(page.getByRole('menu', { name: `For ${id}` })).toBeVisible({ timeout: 100 }))
  }
  // Somebody scrolls it away.
  await open('LIN-61')
  await list(page, 'Done lines').evaluate((one) => {
    one.scrollTop = 1000
  })
  await until(page, () => expect(pop(page)).toHaveCount(0, { timeout: 100 }))
  await isFocused(page, 'LIN-61')
  await rests(page, 'LIN-61')
  await page.keyboard.press('Escape')
  await until(page, () => expect(pop(page)).toHaveCount(0, { timeout: 100 }))
  // The menu gives the keyboard back with the next picture, and here the clock of the page stands
  // still in between. Whoever goes on before that can lose the next line to this one.
  await comes(page, 'LIN-61')

  // An agent moves it below everything else in its list. It has the focus there, in sight.
  await open('LIN-2')
  // With the next picture after a key led to a line, React Aria scrolls there. If the agent came before
  // that, the line would be back in sight, and the menu would rightly stay on it.
  await page.clock.runFor(100)
  await agent(page, 'LIN-2', 'open')
  await until(page, () => expect(pop(page)).toHaveCount(0, { timeout: 100 }))
  await isFocused(page, 'LIN-2')
  expect(await inSight(page, 'LIN-2')).toBe(true)
  await rests(page, 'LIN-2')
})

test('that is so from the first moment, before a picture has shown it', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-61').focus()
  // The menu is there, and before the next picture its line is gone. On a busy Mac that is long.
  const wasOpen = await line(page, 'LIN-61').evaluate(async (one) => {
    // For some pictures after it got the focus, the list still brings the line back into sight.
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
    one.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }))
    for (let i = 0; i < 20; i++) await Promise.resolve()
    const list = one.closest('[role=grid]')
    if (!list) return false
    const isOpen = document.querySelector('.pop') !== null
    // The focus goes back to the line of the menu, but whoever has scrolled stays there.
    const isAway = new Promise<void>((done) => {
      new MutationObserver((_, watch) => {
        if (!list.querySelector('[data-key="LIN-90"]')) return
        watch.disconnect()
        done()
      }).observe(list, { childList: true, subtree: true, attributes: true })
    })
    list.scrollTop = 1000
    await isAway
    return isOpen
  })
  expect(wasOpen).toBe(true)
  await expect(pop(page)).toHaveCount(0)
  await expect(line(page, 'LIN-61')).toBeFocused()
  await pictures(page)
  expect(await list(page, 'Done lines').evaluate((one) => one.scrollTop)).toBe(1000)
})

test('what somebody has written stays, and its line comes back into sight', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('n')
  const words = page.getByRole('textbox', { name: 'Words for it' })
  await words.focus()
  await page.keyboard.type('It was')
  await agent(page, 'LIN-2', 'open')
  await expect.poll(() => inSight(page, 'LIN-2')).toBe(true)
  await page.keyboard.type(' lost')
  await expect(words).toHaveValue('It was lost')
  await expect(words).toBeFocused()
})

test('a day that somebody types stays too, and is for the line wherever that is by then', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-2').focus()
  await page.keyboard.press('t')
  const day = page.getByRole('textbox', { name: 'Enter a date' })
  await expect(day).toBeFocused()
  await page.keyboard.type('jan')
  await agent(page, 'LIN-2', 'done')
  await expect.poll(() => inSight(page, 'LIN-2')).toBe(true)
  await page.keyboard.type(' 9')
  await expect(day).toHaveValue('jan 9')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Messages' })).toContainText('LIN-2 on 2027-01-09')
  await expect(line(page, 'LIN-2')).toBeFocused()
  // Nobody can pick a day for what isn't there any more. The keys can still rest after the agent.
  await expect(async () => {
    await page.keyboard.press('t')
    await expect(day).toBeFocused({ timeout: 300 })
  }).toPass()
  await agent(page, 'LIN-2', null)
  await expect(pop(page)).toHaveCount(0)
})

test('a part of the line in sight is enough', async ({ page }) => {
  await open(page)
  await line(page, 'LIN-63').focus()
  await page.keyboard.press('s')
  await expect(page.getByRole('menu', { name: 'For LIN-63' })).toBeVisible()
  await list(page, 'Done lines').evaluate((one) => {
    one.scrollTop = 34 * 2 + 20
  })
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))))
  await expect(page.getByRole('menu', { name: 'For LIN-63' })).toBeVisible()
})
