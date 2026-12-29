import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes, sayHeld } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// The templates of a team, and a form that is filled in, in the gallery.

const AT = new Date('2026-12-16T14:00:00') // a Wednesday

async function open(page: Page, only = 'Templates', look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.locator('.templates, .form-fill').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
async function openStill(page: Page, only?: string, look?: Record<string, string>) {
  await page.clock.install({ time: AT })
  const said = await open(page, only, look)
  await page.clock.pauseAt(new Date(AT.getTime() + 60_000))
  await page.clock.runFor(500)
  return said
}
const answered = (page: Page) => page.clock.runFor(500)
async function picture(page: Page, name: string) {
  const folder = process.env['PICTURES']
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` })
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const shape = (page: Page) => page.locator('.template-shape')
const inForm = (page: Page) => page.getByRole('dialog', { name: 'Report a bug' })
const inList = (page: Page) => page.getByRole('navigation', { name: 'Templates' })
const heard = (page: Page) => page.locator('.team-step-said')
const lost = (page: Page) => page.getByRole('region', { name: 'You were writing' })
const messages = (page: Page) => page.locator('.toast')
/** The sub-issues in what was sent last, each with its priority. */
async function partsSent(page: Page) {
  const last = JSON.parse(await sent(page).last().innerText()) as { save_template: { body: { issue: { parts: { title: string; priority: number }[] } } } }
  return last.save_template.body.issue.parts.map(({ title, priority }) => `${title} ${String(priority)}`)
}
const create = (page: Page) => button(page, 'Create issue')

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: templates and a form can be read, and have nothing to complain about`, async ({ page }) => {
    for (const only of ['Templates', 'FormFill']) {
      const complaints = await open(page, only, { theme, mode })
      await expectNoBarriers(page, only === 'FormFill' ? '.dialog' : 'body')
      expect(complaints, only).toEqual([])
    }
  })
}

for (const [name, size, look] of [
  ['usual', { width: 1440, height: 900 }, {}],
  ['least', { width: 960, height: 640 }, { font: 'lexend' }],
] as const) {
  test(`${name}: nothing is cut off, and everything can be hit`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(size)
    for (const only of ['Templates', 'TemplatesForm', 'TemplatesProject', 'TemplatesNone', 'FormFill']) {
      for (const mode of ['light', 'dark']) {
        await open(page, only, { mode, ...look })
        await expectNothingCutOff(page, only)
        await picture(page, `${only}-${name}-${mode}`)
        if (mode === 'light') await expectBigEnough(page, only === 'FormFill' ? '.dialog' : '.team-step')
      }
    }
  })
}

test('the first template is open, with what is to be filled in marked, and who gets it', async ({ page }) => {
  await openStill(page)
  const list = page.getByRole('navigation', { name: 'Templates' })
  await expect(list.getByRole('button')).toHaveText(['Found on the wayYour agents', 'Bug', 'Feature', 'Chore', 'Report a bug5 questions', 'A new screen3 steps, 8 issues', 'New template'])
  await expect(list.locator('[aria-current]')).toContainText('Found on the way')
  await expect(page.getByText('Used 23 times')).toBeVisible()
  await expect(page.locator('.template-hole')).toHaveText(['What is wrong or missing', 'in one or two sentences', 'the screen or the file', 'step by step'])
  await expect(page.getByText('An agent that files something without a template gets this one.')).toBeVisible()
  await page.getByRole('radio', { name: 'Both' }).press('Enter')
  await answered(page)
  await expect(page.getByRole('radio', { name: 'Both' })).toHaveAttribute('aria-checked', 'true')
  await expect(list.locator('[aria-current]')).toContainText('You and your agents')
  await expect(sent(page)).toHaveCount(1)
})

test('a text is changed where it stands, is saved when it is left, and shows at once', async ({ page }) => {
  await openStill(page)
  const title = button(page, 'Title: to fill in: What is wrong or missing')
  await title.press('Enter')
  const field = page.getByRole('textbox', { name: 'Title' })
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('[What is wrong or missing]')
  await field.fill('Found: [what]')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(button(page, 'Title: Found: to fill in: what')).toBeFocused()
  // The next change waits for no answer, and none of the two is lost.
  await page.locator('.template-picks').getByRole('button', { name: /^Medium Priority/ }).click()
  await page.getByRole('option', { name: 'High' }).click()
  await answered(page)
  await meanwhile(page, 'answers')
  await answered(page)
  await answered(page)
  await expect(shape(page).locator('.template-hole').first()).toHaveText('what')
  await expect(page.locator('.template-picks')).toContainText('High')
  await expect(sent(page)).toHaveCount(2)
  await expect(page.locator('.template .refused:not(:empty)')).toHaveCount(0)
})

test('lines are written below each other, and a sub-issue that stays keeps what it had', async ({ page }) => {
  await openStill(page)
  await button(page, /^Sub-issues: /).press('Enter')
  const field = page.getByRole('textbox', { name: 'Sub-issues' })
  await field.fill('Look at it\nWrite the test first')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(shape(page).getByText('Look at it')).toBeVisible()
  const what = JSON.parse(await sent(page).first().innerText()) as { save_template: { body: { issue: { parts: { title: string; priority: number }[] } } } }
  expect(what.save_template.body.issue.parts.map(({ title, priority }) => `${title} ${String(priority)}`)).toEqual(['Look at it 0', 'Write the test first 2'])
})

test('what the server refuses is kept and said at its place, and goes only if somebody throws it away', async ({ page }) => {
  await openStill(page)
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine')
  // Somebody else changes the same thing meanwhile.
  await meanwhile(page, 'title-changes')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('Not saved. Somebody changed this template meanwhile. Nothing was written over. What you wrote is still here.')
  await expect(button(page, 'Title: Mine')).toBeVisible()
  // Trying again never writes over it either, whatever is written on.
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine all the same')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('Not saved.')
  await page.locator('.template-title').getByRole('button', { name: 'Throw mine away' }).press('Enter')
  await answered(page)
  await expect(button(page, 'Title: Somebody else’s title')).toBeFocused()
  await button(page, 'Undo that').press('Enter')
  await answered(page)
  await expect(button(page, 'Title: Mine all the same')).toBeVisible()
  await page.locator('.template-title').getByRole('button', { name: 'Throw mine away' }).press('Enter')
  await answered(page)
  // Now it is known what stands there.
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Both of ours')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toHaveText('Both of ours')
})

test('a text knows what it began from, also after a look at another template', async ({ page }) => {
  await openStill(page)
  await meanwhile(page, 'fails')
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('Not saved. Nonlinear isn’t running.')
  await inList(page).getByRole('button', { name: 'Bug', exact: true }).press('Enter')
  await answered(page)
  await meanwhile(page, 'works')
  await meanwhile(page, 'title-changes')
  await answered(page)
  await inList(page).getByRole('button', { name: /^Found on the way/ }).press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('This isn’t saved yet.')
  await button(page, 'Save it').press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('Somebody changed this template meanwhile. Nothing was written over.')
})

test('a name knows what it began from', async ({ page }) => {
  await openStill(page)
  await button(page, 'More about “Found on the way”').press('Enter')
  await page.getByRole('menuitem', { name: 'Rename it…' }).press('Enter')
  await answered(page)
  const asking = page.getByRole('dialog', { name: 'What is it called?' })
  await asking.getByRole('textbox', { name: 'Name' }).fill('Mine')
  await meanwhile(page, 'renamed')
  await answered(page)
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(asking).toContainText('Somebody changed this template meanwhile. Nothing was written over.')
  await expect(page.getByRole('article').getByRole('heading', { name: 'Somebody else’s name' })).toBeVisible()
})

test('a no to a new name is said also after its window was closed, and the name is still there', async ({ page }) => {
  await openStill(page)
  const more = async (what: string) => {
    await button(page, 'More about “Found on the way”').press('Enter')
    await page.getByRole('menuitem', { name: what }).press('Enter')
    await answered(page)
  }
  await more('Rename it…')
  const name = page.getByRole('dialog', { name: 'What is it called?' }).getByRole('textbox', { name: 'Name' })
  await name.fill('Mine')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  await page.keyboard.press('Escape')
  await answered(page)
  await expect(page.locator('.pop')).toHaveCount(0)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(messages(page)).toContainText('“Found on the way” wasn’t renamed.')
  await expect(messages(page)).toContainText('Nonlinear isn’t running.')
  await more('Go on renaming it…')
  await expect(name).toHaveValue('Mine')
  await meanwhile(page, 'works')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.getByRole('article').getByRole('heading', { name: 'Mine' })).toBeVisible()
  await expect(sent(page)).toHaveCount(2)
})

test('a new name with a space at its end is written on while it is being saved, without a false no', async ({ page }) => {
  await openStill(page)
  await button(page, 'More about “Found on the way”').press('Enter')
  await page.getByRole('menuitem', { name: 'Rename it…' }).press('Enter')
  await answered(page)
  const name = page.getByRole('dialog', { name: 'What is it called?' }).getByRole('textbox', { name: 'Name' })
  await name.fill('Mine ')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  await name.fill('Mine and more')
  await meanwhile(page, 'answers')
  await answered(page)
  await meanwhile(page, 'works')
  if (!(await name.isVisible())) {
    await button(page, 'More about “Mine”').press('Enter')
    await page.getByRole('menuitem', { name: 'Go on renaming it…' }).press('Enter')
    await answered(page)
  }
  await expect(name).toHaveValue('Mine and more')
  await name.press('Enter')
  await answered(page)
  await expect(page.getByRole('article').getByRole('heading', { name: 'Mine and more' })).toBeVisible()
  await expect(page.getByText('Somebody changed this template meanwhile')).toHaveCount(0)
})

test('a text that is on its way is sent once, and no key in between loses it', async ({ page }) => {
  await openStill(page)
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  // It is opened and left once more before the server has answered.
  await button(page, 'Title: Mine').press('Enter')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveCount(1)
  // And what is written on begins where the first one ends.
  await button(page, 'Title: Mine').press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine, and more')
  await page.keyboard.press('Enter')
  await answered(page)
  await meanwhile(page, 'answers')
  await answered(page)
  await answered(page)
  await expect(sent(page)).toHaveCount(2)
  await expect(page.locator('.template-title')).toHaveText('Mine, and more')
  // After a no it is still there.
  await button(page, 'Title: Mine, and more').press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('A third one')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  await button(page, 'Title: A third one').press('Enter')
  await page.keyboard.press('Enter')
  await answered(page)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('A third one')
  await expect(page.locator('.template-title')).toContainText('Not saved. Nonlinear isn’t running.')
})

test('a choice knows what stood there when it opened, and several labels in a row are no surprise', async ({ page }) => {
  await openStill(page)
  const picks = page.locator('.template-picks')
  await picks.getByRole('button', { name: /^Medium Priority/ }).click()
  await expect(page.getByRole('option', { name: 'Low' })).toBeVisible()
  await meanwhile(page, 'priority-changes')
  await answered(page)
  await page.getByRole('option', { name: 'Low' }).click()
  await answered(page)
  await expect(page.locator('.template-shape')).toContainText('The priority wasn’t changed. Somebody changed this template meanwhile. Nothing was written over.')
  await expect(picks).toContainText('Urgent')
  await expect(page.locator('.pop')).toHaveCount(0)
  await answered(page)
  await picks.getByRole('button', { name: /^Label/ }).click()
  await answered(page)
  await page.getByRole('option', { name: 'Screens' }).click()
  // The second half of a double press does nothing.
  await page.clock.runFor(1_600)
  await page.getByRole('option', { name: 'Database' }).click()
  await answered(page)
  await expect(page.locator('.template-shape')).not.toContainText('The label wasn’t changed.')
  await expect(page.getByRole('option', { selected: true })).toHaveCount(2)
})

test('a sub-issue whose title is corrected keeps all that it had', async ({ page }) => {
  await openStill(page)
  await button(page, /^Sub-issues: /).press('Enter')
  await page.getByRole('textbox', { name: 'Sub-issues' }).fill('Write the test first.')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  expect(await partsSent(page)).toEqual(['Write the test first. 2'])
  await expect(messages(page)).toHaveCount(0)
})

test('a sub-issue that goes is named, and comes back with all that it had', async ({ page }) => {
  await openStill(page)
  await button(page, /^Sub-issues: /).press('Enter')
  await page.getByRole('textbox', { name: 'Sub-issues' }).fill('')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  expect(await partsSent(page)).toEqual([])
  await expect(messages(page)).toContainText('The sub-issue “Write the test first” is gone from “Found on the way”')
  // The Undo is good for it from another template, too.
  await inList(page).getByRole('button', { name: 'Bug', exact: true }).press('Enter')
  await answered(page)
  await button(page, 'Undo').press('Enter')
  await answered(page)
  expect(await partsSent(page)).toEqual(['Write the test first 2'])
  await inList(page).getByRole('button', { name: /^Found on the way/ }).press('Enter')
  await answered(page)
  await expect(button(page, 'Sub-issues: Write the test first')).toBeVisible()
})

test('a new one gets a name and is open then, is renamed, and goes to the trash', async ({ page }) => {
  await openStill(page)
  await button(page, 'New template').press('Enter')
  await page.keyboard.type('Question')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.getByRole('article').getByRole('heading', { name: 'Question' })).toBeVisible()
  await expect(button(page, 'A title to begin with')).toBeVisible()
  await button(page, 'More about “Question”').press('Enter')
  await page.getByRole('menuitem', { name: 'Rename it…' }).press('Enter')
  await answered(page)
  const name = page.getByRole('dialog', { name: 'What is it called?' }).getByRole('textbox', { name: 'Name' })
  await expect(name).toHaveValue('Question')
  await name.fill('Ask me')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.getByRole('article').getByRole('heading', { name: 'Ask me' })).toBeVisible()
  await button(page, 'More about “Ask me”').press('Enter')
  await page.getByRole('menuitem', { name: 'Put it in the trash' }).press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ trash: { template: 7 } }))
  await expect(page.getByRole('article').getByRole('heading', { name: 'Found on the way' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Templates' }).locator('[aria-current]')).toBeFocused()
})

test('the one that is open goes by somebody else’s doing: no other one opens, and it is said', async ({ page }) => {
  await openStill(page)
  await meanwhile(page, 'open-gone')
  await answered(page)
  await expect(page.getByText('This isn’t here any more.')).toBeVisible()
  await expect(inList(page).locator('[aria-current]')).toHaveCount(0)
  await expect(heard(page)).toHaveText('“Found on the way” isn’t there any more.')
  await expect(lost(page)).toHaveCount(0)
  await inList(page).getByRole('button', { name: 'Bug', exact: true }).press('Enter')
  await answered(page)
  await expect(page.getByRole('article').getByRole('heading', { name: 'Bug' })).toBeVisible()
})

test('words in a template that somebody puts away stay in sight', async ({ page }) => {
  await openStill(page)
  await button(page, /^Text: /).press('Enter')
  await page.getByRole('textbox', { name: 'Text' }).fill('All that I know about it')
  await meanwhile(page, 'open-gone')
  await answered(page)
  await expect(lost(page)).toContainText('All that I know about it')
  await expect(lost(page)).toContainText('a template that isn’t there any more')
  await expect(heard(page)).toHaveText('“Found on the way” isn’t there any more.')
  expect(await page.evaluate(() => document.activeElement !== null && document.activeElement !== document.body)).toBe(true)
  await lost(page).getByRole('button', { name: 'Throw mine away' }).press('Enter')
  await answered(page)
  await expect(lost(page)).toHaveCount(0)
  await button(page, 'Undo that').press('Enter')
  await answered(page)
  await expect(lost(page)).toContainText('All that I know about it')
})

test('an estimate shows only where the team has a scale', async ({ page }) => {
  await openStill(page)
  await expect(page.locator('.template-picks .picker-button')).toHaveText(['Type', 'Medium', 'Label', 'Project', 'Owner', 'Estimate'])
  await openStill(page, 'Templates', { noscale: '' })
  await expect(page.locator('.template-picks .picker-button')).toHaveCount(5)
})

test('a form says what is still missing, and goes out once it is all there', async ({ page }) => {
  await openStill(page, 'FormFill')
  await expect(inForm(page)).toContainText('1 answer is still missing')
  await expect(inForm(page).getByText('Still missing', { exact: true })).toHaveCount(1)
  await expect(inForm(page).getByText('Only if you know it')).toBeVisible()
  await expect(create(page)).toBeDisabled()
  await expect(page.getByRole('textbox', { name: /^What went wrong/ })).toBeFocused()
  // ⌘Enter leads to what is missing.
  await page.keyboard.press('Meta+Enter')
  await expect(page.getByRole('textbox', { name: /^What did you do/ })).toBeFocused()
  await page.keyboard.type('I dropped a card.')
  await expect(inForm(page).getByText(/still missing/i)).toHaveCount(0)
  await button(page, 'Since when? Pick a day').press('Enter')
  await answered(page)
  await page.keyboard.type('yesterday')
  await page.keyboard.press('Escape')
  await answered(page)
  await page.getByRole('radio', { name: 'List', exact: true }).press('Enter')
  await create(page).press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([JSON.stringify({
    create: { template: 5, answers: { 'What went wrong?': 'The board jumps to the top when I drop a card.', 'What did you do just before?': 'I dropped a card.', 'Where was it?': 'List', 'How often?': 'Every time' }, files: 0 },
  })])
  await expect(inForm(page)).toHaveCount(0)
})

test('another template keeps what was answered, also for what it doesn’t ask', async ({ page }) => {
  await openStill(page, 'FormFill')
  const to = async (name: string) => {
    await button(page, 'Another template').press('Enter')
    await page.getByRole('menuitemradio', { name }).press('Enter')
    await answered(page)
  }
  await to('An idea')
  const idea = page.getByRole('dialog', { name: 'An idea' })
  await expect(idea).toContainText('One idea in each form, please.')
  // The same question is answered already.
  await expect(page.getByRole('textbox', { name: 'What went wrong?' })).toHaveValue('The board jumps to the top when I drop a card.')
  await button(page, 'My agents').press('Enter')
  await page.getByRole('textbox', { name: 'What went wrong?' }).fill('')
  await button(page, 'My agents').press('Enter')
  await expect(idea).toContainText('Nothing is filled in yet')
  await expect(create(page)).toBeDisabled()
  await to('Report a bug')
  await expect(page.getByRole('radio', { name: 'Every time' })).toHaveAttribute('aria-checked', 'true')
  // What was emptied there is still answered here.
  await expect(page.getByRole('textbox', { name: /^What went wrong/ })).toHaveValue('The board jumps to the top when I drop a card.')
  await expect(inForm(page)).toContainText('1 answer is still missing')
})

test('Esc keeps the draft, and after a no all of it is still there', async ({ page }) => {
  await openStill(page, 'FormFill')
  await page.getByRole('textbox', { name: /^What did you do/ }).fill('I dropped a card.')
  await button(page, 'Attach').press('Enter')
  await expect(page.getByRole('list', { name: 'Files' })).toContainText('picture-1.png')
  await page.getByRole('textbox', { name: /^What did you do/ }).focus()
  await page.keyboard.press('Escape')
  await answered(page)
  await expect(inForm(page)).toHaveCount(0)
  await button(page, 'Open the form').click()
  await answered(page)
  await expect(page.getByRole('textbox', { name: /^What did you do/ })).toHaveValue('I dropped a card.')
  await meanwhile(page, 'fails')
  await page.keyboard.press('Meta+Enter')
  await page.keyboard.press('Meta+Enter')
  await answered(page)
  await expect(inForm(page)).toContainText('It wasn’t filed. Nonlinear isn’t running. Try again in a moment. What you wrote is still here.')
  await expect(sent(page)).toHaveCount(1)
  await expect(page.getByRole('textbox', { name: /^What did you do/ })).toHaveValue('I dropped a card.')
})

test('an answer that isn’t among the choices is none, and is still there for the form that has it', async ({ page }) => {
  await openStill(page, 'FormFill')
  const to = async (name: string) => {
    await button(page, 'Another template').press('Enter')
    await page.getByRole('menuitemradio', { name }).press('Enter')
    await answered(page)
  }
  await to('From my phone')
  const form = page.getByRole('dialog', { name: 'From my phone' })
  await expect(form).toContainText('1 answer is still missing')
  await expect(form.getByText('Still missing', { exact: true })).toHaveCount(1)
  await expect(create(page)).toBeDisabled()
  await to('Report a bug')
  await expect(page.getByRole('radio', { name: 'Board', exact: true })).toHaveAttribute('aria-checked', 'true')
  await to('From my phone')
  await page.getByRole('radio', { name: 'Mac', exact: true }).press('Enter')
  await create(page).press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([JSON.stringify({
    create: { template: 8, answers: { 'What went wrong?': 'The board jumps to the top when I drop a card.', 'Where was it?': 'Mac' }, files: 0 },
  })])
})

/** Looks at something else, and comes back. */
async function awayAndBack(page: Page) {
  await button(page, 'Look at something else').click()
  await answered(page)
  await button(page, 'Come back').click()
  await answered(page)
}

const naming = (page: Page) => page.getByRole('dialog', { name: /^What is (it|the new template) called\?$/ })
const field = (page: Page) => naming(page).getByRole('textbox', { name: 'Name' })
async function rename(page: Page, what = 'Rename it…') {
  await button(page, 'More about “Found on the way”').press('Enter')
  await page.getByRole('menuitem', { name: what }).press('Enter')
  await answered(page)
}

test('a new name whose template goes meanwhile is said, and stays in sight', async ({ page }) => {
  await openStill(page)
  await rename(page)
  await field(page).fill('Mine')
  await meanwhile(page, 'open-gone')
  await answered(page)
  await expect(page.locator('.pop')).toHaveCount(0)
  await expect(messages(page)).toContainText('“Found on the way” wasn’t renamed.')
  await expect(messages(page)).toContainText('It isn’t there any more.')
  await expect(lost(page)).toContainText('Mine')
  await expect(lost(page)).toContainText('a new name for a template that isn’t there any more')
})

test('Esc keeps a new name and the page says so, and “Cancel” lets it go with an Undo', async ({ page }) => {
  await openStill(page)
  await rename(page)
  await field(page).fill('Mine')
  await page.keyboard.press('Escape')
  await answered(page)
  await expect(page.locator('.pop')).toHaveCount(0)
  await awayAndBack(page)
  await expect(page.getByRole('article')).toContainText('You were calling this “Mine”.')
  await button(page, 'Go on renaming it').press('Enter')
  await answered(page)
  await expect(field(page)).toHaveValue('Mine')
  await naming(page).getByRole('button', { name: 'Cancel' }).press('Enter')
  await answered(page)
  await expect(page.getByRole('article')).not.toContainText('You were calling this')
  await button(page, 'Undo that').press('Enter')
  await answered(page)
  await expect(page.getByRole('article')).toContainText('You were calling this “Mine”.')
})

test('a no to a new template is said also after its window was closed, and its name stays', async ({ page }) => {
  await openStill(page)
  await button(page, 'New template').press('Enter')
  await answered(page)
  await field(page).fill('Question')
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  await page.keyboard.press('Escape')
  await answered(page)
  await expect(page.locator('.pop')).toHaveCount(0)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(messages(page)).toContainText('“Question” wasn’t added.')
  await expect(messages(page)).toContainText('Nonlinear isn’t running.')
  await awayAndBack(page)
  await button(page, 'Go on with “Question”').press('Enter')
  await answered(page)
  await expect(field(page)).toHaveValue('Question')
  await meanwhile(page, 'works')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.getByRole('article').getByRole('heading', { name: 'Question' })).toBeVisible()
  await expect(button(page, 'New template')).toBeVisible()
})

test('a no to a choice is said also after a look at another template', async ({ page }) => {
  await openStill(page)
  await meanwhile(page, 'holds')
  await page.locator('.template-picks').getByRole('button', { name: /^Medium Priority/ }).click()
  await page.getByRole('option', { name: 'High' }).click()
  await answered(page)
  await expect(page.locator('.pop')).toHaveCount(0)
  await inList(page).getByRole('button', { name: 'Bug', exact: true }).press('Enter')
  await answered(page)
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(messages(page)).toContainText('“Found on the way” wasn’t changed.')
})

const did = (page: Page) => page.getByRole('textbox', { name: /^What did you do/ })
async function toForm(page: Page, name: string) {
  await button(page, 'Another template').press('Enter')
  await page.getByRole('menuitemradio', { name }).press('Enter')
  await answered(page)
}

test('a choice in one form leaves the words of another form alone', async ({ page }) => {
  await openStill(page, 'FormFill')
  await did(page).fill('A long story')
  await toForm(page, 'From my phone')
  await page.getByRole('radio', { name: 'Nothing' }).press('Enter')
  await toForm(page, 'Report a bug')
  await expect(did(page)).toHaveValue('A long story')
  await toForm(page, 'From my phone')
  await expect(page.getByRole('radio', { name: 'Nothing' })).toHaveAttribute('aria-checked', 'true')
})

test('an issue takes only the answers that went into it: the words of another form stay', async ({ page }) => {
  await openStill(page, 'FormFill')
  await did(page).fill('A long story')
  await toForm(page, 'From my phone')
  await page.getByRole('radio', { name: 'Mac', exact: true }).press('Enter')
  await create(page).press('Enter')
  await answered(page)
  await expect(page.locator('.veil')).toHaveCount(0)
  await button(page, 'Open the form').click()
  await answered(page)
  await expect(inForm(page)).toBeVisible()
  await expect(did(page)).toHaveValue('A long story')
  // That one went out with the other form.
  await expect(page.getByRole('textbox', { name: /^What went wrong/ })).toHaveValue('')
})

test('words for a question that somebody took out of the form stay in sight', async ({ page }) => {
  await openStill(page, 'FormFill')
  await did(page).fill('A long story')
  await meanwhile(page, 'question-gone')
  await answered(page)
  await expect(lost(page)).toContainText('A long story')
  await expect(lost(page)).toContainText('an answer to “What did you do just before?”')
})

test('of two choices in a row each one says its own no', async ({ page }) => {
  await openStill(page)
  await meanwhile(page, 'holds')
  const pick = async (name: RegExp, to: string) => {
    await page.locator('.template-picks').getByRole('button', { name }).click()
    await answered(page)
    await page.getByRole('option', { name: to }).click()
    await answered(page)
    await expect(page.locator('.pop')).toHaveCount(0)
    await page.clock.runFor(1_600)
  }
  await pick(/^Medium Priority/, 'High')
  await pick(/^Type/, 'bug')
  await meanwhile(page, 'fails')
  await meanwhile(page, 'answers')
  await answered(page)
  await answered(page)
  await expect(sent(page)).toHaveCount(2)
  await expect(shape(page)).toContainText('The priority wasn’t changed. Nonlinear isn’t running.')
  await expect(shape(page)).toContainText('The type wasn’t changed. Nonlinear isn’t running.')
})
