import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, palettes, pointAt, twice, twoPalettes, until } from './gallery.ts'
import { isOnlySlow } from './said.ts'

// "Crew" with made-up agents and no server: `gallery.html?only=crew`. Everything
// is done with the keys alone, unless a test is about the pointer.

async function open(page: Page, hash: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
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
  await agentLine(page, agent).press('Shift+F10')
  await expect(page.getByRole('menu', { name: `More about ${agent}` })).toBeVisible()
  await page.getByRole('menuitem', { name: line }).focus()
  await page.keyboard.press('Enter')
}
/** Not a menu: React Aria calls the window around it a dialog, too. */
const dialog = (page: Page) => page.locator('.dialog-frame').getByRole('dialog')
const row = (page: Page, name: string) => page.locator('.crew-row').filter({ has: page.getByText(name, { exact: true }) })
const agentLine = (page: Page, name: string) => row(page, name).locator('.crew-line')
// The open strip still updates behind the edit dialog.
const strengthsInStrip = (page: Page, name: string) => page.locator(`.work-strip[aria-label="What ${name} is working on"] .work-strengths`)
const strip = (page: Page, name: string) => page.getByRole('complementary', { name: `What ${name} is working on` })
const line = (page: Page, name: string) =>
  page.locator('.settings-line').filter({ has: page.getByRole('heading', { name, exact: true }) })
const tell = (page: Page, what: string, detail?: string) =>
  page.evaluate(([name, more]) => window.dispatchEvent(new CustomEvent(name ?? '', { detail: more })), [what, detail])
/** What the page was asked to do, by its handlers. */
const did = (page: Page) => page.evaluate(() => (window as unknown as { did?: unknown[] }).did ?? [])
/** Only what was asked with these words. */
const didOnly = async (page: Page, what: string) =>
  (await did(page)).filter((one) => (Array.isArray(one) ? one[0] : one) === what)
/** The made-up server says yes, or says no with these words. Only with `wait`. */
const answer = (page: Page, no?: string) => tell(page, 'gallery-answer', no)
/** After a button has become another one, the keys rest for 0.4 seconds, and nothing on the
    page says when that is over. This lets that time go by for the page. Only with
    `page.clock.install()`. */
const rested = (page: Page) => page.clock.runFor(450)
/** While this runs, no time goes by for the page: a key that rests still rests at its end.
    Afterwards the rest is over. Only with `page.clock.install()`. */
async function meanwhile(page: Page, does: () => Promise<void>) {
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
  await does()
  await page.clock.runFor(450)
  await page.clock.resume()
}
/** Sends the form however that is done. While its button is off or at work, Enter and a press
    do nothing by themselves. This asks the form itself, as a program beside the page could. */
const sendForm = (page: Page) =>
  page.locator('form.agent-form').evaluate((form) => {
    ;(form as HTMLFormElement).requestSubmit()
  })
/** A press that was held back says so on the console. */
const sayHeld = (page: Page) =>
  page.addInitScript(() => {
    window.addEventListener('nonlinear-press-held', (event) => {
      const { why, on } = (event as CustomEvent<{ why: string; on: string }>).detail
      console.info(`A press was held back (${why}): ${on}`)
    })
  })

const places: [hash: string, more: Record<string, string>][] = [
  ['crew/1', { retired: '1' }], ['crew/2', { paid: '1' }], ['crew/7', { off: '1' }], ['crew', { empty: '1' }], ['strips', {}],
  ['accounts', { paid: '1', asking: '1' }], ['accounts', { unknown: '1', missing: '1' }], ['hooks', { trouble: '1', oldsign: '1' }],
  ['hooks', { old: '1' }], ['crew/1', { first: '1' }],
]
/** What opens each small window. */
const windows: [name: string, hash: string, open: (page: Page) => Promise<void>, more?: Record<string, string>][] = [
  ['adding an agent', 'crew', (page) => press(page, 'Add an agent')],
  ['the menu', 'crew', (page) => press(page, 'More about agent-c')],
  ['retiring', 'crew', (page) => choose(page, 'agent-c', 'Retire…')],
  ['signing on', 'crew', (page) => choose(page, 'agent-a', 'Sign-on instructions')],
  ['signing on before the link is made', 'crew', (page) => choose(page, 'agent-a', 'Sign-on instructions'), { 'no-link': '1' }],
  ['signing on with a folder of its own', 'crew', (page) => choose(page, 'agent-g', 'Sign-on instructions')],
  ['adding an account', 'accounts', (page) => press(page, 'Add an account')],
  ['adding hooks', 'hooks', (page) => press(page, 'Enable activity updates for Codex, in Terminal')],
  ['adding hooks over old ones', 'hooks', (page) => press(page, 'Enable activity updates for Codex, in Terminal'), { old: '1' }],
  ['taking hooks away', 'hooks', (page) => press(page, 'Remove activity updates from GLM')],
  ['a no of the server', 'accounts', async (page) => {
    await press(page, 'Add an account')
    await press(page, 'Next')
    await press(page, 'Add and sign in…')
    await answer(page, 'Its folder couldn’t be made: the disk is full.')
    await expect(dialog(page).getByRole('alert')).toBeVisible()
  }, { wait: '1' }],
]

// One light and one dark palette. `PALETTES=all` looks at every one.
const looked = process.env['PALETTES'] === 'all' ? palettes : twoPalettes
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
    for (const [name, hash, show, more] of windows) {
      await test.step(name, async () => {
        await open(page, hash, { theme, mode, ...more })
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
    ['agent-a', 'Claude', 'Working on TST-14', 'Claude, account 1', 'Just now'],
    ['agent-b', 'Stuck on TST-21', 'Codex, on a paid key', '2 min ago'],
    ['agent-d', 'Waiting on you'],
    ['agent-e', 'Quiet on TST-34'],
    ['agent-f', 'Checking TST-3'],
    ['agent-g', 'Has nothing now'],
    ['agent-h', 'Not on shift'],
  ] as const) {
    for (const one of words) await expect(row(page, name), name).toContainText(one)
  }
  // agent-f runs on a key from a plan. That costs nothing more, whatever its program calls it.
  await expect(page.locator('.crew-paid')).toContainText('agent-b and agent-c run on a paid key. Each request costs money')
  await expect(page.getByRole('link', { name: 'Sign in with your plan' })).toHaveAttribute('href', '#accounts')
  // The page's own name stands at the top, with no top tabs.
  await expect(page.getByRole('heading', { name: 'Crew', level: 1 })).toBeVisible()
  await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)
})

test('an agent’s work opens beside the list with Enter, and the focus comes back when it closes', async ({ page }) => {
  await open(page, 'crew', { many: '1' })
  await expect(page.getByRole('complementary')).toHaveCount(0)
  const agent = row(page, 'agent-a').getByRole('link')
  await agent.focus()
  await page.keyboard.press('Enter')
  await expect(strip(page, 'agent-a')).toBeVisible()
  await expect(agent).toBeFocused()
  // Another agent's work begins at its top, wherever the last one was left.
  const scrolled = () => page.locator('.work-all').evaluate((one) => one.scrollTop)
  await page.locator('.work-all').evaluate((one) => {
    one.scrollTo(0, 400)
  })
  expect(await scrolled()).toBe(400)
  await row(page, 'agent-b').getByRole('link').press('Enter')
  await expect(strip(page, 'agent-b')).toBeVisible()
  // This one is as long, so nothing but a new beginning brings it to its top.
  expect(await page.locator('.work-all').evaluate((one) => one.scrollHeight - one.clientHeight)).toBeGreaterThan(400)
  expect(await scrolled()).toBe(0)
  // The row that is open says so through its link.
  await expect(row(page, 'agent-b').getByRole('link')).toHaveAttribute('aria-current', 'page')
  await expect(row(page, 'agent-a').getByRole('link')).not.toHaveAttribute('aria-current')
  await strip(page, 'agent-b').getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('complementary')).toHaveCount(0)
  await expect(row(page, 'agent-b').getByRole('link')).toBeFocused()
})

test('the strip says what there is, is 320 pixels wide everywhere, and each line opens what it names', async ({ page }) => {
  await open(page, 'strips')
  await expect(page.locator('.work-strip')).toHaveCount(4)
  for (const box of await page.locator('.work-strip').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().width))) {
    expect(box).toBe(320)
  }
  const [a, b, c, h] = ['agent-a', 'agent-b', 'agent-c', 'agent-h'].map((name) => strip(page, name))
  if (!a || !b || !c || !h) throw new Error('A strip is missing.')
  await expect(a.locator('h3')).toHaveText(['Claimed', 'Also owns', 'In the last day'])
  await expect(a.getByRole('link', { name: 'Two agents can’t claim the same issue' })).toHaveAttribute('href', '#issue/TST-14')
  await expect(a).toContainText('2 of 3 shown to work')
  await expect(a).toContainText('Blocked by 3 issues')
  // The question to the owner comes before everything else.
  await expect(b.getByRole('link').first()).toHaveText('agent-b asks you somethingAnswer')
  await expect(b.getByRole('link').first()).toHaveAttribute('href', '#waiting/agent-b')
  await expect(b.locator('.flag')).toHaveText(['Stuck', 'Waiting on you', 'Overdue by 2 days', 'Flagged by you'])
  await expect(c.locator('h3')).toHaveText(['Claimed', 'Checking', 'In the last day'])
  await expect(c).toContainText('1 of 6 checks failed')
  await expect(h).toContainText('agent-h has no claims')
  // Not "since": nobody knows when its shift ended.
  await expect(h).toContainText(/Not on shift\. Last heard from (at \d|yesterday at )/)
  await expect(h).toContainText(/TST-9, let go (at \d|yesterday)/)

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
  // It still owns TST-35. What it only owns, it doesn't have now: the list and the strip say the same.
  await expect(row(page, 'agent-a')).toContainText('Has nothing now')
  await expect(strip(page, 'agent-a')).toContainText('agent-a has no claims')
  await expect(strip(page, 'agent-a').locator('h3').first()).toHaveText('Also owns')
  await expect(row(page, 'agent-b')).toContainText('Stuck on TST-14')
  await row(page, 'agent-b').getByRole('link').press('Enter')
  await expect(strip(page, 'agent-b').getByRole('img', { name: 'In review' })).toBeVisible()
  // Its pull request goes along with it.
  await expect(strip(page, 'agent-b')).toContainText('Pull request 33')
})

test('adding an agent with the keys alone, and nothing that was written is lost on the way', async ({ page }) => {
  await page.clock.install()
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
  await dialog(page).getByRole('textbox', { name: 'Strengths' }).fill('Quiet work')
  await dialog(page).getByRole('radio', { name: 'Blue skein' }).press('Space')

  // Esc that only takes back what an input method proposes isn't meant for the window.
  await name.evaluate((one) => {
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    Object.defineProperty(key, 'keyCode', { value: 229 })
    one.dispatchEvent(key)
  })
  await expect(dialog(page)).toBeVisible()
  // The real Esc closes it, and what was written is kept. The button says so.
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, 'Add an agent')).toHaveCount(0)
  await press(page, 'Resume adding an agent')
  await expect(name).toHaveValue('agent k')
  await expect(dialog(page).getByRole('radio', { name: 'Blue skein' })).toBeChecked()

  await name.press('Tab')
  await expect(dialog(page)).toContainText('Signed in with a plan')
  // No letter changes what it runs on while the list is closed.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option', { name: 'Claude, account 1' })).toBeFocused()
  await page.keyboard.type('Codex')
  await expect(page.getByRole('option', { name: /^Codex/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toContainText('Uses a paid key')
  await expect(dialog(page)).toContainText('Each request costs money.')
  // The form offers this link when the account can't be used as it is. It leads away, and loses nothing.
  await dialog(page).getByRole('link', { name: 'Sign in with your plan' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Codex', exact: true })).toBeVisible()
  await page.goBack()
  await press(page, 'Resume adding an agent')
  await expect(dialog(page).getByRole('textbox', { name: 'Strengths' })).toHaveValue('Quiet work')
  await expect(dialog(page).getByRole('button', { name: /Account/ })).toContainText('Codex')

  // Enter twice: the second one was meant for the form. What comes up in its place has no
  // button under it.
  await name.focus()
  await meanwhile(page, async () => {
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'agent k is in the crew' })).toBeVisible()
  })
  await expect(page.getByRole('dialog', { name: 'agent k is in the crew' })).toBeVisible()
  expect(await did(page)).toEqual([
    ['add', { name: 'agent k', family: 'Codex', portrait: 'skein-blue', strengths: 'Quiet work', account: 'Codex', teams: [] }],
  ])
  // A name with a space is still one word of the command. And what it costs stands here too.
  await expect(dialog(page)).toContainText("Sign on first: non --agent='agent k' sign-on")
  await expect(dialog(page)).toContainText('Uses a paid keyEach request costs money.')
  await dialog(page).getByRole('button', { name: 'Done' }).press('Enter')
  // The focus is on the line of the new agent. What it is follows from what it runs on.
  await expect(row(page, 'agent k').getByRole('link')).toBeFocused()
  await expect(row(page, 'agent k').locator('.there-name small')).toHaveText('Codex')
  await expect(row(page, 'agent k')).toContainText('Not on shift')
  // It is saved, so nothing is left to go on writing.
  await expect(button(page, 'Add an agent')).toBeVisible()
})

test('nobody is put on an account that costs money, or that can’t start, without choosing it', async ({ page }) => {
  await open(page, 'crew', { paidfirst: '1' })
  await press(page, 'Add an agent')
  const runsOn = dialog(page).getByRole('button', { name: /Account/ })
  await expect(runsOn).toContainText('Claude, account 1')
  // The open list says what costs money, before anything is picked.
  await runsOn.press('Enter')
  await expect(page.getByRole('option', { name: /^Codex/ })).toContainText('Uses a paid key. Each request costs money.')
  await expect(page.getByRole('option', { name: /^Gemini/ })).toContainText('Not signed in')
  await expect(page.getByRole('option', { name: /^No accounts yet/ })).toBeVisible()
  await page.keyboard.press('Escape')

  await open(page, 'crew', { noplan: '1' })
  await press(page, 'Add an agent')
  await dialog(page).getByRole('textbox', { name: 'Name' }).fill('agent-k')
  await expect(dialog(page).getByRole('button', { name: /Account/ })).toContainText('Choose an account')
  await expect(dialog(page)).toContainText('None of your accounts is signed in with a plan.')
  // "Add" says why it does nothing.
  await page.keyboard.press('Enter')
  await press(page, 'Add agent-k')
  await expect(page.getByRole('tooltip')).toHaveText('Choose an account first')
  expect(await did(page)).toEqual([])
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
  await press(page, 'Add agent-k')
  expect(await did(page)).toEqual([[
    'add', { name: 'agent-k', family: 'Claude', portrait: 'sheep-tan-face', strengths: '', account: 'Claude, account 1', teams: ['TST'] },
  ]])
})

test('an agent whose teams are in the trash is no agent of every team, and can be changed all the same', async ({ page }) => {
  await open(page, 'crew', { trashed: '1' })
  const some = dialog(page).getByRole('radio', { name: 'Only some' })
  // One of its teams is there, and one isn't.
  await choose(page, 'agent-a', 'Edit')
  await expect(some).toBeChecked()
  await expect(dialog(page)).toContainText('OLD is in the trash. When it comes back, it may work there too.')
  // Without its tick it lacks a team because of that, and not because of the trash. Nothing is
  // saved yet, and it goes on working in Testing.
  await dialog(page).getByRole('button', { name: /Teams/ }).press('Enter')
  await page.getByRole('option', { name: 'Testing' }).press('Enter')
  await page.keyboard.press('Escape')
  await expect(dialog(page).getByRole('button', { name: /Teams/ })).toContainText('Choose at least one')
  await expect(dialog(page)).not.toContainText('in the trash')
  await expect(button(page, 'Save')).toBeDisabled()
  await press(page, 'Cancel')
  await expect(dialog(page)).toHaveCount(0)

  await choose(page, 'agent-b', 'Edit')
  await expect(some).toBeChecked()
  await expect(dialog(page)).toContainText('It can’t work anywhere now, because OLD and BIN are in the trash. Choose another team.')
  // In the smallest window that hint is below the edge, so the foot says it as well.
  await expect(dialog(page).locator('.dialog-foot')).toContainText('It can’t work anywhere now.')
  // Something else about it can be changed, and its teams stay out of that.
  await dialog(page).getByRole('textbox', { name: 'Strengths' }).fill('Quiet work')
  await press(page, 'Save')
  await expect(dialog(page)).toHaveCount(0)
  // "Every team" is a change, although no team shows before it and none after.
  await choose(page, 'agent-b', 'Edit')
  await dialog(page).getByRole('radio', { name: 'Every team' }).press('Space')
  await press(page, 'Save')
  await expect(dialog(page)).toHaveCount(0)
  const changes = await didOnly(page, 'change')
  expect(changes).toEqual([
    ['change', [expect.objectContaining({ field: 'strengths', to: 'Quiet work' })]],
    ['change', [{ field: 'teams', from: [], to: [] }]],
  ])
})

test('a form that the server says no to stays as it is, and can be sent again', async ({ page }) => {
  await open(page, 'crew', { wait: '1' })
  await press(page, 'Add an agent')
  const name = dialog(page).getByRole('textbox', { name: 'Name' })
  await name.fill('agent-k')
  // "Cancel" saves nothing, and keeps what was written.
  await press(page, 'Cancel')
  await expect(dialog(page)).toHaveCount(0)
  expect(await did(page)).toEqual([])
  await press(page, 'Resume adding an agent')
  await expect(name).toHaveValue('agent-k')

  // While it is on its way: no second time, no way out by Esc, and no red word if the new
  // agent arrives before the answer does.
  await press(page, 'Add agent-k')
  await sendForm(page)
  await tell(page, 'gallery-joins', 'agent-k')
  await expect(row(page, 'agent-k')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page)).not.toContainText('is in the crew already')
  expect(await didOnly(page, 'add')).toHaveLength(1)

  // A no can be about anything. It stands at the foot, and the button stays on.
  await answer(page, 'There is no team WEB any more.')
  await expect(dialog(page).locator('.dialog-foot').getByRole('alert')).toHaveText('There is no team WEB any more.')
  // It is about this form, as it was sent: not about another question, and not about the next try.
  await press(page, 'Cancel')
  await choose(page, 'agent-b', 'Retire…')
  await expect(dialog(page)).toContainText('agent-b is working on TST-21.')
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(agentLine(page, 'agent-b')).toBeFocused()
  // Two values are over as well when their form closes. What was written is still there.
  await choose(page, 'agent-c', 'Edit')
  const good = dialog(page).getByRole('textbox', { name: 'Strengths' })
  await good.fill('Quiet work')
  await good.press('Enter')
  await tell(page, 'gallery-changed', 'Loud work')
  await expect(page.getByRole('alertdialog')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await press(page, 'Cancel')
  await choose(page, 'agent-c', 'Resume draft')
  await expect(good).toHaveValue('Quiet work')
  await expect(name).toBeFocused()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(agentLine(page, 'agent-c')).toBeFocused()
  await press(page, 'Resume adding an agent')
  await expect(name).toHaveValue('agent-k')
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  await name.fill('agent-m')
  await expect(button(page, 'Add agent-m')).toBeEnabled()
  await press(page, 'Add agent-m')
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)
  expect(await didOnly(page, 'add')).toHaveLength(2)
  // Nonlinear stops answering: what was written stays, and Enter sends nothing.
  await answer(page, 'The disk is full.')
  await tell(page, 'gallery-off')
  await sendForm(page)
  expect(await didOnly(page, 'add')).toHaveLength(2)
  await expect(name).toHaveValue('agent-m')
})

test('words typed while saving an agent go on from what was saved, even after another window changes it', async ({ page }) => {
  await open(page, 'crew/1', { wait: '1' })
  await choose(page, 'agent-a', 'Edit')
  const good = dialog(page).getByRole('textbox', { name: 'Strengths' })
  await good.fill('Quiet work')
  await good.press('Enter')
  await good.fill('Quiet work and more')
  await answer(page)
  await expect(dialog(page)).toHaveCount(0)
  await tell(page, 'gallery-strengths', 'agent-a')
  await expect(strengthsInStrip(page, 'agent-a')).toHaveText('Whatever comes')
  await choose(page, 'agent-a', 'Resume draft')
  await expect(good).toHaveValue('Quiet work and more')
  await good.press('Enter')
  expect((await did(page)).at(-1)).toEqual(['change', [{ field: 'strengths', from: 'Quiet work', to: 'Quiet work and more' }]])
  await tell(page, 'gallery-changed', 'Whatever comes')
  await expect(page.getByRole('alertdialog')).toContainText('It was “Quiet work” when you started.')
})

test('a form that went with its page takes nobody back who has opened another one since', async ({ page }) => {
  await page.clock.install()
  await open(page, 'crew', { wait: '1' })
  await page.clock.pauseAt(Date.now() + 60_000)
  const name = dialog(page).getByRole('textbox', { name: 'Name' })
  const change = async (agent: string) => {
    await agentLine(page, agent).press('Shift+F10')
    await page.getByRole('menuitem', { name: 'Edit' }).focus()
    await page.keyboard.press('Enter')
    await expect(name).toHaveValue(agent)
  }
  await change('agent-a')
  await until(page, () => expect(name).toBeFocused({ timeout: 100 }))
  await page.clock.runFor(50)
  // From here no picture comes, as on a Mac that is very busy. React Aria gives the focus back only
  // with the next one, and that is for both forms at once then.
  await page.evaluate(() => { window.location.hash = 'accounts' })
  await expect(line(page, 'Codex')).toBeVisible()
  await page.goBack()
  await change('agent-b')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.pop')).toHaveCount(0)
  await page.clock.runFor(100)
  await expect(agentLine(page, 'agent-b')).toBeFocused()
})

test('changing an agent asks only for what was changed here, and says so if somebody else was faster', async ({ page }) => {
  await page.clock.install()
  // A page that doesn't drop the last answer when its window closes or sends again. The form has to know by itself
  // what an answer is about.
  await open(page, 'crew/1', { wait: '1', careless: '1' })
  await choose(page, 'agent-a', 'Edit')
  await expect(page.getByRole('dialog', { name: 'Change agent-a' })).toBeVisible()
  const name = dialog(page).getByRole('textbox', { name: 'Name' })
  const good = dialog(page).getByRole('textbox', { name: 'Strengths' })
  await expect(name).toHaveValue('agent-a')
  await expect(dialog(page).getByRole('radio', { name: 'White sheep', exact: true })).toBeChecked()

  // Somebody else gives it other strengths while the form is open. The form doesn't put the old ones back.
  await tell(page, 'gallery-strengths', 'agent-a')
  await expect(strengthsInStrip(page, 'agent-a')).toHaveText('Whatever comes')
  await name.fill('agent-n')
  await name.press('Enter')
  expect(await did(page)).toEqual([['change', [{ field: 'name', from: 'agent-a', to: 'agent-n' }]]])
  await answer(page)
  await expect(dialog(page)).toHaveCount(0)
  await expect(strengthsInStrip(page, 'agent-n')).toHaveText('Whatever comes')

  // The same thing changed by both: the server changes nothing, and both values are shown.
  await choose(page, 'agent-n', 'Edit')
  await good.fill('Quiet work')
  await good.press('Enter')
  await tell(page, 'gallery-changed', 'Loud work')
  const both = page.getByRole('alertdialog', { name: 'agent-n’s strengths changed', exact: true })
  await expect(both).toContainText('It was “Whatever comes” when you started.')
  // Closed without an answer, and sent again: the same answer is shown again.
  await page.keyboard.press('Escape')
  await expect(both).toHaveCount(0)
  await good.press('Enter')
  await tell(page, 'gallery-changed', 'Loud work')
  await expect(both).toBeVisible()
  await both.getByRole('button', { name: 'Use “Quiet work”' }).press('Enter')
  expect((await did(page)).at(-1)).toEqual(['change', [{ field: 'strengths', from: 'Loud work', to: 'Quiet work' }]])
  await answer(page)
  await expect(strengthsInStrip(page, 'agent-n')).toHaveText('Quiet work')

  // The answer comes while somebody looks at another page. So the form and the two values come
  // up in the same moment, and both can be used: Esc closes one after the other.
  await choose(page, 'agent-n', 'Edit')
  await good.fill('Calm work')
  await good.press('Enter')
  await page.evaluate(() => { window.location.hash = 'accounts' })
  await expect(line(page, 'Codex')).toBeVisible()
  await tell(page, 'gallery-changed', 'Fast work')
  await page.goBack()
  // It is about agent-n, and about nobody else.
  await choose(page, 'agent-b', 'Edit')
  await expect(good).toHaveValue('Imports, data clean-up')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(agentLine(page, 'agent-b')).toBeFocused()
  await choose(page, 'agent-n', 'Resume draft')
  await expect(both).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(both).toHaveCount(0)
  await expect(good).toHaveValue('Calm work')
  await good.press('Enter')
  await answer(page)
  await expect(strengthsInStrip(page, 'agent-n')).toHaveText('Calm work')

  // It is retired while its form is open: the form says so, and the words have a place afterwards.
  await choose(page, 'agent-n', 'Edit')
  await name.fill('agent-o')
  await good.fill('Any work')
  await good.press('Enter')
  await tell(page, 'gallery-changed', 'Old work')
  await expect(both).toBeVisible()
  const sent = (await didOnly(page, 'change')).length
  await tell(page, 'gallery-retires', 'agent-n')
  // Whoever chooses now is told why nothing is sent.
  await both.getByRole('button', { name: 'Use “Any work”' }).press('Enter')
  await expect(both).toHaveCount(0)
  expect(await didOnly(page, 'change')).toHaveLength(sent)
  await expect(dialog(page).getByRole('alert')).toHaveText('agent-n was retired meanwhile. What you wrote is kept.')
  await press(page, 'Save')
  await expect(page.getByRole('tooltip')).toHaveText('This agent is retired')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('a new name for agent-n, which is retired now')
  await expect(lost).toContainText('agent-o')
  // When it is back, its menu leads to those words again.
  await press(page, 'Reactivate agent-n')
  await answer(page)
  await expect(lost).toHaveCount(0)
  await rested(page)
  await choose(page, 'agent-n', 'Resume draft')
  await expect(name).toHaveValue('agent-o')
  await expect(both).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(both).toHaveCount(0)
  // Nonlinear stops answering while two values are shown. What is chosen is kept, and not sent.
  await name.press('Enter')
  expect((await did(page)).at(-1)).toEqual(['change', [
    { field: 'name', from: 'agent-n', to: 'agent-o' }, { field: 'strengths', from: 'Old work', to: 'Any work' },
  ]])
  await tell(page, 'gallery-changed', 'New work')
  await expect(both).toBeVisible()
  await tell(page, 'gallery-off')
  await both.getByRole('button', { name: 'Use “Any work”' }).press('Enter')
  await expect(dialog(page).getByRole('status')).toHaveText('Nothing was sent. Your choices are still here. Save again when Nonlinear responds.')
  expect(await didOnly(page, 'change')).toHaveLength(sent + 1)
  await expect(good).toHaveValue('Any work')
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
  await choose(page, 'agent-a', 'Sign-on instructions')
  await expect(page.getByRole('dialog', { name: 'How agent-a signs on' })).toBeVisible()
  await press(page, 'Copy the text')
  await expect(button(page, 'Copied')).toBeFocused()
  // With "=", so that a name that looks like an option is still a name.
  expect(await kept()).toEqual([
    'In Nonlinear, where our issues are, your name is agent-a.\n' +
      'Start every Nonlinear command with non --agent=agent-a\n' +
      'Sign on first: non --agent=agent-a sign-on\n' +
      'Then see what you could do: non --agent=agent-a next\n' +
      'For everything else: non --agent=agent-a --help',
  ])
  await page.keyboard.press('Escape')
  await expect(agentLine(page, 'agent-a')).toBeFocused()

  await choose(page, 'agent-g', 'Sign-on instructions')
  await expect(dialog(page)).toContainText('An ordinary session of Claude would run on Claude, account 1.')
  await press(page, 'Copy the command')
  await expect(button(page, 'Copied')).toBeVisible()
  expect((await kept())[1]).toBe('non --agent=agent-g run -- claude')
  // If it can't be copied, it says so, and what to do instead.
  await press(page, 'Copy the message')
  await expect(page.getByRole('alert')).toHaveText('Couldn’t copy. Select the text and press ⌘C.')
  await expect(button(page, 'Copy the message')).toBeVisible()

  // Whoever left the first agent for later was never asked about the link, so the command names the app itself.
  await open(page, 'crew', { 'no-link': '1' })
  await choose(page, 'agent-a', 'Sign-on instructions')
  await expect(dialog(page)).toContainText('Choose “Link non” or use the full path below.')
  await expect(dialog(page)).toContainText('/Applications/Nonlinear.app/Contents/MacOS/non --agent=agent-a sign-on')
  await button(page, 'Link non').press('Enter')
  await expect(button(page, 'Link non')).toBeHidden()
  await expect(dialog(page).locator('.agent-sign-on')).toBeFocused()
  await page.keyboard.press('Escape')

  // Its account isn't known here. An ordinary session would run on another one, so there is no text.
  await open(page, 'crew', { lost: '1' })
  await choose(page, 'agent-g', 'Sign-on instructions')
  await expect(dialog(page)).toContainText('Account: Claude, account 2')
  await expect(dialog(page)).toContainText('Nonlinear can’t find the account Claude, account 2.')
  await expect(dialog(page)).not.toContainText('non --agent')
  await expect(dialog(page).getByRole('button')).toHaveText(['Done'])
  // It can keep that account, and its form says at the field that it isn't known.
  await dialog(page).getByRole('button', { name: 'Done' }).press('Enter')
  await choose(page, 'agent-g', 'Edit')
  await expect(dialog(page).locator('.field-hint').filter({ hasText: 'Nonlinear doesn’t know this account.' })).toBeVisible()
  await dialog(page).getByRole('textbox', { name: 'Strengths' }).fill('Quiet work')
  await expect(button(page, 'Save')).toBeEnabled()
})

test('retiring asks first and says what becomes of its issues, and it can come back', async ({ page }) => {
  await page.clock.install()
  await open(page, 'crew', { wait: '1', retired: '1' })
  await choose(page, 'agent-a', 'Retire…')
  await expect(dialog(page)).toContainText('agent-a is working on TST-14. It goes back to To do')
  await expect(dialog(page)).toContainText('TST-35 loses its owner.')
  await expect(dialog(page)).toContainText('You can reactivate the agent anytime. Reactivating won’t return its issues.')
  // It still has the same issue, but something else becomes of it. A key that was down already
  // when that changed doesn't count when it comes up.
  await button(page, 'Retire agent-a').focus()
  await meanwhile(page, async () => {
    await page.keyboard.down('Enter')
    await tell(page, 'gallery-review', 'agent-a')
    await expect(dialog(page)).toContainText('agent-a has TST-14. That one stays where it is')
    await page.keyboard.up('Enter')
    expect(await did(page)).toEqual([])
  })
  // "Cancel" retires nobody.
  await press(page, 'Cancel')
  await expect(dialog(page)).toHaveCount(0)
  await expect(agentLine(page, 'agent-a')).toBeFocused()

  // Only what is in progress goes back to To do. An issue in review stays where it is.
  await choose(page, 'agent-c', 'Retire…')
  await expect(dialog(page)).toContainText('agent-c has TST-28. That one stays where it is, and nobody has it then.')
  await expect(dialog(page)).toContainText('It is checking TST-20. Another reviewer will need to take over.')
  await expect(dialog(page)).not.toContainText('back to To do')
  await page.keyboard.press('Escape')

  // The question goes along with the work. A key that was on its way when it changed doesn't
  // count, and the yes says which issues were named.
  await choose(page, 'agent-b', 'Retire…')
  await expect(dialog(page)).toContainText('agent-b is working on TST-21.')
  await button(page, 'Retire agent-b').focus()
  await meanwhile(page, async () => {
    await tell(page, 'gallery-pass')
    await expect(dialog(page)).toContainText('It also has TST-14.')
    await page.keyboard.press('Enter')
    expect(await did(page)).toEqual([])
  })
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['retire', { name: 'agent-b', seen: ['TST-21', 'TST-14'] }]])
  // While it is on its way, Esc doesn't close it. A no stands at its foot.
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  await answer(page, 'agent-b has TST-9 now. Look at the question again.')
  await expect(dialog(page).getByRole('alert')).toHaveText('agent-b has TST-9 now. Look at the question again.')
  await page.keyboard.press('Escape')
  await expect(row(page, 'agent-b')).toHaveCount(1)

  await choose(page, 'agent-g', 'Retire…')
  await expect(dialog(page)).toContainText('agent-g has no issue now, so none goes back to To do.')
  // The menu that opened the question still closes behind it. If its line went meanwhile, it
  // would give the focus to the list. Nobody presses that fast.
  await expect(page.locator('.pop')).toHaveCount(0)
  await press(page, 'Retire agent-g')
  // The focus is on the next line, and a second Enter isn't for that one.
  await meanwhile(page, async () => {
    await answer(page)
    await expect(row(page, 'agent-g')).toHaveCount(0)
    // A moment for the focus to arrive, and by far not so long that the keys are heard again.
    await until(page, () => expect(row(page, 'agent-h').getByRole('link')).toBeFocused({ timeout: 100 }))
    await page.keyboard.press('Enter')
  })
  await expect(row(page, 'agent-h').getByRole('link')).toBeFocused()
  await expect(page.getByRole('complementary')).toHaveCount(0)
  const gone = page.getByRole('region', { name: 'Retired' }).getByRole('listitem')
  await expect(gone.first()).toContainText('agent-gRetired just now.')
  // Bringing it back takes a while: a second Enter asks for nothing. A no stands on its line,
  // and on no other one, and the same button asks again.
  await press(page, 'Reactivate agent-g')
  await page.keyboard.press('Enter')
  expect(await didOnly(page, 'bring back')).toHaveLength(1)
  await answer(page, 'The disk is full.')
  await expect(gone.first().getByRole('alert')).toHaveText('The disk is full.')
  await expect(gone.getByRole('alert')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(gone.getByRole('alert')).toHaveCount(0)
  expect(await didOnly(page, 'bring back')).toHaveLength(2)
  // It is back, and its line has the focus. One Enter too many doesn't open its work.
  await meanwhile(page, async () => {
    await answer(page)
    await until(page, () => expect(row(page, 'agent-g').getByRole('link')).toBeFocused({ timeout: 100 }))
    await page.keyboard.press('Enter')
  })
  await expect(gone).toHaveCount(2)
  await expect(row(page, 'agent-g').getByRole('link')).toBeFocused()
  await expect(page.getByRole('complementary')).toHaveCount(0)
})

test('a press on what has just come up under the pointer does nothing', async ({ page }) => {
  await sayHeld(page)
  await page.clock.install()
  // Two are retired. The lower one comes back, and the other one's button moves under the pointer.
  let said = await open(page, 'crew', { retired: '1' })
  await pointAt(page, button(page, 'Reactivate agent-j'))
  await twice(page, 120)
  await expect(row(page, 'agent-j')).toHaveCount(1)
  // Also after a moment, as long as the pointer hasn't moved.
  await twice(page, 700)
  expect(await did(page)).toEqual([['bring back', 'agent-j']])
  await expect(button(page, 'Reactivate agent-i')).toBeVisible()
  expect(heldIn(said).length).toBeGreaterThan(0)
  // Once somebody has seen what is there now, it counts.
  await page.clock.runFor(1600)
  await twice(page, 120)
  expect(await did(page)).toEqual([['bring back', 'agent-j'], ['bring back', 'agent-i']])

  // "Sign in…" becomes "Open it again" in the same place. Two presses open one sign-in.
  said = await open(page, 'accounts')
  await pointAt(page, button(page, 'Sign in… Gemini, in Antigravity'))
  await twice(page, 700)
  await expect(button(page, 'Open it again Gemini, in Antigravity')).toBeVisible()
  expect(await did(page)).toEqual([['sign in', 'Gemini, in Antigravity']])
  expect(heldIn(said)).toEqual(['came up: Open it again Gemini, in Antigravity'])

  // "Done" comes up where "Add" was. How it signs on stays until somebody has read it.
  await open(page, 'crew')
  await press(page, 'Add an agent')
  await dialog(page).getByRole('textbox', { name: 'Name' }).fill('agent-k')
  // A press beside the form doesn't close it.
  await page.mouse.click(8, 300)
  await expect(dialog(page)).toBeVisible()
  await pointAt(page, button(page, 'Add agent-k'))
  await twice(page, 300)
  await page.clock.runFor(300)
  await expect(page.getByRole('dialog', { name: 'agent-k is in the crew' })).toBeVisible()
})

test('while Nonlinear doesn’t answer, everything can be read and nothing changed', async ({ page }) => {
  const why = 'Unavailable while Nonlinear isn’t responding'
  await open(page, 'crew', { off: '1', retired: '1' })
  await press(page, 'Reactivate agent-i')
  await expect(page.getByRole('tooltip')).toHaveText(why)
  await expect(dialog(page)).toHaveCount(0)
  await press(page, 'More about agent-a')
  const retire = page.getByRole('menuitem', { name: 'Retire…' })
  await expect(retire).toHaveAttribute('aria-disabled', 'true')
  await expect(retire).toContainText(why)
  // What only opens a form stays on: writing goes on, and saving waits.
  await expect(page.getByRole('menuitem', { name: 'Edit' })).not.toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('menuitem', { name: 'Sign-on instructions' }).press('Enter')
  await expect(dialog(page)).toContainText('non --agent=agent-a sign-on')
  await open(page, 'crew', { off: '1' })
  await press(page, 'Add an agent')
  await dialog(page).getByRole('textbox', { name: 'Name' }).fill('agent-n')
  await press(page, 'Add agent-n')
  await expect(page.getByRole('tooltip')).toHaveText(why)
  for (const [hash, name] of [['accounts', 'Sign in… Gemini, in Antigravity'], ['hooks', 'Enable activity updates for Codex, in Terminal']] as const) {
    await open(page, hash, { off: '1' })
    await press(page, name)
    await expect(page.getByRole('tooltip')).toHaveText(why)
  }
  expect(await did(page)).toEqual([])

  // It stops answering while a question is open. The yes says why it does nothing.
  for (const [hash, show, yes] of [
    ['crew', (one: Page) => choose(one, 'agent-g', 'Retire…'), 'Retire agent-g'],
    ['accounts', (one: Page) => press(one, 'Add an account'), 'Add and sign in…'],
    ['hooks', (one: Page) => press(one, 'Enable activity updates for Codex, in Terminal'), 'Add the four lines'],
  ] as const) {
    await open(page, hash)
    await show(page)
    if (hash === 'accounts') await press(page, 'Next')
    await tell(page, 'gallery-off')
    await press(page, yes)
    await expect(page.getByRole('tooltip')).toHaveText(why)
    expect(await did(page), yes).toEqual([])
    await expect(dialog(page)).toBeVisible()
  }
})

test('an account counts as signed in only once its program says so', async ({ page }) => {
  await page.clock.install()
  await open(page, 'accounts', { paid: '1', missing: '1' })
  const codex = line(page, 'Codex')
  await expect(codex).toContainText('Uses a paid key')
  // Enter twice opens one sign-in: the second one would have pressed "Open it again".
  await button(page, 'Sign in… Codex').focus()
  await meanwhile(page, async () => {
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
  })
  await expect(codex).toContainText('OpenAI’s own sign-in is open in Terminal')
  // The focus stays on the button that was pressed, and not on the one that came in beside it.
  await expect(button(page, 'Open it again Codex')).toBeFocused()
  await expect(codex).toContainText('Until then each request still costs money.')
  await expect(codex).not.toContainText('Signed in with a plan')
  expect(await did(page)).toEqual([['sign in', 'Codex']])
  // Whoever gives up sees again how it really is. The focus goes to the button that is left,
  // and a second Enter isn't for that one.
  await button(page, 'Never mind Codex').focus()
  await meanwhile(page, async () => {
    await page.keyboard.press('Enter')
    await until(page, () => expect(button(page, 'Sign in… Codex')).toBeFocused({ timeout: 100 }))
    await page.keyboard.press('Enter')
  })
  await expect(codex).toContainText('Uses a paid key')
  await expect(codex).not.toContainText('open in Terminal')

  // The program doesn't say: that is what the line shows, and not a sign-in that came to nothing.
  // The line changed by itself, and its new button has the focus. A key that was on its way
  // isn't for that.
  await press(page, 'Sign in… Codex')
  await rested(page)
  await expect(button(page, 'Open it again Codex')).toBeFocused()
  await meanwhile(page, async () => {
    await tell(page, 'gallery-says', 'Codex=unknown')
    await until(page, () => expect(button(page, 'Sign in… Codex')).toBeFocused({ timeout: 100 }))
    await page.keyboard.press('Enter')
  })
  expect(await didOnly(page, 'ask again')).toEqual([])
  expect(await didOnly(page, 'sign in')).toHaveLength(2)
  await expect(codex).toContainText('UnknownCodex didn’t answer within 10 seconds.')
  await expect(codex).not.toContainText('open in Terminal')
  await expect(codex).not.toContainText('Signed in with a plan')
  // Its sign-in can be the reason, so that is offered too.
  await expect(codex.getByRole('button')).toHaveText(['Sign in…', 'Refresh', ''])
  await tell(page, 'gallery-signed-in', 'Codex')
  await expect(codex).toContainText('Signed in with a plan')
  await expect(button(page, 'More about Codex')).toBeFocused()
  await rested(page)
  // "Sign in again…" opens the sign-in, and doesn't only ask.
  await press(page, 'More about Codex')
  await page.getByRole('menuitem', { name: /Sign in again/ }).press('Enter')
  expect(await did(page)).toEqual(Array(3).fill(['sign in', 'Codex']))
  // The same if its menu is open when the line changes.
  await expect(page.getByRole('menu')).toHaveCount(0)
  await press(page, 'More about Codex')
  await expect(page.getByRole('menuitem', { name: 'Refresh' })).toBeFocused()
  await tell(page, 'gallery-says', 'Codex=unknown')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(button(page, 'Refresh Codex')).toBeFocused()
  await rested(page)

  await expect(line(page, 'Gemini, in Antigravity')).toContainText('Antigravity isn’t on this Mac')
  await expect(line(page, 'Gemini, in Antigravity')).toContainText('agent-e can’t start without it. Install Antigravity first')
  // A key from a plan is no paid key. What is left to do is said on the line, with the way there.
  await expect(line(page, 'GLM')).toContainText('Uses the key of your GLM plan')
  await expect(line(page, 'GLM')).toContainText('Enter the key yourself in the program’s settings.')
  await line(page, 'GLM').getByRole('link', { name: 'Provider’s guide for GLM' }).press('Enter')
  await expect(page.locator('.toasts')).toContainText('This would open https://example.com/guide')
  // There is nowhere to write a password or a key.
  await expect(page.locator('input, textarea')).toHaveCount(0)
})

test('adding an account: its name goes along with the program until somebody writes one', async ({ page }) => {
  await open(page, 'accounts', { wait: '1' })
  await press(page, 'Add an account')
  const name = dialog(page).getByRole('textbox')
  await press(page, 'Next')
  await expect(name).toHaveCount(1)
  await expect(name).toHaveAccessibleName('Account name')
  await expect(name).toHaveValue('Claude, account 3')
  await press(page, 'Back')
  await dialog(page).getByRole('radio', { name: 'GLM' }).press('Space')
  await press(page, 'Next')
  await expect(name).toHaveValue('GLM, account 2')
  await expect(button(page, 'Add account')).toBeEnabled()
  await name.fill('codex')
  await expect(dialog(page)).toContainText('That account name is taken. Choose another.')
  await name.fill('For the weekend')
  await press(page, 'Back')
  await dialog(page).getByRole('radio', { name: 'Codex' }).press('Space')
  await press(page, 'Next')
  await expect(name).toHaveValue('For the weekend')
  await press(page, 'Cancel')
  expect(await did(page)).toEqual([])
  await press(page, 'Resume account setup')
  await expect(name).toHaveValue('For the weekend')
  await expect(dialog(page)).toContainText('Add Codex')

  // A no is about anything, such as the disk. It stands at the foot, and the same name can go again.
  await press(page, 'Add and sign in…')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  await answer(page, 'Its folder couldn’t be made: the disk is full.')
  await expect(dialog(page).locator('.dialog-foot').getByRole('alert')).toHaveText('Its folder couldn’t be made: the disk is full.')
  await press(page, 'Add and sign in…')
  expect(await did(page)).toEqual(Array(2).fill(['add an account', { label: 'For the weekend', program: 'codex', own_key: false }]))
  await answer(page)
  await expect(line(page, 'For the weekend')).toContainText('OpenAI’s own sign-in is open in Terminal')
  await expect(button(page, 'Add an account')).toBeVisible()
})

test('hooks: the file and the exact lines first, and nothing before a yes', async ({ page }) => {
  await page.clock.install()
  await open(page, 'hooks', { trouble: '1', oldsign: '1', moves: '1' })
  // No explanation of a word stands in the open.
  await expect(page.getByRole('main')).not.toContainText('A hook is')
  const codex = line(page, 'Codex, in Terminal')
  await press(page, 'Enable activity updates for Codex, in Terminal')
  await expect(dialog(page)).toContainText('~/.codex/hooks.json')
  await expect(dialog(page).locator('.hooks-line')).toHaveCount(4)
  await expect(dialog(page).locator('.hooks-line').first()).toContainText('"command": "non hook --program codex"')
  await expect(dialog(page)).toContainText('type /hooks in Codex and approve them')
  // How many lines there are is counted. The moments are listed, and not counted.
  await expect(dialog(page)).toContainText('one small command of Nonlinear at these moments:')
  await press(page, 'Not now')
  await expect(codex).toContainText('No hooks yet')
  await expect(button(page, 'Enable activity updates for Codex, in Terminal')).toBeFocused()

  // Enter twice: "Remove activity updates…" has the place of "Enable activity updates…" then, and the second Enter isn't for it.
  await press(page, 'Enable activity updates for Codex, in Terminal')
  await button(page, 'Add the four lines').focus()
  await meanwhile(page, async () => {
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
  })
  await expect(codex).toContainText('No activity from Codex yet')
  await expect(dialog(page)).toHaveCount(0)
  // The yes carries what was shown: the place, its file, and those lines.
  const [[, yes]] = (await did(page)) as [[string, { place: string; file: string; lines: string[]; seen: string }]]
  // And by `seen` the server can tell whether the file is still the one that was looked at.
  expect(yes).toMatchObject({ place: 'codex', file: '~/.codex/hooks.json', seen: 'codex as it was looked at' })
  expect(yes.lines).toHaveLength(4)
  expect(yes.lines[0]).toContain('"SessionStart"')
  await expect(codex.getByRole('listitem').first()).toHaveText('In Codex, type /hooks.')
  await expect(line(page, 'Codex, the app').getByRole('listitem').first()).toHaveText('In the Codex app, open Settings, then Hooks.')

  await press(page, 'Remove activity updates from Claude, account 1')
  await expect(dialog(page)).toContainText('These four lines go out of its settings')
  await expect(dialog(page)).not.toContainText('approve')
  await page.keyboard.press('Escape')
  await expect(line(page, 'Claude, account 1')).toContainText('Working. Last activity')
  // Hooks of others that stand after ours get another place, and Codex wants a yes for each again.
  await press(page, 'Remove activity updates from Codex, the app')
  await expect(dialog(page)).toContainText('Codex has to approve the two hooks after them again: open Settings, then Hooks in the Codex app.')
  await page.keyboard.press('Escape')
  // A sign from three weeks ago doesn't say that it works.
  await expect(line(page, 'Claude, account 2')).toContainText('No activity since')
  await expect(line(page, 'Claude, account 2')).not.toContainText('Works')
  // A file that can't be read is named, and left alone. "Refresh" reads it, and opens nothing.
  await expect(line(page, 'GLM')).toContainText('The file is ~/glm/settings.json. Nonlinear has changed nothing in it.')
  await expect(line(page, 'GLM').getByRole('button')).toHaveText('Refresh')
  await press(page, 'Refresh GLM')
  expect((await did(page)).at(-1)).toEqual(['look again', 'glm'])
  await expect(dialog(page)).toHaveCount(0)
})

test('hooks of another Nonlinear are never “No hooks yet”, and nothing replaces them without a word', async ({ page }) => {
  await page.clock.install()
  await open(page, 'hooks', { old: '1' })
  const codex = line(page, 'Codex, in Terminal')
  await expect(codex).toContainText('Old hooks are in its settings')
  await expect(codex).toContainText('They belong to another copy of Nonlinear or point to this app’s old location. Adding the current hooks replaces them.')
  await expect(codex).not.toContainText('No hooks yet')
  // If they can't be written over, the server says so. Then they have to go first.
  await expect(codex.getByRole('button')).toHaveText(['Remove activity updates…', 'Enable activity updates…'])
  await press(page, 'Enable activity updates for Codex, in Terminal')
  await expect(dialog(page)).toContainText('Old hooks are in its settings. They belong to another copy of Nonlinear or point to this app’s old location. Adding these hooks replaces them.')
  await expect(dialog(page)).toContainText('Only the old hooks go. Everything else in it stays')
  await expect(dialog(page)).not.toContainText('stays as it is')
  await press(page, 'Add the four lines')
  await expect(codex).toContainText('No activity from Codex yet')
  await expect(codex).not.toContainText('Old hooks')

  // The right ones are there too, and some old ones beside them: no "Works" without a word.
  await rested(page)
  const glm = line(page, 'GLM')
  await expect(glm).toContainText('The current hooks are also installed. Remove all Nonlinear hooks, then add them again.')
  await expect(glm.getByRole('button')).toHaveText(['Remove activity updates…'])
  await press(page, 'Remove activity updates from GLM')
  await expect(dialog(page)).toContainText('This removes the hooks for all copies of Nonlinear, including older versions. You can then add the hooks for this copy.')
  await expect(dialog(page)).not.toContainText('Adding these hooks replaces them')
  // The right ones go too, so what is lost without them has to be said here as well.
  await expect(dialog(page)).toContainText('Until then, GLM doesn’t tell Nonlinear that an agent is busy. Without activity updates, the agent’s claim may expire and another agent may get the issue.')
  await press(page, 'Remove the four lines')
  await expect(glm).toContainText('No hooks yet')
})

test('once the server has said that old hooks can’t be written over, the question doesn’t say that they will be', async ({ page }) => {
  await page.clock.install()
  await open(page, 'hooks', { old: '1', wait: '1' })
  await press(page, 'Enable activity updates for Codex, in Terminal')
  await tell(page, 'gallery-lines', 'codex')
  await expect(dialog(page)).toContainText('Adding these hooks replaces them.')
  await press(page, 'Add the four lines')
  await answer(page, 'These can’t take their places one by one. Take those away first, and then add them.')
  await expect(dialog(page).getByRole('alert')).toContainText('Take those away first')
  await expect(dialog(page)).toContainText('Old hooks are in its settings.')
  await expect(dialog(page)).not.toContainText('replaces them')
  await expect(dialog(page)).not.toContainText('Only the old hooks go')
  // Where only old ones are, they already tell Nonlinear nothing, and nothing more is lost.
  await press(page, 'Not now')
  await rested(page)
  await press(page, 'Remove activity updates from Codex, in Terminal')
  await expect(dialog(page)).toContainText('This removes the hooks for all copies of Nonlinear, including older versions. You can then add the hooks for this copy.')
  await expect(dialog(page)).not.toContainText('another agent may get the issue')
})

test('a strip shows what an agent does now, and then all of its work', async ({ page }) => {
  await open(page, 'crew/1', { first: '1' })
  const work = strip(page, 'agent-a')
  await expect(work.locator('.work-line')).not.toHaveCount(0)
  await expect(work.getByRole('heading', { name: 'Also owns' })).toHaveCount(0)
  await expect(work.locator('.work-line').first()).toContainText('And 3 more pull requests')
  await open(page, 'crew/1', { many: '1' })
  await expect(work.locator('.work-line')).toHaveCount(83)
  await expect(work).not.toContainText('more pull request')
})

test('the question about hooks shows only the lines of the place that it asks about, and has a way on after a no', async ({ page }) => {
  await page.clock.install()
  await open(page, 'hooks', { looking: '1', wait: '1' })
  await press(page, 'Enable activity updates for Codex, in Terminal')
  await expect(button(page, 'One moment')).toBeDisabled()
  // An answer that was still on its way, about another place: nobody can say yes to that here.
  await tell(page, 'gallery-lines', 'claude-1')
  await expect(dialog(page)).toContainText('Reading settings…')
  await expect(dialog(page)).not.toContainText('~/.claude/settings.json')
  await expect(button(page, 'One moment')).toBeDisabled()
  // No answer comes: there is a way on.
  await press(page, 'Refresh')
  await expect(dialog(page)).toContainText('~/.codex/hooks.json')
  await expect(button(page, 'Refresh')).toHaveCount(0)

  // What is shown and agreed to is the file that the answer names, wherever the page thought it
  // was. A yes that was on its way when other lines came doesn't count: nobody has read those.
  const yes = button(page, 'Add the four lines')
  await pointAt(page, yes)
  await yes.focus()
  await meanwhile(page, async () => {
    // The key was down already when the other lines came. Then the same with the pointer.
    await page.keyboard.down('Enter')
    await tell(page, 'gallery-lines', 'codex@~/other/hooks.json')
    await expect(dialog(page).locator('.hooks-file')).toContainText('~/other/hooks.json')
    await page.keyboard.up('Enter')
    expect(await didOnly(page, 'add')).toEqual([])
  })
  await page.clock.runFor(1500)
  await meanwhile(page, async () => {
    await page.mouse.down()
    await tell(page, 'gallery-lines', 'codex@~/elsewhere/hooks.json')
    await expect(dialog(page).locator('.hooks-file')).toContainText('~/elsewhere/hooks.json')
    await page.mouse.up()
    expect(await didOnly(page, 'add')).toEqual([])
    // And these begin before anybody can have read them.
    await page.keyboard.press('Enter')
    await page.mouse.down()
    await page.mouse.up()
    expect(await didOnly(page, 'add')).toEqual([])
  })
  // The file changed since. The no stands at the foot, with a way to look again. Esc waits for the answer.
  await press(page, 'Add the four lines')
  expect((await did(page)).at(-1)).toMatchObject(['add', { place: 'codex', file: '~/elsewhere/hooks.json' }])
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  await answer(page, 'The file has changed since. Look at it again.')
  await expect(dialog(page).getByRole('alert')).toHaveText('The file has changed since. Look at it again.')
  await expect(button(page, 'Refresh')).toBeVisible()
  // A no while nothing is shown: no button that says "One moment" for good.
  await tell(page, 'gallery-lines', 'nothing')
  await expect(dialog(page)).toContainText('Couldn’t read the settings. Nothing changed.')
  await expect(dialog(page).getByRole('button')).toHaveText(['Not now', 'Refresh'])
  await rested(page)
  await press(page, 'Refresh')
  expect((await did(page)).at(-1)).toEqual(['look at the settings again', 'codex'])
  await expect(line(page, 'Codex, in Terminal')).toContainText('No hooks yet')
  // The old no doesn't stand beside the new lines.
  await expect(dialog(page).locator('.hooks-line')).toHaveCount(4)
  await expect(dialog(page).getByRole('alert')).toHaveCount(0)

  // Taking them away again: the answer to "add" says nothing about that.
  await rested(page)
  // VoiceOver presses without a key and without a pointer.
  await yes.evaluate((one) => { (one as HTMLElement).click() })
  await answer(page)
  await expect(line(page, 'Codex, in Terminal')).toContainText('No activity from Codex yet')
  await rested(page)
  await press(page, 'Remove activity updates from Codex, in Terminal')
  await expect(dialog(page)).toContainText('Reading settings…')
  await tell(page, 'gallery-lines', 'add codex')
  await expect(button(page, 'One moment')).toBeDisabled()
  await expect(dialog(page).locator('.hooks-line')).toHaveCount(0)
  await tell(page, 'gallery-lines', 'take_away codex')
  await expect(button(page, 'Remove the four lines')).toBeVisible()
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
  for (const [name, hash, show, more] of windows) {
    await test.step(name, async () => {
      await open(page, hash, more)
      await show(page)
      expect(await cutOff(page)).toEqual([])
    })
  }
  // Of very many issues the question names three, and says how many more there are.
  await open(page, 'crew', { many: '1' })
  await choose(page, 'agent-a', 'Retire…')
  await expect(dialog(page)).toContainText('TST-100, TST-101, TST-102 and 77 more lose their owner.')
  expect(await cutOff(page)).toEqual([])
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

test('whoever was asked to stop says so until it has stopped, in the list and in its strip', async ({ page }) => {
  await open(page, 'crew/1', { stopping: '1' })
  await expect(row(page, 'agent-a').locator('.there-now')).toHaveText('Stop requested')
  await expect(strip(page, 'agent-a')).toContainText('Stop requested')
  await open(page, 'crew/1')
  await expect(row(page, 'agent-a').locator('.there-now')).not.toHaveText('Stop requested')
})
