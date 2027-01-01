import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, palettes, sayHeld, twoPalettes, until } from './gallery.ts'
import { toEndOfText } from './keys.ts'
import { expectWellMade } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// "Rooms" with made-up agents and no server: `gallery.html?only=rooms#TST-21`. The clock of the page
// says 2:55 PM on a Tuesday, as in the drawings, and then goes on as usual.

const NOW = new Date(2026, 11, 29, 14, 55, 30)

async function open(page: Page, room: string, look: Record<string, string> = {}, before?: () => Promise<void>): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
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
const names = (page: Page) => page.getByRole('listbox', { name: 'Who should get this?' })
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
/** What VoiceOver was told about the room, each piece by itself. */
const news = (page: Page) => page.getByRole('log', { name: 'What happens here' }).locator('p')
const scrolls = (page: Page) => page.locator('.room-scrolls')
/** How far it is from the end, in pixels. */
const fromEnd = (page: Page) => scrolls(page).evaluate((box) => Math.round(box.scrollHeight - box.scrollTop - box.clientHeight))

/** Until a room that has just opened stands still at its end. Its texts take their shape in turns,
    and somebody who scrolls in the very moment in which one grows is taken along once more. */
const settled = async (page: Page) => {
  let before = ''
  await expect.poll(async () => {
    const now = await scrolls(page).evaluate((box) => new Promise<string>((done) => setTimeout(() => { done(`${String(box.scrollHeight)} ${String(box.scrollTop + box.clientHeight >= box.scrollHeight - 1)}`) }, 150)))
    const isSame = now === before && now.endsWith('true')
    before = now
    return isSame
  }).toBe(true)
}

const rooms = ['room-everyone', 'room-project-1', 'room-project-2', 'TST-21', 'TST-34', 'TST-14', 'room-pair-1-5']
// One light and one dark palette. `PALETTES=all` looks at every one.
const looked = process.env['PALETTES'] === 'all' ? palettes : twoPalettes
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
    await expect(button(page, 'Show who’s in this room, 4 agents and you')).toContainText('4')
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
        - text: Message agents here, together or individually. To chat with a model, open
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
  await expect(page.getByText('No messages yet')).toBeVisible()
})

test('an empty room says what it is for', async ({ page }) => {
  await open(page, 'room-project-2')
  await expect(page.getByRole('heading', { name: 'No messages yet' })).toBeVisible()
  await expect(page.getByText('This room is for Phone app. You and your agents can ask for help')).toBeVisible()
  await expect(page.getByRole('complementary')).toContainText('Share updates and questions about Phone app. Create issues for work that needs to be done.')
  await field(page).fill('Hello')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'No messages yet' })).toHaveCount(0)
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
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await page.keyboard.press('Enter')
  await enter(page, 'Resolve')
  await expect(sent(page)).toHaveCount(0)
  await expect(field(page)).toHaveValue('Hello')
  // A file goes to the server at once, so it can't be added now either.
  const add = button(page, 'Add a file')
  let isAsked = false
  page.on('filechooser', () => { isAsked = true })
  await add.click({ force: true })
  await enter(page, 'Add a file')
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect(isAsked).toBe(false)
  await expect(page.getByRole('list', { name: 'Included' })).toHaveCount(0)
})

test('an @ opens the names, and Enter takes one and sends nothing', async ({ page }) => {
  await open(page, 'TST-21')
  // Whoever has the issue hears it anyway, and the line says so.
  await expect(foot(page)).toHaveText('agent-c hears this at its next step. Everybody else reads it the next time they look.')
  await field(page).pressSequentially('Look, @')
  await expect(names(page)).toMatchAriaSnapshot(`
    - listbox "Who should get this?":
      - option "Whoever has TST-21 agent-c, right now"
      - option "Everybody here Uses a little of everyone’s plan"
      - group "In this room":
        - option "agent-c Hears it at its next step" [selected]
        - option "agent-g Hears it at its next step"
        - option "agent-f Resting, hears it at 4:10 PM"
        - option "agent-a Hears it at its next step"
      - group "Not in this room yet":
        - option "agent-i Hears it at its next step"
        - option "agent-b Hears it at its next step"
        - option "agent-d Hears it at its next step"
        - option "agent-e Finished, hears it when it resumes"
        - option "agent-h Not on shift, hears it when it returns"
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

test('a name that is typed out whole is the one that Enter takes', async ({ page }) => {
  await open(page, 'room-everyone', { alike: '1' })
  await field(page).pressSequentially('@agent-b')
  await expect(names(page).getByRole('option')).toHaveCount(2)
  await expect(marked(page)).toHaveText(/^agent-b(?!b)/)
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('@agent-b ')
  await expect(foot(page)).toHaveText('agent-b hears this at its next step. Everybody else reads it the next time they look.')
})

test('after a name was taken the list stays closed until a new @', async ({ page }) => {
  await open(page, 'room-everyone', { alike: '1' })
  await field(page).pressSequentially('@Agent')
  await expect(marked(page)).toHaveText(/^Agent(?! two)/)
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('@Agent ')
  await expect(names(page)).toHaveCount(0)
  // Neither a letter more nor one less opens it.
  await page.keyboard.type('x')
  await page.keyboard.press('Backspace')
  await expect(field(page)).toHaveValue('@Agent ')
  await expect(names(page)).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  await expect(names(page)).toHaveCount(0)
  await page.keyboard.type('@')
  await expect(names(page)).toBeVisible()
  await page.keyboard.press('Backspace')
  await expect(names(page)).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', '@Agent', [{ crew: 23 }])])
  // Once it is out of the text, a new one in the same place asks again.
  await page.keyboard.type('@')
  await expect(names(page)).toBeVisible()
})

test('whom a message is for stays with what was written on, also after looking at another room', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).pressSequentially('@agent-a')
  await page.keyboard.press('Enter')
  await page.keyboard.type('hi')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await page.getByRole('link', { name: 'Phone app' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Phone app')
  await page.getByRole('link', { name: 'Everyone' }).click()
  await expect(field(page)).toHaveValue('@agent-a hi')
  await field(page).focus()
  await page.keyboard.press(toEndOfText)
  await page.keyboard.type(' @agent-b')
  await expect(counts(page)).toHaveText(['@agent-a', '@agent-b'])
  await meanwhile(page, 'answers')
  await expect(field(page)).toHaveValue(' @agent-b')
  await expect(counts(page)).toHaveText(['@agent-b'])
  await expect(foot(page)).toContainText('agent-b hears this')
})

test('a name that was typed on the way to another one doesn’t count later, when it is pasted', async ({ page }) => {
  await open(page, 'room-everyone', { alike: '1' })
  await field(page).pressSequentially('@agent-b')
  await page.keyboard.press('ArrowUp')
  await expect(marked(page)).toHaveText(/^agent-bb/)
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('@agent-bb ')
  await field(page).evaluate((one: HTMLTextAreaElement) => { one.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() })) })
  await page.keyboard.insertText('log: @agent-b said hello')
  await expect(field(page)).toHaveValue('@agent-bb log: @agent-b said hello')
  await expect(counts(page)).toHaveText(['@agent-bb'])
})

test('the ground behind a name fits also if the name begins to count without a letter', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).pressSequentially('@agent-a')
  await page.keyboard.press('Enter')
  await meanwhile(page, 'agent-gone')
  await expect(counts(page)).toHaveCount(0)
  await meanwhile(page, 'agent-back')
  await expect(counts(page)).toHaveText(['@agent-a'])
  const wide = await field(page).evaluate((one) => `${String(one.clientWidth)}px`)
  expect(await page.locator('.room-marked').evaluate((one: HTMLElement) => one.style.width)).toBe(wide)
})

test('a press beside the names in their list leaves the keyboard in the field', async ({ page }) => {
  await open(page, 'TST-21')
  await field(page).pressSequentially('Hi @')
  await page.locator('.room-names-title').first().click()
  await expect(field(page)).toBeFocused()
  await page.locator('.room-names-keys').click()
  await expect(field(page)).toBeFocused()
  await expect(names(page)).toBeVisible()
  await page.keyboard.type('agent-g')
  await expect(field(page)).toHaveValue('Hi @agent-g')
})

test('who hears it describes the field, and is said when it changes by itself', async ({ page }) => {
  await open(page, 'room-everyone')
  await expect(field(page)).toHaveAccessibleDescription(/^Everybody reads it the next time they look\./)
  const says = page.locator('.room-write [role=status]').filter({ hasText: 'Everybody reads it' })
  await field(page).pressSequentially('@agent-a')
  await page.keyboard.press('Enter')
  await page.keyboard.type('look')
  await expect(field(page)).toHaveAccessibleDescription(/^agent-a hears this at its next step\./)
  // What somebody does themselves isn't told to them.
  await expect(says).toHaveCount(0)
  await meanwhile(page, 'agent-gone')
  await expect(field(page)).toHaveAccessibleDescription(/^Everybody reads it the next time they look\./)
  await expect(says).toHaveCount(1)
  await page.keyboard.type('!')
  await expect(says).toHaveCount(0)
})

test('a name in code names nobody, neither in the field nor in the message', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).pressSequentially('Run `@agent-b` for @agent-a ')
  await expect(counts(page)).toHaveText(['@agent-a'])
  await expect(foot(page)).toContainText('agent-a hears this at its next step.')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', 'Run `@agent-b` for @agent-a', [{ crew: 1 }])])
  await expect(lines(page).last().locator('.markdown-name')).toHaveText(['@agent-a'])
})

test('each piece of news is told, also if it is the same as before', async ({ page }) => {
  await open(page, 'room-everyone')
  await expect(news(page)).toHaveCount(0)
  await meanwhile(page, 'agent-writes')
  await expect(news(page)).toHaveText(['agent-b sent a message'])
  await meanwhile(page, 'agent-writes')
  await expect(news(page)).toHaveText(['agent-b sent a message', 'agent-b sent a message'])
  // Of old news nothing is left after a while.
  for (let i = 0; i < 5; i++) {
    await meanwhile(page, 'agent-writes')
    await expect(lines(page)).toHaveCount(7 + 3 + i)
  }
  await expect(news(page)).toHaveCount(3)
})

test('whoever writes from outside looks neither like the owner nor like an agent', async ({ page }) => {
  await open(page, 'TST-14', { strangers: '1' })
  const owner = line(page, 'c910')
  await expect(page.locator('.room-own')).toHaveCount(0)
  await expect(owner.locator('.room-said-head')).toHaveText(/^owner.*From outside$/)
  await expect(owner).toContainText('This is a decision now.')
  await expect(button(page, 'More about your message')).toHaveCount(0)
  const agent = line(page, 'c911')
  await expect(agent.locator('.room-said-head')).toHaveText(/^agent-a\d.*From outside$/)
  const face = (of: ReturnType<typeof line>) => of.locator('.portrait, svg').first().evaluate((one) => one.outerHTML)
  expect(await face(agent)).not.toBe(await face(line(page, 'c912')))
  await expect(line(page, 'c912')).not.toContainText('got this at its next step and answered')
  await expect(line(page, 'c912').locator('.room-answers .room-said-head')).toHaveText(/^agent-c\d.*From outside$/)
  // Somebody else's word doesn't lead to the end, and is news.
  await meanwhile(page, 'stranger-writes')
  await expect(news(page).last()).toHaveText('Someone outside sent a message')
})

test('the names of two agents stand whole in the heading, and one that is too long says all of it', async ({ page }) => {
  for (const room of ['room-pair-1-5', 'room-pair-2-3']) {
    await open(page, room)
    // What is laid out says nothing about it: only what is drawn is cut. Without its limit there is
    // nothing to cut, and it has to look the same.
    const title = page.getByRole('heading', { level: 1 }).locator('.title')
    const shown = await title.screenshot()
    await title.evaluate((one: HTMLElement) => { one.style.webkitLineClamp = 'none' })
    expect(shown.equals(await title.screenshot()), room).toBe(true)
  }
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'room-project-1', { font: 'lexend', long: '1' })
  const long = page.getByRole('heading', { level: 1 }).locator('.title')
  await long.hover()
  await expect(long).toHaveAttribute('title', /^Claims and status, .* told$/)
})

test('the button for earlier messages goes with the last ones, and the focus stays in the talk', async ({ page }) => {
  await open(page, 'room-everyone', { many: '60' })
  await enter(page, 'Show earlier messages')
  await expect(lines(page)).toHaveCount(60)
  await expect(button(page, 'Show earlier messages')).toHaveCount(0)
  await expect(scrolls(page)).toBeFocused()
})

test('“Leave it” goes out once, and a no is said beside it', async ({ page }) => {
  await open(page, 'TST-34')
  const card = page.locator('.room-circle')
  await meanwhile(page, 'holds')
  await enter(page, 'Dismiss')
  await page.clock.runFor(600)
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveCount(1)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await expect(card).toContainText('Couldn’t dismiss the notice.')
  await expect(button(page, 'Dismiss')).toBeFocused()
  // It goes by itself after that, and nobody had asked for it now: the keys rest.
  await meanwhile(page, 'circle-ends')
  await expect(field(page)).toBeFocused()
  expect(await page.evaluate(() => {
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    document.querySelector('.room-scrolls')?.dispatchEvent(key)
    return key.defaultPrevented
  })).toBe(true)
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
  await expect(foot(page)).toContainText('Type @ and an agent’s name to reach them at their next step.')
})

test('typing a name after pasting the same name counts only the typed one', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).focus()
  await field(page).evaluate((one: HTMLTextAreaElement) => {
    const data = new DataTransfer()
    data.setData('text/plain', 'log: @agent-b said ')
    one.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
  })
  await page.keyboard.insertText('log: @agent-b said ')
  await expect(counts(page)).toHaveCount(0)
  await page.keyboard.type('@agent-b')
  await expect(counts(page)).toHaveText(['@agent-b'])
  await expect(foot(page)).toContainText('agent-b hears this at its next step.')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', 'log: @agent-b said @agent-b', [{ crew: 2 }])])
})

test('an agent named “Everybody here” is kept apart from special everybody', async ({ page }) => {
  await open(page, 'room-everyone', { twin: '1' })
  await field(page).pressSequentially('@Everybody here')
  await expect(names(page).getByRole('option')).toHaveCount(2)
  // Typing it out marks the agent first, never broadcasting to everybody by itself.
  await expect(marked(page)).toContainText('Hears it at its next step')
  await page.keyboard.press('Enter')
  await expect(foot(page)).toHaveText('Everybody here hears this at its next step. Everybody else reads it the next time they look.')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', '@Everybody here', [{ crew: 25 }])])

  // Picking special "Everybody here" notifies everybody, not the agent with that label.
  await field(page).pressSequentially('@')
  await names(page).getByRole('option', { name: /Uses a little of everyone’s plan/ }).click()
  await expect(foot(page)).toHaveText('Everyone on shift gets this at their next step.')
  await page.keyboard.press('Enter')
  await expect(sent(page).last()).toHaveText(say('everyone', '@Everybody here', ['everybody']))
})

test('a text that is too long to read in time names nobody and says so below the field', async ({ page }) => {
  await open(page, 'room-everyone')
  await field(page).pressSequentially('@agent-a ')
  await expect(counts(page)).toHaveText(['@agent-a'])
  await expect(foot(page)).toContainText('agent-a hears this at its next step.')
  await field(page).fill(`@agent-a ${'a'.repeat(50_000)}`)
  await expect(counts(page)).toHaveCount(0)
  await expect(foot(page)).toHaveText('This message is too long to scan in time. Mentions won’t notify anyone. Everybody reads it the next time they look.')
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveText([say('everyone', `@agent-a ${'a'.repeat(50_000)}`, [])])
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
  await expect(foot(page)).toHaveText('Everyone on shift gets this at their next step.')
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
  const far = page.getByRole('list', { name: 'Delivery status' })
  await expect(far.getByRole('listitem')).toHaveText([/agent-b\s*Read 2:54 PM/, /agent-c\s*Told 2:53 PM No read receipt yet/, /agent-d\s*Not notified yet Hears it at its next step/])
  await meanwhile(page, 'was-read')
  await expect(far.getByRole('listitem')).toHaveText([/Read 2:5\d PM/, /Read 2:5\d PM/, /Read 2:5\d PM/])
  // One name alone is a sentence, and what has finished can be told by hand.
  await expect(page.getByText('agent-a read it at 2:45 PM.')).toBeVisible()
  await expect(page.getByText('agent-e finished at 2:10 PM. It gets this message when it resumes.')).toBeVisible()
  await expect(page.getByText('agent-e got this at its next step and answered in 3 minutes.')).toBeVisible()
  await enter(page, 'Copy command for agent-e')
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
  await settled(page)
  const dialog = page.locator('.dialog-frame').getByRole('dialog')
  await enter(page, 'More about agent-g’s message')
  await expect(page.getByRole('menuitem')).toHaveText([/^Reply$/, /^Create issue…/, /^Make a decision…/, /^Save as fact…/, /^Resolve/, /^Copy message link/])
  await page.getByRole('menuitem', { name: /^Make a decision…/ }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('heading', { name: 'Make a decision' })).toBeVisible()
  await expect(dialog).toContainText('agent-g, 2:42 PM')
  const words = dialog.getByRole('textbox')
  await expect(words).toHaveValue(/^Do you ask for the next page/)
  await words.fill('Ask for the next page with the marker.')
  await expectNoBarriers(page, '.dialog-frame')
  // Cancel keeps what was written, and the menu says so.
  await dialog.getByRole('button', { name: 'Cancel' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await enter(page, 'More about agent-g’s message')
  await expect(page.getByRole('menuitem', { name: /^Save as fact…/ })).toContainText('Resume draft')
  await page.getByRole('menuitem', { name: /^Save as fact…/ }).focus()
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

test('an answer that comes late closes no other question that was opened since', async ({ page }) => {
  await open(page, 'TST-21')
  await settled(page)
  const dialog = page.locator('.dialog-frame').getByRole('dialog')
  const make = async (what: RegExp, of: string) => {
    await enter(page, `More about ${of}’s message`)
    await page.getByRole('menuitem', { name: what }).focus()
    await page.keyboard.press('Enter')
  }
  await meanwhile(page, 'holds')
  await make(/^Make a decision…/, 'agent-g')
  await dialog.getByRole('textbox').focus()
  await page.keyboard.press('Meta+Enter')
  await dialog.getByRole('button', { name: 'Cancel' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await make(/^Save as fact…/, 'agent-a')
  await expect(dialog.getByRole('heading', { name: 'Save as fact' })).toBeVisible()
  await dialog.getByRole('textbox').fill('Something else.')
  await meanwhile(page, 'answers')
  await expect(line(page, 'c813')).toContainText('This is a decision now.')
  await expect(dialog.getByRole('textbox')).toHaveValue('Something else.')

  // Neither does it close the same question if it is about to become something else by now.
  await dialog.getByRole('button', { name: 'Cancel' }).focus()
  await page.keyboard.press('Enter')
  await meanwhile(page, 'holds')
  await make(/^Save as fact…/, 'agent-a')
  await dialog.getByRole('textbox').focus()
  await page.keyboard.press('Meta+Enter')
  await dialog.getByRole('radio', { name: 'Decision' }).focus()
  await page.keyboard.press('Space')
  await expect(dialog.getByRole('heading', { name: 'Make a decision' })).toBeVisible()
  await meanwhile(page, 'answers')
  await expect(dialog.getByRole('button', { name: 'Make a decision' })).toBeEnabled()
  await expect(dialog.getByRole('textbox')).toHaveValue('Something else.')
})

test('a message becomes an issue in “New issue”, with the words as they are now', async ({ page }) => {
  await open(page, 'TST-21')
  await settled(page)
  const dialog = page.locator('.dialog-frame').getByRole('dialog')
  await enter(page, 'More about your message')
  await page.getByRole('menuitem', { name: /^Save as fact…/ }).focus()
  await page.keyboard.press('Enter')
  await dialog.getByRole('textbox').fill('Count both sides')
  await dialog.getByRole('radio', { name: 'Issue' }).or(dialog.getByRole('button', { name: 'Issue' })).click()
  await expect(page.getByText('This would open “New issue” with: Count both sides')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await enter(page, 'More about agent-a’s message')
  await page.getByRole('menuitem', { name: 'Copy message link' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Copied a link to c816')).toBeVisible()
  await expect(button(page, 'More about agent-a’s message')).toBeFocused()
})

test('an open talk that was never settled can be settled from its menu, and an answer cannot', async ({ page }) => {
  await open(page, 'room-everyone')
  // A last scroll to the end can take the button out of sight and close its menu.
  await settled(page)
  await expect(page.getByRole('switch', { name: 'Hide resolved' })).toHaveCount(0)

  // An answer inside a talk cannot be settled alone.
  const answer = line(page, 'm4').getByRole('button', { name: 'More about agent-e’s message' })
  await answer.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Reply' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Resolve' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(answer).toBeFocused()

  // A refusal shows below the talk and keeps focus on the menu button.
  await meanwhile(page, 'fails')
  await line(page, 'm3').getByRole('button', { name: 'More about agent-f’s message' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Resolve' }).focus()
  await page.keyboard.press('Enter')
  await expect(line(page, 'm3')).toContainText('Couldn’t resolve the conversation.')
  await expect(line(page, 'm3').getByRole('button', { name: 'More about agent-f’s message' })).toBeFocused()

  // Settling folds the talk, moves focus to the folded line, and shows "Hide settled".
  await meanwhile(page, 'works')
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Resolve' }).focus()
  await page.keyboard.press('Enter')
  await expect(sent(page).last()).toHaveText(JSON.stringify({ settle: { talk: { message: 3 }, settled: true } }))
  const folded = line(page, 'm3').getByRole('button', { name: /^Resolved by you, 1 answer/ })
  await expect(folded).toBeFocused()
  await expect(page.getByRole('switch', { name: 'Hide resolved' })).toBeVisible()

  // Once settled and unfolded, its menu does not offer "Settle it".
  await page.clock.runFor(600)
  await page.keyboard.press('Enter')
  await line(page, 'm3').getByRole('button', { name: 'More about agent-f’s message' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Reply' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Resolve' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Before the page reflects the server's confirmation, "Settle it" cannot be sent a second time.
  await open(page, 'room-everyone', { late: '1' })
  await settled(page)
  const more = line(page, 'm2').getByRole('button', { name: 'More about agent-b’s message' })
  await more.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Resolve' }).focus()
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveCount(1)
  await expect(more).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: 'Resolve' })).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await meanwhile(page, 'shows')
  await expect(line(page, 'm2').getByRole('button', { name: /^Resolved by you, no answers/ })).toBeFocused()
})

test('attached files go along with a message, stay until answered, and stay in their own room', async ({ page }) => {
  await open(page, 'room-everyone')
  const along = page.getByRole('list', { name: 'Included' })
  await page.locator('.room-write input[type=file]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(along).toContainText('notes.txt')

  // Selecting a file in one room does not show it in another.
  await page.getByRole('link', { name: 'Phone app' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Phone app')
  await expect(along).toHaveCount(0)
  await page.getByRole('link', { name: 'Everyone' }).click()
  await expect(along).toContainText('notes.txt')

  // A refusal keeps the file in "Goes along".
  await meanwhile(page, 'fails')
  await field(page).fill('Look at this')
  await page.keyboard.press('Enter')
  await expect(page.locator('.room-write').getByText('What you wrote is still here.')).toBeVisible()
  await expect(along).toContainText('notes.txt')

  // While sending, the file stays until confirmed, and completing does not clear another room's files.
  await meanwhile(page, 'works')
  await meanwhile(page, 'holds')
  await field(page).focus()
  await page.keyboard.press('Enter')
  await expect(sent(page).last()).toHaveText(JSON.stringify({ say: { room: 'everyone', text: 'Look at this', names: [], answers: null }, files: ['notes.txt'] }))
  await expect(along).toContainText('notes.txt')

  await page.getByRole('link', { name: 'Phone app' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Phone app')
  await page.locator('.room-write input[type=file]').setInputFiles({ name: 'other.txt', mimeType: 'text/plain', buffer: Buffer.from('other') })
  await expect(along).toContainText('other.txt')

  await page.clock.runFor(100)
  await meanwhile(page, 'answers')
  await page.getByRole('link', { name: 'Everyone' }).click()
  await expect(along).toHaveCount(0)
  await expect(lines(page).last()).toContainText('Look at this')
  await expect(lines(page).last().locator('.room-files')).toContainText('notes.txt')

  // Phone app still has its own file; sending it with no text sends a file-only message without an empty text bubble.
  await page.getByRole('link', { name: 'Phone app' }).click()
  await expect(field(page)).toHaveValue('')
  await expect(along).toContainText('other.txt')
  await enter(page, 'Send')
  await expect(sent(page).last()).toHaveText(JSON.stringify({ say: { room: { project: 2 }, text: '', names: [], answers: null }, files: ['other.txt'] }))
  await expect(along).toHaveCount(0)
  await expect(lines(page).last().locator('.room-files')).toContainText('other.txt')
  await expect(lines(page).last().locator('.room-own-ground')).toHaveCount(0)
  await expectWellMade(page)
})

test('“Hide resolved” applies only to the room where it was switched on', async ({ page }) => {
  await open(page, 'room-everyone')
  await settled(page)
  await line(page, 'm2').getByRole('button', { name: 'More about agent-b’s message' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Resolve' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.room-settled')).toHaveCount(1)

  await page.getByRole('link', { name: /^Claims and status/ }).click()
  await expect(page.locator('.room-settled')).toHaveCount(2)
  const hide = page.getByRole('switch', { name: 'Hide resolved' })
  await hide.focus()
  await page.keyboard.press('Space')
  await expect(hide).toBeChecked()
  await expect(page.locator('.room-settled')).toHaveCount(0)

  await page.getByRole('link', { name: 'Everyone' }).click()
  await expect(hide).not.toBeChecked()
  await expect(page.locator('.room-settled')).toHaveCount(1)

  await page.getByRole('link', { name: /^Claims and status/ }).click()
  await expect(hide).toBeChecked()
  await expect(page.locator('.room-settled')).toHaveCount(0)
})

test('typing letters after a name reuses the same resize observer instead of recreating it', async ({ page }) => {
  await open(page, 'room-everyone', {}, async () => {
    await page.addInitScript(() => {
      const Real = window.ResizeObserver
      const counts = { observe: 0, disconnect: 0 }
      Object.assign(window, { textareaObservers: counts })
      window.ResizeObserver = class extends Real {
        #hasTextarea = false
        override observe(target: Element, options?: ResizeObserverOptions) {
          if (target.tagName === 'TEXTAREA') {
            this.#hasTextarea = true
            counts.observe++
          }
          super.observe(target, options)
        }
        override disconnect() {
          if (this.#hasTextarea) {
            this.#hasTextarea = false
            counts.disconnect++
          }
          super.disconnect()
        }
      }
    })
  })
  const getCounts = () => page.evaluate(() => (window as unknown as { textareaObservers: { observe: number; disconnect: number } }).textareaObservers)
  await field(page).pressSequentially('@agent-a')
  await page.keyboard.press('Enter')
  await expect(counts(page)).toHaveText(['@agent-a'])
  const before = await getCounts()
  expect(before.observe).toBeGreaterThanOrEqual(1)

  await field(page).pressSequentially('hello world')
  const after = await getCounts()
  expect(after).toEqual(before)
  const wide = await field(page).evaluate((one) => `${String(one.clientWidth)}px`)
  expect(await page.locator('.room-marked').evaluate((one: HTMLElement) => one.style.width)).toBe(wide)
})

test('settled talks are one line, and opened and folded with the keyboard', async ({ page }) => {
  await open(page, 'room-project-1')
  const yours = line(page, 'm20')
  const toggle = yours.getByRole('button', { name: /^Resolved by you, 3 answers/ })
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
  await enter(page, 'Reopen')
  await expect(sent(page)).toHaveText([JSON.stringify({ settle: { talk: { message: 20 }, settled: false } })])
  await expect(yours).toContainText('You resolved this. It reopened when you opened it at 2:55 PM.')
  await expect(yours.getByRole('button', { name: 'Resolve' })).toBeFocused()
  await page.clock.runFor(500)
  await page.keyboard.press('Enter')
  await expect(yours.getByRole('button', { name: /^Resolved by you/ })).toBeFocused()
  await expect(news(page).last()).toHaveText('You resolved a conversation')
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
  await expect(talk).toContainText('agent-a resolved this. It reopened when agent-f answered at 2:50 PM.')
  await meanwhile(page, 'fails')
  await talk.getByRole('button', { name: 'Resolve' }).focus()
  await page.keyboard.press('Enter')
  await expect(talk).toContainText('Couldn’t resolve the conversation.')
  await expect(talk.getByRole('button', { name: 'Resolve' })).toBeFocused()
  await meanwhile(page, 'agent-settles')
  await expect(talk.getByRole('button', { name: /^Resolved by agent-a, 2 answers/ })).toBeFocused()
  await expect(news(page).last()).toHaveText('agent-a resolved a conversation')
  // With the switch they aren't there at all. It stays where it was pressed.
  // The keys rest for a moment, because nobody here had asked for that.
  await page.clock.runFor(500)
  const hide = page.getByRole('switch', { name: 'Hide resolved' })
  await hide.focus()
  await page.keyboard.press('Space')
  await expect(page.locator('.room-settled')).toHaveCount(0)
  await expect(lines(page)).toHaveCount(2)
  await expect(hide).toBeFocused()
  await meanwhile(page, 'agent-opens')
  await expect(line(page, 'm20')).toContainText('It reopened when agent-e opened it at')
  await page.keyboard.press('Space')
  await expect(page.locator('.room-settled')).toHaveCount(2)
})

test('two agents went back and forth: say something, leave it, or it ends by itself', async ({ page }) => {
  await open(page, 'TST-34')
  const card = page.locator('.room-circle')
  await expect(card).toContainText('agent-g and agent-f went back and forth 3 times')
  await expect(card).toContainText('Nothing has changed on TST-34 in between.')
  await expect(foot(page)).toHaveText('Send a message to resume notifications between these agents.')
  await enter(page, 'Write a message')
  await expect(field(page)).toBeFocused()
  await enter(page, 'Dismiss')
  await expect(card).toHaveCount(0)
  await expect(sent(page)).toHaveText([JSON.stringify({ leave_circle: { issue: 'TST-34' } })])
  await expect(field(page)).toBeFocused()

  await meanwhile(page, 'circle-begins')
  await expect(page.locator('.room-talk > [role=status]').first()).toHaveText('agent-g and agent-f went back and forth 3 times')
  await button(page, 'Dismiss').focus()
  await meanwhile(page, 'circle-ends')
  await expect(field(page)).toBeFocused()
  await meanwhile(page, 'circle-begins')
  await field(page).fill('TST-34 counts.')
  await page.keyboard.press('Enter')
  await expect(card).toHaveCount(0)
  await expect(lines(page).last()).toContainText('TST-34, Match labels and people to ours counts.')
})

test('what the server has taken isn’t sent again before the page shows it, and no key is held back then', async ({ page }) => {
  const isHeld = () => page.evaluate(() => {
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    document.querySelector('.room-scrolls')?.dispatchEvent(key)
    return key.defaultPrevented
  })
  await open(page, 'room-project-1', { late: '1' })
  const settle = line(page, 'm26').getByRole('button', { name: 'Resolve' })
  await settle.focus()
  await page.keyboard.press('Enter')
  await expect(sent(page)).toHaveCount(1)
  await page.clock.runFor(600)
  await page.keyboard.press('Enter')
  await page.clock.runFor(600)
  await expect(sent(page)).toHaveCount(1)
  await meanwhile(page, 'shows')
  await expect(line(page, 'm26').getByRole('button', { name: /^Resolved by you/ })).toBeFocused()
  expect(await isHeld()).toBe(false)

  await open(page, 'TST-34', { late: '1' })
  await enter(page, 'Dismiss')
  await expect(sent(page)).toHaveCount(1)
  await page.clock.runFor(600)
  await page.keyboard.press('Enter')
  await page.clock.runFor(600)
  await expect(sent(page)).toHaveCount(1)
  await meanwhile(page, 'shows')
  await expect(page.locator('.room-circle')).toHaveCount(0)
  expect(await isHeld()).toBe(false)
  // The next one is another one, and can be left as well.
  await meanwhile(page, 'circle-begins')
  await enter(page, 'Dismiss')
  await expect(sent(page)).toHaveCount(2)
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

test('words that were begun as an answer stay in the room when the question is over', async ({ page }) => {
  const words = 'Only those, and one more'
  const begun = page.getByRole('region', { name: 'Unsent draft' })
  const own = page.getByRole('region', { name: 'agent-d is asking' }).getByRole('textbox')
  // In the room of a project the question is about an issue, and its draft belongs to that one.
  await open(page, 'room-project-1')
  await own.fill(words)
  await expect(begun).toHaveCount(0)
  await meanwhile(page, 'answered')
  await expect(begun).toContainText(words)
  await expect(begun).toContainText('as an answer to “You have 60 labels in the old tracker, and 14 of them are on an issue. Which ones shall come along?”, which is over')
  await begun.getByRole('button', { name: 'Discard my draft' }).click()
  await expect(begun).toHaveCount(0)
  // And in the room of that issue, with a choice pressed beside the words.
  await open(page, 'room-everyone')
  await enter(page, 'Room for an issue…')
  await page.keyboard.type('TST-15')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await own.fill(words)
  await enter(page, 'All 60')
  await expect(begun).toContainText(words)
  // Exactly the words that were sent are over with the answer.
  await open(page, 'room-project-1')
  await own.fill(words)
  await enter(page, 'Answer')
  await expect(line(page, 'ask 7')).toContainText('All 60')
  await expect(begun).toHaveCount(0)
})

test('whoever is at the end goes along, and whoever has scrolled up stays there', async ({ page }) => {
  await open(page, 'room-everyone', { many: '200' })
  await expect(lines(page).last()).toContainText('Message 200.')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  await meanwhile(page, 'agent-writes-much')
  await expect(lines(page).last()).toContainText('number 12')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  await expect(news(page).last()).toHaveText('agent-b sent a message')

  // Up, by a hand's worth.
  await settled(page)
  await scrolls(page).evaluate((box) => { box.scrollTop = 300 })
  const seen = lines(page).filter({ hasText: 'Message 199.' })
  const top = async () => Math.round((await seen.boundingBox())?.y ?? -1)
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(500)
  await meanwhile(page, 'agent-writes-much')
  // Until these are drawn too, and the oldest have gone for them. There were 50 lines before.
  await expect(lines(page).filter({ hasText: 'number 12' })).toHaveCount(2)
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

test('older messages that are asked for at the end lock nobody out of the newest', async ({ page }) => {
  await open(page, 'room-everyone', { many: '299', first: '290' })
  await settled(page)
  // VoiceOver presses without going there, so nothing has scrolled.
  await button(page, 'Show earlier messages').evaluate((one: HTMLElement) => { one.click() })
  await expect(page.locator('.room-lines [data-message]').first()).toContainText('Message 1.')
  await settled(page)
  // More than are drawn at once: whoever is at the end goes on with the newest.
  await meanwhile(page, 'agent-writes-much')
  await expect(lines(page).last()).toContainText('number 12')
  await expect(button(page, 'Show later messages')).toHaveCount(0)
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
})

test('older messages in a short room, where nothing scrolls: what comes afterwards is seen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1400 })
  await open(page, 'room-everyone', { many: '6', first: '3' })
  await settled(page)
  await enter(page, 'Show earlier messages')
  await expect(lines(page)).toHaveCount(6)
  await settled(page)
  await meanwhile(page, 'agent-writes')
  await expect.poll(async () => (await seen(page)).at(-1)).toBe('room-everyone m5001')
})

/** Where a message stands on the screen, once everything has settled. */
const topOf = async (page: Page, words: string) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))))
  return Math.round((await lines(page).filter({ hasText: words }).first().boundingBox())?.y ?? NaN)
}
/** WebKit keeps the place of what is read by itself, and an older one doesn't. */
const holding = [['the web view holds the place itself', 'auto'], ['the web view doesn’t', 'none']] as const
for (const [name, anchor] of holding) {
  test(`whoever reads further up stays there while older messages come: ${name}`, async ({ page }) => {
    await open(page, 'room-everyone', { many: '200', slow: '1' })
    await settled(page)
    await scrolls(page).evaluate((box, how) => { box.style.setProperty('overflow-anchor', how) }, anchor)
    await enter(page, 'Show earlier messages')
    // They take their time, and somebody reads on meanwhile.
    await scrolls(page).evaluate((box) => { box.scrollTop = 600 })
    const read = 'Message 160.'
    const before = await topOf(page, read)
    await meanwhile(page, 'earlier-come')
    await expect(lines(page)).toHaveCount(100)
    expect(Math.abs(await topOf(page, read) - before)).toBeLessThan(3)
  })

  test(`whoever reads further up stays there while the oldest ones go: ${name}`, async ({ page }) => {
    // The server gives the newest 50, and so each new one takes the oldest one away.
    await open(page, 'room-everyone', { many: '200' })
    await scrolls(page).evaluate((box, how) => { box.style.setProperty('overflow-anchor', how) }, anchor)
    await settled(page)
    await scrolls(page).evaluate((box) => { box.scrollTop -= 250 })
    await expect.poll(() => fromEnd(page)).toBe(250)
    const read = 'Message 192.'
    const before = await topOf(page, read)
    for (const count of [1, 2, 3]) {
      await meanwhile(page, 'agent-writes-much')
      await expect(lines(page).filter({ hasText: 'number 12' })).toHaveCount(count)
      expect(Math.abs(await topOf(page, read) - before)).toBeLessThan(3)
    }
  })
}

test('whoever scrolls up in the moment in which a message comes stays there', async ({ page }) => {
  await open(page, 'room-everyone', { many: '200' })
  await settled(page)
  // It comes before the browser has said that somebody scrolled.
  await scrolls(page).evaluate((box) => {
    window.addEventListener('scroll', (event) => { event.stopPropagation() }, true)
    box.scrollTop -= 400
    window.dispatchEvent(new CustomEvent('gallery-do', { detail: 'agent-writes' }))
  })
  await expect(lines(page).last()).toContainText('Something new from agent-b.')
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect(await fromEnd(page)).toBeGreaterThan(400)
})

const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen?: string[] }).seen ?? [])

test('only what was on the screen is reported as seen', async ({ page }) => {
  await open(page, 'room-everyone', { many: '200' })
  await expect.poll(() => seen(page)).toContain('room-everyone m100199')
  await settled(page)
  await scrolls(page).evaluate((box) => { box.scrollTop = 300 })
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(500)
  await meanwhile(page, 'agent-writes')
  await expect(lines(page).last()).toContainText('Something new from agent-b.')
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect((await seen(page)).at(-1)).toBe('room-everyone m100199')
  await scrolls(page).evaluate((box) => { box.scrollTop = box.scrollHeight })
  await expect.poll(async () => (await seen(page)).at(-1)).toBe('room-everyone m5001')
  // Something else is looked at, and the room is only hidden: another tab of a project, for example.
  const show = (how: string) => page.locator('main').evaluate((one: HTMLElement, now) => { one.style.display = now }, how)
  await show('none')
  await meanwhile(page, 'agent-writes')
  await expect(page.locator('.room-lines [data-key="m5002"]')).toBeAttached()
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect((await seen(page)).at(-1)).toBe('room-everyone m5001')
  await show('')
  await expect.poll(async () => (await seen(page)).at(-1)).toBe('room-everyone m5002')
  expect(await fromEnd(page)).toBeLessThan(2)
})

test('an answer moved above the viewport is not marked seen until scrolled into sight', async ({ page }) => {
  await open(page, 'room-everyone', { many: '200', first: '250' })
  // The first one has to stay on the page when one more comes.
  await expect.poll(() => seen(page)).toContain('room-everyone m100199')
  await settled(page)
  await meanwhile(page, 'agent-answers-first')
  await expect(news(page).last()).toHaveText('agent-b sent a message')
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect((await seen(page)).at(-1)).toBe('room-everyone m100199')
  await scrolls(page).evaluate((box) => { box.scrollTop = 0 })
  await expect.poll(async () => (await seen(page)).at(-1)).toBe('room-everyone m5001')
})

test('questions hold the place when paging, and removing the anchor keeps the reader nearby', async ({ page }) => {
  await open(page, 'room-everyone', { questions: '400', first: '401' })
  await expect(lines(page)).toHaveCount(201)
  await enter(page, 'Show earlier messages')
  await expect(lines(page)).toHaveCount(300)
  await expect(button(page, 'Show later messages')).toHaveCount(1)
  await enter(page, 'Show earlier messages')
  await expect(lines(page).first()).toContainText('Message 1.')
  await expect(button(page, 'Show earlier messages')).toHaveCount(0)

  // Dropping the message that holds the pinned place stays at the next surviving line instead of jumping to 0.
  await open(page, 'room-everyone', { many: '700', first: '700' })
  await enter(page, 'Show earlier messages')
  await expect(lines(page).first()).toContainText('Message 301.')
  await meanwhile(page, 'drop-301')
  await expect(lines(page).first()).toContainText('Message 302.')
  await expect(button(page, 'Show earlier messages')).toHaveCount(1)
})

test('in a small window nothing of the first room is seen before somebody opens it', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, '')
  const everyone = page.getByRole('link', { name: 'Everyone 2 new' })
  await expect(everyone).toBeVisible()
  await expect(page.locator('.rooms-list [aria-current]')).toHaveCount(0)
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect(await seen(page)).toEqual([])
  // There is space for both now, and so the first one is there, and was seen.
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(scrolls(page)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Everyone', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect.poll(() => seen(page)).toContain('room-everyone m8')
  await field(page).fill('Not yet done')
  await page.setViewportSize({ width: 960, height: 640 })
  await expect(page.locator('.rooms-list [aria-current]')).toHaveCount(0)
  await expect(page.locator('main')).toBeFocused()
  await page.getByRole('link', { name: 'Everyone' }).click()
  await expect(scrolls(page)).toBeVisible()
  await expect(field(page)).toHaveValue('Not yet done')
})

test('a talk that is folded in the moment in which messages come goes along with them', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.ResizeObserver
    window.ResizeObserver = class extends Real {
      constructor(tell: ResizeObserverCallback) {
        super((sizes, observer) => {
          const say = () => {
            if ((window as unknown as { sizesWait?: boolean }).sizesWait) setTimeout(say, 10)
            else tell(sizes, observer)
          }
          say()
        })
      }
    }
  })
  await open(page, 'room-project-1')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  const toggle = page.locator('.room-settled-line').last()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await page.clock.runFor(600)
  await expect.poll(() => fromEnd(page)).toBeGreaterThan(20)
  // On a busy computer the sizes are only known when both have happened.
  await page.evaluate(() => { Object.assign(window, { sizesWait: true }) })
  await toggle.evaluate((one: HTMLElement) => {
    one.click()
    window.dispatchEvent(new CustomEvent('gallery-do', { detail: 'agent-writes-much' }))
  })
  await expect(lines(page).last()).toContainText('number 12')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await page.evaluate(() => { Object.assign(window, { sizesWait: false }) })
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)))
  expect(await fromEnd(page)).toBeLessThan(2)
  await meanwhile(page, 'agent-writes')
  await expect(lines(page).last()).toContainText('Something new from agent-b.')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
})

test('10,000 messages, each an answer to the one before: some of them are in sight, and one gets to all', async ({ page }) => {
  await open(page, 'room-everyone', { many: '10000', first: '10000', chain: '1' })
  const messages = page.locator('.room-lines [data-message]')
  await expect(messages).toHaveCount(300)
  await expect(messages.last()).toContainText('Message 10000.')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
  await expect(button(page, 'Show later messages')).toHaveCount(0)
  // Up, and what is read stays where it is.
  await button(page, 'Show earlier messages').focus()
  await expect.poll(() => scrolls(page).evaluate((box) => box.scrollTop)).toBeLessThan(20)
  const topOfMessage = async (words: string) => {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 50))))
    return Math.round((await messages.filter({ hasText: words }).first().boundingBox())?.y ?? NaN)
  }
  // WebKit on Linux scrolls in a thread of its own, and can put the list back after the page has held
  // its place. Nothing of ours has a hand in that, see scrolled.spec.ts.
  const isHeld = process.platform === 'darwin'
  const before = await topOfMessage('Message 9703.')
  await page.keyboard.press('Enter')
  await expect(messages.first()).toContainText('Message 9601.')
  await expect(messages).toHaveCount(300)
  if (isHeld) expect(Math.abs(await topOfMessage('Message 9703.') - before)).toBeLessThan(3)
  // Those at the end aren't in sight any more, and so nothing that comes there was seen.
  await meanwhile(page, 'agent-writes')
  await expect(news(page).last()).toHaveText('agent-b sent a message')
  await expect(messages.last()).toContainText('Message 9900.')
  await scrolls(page).evaluate((box) => { box.scrollTop = box.scrollHeight })
  await page.evaluate(() => new Promise((done) => setTimeout(done, 200)))
  expect((await seen(page)).at(-1)).toBe('room-everyone m109999')
  // Down again, with the keyboard, and at the end the focus stays in the page.
  const low = await topOfMessage('Message 9899.')
  await button(page, 'Show later messages').focus()
  await page.keyboard.press('Enter')
  await expect(messages.last()).toContainText('Message 10000.')
  if (isHeld) expect(Math.abs(await topOfMessage('Message 9899.') - low)).toBeLessThan(3)
  await button(page, 'Show later messages').focus()
  await page.keyboard.press('Enter')
  await expect(messages.last()).toContainText('Something new from agent-b.')
  await expect(button(page, 'Show later messages')).toHaveCount(0)
  await expect(scrolls(page)).toBeFocused()
  await scrolls(page).evaluate((box) => { box.scrollTop = box.scrollHeight })
  await expect.poll(async () => (await seen(page)).at(-1)).toBe('room-everyone m5001')
  // From anywhere a word of one's own leads to the end.
  await button(page, 'Show earlier messages').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Show later messages')).toHaveCount(1)
  await field(page).fill('Here I am')
  await page.keyboard.press('Enter')
  await expect(messages.last()).toContainText('Here I am')
  await expect.poll(() => fromEnd(page)).toBeLessThan(2)
})

test('a press on somebody who is there shows what they work on, and leads back to them', async ({ page }) => {
  await open(page, 'TST-21')
  const person = page.getByRole('complementary', { name: 'In this room' }).getByRole('button', { name: /^agent-g/ })
  await person.focus()
  await page.keyboard.press('Enter')
  const work = page.getByRole('complementary', { name: 'What agent-g is working on' })
  await expect(work).toContainText('TST-34')
  await expect(person).toHaveCount(0)
  await expect(work.getByRole('button', { name: 'Close' })).toBeFocused()
  await expectWellMade(page)
  await work.getByRole('button', { name: 'Close' }).press('Enter')
  await expect(work).toHaveCount(0)
  await expect(person).toBeFocused()
  // An agent that leaves the crew takes its strip along, and the keyboard stays in the room.
  await open(page, 'TST-14')
  await page.locator('[data-person="1"]').click()
  await expect(page.getByRole('complementary', { name: 'What agent-a is working on' })).toBeVisible()
  await meanwhile(page, 'agent-gone')
  await expect(page.getByRole('complementary', { name: 'What agent-a is working on' })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
  // It comes back, and nobody has asked for its work now.
  await meanwhile(page, 'agent-back')
  await expect(page.locator('[data-person="1"]')).toBeVisible()
  await expect(page.getByRole('complementary', { name: 'What agent-a is working on' })).toHaveCount(0)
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
  for (const room of rooms) {
    await open(page, room, { small: '1', font: 'lexend' })
    // The sign of a note stands beside its words, and what the field is for stands on one line.
    for (const note of await page.locator('.room-note').all()) {
      const [sign, words] = await note.evaluate((one) => [one.firstElementChild, one.lastElementChild].map((part) => part?.getBoundingClientRect()).map((part) => ({ left: part?.left ?? 0, right: part?.right ?? 0 })))
      expect(sign?.right, room).toBeLessThanOrEqual(words?.left ?? 0)
    }
    expect(await field(page).evaluate((one: HTMLTextAreaElement) => {
      const pen = document.createElement('canvas').getContext('2d')
      const look = getComputedStyle(one)
      if (pen) pen.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`
      return one.clientWidth - parseFloat(look.paddingLeft) - parseFloat(look.paddingRight) - (pen?.measureText(one.placeholder).width ?? Infinity)
    }), room).toBeGreaterThan(0)
  }
})

/** Opens a room with so many messages and writes five letters, and says how long the room
    took, and a letter. */
async function measure(page: Page, count: number, more: Record<string, string> = {}): Promise<{ opens: number; letter: number }> {
  await open(page, 'TST-21', { many: String(count), first: String(count), ...more })
  const took = await page.evaluate(async (many) => {
    const drawn = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    const began = performance.now()
    window.location.hash = 'room-everyone'
    while (!document.querySelector('.room-lines')?.textContent.includes(`Message ${String(many)}.`)) await drawn()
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

test('a room with 10,000 messages opens within a second', { tag: '@clock' }, async ({ page }) => {
  let took = await measure(page, 10_000)
  if (took.opens >= 1000) took = await measure(page, 10_000)
  expect(took.opens).toBeLessThan(1000)
})

test('a letter in the field shows at once, also with 10,000 messages, each an answer to the one before', { tag: '@clock' }, async ({ page }) => {
  // If a letter had all messages drawn anew before it shows, it would take longer than this.
  let took = await measure(page, 10_000, { chain: '1' })
  if (took.letter >= 100) took = await measure(page, 10_000, { chain: '1' })
  expect(took.letter).toBeLessThan(100)
})
