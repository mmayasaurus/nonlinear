import { expect, test, type Page } from '@playwright/test'
import { asked, expectAboveKeyboard, expectInSight, expectMadeForAPhone, expectOnPage, expectUncovered, looks, meanwhile, open, press, readSheet, tap, wereWriting } from './phone.ts'

// One issue on the phone: its fields, its talk and its menu.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const inSheet = (page: Page, name: string | RegExp) => page.locator('.sheet').getByRole('button', { name })
const menu = (page: Page) => button(page, 'What you can do with it')

for (const { name, ...look } of looks) {
  test(`${name}: every kind of issue can be read, pressed and reached`, async ({ page }) => {
    test.slow() // axe looks at six pages
    const said: string[] = []
    for (const show of ['PhoneIssue', 'PhoneIssueWaits', 'PhoneIssueStuck', 'PhoneIssueCheck', 'PhoneIssueOutside']) {
      await test.step(show, async () => {
        said.push(...(await open(page, show, look)))
        await expectMadeForAPhone(page, look)
      })
    }
    expect(said).toEqual([])
  })
  test(`${name}: every page of its menu can be read, pressed and reached`, async ({ page }) => {
    test.slow()
    const said = await open(page, 'PhoneIssue', look)
    await tap(page, menu(page))
    await expectMadeForAPhone(page, look, '.sheet-frame')
    for (const line of [/^Status/, /^Priority/, /^Due/, /^Labels/, /^Tell me about it/]) {
      await test.step(String(line), async () => {
        await tap(page, inSheet(page, line))
        await expectMadeForAPhone(page, look, '.sheet-frame')
        await tap(page, inSheet(page, 'TST-14'))
        await expect(inSheet(page, /^Status/)).toBeVisible()
      })
    }
    for (const [line, leave] of [[/^End agent-a’s claim/, 'Leave it'], [/^Put it in the trash/, 'Keep it']] as const) {
      await test.step(String(line), async () => {
        await tap(page, inSheet(page, line))
        await expectMadeForAPhone(page, look, '.sheet-frame')
        await tap(page, inSheet(page, leave))
        await expect(page.locator('.sheet')).toHaveCount(0)
        if (leave === 'Leave it') await tap(page, menu(page))
      })
    }
    expect(said).toEqual([])
  })
}

test('what it is, who has it, and what “done” means', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await expect(page.getByRole('heading', { level: 1, name: 'Two agents can’t claim the same issue' })).toBeVisible()
  await expect(page.getByText('agent-a is working on it')).toBeVisible()
  await expect(page.getByText(/^for 12 min, last heard 2 min ago$/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Done means 2 of 3 shown' })).toBeVisible()
  await expect(page.getByText('Shown by agent-a, 9 min ago')).toBeVisible()
  await expect(page.getByText('Not shown yet', { exact: true })).toBeVisible()
})

test('its talk: a handoff, what was done, a film, and your own words at the right', async ({ page }) => {
  await open(page, 'PhoneIssue')
  const talk = page.locator('.talk')
  await expect(talk).toContainText('left a handoff')
  await expect(talk).toContainText('Works: Letting the database refuse the second claim.')
  await expect(talk).toContainText('agent-a claimed it')
  await expect(talk.locator('li[data-mine]')).toContainText('Good. Show me the 200 at once before you finish.')
  await tap(page, talk.getByRole('button', { name: /^Play app-closes-mid-claim.mov/ }))
  await expect(talk.locator('video')).toBeVisible()
})

test('further down its title stands above what scrolls', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await expect(page.locator('.title-above')).toHaveCount(0)
  await page.getByRole('heading', { name: 'Talk and history' }).scrollIntoViewIfNeeded()
  await page.locator('.talk li').last().scrollIntoViewIfNeeded()
  await expect(page.locator('.title-above')).toHaveText('Two agents can’t claim the same issue')
})

test('a comment goes out, waits for the Mac, and can be taken back', async ({ page }) => {
  await open(page, 'PhoneIssue', {}, { mac: 'offline' })
  const own = page.getByRole('textbox', { name: 'Write to agent-a' })
  await own.fill('Try it with 500, too.')
  await tap(page, button(page, 'Send'))
  await expect(own).toHaveValue('')
  const mine = page.locator('.talk li[data-mine]').last()
  await expect(mine).toContainText('Try it with 500, too.')
  await expect(mine).toContainText('Your comment waits to be sent')
  await tap(page, mine.getByRole('button', { name: /^Take back/ }))
  await expect(page.locator('.talk')).not.toContainText('Try it with 500, too.')
  await expect(own).toHaveValue('Try it with 500, too.')
})

test('a comment that the Mac refuses says why, and the words stay', async ({ page }) => {
  await open(page, 'PhoneIssue', {}, { refuse: '1' })
  await page.getByRole('textbox').fill('Hello')
  await tap(page, button(page, 'Send'))
  await expect(page.getByText('Somebody has just put this issue in the trash.')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveValue('Hello')
})

test('a value is changed where it stands, and in the menu', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await tap(page, button(page, 'Priority: Urgent'))
  await expect(page.getByRole('option', { name: 'Urgent' })).toHaveAttribute('aria-selected', 'true')
  await tap(page, page.getByRole('option', { name: 'High' }))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Priority: High')).toBeVisible()
  await tap(page, menu(page))
  await tap(page, inSheet(page, /^Status/))
  // Back to the menu, and not out of it.
  await tap(page, inSheet(page, 'TST-14'))
  await tap(page, inSheet(page, /^Status/))
  await tap(page, page.getByRole('option', { name: 'To do' }))
  await expect(button(page, 'Status: To do')).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['change TST-14 {"is":"priority","to":2}', 'change TST-14 {"is":"status","to":2}'])
})

test('a day by one press, any other day, and none', async ({ page }) => {
  await open(page, 'PhoneIssue')
  const due = async () => {
    await tap(page, menu(page))
    await tap(page, inSheet(page, /^Due/))
  }
  await due()
  await page.getByLabel('Another day').fill('2027-03-04')
  await tap(page, button(page, 'Due March 4'))
  await due()
  await tap(page, page.getByRole('option', { name: 'No date' }))
  await expect.poll(() => asked(page)).toEqual(['change TST-14 {"is":"due","to":"2027-03-04"}', 'change TST-14 {"is":"due","to":null}'])
})

test('several labels, and of a group only one', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await tap(page, menu(page))
  await tap(page, inSheet(page, /^Labels/))
  await expect(page.getByRole('option', { name: 'Database' })).toHaveAttribute('aria-selected', 'true')
  // Those without a group stand before the first heading, so that none looks as if it were of a group.
  await expect(page.locator('.pick :is(.pick-group, [role=option])')).toHaveText(['Database', 'Import', 'Small', 'Size', 'Small', 'Big'])
  // There is one without a group that has the same name.
  const small = page.getByRole('group', { name: 'Size' }).getByRole('option', { name: 'Small' })
  await tap(page, small)
  await tap(page, page.getByRole('option', { name: 'Big' }))
  await expect(small).toHaveAttribute('aria-selected', 'false')
  await tap(page, button(page, 'Done'))
  await expect.poll(async () => (await asked(page)).at(-1)).toBe('change TST-14 {"is":"labels","to":[1,4]}')
})

test('how much one hears of it', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await tap(page, menu(page))
  await tap(page, inSheet(page, /^Tell me about it/))
  await expect(page.getByText('Questions to you and checks still come through.')).toBeVisible()
  await tap(page, page.getByRole('option', { name: 'Nothing' }))
  await expect.poll(() => asked(page)).toEqual(['change TST-14 {"is":"tell","to":"nothing"}'])
})

test('ending a claim and the trash are asked about first, and “no” does nothing', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await tap(page, menu(page))
  await tap(page, inSheet(page, 'End agent-a’s claim…'))
  const ask = page.getByRole('alertdialog')
  await expect(ask).toContainText('The issue goes back to To do, and what agent-a found out stays with it. agent-a is told at its next step.')
  await tap(page, button(page, 'Leave it'))
  await expect(ask).toHaveCount(0)
  await tap(page, menu(page))
  await tap(page, inSheet(page, 'Put it in the trash'))
  await expect(ask).toContainText('On your Mac you can take it out of the trash again.')
  await tap(page, button(page, 'Keep it'))
  expect(await asked(page)).toEqual([])
  await tap(page, menu(page))
  await tap(page, inSheet(page, 'End agent-a’s claim…'))
  await tap(page, button(page, 'End the claim'))
  await expect(page.getByText('Nobody has it')).toBeVisible()
  expect((await asked(page))[0]).toMatch(/^change TST-14 {"is":"end_claim","whose":"agent-a","since":\d+}$/)
})

test('what waits for you there leads to where it is answered', async ({ page }) => {
  await open(page, 'PhoneIssueStuck')
  await expect(page.locator('.holds')).toContainText('It stops after the first page every time.')
  await tap(page, page.getByRole('link', { name: 'agent-c asks you something Answer' }))
  await open(page, 'PhoneIssueCheck')
  await tap(page, page.getByRole('link', { name: 'It needs your check Look' }))
  await expect(button(page, 'Accept')).toBeVisible()
})

test('a text from outside keeps its mark, and what it orders stays text', async ({ page }) => {
  await open(page, 'PhoneIssueOutside')
  await expect(page.locator('.one > .outside-mark')).toHaveText('From outside')
  // A change of theirs too, and not only what they said.
  await expect(page.locator('.talk li').filter({ hasText: 'changed the title' })).toContainText('From outside')
  await expect(page.locator('.talk li').filter({ hasText: 'Is there any news?' })).toContainText('From outside')
})

test('the keyboard covers nothing that is written', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneIssue', { size }, { keyboard: '1' })
    await page.getByRole('textbox').click()
    await expectUncovered(page.locator('.field-box'), size)
    await expectInSight(page, { size }, size === 'usual' ? 292 : 260)
  }
})

test('the keyboard covers neither a day of one’s own nor its button', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneIssue', { size }, { keyboard: '1' })
    await tap(page, menu(page))
    await tap(page, inSheet(page, /^Due/))
    await expectAboveKeyboard(page, page.getByLabel('Another day'), size)
    await page.getByLabel('Another day').fill('2027-03-04')
    await expectUncovered(button(page, 'Due March 4'), size)
  }
})

test('a comment and a change that the Mac didn’t take say why, and the words come back', async ({ page }) => {
  await open(page, 'PhoneIssueRefused')
  const change = page.locator('[data-key="w4"]')
  const words = page.locator('[data-key="w1"]')
  for (const one of [change, words]) await expect(one).toContainText('Somebody has just put this issue in the trash.')
  await page.getByRole('textbox').fill('And tell me then')
  await tap(page, button(page, 'Let it go: Try it with 500, too.'))
  await expect(words).toHaveCount(0)
  // What was written since stays, below it.
  await expect(page.getByRole('textbox')).toHaveValue('Try it with 500, too.\n\nAnd tell me then')
  await tap(page, button(page, 'Let it go: Priority: High'))
  await expect(change).toHaveCount(0)
})

test('the focus goes to the next line when a comment or a change is taken back', async ({ page }) => {
  await open(page, 'PhoneIssueWaits')
  await press(page, button(page, 'Take back: Try it with 500, too.'))
  await expect(page.locator('.talk li').last()).toBeFocused()
  await press(page, button(page, 'Take back: Priority: High'))
  await expect(button(page, /^Take back/)).toHaveCount(0)
  await expectOnPage(page)
})

test('a sheet gives the focus back to what opened it, also from its second page', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await press(page, button(page, 'Priority: Urgent'))
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Priority: Urgent')).toBeFocused()
  await press(page, menu(page))
  await press(page, inSheet(page, /^Status/))
  await expect(page.getByRole('dialog', { name: 'Status' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toBeFocused()
  await press(page, menu(page))
  await press(page, inSheet(page, /^Status/))
  await press(page, inSheet(page, 'TST-14'))
  await expect(inSheet(page, /^Status/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu(page)).toBeFocused()
})

test('after sending the focus stays in the field', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await page.getByRole('textbox').fill('Hello')
  await press(page, button(page, 'Send'))
  await expect(page.getByRole('textbox')).toHaveValue('')
  await expect(page.getByRole('textbox')).toBeFocused()
})

test('what you wrote says that it was you', async ({ page }) => {
  await open(page, 'PhoneIssueWaits')
  const mine = page.locator('.talk li[data-mine]')
  await expect(mine.first()).toHaveText(/^You: ?Good\. Show me the 200 at once/)
  await expect(mine.last()).toHaveText(/^You: ?Try it with 500, too\./)
})

test('words about a check that is over are on the page of its issue', async ({ page }) => {
  await open(page, 'PhoneCheck')
  await tap(page, button(page, 'Send back'))
  await page.getByRole('textbox').fill('The card still shows it')
  await meanwhile(page, 'anew')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.evaluate(() => { window.location.hash = 'issue/TST-6' })
  await expect(wereWriting(page)).toContainText('The card still shows it')
  await expect(wereWriting(page)).toContainText('about a check that is over')
})

test('the question about a claim goes when somebody else has the issue, and doesn’t come back', async ({ page }) => {
  await open(page, 'PhoneIssue')
  await press(page, menu(page))
  await press(page, inSheet(page, /^End agent-a’s claim/))
  await expect(page.getByRole('alertdialog', { name: 'End agent-a’s claim?' })).toBeVisible()
  await meanwhile(page, 'hands over')
  await expect(page.getByText('agent-c is working on it')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(menu(page)).toBeFocused()
  await tap(page, menu(page))
  await tap(page, inSheet(page, /^End agent-c’s claim/))
  await tap(page, button(page, 'End the claim'))
  await expect.poll(() => asked(page)).toHaveLength(1)
  expect((await asked(page))[0]).toContain('"whose":"agent-c"')
})

test('a PDF that has come is opened, and not fetched once more', async ({ page }) => {
  await open(page, 'PhoneIssuePdf')
  const file = page.locator('.talk').getByRole('button', { name: /^Open claims.pdf/ })
  await expect(file).toContainText('On your Mac')
  await press(page, file)
  await expect(file).toContainText('On this phone')
  await expect(file).toBeFocused()
  await press(page, file)
  await expect.poll(() => asked(page)).toEqual(['fetch claims.pdf', expect.stringMatching(/^open claims.pdf blob:/)])
})

test('a label in a group isn’t taken for the one with the same name', async ({ page }) => {
  await open(page, 'PhoneIssueTwoLabels')
  await tap(page, menu(page))
  await tap(page, inSheet(page, /^Labels/))
  const chosen = page.getByRole('option', { selected: true })
  await expect(chosen).toHaveCount(1)
  await tap(page, page.getByRole('option', { name: 'Import' }))
  await expect.poll(() => asked(page)).toEqual(['change TST-14 {"is":"labels","to":[9,2]}'])
})

test('each line of “Done means” says who showed it and when, with the words and the file that show it', async ({ page }) => {
  await open(page, 'PhoneIssueCheck')
  const lines = page.locator('.means-of-phone li')
  await expect(lines).toHaveCount(3)
  for (const line of await lines.all()) await expect(line).toContainText(/Shown by agent-a, .+ ago/)
  await expect(lines.nth(1)).toContainText('“40 changes, each one back and forth.”')
  await tap(page, lines.nth(0).getByRole('button', { name: /^Play undo-on-the-board.mov/ }))
  await expect(lines.nth(0).locator('video[aria-label="undo-on-the-board.mov"]')).toBeVisible()
  await tap(page, lines.nth(2).getByRole('button', { name: /^Show both-values.png/ }))
  await expect(lines.nth(2).getByRole('img', { name: 'both-values.png' })).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['fetch undo-on-the-board.mov', 'fetch both-values.png'])
  await meanwhile(page, 'trashes the film')
  await expect(lines.nth(0)).toContainText('With a file that isn’t there any more')
})

test('a line that you showed says so, and its PDF from outside is marked and opened', async ({ page }) => {
  await open(page, 'PhoneIssuePdf')
  const line = page.locator('.means-of-phone li').first()
  await expect(line).toContainText('Shown by you, 9 min ago')
  await expect(line).toContainText('From outside')
  const file = line.getByRole('button', { name: /^Open claims.pdf/ })
  await press(page, file)
  await expect(file).toContainText('On this phone')
  await press(page, file)
  await expect.poll(() => asked(page)).toEqual(['fetch claims.pdf', expect.stringMatching(/^open claims.pdf blob:/)])
})

test('the focus stays on a line of “Done means” when its file goes', async ({ page }) => {
  await open(page, 'PhoneIssueCheck')
  const line = page.locator('.means-of-phone li').first()
  await line.getByRole('button', { name: /^Play undo-on-the-board.mov/ }).focus()
  await meanwhile(page, 'trashes the film')
  await expect(line.getByRole('button')).toHaveCount(0)
  await expect(line).toBeFocused()
})

test('the next line of “Done means” has the focus when one is taken away', async ({ page }) => {
  await open(page, 'PhoneIssueCheck')
  const lines = page.locator('.means-of-phone li')
  await lines.first().getByRole('button').focus()
  await meanwhile(page, 'takes a line away')
  await expect(lines).toHaveCount(2)
  await expect(lines.first()).toContainText('An undo can be undone')
  await expect(lines.first()).toBeFocused()
})

test('what waits keeps the focus on its line when it can’t be taken back any more', async ({ page }) => {
  for (const [says, key] of [['Priority: High', 'w4'], ['Try it with 500, too.', 'w1']] as const) {
    await open(page, 'PhoneIssueWaits')
    await button(page, `Take back: ${says}`).focus()
    await meanwhile(page, 'goes out')
    await expect(button(page, /^Take back/)).toHaveCount(0)
    await expect(page.locator(`[data-key="${key}"]`)).toBeFocused()
  }
})

test('a question in the talk keeps the focus on its line when it is answered', async ({ page }) => {
  await open(page, 'PhoneIssueStuck')
  await page.getByRole('link', { name: 'Answer it' }).focus()
  await meanwhile(page, 'answered there')
  await expect(page.locator('[data-key="ask 2"]')).toContainText('You: Keep trying')
  await expect(page.locator('[data-key="ask 2"]')).toBeFocused()
})

test('the focus stays in the menu when the claim ends that it could end', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneIssue')
  await tap(page, menu(page))
  await readSheet(page)
  await inSheet(page, /^End agent-a’s claim/).focus()
  await meanwhile(page, 'lets go')
  await expect(inSheet(page, /^End /)).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeFocused()
})
