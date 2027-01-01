import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, inLooks } from './gallery.ts'
import { expectFocusKept, expectKeysInIt, expectSent, openYours, others, sent, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE, viewport: { width: 960, height: 640 } })

const words = (page: Page) => page.getByRole('textbox', { name: 'Issue title' })
const does = (page: Page) => page.locator('.quick-does')
const option = (page: Page, name: string | RegExp) => page.getByRole('option', { name })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const closed = (page: Page) => page.getByText('The small window is closed.')
// A key on a button is drawn only: the button's own name says what it does.
const cap = (page: Page, key: string) => does(page).locator(`[data-cap="${key}"]`)

test.describe('the small window', () => {
  test('one can type at once, and Enter adds it where the last one went', async ({ page }) => {
    await openYours(page, 'quick')
    await expect(words(page)).toBeFocused()
    await expect(does(page)).toHaveText('Close⇧⌥⌘NToggle Quick Add')
    await expect(cap(page, 'Esc')).toBeVisible()
    await expect(button(page, 'Claims and status Project')).toBeVisible()
    await expectNoBarriers(page)
    await page.keyboard.type('A card jumps')
    // It closes by the clock. So that stands still until all of it was looked at.
    await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
    await expect(does(page)).toHaveText('Create issueCreate and open↓Select a matchSave draft')
    await expect(cap(page, 'Enter').first()).toBeVisible()
    await page.keyboard.press('Enter')
    await expectSent(page, ['create', 'A card jumps', false])
    await expect(page.getByRole('status').filter({ hasText: 'Created TST-44' })).toHaveText('Created TST-44A card jumps. Unassigned.')
    // The checker waits for a clock that goes. It gets a hundredth of a second at a time.
    const its = { isOver: false }
    const looked = expectNoBarriers(page).finally(() => { its.isOver = true })
    for (let i = 0; i < 150 && !its.isOver; i++) await page.clock.runFor(10)
    await looked
    await expect(page.getByText('Created TST-44')).toBeVisible()
    // For a moment only, and then somebody is back where they were.
    await page.clock.runFor(2_000)
    await expect(closed(page)).toBeVisible()
  })

  test('Esc closes the word that it is added, before the moment is over', async ({ page }) => {
    await openYours(page, 'quick', { words: 'A card jumps' })
    await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
    await page.keyboard.press('Enter')
    await expect(page.getByText('Created TST-44')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(closed(page)).toBeVisible()
  })

  test('⌘Enter adds and opens it, from a picker too, and nothing is added without a word', async ({ page }) => {
    await openYours(page, 'quick')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.type('   ')
    await page.keyboard.press('Enter')
    await expectSent(page)
    await page.keyboard.type('A card')
    await page.keyboard.press('Tab')
    await expect(does(page)).toContainText('Create and open')
    await expect(cap(page, '⌘')).toBeVisible()
    await expect(cap(page, 'Enter').first()).toBeHidden()
    await page.keyboard.press('Meta+Enter')
    await expectSent(page, ['create', '   A card', true])
  })

  test('an arrow goes to what was found, and Enter opens it', async ({ page }) => {
    await openYours(page, 'quick')
    await page.keyboard.type('tracker labels')
    await expect(page.getByRole('option')).toHaveCount(3)
    await expect(does(page)).toContainText('↓Select a match')
    await page.keyboard.press('ArrowDown')
    await expect(option(page, /TST-21/)).toHaveAttribute('aria-selected', 'true')
    await expect(does(page)).toHaveText('EnterOpen TST-21↑Back to draftSave draft')
    await expect(words(page)).toBeFocused()
    await expect(words(page)).toHaveAttribute('aria-activedescendant', /TST-21$/)
    await expectNoBarriers(page)
    await page.keyboard.press('ArrowDown')
    await expect(option(page, /TST-34/)).toHaveAttribute('aria-selected', 'true')
    await expect(does(page)).toHaveText('EnterOpen TST-34Save draft')
    // At the end it stays.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(option(page, /TST-32/)).toHaveAttribute('aria-selected', 'true')
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp')
    await expect(page.locator('[aria-selected=true]')).toHaveCount(0)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expectSent(page, ['open', 'TST-21'])
  })

  test('whoever types on after an arrow writes a new issue again', async ({ page }) => {
    await openYours(page, 'quick', { words: 'tracker' })
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('[aria-selected=true]')).toHaveCount(1)
    await page.keyboard.type(' is slow')
    await expect(page.locator('[aria-selected=true]')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expectSent(page, ['create', 'tracker is slow', false])
  })

  test('if the one that Enter would open is gone, Enter adds nothing', async ({ page }) => {
    await openYours(page, 'quick', { words: 'tracker' })
    await page.keyboard.press('ArrowDown')
    await expect(option(page, /TST-21/)).toHaveAttribute('aria-selected', 'true')
    await others(page, 'lose', 'TST-21')
    await expect(option(page, /TST-21/)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expectSent(page)
    await expect(words(page)).toBeFocused()
  })

  test('a press opens one, and the words keep the focus', async ({ page }) => {
    await openYours(page, 'quick', { words: 'tracker' })
    await option(page, /TST-34/).click()
    await expectSent(page, ['open', 'TST-34'])
    await expect(words(page)).toBeFocused()
  })

  test('what was picked goes along, and then one is back at the words', async ({ page }) => {
    await openYours(page, 'quick', { words: 'A card jumps' })
    await button(page, 'Claims and status Project').click()
    await page.getByRole('option', { name: 'First page' }).click()
    await expect(words(page)).toBeFocused()
    await page.mouse.move(5, 5)
    await button(page, 'Unassigned Owner').click()
    // Whoever doesn't work in that team isn't there.
    await expect(page.locator('.pop').getByRole('option')).toHaveText(['YYou', 'agent-b'])
    await page.locator('.pop').getByRole('option', { name: 'agent-b' }).click()
    await page.keyboard.press('Escape')
    // That closed the list, and not the window.
    await expect(words(page)).toBeFocused()
    await expect(button(page, 'First page Project')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'TST-44' })).toHaveText('Created TST-44A card jumps.')
  })

  test('Esc keeps the words for later', async ({ page }) => {
    await openYours(page, 'quick')
    await page.keyboard.type('A card jum')
    await page.keyboard.press('Escape')
    await expect(closed(page)).toBeVisible()
    await others(page, 'open')
    await expect(words(page)).toHaveValue('A card jum')
    await page.keyboard.type('ps')
    await expect(words(page)).toHaveValue('A card jumps')
  })

  test('while it is on its way nothing changes, and a no keeps the words', async ({ page }) => {
    await openYours(page, 'quick', { words: 'A card jumps', save: 'saving' })
    await page.keyboard.press('Meta+Enter')
    await expect(does(page)).toContainText('Creating issue…')
    await page.keyboard.type('!')
    await page.keyboard.press('Enter')
    await expect(words(page)).toHaveValue('A card jumps')
    await others(page, 'refuse', 'The disk of this Mac is full.')
    await expect(page.getByRole('alert')).toContainText('Unsaved changesThe disk of this Mac is full. Your text stays here.')
    await expect(words(page)).toBeFocused()
    await expectNoBarriers(page)
    await button(page, 'Try again').click()
    // The way it was meant the first time.
    await expectSent(page, ['create', 'A card jumps', true], ['create', 'A card jumps', true])
    await others(page, 'lands')
    await expect(page.getByText('Created TST-44')).toBeVisible()
    await expectFocusKept(page)
  })

  test('the words can be copied out of a window that can’t save them', async ({ page }) => {
    await page.addInitScript(() => {
      const kept: string[] = []
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => Promise.resolve(void kept.push(text)) } })
      Object.assign(window, { kept })
    })
    await openYours(page, 'quick', { words: 'A card jumps', save: 'refused' })
    await page.keyboard.press('Enter')
    await button(page, 'Copy draft').click()
    await expect(button(page, 'Copied')).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { kept: string[] }).kept)).toEqual(['A card jumps'])
  })

  for (const mode of inLooks(['light', 'dark'])) {
    test(`nothing is cut off with long words and a wide font, in the ${mode}`, async ({ page }) => {
      await page.setViewportSize({ width: 480, height: 640 })
      await openYours(page, 'quick', { words: `tracker ${'a long title '.repeat(12)}`, font: 'lexend', mode, theme: 'marigold' })
      await page.keyboard.press('ArrowDown')
      await expectNoBarriers(page)
      expect(await page.locator('.quick').evaluate((box) => box.scrollWidth - box.clientWidth)).toBeLessThanOrEqual(0)
    })
  }
})

test.describe('its keys', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Quick Add shortcut' })
  const box = (page: Page) => page.getByRole('group', { name: 'Shortcut keys' })
  const open = async (page: Page, more: Record<string, string> = {}) => {
    await openYours(page, 'keys', more)
    await button(page, 'Change…').click()
    await expect(box(page)).toBeFocused()
  }

  test('they are pressed, have to arrive once, and then they count', async ({ page }) => {
    await openYours(page, 'keys', { none: '1' })
    const line = page.getByRole('region', { name: 'Quick Add shortcut' })
    await expect(line).toContainText('None')
    await button(page, 'Change…').click()
    await expect(box(page)).toContainText('Press your shortcut')
    await page.keyboard.down('Shift')
    await page.keyboard.down('Alt')
    await expect(box(page).getByRole('img', { name: 'Shift, Option' })).toBeVisible()
    await page.keyboard.down('Meta')
    await page.keyboard.press('KeyN')
    for (const one of ['Meta', 'Alt', 'Shift']) await page.keyboard.up(one)
    await expect(box(page).getByRole('img', { name: 'Shift, Option, Command, N' })).toBeVisible()
    await expect(box(page)).toContainText('Test the shortcutPress the same keys again so Nonlinear can detect the shortcut.')
    await expectSent(page, ['try', '⇧⌥⌘N', 'KeyN'])
    await expectNoBarriers(page)
    await others(page, 'says', 'works')
    await expect(box(page)).toContainText('It worksUse this shortcut to open Quick Add over any app.')
    await expectNoBarriers(page)
    await button(page, 'Done').click()
    await expect(dialog(page)).toHaveCount(0)
    await expect(line).toContainText('⇧⌥⌘N')
  })

  test('after 15 seconds it says that they didn’t arrive, and each try has its own 15', async ({ page }) => {
    await open(page)
    await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
    await page.keyboard.press('Shift+Control+KeyJ')
    await expect(box(page)).toContainText('Test the shortcut')
    await page.clock.runFor(14_000)
    await expect(box(page)).toContainText('Test the shortcut')
    await page.clock.runFor(1_100)
    await expect(box(page)).toContainText('Shortcut not detectedNonlinear didn’t detect the shortcut within 15 seconds. Another app may be using it.')
    await button(page, 'Try again').press('Enter')
    await expect(box(page)).toContainText('Test the shortcut')
    await page.clock.runFor(14_000)
    await expect(box(page)).toContainText('Test the shortcut')
    await page.clock.runFor(1_100)
    await expect(box(page)).toContainText('Shortcut not detected')
    // The checker needs a clock that goes.
    await page.clock.resume()
    await expectNoBarriers(page)
    // They can arrive late, too.
    await others(page, 'says', 'works')
    await expect(box(page)).toContainText('It works')
    expect(await sent(page)).toEqual([['try', '⇧⌃J', 'KeyJ'], ['try', '⇧⌃J', 'KeyJ']])
  })

  for (const [press, says, text] of [
    ['Shift+KeyN', 'Include ⌘ or ⌃', 'Hold Command or Control with another key. Otherwise, you couldn’t type this letter.'],
    ['Meta+KeyK', 'Shortcut in use', 'Your Mac or another app already uses this shortcut.'],
    ['Control+Alt+KeyN', 'VoiceOver uses these keys', 'You can still use this shortcut if you never use VoiceOver.'],
  ] as const) {
    test(`it says at once: ${says}`, async ({ page }) => {
      await open(page)
      await page.keyboard.press(press)
      await expect(box(page)).toContainText(says)
      await expect(box(page)).toContainText(text)
      await expectSent(page)
      await expectNoBarriers(page)
      await button(page, 'Choose another shortcut…').click()
      await expect(box(page)).toContainText('Press your shortcut')
      await expect(box(page)).toBeFocused()
    })
  }

  test('VoiceOver’s can be used all the same, and its name is explained', async ({ page }) => {
    await open(page)
    await page.keyboard.press('Control+Alt+KeyN')
    await button(page, 'What is VoiceOver?').press('Enter')
    await expect(page.getByText(/your Mac’s screen reader for people who have trouble seeing the screen/)).toBeVisible()
    await expectKeysInIt(page)
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toBeVisible()
    await button(page, 'Use anyway').press('Enter')
    await expect(box(page)).toContainText('Test the shortcut')
    await expectSent(page, ['try', '⌃⌥N', 'KeyN'])
  })

  test('the Mac can say that they are taken, and others are chosen', async ({ page }) => {
    await open(page)
    await page.keyboard.press('Shift+Alt+Meta+KeyN')
    await expect(box(page)).toContainText('Test the shortcut')
    await others(page, 'says', 'taken')
    await expect(box(page)).toContainText('Shortcut in use')
    // Without a button, too: whoever is in the box presses others.
    await page.keyboard.press('Shift+Alt+Meta+KeyJ')
    await expect(box(page)).toContainText('Test the shortcut')
    await expectSent(page, ['try', '⇧⌥⌘N', 'KeyN'], ['try', '⇧⌥⌘J', 'KeyJ'])
  })

  test('an answer to the keys before isn’t taken for one to these', async ({ page }) => {
    await open(page, { save: 'saving' })
    await page.keyboard.press('Shift+Control+KeyJ')
    await others(page, 'says', 'taken')
    await expect(box(page)).toContainText('Shortcut in use')
    await page.keyboard.press('Shift+Control+KeyM')
    await expect(box(page).getByRole('img', { name: 'Shift, Control, M' })).toBeVisible()
    await expect(box(page)).toContainText('Test the shortcut')
    await others(page, 'says', 'works')
    await expect(box(page)).toContainText('It works')
  })

  test('if the first ones work while others were refused, Esc still leaves all as it was', async ({ page }) => {
    await open(page)
    await page.keyboard.press('Shift+Control+KeyJ')
    await expect(box(page)).toContainText('Test the shortcut')
    await button(page, 'Choose another shortcut…').press('Enter')
    await expect(box(page)).toBeFocused()
    await page.keyboard.press('Shift+KeyN')
    await expect(box(page)).toContainText('Include ⌘ or ⌃')
    await others(page, 'says', 'works')
    await expect(box(page)).toContainText('Include ⌘ or ⌃')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    expect((await sent(page)).map(([what]) => what)).toEqual(['try', 'cancel'])
    // And it begins anew.
    await button(page, 'Change…').press('Enter')
    await expect(box(page)).toContainText('Press your shortcut')
  })

  test('Esc and "Cancel" leave the keys as they were, and Tab gets out of the box', async ({ page }) => {
    await open(page)
    await page.keyboard.press('Shift+Control+KeyJ')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Quick Add shortcut' })).toContainText('⇧⌥⌘N')
    await expect(button(page, 'Change…')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(box(page)).toContainText('Press your shortcut')
    await page.keyboard.press('Tab')
    await expect(button(page, 'Cancel')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    expect((await sent(page)).map(([what]) => what)).toEqual(['try', 'cancel', 'cancel'])
  })

  test('"Turn off shortcut" removes the shortcut', async ({ page }) => {
    await open(page)
    await button(page, 'Turn off shortcut').click()
    await expect(dialog(page)).toHaveCount(0)
    const line = page.getByRole('region', { name: 'Quick Add shortcut' })
    await expect(line.locator('kbd')).toHaveCount(0)
    await expect(line).toContainText('None')
    await expectSent(page, ['off'])
  })

  test('"Turn off" on the page keeps the focus', async ({ page }) => {
    await openYours(page, 'keys')
    await button(page, 'Turn off').press('Enter')
    await expectSent(page, ['none'])
    await expect(button(page, 'Change…')).toBeFocused()
  })

  test('nothing is changed while the server is away', async ({ page }) => {
    await openYours(page, 'keys', { off: '1' })
    await expectNoBarriers(page)
    await button(page, 'Change…').click({ force: true })
    await expect(dialog(page)).toHaveCount(0)
  })
})

test('Enter twice on "Use anyway" doesn’t turn them off', async ({ page }) => {
  await openYours(page, 'keys')
  await button(page, 'Change…').press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  await page.keyboard.press('Control+Alt+KeyN')
  await button(page, 'Use anyway').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toContainText('Test the shortcut')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  await expectSent(page, ['try', '⌃⌥N', 'KeyN'])
})

test('"Try again" for the keys is sent once, and the focus is where they are pressed', async ({ page }) => {
  await openYours(page, 'keys', { save: 'saving' })
  await button(page, 'Change…').press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  const box = page.getByRole('group', { name: 'Shortcut keys' })
  await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
  await page.keyboard.press('Shift+Control+KeyJ')
  await others(page, 'says', 'waiting')
  // The page begins to wait once it has drawn that. Time that passes before doesn't count.
  await expect(async () => {
    await page.clock.runFor(15_100)
    await expect(box).toContainText('Shortcut not detected', { timeout: 500 })
  }).toPass({ timeout: 15_000 })
  await button(page, 'Try again').focus()
  await page.keyboard.press('Enter')
  // The Mac hasn’t answered yet. What it said the last time isn’t the answer to this one.
  await expect(button(page, 'Try again')).toHaveCount(0)
  await expect(box).toContainText('Test the shortcut')
  await expect(box).toBeFocused()
  await page.keyboard.press('Enter')
  await expectSent(page, ['try', '⇧⌃J', 'KeyJ'], ['try', '⇧⌃J', 'KeyJ'])
})

test('if the Mac never answers, it doesn’t say for ever that the keys are to be pressed', async ({ page }) => {
  await openYours(page, 'keys', { save: 'saving' })
  await button(page, 'Change…').press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  const box = page.getByRole('group', { name: 'Shortcut keys' })
  await page.clock.pauseAt(new Date('2026-12-16T15:00:00+01:00'))
  await page.keyboard.press('Shift+Control+KeyJ')
  await expect(box).toContainText('Test the shortcut')
  await page.clock.runFor(15_100)
  await expect(box).toContainText('Shortcut not detected')
})

test('when the keys arrive while a button has the focus, that isn’t lost', async ({ page }) => {
  await openYours(page, 'keys')
  await button(page, 'Change…').press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  await page.keyboard.press('Shift+Control+KeyJ')
  await button(page, 'Choose another shortcut…').focus()
  await others(page, 'says', 'works')
  await expect(button(page, 'Done')).toBeFocused()
})

test('the choice of keys begins anew also if something else closed it', async ({ page }) => {
  await openYours(page, 'keys')
  await button(page, 'Change…').press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  const box = page.getByRole('group', { name: 'Shortcut keys' })
  await page.keyboard.press('Shift+KeyN')
  await expect(box).toContainText('Include ⌘ or ⌃')
  await others(page, 'close')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'Change…').press('Enter')
  await expect(page.getByRole('group', { name: 'Shortcut keys' })).toBeFocused()
  await expect(box).toContainText('Press your shortcut')
})

test('whoever closes a list with a press on the words gets to the pickers with Tab', async ({ page }) => {
  await openYours(page, 'quick', { words: 'A card jumps' })
  await button(page, 'Claims and status Project').click()
  await expect(page.locator('.pop')).toBeVisible()
  await words(page).click({ force: true })
  await expect(page.locator('.pop')).toHaveCount(0)
  await words(page).focus()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Workshop Team')).toBeFocused()
})

test('nothing can be picked while it is being added', async ({ page }) => {
  await openYours(page, 'quick', { words: 'A card jumps', save: 'saving' })
  await page.keyboard.press('Enter')
  await expect(does(page)).toContainText('Creating issue…')
  await button(page, 'Claims and status Project').click({ force: true })
  await expect(page.locator('.pop')).toHaveCount(0)
})

test('the line that has the mark is named by one word, as VoiceOver needs it', async ({ page }) => {
  await openYours(page, 'quick', { words: 'tracker' })
  await page.keyboard.press('ArrowDown')
  await expect(option(page, /TST-21/)).toHaveAttribute('aria-selected', 'true')
  const its = await words(page).getAttribute('aria-activedescendant')
  // The browser reads a list of ids there, with a space between two.
  expect(its).toMatch(/^\S+$/)
  await expect(option(page, /TST-21/)).toHaveAttribute('id', its ?? '')
})

/** Both keys come in the same moment in which the list changes: nobody can have seen that yet. */
const atOnce = (page: Page, change: [name: string, ...what: unknown[]], ...keys: string[]) =>
  page.evaluate(async ({ change: [name, ...what], keys }) => {
    const { does } = (window as unknown as { yours: { does: Record<string, (...what: unknown[]) => void> } }).yours
    const frame = () => new Promise((then) => { setTimeout(then, 20) })
    does[name]?.(...what)
    await frame()
    for (const key of keys) {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }))
      await frame()
    }
  }, { change, keys })

for (const [what, change] of [
  ['the one that has the mark goes', ['lose', 'TST-21']],
  ['the lines change their places', ['turn']],
] as const) {
  test(`an arrow and Enter open nothing that nobody has seen yet: ${what}`, async ({ page }) => {
    await openYours(page, 'quick', { words: 'tracker' })
    await page.keyboard.press('ArrowDown')
    await expect(option(page, /TST-21/)).toHaveAttribute('aria-selected', 'true')
    await page.clock.runFor(1_000)
    await atOnce(page, [...change], what.endsWith('goes') ? 'ArrowDown' : 'ArrowUp', 'Enter')
    await expect(page.locator('[aria-selected=true]')).toHaveCount(1)
    await expectSent(page)
    // Whoever has looked at it for a moment opens it.
    await page.clock.runFor(1_000)
    const its = await page.locator('[aria-selected=true] .quick-id').textContent()
    await page.keyboard.press('Enter')
    await expectSent(page, ['open', its])
  })
}

test('nor does Enter add an issue, if the arrow led back to the words by that', async ({ page }) => {
  await openYours(page, 'quick', { words: 'tracker' })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(option(page, /TST-34/)).toHaveAttribute('aria-selected', 'true')
  await page.clock.runFor(1_000)
  // The one above it goes, so it is the first now, and above that are the words.
  await atOnce(page, ['lose', 'TST-21'], 'ArrowUp', 'Enter')
  await expect(page.locator('[aria-selected=true]')).toHaveCount(0)
  await expectSent(page)
  await page.clock.runFor(1_000)
  await page.keyboard.press('Enter')
  await expectSent(page, ['create', 'tracker', false])
})

test('after an arrow alone, Enter opens at once', async ({ page }) => {
  await openYours(page, 'quick', { words: 'tracker' })
  await page.clock.runFor(1_000)
  await atOnce(page, ['none'], 'ArrowDown', 'Enter')
  await expectSent(page, ['open', 'TST-21'])
})

test('whoever writes on after a no finds what there is already, and the no is over', async ({ page }) => {
  await openYours(page, 'quick', { save: 'refused' })
  await page.keyboard.type('tracker')
  await expect(page.getByRole('option')).not.toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('The disk of this Mac is full.')
  await expect(page.getByRole('option')).toHaveCount(0)
  await page.keyboard.type(' labels')
  await expect(page.getByRole('option')).toHaveCount(3)
  await expect(page.getByRole('alert')).toHaveText('')
  // The same no comes again, and is said again.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('The disk of this Mac is full.')
  await expectSent(page, ['create', 'tracker', false], ['create', 'tracker labels', false])
})

test('another project after a no: the no is over, and the search is back', async ({ page }) => {
  await openYours(page, 'quick', { words: 'tracker', save: 'refused' })
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('The disk of this Mac is full.')
  await expect(page.getByRole('option')).toHaveCount(0)
  await button(page, 'Claims and status Project').click()
  await page.getByRole('option', { name: 'First page' }).click()
  await expect(button(page, 'First page Project')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveText('')
  await expect(page.getByRole('option', { name: /TST-/ })).not.toHaveCount(0)
})

test('nor a line that had the mark once, before other words were typed', async ({ page }) => {
  await openYours(page, 'quick', { words: 'tracker' })
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(option(page, /TST-34/)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.type('x')
  await page.keyboard.press('Backspace')
  await expect(words(page)).toHaveValue('tracker')
  await expect(page.locator('[aria-selected=true]')).toHaveCount(0)
  await page.clock.runFor(1_000)
  // The arrow was meant for the first line, and that goes.
  await atOnce(page, ['lose', 'TST-21'], 'ArrowDown', 'Enter')
  await expect(option(page, /TST-34/)).toHaveAttribute('aria-selected', 'true')
  await expectSent(page)
})
