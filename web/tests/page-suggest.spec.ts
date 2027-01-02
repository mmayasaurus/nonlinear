import { hold } from './real-parts.ts'
import { expect, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'

// What an agent suggests for a page, on a real server: in the page, in the Inbox, and in both at once.

const text = 'A claim means one agent is on an issue. The first agent to ask gets it.\n\nA claim ends after 30 quiet minutes.\n\n## When it ends\n\n| When | Then |\n|---|---|\n| The work is finished | The issue goes to review |\n| The agent hands it over | The next one reads its handoff |\n'

async function suggested(nonlinear: Nonlinear) {
  const page = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'How claims work', text } })
  await nonlinear.call({ owner: { change_page: { page, change: { access: { private: false, only_owner_writes: true, suggests: true } } } } })
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  await agent.call({ page: { page, version: null, section: null } })
  const suggest = (change: (text: string) => string, why: string) => agent.call({
    write_page: { page, text: change(text), section: null, from: null, start: null, take_out: false, append: false, beside: false, cuts: false, why },
  })
  await suggest((was) => was.replace('gets it.', 'gets it. Ask that agent to hand it over.'), 'This gives the next agent a way to take over.')
  await suggest((was) => was.replaceAll(' ends', ' expires'), 'It is the word in the app.')
  await suggest((was) => was.replace('The next one', 'The next agent'), 'Clarify who reads the handoff.')
  const saved = async () => (await nonlinear.call({ page: { page, version: null, section: null } })).text
  return { page, saved, agent }
}

for (const { name, ...look } of looks) {
  test(`suggestions in a page: ${name}`, async ({ nonlinear, openWindow }, testInfo) => {
    const { page } = await suggested(nonlinear)
    const window = await openWindow({ path: `/docs?doc=${String(page)}`, ...look })
    const review = window.getByRole('region', { name: 'Suggestions' })
    await expect(review.getByText('3 suggestions')).toBeVisible()
    await expect(review.locator('.changed-gone')).not.toHaveCount(0)
    await expectWellMade(window)
    await picture(window, testInfo.outputPath('page.png'))
    const inbox = await openWindow({ path: '/inbox', ...look })
    await inbox.locator('.pane-item', { hasText: 'suggested 3 changes' }).click()
    await expect(inbox.getByRole('button', { name: 'Accept', exact: true })).toBeVisible()
    await expectWellMade(inbox)
    await picture(inbox, testInfo.outputPath('inbox.png'))
  })
}

test('an answer takes its words into the page, and Undo takes them out again', async ({ nonlinear, openWindow }) => {
  const { page, saved } = await suggested(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}`, mayComplain: true })
  const review = window.getByRole('region', { name: 'Suggestions' })
  await expectRefusalIsSaid(window, () => review.getByRole('button', { name: 'Accept', exact: true }).click())
  await review.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect(review.getByText('2 suggestions')).toBeVisible()
  expect(await saved()).toContain('Ask that agent to hand it over.')
  await window.getByRole('button', { name: 'Undo' }).click()
  await expect(review.getByText('3 suggestions')).toBeVisible()
  await expect.poll(saved).toBe(text)

  // The page changes there: both texts show, and nothing is accepted until somebody has looked.
  await nonlinear.call({ write_page: { page, text: text.replace('The next one', 'Whoever is next'), start: text, from: null, section: null, take_out: false, append: false, beside: false, cuts: false } })
  await expect(review.getByText('This part has changed since').first()).toBeVisible()
  await review.getByRole('button', { name: 'Accept all' }).click()
  await expect(review.getByText('1 suggestion', { exact: true })).toBeVisible()
  expect(await saved()).toContain('Whoever is next')
  await review.getByRole('button', { name: 'Edit', exact: true }).click()
  await review.getByRole('textbox', { name: 'Suggested text' }).fill('| The agent hands it over | The next agent in line reads its handoff |')
  await review.getByRole('button', { name: 'Save changes' }).click()
  await review.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect.poll(saved).toContain('The next agent in line')
  // Nothing waits any more, and the page can be written in as before.
  await expect(review).toHaveCount(0)
  await expect(window.getByRole('textbox', { name: 'How claims work, the text' })).toBeVisible()
})

test('the focus goes on to the next card, and words that changed meanwhile are shown before they are decided', async ({ nonlinear, openWindow }) => {
  const { page, saved, agent } = await suggested(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}`, size: 'usual' })
  const review = window.getByRole('region', { name: 'Suggestions', exact: true })
  const open = review.locator('.suggested[data-open] > section')
  await review.getByRole('button', { name: 'Accept', exact: true }).press('Enter')
  await expect(review.getByText('2 suggestions')).toBeVisible()
  await expect(open).toBeFocused()
  await review.locator('.suggested:not([data-open]) button').press('Enter')
  await expect(open).toBeFocused()
  await expect(open).toContainText('Clarify who reads the handoff.')
  await review.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
  const field = review.getByRole('textbox', { name: 'Suggested text' })
  await expect(field).toBeFocused()
  await window.keyboard.type('Mine. ')
  const mine = await field.inputValue()

  // Its author gives it other words in the same moment.
  const { version, waiting } = await agent.call({ suggestions: { of: { page }, past: 0 } })
  const one = waiting.find(({ why }) => why.startsWith('Clarify'))
  if (!one) throw new Error('It waits.')
  const edit = [one.places.map(({ now }) => now.replace('The next agent', 'Whoever comes next')).join('')]
  await agent.call({ answer_suggestions: { ids: [one.id], answer: { edit }, why: null, version, revisions: [one.revision] } })
  await expect(open.getByText('This suggestion changed while you were writing.')).toBeVisible()
  await expect(open).toContainText('Whoever comes next')
  await expect(field).toHaveValue(mine)
  await expect(field).toBeFocused()
  await review.getByRole('button', { name: 'Cancel' }).press('Enter')
  await expect(open).toBeFocused()
  await expect(review.getByRole('button', { name: 'Continue editing' })).toBeVisible()
  await review.getByRole('button', { name: 'Accept', exact: true }).press('Enter')
  await expect.poll(saved).toContain('Whoever comes next')

  // With little room the cards stand below the text.
  const text = review.locator('.docs-suggestions-both > .page-text')
  const cards = review.getByRole('complementary', { name: 'Suggested changes' })
  const isBelow = async () => {
    const [above, below] = [await text.boundingBox(), await cards.boundingBox()]
    return above !== null && below !== null && below.y >= above.y + above.height
  }
  expect(await isBelow()).toBe(false)
  await window.setViewportSize({ width: 1100, height: 800 })
  await expect.poll(isBelow).toBe(true)
  await review.getByRole('button', { name: 'Accept', exact: true }).press('Enter')
  // The words from before "Cancel" are still there, until they are discarded.
  await expect(review.getByText('You accepted this suggestion.')).toBeVisible()
  await expect(review).toContainText('Mine. ')
  await review.getByRole('button', { name: 'Discard my draft' }).press('Enter')
  await expect(review).toHaveCount(0)
  await expect(window.locator('body')).not.toBeFocused()
})

test('a page without suggestions looks as before, and what is being written is never taken away', async ({ nonlinear, openWindow }) => {
  const { page, saved } = await suggested(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  await window.getByRole('button', { name: 'Hide suggestions' }).click()
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await field.getByText('A claim ends after').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' Mine.')
  await expect.poll(saved).toContain('quiet minutes. Mine.')
  await expect(field).toContainText('quiet minutes. Mine.')
  const other = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Plain', text: 'Words.' } })
  const plain = await openWindow({ path: `/docs?doc=${String(other)}` })
  await expect(plain.getByRole('textbox', { name: 'Plain, the text' })).toBeVisible()
  // Only the switch names them: nothing waits here, and nothing says that something did.
  await expect(plain.getByRole('radio', { name: 'Suggesting' })).toBeVisible()
  await expect(plain.getByText('uggest').and(plain.locator(':not(.segments *)'))).toHaveCount(0)
})

test('while nobody knows what is suggested, the page never says that nothing is', async ({ nonlinear, openWindow }) => {
  const { page } = await suggested(nonlinear)
  const window = await openWindow({ path: '/docs', mayComplain: true })
  const asked = await hold(window, '"suggestions":', { times: Infinity })
  await window.goto(`${nonlinear.address}/docs?doc=${String(page)}`)
  const review = window.getByRole('region', { name: 'Suggestions' })
  const says = review.locator('.docs-suggestions-bar strong')
  await asked.isHeld()
  await expect(says).toHaveText('3 suggestions')
  asked.go('no')
  await expect(review).toContainText('The test said no.')
  await expect(says).toHaveText('3 suggestions')
})
