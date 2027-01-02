import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'
import { isOnlySlow } from './said.ts'
import { expectBigEnough, expectNothingCutOff, looks } from './well-made.ts'

// "Who checks an agent's work" on the page "Reviews" of a team, with made-up data:
// `gallery.html?only=TeamProof`. `real-teams.spec.ts` tries the same against a real server.

/** Opens the page alone, and gives back everything that it says. */
async function open(page: Page, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await page.addInitScript(() => {
    window.addEventListener('nonlinear-press-held', (event) => {
      const { why, on } = (event as CustomEvent<{ why: string; on: string }>).detail
      console.info(`A press was held back (${why}): ${on}`)
    })
  })
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'TeamProof', mode: 'light', ...look })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.locator('.one-screen')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const HEAD = 'Who checks an agent’s work'
const ELSE = 'Exceptions'
const line = (project: number | null, type: string | null, issues: string | null) => ({ project, type, issues, pulls: null })
const edit = (from: object, to: object) => JSON.stringify({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'who_checks', from, to }] }] })
/** Everything that went to the server, in its order. */
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
/** What the window would say isn't saved. */
const notSaved = (page: Page) => page.getByRole('list', { name: 'What isn’t saved' }).getByRole('listitem')
const own = (page: Page) => page.getByRole('radiogroup', { name: HEAD })
const choice = (page: Page, name: string) => own(page).getByRole('radio', { name, exact: true })
/** What a list is closed on: its button, by the end of its name. The choice stands before it. */
const picker = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`${name.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
const others = (page: Page) => page.getByRole('list', { name: ELSE })
const rows = (page: Page) => others(page).getByRole('listitem')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
/** Picks one of a list that a button opens. */
async function pick(page: Page, opens: string, choice: string) {
  // The button can stand where a line of the list before it stood.
  await page.mouse.move(0, 0)
  await picker(page, opens).click()
  await chooseOption(page, choice)
}
/** A press on what has just come up under a pointer that hasn't moved is held back, as a
    hand's would be: see src/parts/press.ts. So the pointer goes away first. */
async function chooseOption(page: Page, name: string) {
  await expect(page.getByRole('option', { name, exact: true })).toBeVisible()
  await page.mouse.move(0, 0)
  await page.getByRole('option', { name, exact: true }).click()
}

for (const { name, colorScheme, size, ...look } of looks) {
  test(`${name}: the page can be read, and has nothing to complain about`, async ({ page }) => {
    await page.setViewportSize(size === 'usual' ? { width: 1440, height: 900 } : { width: 960, height: 640 })
    const said = await open(page, { mode: colorScheme, ...look })
    await expect(page.getByRole('heading', { name: HEAD, exact: true })).toBeVisible()
    await expect(rows(page)).toHaveCount(3)
    await expectNoBarriers(page)
    await expectNothingCutOff(page, name)
    await expectBigEnough(page, 'main')
    // And the small window in which a line is added.
    await button(page, 'Add an exception').click()
    await expect(page.getByRole('dialog', { name: ELSE })).toBeVisible()
    await expectNoBarriers(page)
    await expectNothingCutOff(page, `${name}, adding`)
    await expectBigEnough(page, '[role=dialog]')
    expect(said).toEqual([])
  })
}

test('the page says what the setting is, which lines have another choice, and where each counts', async ({ page }) => {
  await open(page)
  await expect(page.locator('.set-heading h2')).toHaveText(['What counts as done', 'Who may review', ELSE])
  await expect(page.getByRole('region', { name: HEAD })).toMatchAriaSnapshot(`
    - region "Who checks an agent’s work":
      - heading "Who checks an agent’s work" [level=3]
      - paragraph: With “Different model if available,” any other eligible agent can review if no agent using a different model is on shift.
      - radiogroup "Who checks an agent’s work":
        - radio "Different model if available" [checked]
        - radio "Any other agent"
        - radio "Only me"
        - radio "No review"
  `)
  await expect(page.getByRole('region', { name: ELSE })).toMatchAriaSnapshot(`
    - region "Exceptions":
      - heading "Exceptions" [level=2]
      - button "Add an exception": Add…
      - paragraph: Nonlinear uses the first matching rule. It checks the work type in the project, then the project, then the work type in Test, then Test.
      - list "Exceptions":
        - listitem:
          - strong: Docs
          - text: "Type of work · Every project This type is at “Checks”. Applies only if any requirement isn’t marked as met."
          - 'button "Any other agent Who checks: Docs"': Any other agent
          - 'button "Default · Any other agent, from finished issues Who checks pull requests: Docs"'
          - 'button "Remove: Docs"': Remove
        - listitem:
          - strong: Bugs in Claims and status
          - text: Type of work in a project · The nearest An agent can mark the work done without another review.
          - 'button "No review Who checks: Bugs in Claims and status"': No review
          - 'button "Only me Who checks pull requests: Bugs in Claims and status"': Only me
          - 'button "Remove: Bugs in Claims and status"': Remove
        - listitem:
          - strong: Phone app
          - text: Project · Every type of work
          - 'button "Only me Who checks: Phone app"': Only me
          - 'button "Default · Only me, from finished issues Who checks pull requests: Phone app"'
          - 'button "Remove: Phone app"': Remove
  `)
  // A separate reviewer survives an issue change, until explicitly set back to the default.
  await expect(picker(page, 'Who checks pull requests')).toContainText('Default · Different model if available, from finished issues')
  await pick(page, 'Who checks pull requests', 'Only me')
  await expect(picker(page, 'Who checks pull requests')).toContainText('Only me')
  await choice(page, 'Any other agent').click()
  await expect(choice(page, 'Any other agent')).toBeChecked()
  await expect(sent(page).last()).toHaveText(edit({ ...line(null, null, 'other_kind'), pulls: 'owner' }, { ...line(null, null, 'any_other'), pulls: 'owner' }))
  await pick(page, 'Who checks pull requests', 'Default · Any other agent, from finished issues')
  await expect(sent(page).last()).toHaveText(edit({ ...line(null, null, 'any_other'), pulls: 'owner' }, line(null, null, 'any_other')))
})

test('the team’s own choice is one press, and “No review” says what it means', async ({ page }) => {
  await open(page)
  await choice(page, 'Only me').click()
  await expect(sent(page)).toHaveText([edit(line(null, null, 'other_kind'), line(null, null, 'owner'))])
  await expect(choice(page, 'Only me')).toBeChecked()
  await choice(page, 'No review').click()
  await expect(sent(page)).toHaveCount(2)
  await expect(sent(page).last()).toHaveText(edit(line(null, null, 'owner'), line(null, null, 'nobody')))
  await expect(page.getByRole('region', { name: HEAD })).toContainText('With No review, an agent can mark the work done without another review.')
  // The same choice once more sends nothing.
  await page.mouse.move(0, 0)
  await page.clock.install()
  await page.clock.runFor(1500)
  await choice(page, 'No review').click()
  await expect(sent(page)).toHaveCount(2)
})

test('a line gets another choice, or goes, and the next line has the focus then', async ({ page }) => {
  await open(page)
  await pick(page, 'Who checks: Phone app', 'Any other agent')
  await expect(sent(page)).toHaveText([edit(line(2, null, 'owner'), line(2, null, 'any_other'))])
  await expect(picker(page, 'Who checks: Phone app')).toContainText('Any other agent')
  // What the line says for pull requests stays with it.
  await pick(page, 'Who checks: Bugs in Claims and status', 'Only me')
  await expect(sent(page).last()).toHaveText(edit({ ...line(1, 'bug', 'nobody'), pulls: 'owner' }, { ...line(1, 'bug', 'owner'), pulls: 'owner' }))
  await pick(page, 'Who checks pull requests: Bugs in Claims and status', 'Default · Only me, from finished issues')
  await expect(sent(page).last()).toHaveText(edit({ ...line(1, 'bug', 'owner'), pulls: 'owner' }, line(1, 'bug', 'owner')))
  // Taken away: what it expects to find is the line as the page shows it now.
  await button(page, 'Remove: Docs').focus()
  await page.keyboard.press('Enter')
  await expect(sent(page).last()).toHaveText(edit(line(null, 'docs', 'any_other'), line(null, 'docs', null)))
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).first()).toContainText('Bugs in Claims and status')
  // Never on nothing: the next line has it.
  await expect(rows(page).first()).toBeFocused()
  await button(page, 'Remove: Bugs in Claims and status').click()
  await button(page, 'Remove: Phone app').click()
  await expect(others(page)).toContainText('No exceptions yet. All projects and work types use the team’s reviewer settings.')
})

test('adding a line says what counts there now, and waits until it is about something', async ({ page }) => {
  await open(page)
  await button(page, 'Add an exception').click()
  const dialog = page.getByRole('dialog', { name: ELSE })
  const add = dialog.getByRole('button', { name: 'Add exception' })
  await expect(add).toBeDisabled()
  await expect(dialog.getByRole('status')).toHaveText('Choose a project, a type of work, or both. For all of Test, use “Who may review” on this page.')
  // A project of the team: the page says what counts there now, and by which line.
  await pick(page, 'Project', 'Look and feel')
  await expect(dialog.getByRole('status')).toHaveText('Now: Different model if available (set for all of Test).')
  await expect(add).toBeDisabled()
  // A type that an issue of the team has is offered too.
  await picker(page, 'Type of work').click()
  await expect(page.getByRole('option', { name: 'research', exact: true })).toBeVisible()
  await chooseOption(page, 'Docs')
  await expect(dialog.getByRole('status')).toHaveText('Now: Any other agent (set for this type in every project).')
  await pick(page, HEAD, 'Only me')
  await add.click()
  await expect(dialog).toHaveCount(0)
  await expect(sent(page)).toHaveText([edit(line(3, 'docs', null), line(3, 'docs', 'owner'))])
  // It stands where the server puts it: its project by name, after the project's own line.
  await expect(rows(page)).toHaveCount(4)
  await expect(rows(page).nth(2)).toContainText('Docs in Look and feel')
  await expect(rows(page).nth(2)).toContainText('Type of work in a project · The nearest')
})

test('a place that has a line already is changed, not added twice', async ({ page }) => {
  await open(page)
  await button(page, 'Add an exception').click()
  const dialog = page.getByRole('dialog', { name: ELSE })
  // A choice alone is about nothing yet: the team's own line is under "Who may review".
  await pick(page, HEAD, 'No review')
  await expect(dialog.getByRole('button', { name: 'Add exception' })).toBeDisabled()
  await pick(page, 'Project', 'Phone app')
  await expect(dialog.getByRole('status')).toHaveText('Now: Only me (set for the whole project).')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(sent(page)).toHaveText([edit(line(2, null, 'owner'), line(2, null, 'nobody'))])
  await expect(rows(page)).toHaveCount(3)
  // Cancel and Esc change nothing.
  await button(page, 'Add an exception').click()
  await pick(page, 'Type of work', 'Chores')
  await page.getByRole('dialog', { name: ELSE }).getByRole('button', { name: 'Cancel' }).click()
  await expect(sent(page)).toHaveCount(1)
})

test('with reviews before pull requests, each exception has its own number of them', async ({ page }) => {
  await open(page, { reviews: '' })
  const list = { rules: [{ project: null, on: true, count: 1, take_next: true, order: [] }] }
  const chore = { project: null, type: 'chore', count: 0 }
  const reviews = (from: object, to: object) => JSON.stringify({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'reviewers', from, to }] }] })
  // Who may check an open pull request says nothing here, so nobody is asked for it.
  await expect(picker(page, 'Who checks pull requests: Docs')).toHaveCount(0)
  await expect(rows(page)).toHaveCount(4)
  await expect(rows(page).first()).toContainText('Pull requests open without a review.')
  await expect(picker(page, 'Reviews before pull requests: Docs')).toContainText('Default · 1 review, from the team')
  await pick(page, 'Reviews before pull requests: Docs', 'No review')
  const both = { ...list, numbers: [chore, { project: null, type: 'docs', count: 0 }] }
  await expect(sent(page).last()).toHaveText(reviews({ ...list, numbers: [chore] }, both))
  await pick(page, 'Reviews before pull requests: Docs', 'Default · 1 review, from the team')
  await expect(sent(page).last()).toHaveText(reviews(both, { ...list, numbers: [chore] }))
  // The made-up server answers a moment later, and until then the page still has both numbers.
  await expect(picker(page, 'Reviews before pull requests: Docs')).toContainText('Default · 1 review, from the team')
  // A line that is only about its number goes with it.
  await button(page, 'Remove: Chores').click()
  await expect(sent(page).last()).toHaveText(reviews({ ...list, numbers: [chore] }, list))
  await expect(rows(page)).toHaveCount(3)
  // A project can have another number without another choice for its finished issues.
  await button(page, 'Add an exception').click()
  await pick(page, 'Project', 'Look and feel')
  await pick(page, 'Reviews before pull requests', '2 reviews')
  await page.getByRole('dialog', { name: ELSE }).getByRole('button', { name: 'Add exception' }).click()
  await expect(sent(page).last()).toHaveText(reviews(list, { ...list, numbers: [{ project: 3, type: null, count: 2 }] }))
  await expect(picker(page, 'Who checks: Look and feel')).toContainText('Default · Different model if available, from the team')
  // Without the list of what was sent: it is longer than its box by now, and only these tests have it.
  await expectNoBarriers(page, '.screen')
  await expectNothingCutOff(page, 'with reviews')
})

test('a team without anything else says so', async ({ page }) => {
  await open(page, { lines: 'none' })
  await expect(rows(page)).toHaveCount(1)
  await expect(others(page)).toContainText('No exceptions yet.')
  await expectNoBarriers(page)
})

test('what the server refuses is said, and the page shows what is there', async ({ page }) => {
  await open(page, { fails: '' })
  await choice(page, 'No review').click()
  await expect(notSaved(page)).toHaveCount(1)
  await expect(choice(page, 'Different model if available')).toBeChecked()
  await pick(page, 'Who checks: Phone app', 'No review')
  await expect(notSaved(page)).toHaveCount(2)
  await expect(picker(page, 'Who checks: Phone app')).toContainText('Only me')
  await button(page, 'Remove: Docs').click()
  await expect(notSaved(page)).toHaveCount(3)
  await expect(rows(page)).toHaveCount(3)
})

test('a change that crosses one of another window is refused, never written over', async ({ page }) => {
  await open(page)
  // The answer is held back, and meanwhile another window gives the same line another choice.
  await meanwhile(page, 'holds')
  await pick(page, 'Who checks: Phone app', 'Any other agent')
  await meanwhile(page, 'other-window')
  await expect(picker(page, 'Who checks: Phone app')).toContainText('No review')
  await meanwhile(page, 'answers')
  await expect(notSaved(page)).toHaveCount(1)
  await expect(notSaved(page)).toContainText('The team TST now has a different setting for who checks. Nothing was saved.')
  await expect(picker(page, 'Who checks: Phone app')).toContainText('No review')
  // A line whose project went into the trash meanwhile goes from the page by itself.
  await meanwhile(page, 'project-in-trash')
  await expect(rows(page)).toHaveCount(2)
})

test('while Nonlinear doesn’t answer, nothing is sent and each control says why', async ({ page }) => {
  await open(page, { away: '' })
  await choice(page, 'Only me').click({ force: true })
  await button(page, 'Remove: Docs').click({ force: true })
  await button(page, 'Add an exception').click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(sent(page)).toHaveCount(0)
  await expect(rows(page)).toHaveCount(3)
  // Each of them says why, where it stands.
  for (const control of [button(page, 'Add an exception'), button(page, 'Remove: Docs'), picker(page, 'Who checks: Docs'), choice(page, 'Only me')]) {
    await control.focus()
    await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
    await expect(control).toHaveAccessibleDescription('Unavailable while Nonlinear isn’t responding')
  }
})
