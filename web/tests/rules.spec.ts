import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes, pointAt, sayHeld } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// The rules of a team for what comes into Triage, in the gallery.

const AT = new Date('2026-12-16T14:00:00') // a Wednesday

async function open(page: Page, only = 'TriageRules', look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only, ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('heading', { name: 'Triage rules' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
async function openStill(page: Page, only?: string, look?: Record<string, string>) {
  await page.clock.install({ time: AT })
  const said = await open(page, only, look)
  await page.clock.pauseAt(new Date(AT.getTime() + 60_000))
  return said
}
const answered = (page: Page) => page.clock.runFor(500)
async function picture(page: Page, name: string) {
  const folder = process.env['PICTURES']
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` })
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const rule = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('button', { name, exact: true }) })
const names = (page: Page) => page.locator('.rule-name')
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const dialog = (page: Page) => page.getByRole('dialog', { name: /a rule for Triage$/ })
const turnOn = (page: Page) => dialog(page).getByRole('button', { name: 'Turn it on' })
const [chores, database, website, texts] = ['Chores go straight on', 'Database work', 'Website things', 'Texts can wait'] as const

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: the rules can be read, and have nothing to complain about`, async ({ page }) => {
    const complaints = await open(page, 'TriageRules', { theme, mode })
    await expectNoBarriers(page)
    await button(page, 'Add a rule').click()
    await expect(dialog(page)).toBeVisible()
    await expectNoBarriers(page, '.dialog')
    expect(complaints).toEqual([])
  })
}

for (const [name, size, look] of [
  ['usual', { width: 1440, height: 900 }, {}],
  ['least', { width: 960, height: 640 }, { font: 'lexend' }],
] as const) {
  test(`${name}: nothing is cut off, and everything can be hit`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(size)
    for (const mode of ['light', 'dark']) {
      await open(page, 'TriageRules', { mode, ...look })
      await button(page, /^More options/).click()
      await expectNothingCutOff(page)
      await picture(page, `rules-${name}-${mode}`)
      if (mode === 'light') await expectBigEnough(page, '.team-step')
      await open(page, 'TriageRuleNew', { mode, ...look })
      await button(page, /^Go on with/).click()
      await expect(dialog(page)).toContainText('14 of the last 100')
      await expectNothingCutOff(page)
      await picture(page, `rule-new-${name}-${mode}`)
      if (mode === 'light') await expectBigEnough(page, '.dialog')
    }
  })
}

test('each rule is said in a sentence, with how often it did something, and why one is off', async ({ page }) => {
  await openStill(page)
  await expect(names(page)).toHaveText([chores, database, website, texts])
  await expect(rule(page, chores)).toContainText('If the type is chore and an agent found it, it goes to To do.')
  await expect(rule(page, database)).toContainText('If the label is Database, it goes to Claims and status with the priority High.')
  await expect(rule(page, chores).getByRole('link', { name: '21 times' })).toHaveAttribute('href', '#rule-1')
  await expect(rule(page, chores).getByRole('switch')).toBeChecked()
  await expect(rule(page, website).getByRole('switch')).not.toBeChecked()
  await expect(rule(page, website)).toContainText('Turned off on Monday, because it went in a circle')
  await expect(rule(page, website)).toContainText('It moved TST-46 to the team Website, and their rule “Not ours” moved it back. After the third time Nonlinear turned both rules off. TST-46 stayed in Triage for you.')
  await expect(page.getByRole('link', { name: 'General' }).last()).toHaveAttribute('href', '#general')
})

test('one is turned off and on, a no is said at that one, and the focus stays', async ({ page }) => {
  await openStill(page)
  const its = rule(page, chores).getByRole('switch')
  await its.focus()
  await page.keyboard.press('Space')
  await answered(page)
  await expect(its).not.toBeChecked()
  await expect(sent(page)).toHaveText([JSON.stringify({ turn: { id: 1, on: false } })])
  await expect(its).toBeFocused()
  await meanwhile(page, 'fails')
  await page.keyboard.press('Space')
  await answered(page)
  await expect(its).not.toBeChecked()
  await expect(rule(page, chores)).toContainText('Not changed. Nonlinear isn’t running.')
  await meanwhile(page, 'works')
  await button(page, 'Turn it on again').press('Enter')
  await answered(page)
  await expect(sent(page).last()).toHaveText(JSON.stringify({ turn: { id: 3, on: true } }))
  await expect(rule(page, website)).not.toContainText('Turned off')
  // What had the focus is gone.
  await expect(rule(page, website).getByRole('switch')).toBeFocused()
})

test('the order is changed with the keyboard alone, shows at once, and goes back after a no', async ({ page }) => {
  await openStill(page)
  const grip = rule(page, texts).getByRole('button', { name: /Texts can wait/ }).first()
  await grip.focus()
  await page.keyboard.press('Enter')
  await answered(page)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await answered(page)
  await meanwhile(page, 'holds')
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveCount(1)
  await expect(names(page)).not.toHaveText([chores, database, website, texts])
  const order = await names(page).allTextContents()
  await meanwhile(page, 'answers')
  await answered(page)
  await expect(names(page)).toHaveText(order)

  await meanwhile(page, 'fails')
  await rule(page, chores).getByRole('button', { name: /Chores go straight on/ }).first().focus()
  await page.keyboard.press('Enter')
  await answered(page)
  await page.keyboard.press('ArrowDown')
  await answered(page)
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveCount(2)
  await expect(names(page)).toHaveText(order)
  await expect(page.locator('.team-step')).toContainText('The order wasn’t changed. Nonlinear isn’t running.')
})

test('a rule is dragged above another one', async ({ page }) => {
  await open(page)
  const grip = await rule(page, texts).locator('.rule-grip').boundingBox()
  const to = await rule(page, chores).boundingBox()
  if (!grip || !to) throw new Error('Nothing to drag.')
  await page.mouse.move(grip.x + 13, grip.y + 13)
  await page.mouse.down()
  await page.mouse.move(grip.x + 13, grip.y - 30, { steps: 5 })
  await page.mouse.move(to.x + 60, to.y + 4, { steps: 10 })
  // The list says where it would come to lie, a moment after the pointer.
  const place = page.locator('.react-aria-DropIndicator[data-drop-target]')
  await expect.poll(async () => {
    await page.mouse.move(to.x + 61, to.y + 4)
    await page.mouse.move(to.x + 60, to.y + 4)
    return (await place.boundingBox())?.y ?? 9_999
  }).toBeLessThan(to.y + 10)
  await page.mouse.up()
  await expect(sent(page)).toHaveText([JSON.stringify({ move: { id: 4, before: 1 } })])
  await expect(names(page)).toHaveText([texts, chores, database, website])
})

test('a new rule names the one that is in its way, and one press puts it above that one', async ({ page }) => {
  await openStill(page, 'TriageRuleNew')
  await button(page, 'Go on with “Bugs in the database”').press('Enter')
  await answered(page)
  await expect(dialog(page)).toContainText('Both have to be so.')
  await expect(dialog(page)).toContainText('“Database work” sets the priority, too')
  await expect(dialog(page)).toContainText('It stands above this one, so it wins: High, not Urgent.')
  await expect(dialog(page)).toContainText('It would have changed 14 of the last 100')
  await expect(page.locator('.rule-tried li')).toHaveCount(3)
  await button(page, 'Show all 14').press('Enter')
  await expect(page.locator('.rule-tried li')).toHaveCount(14)
  await button(page, 'Put this one above it').press('Enter')
  await answered(page)
  await expect(dialog(page)).not.toContainText('sets the priority, too')
  expect(await page.evaluate(() => document.activeElement?.closest('.dialog') !== null)).toBe(true)
  await turnOn(page).press('Enter')
  await answered(page)
  await expect(dialog(page)).toHaveCount(0)
  await expect(names(page)).toHaveText([chores, 'Bugs in the database', database, website, texts])
  await expect(sent(page)).toHaveCount(1)
  // The dialog fades by the real clock, and the focus goes back in the frame after that.
  await answered(page)
  await expect(button(page, 'Add a rule')).toBeFocused()
})

test('a rule is made with the keyboard alone', async ({ page }) => {
  await openStill(page, 'TriageRulesNone')
  await button(page, 'Add a rule').press('Enter')
  await answered(page)
  await expect(page.getByRole('textbox', { name: 'What is it called?' })).toBeFocused()
  await page.keyboard.type('Docs wait')
  await expect(turnOn(page)).toBeDisabled()
  const pick = async (part: string, kind: string, what: string) => {
    await dialog(page).getByRole('group', { name: part, exact: true }).getByRole('button', { name: 'Add' }).press('Enter')
    await page.getByRole('menuitem', { name: kind }).press('ArrowRight')
    await answered(page)
    await page.getByRole(/^(If)$/.test(part) ? 'menuitemcheckbox' : 'menuitemradio', { name: what, exact: true }).press('Enter')
    await answered(page)
    // One that is fading away already takes no Esc: the dialog behind it would.
    while (await page.locator('.pop:not([data-exiting])').count() > 0) {
      await page.keyboard.press('Escape')
      await answered(page)
    }
    await expect(page.locator('.pop')).toHaveCount(0)
  }
  await pick('If', 'Type', 'docs')
  await pick('Then', 'Status', 'Backlog')
  await expect(dialog(page).locator('.rule-fit')).toHaveText(['Type is docs', 'Status becomes Backlog'])
  await pick('Then', 'Priority', 'Low')
  // One is taken away again: the focus goes to what comes after it.
  await button(page, 'Take Priority away').press('Enter')
  await answered(page)
  expect(await page.evaluate(() => document.activeElement?.closest('.rule-fits') !== null)).toBe(true)
  await turnOn(page).press('Enter')
  await answered(page)
  await expect(rule(page, 'Docs wait')).toContainText('If the type is docs, it goes to Backlog.')
})

test('what is done at once is never looked at, and that is said before', async ({ page }) => {
  await openStill(page, 'TriageRulesNone')
  await button(page, 'Add a rule').press('Enter')
  await dialog(page).getByRole('group', { name: 'Then', exact: true }).getByRole('button', { name: 'Add' }).press('Enter')
  await page.getByRole('menuitem', { name: 'Status' }).press('ArrowRight')
  await answered(page)
  // There are so many statuses that they have a line to search with.
  await page.keyboard.type('Done')
  await answered(page)
  await page.keyboard.press('Enter')
  await answered(page)
  await expect(dialog(page)).toContainText('Nobody looks at it then.')
})

test('a rule is changed, and a no keeps the dialog open with all that was written', async ({ page }) => {
  await openStill(page)
  // The arrows go from rule to rule, and Tab to what is in one.
  await page.getByRole('grid', { name: 'Triage rules' }).focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(rule(page, website)).toBeFocused()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab')
  await expect(button(page, 'Change it…')).toBeFocused()
  await page.keyboard.press('Enter')
  await answered(page)
  const name = page.getByRole('textbox', { name: 'What is it called?' })
  await expect(name).toHaveValue(website)
  await name.fill('All of the website')
  await page.keyboard.press('Escape')
  await answered(page)
  await expect(dialog(page)).toHaveCount(0)
  // Where it was opened, the focus is again.
  await answered(page)
  await expect(button(page, 'Change it…')).toBeFocused()
  await button(page, website).press('Enter')
  await answered(page)
  // The draft is still there.
  await expect(name).toHaveValue('All of the website')
  await meanwhile(page, 'fails')
  await turnOn(page).press('Enter')
  await answered(page)
  await expect(dialog(page)).toContainText('Not saved. Nonlinear isn’t running. Try again in a moment. What you wrote is still here.')
  await expect(name).toHaveValue('All of the website')
  await meanwhile(page, 'works')
  await turnOn(page).press('Enter')
  await answered(page)
  await expect(names(page)).toHaveText([chores, database, 'All of the website', texts])
  await expect(rule(page, 'All of the website').getByRole('switch')).toBeChecked()
})

test('a rule that somebody else changed meanwhile isn’t written over', async ({ page }) => {
  await openStill(page)
  await button(page, database).press('Enter')
  await answered(page)
  await meanwhile(page, 'rule-renamed')
  await page.getByRole('textbox', { name: 'What is it called?' }).fill('Mine')
  await dialog(page).getByRole('button', { name: 'Save it' }).press('Enter')
  await answered(page)
  await expect(dialog(page)).toContainText('Somebody changed this rule meanwhile. Nothing was written over.')
})

test('how often an issue may be handed on takes any whole number', async ({ page }) => {
  await openStill(page)
  const more = button(page, /^More options/)
  await more.press('Enter')
  const field = page.getByRole('textbox', { name: 'How many teams may hand it on' })
  await expect(field).toHaveValue('3')
  await field.fill('none')
  await expect(page.getByText('Write a whole number, 1 or more.')).toBeVisible()
  await field.fill('250')
  await field.press('Enter')
  await answered(page)
  await expect(sent(page)).toHaveText([JSON.stringify({ hand_ons: 250 })])
  await expect(field).toHaveValue('250')
})

test('while Nonlinear doesn’t answer, nothing changes, and it says why', async ({ page }) => {
  await openStill(page)
  await meanwhile(page, 'away')
  await page.clock.runFor(1_600)
  await rule(page, chores).getByRole('switch').focus()
  await expect(rule(page, chores).getByRole('switch')).toHaveAccessibleDescription('Not while Nonlinear doesn’t answer')
  await page.keyboard.press('Space')
  await pointAt(page, button(page, 'Add a rule'))
  await page.mouse.down()
  await page.mouse.up()
  await page.clock.runFor(1_000)
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await expect(dialog(page)).toHaveCount(0)
  await expect(rule(page, chores).getByRole('switch')).toBeChecked()
  await expect(sent(page)).toHaveCount(0)
})
