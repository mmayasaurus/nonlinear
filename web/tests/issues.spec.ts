import { expect, test, type Page } from '@playwright/test'
import { enter, expectNoBarriers, openGallery, palettes } from './gallery.ts'

const open = (page: Page, more: Record<string, string> = {}) => openGallery(page, { only: 'issues', ...more })
const row = (page: Page, id: string) => page.locator(`[data-issue="${id}"]`)
const ids = (page: Page) => page.locator('[data-issue]').evaluateAll((all) => all.map((one) => one.getAttribute('data-issue')))
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
/** An agent does something meanwhile. */
const others = (page: Page, issue: string, field: string, to: unknown) =>
  page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail }))
  }, [{ what: { issue }, changes: [{ field, from: null, to }] }])
/** Where the keyboard is. */
const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-issue') ?? null)

// High enough for all that the tests press. What is out of sight isn't drawn at all.
test.use({ viewport: { width: 1280, height: 1000 } })

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: the list, the board and all that opens can be read`, async ({ page }) => {
    test.slow()
    const said = await open(page, { theme, mode })
    await expect(row(page, 'TST-21')).toBeVisible()
    await expectNoBarriers(page)
    for (const id of ['TST-21', 'TST-14', 'TST-15', 'TST-9']) await row(page, id).click({ modifiers: ['Meta'] })
    await expectNoBarriers(page)
    await press(page, 'Trash')
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    await press(page, 'Display')
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')

    await page.getByRole('radio', { name: 'Board' }).click()
    await expectNoBarriers(page)
    await press(page, '2 more, show all')
    await expectNoBarriers(page, '.pop')
    expect(said).toEqual([])
  })
}

for (const layout of ['list', 'board']) {
  test(`a ${layout} with 5,000 issues opens within a second and draws only what is in sight`, async ({ page }) => {
    await open(page, { rows: '5000', layout })
    const drawn = page.locator('[data-issue]')
    await expect(drawn.first()).toBeVisible()
    const took = await page.evaluate(async () => {
      const began = performance.now()
      const [board, list] = document.querySelectorAll<HTMLElement>('.issues-bar [role=radio]')
      const other = board?.getAttribute('aria-checked') === 'true' ? list : board
      const now = other === list ? board : list
      other?.click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      const half = performance.now()
      now?.click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return { there: half - began, back: performance.now() - half }
    })
    test.info().annotations.push({ type: 'milliseconds', description: JSON.stringify(took) })
    expect(Math.max(took.there, took.back)).toBeLessThan(1000)
    expect(await drawn.count()).toBeLessThan(120)
    // The end is there too, and it is drawn when somebody comes to it.
    const [first] = await ids(page)
    await page.locator('.issue-list, .issue-cards').first().evaluate((one) => {
      one.scrollTop = one.scrollHeight
    })
    await expect.poll(async () => (await ids(page)).includes(first ?? '')).toBe(false)
    expect(await drawn.count()).toBeGreaterThan(3)
    expect(await drawn.count()).toBeLessThan(120)
  })
}

test('an issue that goes to another group of the list stays the same element, and keeps the focus', async ({ page }) => {
  await open(page)
  await row(page, 'TST-17').evaluate((one) => {
    one.setAttribute('data-same', '')
    one.focus()
  })
  await others(page, 'TST-17', 'status', 4)
  await expect.poll(() => ids(page)).toEqual(expect.arrayContaining(['TST-17']))
  await expect.poll(async () => (await ids(page)).slice(0, 5).includes('TST-17')).toBe(true)
  await expect(page.locator('[data-same]')).toHaveAttribute('data-issue', 'TST-17')
  expect(await focused(page)).toBe('TST-17')
})

test('a card that an agent moves to another column takes the focus along', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await others(page, 'TST-17', 'status', 5)
  await expect(page.locator('section', { has: page.getByRole('heading', { name: /^In review/ }) }).locator('[data-issue="TST-17"]')).toBeVisible()
  await expect.poll(() => focused(page)).toBe('TST-17')
  // And what is pressed next goes on from there.
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => focused(page)).not.toBe('TST-17')
  // Somebody who is somewhere else isn't called away.
  await page.getByRole('button', { name: 'Filter', exact: true }).focus()
  await others(page, 'TST-17', 'status', 3)
  await expect(page.locator('section', { has: page.getByRole('heading', { name: /^To do/ }) }).locator('[data-issue="TST-17"]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeFocused()
})

test('several are chosen with X, Shift and ⌘, and one Esc lets go of them', async ({ page }) => {
  await open(page)
  const bar = page.getByRole('toolbar')
  await row(page, 'TST-14').focus()
  await page.keyboard.press('x')
  await expect(bar).toHaveAccessibleName('1 issue selected')
  await expect(bar).toContainText('agent-a has TST-14. You’re asked before its claim ends.')
  await row(page, 'TST-9').click({ modifiers: ['Shift'] })
  await expect(bar).toHaveAccessibleName('4 issues selected')
  await row(page, 'TST-15').click({ modifiers: ['Meta'] })
  await expect(bar).toHaveAccessibleName('3 issues selected')
  await expect(row(page, 'TST-15')).toHaveAttribute('aria-selected', 'false')
  await page.keyboard.press('Meta+a')
  await expect(bar).toHaveAccessibleName('22 issues selected')
  await page.keyboard.press('Escape')
  await expect(bar).toHaveCount(0)

  // Nothing is chosen, so ⌘ chooses the first one, and nothing is opened.
  await row(page, 'TST-17').click({ modifiers: ['Meta'] })
  await expect(bar).toHaveAccessibleName('1 issue selected')
  await expect(page.locator('.toasts')).not.toContainText('open')
  // From the bar it goes back to the list.
  await press(page, 'Select none')
  await expect(bar).toHaveCount(0)
  await expect.poll(() => focused(page)).toBe('TST-17')
  // And without a key a press opens it.
  await row(page, 'TST-17').click()
  await expect(page.locator('.toasts')).toContainText('This would open TST-17')
})

test('Shift on a board goes over one column', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-14').click({ modifiers: ['Meta'] })
  await row(page, 'TST-34').click({ modifiers: ['Shift'] })
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('3 issues selected')
  // From another column it is only that card, and not all that is between.
  await row(page, 'TST-6').click({ modifiers: ['Shift'] })
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('4 issues selected')
})

test('⌘A on a board means every column', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-14').focus()
  await page.keyboard.press('Meta+a')
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('22 issues selected')
})

test('several change together, and what isn’t shown any more isn’t chosen', async ({ page }) => {
  await open(page)
  for (const id of ['TST-14', 'TST-17', 'TST-23']) await row(page, id).click({ modifiers: ['Meta'] })
  await page.keyboard.press('p')
  await page.getByRole('menuitemradio', { name: 'Low' }).click()
  await expect(page.locator('.toasts')).toContainText('3 changed in one step')
  await expect(row(page, 'TST-14').getByRole('img', { name: 'Low priority' })).toBeVisible()
  await expect(page.getByRole('toolbar')).toHaveAccessibleName('3 issues selected')

  await press(page, 'Trash')
  const question = page.getByRole('dialog', { name: 'Put 3 issues in the trash?' })
  await expect(question).toContainText('agent-a has TST-14. Its claim ends, and agent-a is told at its next step.')
  await question.getByRole('button', { name: 'Put in the trash' }).click()
  await expect(page.getByRole('toolbar')).toHaveCount(0)
  await expect(row(page, 'TST-14')).toHaveCount(0)
})

test('a key changes one issue, and before a claim ends it asks', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  await page.keyboard.press('s')
  const menu = page.getByRole('menu', { name: 'Status of TST-14' })
  await expect(menu.getByRole('menuitemradio', { name: 'In progress' })).toBeChecked()
  // Nobody has seen Triage: the team hides it.
  await expect(menu.getByRole('menuitemradio', { name: 'Triage' })).toHaveCount(0)
  await menu.getByRole('menuitemradio', { name: 'To do' }).click()
  const question = page.getByRole('dialog', { name: 'agent-a has this' })
  await expect(question).toContainText('In To do nobody works on it, so the claim of agent-a ends.')
  await question.getByRole('button', { name: 'Leave it' }).click()
  await expect(page.locator('.toasts')).not.toContainText('changed')
  await expect.poll(() => focused(page)).toBe('TST-14')

  // It keeps it on the way to review, so nothing is asked.
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'In review' }).click()
  await expect(page.locator('.toasts')).toContainText('1 changed in one step')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => focused(page)).toBe('TST-14')
})

test('what hangs on an issue goes when an agent changes what it is about', async ({ page }) => {
  await open(page)
  await row(page, 'TST-14').focus()
  await page.keyboard.press('s')
  await page.getByRole('menuitemradio', { name: 'To do' }).click()
  await expect(page.getByRole('dialog', { name: 'agent-a has this' })).toBeVisible()
  // The agent lets go of it, so there is nothing to ask any more, and nothing is moved.
  await others(page, 'TST-14', 'claim', null)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.toasts')).not.toContainText('changed')

  await row(page, 'TST-9').focus()
  await page.keyboard.press('p')
  await expect(page.getByRole('menu', { name: 'Priority of TST-9' })).toBeVisible()
  // Hidden from the view by its team, and back again.
  await others(page, 'TST-9', 'finished_at', 1)
  await others(page, 'TST-9', 'status_kind', 'done')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await others(page, 'TST-9', 'status_kind', 'review')
  await expect(row(page, 'TST-9')).toBeVisible()
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('while the server is away everything can be read, and nothing changed', async ({ page }) => {
  await open(page, { off: '' })
  await row(page, 'TST-14').focus()
  await page.keyboard.press('p')
  const low = page.getByRole('menuitemradio', { name: /^Low/ })
  await expect(low).toContainText('Not while Nonlinear doesn’t answer')
  await low.click({ force: true })
  await page.keyboard.press('Escape')
  await row(page, 'TST-14').click({ modifiers: ['Meta'] })
  await page.getByRole('button', { name: 'Trash', exact: true }).click({ force: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await expect(page.locator('.toasts')).not.toContainText('changed')
})

test('what was searched for inside the view is marked', async ({ page }) => {
  await open(page, { words: 'claim' })
  await expect(row(page, 'TST-14').locator('mark')).toHaveText('claim')
  await expect(row(page, 'TST-15').locator('mark')).toHaveCount(0)
})

test('a filter narrows what shows, says so, and one press takes it off', async ({ page }) => {
  await open(page)
  await enter(page, 'Filter')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toHaveAttribute('aria-activedescendant')
  await page.keyboard.press('ArrowRight')
  await page.getByRole('menuitemcheckbox', { name: 'Stuck' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Needs your check' }).click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect.poll(() => ids(page)).toEqual(['TST-21', 'TST-6'])
  const filters = page.getByRole('group', { name: 'Filters' })
  await expect(filters).toContainText('2 of 22 issues')
  await filters.getByRole('button', { name: 'Flag is Stuck or Needs your check' }).click()
  await page.getByRole('radio', { name: 'is not' }).click()
  await page.keyboard.press('Escape')
  await expect(filters).toContainText('20 of 22 issues')
  await filters.getByRole('button', { name: 'Show all' }).click()
  await expect(filters).toHaveCount(0)
})

test('Display groups, sorts and says what each row shows', async ({ page }) => {
  await open(page)
  await press(page, 'Display')
  const display = page.getByRole('dialog', { name: 'Display' })
  await display.getByRole('button', { name: /Group by/ }).click()
  await page.getByRole('option', { name: 'Who has it' }).click()
  await display.getByRole('button', { name: 'Labels', exact: true }).click()
  await display.getByRole('button', { name: 'Number', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.issue-group').nth(1)).toContainText('agent-a')
  await expect(row(page, 'TST-14')).toContainText('Database')
  await expect(row(page, 'TST-14')).not.toContainText('TST-14')
  await press(page, 'Display')
  await display.getByRole('button', { name: 'Back to the usual' }).click()
  await expect(page.locator('.issue-group').nth(1)).toContainText('In progress')
})

test('the arrow keys go over the board, and a folded column opens', async ({ page }) => {
  await open(page, { layout: 'board' })
  await row(page, 'TST-17').focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => focused(page)).toBe('TST-14')
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => focused(page)).toBe('TST-15')
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => ['TST-17', 'TST-23', 'TST-19'].includes((await focused(page)) ?? '')).toBe(true)
  await expect(page.getByRole('heading', { name: /^Done/ })).toHaveCount(0)
  await press(page, 'Done 8 issues')
  await expect(page.getByRole('heading', { name: /^Done/ })).toBeVisible()
  await expect(row(page, 'TST-40')).toBeVisible()
  await press(page, 'Fold Done')
  await expect(row(page, 'TST-40')).toHaveCount(0)
})

for (const layout of ['list', 'board']) {
  test(`the smallest window, ${layout}: nothing is cut off, and all can be pressed`, async ({ page }) => {
    await page.setViewportSize({ width: 726, height: 574 })
    await open(page, { layout, font: 'lexend' })
    await expect(row(page, 'TST-14')).toBeVisible()
    await row(page, 'TST-14').click({ modifiers: ['Meta'] })
    const wrong = await page.evaluate(() => {
      const found: string[] = []
      for (const one of document.querySelectorAll('main *')) {
        if (one.closest('.unseen, svg, [aria-hidden=true]') || one.clientWidth <= 1) continue
        const { overflowX } = getComputedStyle(one)
        if (one.scrollWidth - one.clientWidth > 1 && overflowX !== 'auto') found.push(`too wide: ${one.outerHTML.slice(0, 140)}`)
      }
      for (const one of document.querySelectorAll('main button')) {
        if (!one.checkVisibility()) continue
        const { x, y, width, height } = one.getBoundingClientRect()
        // Only what is in sight: the others are under the bar, or below.
        const middle = document.elementFromPoint(x + width / 2, y + height / 2)
        if (!middle || !one.contains(middle)) continue
        const hits = [[-11.5, 0], [11.5, 0], [0, -11.5], [0, 11.5]].every(([dx = 0, dy = 0]) => {
          const hit = document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy)
          return hit && one.contains(hit)
        })
        if (!hits) found.push(`too small: ${one.outerHTML.slice(0, 140)}`)
      }
      return found
    })
    expect(wrong).toEqual([])
  })
}
