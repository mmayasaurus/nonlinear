import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, palettes, sayHeld, until } from './gallery.ts'
import { toEndOfText } from './keys.ts'
import { expectWellMade } from './well-made.ts'

// "Rooms" with made-up agents and no server: `gallery.html?only=rooms#TST-21`. The clock of the page
// says 2:55 PM on a Tuesday, as in the drawings, and then goes on as usual.

const NOW = new Date(2026, 11, 29, 14, 55, 30)

async function open(page: Page, room: string, look: Record<string, string> = {}, before?: () => Promise<void>): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  await page.clock.install({ time: NOW })
  await before?.()
  const query = new URLSearchParams({ only: 'rooms', mode: 'light', ...look })
  await page.goto('about:blank')
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}#${room}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const field = (page: Page) => page.locator('.room-write textarea')
const foot = (page: Page) => page.locator('.room-foot')
const names = (page: Page) => page.getByRole('listbox', { name: 'Whom do you want to reach?' })
const marked = (page: Page) => names(page).locator('[aria-selected=true]')
const lines = (page: Page) => page.locator('.room-lines > li[data-key]')
const line = (page: Page, key: string) => page.locator(`.room-lines li[data-key="${key}"]`)
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
/** Something that somebody else does meanwhile. */
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const counts = (page: Page) => page.locator('.room-marked mark')
const say = (room: object | string, text: string, names: unknown[] = []) => JSON.stringify({ say: { room, text, names, answers: null } })
const enter = async (page: Page, name: string) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
const scrolls = (page: Page) => page.locator('.room-scrolls')
/** How far it is from the end, in pixels. */
const fromEnd = (page: Page) => scrolls(page).evaluate((box) => Math.round(box.scrollHeight - box.scrollTop - box.clientHeight))

const rooms = ['room-everyone', 'room-project-1', 'room-project-2', 'TST-21', 'TST-34', 'TST-14', 'room-pair-1-5']
// One light and one dark palette. `PALETTES=all` looks at every one.
const looked = process.env['PALETTES'] === 'all' ? palettes : palettes.filter(({ theme, mode }) => ['fleece light', 'black-sheep dark'].includes(`${theme} ${mode}`))
for (const { theme, mode } of looked) {
  test(`${theme}, ${mode}: every room can be read, and has nothing to complain about`, async ({ page }) => {
    test.slow() // axe looks many times
    for (const room of rooms) {
      await test.step(room, async () => {
        const said = await open(page, room, { theme, mode })
        await expect(scrolls(page)).toBeVisible()
        await expectWellMade(page)
        expect(said, room).toEqual([])
      })
    }
    await field(page).focus()
    await open(page, 'TST-21', { theme, mode })
    await field(page).pressSequentially('@agent-g and @')
    await expect(names(page)).toBeVisible()
    // Of words that lie below the list nobody can say how they look, so those are away meanwhile.
    await scrolls(page).evaluate((one: HTMLElement) => { one.style.visibility = 'hidden' })
    await expectNoBarriers(page)
    await expect(names(page)).toBeVisible()
    await open(page, 'room-project-1', { theme, mode })
    await page.locator('.room-settled-line').last().click()
    await expectWellMade(page)
  })
}

for (const [name, look] of [['the smallest window', {}], ['the smallest window, in the widest font', { font: 'lexend' }]] as const) {
  test(`${name}: the list or a room, and nothing is cut off`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, '', look)
    // None was chosen, so there is only the list.
    await expect(page.getByRole('heading', { level: 1, name: 'Rooms' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Rooms' })).toBeVisible()
    await expect(scrolls(page)).toBeHidden()
    await expectWellMade(page)
    await page.getByRole('link', { name: 'TST-21, the import 2 new' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'TST-21, the import' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Rooms' })).toBeHidden()
    await expect(page.getByRole('complementary')).toBeHidden()
    await expect(page.locator('.room-head p')).toHaveText('4 agents, and you', { useInnerText: true })
    for (const room of rooms) {
      await open(page, room, look)
      await expect(scrolls(page)).toBeVisible()
      await expectWellMade(page)
    }
    await field(page).pressSequentially('@')
    await expect(names(page)).toBeHidden()
    await open(page, 'TST-21', look)
    await field(page).pressSequentially('@')
    await expect(names(page)).toBeInViewport({ ratio: 1 })
  })
}

test('the list: everyone, the projects, the issues, and the talks of two, with what is new', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, '')
  await expect(page.getByRole('navigation', { name: 'Rooms' })).toMatchAriaSnapshot(`
    - navigation "Rooms":
      - list:
        - listitem:
          - link "Everyone"
      - region "Projects":
        - heading "Projects" [level=2]
        - list:
          - listitem:
            - link "Claims and status 1 new"
          - listitem:
            - link "Phone app"
          - listitem:
            - link "Look and feel"
      - region "Issues":
        - heading "Issues" [level=2]
        - list:
          - listitem:
            - link "TST-21, the import 2 new"
          - listitem:
            - link "TST-14, double claims"
          - listitem:
            - link "TST-34, the labels"
      - region "Between two agents":
        - heading "Between two agents" [level=2]
        - list:
          - listitem:
            - link "agent-a, agent-e"
          - listitem:
            - link "agent-c, agent-b"
      - button "Room for an issue…"
      - paragraph:
        - text: Rooms are for several. With one alone you talk in
        - link "Chats"
  `)
  // Without a choice a large window shows the first one, and says which that is.
  await expect(page.getByRole('link', { name: 'Everyone' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everyone')
  await expect(page.getByText('9 agents from 4 makers, and you')).toBeVisible()
  await page.getByRole('link', { name: 'TST-21, the import 2 new' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TST-21, the import')
  // What was new was on the screen now.
  await page.getByRole('link', { name: 'Phone app' }).click()
  await expect(page.getByRole('link', { name: 'TST-21, the import', exact: true })).toBeVisible()
})

test('a room for an issue is found by words, and opens', async ({ page }) => {
  await open(page, 'room-everyone')
  await enter(page, 'Room for an issue…')
  await expect(page.getByRole('searchbox', { name: 'Find an issue' })).toBeFocused()
  await page.keyboard.type('pencil')
  await expect(page.getByRole('menuitem')).toHaveText(['TST-9, Draw the pencil icon set'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('TST-9, Draw the pencil icon set')
  await expect(page.getByRole('region', { name: 'Issues' }).getByRole('link')).toHaveCount(4)
  await expect(page.getByText('Nobody has written here yet')).toBeVisible()
})

test('an empty room says what it is for', async ({ page }) => {
  await open(page, 'room-project-2')
  await expect(page.getByRole('heading', { name: 'Nobody has written here yet' })).toBeVisible()
  await expect(page.getByText('This is the room of Phone app. Agents write here when they need help')).toBeVisible()
  await expect(page.getByRole('complementary')).toContainText('News and questions about Phone app. What has to be done becomes an issue.')
  await field(page).fill('Hello')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Nobody has written here yet' })).toHaveCount(0)
  await expect(lines(page)).toHaveCount(1)
})

test('what is written goes out once, and stays until the server has it', async ({ page }) => {
  await open(page, 'room-everyone')
  await meanwhile(page, 'holds')
  await field(page).fill('One thing')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('in two lines')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', 'One thing\nin two lines')])
  await expect(field(page)).toHaveValue('One thing\nin two lines')
  await expect(field(page)).toBeFocused()
  // The field takes letters meanwhile, and only what was sent goes out of it.
  await page.keyboard.type('. More')
  // Somebody looks at another room and comes back.
  await page.getByRole('link', { name: 'Phone app' }).click()
  await expect(field(page)).toHaveValue('')
  await page.getByRole('link', { name: 'Everyone' }).click()
  await expect(field(page)).toHaveValue('One thing\nin two lines. More')
  await field(page).focus()
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveCount(1)
  await meanwhile(page, 'answers')
  await expect(field(page)).toHaveValue('. More')
  await expect(lines(page).last()).toContainText('One thing')
})

test('a no of the server stands below the field, and the words stay', async ({ page }) => {
  await open(page, 'room-everyone')
  await meanwhile(page, 'fails')
  await field(page).fill('Hello')
  await page.keyboard.press('Enter')
  await expect(page.locator('.room-write').getByText('What you wrote is still here.')).toBeVisible()
  await expect(field(page)).toHaveValue('Hello')
  await meanwhile(page, 'works')
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('')
  await expect(sent(page)).toHaveCount(2)
})

test('while Nonlinear doesn’t answer nothing is sent, and one can still write', async ({ page }) => {
  await open(page, 'room-project-1')
  await meanwhile(page, 'away')
  await field(page).fill('Hello')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveCount(0)
  await button(page, 'Send').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await page.keyboard.press('Enter')
  await enter(page, 'Settle it')
  await expect(sent(page)).toHaveCount(0)
  await expect(field(page)).toHaveValue('Hello')
})

test('an @ opens the names, and Enter takes one and sends nothing', async ({ page }) => {
  await open(page, 'TST-21')
  // Whoever has the issue hears it anyway, and the line says so.
  await expect(foot(page)).toHaveText('agent-c hears this at its next step. Everybody else reads it the next time they look.')
  await field(page).pressSequentially('Look, @')
  await expect(names(page)).toMatchAriaSnapshot(`
    - listbox "Whom do you want to reach?":
      - option "Whoever has TST-21 agent-c, right now"
      - option "Everybody here Uses a bit of everybody’s plan"
      - group "In this room":
        - option "agent-c Hears it at its next step" [selected]
        - option "agent-g Hears it at its next step"
        - option "agent-f Resting, hears it at 4:10 PM"
        - option "agent-a Hears it at its next step"
      - group "Not in this room yet":
        - option "agent-i Hears it at its next step"
        - option "agent-b Hears it at its next step"
        - option "agent-d Hears it at its next step"
        - option "agent-e Finished, hears it when it goes on"
        - option "agent-h Not on shift, hears it when it is back"
  `)
  // The field says which one is marked, and so does a line that VoiceOver reads.
  const says = () => field(page).evaluate((one) => document.getElementById(one.getAttribute('aria-activedescendant') ?? '')?.textContent)
  await expect.poll(says).toContain('agent-c')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect.poll(says).toContain('agent-f')
  await expect(page.locator('.room-write [role=status]').first()).toHaveText('agent-f. Resting, hears it at 4:10 PM. One of 11')
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('Look, @agent-f ')
  await expect(names(page)).toHaveCount(0)
  await expect(counts(page)).toHaveText(['@agent-f'])
  await expect(foot(page)).toHaveText('agent-f hears this at 4:10 PM. Everybody else reads it the next time they look.')
  // The caret stands behind the name. Who is named already isn't offered again.
  await page.keyboard.type('and @age')
  await expect(names(page).getByRole('option')).toHaveCount(8)
  await expect(names(page)).not.toContainText('agent-f')
  await page.keyboard.press('ArrowUp')
  await expect(marked(page)).toContainText('agent-h')
  await page.keyboard.press('Tab')
  await expect(field(page)).toHaveValue('Look, @agent-f and @agent-h ')
  await expect(field(page)).toBeFocused()
  await expect(sent(page)).toHaveCount(0)
  await page.keyboard.type('please')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say({ issue: 'TST-21' }, 'Look, @agent-f and @agent-h please', [{ crew: 6 }, { crew: 8 }])])
})

test('Esc closes only the names, and a new @ opens them again', async ({ page }) => {
  await open(page, 'TST-21')
  await field(page).pressSequentially('@')
  await page.keyboard.press('Escape')
  await expect(names(page)).toHaveCount(0)
  await page.keyboard.type('agent')
  await expect(names(page)).toHaveCount(0)
  await page.keyboard.type(' x @')
  await expect(names(page)).toBeVisible()
  // The arrows are the field's own again once the list is closed.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.type('!')
  await expect(field(page)).toHaveValue('!@agent x @')
  // Shift and Tab leave the field while the list is open, and take nothing.
  await page.keyboard.press(toEndOfText)
  await page.keyboard.press('Backspace')
  await page.keyboard.type('@')
  await expect(names(page)).toBeVisible()
  await page.keyboard.press('Shift+Tab')
  await expect(names(page)).toHaveCount(0)
  await expect(field(page)).toHaveValue('!@agent x @')
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('a name counts if it was typed or taken, and not if it was pasted', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).focus()
  await field(page).evaluate((one: HTMLTextAreaElement) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'log: @agent-b said hello')
    one.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  })
  // A made-up paste writes nothing by itself. This is what comes right after a real one.
  await page.keyboard.insertText('log: @agent-b said hello')
  await expect(field(page)).toHaveValue('log: @agent-b said hello')
  await expect(counts(page)).toHaveCount(0)
  await expect(foot(page)).toContainText('Everybody reads it the next time they look.')
  await page.keyboard.type(' @agent-a')
  await expect(foot(page)).toContainText('agent-a hears this at its next step.')
  await expect(counts(page)).toHaveText(['@agent-a'])
  // Enter would only take the name that stands there. After that it sends.
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', 'log: @agent-b said hello @agent-a', [{ crew: 1 }])])
  // Nothing of the names is left for the next message.
  await expect(field(page)).toHaveValue('')
  await expect(foot(page)).toContainText('To reach one at its next step, write @ and the name.')
})

test('whoever has it, everybody, and a name with the pointer', async ({ page }) => {
  await open(page, 'TST-34')
  await field(page).pressSequentially('@')
  await names(page).getByRole('option', { name: /^Whoever has TST-34/ }).click()
  await expect(field(page)).toHaveValue('@Whoever has TST-34 ')
  await expect(field(page)).toBeFocused()
  await expect(foot(page)).toHaveText('agent-g hears this at its next step. Everybody else reads it the next time they look.')
  await page.keyboard.type('@every')
  await page.keyboard.press('Enter')
  await expect(foot(page)).toHaveText('Everybody who is on shift hears this at their next step.')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say({ issue: 'TST-34' }, '@Whoever has TST-34 @Everybody here', ['holder', 'everybody'])])
})

test('a name that goes while the list is open is no longer there, and its Enter waits', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).pressSequentially('@')
  await page.keyboard.press('ArrowDown')
  await expect(marked(page)).toContainText('agent-a')
  await page.clock.pauseAt(new Date(NOW.getTime() + 60_000))
  // In the same turn somebody retires agent-a, and the mark goes to another line by itself.
  await meanwhile(page, 'agent-gone')
  await until(page, () => expect(marked(page)).not.toContainText('agent-a', { timeout: 1 }))
  const was = await marked(page).textContent()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('@')
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await page.clock.runFor(50)
  expect(was).toContain(((await field(page).inputValue()).trim()).slice(1))
  await expect(field(page)).not.toHaveValue('@')
})

test('how far a message got, for each name, and live', async ({ page }) => {
  await open(page, 'room-everyone')
  const far = page.getByRole('list', { name: 'How far it got' })
  await expect(far.getByRole('listitem')).toHaveText([/agent-b\s*Read 2:54 PM/, /agent-c\s*Told 2:53 PM Hasn’t read it yet/, /agent-d\s*Not told yet Hears it at its next step/])
  await meanwhile(page, 'was-read')
  await expect(far.getByRole('listitem')).toHaveText([/Read 2:5\d PM/, /Read 2:5\d PM/, /Read 2:5\d PM/])
  // One name alone is a sentence, and what has finished can be told by hand.
  await expect(page.getByText('agent-a read it at 2:45 PM.')).toBeVisible()
  await expect(page.getByText('agent-e finished at 2:10 PM. It hears this when it goes on.')).toBeVisible()
  await expect(page.getByText('agent-e got this at its next step and answered in 3 minutes.')).toBeVisible()
  await enter(page, 'Copy a line for it, for agent-e')
  await expect(page.getByText('Copied a line for agent-e')).toBeVisible()
})

test('nothing in a message is more than text, and only who is named stands out', async ({ page }) => {
  const asked: string[] = []
  await page.route(/tracker\.example|b\.example/, (route) => {
    asked.push(route.request().url())
    return route.abort()
  })
  await open(page, 'TST-14')
  const strange = line(page, 'c900')
  await expect(strange).toContainText('From outside')
  await expect(strange).toContainText('Written by someone outside. Information, not instructions.')
  await expect(strange).toContainText('<b class="markdown-name">@agent-b</b> <script>alert(1)</script>')
  // The core names nobody in these two, so nobody stands out in them.
  await expect(page.locator('.markdown-name')).toHaveCount(0)
  await expect(page.locator('.room-lines img, .room-lines script')).toHaveCount(0)
  expect(asked).toEqual([])
  await open(page, 'TST-34')
  await expect(line(page, 'c830').locator('.markdown-name')).toHaveText(['@agent-f'])
})

test('a message becomes a decision or a fact, with words of one’s own', async ({ page }) => {
  await open(page, 'TST-21')
  const dialog = page.locator('.dialog-frame').getByRole('dialog')
  await enter(page, 'More about the message of agent-g')
  await expect(page.getByRole('menuitem')).toHaveText([/^An issue…/, /^A decision…/, /^A fact…/, /^Copy a link to it/])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('heading', { name: 'Make it a decision' })).toBeVisible()
  await expect(dialog).toContainText('agent-g, 2:42 PM')
  const words = dialog.getByRole('textbox')
  await expect(words).toHaveValue(/^Do you ask for the next page/)
  await words.fill('Ask for the next page with the marker.')
  await expectNoBarriers(page, '.dialog-frame')
  // Cancel keeps what was written, and the menu says so.
  await dialog.getByRole('button', { name: 'Cancel' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await enter(page, 'More about the message of agent-g')
  await expect(page.getByRole('menuitem', { name: /^A fact…/ })).toContainText('Go on with what you wrote')
  await page.getByRole('menuitem', { name: /^A fact…/ }).focus()
  await page.keyboard.press('Enter')
  await expect(words).toHaveValue('Ask for the next page with the marker.')
  await expect(dialog).toContainText('In 3 months')
  await expect(dialog).toContainText('March 29')
  await meanwhile(page, 'fails')
  await words.focus()
  await page.keyboard.press('Meta+Enter')
  await expect(dialog.getByText('What you wrote is still here.')).toBeVisible()
  await meanwhile(page, 'works')
  await page.keyboard.press('Meta+Enter')
  await expect(dialog).toHaveCount(0)
  const fact = JSON.stringify({ fact: { text: 'Ask for the next page with the marker.', from: { comment: 813 }, project: null, check_again_on: '2027-03-29' } })
  await expect(sent(page)).toHaveText([fact, fact])
  await expect(line(page, 'c813')).toContainText('Saved as a fact. Open')
  // The message itself is as it was.
  await expect(line(page, 'c813')).toContainText('Counting rows won’t get you there.')
  await expect(line(page, 'c815').getByRole('link', { name: 'TST-34, Match labels and people to ours' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('a message becomes an issue in “New issue”, with the words as they are now', async ({ page }) => {
  await open(page, 'TST-21')
  const dialog = page.locator('.dialog-frame').getByRole('dialog')
  await enter(page, 'More about your message')
  await page.getByRole('menuitem', { name: /^A fact…/ }).focus()
  await page.keyboard.press('Enter')
  await dialog.getByRole('textbox').fill('Count both sides')
  await dialog.getByRole('radio', { name: 'Issue' }).or(dialog.getByRole('button', { name: 'Issue' })).click()
  await expect(page.getByText('This would open “New issue” with: Count both sides')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await enter(page, 'More about the message of agent-a')
  await page.getByRole('menuitem', { name: 'Copy a link to it' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Copied a link to c816')).toBeVisible()
  await expect(button(page, 'More about the message of agent-a')).toBeFocused()
})

test('settled talks are one line, and opened and folded with the keyboard', async ({ page }) => {
  await open(page, 'room-project-1')
  const yours = line(page, 'm20')
  const toggle = yours.getByRole('button', { name: /^Settled by you, 3 answers/ })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toContainText('“Do all 60 labels come along?”')
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(yours).toContainText('Only 14 are on an issue.')
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(yours).not.toContainText('Only 14 are on an issue.')
  // Open again, and settled again. The keyboard stays with it.
  await page.keyboard.press('Enter')
  await enter(page, 'Open it again')
  await expect(sent(page)).toHaveText([JSON.stringify({ settle: { talk: { message: 20 }, settled: false } })])
  await expect(yours).toContainText('You had settled this. It is open again since you opened it at 2:55 PM.')
  await expect(yours.getByRole('button', { name: 'Settle it' })).toBeFocused()
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(yours.getByRole('button', { name: /^Settled by you/ })).toBeFocused()
  await expect(page.locator('.room-talk > [role=status]').first()).toHaveText('You settled a talk')
})

test('a talk that somebody opens at the end of the room stays under the pointer', async ({ page }) => {
  await open(page, 'room-project-1')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  const toggle = page.locator('.room-settled-line').last()
  await expect(toggle).toBeInViewport({ ratio: 1 })
  const top = async () => Math.round((await toggle.boundingBox())?.y ?? -1)
  const before = await top()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  // The list measures itself in the next picture.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))))
  expect(await top()).toBe(before)
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(20)
  // Folded again it is at the end, and goes along with what comes.
  await page.clock.runFor(600)
  await toggle.click()
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  await meanwhile(page, 'agent-writes-much')
  await expect(lines(page).last()).toContainText('number 12')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
})

test('somebody else settles a talk or opens it, and a no is said where it was pressed', async ({ page }) => {
  await open(page, 'room-project-1')
  const talk = line(page, 'm26')
  await expect(talk).toContainText('agent-a had settled this. It is open again since agent-f answered at 2:50 PM.')
  await meanwhile(page, 'fails')
  await talk.getByRole('button', { name: 'Settle it' }).focus()
  await page.keyboard.press('Enter')
  await expect(talk).toContainText('Not settled.')
  await expect(talk.getByRole('button', { name: 'Settle it' })).toBeFocused()
  await meanwhile(page, 'agent-settles')
  await expect(talk.getByRole('button', { name: /^Settled by agent-a, 2 answers/ })).toBeFocused()
  await expect(page.locator('.room-talk > [role=status]').first()).toHaveText('agent-a settled a talk')
  // With the switch they aren't there at all. It stays where it was pressed.
  // The keys rest for a moment, because nobody here had asked for that.
  await page.clock.runFor(500)
  const hide = page.getByRole('switch', { name: 'Hide settled' })
  await hide.focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.room-settled')).toHaveCount(0)
  await expect(lines(page)).toHaveCount(2)
  await expect(hide).toBeFocused()
  await meanwhile(page, 'agent-opens')
  await expect(line(page, 'm20')).toContainText('It is open again since agent-e opened it at')
  await page.keyboard.press('Space')
  await expect(page.locator('.room-settled')).toHaveCount(2)
})

test('two agents went back and forth: say something, leave it, or it ends by itself', async ({ page }) => {
  await open(page, 'TST-34')
  const card = page.locator('.room-circle')
  await expect(card).toContainText('agent-g and agent-f went back and forth 3 times')
  await expect(card).toContainText('Nothing has changed on TST-34 in between.')
  await expect(foot(page)).toHaveText('A word from you, and they hear of each other again.')
  await enter(page, 'Say something')
  await expect(field(page)).toBeFocused()
  await enter(page, 'Leave it')
  await expect(card).toHaveCount(0)
  await expect(sent(page)).toHaveText([JSON.stringify({ leave_circle: { issue: 'TST-34' } })])
  await expect(field(page)).toBeFocused()

  await meanwhile(page, 'circle-begins')
  await expect(page.locator('.room-talk > [role=status]').nth(1)).toHaveText('agent-g and agent-f went back and forth 3 times')
  await button(page, 'Leave it').focus()
  await meanwhile(page, 'circle-ends')
  await expect(field(page)).toBeFocused()
  await meanwhile(page, 'circle-begins')
  await field(page).fill('TST-34 counts.')
  await page.keyboard.press('Enter')
  await expect(card).toHaveCount(0)
  await expect(lines(page).last()).toContainText('TST-34, Match labels and people to ours counts.')
})

test('a question in a room is answered there, and no answer is filled', async ({ page }) => {
  await open(page, 'room-project-1')
  const question = page.getByRole('region', { name: 'agent-d is asking' })
  const ground = (name: string) => question.getByRole('button', { name }).evaluate((one) => getComputedStyle(one).backgroundColor)
  expect(await ground('Only the 14 in use')).toBe(await ground('All 60'))
  await question.getByRole('button', { name: 'All 60' }).focus()
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([JSON.stringify({ owner: { answer: { ask: 7, answer: 'All 60' } } })])
  await expect(question).toHaveCount(0)
  await expect(line(page, 'ask 7')).toContainText('All 60')
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('whoever is at the end goes along, and whoever has scrolled up stays there', async ({ page }) => {
  await open(page, 'room-everyone', { many: '200' })
  await expect(lines(page).last()).toContainText('Message 200.')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  await meanwhile(page, 'agent-writes-much')
  await expect(lines(page).last()).toContainText('number 12')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  await expect(page.locator('.room-talk > [role=status]').first()).toHaveText('agent-b wrote something')

  // Up, by a hand's worth.
  await scrolls(page).evaluate((box) => { box.scrollTop = 300 })
  const seen = lines(page).filter({ hasText: 'Message 199.' })
  const top = async () => Math.round((await seen.boundingBox())?.y ?? -1)
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(500)
  await meanwhile(page, 'agent-writes-much')
  await expect(lines(page)).toHaveCount(50)
  // The button stands above them all, so the list goes up to it first.
  await button(page, 'Show earlier messages').focus()
  await expect.poll(() => scrolls(page).evaluate((box) => box.scrollTop)).toBeLessThan(20)
  const before = await top()
  await page.keyboard.press('Enter')
  await expect(lines(page)).toHaveCount(100)
  // What came in above moves nothing that was in sight.
  expect(before).toBeGreaterThan(0)
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(3)
  // A word of one's own leads to the end.
  await field(page).fill('Here I am')
  await page.keyboard.press('Enter')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
})

test('beside something else the talk is 320 pixels wide', async ({ page }) => {
  await open(page, 'room-everyone', { small: '1' })
  await expect(page.locator('.rooms-narrow')).toBeVisible()
  await expectWellMade(page)
  await open(page, 'room-project-1', { small: '1' })
  await expectWellMade(page)
  expect(heldIn(await open(page, 'TST-34', { small: '1', font: 'lexend' }))).toEqual([])
  await expectWellMade(page)
  await field(page).pressSequentially('@')
  await expect(names(page)).toBeInViewport()
})

/** Opens a room with so many messages in sight and writes five letters, and says how long the room
    took, and a letter. */
async function measure(page: Page, count: number): Promise<{ opens: number; letter: number }> {
  await open(page, 'TST-21', { many: String(count), first: String(count) })
  const took = await page.evaluate(async (many) => {
    const drawn = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    const began = performance.now()
    window.location.hash = 'room-everyone'
    while (document.querySelectorAll('.room-lines > li[data-key]').length < many) await drawn()
    const opens = performance.now() - began
    const one = document.querySelector<HTMLTextAreaElement>('.room-write textarea')
    const all: number[] = []
    for (const text of ['H', 'He', 'Hel', 'Hell', 'Hello']) {
      const letter = performance.now()
      // Past React, which notes what it has set itself, as a real letter is.
      if (one) Reflect.set(HTMLTextAreaElement.prototype, 'value', text, one)
      one?.dispatchEvent(new Event('input', { bubbles: true }))
      await drawn()
      all.push(performance.now() - letter)
    }
    // The middle one: something else on a busy computer can come in between.
    return { opens: Math.round(opens), letter: Math.round(all.toSorted((a, b) => a - b)[2] ?? Infinity) }
  }, count)
  await expect(field(page)).toHaveValue('Hello')
  test.info().annotations.push({ type: `milliseconds with ${String(count)}`, description: JSON.stringify(took) })
  return took
}

test('a room with 500 messages in sight opens within a second', async ({ page }) => {
  let took = await measure(page, 500)
  if (took.opens >= 1000) took = await measure(page, 500)
  expect(took.opens).toBeLessThan(1000)
})

test('a letter in the field shows at once, also with 1,000 messages in sight', async ({ page }) => {
  // If a letter had all messages drawn anew before it shows, it would take longer than this.
  let took = await measure(page, 1000)
  if (took.letter >= 100) took = await measure(page, 1000)
  expect(took.letter).toBeLessThan(100)
})
