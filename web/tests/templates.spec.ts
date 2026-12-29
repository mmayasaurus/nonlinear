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

test('what the server refuses is kept, said at its place, and can be saved again', async ({ page }) => {
  await openStill(page)
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine')
  // Somebody else changes the same thing meanwhile.
  await meanwhile(page, 'title-changes')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toContainText('Not saved. Somebody changed this template meanwhile. Nothing was written over. What you wrote is still here.')
  await expect(button(page, 'Title: Mine')).toBeVisible()
  await button(page, /^Title: /).press('Enter')
  await page.getByRole('textbox', { name: 'Title' }).fill('Mine all the same')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(page.locator('.template-title')).toHaveText('Mine all the same')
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

test('the one that is open goes by somebody else’s doing, and that is said', async ({ page }) => {
  await openStill(page, 'TemplatesForm')
  await expect(page.locator('.template-asks li')).toHaveCount(5)
  await meanwhile(page, 'open-gone')
  await answered(page)
  await expect(page.getByText('This isn’t here any more.')).toBeVisible()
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
  await expect(inForm(page)).toContainText('2 answers are still missing')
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
