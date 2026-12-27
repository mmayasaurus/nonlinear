import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes } from './gallery.ts'

// "Crew and accounts" with made-up agents and no server: `gallery.html?only=crew`. Everything
// is done with the keys alone, unless a test is about the pointer.

async function open(page: Page, hash: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'crew', mode: 'light', ...look })
  // Another place after the # alone wouldn't load it anew.
  await page.goto('about:blank')
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}#${hash}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const press = async (page: Page, name: string) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
/** A line of a menu, by the first letters of its name. */
const choose = async (page: Page, agent: string, line: string) => {
  await expect(page.getByRole('menu')).toHaveCount(0)
  await press(page, `More about ${agent}`)
  await expect(page.getByRole('menu', { name: `More about ${agent}` })).toBeVisible()
  await page.getByRole('menuitem', { name: line }).focus()
  await page.keyboard.press('Enter')
}
/** Not a menu: React Aria calls the window around it a dialog, too. */
const dialog = (page: Page) => page.locator('.dialog-frame').getByRole('dialog')
const row = (page: Page, name: string) => page.locator('.crew-row').filter({ has: page.getByText(name, { exact: true }) })
const strip = (page: Page, name: string) => page.getByRole('complementary', { name: `What ${name} is working on` })
const line = (page: Page, name: string) =>
  page.locator('.settings-line').filter({ has: page.getByRole('heading', { name, exact: true }) })
const tell = (page: Page, what: string, detail?: string) =>
  page.evaluate(([name, more]) => window.dispatchEvent(new CustomEvent(name ?? '', { detail: more })), [what, detail])

const places: [hash: string, more: Record<string, string>][] = [
  ['crew/1', { retired: '1' }], ['crew/2', { paid: '1' }], ['crew/7', { off: '1' }], ['crew', { empty: '1' }], ['strips', {}],
  ['accounts', { paid: '1', asking: '1' }], ['hooks', { trouble: '1' }],
]
/** What opens each small window. */
const windows: [name: string, hash: string, open: (page: Page) => Promise<void>][] = [
  ['adding an agent', 'crew', (page) => press(page, 'Add an agent')],
  ['the menu', 'crew', (page) => press(page, 'More about agent-c')],
  ['retiring', 'crew', (page) => choose(page, 'agent-c', 'Retire…')],
  ['signing on', 'crew', (page) => choose(page, 'agent-a', 'Show how to sign on')],
  ['signing on with a folder of its own', 'crew', (page) => choose(page, 'agent-g', 'Show how to sign on')],
  ['adding an account', 'accounts', (page) => press(page, 'Add an account')],
  ['adding hooks', 'hooks', (page) => press(page, 'Add hooks… Codex, in Terminal')],
  ['taking hooks away', 'hooks', (page) => press(page, 'Take away GLM')],
]

// One light and one dark palette. `PALETTES=all` looks at every one.
const looked = process.env['PALETTES'] === 'all' ? palettes : palettes.filter(({ theme, mode }) =>
  ['fleece light', 'black-sheep dark'].includes(`${theme} ${mode}`))
for (const { theme, mode } of looked) {
  test(`${theme}, ${mode}: everything can be read, and the page has nothing to complain about`, async ({ page }) => {
    test.slow() // axe looks many times
    const said: string[] = []
    for (const [hash, more] of places) {
      await test.step(hash, async () => {
        said.push(...(await open(page, hash, { theme, mode, ...more })))
        await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${mode}`)
        await expectNoBarriers(page)
      })
    }
    for (const [name, hash, show] of windows) {
      await test.step(name, async () => {
        await open(page, hash, { theme, mode })
        await show(page)
        await expectNoBarriers(page, '.dialog-frame, .pop')
      })
    }
    expect(said).toEqual([])
  })
}

test('the crew: who is on shift, what each one does, what it runs on', async ({ page }) => {
  await open(page, 'crew', { paid: '1' })
  await expect(page.locator('.crew-row')).toHaveCount(8)
  for (const [name, ...words] of [
    ['agent-a', 'Claude', 'Tricky logic, databases', 'Working on TST-14', 'Claude, account 1', 'Just now'],
    ['agent-b', 'Stuck on TST-21', 'Codex, on a paid key', '2 min ago'],
    ['agent-d', 'Waiting on you'],
    ['agent-e', 'Quiet on TST-34'],
    ['agent-f', 'Checking TST-3'],
    ['agent-g', 'Has nothing now'],
    ['agent-h', 'Not on shift'],
  ] as const) {
    for (const one of words) await expect(row(page, name), name).toContainText(one)
  }
  await expect(page.locator('.crew-paid')).toContainText('agent-b and agent-c run on a paid key. Each request costs money')
  await expect(page.getByRole('link', { name: 'Sign in with your plan' })).toHaveAttribute('href', '#accounts')
})

test('an agent’s work opens beside the list with Enter, and the focus comes back when it closes', async ({ page }) => {
  await open(page, 'crew')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  const agent = row(page, 'agent-a').getByRole('link')
  await agent.focus()
  await page.keyboard.press('Enter')
  await expect(strip(page, 'agent-a')).toBeVisible()
  await expect(agent).toBeFocused()
  await strip(page, 'agent-a').getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await expect(agent).toBeFocused()
})

test('the strip says what there is, is 320 pixels wide everywhere, and each line opens what it names', async ({ page }) => {
  await open(page, 'strips')
  for (const box of await page.locator('.work').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))) {
    expect(box).toBe(320)
  }
  const [a, b, c, h] = ['agent-a', 'agent-b', 'agent-c', 'agent-h'].map((name) => strip(page, name))
  if (!a || !b || !c || !h) throw new Error('A strip is missing.')
  await expect(a.locator('h3')).toHaveText(['Has now', 'Also owns', 'In the last day'])
  await expect(a.getByRole('link', { name: 'Two agents can’t claim the same issue' })).toHaveAttribute('href', '#issue/TST-14')
  await expect(a).toContainText('2 of 3 shown to work')
  await expect(a).toContainText('Blocked by 3 issues')
  // The question to the owner comes before everything else.
  await expect(b.getByRole('link').first()).toHaveText('agent-b asks you somethingAnswer')
  await expect(b.getByRole('link').first()).toHaveAttribute('href', '#waiting/agent-b')
  await expect(b.locator('.flag')).toHaveText(['Stuck', 'Waiting on you', 'Overdue by 2 days', 'Flagged by you'])
  await expect(c.locator('h3')).toHaveText(['Has now', 'Is checking', 'In the last day'])
  await expect(c).toContainText('1 of 6 checks failed')
  await expect(h).toContainText('agent-h has nothing now')
  await expect(h).toContainText('Not on shift since')

  // A pull request is outside. The window itself never goes there.
  await a.getByRole('link', { name: 'Pull request 33' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.toasts')).toContainText('This would open https://example.com/pull/33')
  expect(page.url()).toContain('gallery.html')
})

test('what changes meanwhile shows: an issue goes to somebody else, in another status, and stuck', async ({ page }) => {
  await open(page, 'crew/1')
  const issue = page.getByRole('complementary').getByRole('link', { name: 'Two agents can’t claim' })
  await expect(issue).toBeVisible()
  await tell(page, 'gallery-pass')
  await expect(issue).toHaveCount(0, { timeout: 1000 })
  await expect(row(page, 'agent-a')).toContainText('Has nothing now')
  await expect(row(page, 'agent-b')).toContainText('Stuck on TST-14')
  await row(page, 'agent-b').getByRole('link').press('Enter')
  await expect(strip(page, 'agent-b').getByRole('img', { name: 'In review' })).toBeVisible()
  // Its pull request goes along with it.
  await expect(strip(page, 'agent-b')).toContainText('Pull request 33')
})

test('adding an agent with the keys alone', async ({ page }) => {
  await open(page, 'crew', { paid: '1' })
  await press(page, 'Add an agent')
  const name = dialog(page).getByRole('textbox', { name: 'Name' })
  await expect(name).toBeFocused()
  const add = dialog(page).getByRole('button', { name: /^Add/ })
  await expect(add).toBeDisabled()
  // Only faces that nobody has.
  await expect(dialog(page).getByRole('radio', { name: 'White sheep', exact: true })).toHaveCount(0)
  await expect(dialog(page).getByRole('radio', { name: 'Blue skein' })).toHaveCount(1)

  await page.keyboard.type(' Agent-A')
  await expect(dialog(page)).toContainText('agent-a is in the crew already. Choose another name.')
  await expect(add).toBeDisabled()
  await name.fill('agent k')
  await expect(add).toHaveText('Add agent k')

  await page.keyboard.press('Tab')
  await expect(dialog(page)).toContainText('Signed in with a plan')
  await page.keyboard.type('Codex')
  await expect(dialog(page)).toContainText('Runs on a paid key')
  await expect(dialog(page)).toContainText('Each request costs money.')

  await name.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'agent k is in the crew' })).toBeVisible()
  // A name with a space is still one word of the command.
  await expect(dialog(page)).toContainText("Sign on first: non --agent 'agent k' sign-on")
  await dialog(page).getByRole('button', { name: 'Done' }).press('Enter')
  // What it is follows from what it runs on.
  await expect(row(page, 'agent k').locator('.crew-family')).toHaveText('Codex')
  await expect(row(page, 'agent k')).toContainText('Not on shift')
})

test('an agent that may work in some teams only has to have one', async ({ page }) => {
  await open(page, 'crew')
  await press(page, 'Add an agent')
  await dialog(page).getByRole('textbox', { name: 'Name' }).fill('agent-k')
  await dialog(page).getByRole('radio', { name: 'Only some' }).press('Space')
  await expect(dialog(page).getByRole('button', { name: /^Add/ })).toBeDisabled()
  await dialog(page).getByRole('button', { name: /Teams/ }).press('Enter')
  await page.getByRole('option', { name: 'Testing' }).press('Enter')
  await page.keyboard.press('Escape')
  await expect(dialog(page).getByRole('button', { name: 'Add agent-k' })).toBeEnabled()
})

test('changing an agent begins with what it is, and it may keep its name', async ({ page }) => {
  await open(page, 'crew')
  await choose(page, 'agent-a', 'Change it')
  await expect(page.getByRole('dialog', { name: 'Change agent-a' })).toBeVisible()
  await expect(dialog(page).getByRole('textbox', { name: 'Name' })).toHaveValue('agent-a')
  await expect(dialog(page).getByRole('radio', { name: 'White sheep', exact: true })).toBeChecked()
  await dialog(page).getByRole('textbox', { name: 'Good at' }).fill('Quiet work')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(row(page, 'agent-a')).toContainText('Quiet work')
})

test('how to sign on: one text to paste, or a command first if the account has a folder of its own', async ({ page }) => {
  // The Mac's own clipboard belongs to whoever sits at it.
  await page.addInitScript(() => {
    const kept: string[] = []
    Object.assign(window, { kept })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string) => (kept.push(text) > 2 ? Promise.reject(new Error('No')) : Promise.resolve()),
      },
    })
  })
  const kept = () => page.evaluate(() => (window as unknown as { kept: string[] }).kept)
  await open(page, 'crew')
  await choose(page, 'agent-a', 'Show how to sign on')
  await expect(page.getByRole('dialog', { name: 'How agent-a signs on' })).toBeVisible()
  await press(page, 'Copy the text')
  await expect(button(page, 'Copied')).toBeFocused()
  expect(await kept()).toEqual([
    'In Nonlinear, where our issues are, your name is agent-a.\n' +
      'Sign on first: non --agent agent-a sign-on\n' +
      'Then see what you could do: non --agent agent-a next\n' +
      'For everything else: non --help',
  ])
  await page.keyboard.press('Escape')
  await expect(button(page, 'More about agent-a')).toBeFocused()

  await choose(page, 'agent-g', 'Show how to sign on')
  await expect(dialog(page)).toContainText('An ordinary session of Claude would run on Claude, account 1.')
  await press(page, 'Copy the command')
  await expect(button(page, 'Copied')).toBeVisible()
  expect((await kept())[1]).toBe('non --agent agent-g run -- claude')
  // If it can't be copied, it says so, and what to do instead.
  await press(page, 'Copy the message')
  await expect(page.getByRole('alert')).toHaveText('It couldn’t be copied. Select the text and press ⌘C.')
  await expect(button(page, 'Copy the message')).toBeVisible()
})

test('retiring asks first and says what becomes of its issues, and it can come back', async ({ page }) => {
  await open(page, 'crew')
  await choose(page, 'agent-a', 'Retire…')
  await expect(dialog(page)).toContainText('agent-a is working on TST-14. It goes back to To do')
  await expect(dialog(page)).toContainText('TST-35 loses its owner.')
  await page.keyboard.press('Escape')
  await expect(row(page, 'agent-a')).toHaveCount(1)
  await expect(button(page, 'More about agent-a')).toBeFocused()

  await choose(page, 'agent-c', 'Retire…')
  await expect(dialog(page)).toContainText('It is checking TST-20. Somebody else has to do that then.')
  await page.keyboard.press('Escape')
  await choose(page, 'agent-g', 'Retire…')
  await expect(dialog(page)).toContainText('agent-g has no issue now, so none goes back to To do.')
  await press(page, 'Retire agent-g')
  await expect(row(page, 'agent-g')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Retired' })).toContainText('agent-gRetired just now.')
  await press(page, 'Bring back agent-g')
  await expect(row(page, 'agent-g')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Retired' })).toHaveCount(0)
})

test('while Nonlinear doesn’t answer, everything can be read and nothing changed', async ({ page }) => {
  const why = 'Not while Nonlinear doesn’t answer'
  await open(page, 'crew', { off: '1', retired: '1' })
  for (const name of ['Add an agent', 'Bring back agent-i']) {
    await press(page, name)
    await expect(page.getByRole('tooltip')).toHaveText(why)
  }
  await expect(dialog(page)).toHaveCount(0)
  await press(page, 'More about agent-a')
  for (const name of ['Change it', 'Retire…']) {
    await expect(page.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByRole('menuitem', { name })).toContainText(why)
  }
  await page.getByRole('menuitem', { name: 'Show how to sign on' }).press('Enter')
  await expect(dialog(page)).toContainText('non --agent agent-a sign-on')
  for (const [hash, name] of [['accounts', 'Sign in… Gemini, in Antigravity'], ['hooks', 'Add hooks… Codex, in Terminal']] as const) {
    await open(page, hash, { off: '1' })
    await press(page, name)
    await expect(page.getByRole('tooltip')).toHaveText(why)
  }
})

test('an account counts as signed in only once its program says so', async ({ page }) => {
  await open(page, 'accounts', { paid: '1' })
  const codex = line(page, 'Codex')
  await expect(codex).toContainText('Runs on a paid key')
  await press(page, 'Sign in… Codex')
  await expect(codex).toContainText('OpenAI’s own sign-in is open in Terminal')
  await expect(codex).toContainText('Until then each request still costs money.')
  await expect(codex).not.toContainText('Signed in with a plan')
  await tell(page, 'gallery-signed-in', 'Codex')
  await expect(codex).toContainText('Signed in with a plan')
  await expect(line(page, 'Gemini, in Antigravity')).toContainText('agent-e can’t start until you sign in.')
  await expect(line(page, 'GLM')).toContainText('You put it in yourself, so Nonlinear can’t check it.')
  // There is nowhere to write a password or a key.
  await expect(page.locator('input, textarea')).toHaveCount(0)
})

test('adding an account: its name goes along with the program until somebody writes one', async ({ page }) => {
  await open(page, 'accounts')
  await press(page, 'Add an account')
  const name = dialog(page).getByRole('textbox')
  await expect(name).toHaveCount(1)
  await expect(name).toHaveAccessibleName('What do you want to call it?')
  await expect(name).toHaveValue('Claude, account 3')
  await expect(dialog(page).getByRole('radio', { name: 'Gemini, in Antigravity' })).toBeDisabled()
  await dialog(page).getByRole('radio', { name: 'Claude' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(name).toHaveValue('Codex, account 2')
  await page.keyboard.press('ArrowDown')
  await expect(name).toHaveValue('GLM, account 2')
  await expect(button(page, 'Add it')).toBeEnabled()
  await name.fill('codex')
  await expect(dialog(page)).toContainText('You have one with this name. Choose another.')
  await name.fill('For the weekend')
  await dialog(page).getByRole('radio', { name: 'GLM' }).focus()
  await page.keyboard.press('ArrowUp')
  await expect(name).toHaveValue('For the weekend')
  await press(page, 'Add and sign in…')
  await expect(line(page, 'For the weekend')).toContainText('OpenAI’s own sign-in is open in Terminal')
})

test('hooks: the file and the exact lines first, and nothing before a yes', async ({ page }) => {
  await open(page, 'hooks', { trouble: '1' })
  const codex = line(page, 'Codex, in Terminal')
  await press(page, 'Add hooks… Codex, in Terminal')
  await expect(dialog(page)).toContainText('~/.codex/hooks.json')
  await expect(dialog(page).locator('.hooks-line')).toHaveCount(4)
  await expect(dialog(page).locator('.hooks-line').first()).toContainText('"command": "non hook --program codex"')
  await expect(dialog(page)).toContainText('type /hooks in Codex and approve them')
  await press(page, 'Not now')
  await expect(codex).toContainText('No hooks yet')
  await expect(button(page, 'Add hooks… Codex, in Terminal')).toBeFocused()

  await press(page, 'Add hooks… Codex, in Terminal')
  await press(page, 'Add the four lines')
  await expect(codex).toContainText('No sign from Codex yet')
  await expect(codex.getByRole('listitem').first()).toHaveText('In Codex, type /hooks.')
  await expect(line(page, 'Codex, the app').getByRole('listitem').first()).toHaveText('In the Codex app, open Settings, then Hooks.')

  await press(page, 'Take away Claude, account 1')
  await expect(dialog(page)).toContainText('These four lines go out of its settings')
  await page.keyboard.press('Escape')
  await expect(line(page, 'Claude, account 1')).toContainText('Works. Last sign')
  // A file that can't be read is named, and left alone.
  await expect(line(page, 'GLM')).toContainText('The file is ~/glm/settings.json. Nonlinear has changed nothing in it.')
  await expect(line(page, 'GLM').getByRole('button')).toHaveText('Look again')
})

test('until the lines are there, nobody can say yes to them', async ({ page }) => {
  await open(page, 'hooks', { looking: '1' })
  await press(page, 'Add hooks… Codex, in Terminal')
  await expect(button(page, 'One moment')).toBeDisabled()
})

test('in the smallest window nothing is cut off, also with the longest names', async ({ page }) => {
  test.slow()
  await page.setViewportSize({ width: 960, height: 640 })
  for (const [hash, more] of [...places, ['crew/1', { long: '1' }], ['crew/2', { long: '1' }], ['crew', { long: '1' }]] as const) {
    if (hash === 'strips') continue // four beside each other are only in the gallery
    await test.step(`${hash} ${JSON.stringify(more)}`, async () => {
      await open(page, hash, more)
      expect(await cutOff(page)).toEqual([])
      expect(await tooSmall(page)).toEqual([])
    })
  }
  for (const [name, hash, show] of windows) {
    await test.step(name, async () => {
      await open(page, hash)
      await show(page)
      expect(await cutOff(page)).toEqual([])
    })
  }
})

/** Words that are wider than what they stand in, where nothing scrolls. */
function cutOff(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('body, body *')]
      .filter((one) => {
        if (one.closest('.unseen, svg, input, [aria-hidden=true]') || one.clientWidth <= 1) return false
        return one.scrollWidth - one.clientWidth > 1
      })
      .map((one) => `${String(one.scrollWidth - one.clientWidth)} pixels: ${one.outerHTML.slice(0, 160)}`),
  )
}

/** What can be pressed and is less than 24 by 24 pixels. */
function tooSmall(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('main :is(button, a, [role=link])')]
      .filter((one) => {
        const { width, height } = one.getBoundingClientRect()
        return one.checkVisibility() && (width < 24 || height < 24)
      })
      .map((one) => one.outerHTML.slice(0, 160)),
  )
}
