import { expect, type Locator, type Page } from '@playwright/test'
import { crew } from '../src/gallery/planning-samples.ts'
import { expectNoBarriers } from './gallery.ts'
import { button, called, enter, expectGood, expectGoodInside, looks, open, others, smallLooks, take, test } from './planning.ts'

// How big an issue is, and the vote on it.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['Estimates'])
    // On the page of an issue, what is new there. The buttons at the edge of its other parts reach
    // out of them a little, on purpose.
    await expectGood(page, look, ['IssueSize', 'IssueTooBig', 'IssueOdd', 'VoteRuns', 'VoteSame', 'VoteApart', 'VoteFew'], '.issue-aside, .vote-over, .size-big')
  })
}

test('what is hidden in the column of an issue doesn’t make the page higher than the window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'VoteRuns')
  await expect(vote(page)).toBeVisible()
  expect(await page.locator('main').evaluate((main) => main.scrollHeight - main.clientHeight)).toBeLessThanOrEqual(0)
})

const vote = (page: Page) => page.getByRole('region', { name: 'Vote on the estimate' })
const over = (page: Page) => page.locator('[data-vote-over]')
const size = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
const estimate = (page: Page) => page.locator('[data-fact=estimate] button')
const answerNext = (page: Page, detail?: 'no') => page.evaluate((with_) => { window.dispatchEvent(new CustomEvent('gallery-next', { detail: with_ })) }, detail)
const running = { id: 3, until: null, shows_at_once: false, asked: [{ crew: 'agent-a', has_voted: true }, { crew: 'agent-b', has_voted: false }], mine: null }
const five = { all_say: { size: 5, said: [{ who: 'agent-a', size: 5, why: 'Two screens.' }, { who: 'agent-b', size: 5, why: '' }] } }

for (const { size: window, ...look } of smallLooks) {
  test(`${look.theme}, ${look.mode}: the sizes and the question to the agents can be read, and fit`, async ({ page }) => {
    await page.setViewportSize(window)
    for (const show of ['IssueOdd', 'IssueSize']) {
      await open(page, show, look)
      await estimate(page).focus()
      await page.keyboard.press('Enter')
      await expectGoodInside(page)
    }
    await enter(page, 'Ask agents to vote…')
    await enter(page, /^More options/)
    await expect(page.getByRole('dialog', { name: 'Ask agents to vote' })).toContainText('Immediately')
    await expectGoodInside(page)
  })
}

test('one press gives an issue its size, and says what stood there', async ({ page }) => {
  await open(page, 'IssueSize')
  await expect(estimate(page)).toHaveText('Estimate: 5')
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('radiogroup', { name: 'Estimate size' }).getByRole('radio')).toHaveText(['1', '2', '3', '5', '8'])
  await expect(size(page, '5')).toBeChecked()
  // Going along the numbers chooses none.
  await size(page, '1').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(size(page, '3')).toBeFocused()
  expect(await called(page)).toEqual([])
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(estimate(page)).toHaveText('Estimate: 3')
  await expect(estimate(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await enter(page, 'No estimate')
  await expect(estimate(page)).toHaveText('Estimate: None')
  expect(await called(page)).toEqual(['onEstimate 3 from 5', 'onEstimate none from 3'])
})

test('a team writes its sizes in its own way, and can take any number', async ({ page }) => {
  await open(page, 'IssueSize')
  await others(page, { estimates: { scale: 'shirts', longer: false, zero: false, split_above: null } })
  await expect(estimate(page)).toHaveText('Estimate: L')
  await others(page, { estimates: { scale: 'any', longer: false, zero: false, split_above: null } })
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  const field = page.getByRole('textbox', { name: 'Estimate size' })
  await field.fill('much')
  await expect(page.getByText('Enter a number, such as 3 or 0.5.')).toBeVisible()
  await field.fill('2.5')
  await page.keyboard.press('Enter')
  await expect(estimate(page)).toHaveText('Estimate: 2.5')
  await others(page, { estimates: { scale: 'off', longer: false, zero: false, split_above: null } })
  await expect(page.locator('[data-fact=estimate]')).toHaveCount(0)
  expect(await called(page)).toEqual(['onEstimate 2.5 from 5'])
})

test('a number that isn’t on the scale stays until another one is chosen', async ({ page }) => {
  await open(page, 'IssueOdd')
  await expect(estimate(page)).toHaveText('Estimate: 7')
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '7 is not on this team’s scale' })).toBeVisible()
  await expect(page.getByRole('radio', { checked: true }).filter({ hasText: /^\d$/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(estimate(page)).toHaveText('Estimate: 7')
  expect(await called(page)).toEqual([])
})

test('an issue that is too big says so, and can be left as it is', async ({ page }) => {
  await open(page, 'IssueTooBig')
  await expect(page.getByRole('heading', { name: 'Estimated size is 13. Split it into parts first.' })).toBeVisible()
  await page.getByRole('region', { name: 'Too large for one issue' }).getByRole('button', { name: 'Add a sub-issue' }).focus()
  await page.keyboard.press('Enter')
  await enter(page, 'Keep estimate')
  await expect(page.getByRole('heading', { name: /^Estimated size is/ })).toHaveCount(0)
  await expect(estimate(page)).toBeFocused()
  expect(await called(page)).toEqual(['onAddSubIssue', 'onLeave'])
})

test('a list says how big each issue is, what they come to, and how many have no estimate', async ({ page }) => {
  await open(page, 'Estimates')
  const head = page.locator('.issue-group').filter({ hasText: 'To do' })
  await expect(head.locator('.issue-group-sum')).toHaveText('18 points, and 1 without an estimate')
  await expect(page.locator('[data-issue="TST-17"] .size')).toHaveText('Estimate 5')
  await expect(page.locator('[data-issue="TST-35"] .size')).toHaveCount(0)
  await expect(page.locator('.issue-group').filter({ hasText: 'In progress' }).locator('.issue-group-sum')).toHaveText('1 without an estimate')
  await expect(page.locator('[data-issue="TST-17"]')).toHaveAttribute('aria-label', /estimate 5$/)
})

test('a step or cycle that goes gives the focus to Status, also from an open list', async ({ page }) => {
  for (const fact of ['step', 'cycle']) {
    await open(page, 'IssueSize')
    await page.locator(`[data-fact=${fact}] button`).focus()
    if (fact === 'cycle') {
      await page.keyboard.press('Enter')
      await expect(page.getByRole('listbox')).toBeVisible()
    }
    await others(page, { [fact]: undefined })
    await expect(page.locator('[data-fact=status] .picker-button')).toBeFocused()
  }
})

test('a change between sizes and any number leaves the focus in the vote', async ({ page }) => {
  await open(page, 'VoteRuns')
  await size(page, '3').focus()
  await others(page, { estimates: { scale: 'any', longer: false, zero: false, split_above: null } })
  await expect(vote(page)).toBeFocused()
  await vote(page).getByRole('textbox', { name: 'Your estimate' }).focus()
  await others(page, { estimates: { scale: 'fibonacci', longer: false, zero: false, split_above: 8 } })
  await expect(vote(page)).toBeFocused()
})

test('step and cycle are chosen like everything else, and say what stood there', async ({ page }) => {
  await open(page, 'IssueSize')
  await enter(page, /Step$/)
  await take(page, 'The board without a mouse')
  await enter(page, /Cycle$/)
  await take(page, 'None')
  await expect(page.locator('[data-fact=cycle]')).toContainText('None')
  expect(await called(page)).toEqual(['onStep 4 from 3', 'onCycle none from 7'])
  // "None" is what is chosen now, and the list says so. It stays as quiet as an empty value.
  const cycle = page.locator('[data-fact=cycle] .picker-button')
  const looks = (one: Locator) => one.evaluate((it) => { const { color, fontWeight } = getComputedStyle(it); return `${color} ${fontWeight}` })
  expect(await looks(cycle)).not.toBe(await looks(page.locator('[data-fact=step] .picker-button')))
  await enter(page, /Cycle$/)
  await expect(page.getByRole('option', { name: 'None' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('option', { selected: true })).toHaveCount(1)
})

test('while a vote runs nobody sees a number, and nothing is chosen before the owner does', async ({ page }) => {
  await open(page, 'VoteRuns')
  await expect(vote(page)).toContainText('2 of 3 agents have voted. It ends at 6:00 PM.')
  await expect(vote(page).getByRole('listitem')).toHaveText(['agent-aHas voted', 'agent-bHas voted', 'agent-cNot yet'])
  await expect(vote(page)).toContainText('All estimates stay hidden until voting ends.')
  await expect(page.locator('[data-fact=estimate]')).toContainText('Vote in progress')
  await expect(vote(page).getByRole('radio', { checked: true })).toHaveCount(0)
  await expect(button(page, 'Vote')).toBeDisabled()

  await size(page, '3').focus()
  await page.keyboard.press('Space')
  await expect(button(page, 'Vote 3')).toBeEnabled()
  await page.getByRole('textbox', { name: 'Why?' }).fill('One number.')
  expect(await called(page)).toEqual([])
  await button(page, 'Vote 3').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Vote 3')).toHaveAccessibleDescription('You’ve already submitted this vote. Choose another size or edit your explanation.')
  await expect(button(page, 'Vote 3')).toBeFocused()
  expect(await called(page)).toEqual(['onVote 3 3 One number.'])
  // It can be changed until the end.
  await size(page, '8').focus()
  await page.keyboard.press('Space')
  await enter(page, 'Vote 8')
  expect((await called(page))[1]).toBe('onVote 3 8 One number.')
})

test('an untouched number follows the vote elsewhere and a number being typed stays', async ({ page }) => {
  await open(page, 'VoteRuns')
  const mine = (size: number) => ({ ...running, mine: { size, why: '' } })
  await others(page, { estimates: { scale: 'any', longer: false, zero: false, split_above: null }, vote: mine(5) })
  const field = vote(page).getByRole('textbox', { name: 'Your estimate' })
  await expect(field).toHaveValue('5')
  await field.focus()
  await others(page, { vote: mine(8) })
  await expect(field).toHaveValue('8')
  await expect(field).toBeFocused()
  await enter(page, 'Set estimate')
  await page.getByRole('textbox', { name: 'Why?' }).fill('One number.')
  await enter(page, 'Vote 8')
  await expect(button(page, 'Vote 8')).toHaveAccessibleDescription('You’ve already submitted this vote. Choose another size or edit your explanation.')
  expect(await called(page)).toEqual(['onVote 3 8 One number.'])

  await others(page, { vote: mine(6) })
  await expect(field).toHaveValue('6')
  await field.fill('2.')
  await others(page, { vote: mine(7) })
  await expect(button(page, 'Vote 7')).toBeVisible()
  await expect(field).toHaveValue('2.')
  await field.fill('2.5')
  await page.keyboard.press('Enter')
  await enter(page, 'Vote 2.5')
  await expect(button(page, 'Vote 2.5')).toHaveAccessibleDescription('You’ve already submitted this vote. Choose another size or edit your explanation.')
  await others(page, { vote: mine(9) })
  await expect(field).toHaveValue('9')
})

test('after a no the owner’s vote is still there, says why, and can be sent again', async ({ page }) => {
  await open(page, 'VoteRuns', { answers: 'no' })
  await size(page, '3').click()
  await page.getByRole('textbox', { name: 'Why?' }).fill('One number.')
  await enter(page, 'Vote 3')
  await expect(vote(page).locator('.refused')).toHaveText('Not sent. The server said no. What you wrote is still here.')
  await expect(button(page, 'Vote 3')).not.toHaveAttribute('data-pending')
  await expect(size(page, '3')).toBeChecked()
  await expect(page.getByRole('textbox', { name: 'Why?' })).toHaveValue('One number.')
  await page.keyboard.press('Enter')
  await expect.poll(() => called(page)).toHaveLength(2)
  await expect(button(page, 'Vote 3')).not.toHaveAttribute('data-pending')
  await expect(vote(page).locator('.refused')).toHaveText('Not sent. The server said no. What you wrote is still here.')
  await expect(size(page, '3')).toBeChecked()
  await expect(page.getByRole('textbox', { name: 'Why?' })).toHaveValue('One number.')

  await enter(page, 'End vote')
  await expect(vote(page).locator('.refused')).toHaveText('Not ended. The server said no.')
})

test('a refusal in asking to vote stays in the popup, and clears on a later try', async ({ page }) => {
  await open(page, 'IssueSize', { answers: 'wait' })
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  await enter(page, 'Ask agents to vote…')
  const ask = page.getByRole('dialog', { name: 'Ask agents to vote' })
  await enter(page, 'Start vote')
  await expect(button(page, 'Start vote')).toHaveAttribute('data-pending')
  await answerNext(page, 'no')
  await expect(ask).toBeVisible()
  await expect(button(page, 'Start vote')).not.toHaveAttribute('data-pending')
  await expect(ask.locator('.refused')).toHaveText('Not asked. The server said no.')
  // The gallery's own message about what was sent lies over the line. The app has none there.
  await page.locator('.toasts').evaluate((one) => { (one as HTMLElement).style.display = 'none' })
  await expectGoodInside(page)

  await enter(page, 'Start vote')
  await expect(ask.locator('.refused')).toBeEmpty()
  await answerNext(page)
  await expect(ask).toHaveCount(0)
  await expect(vote(page)).toBeVisible()
})

test('a refusal when the vote is over stands in the box, and clears on the next try', async ({ page }) => {
  await open(page, 'VoteSame', { answers: 'wait' })
  await enter(page, 'Take 5')
  await expect(button(page, 'Take 5')).toHaveAttribute('data-pending')
  await answerNext(page, 'no')
  await expect(over(page)).toBeVisible()
  await expect(button(page, 'Take 5')).not.toHaveAttribute('data-pending')
  await expect(over(page).locator('.refused')).toHaveText('Not set. The server said no.')
  // It lies in the page, not over it, so the page is looked at with it.
  await expectNoBarriers(page)

  await enter(page, 'Leave it open')
  await expect(over(page).locator('.refused')).toBeEmpty()
  await answerNext(page, 'no')
  await expect(over(page).locator('.refused')).toHaveText('That didn’t work. The server said no.')

  await enter(page, 'Leave it open')
  await expect(over(page).locator('.refused')).toBeEmpty()
  await answerNext(page)
  await expect(over(page)).toHaveCount(0)

  await open(page, 'VoteApart', { answers: 'no' })
  await enter(page, 'Take 8')
  await expect(over(page).locator('.refused')).toHaveText('Not set. The server said no.')
  await expect(over(page)).toBeVisible()

  await open(page, 'VoteFew', { answers: 'no' })
  await enter(page, 'Leave it open')
  await expect(over(page).locator('.refused')).toHaveText('That didn’t work. The server said no.')
  await expect(over(page)).toBeVisible()
})

test('if it ends by itself while the owner writes, the words are kept, and the focus is at what came of it', async ({ page }) => {
  await open(page, 'VoteRuns')
  await size(page, '8').click()
  await page.getByRole('textbox', { name: 'Why?' }).pressSequentially('What if the Mac slept')
  await others(page, { vote: null, result: five })
  await expect(over(page)).toBeFocused()
  await expect(vote(page)).toHaveCount(0)
  // The rest of the word is nobody's shortcut.
  await page.keyboard.type('c')
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('a reason for your size, in a vote that is over')
  await expect(lost).toContainText('What if the Mac slept')
  // Nothing of it stands in the next round.
  await others(page, { vote: { ...running, id: 5 }, result: null })
  await expect(page.getByRole('textbox', { name: 'Why?' })).toHaveValue('')
  await expect(vote(page).getByRole('radio', { checked: true })).toHaveCount(0)
  expect(await called(page)).toEqual([])
})

/** The vote ends elsewhere, and in the very moment in which it goes a key comes. Whether the page hears it. */
const hearsAKeyThen = (page: Page) => page.evaluate(async (result) => {
  let hears = false
  const listen = () => { hears = true }
  document.addEventListener('keydown', listen)
  window.dispatchEvent(new CustomEvent('gallery-others', { detail: { vote: null, result } }))
  while (document.querySelector('[data-vote-runs]')) await new Promise((go) => { setTimeout(go) })
  await Promise.resolve()
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }))
  document.removeEventListener('keydown', listen)
  return hears
}, five)

test('an end that was refused isn’t the owner’s doing when it ends elsewhere: a key does nothing for a moment', async ({ page }) => {
  await open(page, 'VoteRuns', { answers: 'no' })
  await enter(page, 'End vote')
  await expect(vote(page).locator('.refused')).toHaveText('Not ended. The server said no.')
  await expect(button(page, 'End vote')).toBeFocused()
  expect(await hearsAKeyThen(page)).toBe(false)
})

test('neither is one after a vote that was taken', async ({ page }) => {
  await open(page, 'VoteRuns')
  await size(page, '3').click()
  await enter(page, 'Vote 3')
  await expect.poll(() => called(page)).toHaveLength(1)
  await expect(button(page, 'Vote 3')).toHaveAttribute('data-off')
  await button(page, 'End vote').focus()
  expect(await hearsAKeyThen(page)).toBe(false)
})

test('one that the owner sent is, and the keys go on at once', async ({ page }) => {
  await open(page, 'VoteRuns', { answers: 'never' })
  await enter(page, 'End vote')
  await expect(button(page, 'End vote')).toHaveAttribute('data-pending')
  expect(await hearsAKeyThen(page)).toBe(true)
})

test('a size chosen in a vote that ends without a reason is still shown in You were writing', async ({ page }) => {
  await open(page, 'VoteRuns')
  await size(page, '8').click()
  await others(page, { vote: null, result: five })
  const lost = page.getByRole('region', { name: 'Unsent draft' })
  await expect(lost).toContainText('your size, in a vote that is over')
  await expect(lost).toContainText('8')
})

test('when votes are shown at once, each agent’s number stands beside its name while the vote runs', async ({ page }) => {
  await open(page, 'IssueSize')
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  await enter(page, 'Ask agents to vote…')
  const ask = page.getByRole('dialog', { name: 'Ask agents to vote' })
  await enter(page, /^More options/)
  await ask.getByRole('radio', { name: 'Immediately' }).click()
  await enter(page, 'Start vote')
  await expect(ask).toHaveCount(0)
  expect(await called(page)).toEqual(['onAsk {"who":["agent-a","agent-b","agent-c"],"until":{"day":"2026-12-16"},"shows_at_once":true}'])
  await expect(vote(page)).toContainText('Votes are visible as they come in.')
  await others(page, {
    vote: {
      id: 4, until: null, shows_at_once: true, mine: null,
      asked: [{ crew: 'agent-a', has_voted: true, said: { size: 5, why: 'Two screens.' } }, { crew: 'agent-b', has_voted: false }],
    },
  })
  await expect(vote(page).getByRole('listitem')).toHaveText(['agent-aEstimate 5“Two screens.”', 'agent-bNot yet'])
  await expectGoodInside(page, '.issue-aside')
})

test('when all say the same, the press on "Take 5" sets it, and nothing does before', async ({ page }) => {
  await open(page, 'VoteSame')
  await expect(over(page).getByRole('heading')).toHaveText('All three say 5')
  await expect(over(page)).toContainText('“Two screens and a table. The rest is there already.”')
  await expect(over(page)).toContainText('agent-a. The other two say 5, too.')
  await expect(over(page)).toContainText('Your choice takes effect only when you confirm.')
  await expect(estimate(page)).toHaveText('Estimate: None')
  expect(await called(page)).toEqual([])
  await button(page, 'Take 5').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(over(page)).toHaveCount(0)
  await expect(estimate(page)).toHaveText('Estimate: 5')
  await expect(estimate(page)).toBeFocused()
  expect(await called(page)).toEqual(['onTake 5'])
  await open(page, 'VoteSame')
  await enter(page, 'Leave it open')
  await expect(over(page)).toHaveCount(0)
  await expect(estimate(page)).toHaveText('Estimate: None')
})

test('while one answer is on its way, the other one can’t be given as well', async ({ page }) => {
  await open(page, 'VoteSame', { answers: 'never' })
  await enter(page, 'Take 5')
  await enter(page, 'Leave it open')
  await expect(over(page)).toBeVisible()
  expect(await called(page)).toEqual(['onTake 5'])
})

/** The vote result goes away, and in the very moment in which it goes a key comes. Whether the page hears it. */
const hearsAKeyAfterResult = (page: Page, trigger: 'others' | 'next' = 'others') => page.evaluate(async (how) => {
  let hears = false
  const listen = () => { hears = true }
  document.addEventListener('keydown', listen)
  window.dispatchEvent(how === 'next' ? new CustomEvent('gallery-next') : new CustomEvent('gallery-others', { detail: { result: null } }))
  while (document.querySelector('[data-vote-over]')) await new Promise((go) => { setTimeout(go) })
  await Promise.resolve()
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }))
  document.removeEventListener('keydown', listen)
  return hears
}, trigger)

test('a refused Take or Leave it open isn’t the owner’s doing when the result goes elsewhere: a key does nothing for a moment', async ({ page }) => {
  for (const [name, said] of [['Take 5', 'Not set. The server said no.'], ['Leave it open', 'That didn’t work. The server said no.']] as const) {
    await open(page, 'VoteSame', { answers: 'no' })
    await enter(page, name)
    await expect(over(page).locator('.refused')).toHaveText(said)
    await expect(button(page, name)).toBeFocused()
    expect(await hearsAKeyAfterResult(page), name).toBe(false)
    await expect(estimate(page)).toBeFocused()
  }
})

test('a Take or Leave it open that the owner sent is, and the keys go on at once', async ({ page }) => {
  for (const name of ['Take 5', 'Leave it open'] as const) {
    await open(page, 'VoteSame', { answers: 'never' })
    await enter(page, name)
    await expect(button(page, name)).toHaveAttribute('data-pending')
    expect(await hearsAKeyAfterResult(page), name).toBe(true)
    await expect(estimate(page)).toBeFocused()
  }

  await open(page, 'VoteSame', { answers: 'wait' })
  await enter(page, 'Take 5')
  await expect(button(page, 'Take 5')).toHaveAttribute('data-pending')
  await expect.poll(() => called(page)).toEqual(['onTake 5'])
  expect(await hearsAKeyAfterResult(page, 'next')).toBe(true)
  await expect(estimate(page)).toBeFocused()
})

test('when they don’t agree, both reasons stand beside each other, and no average', async ({ page }) => {
  await open(page, 'VoteApart')
  await expect(over(page).getByRole('heading')).toHaveText('They don’t agree')
  await expect(over(page).getByRole('region', { name: 'The lowest' })).toContainText('“It is one number in one file. The notes stay with the issue already.”')
  await expect(over(page).getByRole('region', { name: 'The highest' })).toContainText('agent-b')
  await expect(over(page).getByRole('listitem')).toHaveText([/agent-c says 5$/, /You say 5$/])
  const [low, high] = [await page.getByRole('region', { name: 'The lowest' }).boundingBox(), await page.getByRole('region', { name: 'The highest' }).boundingBox()]
  expect(low?.y).toBe(high?.y)
  await expect(over(page)).not.toContainText(/average|5\.[0-9]/)
  await enter(page, 'Edit description and vote again')
  await enter(page, 'Take 8')
  expect(await called(page)).toEqual(['onAskAgain', 'onTake 8'])
})

test('when the crew changes, the vote keeps the focus from a name and from Somebody else', async ({ page }) => {
  await open(page, 'IssueSize')
  await enter(page, /^Estimate:/)
  await enter(page, 'Ask agents to vote…')
  const ask = page.locator('.vote-ask')
  await ask.getByRole('checkbox', { name: 'agent-a votes' }).focus()
  await others(page, { crew: crew.slice(1) })
  await expect(ask.getByRole('listitem').first()).toBeFocused()
  await button(page, 'Somebody else').click()
  await expect(page.getByRole('menu')).toBeVisible()
  await others(page, { crew: crew.slice(1, 3) })
  await expect(ask).toBeFocused()
})

test('whoever leaves the crew while the question is open isn’t asked, and isn’t counted', async ({ page }) => {
  await open(page, 'IssueSize')
  await enter(page, /^Estimate:/)
  await enter(page, 'Ask agents to vote…')
  const ask = page.getByRole('dialog', { name: 'Ask agents to vote' })
  await expect(ask).toContainText('3 agents read 1 issue.')
  await others(page, { crew: crew.filter(({ name }) => name !== 'agent-a') })
  await expect(ask).toContainText('2 agents read 1 issue.')
  await ask.getByRole('checkbox', { name: 'agent-c votes' }).focus()
  await page.keyboard.press('Space')
  await others(page, { crew: crew.filter(({ name }) => name !== 'agent-a' && name !== 'agent-b') })
  await expect(ask).toContainText('0 agents read 1 issue.')
  await expect(button(page, 'Start vote')).toBeDisabled()
  await others(page, { crew })
  await expect(ask).toContainText('2 agents read 1 issue.')
  await others(page, { crew: crew.slice(1) })
  await enter(page, 'Start vote')
  expect(await called(page)).toEqual(['onAsk {"who":["agent-b"],"until":{"day":"2026-12-16"},"shows_at_once":false}'])
})

test('asking: some are proposed, somebody else can be added, and it says how much is read', async ({ page }) => {
  await open(page, 'IssueSize')
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  await enter(page, 'Ask agents to vote…')
  const ask = page.getByRole('dialog', { name: 'Ask agents to vote' })
  await expect(ask.getByRole('listitem')).toHaveCount(3)
  await expect(ask).toContainText('3 agents read 1 issue.')
  await expect(ask.getByRole('radio', { name: 'Today' })).toBeChecked()
  await enter(page, 'Somebody else')
  await take(page, /^agent-d/, 'menuitem')
  await expect(ask).toContainText('4 agents read 1 issue.')
  await ask.getByRole('checkbox', { name: 'agent-a votes' }).focus()
  await page.keyboard.press('Space')
  await ask.getByRole('radio', { name: 'Other…' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Dec 18 2026')
  await page.keyboard.press('Enter')
  await expect(ask.getByRole('radio', { name: 'December 18' })).toBeChecked()
  await enter(page, /^More options/)
  await expect(ask).toContainText('Showing votes immediately influences later votes.')
  await enter(page, 'Start vote')
  await expect(ask).toHaveCount(0)
  expect(await called(page)).toEqual(['onAsk {"who":["agent-b","agent-c","agent-d"],"until":{"day":"2026-12-18"},"shows_at_once":false}'])
  await expect(vote(page)).toContainText('0 of 3 agents have voted. Voting stays open until you end it.')
})

test('a vote that begins takes the focus along, whoever has asked for it', async ({ page }) => {
  const asks = { id: 9, until: null, shows_at_once: false, asked: [{ crew: 'agent-a', has_voted: false }], mine: null }
  await open(page, 'IssueSize')
  await estimate(page).focus()
  await others(page, { vote: asks })
  await expect(vote(page)).toBeFocused()

  // The small window hangs on it.
  await open(page, 'IssueSize')
  await enter(page, /^Estimate:/)
  await expect(page.getByRole('dialog')).toBeVisible()
  await others(page, { vote: asks })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(vote(page)).toBeFocused()

  await open(page, 'IssueSize')
  await enter(page, /^Estimate:/)
  await enter(page, 'Ask agents to vote…')
  await enter(page, 'Start vote')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(vote(page)).toBeFocused()
})

test('nobody to ask, nobody asked', async ({ page }) => {
  await open(page, 'IssueSize')
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  await enter(page, 'Ask agents to vote…')
  const ask = page.getByRole('dialog', { name: 'Ask agents to vote' })
  for (const name of ['agent-a', 'agent-b', 'agent-c']) {
    await ask.getByRole('checkbox', { name: `${name} votes` }).focus()
    await page.keyboard.press('Space')
  }
  await expect(ask).toContainText('0 agents read 1 issue.')
  await expect(button(page, 'Start vote')).toBeDisabled()
})

test('while Nonlinear doesn’t answer, nothing is set and nobody is asked', async ({ page }) => {
  await open(page, 'VoteSame', { off: '1' })
  await enter(page, 'Take 5')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await estimate(page).focus()
  await expect(estimate(page)).toHaveAccessibleDescription('Unavailable while Nonlinear isn’t responding')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await open(page, 'VoteRuns', { off: '1' })
  await enter(page, 'End vote')
  expect(await called(page)).toEqual([])
})

test('when Nonlinear stops answering while an any-number estimate is open, Enter does not submit it', async ({ page }) => {
  await open(page, 'IssueSize')
  await others(page, { estimates: { scale: 'any', longer: false, zero: false, split_above: null } })
  await estimate(page).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Estimate size' })
  const field = dialog.getByRole('textbox', { name: 'Estimate size' })
  await field.fill('2.5')

  await others(page, { off: 'Unavailable while Nonlinear isn’t responding' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Set estimate' })).toHaveAccessibleDescription('Unavailable while Nonlinear isn’t responding')

  // It goes on taking letters, and only sending waits.
  await field.press('End')
  await page.keyboard.type('5')
  await expect(field).toHaveValue('2.55')
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await expect(estimate(page)).toHaveText('Estimate: 5')
  expect(await called(page)).toEqual([])

  await dialog.getByRole('button', { name: 'Set estimate' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  expect(await called(page)).toEqual([])

  await others(page, { off: null })
  await expect(dialog.getByRole('button', { name: 'Set estimate' })).toHaveAccessibleDescription('')
  await field.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(estimate(page)).toHaveText('Estimate: 2.55')
  expect(await called(page)).toEqual(['onEstimate 2.55 from 5'])
})
