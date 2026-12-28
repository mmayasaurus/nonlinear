import { expect, test, type Page } from '@playwright/test'

// A letter without ⌘ is a shortcut of the window: C is a new issue, and G then A leads to all
// issues. By itself a list of React Aria goes to the next line that begins with a typed letter,
// and uses the letter up. So whether a shortcut worked would hang on the names of the crew and on
// the letters of a team.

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
