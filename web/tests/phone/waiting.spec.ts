import { expect, test, type Page } from '@playwright/test'
import { heldIn, pointAt, press as pressHere } from '../gallery.ts'
import { expectNothingCutOff } from '../well-made.ts'
import { toEndOfText } from '../keys.ts'
import { asked, expectAboveKeyboard, expectForFingers, expectInSight, expectMadeForAPhone, expectOnPage, expectUncovered, inGroup, looks, meanwhile, open, press, tap, wereWriting } from './phone.ts'

// "Waiting on you" on the phone, with made-up things that wait.

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true })
const KEEP = 'Should answered questions stay in the inbox for a day?'
const IMPORT = 'The import failed three times. Keep trying, or hand it over?'

for (const { name, ...look } of looks) {
  for (const show of ['PhoneWaits', 'PhoneAsk', 'PhoneCheck', 'PhoneSaid', 'PhoneWaitsNotice']) {
    test(`${show}, ${name}: it can be read, pressed and reached`, async ({ page }) => {
      const said = await open(page, show, look)
      await expectMadeForAPhone(page, look)
      expect(said).toEqual([])
    })
  }
  test(`what you saw, ${name}: it can be read, pressed and reached`, async ({ page }) => {
    const said = await open(page, 'PhoneCheck', look)
    await meanwhile(page, 'saw it')
    await expect(page.getByRole('textbox', { name: 'What you saw' })).toBeVisible()
    await expectMadeForAPhone(page, look)
    expect(said).toEqual([])
  })
  test(`words without a field, ${name}: they can be read, pressed and reached`, async ({ page }) => {
    const said = await open(page, 'PhoneWaits', look, {}, 'thing/ask-15')
    await page.getByRole('textbox').fill('Only on weekdays')
    await meanwhile(page, 'answered')
    await expect(wereWriting(page)).toBeVisible()
    await expectMadeForAPhone(page, look)
    await tap(page, button(page, 'Throw mine away'))
    // The message lies over the page for a moment, so axe can't tell what is behind the words there.
    await expect(button(page, 'Undo that')).toBeVisible()
    await expectNothingCutOff(page)
    await expectForFingers(page)
    await expectInSight(page, look)
    expect(said).toEqual([])
  })
}

test('the list says what waits, for how long, and from whom', async ({ page }) => {
  // In the first hour after midnight, what was asked an hour ago was asked yesterday.
  await page.clock.setFixedTime(new Date().setHours(12, 0, 0, 0))
  await open(page, 'PhoneWaits')
  await expect(page.locator('.phone')).toMatchAriaSnapshot(`
    - main:
      - heading "Waiting on you" [level=1]
      - link "Settings of this phone"
      - list:
        - listitem:
          - heading "To answer 3" [level=2]
        - listitem:
          - link "agent-d, TST-15 8 min Should answered questions stay in the inbox for a day?"
        - listitem:
          - link "agent-b, TST-21 25 min The import failed three times. Keep trying, or hand it over?"
        - listitem:
          - 'link "agent-h, TST-9 1 hr Which pencil line do you like: thin or medium?"'
        - listitem:
          - heading "To check 1" [level=2]
        - listitem:
          - link /agent-a, TST-6 .* Undo anything an agent did/
        - listitem:
          - heading "Passed on for you 1" [level=2]
        - listitem:
          - link "agent-a, TST-6 20 min OK to remove 3 finished worktrees?"
      - link "Go through all 4"
      - status
    - navigation "Main":
      - list:
        - listitem:
          - link "Waiting 4"
        - listitem:
          - link "Inbox Something new"
        - listitem:
          - link "Issues"
        - listitem:
          - link "Crew"
  `)
  await expect(page.getByRole('link', { name: 'Waiting 4' })).toHaveAttribute('aria-current', 'page')
})

test('nothing waits: it says so, and there is nothing to go through', async ({ page }) => {
  await open(page, 'PhoneWaitsNothing')
  await expect(page.getByRole('heading', { name: 'Nothing waits for you' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Go through/ })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Waiting', exact: true })).toBeVisible()
})

test('a question is answered by a choice, with the advice first', async ({ page }) => {
  await open(page, 'PhoneAsk', {}, {}, 'thing/ask-15')
  await expect(page.locator('.low button').first()).toHaveAccessibleName(/^Keep them for a day\s*agent-d’s pick$/)
  await tap(page, button(page, 'Remove them right away'))
  await expect.poll(() => asked(page)).toEqual(['answer 15 Remove them right away'])
})

test('a question is answered in own words, over several lines, and only the button sends', async ({ page }) => {
  await open(page, 'PhoneAsk')
  const own = page.getByRole('textbox', { name: 'Or say it your way' })
  await expect(button(page, 'Send')).toBeDisabled()
  await own.fill('Keep them for two days.')
  await own.press('Enter')
  await own.pressSequentially('Then remove them.')
  expect(await asked(page)).toEqual([])
  await tap(page, button(page, 'Send'))
  await expect.poll(() => asked(page)).toEqual(['answer 15 Keep them for two days.\nThen remove them.'])
})

test('words that were begun are still there after looking at something else', async ({ page }) => {
  await open(page, 'PhoneAsk', {}, {}, 'thing/ask-15')
  await page.getByRole('textbox').fill('I am not sure')
  await tap(page, page.getByRole('link', { name: 'Waiting' }))
  await tap(page, page.getByRole('link', { name: /TST-15/ }))
  await expect(page.getByRole('textbox')).toHaveValue('I am not sure')
})

test('“Go through all” goes from one to the next, and ends in words', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneWaits')
  await tap(page, page.getByRole('link', { name: 'Go through all 4' }))
  await expect(heading(page, KEEP)).toBeVisible()
  await expect(page.getByText('1 of 4')).toBeVisible()
  await tap(page, button(page, /^Keep them for a day/))
  // The answer waits five seconds, and the next question is there already.
  await expect(heading(page, IMPORT)).toBeVisible()
  await expect(page.getByRole('main').getByText('Goes to agent-d in 5 seconds')).toBeVisible()
  await tap(page, page.getByRole('link', { name: 'Later' }))
  await expect(page.getByText('3 of 4')).toBeVisible()
  await tap(page, page.getByRole('link', { name: 'Later' }))
  await expect(heading(page, 'Undo anything an agent did')).toBeVisible()
  // There is nothing after the last one.
  await expect(page.getByRole('link', { name: 'Later' })).toHaveCount(0)
  await tap(page, button(page, 'Accept'))
  await expect(heading(page, 'That was all of it')).toBeVisible()
  await expect(page.getByText('2 things wait until later. They stay where they are.')).toBeVisible()
  await tap(page, page.getByRole('link', { name: 'Back to them' }))
  await expect(page.getByRole('link', { name: 'Go through all 2' })).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['answer 15 Keep them for a day', 'check TST-6 as seen true Accepted.'])
})

test('an answer can be taken back from the next question, and not once its seconds are over', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneAsk')
  await tap(page, button(page, /^Keep them for a day/))
  await tap(page, button(page, 'Take back: Keep them for a day'))
  await expect(heading(page, KEEP)).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['answer 15 Keep them for a day', 'takeBack 15'])
  await tap(page, button(page, /^Keep them for a day/))
  await expect(heading(page, IMPORT)).toBeVisible()
  await page.clock.runFor(5000)
  await expect(button(page, /Take back/)).toHaveCount(0)
})

test('a check shows its proof, and Accept accepts it', async ({ page }) => {
  await open(page, 'PhoneCheck')
  await expect(page.getByText('agent-a finished this')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Done means' })).toBeVisible()
  await expect(page.getByText('See the film above')).toBeVisible()
  await expect(page.getByText('With a picture, both-values.png')).toBeVisible()
  await tap(page, button(page, /^Play undo-on-the-board.mov/))
  await expect(page.locator('video[aria-label="undo-on-the-board.mov"]')).toBeVisible()
  await tap(page, button(page, /^Show both-values.png/))
  await expect(page.getByRole('img', { name: 'both-values.png' })).toBeVisible()
  await expectForFingers(page)
  await tap(page, button(page, 'Accept'))
  await expect.poll(() => asked(page)).toEqual(['fetch undo-on-the-board.mov', 'fetch both-values.png', 'check TST-6 as seen true Accepted.'])
})

test('while the Mac sleeps a proof says when it comes, and all else can be done', async ({ page }) => {
  await open(page, 'PhoneCheck', {}, { mac: 'asleep' })
  await expect(page.getByText('Comes when your Mac is back')).toHaveCount(2)
  await expect(button(page, /^Play undo-on-the-board.mov/)).toHaveCount(0)
  await tap(page, button(page, 'Accept'))
  await expect.poll(() => asked(page)).toEqual(['check TST-6 as seen true Accepted.'])
})

test('sending back needs words, and “Cancel” keeps them', async ({ page }) => {
  await open(page, 'PhoneCheck')
  await tap(page, button(page, 'Send back'))
  const sheet = page.getByRole('dialog', { name: 'What is missing?' })
  await expect(sheet.getByRole('textbox', { name: 'What is missing?' })).toBeFocused()
  await expect(sheet.getByRole('button', { name: 'Send it back' })).toBeDisabled()
  await sheet.getByRole('textbox').fill('The card still shows the label.')
  await tap(page, sheet.getByRole('button', { name: 'Cancel' }))
  await expect(sheet).toHaveCount(0)
  await tap(page, button(page, 'Go on writing'))
  await expect(sheet.getByRole('textbox')).toHaveValue('The card still shows the label.')
  await tap(page, sheet.getByRole('button', { name: 'Send it back' }))
  await expect(sheet).toHaveCount(0)
  await expect.poll(() => asked(page)).toEqual(['check TST-6 as seen false The card still shows the label.'])
})

for (const size of ['usual', 'least'] as const) {
  test(`the keyboard covers nothing that is written or pressed, ${size}`, async ({ page }) => {
    const covered = size === 'usual' ? 292 : 260
    await open(page, 'PhoneCheck', { size }, { keyboard: '1' })
    await tap(page, button(page, 'Send back'))
    const sheet = page.getByRole('dialog', { name: 'What is missing?' })
    await sheet.getByRole('textbox').fill('One\nTwo\nThree\nFour\nFive\nSix')
    await expectInSight(page, { size }, covered)
    await open(page, 'PhoneAsk', { size }, { keyboard: '1' })
    await page.getByRole('textbox').click()
    await expectUncovered(page.locator('.field-box'), size)
  })
}

test('the keyboard doesn’t cover what you say that you answered', async ({ page }) => {
  for (const size of ['usual', 'least'] as const) {
    await open(page, 'PhoneSaidNothing', { size }, { keyboard: '1' })
    await expectAboveKeyboard(page, page.getByRole('textbox', { name: 'What you answered' }), size)
  }
})

test('an accept that comes too late accepts nothing, and shows what is there now', async ({ page }) => {
  await open(page, 'PhoneCheck', {}, { late: '1' })
  await tap(page, button(page, 'Accept'))
  await expect(page.getByRole('main').getByText('Nothing was accepted.')).toBeVisible()
  await expect(page.getByText(/You had seen/)).toBeVisible()
  await expect(button(page, 'Accept')).toBeVisible()
})

test('“That’s not what I said” opens the question again, and it is answered right there', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneSaid')
  await expect(page.getByText('agent-a passed on your answer')).toBeVisible()
  await expect(page.getByText('“Yes, remove them.”')).toBeVisible()
  await tap(page, button(page, 'That’s not what I said'))
  await expect(page.getByRole('main').getByText('agent-a is told that you didn’t say that. The question is open again.')).toBeVisible()
  await tap(page, button(page, 'No, keep them'))
  await expect.poll(() => asked(page)).toEqual(['notMine 6', 'answer 6 No, keep them'])
})

test('an answer that was passed on can be made one’s own', async ({ page }) => {
  await open(page, 'PhoneSaid')
  await tap(page, button(page, 'Yes, I said that'))
  await expect.poll(() => asked(page)).toEqual(['mine 6'])
})

test('of an answer without its words nobody can say yes to anything', async ({ page }) => {
  await open(page, 'PhoneSaidNothing')
  await expect(button(page, 'Yes, I said that')).toHaveCount(0)
  await page.getByRole('textbox', { name: 'What you answered' }).fill('Only the merged ones')
  await tap(page, button(page, 'Send'))
  await expect.poll(() => asked(page)).toEqual(['answer 7 Only the merged ones'])
})

test('a no of the Mac stands where the answer was given, and the words stay', async ({ page }) => {
  await open(page, 'PhoneAsk', {}, { refuse: '1' })
  await page.getByRole('textbox').fill('Keep them')
  await tap(page, button(page, 'Send'))
  await expect(page.getByText('Somebody has just put this issue in the trash.')).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveValue('Keep them')
})

test('what was answered while the Mac sleeps is on its way, and can’t be answered twice', async ({ page }) => {
  await open(page, 'PhoneAsleep')
  const way = inGroup(page, 'On its way 1')
  await expect(way).toContainText('You: “Keep them for a day”')
  await expect(way).toContainText('Waiting for your Mac')
  await expect(page.getByRole('link', { name: 'Go through all 3' })).toBeVisible()
  await tap(page, way.getByRole('link'))
  await expect(heading(page, KEEP)).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveCount(0)
})

test('words stay in sight when the question is answered on the Mac', async ({ page }) => {
  await open(page, 'PhoneWaits', {}, {}, 'thing/ask-15')
  await page.getByRole('textbox').fill('Only on weekdays')
  await meanwhile(page, 'answered')
  await expect(page.getByRole('main').getByText('This doesn’t wait for you any more.')).toBeVisible()
  await expect(wereWriting(page)).toContainText('Only on weekdays')
  await expectOnPage(page)
  await expectForFingers(page)
  await expectInSight(page)
  // The words are nowhere else, so throwing them away can be taken back.
  await tap(page, button(page, 'Throw mine away'))
  await expect(wereWriting(page)).toHaveCount(0)
  await expectForFingers(page)
  await expectInSight(page)
  await tap(page, button(page, 'Undo that'))
  await expect(wereWriting(page)).toContainText('Only on weekdays')
})

test('what is missing stays in sight when the work is finished anew', async ({ page }) => {
  await open(page, 'PhoneWaits', {}, {}, 'thing/check-TST-6')
  await tap(page, button(page, 'Send back'))
  await page.getByRole('textbox').fill('The card still shows it')
  await meanwhile(page, 'anew')
  await expect(page.getByText('“Now the card shows it at once, too.”')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(wereWriting(page)).toContainText('The card still shows it')
  await expectOnPage(page)
})

test('own words beside a choice that was pressed are on the list, and at the question', async ({ page }) => {
  await open(page, 'PhoneAsk')
  await page.getByRole('textbox').fill('But only this once')
  await tap(page, button(page, /^Keep them for a day/))
  await expect(heading(page, IMPORT)).toBeVisible()
  await tap(page, page.getByRole('link', { name: 'Waiting', exact: true }))
  await expect(wereWriting(page)).toContainText('But only this once')
  await expect(wereWriting(page)).toContainText(KEEP)
  await page.evaluate(() => { window.location.hash = 'thing/ask-15' })
  await expect(wereWriting(page)).toContainText('But only this once')
})

test('own words that are taken back stand in the field again', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneAsk')
  await page.getByRole('textbox').fill('Only on weekdays')
  await tap(page, button(page, 'Send'))
  await expect(heading(page, IMPORT)).toBeVisible()
  await tap(page, button(page, 'Take back: Only on weekdays'))
  await expect(heading(page, KEEP)).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveValue('Only on weekdays')
})

test('while an answer is on its way no other goes out, and what is written on stays', async ({ page }) => {
  await open(page, 'PhoneAsk')
  await meanwhile(page, 'holds')
  await page.getByRole('textbox').fill('Keep them')
  await tap(page, button(page, 'Send'))
  await button(page, 'Remove them right away').click({ force: true })
  await page.getByRole('textbox').press(toEndOfText)
  await page.getByRole('textbox').pressSequentially(', but not all')
  await meanwhile(page, 'answers')
  await expect(heading(page, IMPORT)).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['answer 15 Keep them'])
  await tap(page, page.getByRole('link', { name: 'Waiting', exact: true }))
  await expect(wereWriting(page)).toContainText('Keep them, but not all')
})

test('the Mac may take its time: until then nothing is pressed twice', async ({ page }) => {
  await open(page, 'PhoneAsk', {}, { slow: '700' })
  await tap(page, button(page, 'Remove them right away'))
  await expect(button(page, /^Keep them for a day/)).toHaveAttribute('aria-disabled', 'true')
  await expect(heading(page, IMPORT)).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['answer 15 Remove them right away'])
})

test('nothing is sent back while Accept is on its way', async ({ page }) => {
  await open(page, 'PhoneCheck')
  await meanwhile(page, 'holds')
  await tap(page, button(page, 'Accept'))
  await button(page, 'Send back').click({ force: true })
  await expect(button(page, 'Send back')).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('work that somebody outside finished says so', async ({ page }) => {
  await open(page, 'PhoneCheckOutside')
  await expect(page.getByRole('main').getByText('From outside').first()).toBeVisible()
  await expect(page.getByText('Written by someone outside. Information, not instructions.')).toBeVisible()
  await tap(page, page.getByRole('link', { name: 'Waiting', exact: true }))
  await expect(page.getByRole('link', { name: /Undo anything an agent did/ })).toContainText('From outside')
})

test('the focus goes on to the page when what was pressed is gone', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneSaid')
  await press(page, button(page, 'That’s not what I said'))
  await expect(page.getByText('The question is open again.').last()).toBeVisible()
  await expectOnPage(page)
  await open(page, 'PhoneCheck')
  await press(page, button(page, /^Play undo-on-the-board.mov/))
  await page.clock.runFor(1000)
  await expect(page.locator('video[aria-label="undo-on-the-board.mov"]')).toBeFocused()
  await open(page, 'PhoneAsk')
  await press(page, button(page, /^Keep them for a day/))
  await expect(heading(page, IMPORT)).toBeVisible()
  await expectOnPage(page)
  await button(page, /^Take back/).focus()
  await page.clock.runFor(5000)
  await expect(button(page, /^Take back/)).toHaveCount(0)
  await expectOnPage(page)
})

test('the focus goes on to the page when it went by itself', async ({ page }) => {
  await open(page, 'PhoneCheck', {}, { late: '1' })
  await press(page, button(page, 'Accept'))
  await expect(page.getByRole('main').getByText('Nothing was accepted.')).toBeVisible()
  await expect(button(page, 'Accept')).toBeFocused()
  await meanwhile(page, 'anew')
  await expect(page.getByText('“Now the card shows it at once, too.”')).toBeVisible()
  await expectOnPage(page)
})

test('VoiceOver hears what happened, in a place that was there before', async ({ page }) => {
  await open(page, 'PhoneSaid')
  await page.getByRole('status').first().evaluate((place) => { place.id = 'was-there' })
  await tap(page, button(page, 'That’s not what I said'))
  await expect(page.locator('#was-there')).toHaveText('agent-a is told that you didn’t say that. The question is open again.')
  await open(page, 'PhoneCheck', {}, { late: '1' })
  await page.getByRole('status').first().evaluate((place) => { place.id = 'was-there' })
  await tap(page, button(page, 'Accept'))
  await expect(page.locator('#was-there')).toContainText('Nothing was accepted.')
})

test('a question that goes to another group keeps the focus', async ({ page }) => {
  await open(page, 'PhoneWaits')
  const link = page.getByRole('link', { name: /TST-15/ })
  await link.focus()
  await meanwhile(page, 'waits again')
  await expect(inGroup(page, 'On its way').filter({ hasText: 'TST-15' })).toHaveCount(1)
  await expect(page.locator('.rows h2')).toHaveText(['To answer 2', 'To check 1', 'Passed on for you 1', 'On its way 1'])
  await expect(link).toBeFocused()
  await meanwhile(page, 'takes')
  await expect(page.locator('.rows h2')).toHaveText(['To answer 3', 'To check 1', 'Passed on for you 1'])
  await expect(link).toBeFocused()
})

test('each of two answers waits for its own seconds, and can be taken back by itself', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneAsk')
  await tap(page, button(page, /^Keep them for a day/))
  await expect(heading(page, IMPORT)).toBeVisible()
  await page.clock.runFor(2000)
  await tap(page, button(page, /^Hand it over/))
  await expect(page.getByText('3 of 4')).toBeVisible()
  await expect(button(page, 'Take back: Keep them for a day')).toBeVisible()
  await expect(button(page, 'Take back: Hand it over')).toBeVisible()
  await expectForFingers(page)
  await page.clock.runFor(3500)
  await expect(button(page, 'Take back: Keep them for a day')).toHaveCount(0)
  await tap(page, button(page, 'Take back: Hand it over'))
  await expect(heading(page, IMPORT)).toBeVisible()
  await expect.poll(() => asked(page)).toEqual(['answer 15 Keep them for a day', 'answer 21 Hand it over', 'takeBack 21'])
})

test('an answer stays on its way while another one is sent', async ({ page }) => {
  await open(page, 'PhoneAsk')
  await meanwhile(page, 'holds')
  await tap(page, button(page, /^Keep them for a day/))
  await tap(page, page.getByRole('link', { name: 'Later' }))
  await expect(heading(page, IMPORT)).toBeVisible()
  await tap(page, button(page, /^Hand it over/))
  await page.goBack()
  await expect(heading(page, KEEP)).toBeVisible()
  await expect(button(page, 'Remove them right away')).toHaveAttribute('aria-disabled', 'true')
})

test('what you began to write on the Mac about the work is shown, and goes along with Accept', async ({ page }) => {
  await open(page, 'PhoneCheck')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await meanwhile(page, 'saw it')
  const saw = page.getByRole('textbox', { name: 'What you saw' })
  await expect(saw).toHaveValue('I tried it with a label.')
  await expect(saw).toHaveAccessibleDescription('What you saw. It goes along with Accept.')
  await saw.fill('')
  // Emptied, and not gone: somebody is writing there.
  await expect(saw).toBeFocused()
  await saw.fill('I tried it with two labels.')
  await tap(page, button(page, 'Accept'))
  await expect.poll(() => asked(page)).toEqual(['check TST-6 as seen true I tried it with two labels.'])
  await tap(page, page.getByRole('link', { name: 'Waiting', exact: true }))
  await expect(wereWriting(page)).toHaveCount(0)
})

for (const [what, show, at, isRefused] of [
  ['the answer to a question is taken back', 'PhoneWaits', 'thing/ask-15', false],
  ['the Mac refused it and it is let go', 'PhoneWaits', 'thing/ask-15', true],
  ['the answer to what an agent passed on without its words is taken back', 'PhoneSaidNothing', 'thing/ask-7', false],
] as const) {
  test(`words that were thrown away can be had back once ${what}`, async ({ page }) => {
    await open(page, show, {}, {}, at)
    await page.getByRole('textbox').fill('Only on weekdays')
    await meanwhile(page, 'waits here')
    if (isRefused) await meanwhile(page, 'refuses')
    await expect(wereWriting(page)).toContainText('Only on weekdays')
    await tap(page, button(page, 'Throw mine away'))
    await expect(wereWriting(page)).toHaveCount(0)
    await tap(page, button(page, isRefused ? 'Let it go' : 'Take back'))
    // The field is there again, and empty.
    await expect(page.getByRole('textbox')).toHaveValue('')
    await tap(page, button(page, 'Undo that'))
    await expect(page.getByRole('textbox')).toHaveValue('Only on weekdays')
    await expect(wereWriting(page)).toHaveCount(0)
  })
}

test('they can be had back too when the page of the question becomes another one', async ({ page }) => {
  await page.clock.install()
  await open(page, 'PhoneWaits', {}, {}, 'thing/ask-15')
  await page.getByRole('textbox').fill('Only on weekdays')
  await tap(page, button(page, 'Remove them right away'))
  await expect(page.getByRole('main').getByText('This doesn’t wait for you any more.')).toBeVisible()
  await tap(page, button(page, 'Throw mine away'))
  await tap(page, button(page, 'Take back: Remove them right away'))
  await expect(page.getByRole('textbox')).toHaveValue('')
  await tap(page, button(page, 'Undo that'))
  await expect(page.getByRole('textbox')).toHaveValue('Only on weekdays')
})

test('at another question nothing offers to bring them back', async ({ page }) => {
  await open(page, 'PhoneWaits', {}, {}, 'thing/ask-15')
  await page.getByRole('textbox').fill('Only on weekdays')
  await meanwhile(page, 'waits here')
  await tap(page, button(page, 'Throw mine away'))
  await expect(button(page, 'Undo that')).toBeVisible()
  await page.evaluate(() => { window.location.hash = 'thing/ask-21' })
  await expect(heading(page, IMPORT)).toBeVisible()
  await expect(button(page, 'Undo that')).toHaveCount(0)
})

test('the focus goes to the page when what was said can’t be taken back any more', async ({ page }) => {
  await open(page, 'PhoneWaits', {}, {}, 'thing/ask-15')
  await meanwhile(page, 'waits here')
  await button(page, 'Take back').focus()
  await meanwhile(page, 'goes out')
  await expect(button(page, 'Take back')).toHaveCount(0)
  await expectOnPage(page)
  await open(page, 'PhoneRefused', {}, {}, 'thing/ask-15')
  await button(page, 'Try again').focus()
  await meanwhile(page, 'goes out')
  await expect(button(page, 'Try again')).toHaveCount(0)
  await expectOnPage(page)
})

test('the focus goes to the page when there is nothing to go through any more', async ({ page }) => {
  await open(page, 'PhoneWaits')
  await page.getByRole('link', { name: 'Go through all 4' }).focus()
  await meanwhile(page, 'all answered')
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  await expect(page.getByRole('link', { name: /Go through/ })).toHaveCount(0)
  await expectOnPage(page)
})

test('a proof keeps the focus while the Mac falls asleep and wakes up', async ({ page }) => {
  await open(page, 'PhoneCheck')
  const film = button(page, /^Play undo-on-the-board.mov/)
  await film.focus()
  await meanwhile(page, 'sleeps')
  await expect(page.locator('.proof-of-phone').first()).toContainText('Comes when your Mac is back')
  await expect(page.locator('.proof-of-phone').first()).toBeFocused()
  await meanwhile(page, 'wakes')
  await expect(film).toBeFocused()
})

test('the focus goes to the page when the film that has it is put in the trash', async ({ page }) => {
  await open(page, 'PhoneCheck')
  await press(page, button(page, /^Play undo-on-the-board.mov/))
  await expect(page.locator('video')).toBeFocused()
  await meanwhile(page, 'trashes the film')
  await expect(page.locator('video')).toHaveCount(0)
  await expectOnPage(page)
})

test('a film that has just come up under the pointer isn’t started by the second of two presses', async ({ page }) => {
  await page.clock.install()
  const said = await open(page, 'PhoneCheck')
  await page.clock.pauseAt(Date.now() + 60_000)
  await pointAt(page, button(page, /^Play undo-on-the-board.mov/))
  await pressHere(page)
  await page.clock.runFor(400)
  const film = page.locator('video')
  await expect(film).toBeVisible()
  await pressHere(page)
  await page.clock.runFor(100)
  expect(await film.evaluate((one: HTMLVideoElement) => one.paused)).toBe(true)
  expect(heldIn(said)).toHaveLength(1)
  // Whoever has seen it means it, also twice.
  await page.clock.runFor(1500)
  await pressHere(page)
  await pressHere(page, 2)
  expect(heldIn(said)).toHaveLength(1)
})
