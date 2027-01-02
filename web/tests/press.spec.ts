import { expect, test, type Locator, type Page } from '@playwright/test'
import { enter, heldIn, middle, openGallery, openStill, pointAt, press, twice } from './gallery.ts'

// A press on what has just come up under a pointer that hasn't moved, and the second half of
// a double press. The clock of the page only goes on when a test says so, so the times here
// are those of the page, however busy the Mac is.

const gaps = [30, 1000]
/** How long the made-up server takes until the screen changes. */
const servers = [0, 300]

const pressed = (page: Page) => page.getByRole('list', { name: 'What was pressed' }).getByRole('listitem')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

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
      await pointAt(page, button(page, 'Reactivate agent-b'))
      await twice(page, gap)
      await page.clock.runFor(slow + 10)
      await expect(pressed(page), `${String(gap)} ms apart`).toHaveText(['bring back agent-b'])
      await expect(button(page, 'Reactivate agent-c')).toBeVisible()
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
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
    await expect(button(page, 'That’s not what I said The question is open again.')).toBeVisible()
    await page.clock.runFor(gap)
    await press(page)
    await expect(pressed(page), `${String(gap)} ms later`).toHaveCount(0)
    await button(page, 'Begin anew').click()
  }
  // A hand that only trembles hasn't moved.
  const at = await pointAt(page, button(page, 'Remove them right away The folder is empty at once.'))
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
  await expect(button(page, 'That’s not what I said The question is open again.')).toBeVisible()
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
  const told = untilWebKitSays(page)
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
  await told
  await page.clock.runFor(1400)
  await press(page)
  await expect(pressed(page)).toHaveCount(0)
  await page.clock.runFor(110)
  await press(page)
  await expect(pressed(page)).toHaveText(['that is not what I said'])
  expect(heldIn(said)).toEqual(['came up: That’s not what I saidThe question is open again.'])
})

test('the same button with other words is noticed while the pointer rests on it', async ({ page }) => {
  await openStill(page, { only: 'press' })
  await pointAt(page, page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button'))
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-words')))
  await expect(button(page, 'Open it again')).toHaveCount(1)
  await press(page)
  await expect(pressed(page)).toHaveCount(0)
  // It is known since when: nobody has to press twice for something that changed long ago.
  await page.clock.runFor(1500)
  await press(page)
  await expect(pressed(page)).toHaveText(['open it again'])
})

test('a button that becomes something else while the mouse button is down takes no press', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  const same = page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button')
  for (const gap of [0, 40, 100]) {
    await pointAt(page, same)
    await page.mouse.down()
    await page.clock.runFor(gap)
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-words')))
    await expect(same).toHaveText('Open it again')
    await page.mouse.up()
    // React Aria makes a click of its own a moment after a press that had none.
    await page.clock.runFor(100)
    await expect(pressed(page), `changed ${String(gap)} ms into the press`).toHaveCount(0)
    // And the button doesn't go on looking pressed.
    await expect(same).not.toHaveAttribute('data-pressed')
    await page.mouse.move(5, 5)
    await button(page, 'Begin anew').click()
  }
  expect(heldIn(said)).toEqual(['came up: Open it again', 'came up: Open it again', 'came up: Open it again'])
  // One that stays what it was takes the press, however long the button is down.
  await pointAt(page, same)
  await page.mouse.down()
  await page.clock.runFor(300)
  await page.mouse.up()
  await expect(pressed(page)).toHaveText(['sign in'])
})

test('a press beside a question that has just come up by itself doesn’t close it', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  const asks = page.getByRole('alertdialog', { name: 'An agent asks something' })
  for (const gap of [50, 200, 600]) {
    // The pointer is on something of the page, far from where the question comes up.
    await pointAt(page, button(page, 'Begin anew'))
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-asks')))
    await expect(asks).toBeVisible()
    await page.clock.runFor(gap)
    await press(page)
    await page.clock.runFor(100)
    await expect(asks, `pressed ${String(gap)} ms later`).toBeVisible()
    await expect(pressed(page)).toHaveCount(0)
    // Whoever has seen it and presses beside it means it.
    await page.clock.runFor(1500)
    await press(page)
    await expect(asks).toBeHidden()
    await expect(pressed(page)).toHaveText(['closed the window'])
    await page.mouse.move(5, 5)
    await button(page, 'Begin anew').click()
  }
  expect(heldIn(said)).toHaveLength(3)
})

for (const [opens, what] of [['Open a window', 'dialog'], ['Open a menu', 'menu'], ['Open a note', 'dialog']] as const) {
  // With the clock of the Mac: a menu that a press beside it closes only goes while that runs.
  test(`a double press on "${opens}" doesn’t close it again`, async ({ page }) => {
    await openGallery(page, { only: 'press' })
    for (const gap of [30, 450]) {
      await pointAt(page, button(page, opens))
      await press(page)
      await page.waitForTimeout(gap)
      await press(page, 2)
      await page.waitForTimeout(300)
      await expect(page.getByRole(what), `${String(gap)} ms apart`).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole(what)).toBeHidden()
      // The button has come up under the pointer again, so the hand aims anew.
      await page.mouse.move(5, 5)
    }
    // A press of its own beside it closes it, as ever. The ground around a window has come up
    // under the pointer, so that one has to be seen first: a second and a half after WebKit
    // has said that it lies there, which can be a fifth of a second later.
    await pointAt(page, button(page, opens))
    await press(page)
    await page.waitForTimeout(opens === 'Open a window' ? 1900 : 700)
    await press(page)
    await expect(page.getByRole(what)).toBeHidden()
  })
}

test('a double press on words that take no press holds nothing back', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await pointAt(page, page.getByText('Each opens something'))
  await twice(page, 100)
  await page.clock.runFor(100)
  expect(heldIn(said)).toEqual([])
})

test('a press somewhere else counts at once, and so does a click by a test', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await button(page, 'Sign in…').first().click()
  await button(page, 'Only once').click()
  await button(page, 'Reactivate agent-a').click()
  await button(page, 'Reactivate agent-c').click()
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

test('what is pressed again and again stays the same thing, whatever it says after each press', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await pointAt(page, button(page, 'Show more'))
  for (let i = 0; i < 3; i++) await press(page)
  await press(page, 2)
  await expect(pressed(page)).toHaveText(['shown: 1', 'shown: 2', 'shown: 3', 'shown: 4'])
  await expect(button(page, 'Show more')).toHaveText('Show 16 more')
  expect(heldIn(said)).toEqual([])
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
    await pointAt(page, button(page, 'Reactivate agent-a'))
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

test.describe('after the wheel', () => {
  // So high that nothing scrolls by itself: the places stay the same.
  test.use({ viewport: { width: 1280, height: 2400 } })

  /** A small list of buttons, 40 pixels each, where the pointer can rest. It counts what it hears. */
  async function rolls(page: Page, id = 'rolls', inside = 'body') {
    await page.evaluate(([id, inside]) => {
      const box = (document.querySelector(inside) ?? document.body).appendChild(document.createElement('div'))
      box.id = id
      box.style.cssText = `position: fixed; right: ${String(document.querySelectorAll('[data-rolls]').length * 100)}px; bottom: 0; width: 100px; height: 100px; overflow: auto`
      box.dataset['rolls'] = ''
      for (let i = 0; i < 50; i++) {
        const one = box.appendChild(document.createElement('button'))
        one.textContent = `${id} ${String(i)}`
        one.style.cssText = 'display: block; width: 100%; height: 40px'
        one.addEventListener('click', () => { box.dataset['took'] = one.textContent })
      }
      let [scrolls, ends] = [0, 0]
      box.addEventListener('scroll', () => { box.dataset['scrolls'] = String(++scrolls) })
      box.addEventListener('scrollend', () => { box.dataset['ends'] = String(++ends) })
    }, [id, inside] as const)
    return page.locator(`#${id}`)
  }
  /** One turn says once that it has come to its end, after its last scroll. Where a test takes
      one step after the other, each of them would. So only so many of WebKit's own ends are heard. */
  const hearsEnds = (page: Page, many: number, id = 'rolls') =>
    page.addInitScript(([many, id]) => {
      let ends = 0
      window.addEventListener('scrollend', (event) => {
        if (event.isTrusted && (id === '' || (event.target as Element).id === id) && ++ends > many) event.stopImmediatePropagation()
      }, true)
    }, [many, id] as const)
  type Said = 'wheel' | 'scroll' | 'scrollend'
  /** What a list says here is made up, so that each order is sure. */
  const says = (box: Locator, ...kinds: Said[]) =>
    box.evaluate((box, kinds) => {
      for (const kind of kinds) box.dispatchEvent(kind === 'wheel' ? new WheelEvent(kind, { bubbles: true }) : new Event(kind))
    }, kinds)
  /** It really scrolls, and the page has heard of it. */
  const scrolls = (box: Locator, by = 17) =>
    box.evaluate((box, by) => new Promise<void>((done) => {
      box.addEventListener('scroll', () => { done() }, { once: true })
      box.scrollTop += by
    }), by)
  /** It scrolls on for longer than a turn counts by itself. */
  async function scrollsOn(page: Page, box: Locator) {
    for (let i = 0; i < 6; i++) {
      await page.clock.runFor(100)
      await scrolls(box)
    }
  }
  /** Two lists, the second one inside the first or beside it. The pointer rests on one of them. */
  async function two(page: Page, isInside: boolean) {
    await hearsEnds(page, 0, '')
    await openStill(page, { only: 'press' })
    const [one, other] = [await rolls(page), await rolls(page, 'other', isInside ? '#rolls' : 'body')]
    await pointAt(page, isInside ? other : one)
    return { one, other }
  }
  /** What the hand has scrolled there takes the press, and what the page has scrolled there waits. */
  async function expectByHand(page: Page, box: Locator, what?: string) {
    await press(page)
    await expect(box, what).toHaveAttribute('data-took', /^/)
  }
  async function expectByPage(page: Page, box: Locator) {
    await press(page)
    await page.clock.runFor(50)
    expect(await box.getAttribute('data-took')).toBeNull()
  }

  test('a key ends the turn, however long the page scrolls by keys after it', async ({ page }) => {
    const { one } = await two(page, false)
    await says(one, 'wheel')
    await scrolls(one)
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('PageDown')
      await scrolls(one)
      await page.clock.runFor(100)
    }
    await expectByPage(page, one)
  })

  test('keys that are only held don’t end the turn: a press with ⌘ or Shift is a press on what the wheel brought', async ({ page }) => {
    for (const key of ['Shift', 'Meta', 'Alt', 'Control', 'CapsLock']) {
      const { one } = await two(page, false)
      await says(one, 'wheel')
      await scrolls(one)
      await page.keyboard.press(key)
      await scrolls(one, 80)
      await expectByHand(page, one, key)
    }
  })

  test('a turn is over when its scroll has come to its end, however long the page scrolls by itself after it', async ({ page }) => {
    await openStill(page, { only: 'press' })
    const box = await rolls(page)
    await pointAt(page, box)
    await page.mouse.wheel(0, 50)
    await expect(box).toHaveAttribute('data-ends', '1')
    // It scrolls smoothly, so it hasn't come to its end yet.
    await scrollsOn(page, box)
    await expectByPage(page, box)
  })

  test('a turn is over at its end also if the wheel says something once more after the last scroll', async ({ page }) => {
    await openStill(page, { only: 'press' })
    const box = await rolls(page)
    await pointAt(page, box)
    await box.evaluate((box) => {
      const wheel = () => box.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
      wheel()
      box.addEventListener('scroll', wheel, { once: true })
      box.scrollTop += 17
    })
    await expect(box).toHaveAttribute('data-ends', '1')
    await scrollsOn(page, box)
    await expectByPage(page, box)
  })

  test('a turn goes on although a scroll from before it comes to its end only now', async ({ page }) => {
    await hearsEnds(page, 1)
    await openStill(page, { only: 'press' })
    const box = await rolls(page)
    await pointAt(page, box)
    await box.evaluate((box) => {
      box.addEventListener('scroll', () => box.dispatchEvent(new WheelEvent('wheel', { bubbles: true })), { once: true })
      box.scrollTop += 17
    })
    await expect(box).toHaveAttribute('data-ends', '1')
    await scrollsOn(page, box)
    await expectByHand(page, box)
  })

  test('a turn goes on although another list comes to its end meanwhile', async ({ page }) => {
    await hearsEnds(page, 0)
    await openStill(page, { only: 'press' })
    const [box, other] = [await rolls(page), await rolls(page, 'other')]
    await pointAt(page, box)
    await says(box, 'wheel')
    for (let i = 0; i < 6; i++) {
      await page.clock.runFor(100)
      await scrolls(box)
      await scrolls(other)
      await expect(other).toHaveAttribute('data-ends', String(i + 1))
    }
    await expectByHand(page, box)
  })

  test('a turn doesn’t go on because another list scrolls', async ({ page }) => {
    const { one, other } = await two(page, false)
    // Where the wheel was turned there was nothing left to scroll.
    await says(one, 'wheel')
    await scrollsOn(page, other)
    await scrolls(one, 80)
    await expectByPage(page, one)
  })

  test('a turn that was cut off by hiding the window is over when it is shown again', async ({ page }) => {
    const { one } = await two(page, false)
    const shows = (state: DocumentVisibilityState) =>
      page.evaluate((state) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      }, state)
    await says(one, 'wheel')
    // Nothing is drawn while it is hidden, and here neither, as the clock stands still.
    await shows('hidden')
    await shows('visible')
    // The two pictures after the turn come only now.
    await page.clock.runFor(100)
    await scrolls(one, 80)
    await expectByPage(page, one)
  })

  test('a turn in a list inside another one goes on although the outer one comes to its end meanwhile', async ({ page }) => {
    const { one: outer, other: inner } = await two(page, true)
    await says(inner, 'wheel', 'scroll')
    await says(outer, 'scroll', 'scrollend')
    await scrollsOn(page, inner)
    await expectByHand(page, inner)
  })

  test('a turn in a list inside another one is over at its end, however long the outer one scrolls after it', async ({ page }) => {
    const { one: outer, other: inner } = await two(page, true)
    await says(inner, 'wheel', 'scroll')
    await says(outer, 'scroll')
    await says(inner, 'scrollend')
    await scrollsOn(page, outer)
    await scrolls(inner, 80)
    await expectByPage(page, inner)
  })

  // In each of these the page scrolls a list by itself, and that comes to its end only after the
  // wheel was turned there. It is no end of the turn, whatever was before.
  test('a turn goes on after an earlier one that had nothing to scroll', async ({ page }) => {
    const { one } = await two(page, false)
    await says(one, 'wheel')
    await page.clock.runFor(1000)
    await says(one, 'scroll', 'wheel', 'scrollend')
    await scrollsOn(page, one)
    await expectByHand(page, one)
  })

  test('a turn goes on after an earlier one that a key has ended', async ({ page }) => {
    const { one } = await two(page, false)
    await says(one, 'wheel', 'scroll')
    await page.keyboard.press('PageDown')
    await says(one, 'scroll', 'wheel', 'scrollend')
    await scrollsOn(page, one)
    await expectByHand(page, one)
  })

  test('a turn goes on after an earlier one that hiding the window has ended', async ({ page }) => {
    const { one } = await two(page, false)
    await says(one, 'wheel', 'scroll')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
    await says(one, 'scroll', 'wheel', 'scrollend')
    await scrollsOn(page, one)
    await expectByHand(page, one)
  })

  test('a turn goes on after an earlier one there whose end comes only now', async ({ page }) => {
    const { one } = await two(page, false)
    await says(one, 'wheel', 'scroll')
    await page.clock.runFor(1000)
    await says(one, 'wheel', 'scrollend')
    await scrollsOn(page, one)
    await expectByHand(page, one)
  })

  test('a turn goes on after an earlier one there that was followed by one in another list', async ({ page }) => {
    const { one, other } = await two(page, false)
    await says(one, 'wheel', 'scroll')
    await says(other, 'wheel')
    await says(one, 'scrollend', 'wheel', 'scrollend')
    await scrollsOn(page, one)
    await expectByHand(page, one)
  })

  // These never get another element under the pointer. The page writes something else into the same one.
  test('a button that says something else while a list rolls takes no press at first', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const box = await rolls(page)
    await pointAt(page, page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button'))
    await says(box, 'wheel', 'scroll')
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-words')))
    await expect(button(page, 'Open it again')).toHaveCount(1)
    await press(page)
    await expect(pressed(page)).toHaveCount(0)
    expect(heldIn(said)).toEqual(['came up: Open it again'])
  })

  test('an element that an agent makes another line right after the list stood still takes no press at first', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const box = await rolls(page)
    const first = page.getByRole('list', { name: 'Lines that are drawn anew' }).getByRole('button').first()
    const lineOf = (one: Locator) => one.evaluate((one) => one.closest('[data-key]')?.getAttribute('data-key'))
    const before = await lineOf(first)
    await pointAt(page, first)
    await says(box, 'wheel', 'scroll')
    await page.clock.runFor(50)
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('gallery-agent-takes', { detail: 'lines' })))
    await expect.poll(() => lineOf(first)).not.toBe(before)
    await press(page)
    await expect(pressed(page)).toHaveCount(0)
    expect(heldIn(said)).toHaveLength(1)
  })
})

// A list of buttons, and an agent that changes it. The wheel is a real one. The clock of the page
// stands still, so each change comes at a moment that is known.
test.describe('the wheel, and an agent in the same list', () => {
  test.use({ viewport: { width: 1280, height: 2400 } })

  /** Fifty lines of 40 pixels, in a list of 400. `inside`: that list lies in one that scrolls, too.
      `keeps`: if something above goes, WebKit scrolls it so that the lines stay where they are. `real`:
      the clock goes on by itself. The pointer rests on the sixth line. */
  async function lines(page: Page, { inside = false, keeps = false, real = false } = {}) {
    // Before the page itself listens. While it is quiet, WebKit doesn't get to say what lies there,
    // as on a Mac that is too busy. A press says it then.
    await page.addInitScript(() => {
      for (const kind of ['pointerover', 'pointermove']) {
        window.addEventListener(kind, (event) => {
          if (document.body.dataset['quiet'] !== undefined) event.stopImmediatePropagation()
        }, true)
      }
      // While these are listed, the page doesn't hear of them, only the list itself.
      for (const kind of ['scroll', 'scrollend']) {
        window.addEventListener(kind, (event) => {
          if (document.body.dataset['unheard']?.split(' ').includes(kind) !== true) return
          event.stopImmediatePropagation()
          event.target?.dispatchEvent(new Event(`test-${kind}`))
        }, true)
      }
    })
    const said = await (real ? openGallery : openStill)(page, { only: 'press' })
    await page.evaluate(({ inside, keeps }) => {
      const make = (id: string, into: Element, css: string) => {
        const box = into.appendChild(document.createElement('div'))
        box.id = id
        box.style.cssText = `width: 300px; height: 400px; overflow: auto; background: white; ${css}`
        return box
      }
      const fixed = 'position: fixed; right: 0; bottom: 0; z-index: 1000;'
      const outer = inside ? make('outer', document.body, fixed) : document.body
      const list = make('lines', outer, inside ? '' : fixed)
      if (inside) outer.appendChild(document.createElement('div')).style.height = '2000px'
      const pressed: string[] = []
      const add = (name: string, before: Element | null = null) => {
        const one = document.createElement('button')
        one.textContent = name
        one.style.cssText = 'display: block; width: 100%; height: 40px; box-sizing: border-box'
        one.addEventListener('click', () => { pressed.push(one.textContent) })
        list.insertBefore(one, before)
      }
      // As every list of the app stands in a pane. Outside of one WebKit keeps no line in its place.
      if (keeps) list.style.setProperty('container', 'pane / size')
      else list.style.setProperty('overflow-anchor', 'none')
      for (let i = 1; i <= 50; i++) add(`line ${String(i)}`)
      Object.assign(window, { lines: { pressed, add: (name: string) => { add(name, list.firstElementChild) } } })
    }, { inside, keeps })
    const list = page.locator('#lines')
    const { x, y } = await pointAt(page, list.getByRole('button', { name: 'line 6', exact: true }))
    return { said, list, x, y }
  }
  type Its = Window & { lines: { pressed: string[]; add: (name: string) => void } }
  const pressedLines = (page: Page) => page.evaluate(() => (window as unknown as Its).lines.pressed)
  /** An agent puts a line at the top, and all the others go down by one. */
  const agentAdds = (page: Page) => page.evaluate(() => { (window as unknown as Its).lines.add('a new line') })
  /** Until the page has heard of the turn. No picture has come since. */
  async function turn(page: Page, list: Locator, by: number) {
    const ends = list.evaluate((list) => new Promise<void>((done) => {
      for (const kind of ['scrollend', 'test-scrollend']) list.addEventListener(kind, () => { done() }, { once: true })
    }))
    await list.evaluate(() => undefined)
    await page.mouse.wheel(0, by)
    await ends
  }
  const stands = (page: Page) => page.clock.runFor(50)
  const unheard = (page: Page, kinds: string) => page.evaluate((kinds) => { document.body.dataset['unheard'] = kinds }, kinds)
  const quiet = (page: Page) => page.evaluate(() => { document.body.dataset['quiet'] = '' })
  const lies = (page: Page, name: string) => expect(page.locator('#lines button:hover')).toHaveText(name)

  test('what comes while the list rolls has to lie there for 0.4 seconds', async ({ page }) => {
    for (const [wait, presses] of [[300, []], [410, ['line 7']]] as const) {
      const { list } = await lines(page)
      await turn(page, list, 80)
      await agentAdds(page)
      await lies(page, 'line 7')
      await page.clock.runFor(wait)
      await press(page)
      expect(await pressedLines(page), `${String(wait)} ms`).toEqual(presses)
    }
  })

  test('what comes once the list stands still has to wait as anywhere, also right after the wheel', async ({ page }) => {
    const { list, said } = await lines(page)
    await turn(page, list, 80)
    await stands(page)
    await agentAdds(page)
    await lies(page, 'line 7')
    await press(page)
    await page.clock.runFor(1000)
    await press(page)
    expect(await pressedLines(page)).toEqual([])
    await page.clock.runFor(500)
    await press(page)
    expect(await pressedLines(page)).toEqual(['line 7'])
    expect(heldIn(said)).toEqual(['came up: line 7', 'came up: line 7'])
  })

  test('a small turn doesn’t wipe out the wait for what comes after it', async ({ page }) => {
    const { list } = await lines(page)
    await agentAdds(page)
    await lies(page, 'line 5')
    await page.clock.runFor(300)
    await turn(page, list, 3)
    await page.clock.runFor(100)
    await agentAdds(page)
    await lies(page, 'line 4')
    await page.clock.runFor(30)
    await press(page)
    expect(await pressedLines(page)).toEqual([])
  })

  for (const [by, presses] of [[3, []], [80, ['line 8']]] as const) {
    test(`an agent’s line that nobody has heard of before the wheel turns: ${by === 3 ? 'it waits if it stays there' : 'what the wheel brings instead takes the press'}`, async ({ page }) => {
      const { list } = await lines(page)
      // The list has been scrolled before, and the page knows how far.
      await turn(page, list, 40)
      await page.clock.runFor(2000)
      // After a key nothing is left of that turn.
      await page.keyboard.press('j')
      await quiet(page)
      await agentAdds(page)
      await turn(page, list, by)
      await page.clock.runFor(100)
      await press(page)
      expect(await pressedLines(page)).toEqual(presses)
    })
  }

  test('a line that an agent moved elsewhere in the list takes the press once the wheel brings it', async ({ page }) => {
    const { list, said } = await lines(page)
    await turn(page, list, 40)
    await stands(page)
    await agentAdds(page)
    await turn(page, list, 80)
    await stands(page)
    await lies(page, 'line 8')
    await press(page)
    expect(await pressedLines(page)).toEqual(['line 8'])
    expect(heldIn(said)).toEqual([])
  })

  for (const isLate of [false, true]) {
    test(`what the page brings by scrolling the list itself waits, also right after the wheel${isLate ? ', and if WebKit says so before the page hears of the scroll' : ''}`, async ({ page }) => {
      const { list } = await lines(page)
      await turn(page, list, 80)
      await stands(page)
      if (isLate) await unheard(page, 'scroll scrollend')
      await list.evaluate((list) => { list.scrollTop += 40 })
      await lies(page, 'line 9')
      if (isLate) {
        await unheard(page, '')
        await list.evaluate((list) => list.dispatchEvent(new Event('scroll')))
      }
      await press(page)
      expect(await pressedLines(page)).toEqual([])
    })
  }

  test('what the page brings by scrolling after a turn waits, also if the press comes before the page hears of that', async ({ page }) => {
    const { list } = await lines(page)
    await turn(page, list, 80)
    await stands(page)
    await unheard(page, 'scroll scrollend')
    await list.evaluate((list) => { list.scrollTop += 40 })
    await lies(page, 'line 9')
    await press(page)
    expect(await pressedLines(page)).toEqual([])
  })

  test('a line that comes back waits, also if the page scrolled it away and back', async ({ page }) => {
    const { list } = await lines(page)
    await quiet(page)
    await turn(page, list, 80)
    await stands(page)
    for (const by of [40, -40]) {
      await list.evaluate((list, by) => new Promise<void>((done) => {
        list.addEventListener('scroll', () => { done() }, { once: true })
        list.scrollTop += by
      }), by)
      if (by > 0) await page.clock.runFor(3000)
    }
    await press(page)
    expect(await pressedLines(page)).toEqual([])
  })

  test('a line that an agent or the page moves by a little under the pointer takes the press', async ({ page }) => {
    for (const isAgent of [true, false]) {
      const { list } = await lines(page)
      await quiet(page)
      await turn(page, list, 80)
      await stands(page)
      await list.evaluate((list, isAgent) => new Promise<void>((done) => {
        if (isAgent) {
          const words = document.createElement('p')
          words.style.cssText = 'height: 5px; margin: 0'
          list.prepend(words)
          done()
        } else {
          list.addEventListener('scroll', () => { done() }, { once: true })
          list.scrollTop += 5
        }
      }), isAgent)
      await press(page)
      expect(await pressedLines(page), isAgent ? 'an agent' : 'the page').toEqual(['line 8'])
    }
  })

  test('what the page brings by scrolling the list around it waits, also in the middle of a turn', async ({ page }) => {
    const { list } = await lines(page, { inside: true })
    // The turn isn't over: its end hasn't been heard.
    await unheard(page, 'scrollend')
    await quiet(page)
    await turn(page, list, 80)
    await stands(page)
    await page.locator('#outer').evaluate((outer) => new Promise<void>((done) => {
      outer.addEventListener('scroll', () => { done() }, { once: true })
      outer.scrollTop += 40
    }))
    await stands(page)
    await press(page)
    expect(await pressedLines(page)).toEqual([])
  })

  for (const more of [false, true]) {
    test(`a line that says something else since the wheel brought it waits, also if nothing said so${more ? ', and another line comes below' : ''}`, async ({ page }) => {
      const { list } = await lines(page)
      await quiet(page)
      await turn(page, list, 80)
      await stands(page)
      // The same words node with other words, as React does it.
      await list.getByRole('button', { name: 'line 8', exact: true }).evaluate((one, more) => {
        if (one.firstChild) one.firstChild.nodeValue = 'something else'
        if (more) one.parentElement?.append(document.createElement('button'))
      }, more)
      await press(page)
      expect(await pressedLines(page)).toEqual([])
    })
  }

  test('a line that says something else in the very moment in which the list scrolls waits', async ({ page }) => {
    const { list } = await lines(page)
    await list.evaluate((list) => {
      list.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
      list.dispatchEvent(new Event('scroll'))
      const words = list.children[5]?.firstChild
      if (words) words.nodeValue = 'something else'
    })
    await press(page)
    expect(await pressedLines(page)).toEqual([])
  })

  test('an agent’s line waits also if the same turn goes on and leaves it there', async ({ page }) => {
    const { list } = await lines(page)
    await quiet(page)
    await turn(page, list, 80)
    await agentAdds(page)
    await turn(page, list, 3)
    await page.clock.runFor(100)
    await press(page)
    expect(await pressedLines(page)).toEqual([])
    // It came while the list rolled. So 0.4 seconds are enough.
    await page.clock.runFor(310)
    await press(page)
    expect(await pressedLines(page)).toEqual(['line 7'])
  })

  // Once in a hundred turns on a busy Mac the press comes in that very moment.
  for (const isQuiet of [false, true]) {
    test(`what the wheel brought takes the press before the page has heard of the scroll${isQuiet ? ' or the pointer' : ''}, also after a line that came up by itself`, async ({ page }) => {
      const { list } = await lines(page)
      await agentAdds(page)
      await lies(page, 'line 5')
      await page.clock.runFor(50)
      if (isQuiet) await quiet(page)
      await unheard(page, 'scroll scrollend')
      await turn(page, list, 80)
      if (!isQuiet) await lies(page, 'line 7')
      await press(page)
      expect(await pressedLines(page)).toEqual(['line 7'])
    })
  }

  // A row that is hovered is enough for a change in the list. On a slow Mac that comes in between.
  test('what the wheel brought takes the press, also if the list changes before the page hears of the scroll', async ({ page }) => {
    const { list } = await lines(page)
    await quiet(page)
    await turn(page, list, 40)
    await unheard(page, 'scroll scrollend')
    await turn(page, list, 80)
    await changesBelow(list)
    await unheard(page, '')
    await list.evaluate((list) => list.dispatchEvent(new Event('scroll')))
    await stands(page)
    await press(page)
    expect(await pressedLines(page)).toEqual(['line 9'])
  })

  for (const [what, where, wait] of [['long after', '#lines', 400], ['elsewhere right after', 'body', 100]] as const) {
    test(`a wheel that turns ${what} the page has scrolled a list changes nothing for what the page brought`, async ({ page }) => {
      const { list } = await lines(page)
      await list.evaluate((list) => { list.scrollTop += 80 })
      await lies(page, 'line 8')
      await page.clock.runFor(wait)
      await page.locator(where).evaluate((one) => one.dispatchEvent(new WheelEvent('wheel', { bubbles: true })))
      await page.clock.runFor(100)
      await press(page)
      expect(await pressedLines(page)).toEqual([])
    })
  }

  // WebKit scrolls beside the page, and can say what lies there before the page hears of the scroll.
  for (const [when, turned] of [['the first turn', false], ['a turn after another one', true]] as const) {
    test(`${when}: what the wheel brings takes the press, also if it is there before the page hears of the scroll`, async ({ page }) => {
      const { list } = await lines(page)
      if (turned) {
        await turn(page, list, 40)
        await page.clock.runFor(1000)
      }
      await agentAdds(page)
      await lies(page, turned ? 'line 6' : 'line 5')
      await page.clock.runFor(50)
      await unheard(page, 'scroll scrollend')
      await turn(page, list, 80)
      await lies(page, turned ? 'line 8' : 'line 7')
      await unheard(page, '')
      await list.evaluate((list) => list.dispatchEvent(new Event('scroll')))
      await stands(page)
      await press(page)
      expect(await pressedLines(page)).toEqual([turned ? 'line 8' : 'line 7'])
    })
  }

  // A long list of React Aria moves its lines by their style alone.
  for (const how of ['a new line', 'style'] as const) {
    test(`a line that comes back waits, also if the pointer was between two lines meanwhile, moved by ${how}`, async ({ page }) => {
      const { list, x, y } = await lines(page)
      await quiet(page)
      await turn(page, list, 80)
      await stands(page)
      // For three seconds something lies there that takes no press.
      await list.evaluate((list, how) => {
        const eighth = list.children[7] as HTMLElement
        if (how === 'style') eighth.style.marginTop = '40px'
        else {
          const words = document.createElement('p')
          words.style.cssText = 'height: 40px; margin: 0'
          list.insertBefore(words, eighth)
        }
      }, how)
      expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, { x, y })).not.toBe('BUTTON')
      await page.clock.runFor(3000)
      await list.evaluate((list) => {
        list.querySelector('p')?.remove()
        ;(list.children[7] as HTMLElement).style.marginTop = ''
      })
      await press(page)
      expect(await pressedLines(page)).toEqual([])
    })
  }

  test('a line that WebKit keeps in its place while an agent changes the list above it takes the press', async ({ page }) => {
    const { list } = await lines(page, { keeps: true })
    await quiet(page)
    await turn(page, list, 80)
    const kept = list.evaluate((list) => new Promise<void>((done) => { list.addEventListener('scroll', () => { done() }, { once: true }) }))
    await list.evaluate(() => undefined)
    await agentAdds(page)
    await kept
    expect(await list.evaluate((list) => list.scrollTop)).toBe(120)
    await stands(page)
    await press(page)
    expect(await pressedLines(page)).toEqual(['line 8'])
  })

  // By the real clock, as WebKit and React Aria go by that one, too.
  for (const [what, isSmall] of [['a small turn', true], ['a turn', false]] as const) {
    test(`by the real clock: what an agent brings right after ${what} waits`, async ({ page }) => {
      let took: string[] | undefined
      await expect(async () => {
        const { list } = await lines(page, { real: true })
        if (isSmall) {
          await agentAdds(page)
          await lies(page, 'line 5')
        }
        const added = list.evaluate((list, wait) => new Promise<number>((done) => {
          let timer = 0
          list.addEventListener('scroll', () => {
            window.clearTimeout(timer)
            timer = window.setTimeout(() => {
              ;(window as unknown as Its).lines.add('a new line')
              done(performance.now())
            }, wait)
          })
        }), isSmall ? 100 : 50)
        await list.evaluate(() => undefined)
        await page.mouse.wheel(0, isSmall ? 3 : 80)
        const at = await added
        await press(page)
        // On a slow Mac the press can come so late that it counts. Then this says nothing.
        expect(await page.evaluate(() => performance.now()) - at, 'so many milliseconds until the press').toBeLessThan(1000)
        took = await pressedLines(page)
      }).toPass({ timeout: 45_000 })
      expect(took).toEqual([])
    })
  }

  // The first change moves the lines, and marks them. The second one is far below, and moves none.
  test('by the real clock: a press that is aimed anew counts, also if an agent changes the list again', async ({ page }) => {
    let took: string[] | undefined
    let said: string[] = []
    await expect(async () => {
      const its = await lines(page, { real: true })
      said = its.said
      await turn(page, its.list, 80)
      await page.waitForTimeout(400)
      const at = await page.evaluate(() => performance.now())
      await agentAdds(page)
      await lies(page, 'line 7')
      await page.mouse.move(its.x, its.y + 80)
      await lies(page, 'line 9')
      await its.list.evaluate((list) => { list.append(document.createElement('button')) })
      await press(page)
      // On a slow Mac the press can come so late that it counts anyway. Then this says nothing.
      expect(await page.evaluate(() => performance.now()) - at, 'so many milliseconds until the press').toBeLessThan(1400)
      took = await pressedLines(page)
    }).toPass({ timeout: 45_000 })
    expect(took).toEqual(['line 9'])
    expect(heldIn(said)).toEqual([])
  })

  /** By the real clock: does this, presses, and says what took the press. `does` gives back when the
      wait began that the press has to come into. On a slow Mac it can come so late that it
      counts anyway. Then that try says nothing, and there is another one. */
  async function pressedSoon(page: Page, does: (its: Awaited<ReturnType<typeof lines>>) => Promise<number>, most = 1300) {
    let took: string[] = []
    await expect(async () => {
      const its = await lines(page, { real: true })
      const from = await does(its)
      await press(page)
      expect(await now(page) - from, 'so many milliseconds until the press').toBeLessThan(most)
      took = await pressedLines(page)
    }).toPass({ timeout: 45_000 })
    return took
  }
  const now = (page: Page) => page.evaluate(() => performance.now())
  /** For a while the lines let the pointer through to the ground, as those of React Aria do. */
  const lets = (list: Locator, through: boolean) => list.evaluate((list, through) => {
    for (const one of list.children) (one as HTMLElement).style.pointerEvents = through ? 'none' : ''
  }, through)
  /** Something in the list changes, and no line moves by it. */
  const changesBelow = (list: Locator) => list.evaluate((list) => { list.append(document.createElement('button')) })
  /** The same buttons mean something else from now on, as the gallery says with "Go on". */
  const rests = (page: Page) => button(page, 'Go on').evaluate((one: HTMLElement) => { one.click() })

  test('by the real clock: whoever moves on and comes back has aimed anew, however often an agent changes the list', async ({ page }) => {
    expect(await pressedSoon(page, async ({ list, x, y }) => {
      await turn(page, list, 80)
      await page.waitForTimeout(400)
      const from = await now(page)
      await agentAdds(page)
      await lies(page, 'line 7')
      await page.mouse.move(x, y + 80)
      await lies(page, 'line 9')
      await page.mouse.move(x, y)
      await lies(page, 'line 7')
      await changesBelow(list)
      return from
    })).toEqual(['line 7'])
  })

  test('by the real clock: a line that grows until it lies under the pointer waits', async ({ page }) => {
    expect(await pressedSoon(page, async ({ list }) => {
      // A row of a list is the same row whatever it says. And while it rolled, it let the pointer through.
      await list.evaluate((list) => {
        for (const [i, one] of [...list.children].entries()) {
          one.setAttribute('role', 'row')
          one.setAttribute('data-key', String(i))
        }
      })
      await lets(list, true)
      await turn(page, list, 80)
      await page.waitForTimeout(150)
      const from = await now(page)
      await list.evaluate((list) => { (list.children[6] as HTMLElement).style.height = '120px' })
      await lets(list, false)
      return from
    })).toEqual([])
  })

  // Words take no press, and here WebKit hasn't said yet what lies below them.
  for (const isButton of [true, false]) {
    test(`by the real clock: a line that comes to light when ${isButton ? 'a button' : 'words'} over it went by itself waits`, async ({ page }) => {
      expect(await pressedSoon(page, async ({ list, x, y }) => {
        if (!isButton) await lets(list, true)
        await turn(page, list, 80)
        if (isButton) await lies(page, 'line 8')
        await page.waitForTimeout(100)
        await page.evaluate(({ x, y, isButton }) => {
          const over = document.body.appendChild(document.createElement(isButton ? 'button' : 'p'))
          over.id = 'over'
          over.textContent = 'Take it off'
          over.style.cssText = `position: fixed; left: ${String(x - 60)}px; top: ${String(y - 30)}px; width: 120px; height: 60px; margin: 0; z-index: 2000; background: white`
        }, { x, y, isButton })
        await expect(page.locator('#over:hover')).toHaveCount(1)
        await page.waitForTimeout(300)
        if (!isButton) await lets(list, false)
        const from = await now(page)
        await page.evaluate(() => { document.getElementById('over')?.remove() })
        return from
      })).toEqual([])
    })
  }

  test('by the real clock: a press that is aimed anew counts, also if WebKit hasn’t said yet what lies there', async ({ page }) => {
    expect(await pressedSoon(page, async ({ list, x, y }) => {
      await lets(list, true)
      await turn(page, list, 80)
      await page.waitForTimeout(100)
      const from = await now(page)
      await agentAdds(page)
      await page.mouse.move(x, y + 80)
      await lets(list, false)
      return from
    })).toEqual(['line 9'])
  })

  test('by the real clock: a wait that a screen asks for isn’t cut short by what an agent brought before', async ({ page }) => {
    expect(await pressedSoon(page, async ({ list }) => {
      await turn(page, list, 80)
      await page.waitForTimeout(400)
      await agentAdds(page)
      await lies(page, 'line 7')
      await page.waitForTimeout(1600)
      const from = await now(page)
      await rests(page)
      await changesBelow(list)
      return from
    })).toEqual([])
  })

  test('by the real clock: what the wheel brings takes the press, also right after a screen asked for a wait', async ({ page }) => {
    expect(await pressedSoon(page, async ({ list }) => {
      const from = await now(page)
      await rests(page)
      await turn(page, list, 80)
      await lies(page, 'line 8')
      return from
    })).toEqual(['line 8'])
  })

  for (const isAtEnd of [true, false]) {
    test(`by the real clock: what the page brings by scrolling waits, also if the wheel turns right after it ${isAtEnd ? 'where nothing is left to roll' : 'and rolls by a little'}`, async ({ page }) => {
      expect(await pressedSoon(page, async ({ list }) => {
        const from = await now(page)
        await list.evaluate((list, isAtEnd) => new Promise<void>((done) => {
          list.addEventListener('scroll', () => { done() }, { once: true })
          list.scrollTop = isAtEnd ? 5000 : 800
        }), isAtEnd)
        await page.mouse.wheel(0, isAtEnd ? 80 : 3)
        await page.waitForTimeout(150)
        return from
      })).toEqual([])
    })
  }

  test('a line whose words change by themselves while the list rolls has to lie there for 0.4 seconds', async ({ page }) => {
    for (const [wait, presses] of [[300, []], [410, ['something else']]] as const) {
      const { list } = await lines(page)
      await turn(page, list, 80)
      await lies(page, 'line 8')
      await list.getByRole('button', { name: 'line 8', exact: true }).evaluate((one) => {
        if (one.firstChild) one.firstChild.nodeValue = 'something else'
      })
      await page.clock.runFor(wait)
      await press(page)
      expect(await pressedLines(page), `${String(wait)} ms`).toEqual(presses)
    }
  })

  for (const [what, attribute, role, before, after] of [
    ['a link whose address', 'href', 'link', '#line-8', '#other'],
    ['an icon button whose name', 'aria-label', 'button', 'line 8', 'Open'],
    ['a row whose key', 'data-key', 'row', 'line-8', 'other'],
  ] as const) {
    test(`${what} changes while the list rolls has to lie there for 0.4 seconds`, async ({ page }) => {
      for (const [wait, presses] of [[300, []], [410, [after]]] as const) {
        const { list } = await lines(page)
        await list.evaluate((list, [attribute, before]) => {
          const one = document.createElement(attribute === 'href' ? 'a' : 'button')
          if (attribute === 'data-key') one.setAttribute('role', 'row')
          if (attribute !== 'aria-label') one.textContent = 'line 8'
          one.setAttribute(attribute, before)
          one.style.cssText = 'display: block; width: 100%; height: 40px; box-sizing: border-box'
          one.addEventListener('click', (event) => {
            event.preventDefault()
            ;(window as unknown as Its).lines.pressed.push(one.getAttribute(attribute) ?? '')
          })
          list.children[7]?.replaceWith(one)
        }, [attribute, before] as const)
        await quiet(page)
        await turn(page, list, 80)
        await list.getByRole(role, { name: 'line 8', exact: true }).evaluate((one, [attribute, after]) => {
          one.setAttribute(attribute, after)
        }, [attribute, after] as const)
        await page.clock.runFor(wait)
        await press(page)
        expect(await pressedLines(page), `${String(wait)} ms`).toEqual(presses)
      }
    })
  }

  test('a line that comes under the pointer because text above grew while the list rolls waits', async ({ page }) => {
    const { list } = await lines(page)
    await list.evaluate((list) => {
      const above = document.createElement('p')
      above.textContent = 'one'
      above.style.cssText = 'margin: 0; line-height: 40px; white-space: pre-line'
      list.firstElementChild?.replaceWith(above)
    })
    await turn(page, list, 80)
    await lies(page, 'line 8')
    await list.evaluate((list) => {
      const words = list.firstElementChild?.firstChild
      if (words) words.nodeValue = 'one\ntwo'
    })
    await lies(page, 'line 7')
    await page.clock.runFor(300)
    await press(page)
    expect(await pressedLines(page)).toEqual([])
    await page.clock.runFor(110)
    await press(page)
    expect(await pressedLines(page)).toEqual(['line 7'])
  })

  for (const [what, happens] of [
    ['an agent’s change', (list: Locator) => changesBelow(list)],
    ['a scroll of the page', (list: Locator) => list.evaluate((list) => new Promise<void>((done) => {
      list.addEventListener('scroll', () => { done() }, { once: true })
      list.scrollTop += 5
    }))],
  ] as const) {
    test(`a wait that a screen asks for isn’t shortened by ${what} in a noted list`, async ({ page }) => {
      const { list } = await lines(page)
      await turn(page, list, 80)
      await agentAdds(page)
      await lies(page, 'line 7')
      await page.clock.runFor(200)
      await rests(page)
      await happens(list)
      await page.clock.runFor(300)
      await press(page)
      expect(await pressedLines(page)).toEqual([])
      await page.clock.runFor(1250)
      await press(page)
      expect(await pressedLines(page)).toEqual(['line 7'])
    })
  }
})

// While a long list of React Aria rolls, and for 0.3 seconds after, its lines let the pointer
// through. So WebKit says only then what lies there, long after the turn of the wheel.
test.describe('after the wheel over a long list', () => {
  test.use({ viewport: { width: 1280, height: 1000 } })

  const lists = [
    ['the board', { only: 'issues', layout: 'board', rows: '300' }, '.issue-card', '.issue-cards'],
    ['the list', { only: 'issues', layout: 'list', rows: '300' }, '.issue-row', '.issue-list'],
  ] as const
  interface Place { x: number; y: number }
  /** The line that lies there, also while the lines let the pointer through. */
  const lineAt = (list: Locator, { x, y }: Place) =>
    list.evaluate((list, { x, y }) => {
      const at = [...list.querySelectorAll<HTMLElement>('[data-key]')].find((one) => {
        const { left, right, top, bottom } = one.getBoundingClientRect()
        return left <= x && x < right && top <= y && y < bottom
      })
      return at?.dataset['key'] ?? ''
    }, { x, y })
  /** Turns the real wheel over a list, with a pointer that rests there, until the list has come to
      its end and has been drawn. Says where the pointer is, and which line lies there now. */
  async function roll(page: Page, line: string, box: string, by: number) {
    return turnOver(page, box, by, await pointAt(page, page.locator(line).nth(3)))
  }
  async function turnOver(page: Page, box: string, by: number, at: Place) {
    const index = await page.locator(box).evaluateAll((all, { x, y }) => all.findIndex((one) => one.contains(document.elementFromPoint(x, y))), at)
    const list = page.locator(box).nth(index)
    const before = await lineAt(list, at)
    expect(before).not.toBe('')
    const ends = list.evaluate((list) => new Promise<void>((done) => { list.addEventListener('scrollend', () => { done() }, { once: true }) }))
    // Asked for after that, so the page listens by now.
    await list.evaluate(() => undefined)
    await page.mouse.wheel(0, by)
    await ends
    await page.clock.runFor(50)
    return { ...at, line: await lineAt(list, at), list, before }
  }
  /** The lines take the pointer again. */
  const takesPresses = (page: Page) => page.clock.runFor(400)
  /** Mostly WebKit says a moment later which line lies there, and sometimes only right before the
      press. The clock of the page stands still meanwhile, so nothing depends on how long it takes. */
  async function takesAgain(page: Page, list: Locator, at: Place) {
    await takesPresses(page)
    await list.locator(`[data-key="${await lineAt(list, at)}"]:hover`).waitFor({ timeout: 1000 }).catch(() => {
      console.log('    WebKit didn’t say within a second which line lies there. So this tried the press that comes first.')
    })
  }
  const opened = (page: Page) => page.evaluate(() => window.gallery.opened)
  const takesAway = (page: Page, issue: string) =>
    page.evaluate((issue) => { window.gallery.give({ rows: window.gallery.rows.filter(({ id }) => id !== issue) }) }, issue)

  for (const [name, look, line, box] of lists) {
    // By the longer way nearly every line that is drawn shows another issue, also the one under the pointer.
    for (const [by, when] of [[360, 'a moment later'], [360, 'at once'], [4000, 'a moment later']] as const) {
      test(`${name}, ${String(by)} pixels: what it brought takes the first press, ${when}`, async ({ page }) => {
        const said = await openStill(page, look)
        const rest = await roll(page, line, box, by)
        expect(['', rest.before]).not.toContain(rest.line)
        if (when === 'at once') await takesPresses(page)
        else await takesAgain(page, rest.list, rest)
        await press(page)
        await expect.poll(() => opened(page)).toEqual([rest.line])
        expect(heldIn(said)).toEqual([])
      })
    }

    test(`${name}: so it does if the hand moved a little meanwhile`, async ({ page }) => {
      const said = await openStill(page, look)
      const { x, y, list } = await roll(page, line, box, 360)
      const at = { x: x + 3, y: y + 3 }
      await page.mouse.move(at.x, at.y)
      await takesAgain(page, list, at)
      await press(page)
      await expect.poll(() => opened(page)).toEqual([await lineAt(list, at)])
      expect(heldIn(said)).toEqual([])
    })

    for (const which of ['the line itself', 'the one above it'] as const) {
      test(`${name}: what lies there because an agent took away ${which} takes no press at first`, async ({ page }) => {
        const said = await openStill(page, look)
        const rest = await roll(page, line, box, 360)
        const drawn = await rest.list.locator('[data-issue]').evaluateAll((all) =>
          all.map((one) => ({ id: one.getAttribute('data-issue') ?? '', top: one.getBoundingClientRect().top })).sort((a, b) => a.top - b.top).map(({ id }) => id))
        const its = drawn.indexOf(rest.line)
        await takesAway(page, drawn[which === 'the line itself' ? its : its - 1] ?? '')
        await expect.poll(async () => { await page.clock.runFor(16); return lineAt(rest.list, rest) }).not.toBe(rest.line)
        await takesAgain(page, rest.list, rest)
        await press(page)
        await page.clock.runFor(100)
        expect(await opened(page)).toEqual([])
        expect(heldIn(said)).toHaveLength(1)
        // By now whoever sits here has seen it.
        await page.clock.runFor(1500)
        await press(page)
        await expect.poll(() => opened(page)).toHaveLength(1)
      })
    }
  }

  // The tests above can't show what WebKit, React Aria and the page do to each other in time.
  for (const [name, look, line, box] of lists) {
    test(`${name}, by the real clock: what the wheel brought takes the first press, turn after turn`, async ({ page }) => {
      const said = await openGallery(page, look)
      const at = await pointAt(page, page.locator(line).nth(3))
      const waits = [320, 400, 800]
      for (let wait = waits.shift(); wait !== undefined; wait = waits.shift()) {
        const list = page.locator(box).nth(await page.locator(box).evaluateAll((all, { x, y }) => all.findIndex((one) => one.contains(document.elementFromPoint(x, y))), at))
        const stood = list.evaluate((list, wait) => new Promise<void>((done) => {
          let timer = 0
          list.addEventListener('scroll', () => {
            window.clearTimeout(timer)
            timer = window.setTimeout(done, wait)
          })
        }), wait)
        await list.evaluate(() => { window.gallery.opened.length = 0 })
        await page.mouse.wheel(0, 360)
        await stood
        // Until the lines take the pointer again: on a slow Mac that can be later.
        await expect.poll(() => list.locator('[data-key]').first().evaluate((one) => getComputedStyle(one).pointerEvents)).toBe('auto')
        const its = await lineAt(list, at)
        const from = Date.now()
        await press(page)
        // On a very slow Mac the button can be down for half a second. To React Aria that is a long
        // press, which opens nothing. Then this turn says nothing, and there is another one.
        if (Date.now() - from > 400) waits.unshift(wait)
        // Between two cards there is nothing to press.
        else if (its !== '') await expect.poll(() => opened(page), `${String(wait)} ms`).toEqual([its])
        // The page itself scrolls back, and draws all of them anew.
        await list.evaluate((list) => { list.scrollTop = 0 })
        await page.waitForTimeout(400)
      }
      expect(heldIn(said)).toEqual([])
    })
  }

  // Something came up under the pointer, and right after that somebody turned the wheel.
  for (const [by, takes] of [[360, true], [3, false]] as const) {
    test(`after a line that came up by itself, ${takes ? 'the one that the wheel brought takes the first press' : 'a turn that leaves it there changes nothing'}`, async ({ page }) => {
      const [, look, line, box] = lists[0]
      const said = await openStill(page, look)
      const at = await pointAt(page, page.locator(line).nth(3))
      const list = page.locator(box).first()
      const first = await lineAt(list, at)
      expect(first).not.toBe('')
      await page.evaluate(() => {
        window.addEventListener('pointerover', ({ target }) => {
          document.body.dataset['over'] = target instanceof Element ? target.closest<HTMLElement>('[data-key]')?.dataset['key'] : ''
        }, true)
      })
      await takesAway(page, first)
      await expect.poll(async () => { await page.clock.runFor(16); return lineAt(list, at) }).not.toBe(first)
      const came = await lineAt(list, at)
      // The page has heard of it before the wheel turns.
      await expect(page.locator('body')).toHaveAttribute('data-over', came)
      const rest = await turnOver(page, box, by, at)
      if (takes) expect(['', came]).not.toContain(rest.line)
      else expect(rest.line).toBe(came)
      await takesPresses(page)
      await press(page)
      await page.clock.runFor(100)
      expect(await opened(page)).toEqual(takes ? [rest.line] : [])
      expect(heldIn(said)).toHaveLength(takes ? 0 : 1)
    })
  }

  test('what the wheel brought takes no press at first if an agent takes it away and brings it back', async ({ page }) => {
    const [, look, line, box] = lists[0]
    const said = await openStill(page, look)
    const rest = await roll(page, line, box, 360)
    await takesAgain(page, rest.list, rest)
    const lies = (issue: string) => expect(rest.list.locator(`[data-key="${issue}"]:hover`)).toHaveCount(1)
    const rows = await page.evaluateHandle(() => window.gallery.rows)
    await takesAway(page, rest.line)
    await expect.poll(async () => { await page.clock.runFor(16); return lineAt(rest.list, rest) }).not.toBe(rest.line)
    await lies(await lineAt(rest.list, rest))
    // So long that only what comes now can hold back the press.
    await page.clock.runFor(1500)
    await rows.evaluate((rows) => { window.gallery.give({ rows }) })
    await expect.poll(async () => { await page.clock.runFor(16); return lineAt(rest.list, rest) }).toBe(rest.line)
    await lies(rest.line)
    await press(page)
    await page.clock.runFor(100)
    expect(await opened(page)).toEqual([])
    expect(heldIn(said)).toHaveLength(1)
  })

  // The lines of a menu never let the pointer through, so WebKit says in time what lies there. Here
  // it says nothing at all before the press, as on a Mac that is too busy.
  test('a list in a window: what the wheel brought takes the first press, also if nothing said so before', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    // Before the page itself listens.
    await page.addInitScript(() => {
      for (const kind of ['pointerover', 'pointermove']) {
        window.addEventListener(kind, (event) => {
          if (document.body.dataset['quiet'] !== undefined) event.stopImmediatePropagation()
        }, true)
      }
    })
    const said = await openStill(page)
    await enter(page, 'Find or do something')
    const menu = page.getByRole('dialog', { name: 'Command menu' })
    await expect(menu).toBeVisible()
    await page.clock.runFor(150)
    const at = await pointAt(page, menu.getByRole('menuitem').nth(3))
    await page.evaluate(() => { document.body.dataset['quiet'] = '' })
    const rest = await turnOver(page, '[role=dialog] .pop-lines', 102, at)
    expect(['', rest.before]).not.toContain(rest.line)
    await page.clock.runFor(400)
    await press(page)
    await expect(page.getByText(/^It would do this|^This would open/)).toHaveCount(1)
    expect(heldIn(said)).toEqual([])
  })
})

test.describe('with a finger', () => {
  // So high that nothing has to scroll: the places stay the same.
  test.use({ hasTouch: true, viewport: { width: 1280, height: 2400 } })

  test('a second tap on blank ground leaves the menu open', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const opens = button(page, 'Open a menu')
    const box = await opens.boundingBox()
    if (!box) throw new Error('The button is missing.')
    const x = Math.round(box.x + box.width / 2)
    const top = Math.round(box.y)
    await page.touchscreen.tap(x, top + 4)
    await page.clock.runFor(200)
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    // Just above the button, outside the menu and within ten pixels of the first tap.
    await page.touchscreen.tap(x, top - 4)
    await page.clock.runFor(600)
    await expect(menu).toBeVisible()
    expect(heldIn(said)).toEqual([expect.stringMatching(/^twice:\s*$/)])
    await page.touchscreen.tap(x, top - 4)
    await page.clock.runFor(300)
    await expect(menu).toBeHidden()
  })

  test('a button that changes under a finger loses the press', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const same = page.locator('.gallery-row', { hasText: 'The same element with other words' }).getByRole('button')
    const at = await middle(same)
    // A tap gives no time between down and up. Send its two halves separately.
    const finger = { pointerType: 'touch', pointerId: 1, isPrimary: true, button: 0, clientX: at.x, clientY: at.y }
    await same.dispatchEvent('pointerdown', { ...finger, buttons: 1 })
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-words')))
    await expect(same).toHaveText('Open it again')
    await same.dispatchEvent('pointerup', finger)
    await same.dispatchEvent('click', { detail: 1 })
    await expect(pressed(page)).toHaveCount(0)
    expect(heldIn(said)).toEqual(['came up: Open it again'])
  })

  test('two quick taps count once unless the button welcomes repeats', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    for (const name of ['Only once', 'One more']) {
      const at = await middle(button(page, name))
      await page.touchscreen.tap(at.x, at.y)
      await page.clock.runFor(200)
      await page.touchscreen.tap(at.x, at.y)
    }
    await expect(pressed(page)).toHaveText(['once', 'one more: 1', 'one more: 2'])
    expect(heldIn(said)).toEqual(['twice: Only once'])
  })

  test('a tap on the same buttons that mean something else now does nothing at first', async ({ page }) => {
    await openStill(page, { only: 'press' })
    const at = await middle(button(page, 'Go on'))
    await page.touchscreen.tap(at.x, at.y)
    await expect(pressed(page)).toHaveText(['go on from 0'])
    await page.clock.runFor(300)
    await page.touchscreen.tap(at.x, at.y)
    await page.clock.runFor(100)
    await expect(pressed(page)).toHaveCount(1)
    await page.clock.runFor(1500)
    await page.touchscreen.tap(at.x, at.y)
    await expect(pressed(page)).toHaveText(['go on from 0', 'go on from 1'])
  })

  test('the second tap at the same place does nothing, one somewhere else does', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const at = await middle(button(page, 'Reactivate agent-b'))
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
    expect(heldIn(said)).toEqual(['came up: Reactivate agent-c'])
  })
})

test('what comes up right as the pointer gets there is held back too', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  // The pointer goes to an answer, and in the same moment an agent puts others there.
  await pointAt(page, button(page, 'Remove them right away The folder is empty at once.'))
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-answers')))
  await expect(button(page, 'That’s not what I said The question is open again.')).toBeVisible()
  for (const later of [30, 70, 200, 400, 700]) {
    await page.clock.runFor(later)
    await press(page)
  }
  await expect(pressed(page)).toHaveCount(0)
  expect(heldIn(said)).toHaveLength(5)
})

// WebKit says by itself what comes to lie under a pointer that rests, but not at once. These
// two put something there and press in the same breath, before WebKit has said anything, with
// events that are made up: only so is it sure that nothing was said.
const there = (page: Page, at: { x: number; y: number }, moves: readonly number[]) =>
  page.evaluate(
    ([{ x, y }, moves]) => {
      const put = (left: number, width: number) => {
        const one = document.createElement('button')
        one.textContent = 'It came up'
        one.style.cssText = `position: fixed; left: ${String(left)}px; top: ${String(y - 10)}px; width: ${String(width)}px; height: 20px; z-index: 9999`
        document.body.append(one)
        return one
      }
      const say = (one: Element, kind: string, by: number) =>
        one.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, clientX: x + by, clientY: y, button: 0, isPrimary: true, pointerType: 'mouse', detail: 1 }))
      // Beside the pointer, not under it: the hand goes over its edge by a little.
      const beside = put(x + 2, 40)
      const taken: boolean[] = []
      for (const by of moves) say(beside, 'pointermove', by)
      if (moves.length > 0) taken.push(say(beside, 'pointerdown', moves.at(-1) ?? 0))
      // And now over all of it.
      const over = put(x - 20, 80)
      const last = moves.at(-1) ?? 0
      if (moves.length > 0) say(over, 'pointermove', last + 2)
      taken.push(say(over, 'pointerdown', moves.length > 0 ? last + 2 : 0))
      beside.remove()
      over.remove()
      return taken
    },
    [at, moves] as const,
  )

test('what came up is found out at the press, if nothing said so before', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const at = await pointAt(page, button(page, 'One more'))
  // `false`: the press was held back.
  expect(await there(page, at, [])).toEqual([false])
})

test('a hand that trembles onto something that came up is held back, one that goes over an edge isn’t', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const at = await pointAt(page, button(page, 'One more'))
  expect(await there(page, at, [3])).toEqual([true, false])
})

test('a press that is held back by the mouse doesn’t hold back the keys', async ({ page }) => {
  await openStill(page, { only: 'press' })
  await pointAt(page, button(page, 'Only once'))
  // The button of the mouse stays down, so no click ever ends that press.
  await page.mouse.down({ clickCount: 2 })
  await button(page, 'One more').focus()
  await page.keyboard.press('Enter')
  await expect(pressed(page)).toHaveText(['one more: 1'])
  // Nor a press without a pointer, as VoiceOver does it.
  await button(page, 'One more').evaluate((one: HTMLElement) => {
    one.click()
  })
  await expect(pressed(page)).toHaveCount(2)
  await page.mouse.up({ clickCount: 2 })
  await expect(pressed(page)).toHaveCount(2)
})

test('a press that is held back shows on what was pressed, for a moment, without words and without the focus', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const field = page.getByRole('textbox', { name: 'Words', exact: true })
  const once = button(page, 'Only once')
  await pointAt(page, once)
  await press(page)
  await expect(once).not.toHaveAttribute('data-press-held')
  await field.focus()
  await press(page, 2)
  await expect(once).toHaveAttribute('data-press-held')
  // The ring that the focus has.
  const rings = await once.evaluate((one) => {
    const like = document.createElement('i')
    like.style.cssText = 'outline: 2px solid var(--acc); outline-offset: 2px'
    document.body.append(like)
    const ring = (of: Element) => {
      const { outlineStyle, outlineWidth, outlineColor, outlineOffset } = getComputedStyle(of)
      return [outlineStyle, outlineWidth, outlineColor, outlineOffset].join(' ')
    }
    const both = [ring(one), ring(like)]
    like.remove()
    return both
  })
  expect(rings[0]).toBe(rings[1])
  expect(rings[0]).toMatch(/^solid 2px /)
  await expect(field).toBeFocused()
  await expect(pressed(page)).toHaveText(['once'])
  // Nothing that VoiceOver would say: its presses are never held back.
  await expect(once).toHaveText('Only once')
  expect(await once.evaluate((one: HTMLElement) => `${String(one.getAttribute('aria-label'))} ${String(one.getAttribute('aria-describedby'))} ${one.title}`)).toBe('null null ')
  await page.clock.runFor(350)
  await expect(once).toHaveAttribute('data-press-held')
  await page.clock.runFor(60)
  await expect(once).not.toHaveAttribute('data-press-held')
  // The ground around a dialog gets none: a ring around the whole window would say nothing.
  await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-asks')))
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await press(page)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  expect(await page.locator('[data-press-held]').count()).toBe(0)
})

const ringOf = (one: Locator) =>
  one.evaluate((it) => {
    const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(it)
    return `${outlineStyle} ${outlineWidth} ${outlineOffset}`
  })

test('a press that is held back shows on a row of the list, where the ring is drawn inside', async ({ page }) => {
  const said = await openStill(page, { only: 'issues' })
  // The first row that has another one right below it in its group.
  const first = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-issue]')].map((one) => ({ id: one.getAttribute('data-issue') ?? '', ...one.getBoundingClientRect().toJSON() as { top: number; bottom: number } }))
    return rows.find(({ bottom }) => rows.some(({ top }) => top === bottom))?.id ?? ''
  })
  expect(first).not.toBe('')
  const at = await pointAt(page, page.locator(`[data-issue="${first}"]`))
  const under = () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-issue]')?.getAttribute('data-issue') ?? '', at)
  // An agent puts the first issue at the end of its group, and the next one moves up.
  await page.evaluate((issue) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail: [{ what: { issue }, changes: [{ field: 'order', from: null, to: 100_000 }] }] }))
  }, first)
  await expect.poll(under).not.toBe(first)
  const row = page.locator(`[data-issue="${await under()}"]`)
  await press(page)
  expect(heldIn(said)).toHaveLength(1)
  await expect(row).toHaveAttribute('data-press-held')
  expect(await ringOf(row)).toBe('solid 2px -2px')
  await page.clock.runFor(450)
  await expect(row).not.toHaveAttribute('data-press-held')
  expect(await ringOf(row)).toMatch(/^none /)
})

test('a press that is held back shows on a line of a menu', async ({ page }) => {
  await openStill(page, { only: 'press' })
  const opens = button(page, 'Open a menu')
  // Not the first line: that one has the focus when a key opens the menu, and its ring.
  const line = page.getByRole('menuitem', { name: 'Do something else' })
  await opens.focus()
  await page.keyboard.press('Enter')
  const at = await middle(line)
  await page.keyboard.press('Escape')
  await expect(line).toBeHidden()
  // The pointer rests where the line will be, and the menu is opened by a key.
  await page.mouse.move(at.x, at.y)
  await page.clock.runFor(2000)
  await opens.focus()
  await page.keyboard.press('Enter')
  await expect(line).toBeVisible()
  await press(page)
  await page.clock.runFor(100)
  await expect(pressed(page)).toHaveCount(0)
  await expect(line).toHaveAttribute('data-press-held')
  await expect(line).not.toHaveAttribute('data-focus-visible')
  expect(await ringOf(line)).toBe('solid 2px -2px')
})

test('a press with ⌘ on the place where a line has just gone is held back like any other', async ({ page }) => {
  const said = await openStill(page, { only: 'press' })
  await pointAt(page, button(page, 'Reactivate agent-a'))
  await press(page)
  await expect(button(page, 'Reactivate agent-a')).toHaveCount(0)
  for (const key of ['Meta', 'Shift', 'Alt'] as const) {
    await page.clock.runFor(200)
    await page.keyboard.down(key)
    await press(page)
    await page.keyboard.up(key)
  }
  await page.clock.runFor(100)
  await expect(pressed(page)).toHaveText(['bring back agent-a'])
  expect(heldIn(said)).toEqual(['came up: Reactivate agent-b', 'came up: Reactivate agent-b', 'came up: Reactivate agent-b'])
})

test.describe('the same element is another line now', () => {
  const scenes = [
    ['the line itself takes the press', 'lines', (page: Page) => page.getByRole('list', { name: 'Lines that are drawn anew' }).getByRole('button').first(), 'took two'],
    ['a button in the line does', 'buttons', (page: Page) => page.getByRole('list', { name: 'Lines with a button that are drawn anew' }).getByRole('button').first(), 'took two by its button'],
  ] as const

  for (const [what, list, first, took] of scenes) {
    const takes = (page: Page) => page.evaluate((from) => window.dispatchEvent(new CustomEvent('gallery-agent-takes', { detail: from })), list)

    test(`${what}: it takes no press at first`, async ({ page }) => {
      const said = await openStill(page, { only: 'press' })
      await pointAt(page, first(page))
      await takes(page)
      await page.clock.runFor(300)
      await press(page)
      await page.clock.runFor(100)
      await expect(pressed(page)).toHaveCount(0)
      expect(heldIn(said)).toHaveLength(1)
      // The line turns its own outline off, as a screen does that draws its ring itself. The
      // sign shows all the same.
      if (list === 'lines') expect(await ringOf(first(page))).toBe('solid 2px 2px')
    })

    test(`${what}: ten seconds later it takes the first press`, async ({ page }) => {
      const said = await openStill(page, { only: 'press' })
      await pointAt(page, first(page))
      await takes(page)
      await page.clock.runFor(10_000)
      await press(page)
      await expect(pressed(page)).toHaveText([took])
      expect(heldIn(said)).toEqual([])
    })
  }
})

test('where a press was is where the pointer is, also if nothing else has said so', async ({ page }) => {
  await openStill(page, { only: 'press' })
  // Far from where the pointer of the test is, with events that are made up: a press without
  // a move before it, as a trackpad can send it.
  const taken = await page.evaluate(() => {
    const put = (words: string) => {
      const one = document.createElement('button')
      one.textContent = words
      one.style.cssText = 'position: fixed; left: 900px; top: 40px; width: 80px; height: 20px; z-index: 9999'
      document.body.append(one)
      return one
    }
    const down = (one: Element) =>
      one.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: 940, clientY: 50, button: 0, isPrimary: true, pointerType: 'mouse', detail: 1 }))
    const first = put('It was there')
    const both = [down(first)]
    const second = put('It came up')
    both.push(down(second))
    first.remove()
    second.remove()
    return both
  })
  // The first press counts, and the one on what came up at the same place is held back.
  expect(taken).toEqual([true, false])
})

test.describe('a number that changes by itself', () => {
  const counts = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-counts')))
  const hash = (page: Page) => new URL(page.url()).hash

  test('a link is the same link as long as it leads to the same place', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    await pointAt(page, page.getByRole('link', { name: 'Waiting on you 3' }))
    await counts(page)
    await expect(page.getByRole('link', { name: 'Waiting on you 4' })).toBeVisible()
    await page.clock.runFor(600)
    await press(page)
    await expect.poll(() => hash(page)).toBe('#waiting')
    expect(heldIn(said)).toEqual([])
  })

  test('a link that leads somewhere else now is another thing, although it says the same', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const link = page.getByRole('link', { name: 'Waiting on you 3' })
    await pointAt(page, link)
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-leads')))
    await expect(link).toHaveAttribute('href', '#elsewhere')
    await press(page)
    await page.clock.runFor(100)
    expect(hash(page)).toBe('')
    expect(heldIn(said)).toEqual(['came up: Waiting on you 3'])
    // It has led there for long enough to be seen: ten seconds later it takes the press.
    await page.clock.runFor(10_000)
    await press(page)
    await expect.poll(() => hash(page)).toBe('#elsewhere')
  })

  test('a link that has led somewhere else for ten seconds takes the first press', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    const link = page.getByRole('link', { name: 'Waiting on you 3' })
    await pointAt(page, link)
    await page.evaluate(() => window.dispatchEvent(new Event('gallery-agent-leads')))
    await expect(link).toHaveAttribute('href', '#elsewhere')
    await page.clock.runFor(10_000)
    await press(page)
    await expect.poll(() => hash(page)).toBe('#elsewhere')
    expect(heldIn(said)).toEqual([])
  })

  test('a button with a number takes each press with `again`, and without it each number is another thing', async ({ page }) => {
    const said = await openStill(page, { only: 'press' })
    await pointAt(page, button(page, 'Stuck 3'))
    for (let i = 0; i < 3; i++) {
      await counts(page)
      await page.clock.runFor(700)
      await press(page)
    }
    await expect(pressed(page)).toHaveText(['only what is stuck', 'only what is stuck', 'only what is stuck'])
    expect(heldIn(said)).toEqual([])
    // "Stop run 6" became "Stop run 7" under the pointer: that isn't the run that was aimed at.
    await pointAt(page, button(page, 'Stop run 6'))
    await counts(page)
    await page.clock.runFor(700)
    await press(page)
    await expect(pressed(page)).toHaveCount(3)
    expect(heldIn(said)).toEqual(['came up: Stop run 7'])
  })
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

test('Begin anew resets the tick, words, note, count and link', async ({ page }) => {
  await openGallery(page, { only: 'press' })
  const tick = page.getByRole('checkbox', { name: 'A box to tick' })
  const words = page.getByRole('textbox', { name: 'Words', exact: true })
  const note = page.getByRole('textbox', { name: 'A note' })
  await tick.press('Space')
  await expect(tick).toBeChecked()
  await words.fill('Changed')
  await button(page, 'Open a note').press('Enter')
  await note.fill('A new note')
  await note.press('Escape')
  await expect(note).toBeHidden()
  await page.evaluate(() => {
    window.dispatchEvent(new Event('gallery-agent-counts'))
    window.dispatchEvent(new Event('gallery-agent-leads'))
  })
  await expect(page.getByRole('link', { name: 'Waiting on you 4' })).toHaveAttribute('href', '#elsewhere')
  await button(page, 'Begin anew').press('Enter')
  await expect(tick).not.toBeChecked()
  await expect(words).toHaveValue('Two words')
  await expect(page.getByRole('link', { name: 'Waiting on you 3' })).toHaveAttribute('href', '#waiting')
  await button(page, 'Open a note').press('Enter')
  await expect(note).toHaveValue('')
})

test('the redrawn lines take Space and Enter as buttons', async ({ page }) => {
  await openGallery(page, { only: 'press' })
  const lines = page.getByRole('list', { name: 'Lines that are drawn anew' }).getByRole('button')
  await expect(lines).toHaveCount(3)
  await lines.first().press('Space')
  await lines.nth(1).press('Enter')
  await expect(pressed(page)).toHaveText(['took one', 'took two'])
})
