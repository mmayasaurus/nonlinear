import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, inLooks } from './gallery.ts'
import { expectKeysInIt, expectSent, openYours, others, sent, ZONE } from './yours.ts'

test.use({ timezoneId: ZONE })

const COMMENT = 'the comment by agent-a'
const under = (page: Page, about = COMMENT) => page.getByRole('list', { name: `Reactions to ${about}` })
const add = (page: Page) => page.getByRole('button', { name: `Add a reaction to ${COMMENT}` })
const picks = (page: Page) => page.getByRole('dialog', { name: 'Add a reaction' })

test('six are one press away', async ({ page }) => {
  await openYours(page, 'issue')
  await add(page).click()
  await expect(picks(page).getByRole('group', { name: 'Quick reactions' }).getByRole('button')).toHaveCount(6)
  await picks(page).getByRole('button', { name: 'Eyes' }).click()
  await expectSent(page, ['react', { comment: 1 }, '👀'])
  await expect(under(page).getByRole('button', { name: 'Remove Eyes' })).toBeVisible()
  await expect(picks(page)).toHaveCount(0)
  await expect(add(page)).toBeFocused()
  await expect(page.locator('.reactions [role=status]').filter({ hasText: 'Eyes added' })).toHaveCount(1)
})

test('all others are found by a word, by keyboard alone', async ({ page }) => {
  const said = await openYours(page, 'issue')
  await add(page).focus()
  await page.keyboard.press('Enter')
  await expect(picks(page).getByRole('searchbox')).toBeFocused()
  await page.keyboard.type('sheep')
  await expect(picks(page).getByRole('menuitem')).toHaveText([/Ewe/, /Ram/])
  await expectNoBarriers(page, '.pop')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expectSent(page, ['react', { comment: 1 }, '🐏'])
  await expect(under(page).getByRole('button', { name: 'Remove Ram' })).toBeVisible()
  await expect(add(page)).toBeFocused()
  // Nothing is asked of the internet for it.
  expect(said.filter((line) => line.startsWith('failed'))).toEqual([])
})

test('Enter takes the first that was found, and a word that nothing has says so', async ({ page }) => {
  await openYours(page, 'issue')
  await add(page).click()
  await expectKeysInIt(page)
  await page.keyboard.type('xyz')
  await expect(picks(page)).toContainText('No matching reactions.')
  await page.keyboard.press('Enter')
  await expectSent(page)
  await picks(page).getByRole('searchbox').fill('rocket')
  await expect(picks(page).getByRole('menuitem')).toHaveCount(1)
  await page.waitForFunction(() => document.querySelector('.reaction-picks .pop-line[data-focused]') !== null)
  await page.keyboard.press('Enter')
  await expectSent(page, ['react', { comment: 1 }, '🚀'])
})

test('a press on one takes it back, and the focus stays in the row', async ({ page }) => {
  await openYours(page, 'issue')
  await under(page).getByRole('button', { name: 'Remove Party popper' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expectSent(page, ['take back', { comment: 1 }, '🎉'])
  // No button has it: a second Enter would press that one.
  await expect(under(page).locator('[data-key=add]')).toBeFocused()
  await expect(picks(page)).toHaveCount(0)
  await expect(page.locator('.reactions [role=status]').filter({ hasText: 'Party popper removed' })).toHaveCount(1)
})

test('the same one again takes it back from the window, too', async ({ page }) => {
  await openYours(page, 'issue')
  await add(page).click()
  const party = picks(page).getByRole('button', { name: 'Party popper' })
  await expect(party).toHaveAttribute('aria-pressed', 'true')
  await party.click()
  await expectSent(page, ['take back', { comment: 1 }, '🎉'])
})

test('one that is on its way is sent once', async ({ page }) => {
  await openYours(page, 'issue', { save: 'saving' })
  await add(page).click()
  await picks(page).getByRole('button', { name: 'Eyes' }).click()
  const eyes = under(page).getByRole('button', { name: 'Remove Eyes' })
  await eyes.focus()
  await page.keyboard.press('Enter')
  await add(page).click()
  await picks(page).getByRole('button', { name: 'Eyes' }).click()
  expect(await sent(page)).toEqual([['react', { comment: 1 }, '👀']])
})

test('one goes away in another window while it has the focus', async ({ page }) => {
  await openYours(page, 'issue')
  await under(page).getByRole('button', { name: 'Remove Party popper' }).focus()
  await others(page, 'react', 'comment 1', [])
  await expect(under(page).locator('[data-key=add]')).toBeFocused()
})

test('a no of the server is said, and not while the server is away', async ({ page }) => {
  await openYours(page, 'issue')
  await others(page, 'refuseReaction', 'That comment is in Trash.', 'comment 1')
  await expect(box(page)).toContainText('Not added. That comment is in Trash.')
  await expect(box(page, HANDOFF)).not.toContainText('That comment is in Trash.')

  await openYours(page, 'issue', { off: '1' })
  await add(page).click({ force: true })
  await expect(picks(page)).toHaveCount(0)
  await under(page).getByRole('button', { name: 'Remove Party popper' }).click({ force: true })
  await expectSent(page)
})

test('the owner’s comment and a handoff both allow reactions', async ({ page }) => {
  await openYours(page, 'issue')
  await expect(under(page, 'the handoff by agent-c').getByRole('button', { name: 'Remove Folded hands' })).toBeVisible()
  await expect(under(page, 'your comment').getByRole('button', { name: 'Add a reaction to your comment' })).toBeVisible()
  await expect(page.locator('.reactions')).toHaveCount(3)
})

for (const mode of inLooks(['light', 'dark'])) {
  test(`it can be read: ${mode}`, async ({ page }) => {
    await openYours(page, 'issue', { mode, theme: 'fleece' })
    await add(page).click()
    await expect(picks(page)).toBeVisible()
    await expectNoBarriers(page, '.pop')
  })
}

test('a no to taking one back doesn’t say that it wasn’t added', async ({ page }) => {
  await openYours(page, 'issue')
  await under(page).getByRole('button', { name: 'Remove Party popper' }).click()
  await others(page, 'refuseReaction', 'The disk of this Mac is full.', 'comment 1')
  await expect(page.locator('.reactions').filter({ has: under(page) })).toContainText('Reaction not removed. The disk of this Mac is full.')
})

const HANDOFF = 'the handoff by agent-c'
const box = (page: Page, about = COMMENT) => page.locator('.reactions').filter({ has: under(page, about) })

test('a reaction that was refused is gone, can be tried again, and nothing is said below another one', async ({ page }) => {
  await openYours(page, 'issue', { save: 'saving' })
  const eyes = async () => {
    await add(page).click()
    await picks(page).getByRole('button', { name: 'Eyes' }).click()
  }
  await eyes()
  await expect(under(page).getByRole('button', { name: 'Remove Eyes' })).toBeVisible()
  await others(page, 'refuseReaction', 'The disk of this Mac is full.')
  await expect(box(page)).toContainText('Not added. The disk of this Mac is full.')
  await expect(box(page, HANDOFF)).not.toContainText('The disk')
  await expect(under(page).getByRole('button', { name: 'Remove Eyes' })).toHaveCount(0)
  await eyes()
  await expectSent(page, ['react', { comment: 1 }, '👀'], ['react', { comment: 1 }, '👀'])
  await expect(box(page)).not.toContainText('Not added.')
  await others(page, 'reactionLands')
  await under(page).getByRole('button', { name: 'Remove Eyes' }).click()
  await expect.poll(async () => (await sent(page)).length).toBe(3)
})

test('taking one back is sent once, and after a no it is there again', async ({ page }) => {
  await openYours(page, 'issue', { save: 'saving' })
  const party = under(page).getByRole('button', { name: 'Remove Party popper' })
  await party.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter')
  await expectSent(page, ['take back', { comment: 1 }, '🎉'])
  await others(page, 'refuseReaction', 'The disk of this Mac is full.')
  await expect(box(page)).toContainText('Reaction not removed. The disk of this Mac is full.')
  await party.press('Enter')
  await expectSent(page, ['take back', { comment: 1 }, '🎉'], ['take back', { comment: 1 }, '🎉'])
  await others(page, 'reactionLands')
  await expect(party).toHaveCount(0)
})
