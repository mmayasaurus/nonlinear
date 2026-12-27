import { expect, test, type Locator, type Page } from '@playwright/test'
import { heldIn, openStill } from './gallery.ts'

// A press on what has just come up under a pointer that hasn't moved, and the second half of
// a double press. The clock of the page only goes on when a test says so, so the times here
// are those of the page, however busy the Mac is.

/** A Mac counts two presses as a double one if they come this close together. */
const DOUBLE = 500
const gaps = [30, 100, 200, 300, 500, 700, 1000]
/** How long the made-up server takes until the screen changes. */
const servers = [0, 50, 300]

const pressed = (page: Page) => page.getByRole('list', { name: 'What was pressed' }).getByRole('listitem')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function middle(one: Locator) {
  await one.scrollIntoViewIfNeeded()
  const box = await one.boundingBox()
  if (!box) throw new Error('It is not on the page.')
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) }
}

/** The pointer goes there, as a hand moves it. */
async function pointAt(page: Page, one: Locator) {
  const { x, y } = await middle(one)
  await page.mouse.move(x, y)
  return { x, y }
}

/** The pointer has been where it is for a while: it rests. One that has just got somewhere is
    on its way to what it presses next, and what comes up under it then is seen with it. */
const rest = (page: Page) => page.clock.runFor(350)

/** A press where the pointer is, without moving it. `count`: what the Mac counts it as. */
async function press(page: Page, count = 1) {
  await page.mouse.down({ clickCount: count })
  await page.mouse.up({ clickCount: count })
}

/** Two presses this far apart, as a hand does them: the pointer stays where it is. */
async function twice(page: Page, gap: number) {
  await press(page)
  await page.clock.runFor(gap)
  await press(page, gap <= DOUBLE ? 2 : 1)
}

/** WebKit says by itself that something else lies under the pointer, a fifth of a second
    later at the latest, in the time of the Mac and not of the page. */
async function untilWebKitSays(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        window.addEventListener('pointerover', () => {
          done()
        }, { once: true, capture: true })
      }),
  )
}

for (const slow of servers) {
  test(`of two presses on a line that goes, only the first one counts, with a server that takes ${String(slow)} ms`, async ({ page }) => {
    await openStill(page, { only: 'press', slow: String(slow) })
    for (const gap of gaps) {
      await pointAt(page, button(page, 'Bring back agent-b'))
      await twice(page, gap)
      await page.clock.runFor(slow + 10)
      await expect(pressed(page), `${String(gap)} ms apart`).toHaveText(['bring back agent-b'])
      await expect(button(page, 'Bring back agent-c')).toBeVisible()
      await button(page, 'Begin anew').click()
      await expect(pressed(page)).toHaveCount(0)
    }
  })

  test(`a button that takes the place of another takes no press at first, with a server that takes ${String(slow)} ms`, async ({ page }) => {
    await openStill(page, { only: 'press', slow: String(slow) })
    for (const gap of gaps) {
      for (const scene of ['Another element', 'The same element with other words']) {
        await pointAt(page, page.locator('.gallery-row', { hasText: scene }).getByRole('button'))
        await twice(page, gap)
        await page.clock.runFor(slow + 10)
        await expect(pressed(page), `${scene}, ${String(gap)} ms apart`).toHaveText(['sign in'])
        await button(page, 'Begin anew').click()
        await expect(pressed(page)).toHaveCount(0)
      }
    }
  })

  test(`a step that takes the place of a step takes no press at first, with a server that takes ${String(slow)} ms`, async ({ page }) => {
    await openStill(page, { only: 'press', slow: String(slow) })
    for (const gap of gaps) {
      for (const [name, said] of [['Continue', 'continue from 0'], ['Go on', 'go on from 0']] as const) {
        await pointAt(page, button(page, name))
        await twice(page, gap)
        await page.clock.runFor(slow + 10)
        await expect(pressed(page), `${name}, ${String(gap)} ms apart`).toHaveText([said])
        await button(page, 'Begin anew').click()
        await expect(pressed(page)).toHaveCount(0)
      }
    }
  })
}

test('what an agent puts under the pointer takes no press until the pointer has moved', async ({ page }) => {
  await openStill(page, { only: 'press' })
  for (const gap of gaps) {
    await pointAt(page, button(page, 'Remove them right away The folder is empty at once.'))
    await rest(page)
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
    await expect(button(page, 'That’s not what I said')).toBeVisible()
    await page.clock.runFor(gap)
    await press(page)
    await expect(pressed(page), `${String(gap)} ms later`).toHaveCount(0)
    await button(page, 'Begin anew').click()
  }
  // A hand that only trembles hasn't moved.
  const at = await pointAt(page, button(page, 'Remove them right away The folder is empty at once.'))
  await rest(page)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
  await expect(button(page, 'That’s not what I said')).toBeVisible()
  await page.mouse.move(at.x + 3, at.y + 2)
  await press(page)
  await page.mouse.move(at.x - 4, at.y - 3)
  await press(page)
  await expect(pressed(page)).toHaveCount(0)
  // One that aims anew has, and means what is there now.
  await page.mouse.move(at.x + 12, at.y)
  await press(page)
  await expect(pressed(page)).toHaveText(['that is not what I said'])
})

test('after a second and a half it takes the press, also if the pointer never moved', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await pointAt(page, button(page, 'Remove them right away The folder is empty at once.'))
  await rest(page)
  const told = untilWebKitSays(page)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
  await told
  await page.clock.runFor(1400)
  await press(page)
  await expect(pressed(page)).toHaveCount(0)
  await page.clock.runFor(110)
  await press(page)
  await expect(pressed(page)).toHaveText(['that is not what I said'])
  expect(heldIn(said)).toEqual(['came up: That’s not what I said'])
})

test('the same button with other words is noticed while the pointer rests on it', async ({ page }) => {
  await openStill(page, { only: 'press' })
  await pointAt(page, page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button'))
  await rest(page)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-words')))
  await expect(button(page, 'Open it again')).toHaveCount(1)
  await press(page)
  await expect(pressed(page)).toHaveCount(0)
  // It is known since when: nobody has to press twice for something that changed long ago.
  await page.clock.runFor(1500)
  await press(page)
  await expect(pressed(page)).toHaveText(['open it again'])
})

test('a press somewhere else counts at once, and so does a click by a test', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await button(page, 'Sign in…').first().click()
  await button(page, 'Only once').click()
  await button(page, 'Bring back agent-a').click()
  await button(page, 'Bring back agent-c').click()
  await expect(pressed(page)).toHaveText(['sign in', 'once', 'bring back agent-a', 'bring back agent-c'])
  expect(heldIn(said)).toEqual([])
  // The same place again is held back like a hand's, and the test is told why.
  await button(page, 'Continue').click()
  await button(page, 'Continue').click()
  await expect(pressed(page)).toHaveCount(5)
  expect(heldIn(said)).toEqual(['came up: Continue'])
})

test('the keyboard is never held back', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const same = page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button')
  // The pointer rests on it too, and that changes nothing.
  await pointAt(page, same)
  await same.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await expect(pressed(page)).toHaveText(['sign in', 'open it again', 'open it again'])
  await button(page, 'Only once').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(pressed(page)).toHaveCount(5)
})

test('a press without a pointer is never held back, as VoiceOver does it', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const same = page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button')
  await pointAt(page, same)
  await same.evaluate((one: HTMLElement) => {
    one.click()
  })
  await same.evaluate((one: HTMLElement) => {
    one.click()
  })
  await expect(pressed(page)).toHaveText(['sign in', 'open it again'])
  await button(page, 'Only once').dispatchEvent('click')
  await button(page, 'Only once').dispatchEvent('click')
  await expect(pressed(page)).toHaveCount(4)
})

test('the second half of a double press does nothing, but where pressing again is meant', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await button(page, 'Only once').dblclick()
  await expect(pressed(page)).toHaveText(['once'])
  await button(page, 'One more').dblclick()
  await button(page, 'One more').click({ clickCount: 3 })
  await expect(pressed(page)).toHaveText(['once', 'one more: 1', 'one more: 2', 'one more: 3', 'one more: 4', 'one more: 5'])
  await page.getByText('A box to tick').dblclick()
  await expect(page.getByRole('checkbox', { name: 'A box to tick' })).toBeChecked()
  expect(heldIn(said)).toEqual(['twice: Only once', 'twice: A box to tick'])
})

test('a press that is held back takes nothing away from where the keys are', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const field = page.getByRole('textbox', { name: 'Words', exact: true })
  await field.focus()
  await pointAt(page, button(page, 'Only once'))
  await press(page, 2)
  await expect(pressed(page)).toHaveCount(0)
  await expect(field).toBeFocused()
})

test('a double press in a field marks a word as ever', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  for (const name of ['Words', 'Words in a line']) {
    const field = page.getByRole('textbox', { name, exact: true })
    await field.scrollIntoViewIfNeeded()
    const box = await field.boundingBox()
    if (!box) throw new Error('The field is not on the page.')
    await page.mouse.dblclick(box.x + 16, box.y + box.height / 2)
    expect(await field.evaluate((one: HTMLInputElement) => one.value.slice(one.selectionStart ?? 0, one.selectionEnd ?? 0)), name).toBe('Two')
  }
  expect(heldIn(said)).toEqual([])
})

test.describe('with the wheel', () => {
  test.use({ viewport: { width: 1280, height: 420 } })

  test('what the wheel brings under the pointer takes a press at once', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    await pointAt(page, button(page, 'Bring back agent-a'))
    const before = await page.evaluate(() => window.scrollY)
    // As far as one line is high.
    await page.mouse.wheel(0, 44)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before + 44)
    // WebKit says what lies there now, as it does after anything else.
    await expect(async () => {
      await press(page)
      await expect(pressed(page)).toHaveText(['bring back agent-b'], { timeout: 200 })
    }).toPass()
    expect(heldIn(said)).toEqual([])
  })
})

test.describe('with a finger', () => {
  // So high that nothing has to scroll: the places stay the same.
  test.use({ hasTouch: true, viewport: { width: 1280, height: 1500 } })

  test('the second tap at the same place does nothing, one somewhere else does', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const at = await middle(button(page, 'Bring back agent-b'))
    await page.touchscreen.tap(at.x, at.y)
    await expect(pressed(page)).toHaveText(['bring back agent-b'])
    await page.clock.runFor(300)
    await page.touchscreen.tap(at.x, at.y)
    await expect(pressed(page)).toHaveCount(1)
    const other = await middle(button(page, 'Only once'))
    await page.touchscreen.tap(other.x, other.y)
    await expect(pressed(page)).toHaveText(['bring back agent-b', 'once'])
    // With a finger the time alone counts.
    await page.clock.runFor(1500)
    await page.touchscreen.tap(at.x, at.y)
    await expect(pressed(page)).toHaveText(['bring back agent-b', 'once', 'bring back agent-c'])
    expect(heldIn(said)).toEqual(['came up: Bring back agent-c'])
  })
})

test('a pointer that has just got somewhere is not resting: what it meets there takes its press', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  // As a test does it, and a quick hand: the pointer goes there and presses at once, while
  // the page is still settling under it.
  await pointAt(page, button(page, 'Remove them right away The folder is empty at once.'))
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
  await expect(button(page, 'That’s not what I said')).toBeVisible()
  await press(page)
  await expect(pressed(page)).toHaveText(['that is not what I said'])
  expect(heldIn(said)).toEqual([])
  // But what that press brings up is held back, as after any press.
  await press(page)
  await expect(pressed(page)).toHaveCount(1)
  expect(heldIn(said)).toHaveLength(1)
})

test('a press that is held back by the mouse doesn’t hold back the keys', async ({ page }) => {
  await openStill(page, { only: 'press' })
  await pointAt(page, button(page, 'Only once'))
  // The button of the mouse stays down, so no click ever ends that press.
  await page.mouse.down({ clickCount: 2 })
  await button(page, 'One more').focus()
  await page.keyboard.press('Enter')
  await expect(pressed(page)).toHaveText(['one more: 1'])
  await page.mouse.up({ clickCount: 2 })
  await expect(pressed(page)).toHaveCount(1)
})

test('a link that came up under the pointer leads nowhere', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const link = page.getByRole('link', { name: 'A way on' })
  await pointAt(page, link)
  await press(page, 2)
  expect(new URL(page.url()).hash).toBe('')
  await press(page)
  await expect.poll(() => new URL(page.url()).hash).toBe('#on')
})
