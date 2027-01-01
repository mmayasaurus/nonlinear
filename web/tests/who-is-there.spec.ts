import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes, pointAt, sayHeld, twice, twoPalettes } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff, expectWellMade } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// "Who is there" and what belongs to it, with made-up agents and no server: `gallery.html?only=there`.
// The clock of the page says 2:55 PM on a Tuesday, as in the drawings.

const NOW = new Date(2026, 11, 29, 14, 55, 30)
const at = (hour: number, minute = 0, day = 29) => new Date(2026, 11, day, hour, minute).getTime()

async function open(page: Page, hash = 'who', look: Record<string, string> = {}, now = NOW): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  await page.clock.install({ time: now })
  const query = new URLSearchParams({ only: 'there', mode: 'light', ...look })
  await page.goto('about:blank')
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}#${hash}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const enter = async (page: Page, name: string | RegExp) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
const dialog = (page: Page) => page.locator('.dialog-frame').getByRole('dialog')
const row = (page: Page, id: number) => page.locator(`.crew-row[data-agent="${String(id)}"]`)
const line = (page: Page, id: number) => row(page, id).locator('.crew-line')
const heads = (page: Page) => page.locator('.there-list h2')
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const radio = (page: Page, name: string | RegExp) => page.getByRole('radio', { name })
/** Presses a line of several, which is as big as the whole line. */
const pick = (page: Page, name: string) => page.locator('.choice-line').filter({ hasText: name }).click()
/** Something that somebody else does meanwhile. */
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
/** After something went by itself, keys rest for 0.4 seconds. */
const rested = (page: Page) => page.clock.runFor(500)
/** Opens "Undo changes since…" of agent-a, and waits until the list has come and somebody has seen it. */
const takeBack = async (page: Page) => {
  await choose(page, 1, 'Undo changes since…')
  await expect(dialog(page)).toContainText('Will undo, 5')
  await rested(page)
}
const choose = async (page: Page, id: number, name: string) => {
  await row(page, id).getByRole('button', { name: /^More about/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeVisible()
}

/** The page behind a window is free so many milliseconds after it has closed. */
async function freeLater(page: Page, late: number) {
  // So it is on a slow computer: React Aria gives the focus back in the next picture, and frees the
  // page in an effect that can come after it.
  await page.addInitScript((late) => {
    const real = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'inert')
    Object.defineProperty(HTMLElement.prototype, 'inert', {
      configurable: true,
      get(this: HTMLElement) { return real?.get?.call(this) as boolean },
      set(this: HTMLElement, now: boolean) {
        if (now) real?.set?.call(this, true)
        else setTimeout(() => { real?.set?.call(this, false) }, late)
      },
    })
  }, late)
}

/** All that holds for every screen. Of a window that is open only that counts. */
async function wellMade(page: Page) {
  if (await dialog(page).count() === 0) return expectWellMade(page)
  await expectNoBarriers(page, '.dialog-frame')
  await expectNothingCutOff(page, '.dialog-frame')
  await expectBigEnough(page, '.dialog')
}

/** Every state, and what brings it up. */
const states: [name: string, hash: string, look: Record<string, string>, does?: (page: Page) => Promise<void>][] = [
  ['who is there', 'who', { nearly: '1', paused: '1', free: '1', retired: '1', paid: '1' }],
  ['the work of one beside it', 'who/1', { paused: '1' }],
  ['everything is stopped', 'who', { stopped: '1' }],
  ['nobody in the crew', 'who', { empty: '1' }],
  ['talk between agents', 'talk', {}, (page) => button(page, /^More options/).click()],
  ['the bar on a board', 'board', { paused: '1' }],
  ['pausing', 'who', {}, async (page) => {
    await button(page, 'Pause new work…').click()
    await radio(page, 'A project').click()
    await pick(page, 'Until a specific time')
    await page.getByRole('textbox', { name: 'Time' }).fill('later')
  }],
  ['stopping', 'who', {}, (page) => button(page, 'Stop everything').click()],
  ['taking back', 'who', {}, async (page) => {
    await choose(page, 1, 'Undo changes since…')
    await expect(dialog(page)).toContainText('Will undo, 5')
  }],
]
const looked = process.env['PALETTES'] === 'all' ? palettes : twoPalettes
for (const [name, hash, look, does] of states) {
  test(`${name}: it can be read in light and dark, and nothing complains`, async ({ page }) => {
    test.slow() // axe looks several times
    for (const { theme, mode } of looked) {
      await test.step(`${theme}, ${mode}`, async () => {
        const said = await open(page, hash, { theme, mode, ...look })
        await does?.(page)
        await rested(page)
        await wellMade(page)
        expect(said.filter((one) => !one.includes('stylesheet'))).toEqual([])
      })
    }
  })

  test(`${name}: nothing is cut off in the smallest window, with the widest font and the longest names`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, hash, { ...look, font: 'lexend', long: '1' })
    await does?.(page)
    await rested(page)
    await wellMade(page)
  })
}

test('each group has its title and what is so for all in it, and each agent says when it is back', async ({ page }) => {
  await open(page, 'who', { free: '1' })
  await expect(heads(page)).toHaveText(['On shift, 6', 'Resting, 1', 'Plan exhausted, 1', 'Free, 1'])
  await expect(page.locator('.there-head').nth(1)).toContainText('Its 5 hours are used up. It keeps its issue and comes back by itself.')
  await expect(line(page, 9)).toContainText('Leads the move from the old tracker')
  await expect(line(page, 5)).toContainText('Checking TST-28')
  await expect(line(page, 6)).toContainText(/Has TST-33, half done.*Back at 4:10 PM/)
  await expect(line(page, 7)).toContainText(/Had TST-34.*Friday, 7:00 PM/)
  await expect(line(page, 8)).toContainText('Can take something')
  await row(page, 7).getByRole('button', { name: /^Give it to/ }).click()
  await expect(page.getByText('This would open who gets TST-34')).toBeVisible()
})

test('the per-agent menu button keeps its full hit area without hover and opens on click', async ({ page }) => {
  await open(page)
  const more = row(page, 1).getByRole('button', { name: 'More about agent-a' })
  const box = await more.boundingBox()
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(24)
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(24)
  await page.clock.runFor(1600)
  await more.click()
  await expect(page.getByRole('menu', { name: 'More about agent-a' })).toBeVisible()
})

test('an agent that goes to another group keeps the focus, and the next key is for that agent', async ({ page }) => {
  await open(page)
  await line(page, 1).focus()
  await meanwhile(page, 'agent-rests')
  await expect(heads(page)).toHaveText(['On shift, 5', 'Resting, 2', 'Plan exhausted, 1', 'Not on shift, 1'])
  await expect(line(page, 1)).toBeFocused()
  // The same for one above which others go away.
  await line(page, 6).focus()
  await meanwhile(page, 'agent-comes-back')
  await expect(heads(page).first()).toHaveText('On shift, 6')
  await expect(line(page, 6)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary', { name: 'What agent-f is working on' })).toBeVisible()
})

test('nobody takes the focus back from somebody who went somewhere else', async ({ page }) => {
  await open(page)
  await line(page, 1).focus()
  await button(page, 'Pause new work…').focus()
  await meanwhile(page, 'agent-rests')
  await expect(heads(page).first()).toHaveText('On shift, 5')
  await expect(button(page, 'Pause new work…')).toBeFocused()
})

test('when an agent leaves the crew, the next line has the focus, and a key that was on its way does nothing', async ({ page }) => {
  await open(page)
  await line(page, 1).focus()
  // Enter comes in the same moment in which the line goes.
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('gallery-do', { detail: 'agent-gone' }))
  })
  await expect(row(page, 1)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(row(page, 2)).toBeFocused()
  await expect(page.getByRole('complementary')).toHaveCount(0)
})

test('the strip of an agent closes, and its line has the focus', async ({ page }) => {
  await open(page, 'who/2')
  const strip = page.getByRole('complementary', { name: 'What agent-b is working on' })
  await strip.getByRole('button', { name: /^Close/ }).focus()
  await page.keyboard.press('Enter')
  await expect(strip).toHaveCount(0)
  await expect(line(page, 2)).toBeFocused()
})

test.describe('pausing', () => {
  test('by keyboard: a project until this evening, and it stands above the crew', async ({ page }) => {
    await open(page)
    await enter(page, 'Pause new work…')
    await expect(button(page, 'Pause until 6:00 PM')).toBeVisible()
    await expect(dialog(page)).toContainText('No agent can claim new issues. Agents keep working on claimed issues and still receive messages.')
    await radio(page, 'A project').focus()
    await page.keyboard.press('Space')
    // Which one isn't said yet.
    await expect(button(page, 'Pause until 6:00 PM')).toBeDisabled()
    await page.getByRole('button', { name: /Which project/ }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: 'Claims and status' }).focus()
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toContainText('Agents can’t claim new issues here.')
    await enter(page, 'Pause until 6:00 PM')
    await expect(dialog(page)).toHaveCount(0)
    await expect(sent(page).last()).toHaveText(JSON.stringify({ pause: { project: 1 }, until: at(18) }))
    await expect(page.getByRole('region', { name: 'Paused' })).toContainText(/Claims and status.*You paused it at 2:55 PM.*Until 6:00 PM/)
    await expect(button(page, 'Pause new work…')).toBeFocused()
  })

  test('each length says its end, and the button says the same', async ({ page }) => {
    await open(page)
    await button(page, 'Pause new work…').click()
    for (const [name, says] of [['For 1 hour', 'Pause until 3:55 PM'], ['Until tomorrow morning', 'Pause until tomorrow at 9:00 AM'], ['Until I resume new work', 'Pause']] as const) {
      await pick(page, name)
      await expect(dialog(page).getByRole('button').last()).toHaveText(says)
    }
    await button(page, 'Pause').click()
    await expect(sent(page).last()).toHaveText(JSON.stringify({ pause: 'all', until: null }))
    // Whoever has nothing takes nothing now, and whoever has an issue works on.
    await expect(line(page, 8)).toContainText('Paused, takes nothing new')
    await expect(line(page, 1)).toContainText('Working on TST-14')
  })

  test('a time of one’s own: only one that is still to come', async ({ page }) => {
    await open(page)
    await button(page, 'Pause new work…').click()
    await pick(page, 'Until a specific time')
    const time = page.getByRole('textbox', { name: 'Time' })
    await expect(time).toBeFocused()
    await expect(button(page, 'Pause')).toBeDisabled()
    for (const [text, says] of [['six', 'Enter a valid time. Try “6:30 PM” or “18:30”.'], ['1 pm', 'That is over already. Choose a later time.']] as const) {
      await time.fill(text)
      await expect(dialog(page)).toContainText(says)
      await expect(button(page, 'Pause')).toBeDisabled()
    }
    // In the middle of a time nobody is told that it is wrong.
    await time.fill('6')
    await expect(dialog(page)).toContainText('Such as 6:30 PM, or 18:30.')
    await expect(dialog(page)).not.toContainText('Enter a valid time. Try “6:30 PM” or “18:30”.')
    await expect(button(page, 'Pause')).toBeDisabled()
    await time.fill('19:30')
    await expect(button(page, 'Pause until 7:30 PM')).toBeEnabled()
    await button(page, /change the day/).click()
    await page.getByRole('menuitemradio', { name: 'Tomorrow' }).click()
    await expect(button(page, 'Pause until tomorrow at 7:30 PM')).toBeEnabled()
    await expect(time).toHaveValue('19:30')
    await button(page, 'Pause until tomorrow at 7:30 PM').click()
    await expect(sent(page).last()).toHaveText(JSON.stringify({ pause: 'all', until: at(19, 30, 30) }))
  })

  test('when the evening comes while it is open, that line goes and the morning is chosen', async ({ page }) => {
    await open(page, 'who', {}, new Date(2026, 11, 29, 17, 59, 30))
    await button(page, 'Pause new work…').click()
    await expect(button(page, 'Pause until 6:00 PM')).toBeVisible()
    await page.clock.runFor(60_000)
    await expect(radio(page, 'Until this evening')).toHaveCount(0)
    await expect(button(page, 'Pause until tomorrow at 9:00 AM')).toBeVisible()
  })

  test('from the menu of an agent it is about that one, and the focus goes back there', async ({ page }) => {
    await open(page)
    await choose(page, 1, 'Pause new work…')
    await expect(radio(page, 'One agent')).toBeChecked()
    await expect(dialog(page)).toContainText('agent-a can’t claim new issues.')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(row(page, 1).getByRole('button', { name: /^More about/ })).toBeFocused()
  })

  test('two quick presses pause once, a no stays in the window, and Esc doesn’t lose what is on its way', async ({ page }) => {
    await open(page)
    await button(page, 'Pause new work…').click()
    await meanwhile(page, 'holds')
    await button(page, 'Pause until 6:00 PM').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeVisible()
    await expect(sent(page)).toHaveCount(1)
    await meanwhile(page, 'fails')
    await meanwhile(page, 'answers')
    await expect(dialog(page).getByRole('alert')).toHaveText('Nonlinear isn’t running. Try again in a moment.')
    await expect(button(page, 'Pause until 6:00 PM')).toBeFocused()
    await meanwhile(page, 'works')
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    await expect(sent(page)).toHaveCount(2)
  })

  test('“Resume” takes its line away, and the next line has the focus', async ({ page }) => {
    await open(page, 'who', { paused: '1' })
    const paused = page.getByRole('region', { name: 'Paused' })
    await enter(page, 'Resume new work for Claims and status')
    await expect(paused.getByRole('listitem')).toHaveCount(1)
    await expect(paused.getByRole('listitem')).toBeFocused()
    await expect(paused).toContainText(/Paused, 1.*agent-h.*You paused it yesterday.*Until you resume new work/)
    await enter(page, 'Resume new work for agent-h')
    await expect(paused).toHaveCount(0)
    await expect(page.locator('main')).toBeFocused()
    await expect(line(page, 8)).toContainText('Nothing to do')
  })

  test('a no to “Resume” stands at its own line', async ({ page }) => {
    await open(page, 'who', { paused: '1', fails: '1' })
    await enter(page, 'Resume new work for agent-h')
    const its = page.getByRole('region', { name: 'Paused' }).getByRole('listitem')
    await expect(its.nth(1).getByRole('alert')).toBeVisible()
    await expect(its.nth(0).getByRole('alert')).toHaveCount(0)
  })

  test('a pause that is over goes by itself', async ({ page }) => {
    await open(page, 'who', { paused: '1' }, new Date(2026, 11, 29, 17, 59, 30))
    await expect(page.getByRole('region', { name: 'Paused' }).getByRole('listitem')).toHaveCount(2)
    await page.clock.runFor(60_000)
    await expect(page.getByRole('region', { name: 'Paused' }).getByRole('listitem')).toHaveCount(1)
  })

  test('the focus comes back also if the page behind the window is free only a moment later', async ({ page }) => {
    await freeLater(page, 100)
    await open(page, 'board', { paused: '1' })
    await enter(page, 'Change duration…')
    await pick(page, 'For 1 hour')
    await enter(page, 'Pause until 3:55 PM')
    await expect(dialog(page)).toHaveCount(0)
    await expect(button(page, 'Change duration…')).toBeFocused()
  })

  test('if what has to get the focus back is gone by then, the page has it', async ({ page }) => {
    await freeLater(page, 1500)
    await open(page, 'board', { paused: '1' })
    await enter(page, 'Change duration…')
    await button(page, 'Cancel').focus()
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    // The bar goes with its button, before the page is free.
    await meanwhile(page, 'pause-ends')
    await expect(button(page, 'Change duration…')).toHaveCount(0)
    await expect(page.locator('main')).toBeFocused()
  })

  test('a key that was meant for this evening never pauses until tomorrow', async ({ page }) => {
    await open(page, 'who', {}, new Date(2026, 11, 29, 17, 59, 30))
    await button(page, 'Pause new work…').click()
    const until = dialog(page).getByRole('button', { name: /^Pause until/ })
    await expect(until).toHaveText('Pause until 6:00 PM')
    await until.focus()
    // The evening comes while the key is down.
    await page.keyboard.down('Enter')
    await page.clock.runFor(31_000)
    await expect(until).toHaveText('Pause until tomorrow at 9:00 AM')
    await page.keyboard.up('Enter')
    await expect(sent(page)).toHaveCount(0)
    await rested(page)
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText([JSON.stringify({ pause: 'all', until: at(9, 0, 30) })])
  })

  test('the second half of a double press sends nothing again after a quick no', async ({ page }) => {
    await open(page, 'who', { fails: '1' })
    await button(page, 'Pause new work…').click()
    await page.clock.runFor(1600)
    const until = dialog(page).getByRole('button', { name: /^Pause until/ })
    const spot = await until.boundingBox()
    await page.mouse.move((spot?.x ?? 0) + 20, (spot?.y ?? 0) + 10)
    await page.mouse.down({ clickCount: 1 })
    await page.mouse.up({ clickCount: 1 })
    await expect(dialog(page).getByRole('alert')).toBeVisible()
    await page.mouse.down({ clickCount: 2 })
    await page.mouse.up({ clickCount: 2 })
    await expect(sent(page)).toHaveCount(1)
  })

  test('the bar on a board says until when, and what comes later is read out', async ({ page }) => {
    await open(page, 'board')
    const bar = page.locator('.paused-bar').getByRole('status')
    await expect(bar).toBeAttached()
    await expect(bar).toBeEmpty()
    await open(page, 'board', { paused: '1' })
    await expect(bar).toHaveText('Paused until 6:00 PM. New claims are paused here. Work on claimed issues continues.')
    await enter(page, 'Change duration…')
    // It is about this project, and nothing else can be chosen.
    await expect(dialog(page)).toContainText('Claims and status')
    await expect(radio(page, 'A team')).toHaveCount(0)
    await pick(page, 'For 1 hour')
    await enter(page, 'Pause until 3:55 PM')
    await expect(bar).toContainText('Paused until 3:55 PM.')
    await expect(button(page, 'Change duration…')).toBeFocused()
    await enter(page, 'Resume')
    await expect(bar).toBeEmpty()
    await expect(page.locator('main')).toBeFocused()
  })
})

test('a plan that is nearly used up: who has what, who could take over, and nothing moves by itself', async ({ page }) => {
  await open(page, 'who', { nearly: '1', free: '1' })
  const card = page.getByRole('region', { name: 'Codex is nearly used up' })
  await expect(card).toContainText('At this speed it runs out today around 5 PM. It is full again on January 9.')
  await expect(card).toContainText('91% used')
  await expect(card).toContainText('If Codex runs out first, the issue waits until January 9.')
  await expect(card).toContainText('Is free, and Claude, account 2 has room: 33% used.')
  await card.getByRole('button', { name: 'Give TST-21 to agent-h…' }).click()
  await expect(page.getByText('This would ask before TST-21 goes to somebody else')).toBeVisible()
  await expect(sent(page)).toHaveCount(0)
  await enter(page, 'Leave it with agent-c')
  await expect(card).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Crew' })).toBeFocused()
})

test.describe('taking back', () => {
  const since = at(13, 55)
  const back = (page: Page) => sent(page).filter({ hasText: 'take_back' })

  test('it shows what goes back, what somebody changed since, and what stays, and does nothing before the press', async ({ page }) => {
    await open(page)
    await takeBack(page)
    const says = dialog(page)
    await expect(says).toContainText('Will undo, 5')
    await expect(says.locator('.take-back-goes li').nth(2)).toContainText(/TST-35.*Due date.*December 23.*December 28/)
    await expect(says).toContainText('agent-a set it to High. You set it to Medium at 2:50 PM.')
    await expect(says).toContainText(/Will keep, 3 Others went on from there/)
    await expect(says).toContainText('Proof added for 2 requirements under “Done means”')
    await expect(says).toContainText('Nothing has changed yet. Afterward, one Undo restores all these changes.')
    await expect(back(page)).toHaveCount(0)
    await enter(page, 'Undo 5 changes')
    await expect(says).toHaveCount(0)
    await expect(back(page)).toHaveText([JSON.stringify({ take_back: [501, 502, 503, 504, 505], since })])
    await expect(row(page, 1).getByRole('button', { name: /^More about/ })).toBeFocused()
  })

  test('what somebody has changed since goes back only if one says so, and is counted then', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await expect(radio(page, 'Keep Medium')).toBeChecked()
    await radio(page, 'Restore Urgent').focus()
    await page.keyboard.press('Space')
    await rested(page)
    await enter(page, 'Undo 6 changes')
    await expect(back(page)).toHaveText([JSON.stringify({ take_back: [501, 502, 503, 504, 505, 490], since })])
  })

  test('if the list changes while a key is down, that yes doesn’t count', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await button(page, 'Undo 5 changes').focus()
    await page.keyboard.down('Enter')
    await meanwhile(page, 'changes-more')
    await expect(button(page, 'Undo 4 changes')).toBeFocused()
    await page.keyboard.up('Enter')
    await rested(page)
    await expect(back(page)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(back(page)).toHaveText([JSON.stringify({ take_back: [502, 503, 504, 505], since })])
  })

  test('another time: it looks again, and nothing can be taken back meanwhile', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await expect(button(page, 'Undo 5 changes')).toBeEnabled()
    await meanwhile(page, 'holds')
    await page.getByRole('button', { name: /Since when/ }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: /3 hours ago/ }).focus()
    await page.keyboard.press('Enter')
    await expect(sent(page).last()).toHaveText(JSON.stringify({ look: 'agent-a', since: at(11, 55) }))
    await expect(dialog(page).getByRole('status')).toHaveText('Loading changes by agent-a…')
    await expect(button(page, 'Undo changes')).toBeDisabled()
    await meanwhile(page, 'answers')
    await expect(button(page, 'Undo 5 changes')).toBeEnabled()
    // A press rests for 1.5 seconds after the list has changed.
    await page.clock.runFor(1600)
    // A time of one's own, which can't be one that is still to come.
    await page.getByRole('button', { name: /Since when/ }).click()
    await page.getByRole('option', { name: 'Another time…' }).click()
    const time = page.getByRole('textbox', { name: 'Time' })
    await time.fill('5 pm')
    await expect(dialog(page)).toContainText('That is still to come.')
    await time.fill('10:20 am')
    await button(page, 'Show changes').click()
    await expect(sent(page).last()).toHaveText(JSON.stringify({ look: 'agent-a', since: at(10, 20) }))
    await expect(page.getByRole('button', { name: /Since when/ })).toContainText('Today, 10:20 AM')
  })

  test('a time that can be both halves of the day is asked about, and the keyboard stays with it', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await page.getByRole('button', { name: /Since when/ }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: 'Another time…' }).focus()
    await page.keyboard.press('Enter')
    const time = page.getByRole('textbox', { name: 'Time' })
    await time.fill('2:00')
    await expect(dialog(page)).toContainText('Such as 6:30 PM, or 18:30.')
    await expect(button(page, 'Show changes')).toBeDisabled()
    await time.fill('2:00 pm')
    await button(page, 'Show changes').focus()
    await page.keyboard.press('Enter')
    await expect(sent(page).last()).toHaveText(JSON.stringify({ look: 'agent-a', since: at(14) }))
    await expect(page.getByRole('button', { name: /Since when/ })).toBeFocused()
  })

  test('nothing was changed, and Nonlinear can’t look', async ({ page }) => {
    await open(page, 'who', { quiet: '1' })
    await choose(page, 1, 'Undo changes since…')
    await expect(dialog(page).getByRole('status')).toHaveText('agent-a hasn’t made any changes since then.')
    await expect(button(page, 'Undo changes')).toBeDisabled()
    await open(page, 'who', { fails: '1' })
    await choose(page, 1, 'Undo changes since…')
    await expect(dialog(page).getByRole('alert')).toHaveText('Nonlinear isn’t running. Try again in a moment.')
    await meanwhile(page, 'works')
    await enter(page, 'Check again')
    await expect(button(page, 'Undo 5 changes')).toBeEnabled()
    await expect(page.locator('.take-back')).toBeFocused()
  })

  test('since when: the button says the day that was chosen, and nothing looks while Nonlinear is away', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await page.clock.runFor(1600)
    await page.getByRole('button', { name: /Since when/ }).click()
    await page.getByRole('option', { name: 'Another time…' }).click()
    await button(page, /change the day/).click()
    await page.keyboard.type('December 28, 2026')
    await page.keyboard.press('Enter')
    await page.getByRole('textbox', { name: 'Time' }).fill('10:20 am')
    await expect(button(page, 'Yesterday, change the day')).toBeVisible()
    await rested(page)
    await enter(page, 'Show changes')
    await expect(sent(page).last()).toHaveText(JSON.stringify({ look: 'agent-a', since: at(10, 20, 28) }))
    await expect(page.getByRole('button', { name: /Since when/ })).toContainText('Yesterday, 10:20 AM')
    await expect(button(page, 'Undo 5 changes')).toBeEnabled()
    await page.clock.runFor(1600)
    await page.getByRole('button', { name: /Since when/ }).click()
    await page.getByRole('option', { name: 'Another time…' }).click()
    await page.getByRole('textbox', { name: 'Time' }).fill('9 am')
    const looked = await sent(page).count()
    await meanwhile(page, 'away')
    await enter(page, 'Show changes')
    await expect(page.getByRole('textbox', { name: 'Time' })).toHaveValue('9 am')
    await expect(sent(page)).toHaveCount(looked)
    await expect(dialog(page)).toContainText('Will undo, 5')
  })

  test('two quick presses take back once, also after a quick no', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await meanwhile(page, 'fails')
    await page.clock.runFor(1600)
    const spot = await button(page, 'Undo 5 changes').boundingBox()
    await page.mouse.move((spot?.x ?? 0) + 20, (spot?.y ?? 0) + 10)
    await page.mouse.down({ clickCount: 1 })
    await page.mouse.up({ clickCount: 1 })
    await expect(dialog(page).getByRole('alert')).toBeVisible()
    await page.mouse.down({ clickCount: 2 })
    await page.mouse.up({ clickCount: 2 })
    await expect(back(page)).toHaveCount(1)
  })

  test('a no stays in the window', async ({ page }) => {
    await open(page)
    await takeBack(page)
    await meanwhile(page, 'fails')
    await enter(page, 'Undo 5 changes')
    await expect(dialog(page).getByRole('alert')).toBeVisible()
    await expect(button(page, 'Undo 5 changes')).toBeFocused()
  })

  test('a delayed rollback preview neither restores removed changes nor overwrites a newer time', async ({ page }) => {
    // Removing a change while the preview request is in flight shows the latest list once it arrives.
    await open(page)
    await meanwhile(page, 'holds')
    await choose(page, 1, 'Undo changes since…')
    await expect(dialog(page).getByRole('status')).toHaveText('Loading changes by agent-a…')
    await page.clock.runFor(100)
    await meanwhile(page, 'changes-more')
    await meanwhile(page, 'answers')
    await expect(dialog(page)).toContainText('Will undo, 4')
    await expect(button(page, 'Undo 4 changes')).toBeEnabled()

    // An older preview response finishing while a newer time is still loading is discarded.
    await open(page, 'who', { slow: '1500' })
    await meanwhile(page, 'holds')
    await choose(page, 1, 'Undo changes since…')
    await expect(sent(page)).toHaveCount(1)
    await page.clock.runFor(1600)
    await page.getByRole('button', { name: /Since when/ }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('option', { name: /3 hours ago/ }).focus()
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveCount(2)
    await meanwhile(page, 'answers')
    await page.clock.runFor(200)
    await expect(dialog(page).getByRole('status')).toHaveText('Loading changes by agent-a…')
    await expect(button(page, 'Undo changes')).toBeDisabled()
    await page.clock.runFor(1500)
    await expect(button(page, 'Undo 5 changes')).toBeEnabled()
  })
})

test.describe('stopping everything', () => {
  test('it says who stops and who can only be asked, and then what became of each', async ({ page }) => {
    await open(page)
    await enter(page, 'Stop everything')
    const says = dialog(page)
    await expect(says).toContainText('3 agents stop')
    await expect(says).toContainText('They run in the Claude app. Nonlinear tells them at their next step. To be sure, close them there.')
    await expect(says).toContainText('Agents keep their claims.')
    await expect(sent(page)).toHaveCount(0)
    await enter(page, 'Stop everything now')
    await expect(says).toHaveCount(0)
    await expect(sent(page)).toHaveText([JSON.stringify({ stop: 'now' })])
    await expect(page.locator('.stopped-bar').getByRole('status')).toContainText('You stopped everything at 2:55 PM.')
    await expect(heads(page)).toHaveText(['Stopped, 3', 'Asked to stop, 3', 'Weren’t working, 3'])
    await expect(line(page, 2)).toContainText(/Stop request pending.*In the Claude app.*Close it there/)
    // What opened the window is gone, so the page has the focus.
    await expect(button(page, 'Stop everything')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
  })

  test('the other way lets each finish its step', async ({ page }) => {
    await open(page)
    await button(page, 'Stop everything').click()
    await enter(page, 'Let agents finish this step')
    await expect(sent(page)).toHaveText([JSON.stringify({ stop: 'after_step' })])
  })

  test('one starts again, and keeps the focus; all go on', async ({ page }) => {
    await open(page, 'who', { stopped: '1' })
    await enter(page, 'Start again: agent-c')
    await expect(sent(page).last()).toHaveText(JSON.stringify({ start: 'agent-c' }))
    await expect(button(page, 'Start again: agent-c')).toHaveCount(0)
    await expect(row(page, 3)).toBeFocused()
    await enter(page, 'Resume work…')
    await expect(heads(page).first()).toHaveText('On shift, 6')
    await expect(page.locator('.stopped-bar').getByRole('status')).toBeEmpty()
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
  })
})

test('the second half of a double press never sends a second time, nor presses what comes up', async ({ page }) => {
  /** Two presses of a mouse, a tenth of a second apart. */
  const double = async (name: string) => {
    await pointAt(page, button(page, name))
    await twice(page, 100)
  }
  await open(page)
  await button(page, 'Pause new work…').click()
  await expect(button(page, 'Pause until 6:00 PM')).toBeEnabled()
  await double('Pause until 6:00 PM')
  await expect(dialog(page)).toHaveCount(0)
  await expect(sent(page)).toHaveCount(1)
  await takeBack(page)
  await page.clock.runFor(1600)
  await double('Undo 5 changes')
  await expect(dialog(page)).toHaveCount(0)
  await expect(sent(page).filter({ hasText: 'take_back' })).toHaveCount(1)
  await button(page, 'Stop everything').click()
  await expect(button(page, 'Stop everything now')).toBeEnabled()
  await double('Stop everything now')
  await expect(dialog(page)).toHaveCount(0)
  await expect(sent(page).filter({ hasText: 'stop' })).toHaveCount(1)
  await expect(page.locator('.stopped-bar').getByRole('status')).toContainText('You stopped everything')
})

test.describe('talk between agents', () => {
  test('“More options” shows a press that was held back as it shows the focus: inside of its line', async ({ page }) => {
    await open(page, 'talk')
    const ring = () => button(page, /^More options/).evaluate((one) => {
      const { outlineWidth, outlineStyle, outlineOffset } = getComputedStyle(one)
      return [outlineWidth, outlineStyle, outlineOffset]
    })
    await button(page, /^More options/).evaluate((one) => { one.setAttribute('data-press-held', '') })
    expect(await ring()).toEqual(['2px', 'solid', '-2px'])
  })

  test('a number of one’s own waits while Nonlinear is away', async ({ page }) => {
    await open(page, 'talk')
    await button(page, /More options/).click()
    await page.getByRole('button', { name: /How often in an hour|an hour/ }).first().click()
    await page.getByRole('option', { name: 'Another number…' }).click()
    const number = page.getByRole('textbox')
    await number.fill('7')
    await meanwhile(page, 'away')
    await number.press('Enter')
    await expect(sent(page)).toHaveCount(0)
    await expect(number).toHaveValue('7')
  })

  test('a step is chosen by keyboard, and its numbers come with it', async ({ page }) => {
    await open(page)
    await expect(page.getByRole('region', { name: 'Agent conversations' })).toContainText('A little · It uses their plans')
    await page.getByRole('link', { name: /^Change…/ }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Agent conversations')
    await expect(radio(page, /^A little/)).toBeChecked()
    await radio(page, /^A little/).focus()
    await page.keyboard.press('ArrowDown')
    await expect(sent(page)).toHaveText([JSON.stringify({ talk: 'more' })])
    await expect(radio(page, /^More/)).toBeChecked()
    await expect(radio(page, /^More/)).toBeFocused()
    await page.getByRole('link', { name: 'Who is there' }).last().click()
    await expect(page.getByRole('region', { name: 'Agent conversations' })).toContainText('More · It uses their plans')
  })

  test('each number can be one’s own, or have no limit, and the step says it', async ({ page }) => {
    await open(page, 'talk')
    await enter(page, /^More options/)
    await expect(button(page, /^More options/)).toBeFocused()
    const hears = page.getByRole('button', { name: /Hears from other agents at most/ })
    await expect(hears).toContainText('6 times an hour')
    await hears.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('option')).toHaveText(['3 times an hour', '6 times an hour', '20 times an hour', 'Another number…', 'No limit'])
    await page.getByRole('option', { name: 'Another number…' }).focus()
    await page.keyboard.press('Enter')
    const field = page.getByRole('textbox', { name: 'How many times an hour?' })
    await expect(field).toBeFocused()
    await field.fill('none')
    await expect(page.getByText('Type a whole number, from 1 on.')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveCount(0)
    await field.fill('8')
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText([JSON.stringify({ numbers: { an_hour: 8 } })])
    await expect(field).toHaveCount(0)
    await expect(hears).toBeFocused()
    await expect(hears).toContainText('8 times an hour')
    await expect(radio(page, /^A little/)).toHaveAccessibleName(/Up to 8 times an hour\./)
    await rested(page)
    await hears.click()
    await page.getByRole('option', { name: 'No limit' }).click()
    await expect(sent(page).last()).toHaveText(JSON.stringify({ numbers: { an_hour: null } }))
  })

  test('what was typed stays after “Cancel”', async ({ page }) => {
    await open(page, 'talk')
    await button(page, /^More options/).click()
    const ask = async () => {
      await page.getByRole('button', { name: /Longest message of an agent/ }).click()
      await page.getByRole('option', { name: 'Another number…' }).click()
    }
    await ask()
    await page.getByRole('textbox', { name: 'How many letters?' }).fill('3,500')
    await button(page, 'Cancel').click()
    await rested(page)
    await ask()
    await expect(page.getByRole('textbox', { name: 'How many letters?' })).toHaveValue('3,500')
    await button(page, 'Save').click()
    await expect(sent(page)).toHaveText([JSON.stringify({ numbers: { letters: 3500 } })])
  })

  test('a custom number stays until the save is confirmed, also after a refusal or newer typing', async ({ page }) => {
    await open(page, 'talk')
    await button(page, /^More options/).click()
    const hears = page.getByRole('button', { name: /Hears from other agents at most/ })
    const ask = async () => {
      await hears.click()
      await page.getByRole('option', { name: 'Another number…' }).click()
    }
    const number = page.getByRole('textbox', { name: 'How many times an hour?' })
    await ask()
    await number.fill('12')
    await meanwhile(page, 'fails')
    await number.press('Enter')
    await expect(page.getByRole('dialog', { name: 'How many times an hour?' }).getByRole('status').filter({ hasText: 'Not saved.' })).toContainText('What you wrote is still here.')
    await expect(number).toHaveValue('12')
    await expect(hears).toContainText('6 times an hour')
    await button(page, 'Cancel').click()
    await page.clock.runFor(1600)
    await ask()
    await expect(number).toHaveValue('12')

    // While a save is in flight, typing a new number keeps the newer value open after confirmation.
    await meanwhile(page, 'works')
    await meanwhile(page, 'holds')
    await number.press('Enter')
    await expect(sent(page)).toHaveCount(2)
    await expect(number).toHaveValue('12')
    await number.fill('125')
    await meanwhile(page, 'answers')
    await expect(hears).toContainText('12 times an hour')
    await expect(number).toHaveValue('125')
    await number.press('Enter')
    await expect(number).toHaveCount(0)
    await expect(hears).toContainText('125 times an hour')
    await page.clock.runFor(1600)
    await ask()
    await expect(number).toHaveValue('')
  })

  test('everybody at once is a switch, a no is said, and today says who was told how often', async ({ page }) => {
    await open(page, 'talk')
    const all = page.getByRole('switch', { name: 'Agents may write to everybody at once' })
    await expect(all).toHaveAccessibleDescription('Each broadcast uses every active agent’s plan.')
    await all.focus()
    await page.keyboard.press('Space')
    await expect(all).toBeChecked()
    await expect(page.locator('.agent-talk-today li')).toHaveCount(6)
    await expect(page.locator('.agent-talk-today li').nth(1)).toHaveText('agent-bTold once, read it')
    await meanwhile(page, 'fails')
    await pick(page, 'Off')
    await expect(page.locator('.agent-talk .refused')).toHaveText('Not changed. Nonlinear isn’t running. Try again in a moment.')
    await expect(radio(page, /^A little/)).toBeChecked()
    await open(page, 'talk', { quiet: '1' })
    await expect(page.getByText('No agents received message notifications today.')).toBeVisible()
  })

  test('another window changes it, and this one shows that', async ({ page }) => {
    await open(page, 'talk')
    await meanwhile(page, 'talk-changes')
    await expect(radio(page, /^More/)).toBeChecked()
    await expect(sent(page)).toHaveCount(0)
  })
})

test('while Nonlinear doesn’t answer, nothing is sent, and every button says why', async ({ page }) => {
  const AWAY = 'Unavailable while Nonlinear isn’t responding'
  await open(page, 'who', { away: '1', paused: '1', nearly: '1' })
  for (const name of ['Pause new work…', 'Stop everything', 'Resume new work for agent-h', 'Leave it with agent-c', 'Choose another agent…']) {
    await button(page, name).focus()
    await expect(button(page, name)).toHaveAccessibleDescription(AWAY)
    await page.keyboard.press('Enter')
  }
  await expect(dialog(page)).toHaveCount(0)
  await expect(sent(page)).toHaveCount(0)
  // A window that is open stays, and what was chosen in it too.
  await open(page)
  await button(page, 'Pause new work…').click()
  await pick(page, 'For 1 hour')
  await meanwhile(page, 'away')
  await expect(button(page, 'Pause until 3:55 PM')).toHaveAccessibleDescription(AWAY)
  await enter(page, 'Pause until 3:55 PM')
  await expect(sent(page)).toHaveCount(0)
  await enter(page, 'Cancel')
  await expect(dialog(page)).toHaveCount(0)
})
