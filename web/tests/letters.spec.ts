import { expect, test, type Page } from '@playwright/test'

// A letter without ⌘ is a shortcut of the window: C is a new issue, and G then A leads to all
// issues. By itself a list of React Aria goes to the next line that begins with a typed letter,
// and uses the letter up. So whether a shortcut worked would hang on the names of the crew and on
// the letters of a team.
//
// And a value that is closed, such as the priority of an issue, goes to its next choice that
// begins with the letter. That would change an issue at once, by a key that somebody meant for
// something else.

const letters = Array.from('abcdefghijklmnopqrstuvwxyz')
/** Keys of a row in the lists of issues, which does something with them itself. */
const ofRow = Array.from('splax')

interface Heard { key: string; isUsed: boolean }

/** What the window hears last, where the shortcuts listen, and whether somebody used it before. */
const hears = (page: Page) =>
  page.evaluate(() => {
    const heard: Heard[] = []
    Object.assign(window, { heard })
    window.addEventListener('keydown', ({ key, defaultPrevented }) => heard.push({ key, isUsed: defaultPrevented }))
  })
const heard = (page: Page) => page.evaluate(() => (window as unknown as { heard: Heard[] }).heard)

/** The line with the focus, by what it shows. */
const atLine = (page: Page) => page.evaluate(() => document.activeElement?.textContent)

const lists = [
  { name: 'Waiting on you', look: { only: 'WaitingAsk' }, line: 'option', own: [] },
  { name: 'Inbox', look: { only: 'Inbox' }, line: 'option', own: [] },
  { name: 'My issues', look: { only: 'MyIssues' }, line: 'row', own: [] },
  { name: 'the list of issues', look: { only: 'issues', layout: 'list' }, line: 'row', own: ofRow },
  { name: 'the board', look: { only: 'issues', layout: 'board' }, line: 'row', own: ofRow },
] as const

for (const { name, look, line, own } of lists) {
  test(`${name}: a letter is a shortcut there, and leads to no line that begins with it`, async ({ page }) => {
    await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams(look).toString()}`)
    const first = page.locator(`[role=${line}]:not([aria-disabled=true])`).first()
    await first.focus()
    const stood = await atLine(page)
    expect(stood).not.toBe('')
    // With the focus on it, a line can be opened at the right. That stays as it is too.
    const showed = await page.getByRole('heading').allTextContents()
    await hears(page)
    const typed = letters.filter((letter) => !(own as readonly string[]).includes(letter))
    for (const letter of typed) {
      await page.keyboard.press(letter)
      expect(await atLine(page), `after ${letter}`).toBe(stood)
    }
    expect(await heard(page)).toEqual(typed.map((key) => ({ key, isUsed: false })))
    expect(await page.getByRole('heading').allTextContents()).toEqual(showed)
  })
}

const capitals = letters.map((letter) => `Shift+${letter.toUpperCase()}`)

/** Values to pick from, each with another choice and the letter that it begins with. */
const values = [
  // Nobody has this issue, so its status would change without a question.
  { name: 'the status of an issue', look: { only: 'issue', show: 'free' }, at: '[data-fact=status] .picker-button', letter: 'c', choice: 'Canceled' },
  { name: 'the priority of an issue', look: { only: 'issue', show: 'free' }, at: '[data-fact=priority] .picker-button', letter: 'l', choice: 'Low' },
  { name: 'the priority in New issue', look: { only: 'new' }, opens: 'Write a new issue', at: '.new-issue-picks .picker-button >> nth=2', letter: 'h', choice: 'High' },
  { name: 'the font in Preferences', look: { only: 'prefs', show: 'PreferencesLook' }, at: '.prefs-font .picker-button', letter: 'i', choice: 'Inter' },
] as const

for (const { name, look, at, letter, choice, ...more } of values) {
  test(`${name}: no letter changes it while it is closed, and in the open list a letter leads to a choice`, async ({ page }) => {
    await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams(look).toString()}`)
    if ('opens' in more) await page.getByRole('button', { name: more.opens, exact: true }).click()
    const value = page.locator(at)
    await value.focus()
    await expect(value).toBeFocused()
    const stood = (await value.textContent()) ?? ''
    expect(stood).not.toContain(choice)
    await hears(page)
    const pressed = [...letters, ...capitals]
    for (const key of pressed) {
      await page.keyboard.press(key)
      expect(await value.textContent(), `after ${key}`).toBe(stood)
    }
    // Whoever hears the shortcuts gets each of them, unused.
    expect((await heard(page)).filter(({ key }) => key !== 'Shift')).toEqual(pressed.map((key) => ({ key: key.replace('Shift+', ''), isUsed: false })))
    const list = page.getByRole('listbox')
    // Right behind a letter, too: a word that has begun would take the space for itself.
    await page.keyboard.press(letter)
    for (const key of ['Space', 'Enter', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(key)
      await expect(list, key).toBeVisible()
      await expect(list.getByRole('option').and(page.locator(':focus')), key).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(list, key).toHaveCount(0)
      await expect(value, key).toBeFocused()
      expect(await value.textContent(), key).toBe(stood)
    }
    await page.keyboard.press('Enter')
    await expect(list.getByRole('option').and(page.locator(':focus'))).toHaveCount(1)
    await page.keyboard.press(letter)
    await expect(list.getByRole('option', { name: choice })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(list).toHaveCount(0)
    await expect(value).toContainText(choice)
  })
}

test('an arrow to the side opens a value of several, too', async ({ page }) => {
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?only=issue&show=free`)
  const labels = page.locator('[data-fact=labels] .picker-button')
  for (const key of ['ArrowLeft', 'ArrowRight']) {
    await labels.focus()
    await page.keyboard.press(key)
    await expect(page.getByRole('searchbox', { name: 'Find a label' }), key).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('.pop'), key).toHaveCount(0)
    await expect(labels, key).toBeFocused()
  }
})
