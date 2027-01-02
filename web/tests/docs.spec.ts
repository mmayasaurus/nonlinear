import { devices, expect, test, type Locator, type Page } from '@playwright/test'
import { enter, expectNoBarriers, heldIn, MOST, openGallery, openStill, press, pointAt, twice, twoPalettes, until } from './gallery.ts'
import { letters, words } from './texts.ts'
import { expectBigEnough, expectNothingCutOff, looks } from './well-made.ts'

// The pages of a project, and "Docs": all projects together. Made-up ones in the gallery.

const open = (page: Page, look: Record<string, string> = {}) => openDocs(page, openGallery, look)
/** The same with a clock that stands still. */
const still = (page: Page, look: Record<string, string> = {}) => openDocs(page, openStill, look)
async function openDocs<T>(page: Page, how: (page: Page, look: Record<string, string>) => Promise<T>, look: Record<string, string>) {
  const said = await how(page, { only: 'docs', ...look })
  await expect(look['empty'] === undefined && look['home'] === undefined && look['versions'] === undefined && page.viewportSize()?.width !== 960 ? tree(page).getByRole('row').first() : page.getByRole('heading', { level: 1 })).toBeVisible()
  // The editor is fetched, and takes the place of the text that can only be read.
  if (look['writes'] !== undefined) await expect(page.locator('.page-write')).toBeVisible()
  return said
}
const tree = (page: Page) => page.getByRole('treegrid', { name: 'Pages' })
/** The pages in it, without the way home, the titles of its parts and the files. */
const pagesOf = (page: Page) => tree(page).locator('[role=row]:not([data-key^="file"], [data-key="home"], [data-key="pages"], [data-key="only me"])')
const line = (page: Page, name: string) => tree(page).getByRole('row', { name, exact: true })
const title = (page: Page, name: string) => page.getByRole('heading', { level: 2, name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const asText = (page: Page) => page.getByRole('textbox', { name: 'How claims work, as text' })
const more = async (page: Page, item: string) => {
  await button(page, 'More about this page').click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}
const hasFocus = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-key') ?? document.activeElement?.className ?? '')

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
})

const states: Record<string, string>[] = [
  { page: '1' }, { page: '1', writes: '' }, { page: 'changed', about: '' }, { empty: '' }, { home: '' }, { page: 'both' }, { page: 'out' }, { page: '4' }, { page: 'private' }, { page: '1', versions: '' },
  { page: 'private', due: '' }, { page: 'both', due: '' }, { wiki: '' },
]
for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: the pages can be read, and have nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const state of states) {
      const said = await open(page, { theme, mode, ...state })
      await expectNoBarriers(page)
      expect(said).toEqual([])
    }
  })
}

for (const { name, size, ...look } of looks) {
  test(`${name}: nothing is cut off, and all can be pressed`, async ({ page }) => {
    test.slow()
    if (size === 'least') await page.setViewportSize({ width: 960, height: 640 })
    for (const state of [...states, {}]) {
      await openGallery(page, {
        only: 'docs', mode: look.colorScheme, theme: look.theme, ...('font' in look && { font: look.font }), ...state,
      })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      if (state['writes'] !== undefined) await expect(page.locator('.page-write')).toBeVisible()
      await expectNothingCutOff(page, `${name}, ${JSON.stringify(state)}`)
      expect(await expectBigEnough(page)).toBeGreaterThan(4)
    }
  })
}

test.describe('the list', () => {
  test('the pages lie in each other, the open one says so, and arrows and Enter open another one', async ({ page }) => {
    await open(page, { page: '1' })
    await expect(pagesOf(page)).toHaveCount(6)
    await expect(line(page, 'When a claim ends')).toHaveAttribute('aria-level', '3')
    await expect(line(page, 'How claims work')).toHaveAttribute('aria-current', 'page')
    await expect(line(page, 'Writing a good brief, needs a fresh look')).toContainText('Recheck')
    await line(page, 'How claims work').focus()
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'When a claim ends')).toBeFocused()
    // Going there isn't opening it.
    await expect(title(page, 'How claims work')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(title(page, 'When a claim ends')).toBeVisible()
    await expect(line(page, 'When a claim ends')).toHaveAttribute('aria-current', 'page')
    await expect(line(page, 'When a claim ends')).toBeFocused()
    await expect(tree(page).locator('[aria-current]')).toHaveCount(1)
  })

  test('the arrow to the left goes to the page above and folds it, and the one to the right unfolds it', async ({ page }) => {
    await open(page, { page: '4' })
    const above = line(page, 'How claims work')
    await line(page, 'What counts as quiet').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(above).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(pagesOf(page)).toHaveCount(4)
    await expect(above).toHaveAttribute('aria-expanded', 'false')
    await expect(above).toBeFocused()
    // Folding is one's own doing, so no key rests after it.
    await page.keyboard.press('ArrowRight')
    await expect(pagesOf(page)).toHaveCount(6)
    // Its sign does the same, and opens nothing.
    await above.getByRole('button', { name: /^Collapse/ }).click()
    await expect(pagesOf(page)).toHaveCount(4)
    await expect(title(page, 'Writing a good brief')).toBeVisible()
    // A page that is opened from somewhere else shows where it lies.
    await page.evaluate(() => { window.location.hash = '#page-3' })
    await expect(line(page, 'What counts as quiet')).toHaveAttribute('aria-current', 'page')
  })

  test('the parts of the list fold, too, and lead to the wiki home and to the files', async ({ page }) => {
    await open(page, { page: '1' })
    await line(page, 'Files').focus()
    await page.keyboard.press('Enter')
    await expect(line(page, 'import-plan.md, on TST-9')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await line(page, 'import-plan.md, on TST-9').click()
    await expect(page.locator('.toast')).toContainText('This would open file 1')
    await line(page, 'Wiki home').focus()
    await page.keyboard.press('Enter')
    await expect(title(page, 'Claims and status')).toBeVisible()
    await expect(line(page, 'Wiki home')).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(9)
    await page.getByRole('table').getByRole('link', { name: 'Writing a good brief' }).click()
    await expect(title(page, 'Writing a good brief')).toBeVisible()
  })

  test('a letter is a shortcut of the window and no search in the list', async ({ page }) => {
    await open(page, { page: '1' })
    await line(page, 'How claims work').focus()
    await page.keyboard.press('t')
    await expect(line(page, 'How claims work')).toBeFocused()
  })

  test('if an agent takes the page away that has the focus, the next one has it, the keys rest, and arrows go on', async ({ page }) => {
    await still(page, { page: '1' })
    await line(page, 'What counts as quiet').focus()
    await page.clock.runFor(1_000)
    await meanwhile(page, 'third-goes')
    await until(page, () => expect(line(page, 'Writing a good brief, needs a fresh look')).toBeFocused({ timeout: 1 }))
    // Enter was meant for the page that went.
    await page.keyboard.press('Enter')
    await page.clock.runFor(16)
    await expect(title(page, 'How claims work')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'How another tracker sends issues')).toBeFocused()
    await page.clock.runFor(1_000)
    await page.keyboard.press('Enter')
    await expect(title(page, 'How another tracker sends issues')).toBeVisible()
  })

  test('a page that an agent moves into another one keeps the focus', async ({ page }) => {
    await open(page, { page: '1' })
    const it = line(page, 'Writing a good brief, needs a fresh look')
    await it.focus()
    await meanwhile(page, 'fourth-inside')
    await expect(it).toHaveAttribute('aria-level', '3')
    await expect(it).toBeFocused()
  })

  test('a page that comes in above doesn’t take the place of the one that is open', async ({ page }) => {
    await open(page)
    await expect(title(page, 'How claims work')).toBeVisible()
    await meanwhile(page, 'comes')
    await expect(line(page, 'A page that agent-b made')).toBeVisible()
    await expect(title(page, 'How claims work')).toBeVisible()
  })

  test('5,000 pages: only what is in sight is drawn, and another page opens within a second', async ({ page }) => {
    await open(page, { rows: '5000', page: '1' })
    const drawn = tree(page).getByRole('row')
    expect(await drawn.count()).toBeLessThan(80)
    const took = await page.evaluate(async () => {
      const began = performance.now()
      document.querySelector<HTMLElement>('.docs-line[data-key="3"]')?.click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return performance.now() - began
    })
    test.info().annotations.push({ type: 'milliseconds', description: String(took) })
    expect(took).toBeLessThan(MOST)
    await expect(title(page, 'Page number 3')).toBeVisible()
    await tree(page).evaluate((one) => { one.scrollTop = one.scrollHeight })
    await expect(line(page, 'Page number 5000')).toBeVisible()
    expect(await drawn.count()).toBeLessThan(80)
  })

  // See `src/parts/list-layout.ts`.
  test('far down in many pages, End leads to the last one', async ({ page }) => {
    await open(page, { rows: '300', page: '1' })
    await tree(page).evaluate(async (one) => {
      const picture = () => new Promise(requestAnimationFrame)
      // Bit by bit, as somebody scrolls.
      for (let step = 1; step <= 12; step++) {
        one.scrollTop = ((one.scrollHeight - one.clientHeight) * 0.8 * step) / 12
        await picture()
        await picture()
      }
      const { top, bottom } = one.getBoundingClientRect()
      const seen = [...one.querySelectorAll<HTMLElement>('[role=row]')].find((it) => it.getBoundingClientRect().top >= top && it.getBoundingClientRect().bottom <= bottom)
      seen?.focus()
      for (let i = 0; i < 8; i++) await picture()
    })
    const before = Number(await hasFocus(page))
    expect(before).toBeGreaterThan(200)
    expect(before).toBeLessThan(299)
    await page.keyboard.press('End')
    await expect.poll(() => hasFocus(page)).toBe('300')
    await expect(line(page, 'Page number 300')).toBeInViewport()
  })
})

test.describe('a new page', () => {
  test('is made with one press, however often it is pressed, and its name has the focus', async ({ page }) => {
    await still(page, { page: '1', slow: '800' })
    await pointAt(page, button(page, 'New page'))
    await twice(page, 200)
    await page.clock.runFor(300)
    await press(page)
    await page.clock.runFor(2_000)
    await expect(sent(page)).toHaveText(['{"new_page":{"project":1,"name":"New page"}}'])
    const name = page.getByRole('textbox', { name: 'Page name' })
    await expect(name).toBeFocused()
    await page.keyboard.type('What we decided')
    await page.keyboard.press('Enter')
    await page.clock.runFor(2_000)
    await expect(title(page, 'What we decided')).toBeVisible()
    await expect(title(page, 'What we decided').getByRole('button')).toBeFocused()
    await expect(line(page, 'What we decided')).toBeVisible()
  })

  test('takes the next words into its text, once its name was given with Enter', async ({ page }) => {
    await open(page, { page: '1', writes: '' })
    await button(page, 'New page').click()
    await page.getByRole('textbox', { name: 'Page name' }).fill('What we decided')
    await page.keyboard.press('Enter')
    // On the name the first space would open it again.
    await page.keyboard.type('One rule for each day.')
    await expect(page.locator('.page-write')).toContainText('One rule for each day.')
    await expect(title(page, 'What we decided')).toBeVisible()
  })

  test('opens its name only once, and not each time that somebody comes back', async ({ page }) => {
    await open(page, { page: '1' })
    await button(page, 'New page').click()
    await expect(page.getByRole('textbox', { name: 'Page name' })).toBeFocused()
    await page.keyboard.type('What we decided')
    await page.keyboard.press('Enter')
    await line(page, 'When a claim ends').click()
    await expect(title(page, 'When a claim ends')).toBeVisible()
    await line(page, 'What we decided').click()
    await expect(title(page, 'What we decided')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveCount(0)
    await expect(line(page, 'What we decided')).toBeFocused()
  })

  test('doesn’t take somebody away from the page that they went to meanwhile', async ({ page }) => {
    await open(page, { page: '1' })
    await meanwhile(page, 'holds')
    await button(page, 'New page').click()
    await line(page, 'When a claim ends').click()
    await meanwhile(page, 'answers')
    await expect(line(page, 'New page')).toBeVisible()
    await expect(title(page, 'When a claim ends')).toBeVisible()
  })

  test('a no says why, and there is no page', async ({ page }) => {
    await open(page, { page: '1', fails: '' })
    await button(page, 'New page').click()
    await expect(page.getByRole('alert')).toContainText('Couldn’t create the page.')
    await expect(page.getByRole('alert')).toContainText('Try again in a moment.')
    await expect(pagesOf(page)).toHaveCount(6)
    await expect(button(page, 'New page')).toBeFocused()
  })

  test('is the one thing to do while there is none', async ({ page }) => {
    await open(page, { empty: '' })
    await expect(title(page, 'No pages yet')).toBeVisible()
    await expect(button(page, 'New issue')).toHaveClass(/button-secondary/)
    await button(page, 'New page').click()
    await expect(page.getByRole('textbox', { name: 'Page name' })).toBeFocused()
  })

  test('if somebody else makes the first one, the focus goes to the button that is like it', async ({ page }) => {
    await open(page, { empty: '' })
    await button(page, 'New page').focus()
    await meanwhile(page, 'comes')
    await expect(line(page, 'A page that agent-b made')).toBeVisible()
    await expect(page.locator('.docs-list-foot').getByRole('button')).toBeFocused()
  })
})

test.describe('the name', () => {
  const name = (page: Page) => page.getByRole('textbox', { name: 'Page name' })

  test('is changed where it stands, and saved with Enter', async ({ page }) => {
    await open(page, { page: '1' })
    await title(page, 'How claims work').getByRole('button').click()
    await name(page).fill('How a claim works')
    await page.keyboard.press('Enter')
    await expect(sent(page)).toHaveText(['{"page":1,"name":"How a claim works"}'])
    await expect(line(page, 'How a claim works')).toBeVisible()
    await expect(title(page, 'How a claim works').getByRole('button')).toBeFocused()
  })

  test('that somebody else gives it meanwhile takes no letter away', async ({ page }) => {
    await open(page, { page: '1' })
    await title(page, 'How claims work').getByRole('button').click()
    await name(page).fill('My own na')
    await meanwhile(page, 'renames')
    await expect(line(page, 'A name that agent-b gave it')).toBeVisible()
    await expect(name(page)).toHaveValue('My own na')
    await expect(name(page)).toBeFocused()
  })

  test('can’t be empty, and the old one can be had back', async ({ page }) => {
    await open(page, { page: '1' })
    await title(page, 'How claims work').getByRole('button').click()
    await name(page).fill('')
    await page.keyboard.press('Enter')
    await expect(name(page)).toBeVisible()
    await expect(page.getByText('Enter a page name or choose Restore previous name.')).toBeVisible()
    await button(page, 'Restore previous name').click()
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
    await expect(sent(page)).toHaveCount(0)
  })

  test('is asked for again if somebody left it empty and comes back, and nothing sends an empty one', async ({ page }) => {
    await open(page, { page: '1' })
    await title(page, 'How claims work').getByRole('button').click()
    await name(page).fill('')
    await line(page, 'When a claim ends').click()
    await expect(title(page, 'When a claim ends')).toBeVisible()
    await line(page, 'How claims work').click()
    await expect(name(page)).toHaveValue('')
    await expect(page.getByText('Enter a page name or choose Restore previous name.')).toBeVisible()
    // Whoever only looks at the page isn't taken into the field.
    await expect(name(page)).not.toBeFocused()
    await expect(button(page, 'Save')).toHaveCount(0)
    await expect(sent(page)).toHaveCount(0)
    await button(page, 'Restore previous name').click()
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
  })

  test('that was left empty is the old one while Nonlinear doesn’t answer', async ({ page }) => {
    await open(page, { page: '1' })
    await title(page, 'How claims work').getByRole('button').click()
    await name(page).fill('')
    await line(page, 'When a claim ends').click()
    await meanwhile(page, 'away')
    await line(page, 'How claims work').click()
    await expect(title(page, 'How claims work')).toBeVisible()
  })

  test('that the server doesn’t take stays, with the reason and a way to send it again', async ({ page }) => {
    await open(page, { page: '1', fails: '' })
    await title(page, 'How claims work').getByRole('button').click()
    await name(page).fill('Another name')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('alert')).toContainText('The new name isn’t saved yet.')
    await expect(title(page, 'Another name')).toBeVisible()
    await meanwhile(page, 'works')
    await button(page, 'Save').click()
    await expect(line(page, 'Another name')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('what an agent changed', () => {
  test('is marked where it stands, word by word, with a number beside each place', async ({ page }) => {
    await open(page, { page: 'changed' })
    const text = page.getByRole('group', { name: 'How claims work, marked changes' })
    await expect(text.locator('del')).toHaveText([/has to wait/])
    await expect(text.locator('mark')).toHaveText([/is told who has it$/, /Its files still change$/, /It doesn’t end yet$/, /What happens while the Mac sleeps$/])
    await expect(page.locator('.page-place')).toHaveText(['1', '2', '3'])
    // Each number stands at the height of its place.
    for (const [i, what] of ['p', 'tr', 'li'].entries()) {
      const its = await text.locator(`${what}[data-changed="${String(i + 1)}"]`).boundingBox()
      const beside = await page.locator('.page-place').nth(i).boundingBox()
      expect(Math.abs((its?.y ?? 0) - (beside?.y ?? 99))).toBeLessThan(2)
      expect(Math.abs((its?.height ?? 0) - (beside?.height ?? 99))).toBeLessThan(2)
    }
    await expect(page.locator('.docs-strip')).toContainText('agent-d changed 3 places, 1 minute ago.')
  })

  test('the numbers go along when the window gets narrower', async ({ page }) => {
    await open(page, { page: 'changed' })
    await page.setViewportSize({ width: 1000, height: 900 })
    const row = page.locator('tr[data-changed="2"]')
    await expect.poll(async () => Math.abs(((await row.boundingBox())?.y ?? 0) - ((await page.locator('.page-place').nth(1).boundingBox())?.y ?? 99))).toBeLessThan(2)
  })

  test('the marks can be hidden and shown again, and stay hidden for the next change', async ({ page }) => {
    await open(page, { page: 'changed' })
    await button(page, 'Hide changes').click()
    await expect(page.locator('.docs-page mark, .docs-page del')).toHaveCount(0)
    await expect(button(page, 'Show changes')).toBeFocused()
    await meanwhile(page, 'changes-again')
    await expect(page.locator('.docs-strip')).toContainText('agent-c changed 1 place')
    await expect(page.locator('.docs-page mark')).toHaveCount(0)
    await button(page, 'Show changes').click()
    await expect(page.locator('.page-place')).toHaveText(['1'])
  })

  test('is taken back with one press, however often it is pressed, and the focus goes to the name', async ({ page }) => {
    await open(page, { page: 'changed' })
    await meanwhile(page, 'holds')
    await button(page, 'Undo').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Undo')).toBeFocused()
    await meanwhile(page, 'answers')
    await expect(page.locator('.docs-strip')).toHaveCount(0)
    await expect(sent(page)).toHaveText(['{"take_back":{"page":1,"version":9}}'])
    await expect(page.getByRole('group', { name: 'How claims work, the text' })).toContainText('Anyone after that has to wait.')
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
    await expect(page.locator('.toast')).toContainText('Undid changes by agent-d')
  })

  test('a no leaves all as it is, says why, and it can be pressed again', async ({ page }) => {
    await open(page, { page: 'changed', fails: '' })
    await button(page, 'Undo').click()
    await expect(page.getByRole('alert')).toContainText('Nothing was undone.')
    await expect(page.locator('.page-place')).toHaveCount(3)
    await meanwhile(page, 'works')
    await page.mouse.move(5, 5)
    await button(page, 'Undo').click()
    await expect(page.locator('.docs-strip')).toHaveCount(0)
  })

  test('a change that comes while the first is being taken back stays', async ({ page }) => {
    await open(page, { page: 'changed' })
    await meanwhile(page, 'holds')
    await button(page, 'Undo').click()
    await meanwhile(page, 'changes-again')
    await meanwhile(page, 'answers')
    await expect(page.locator('.docs-strip')).toContainText('agent-c changed 1 place')
    await expect(button(page, 'Undo')).toBeEnabled()
    await expect(sent(page)).toHaveText(['{"take_back":{"page":1,"version":9}}'])
  })

  test('the owner wrote in one of the places: the line above counts what is left, and the message says what stayed', async ({ page }) => {
    await open(page, { page: 'changed' })
    await more(page, 'Show as text')
    const field = asText(page)
    await field.fill((await field.inputValue()).replace('is told who has it', 'hears who has it').replace('A claim means', 'A line of my own.\n\nA claim means'))
    await button(page, 'New page').focus()
    await expect(sent(page)).toHaveCount(1)
    await more(page, 'Show as a page')
    await expect(page.locator('.docs-strip')).toContainText('agent-d changed 2 places')
    await expect(page.locator('.page-place')).toHaveText(['1', '2'])
    await button(page, 'Undo').click()
    await expect(page.locator('.toast')).toContainText('Undid changes by agent-d')
    await expect(page.locator('.toast')).toContainText('Skipped 1 place with newer edits.')
    await expect(page.getByRole('group', { name: 'How claims work, the text' })).toContainText('Anyone after that hears who has it.')
  })

  test('a place that the owner wrote in isn’t counted, also if the server still names it', async ({ page }) => {
    await open(page, { page: 'changed', raw: '' })
    await more(page, 'Show as text')
    const field = asText(page)
    await field.fill((await field.inputValue()).replace('is told who has it.', 'is told who has it. And I wrote on.'))
    await button(page, 'New page').focus()
    await expect(sent(page)).toHaveCount(1)
    await more(page, 'Show as a page')
    await expect(page.locator('.docs-strip')).toContainText('agent-d changed 2 places')
    await expect(page.locator('.page-place')).toHaveCount(2)
  })

  test('the owner’s words aren’t saved yet: the message says that they still have it, and they write nothing over', async ({ page }) => {
    await open(page, { page: 'changed' })
    await more(page, 'Show as text')
    await asText(page).fill(`${await asText(page).inputValue()}My own line.`)
    await meanwhile(page, 'fails')
    await button(page, 'New page').focus()
    await expect(page.getByRole('alert')).toContainText('Your text isn’t saved yet.')
    await meanwhile(page, 'works')
    await button(page, 'Undo').click()
    await expect(page.locator('.toast')).toContainText('Your unsaved text still includes the change.')
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toContainText('Somebody else changed this page since you began')
    await expect(asText(page)).toHaveValue(/My own line\.$/)
  })

  test('words that aren’t saved yet stay in sight, whatever somebody else changes', async ({ page }) => {
    await open(page, { page: '1', fails: '' })
    await more(page, 'Show as text')
    await asText(page).fill('Only my words')
    await button(page, 'New page').focus()
    await expect(page.getByRole('alert')).toContainText('Your text isn’t saved yet.')
    await more(page, 'Show as a page')
    await meanwhile(page, 'changes')
    await expect(page.locator('.docs-strip')).toContainText('agent-d changed 3 places')
    await expect(page.getByRole('group', { name: 'How claims work, the text' })).toHaveText('Only my words')
  })

  test('a change that arrives, or goes, leaves the focus in the text', async ({ page }) => {
    await open(page, { page: '1' })
    const table = page.getByRole('group', { name: 'Table' })
    const link = page.locator('.page-text').getByRole('link', { name: /^TST-17/ })
    for (const [one, change, places] of [[table, 'changes', 3], [link, 'changes-one', 1]] as const) {
      await one.focus()
      await meanwhile(page, change)
      await expect(page.locator('.page-place')).toHaveCount(places)
      await expect(one).toBeFocused()
      await meanwhile(page, 'taken-back')
      await expect(page.locator('.docs-strip')).toHaveCount(0)
      await expect(one).toBeFocused()
    }
    // What had it is gone altogether.
    await link.focus()
    await meanwhile(page, 'writes')
    await expect(link).toHaveCount(0)
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
  })

  test('a second change of the same size is said, too', async ({ page }) => {
    await open(page, { page: 'changed' })
    const says = page.locator('.docs-page [role=status] > *')
    await says.evaluate((one) => { one.setAttribute('data-first', '') })
    await meanwhile(page, 'changes-as-many')
    await expect(says).toHaveText('agent-d changed 3 places in this page.')
    // The same words again are only said if they are new on the page.
    await expect(says).not.toHaveAttribute('data-first')
  })

  test('VoiceOver hears of it once, when it comes', async ({ page }) => {
    await open(page, { page: '1' })
    const says = page.locator('.docs-page [role=status]')
    await expect(says).toHaveText('')
    await meanwhile(page, 'changes')
    await expect(says).toHaveText('agent-d changed 3 places in this page.')
    await expect(page.locator('.docs-strip')).toBeVisible()
  })
})

test.describe('as text', () => {
  test('all of it can be written, and is saved when the field is left', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Show as text')
    await expect(asText(page)).toHaveValue(/\| When \| Then \|/)
    await asText(page).fill('# Only this')
    await expect(sent(page)).toHaveCount(0)
    await title(page, 'How claims work').getByRole('button').focus()
    await expect(sent(page)).toHaveText(['{"page":1,"text":"# Only this"}'])
    await more(page, 'Show as a page')
    await expect(page.getByRole('heading', { level: 3, name: 'Only this' })).toBeVisible()
  })

  for (const by of ['mouse', 'keyboard']) {
    test(`whoever chose it by ${by} can write at once, also while the menu still closes`, async ({ page }) => {
      await open(page, { page: '1' })
      if (by === 'mouse') await more(page, 'Show as text')
      else {
        await enter(page, 'More about this page')
        await page.getByRole('menuitem', { name: 'Show as text' }).press('Enter')
      }
      await page.keyboard.type('Now ')
      await expect(asText(page)).toBeFocused()
      await expect(asText(page)).toHaveValue(/^Now A claim means/)
      await page.keyboard.type('and here. ')
      await expect(asText(page)).toHaveValue(/^Now and here\. A claim means/)
    })
  }

  test('letters typed while the menu closes go into words that aren’t saved, and never into the server’s text instead of them', async ({ page }) => {
    await open(page, { page: '1', fails: '' })
    await more(page, 'Show as text')
    await asText(page).fill('Only my words')
    await button(page, 'New page').focus()
    await expect(page.getByRole('alert')).toContainText('Your text isn’t saved yet.')
    await more(page, 'Show as a page')
    // The first menu is quite gone, or the next key would find it still closing.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(button(page, 'More about this page')).toBeFocused()
    await meanwhile(page, 'writes')
    await enter(page, 'More about this page')
    await page.getByRole('menuitem', { name: 'Show as text' }).press('Enter')
    await page.keyboard.type('Zz ')
    await expect(asText(page)).toBeFocused()
    await expect(asText(page)).toHaveValue('Zz Only my words')
    await page.keyboard.type('and ')
    await expect(asText(page)).toHaveValue('Zz and Only my words')
  })

  test('to look at a page as text, and as a page again, writes nothing', async ({ page }) => {
    await open(page, { page: '1' })
    for (const as of ['Show as text', 'Show as a page', 'Show as text']) await more(page, as)
    await expect(asText(page)).toBeFocused()
    await meanwhile(page, 'writes')
    // Words of one's own would stay. These are the server's, so they go along with it.
    await expect(asText(page)).toHaveValue('Quite other words of agent-b.')
    await button(page, 'New page').focus()
    await expect(sent(page)).toHaveCount(0)
  })

  test('what an agent writes meanwhile takes no letter away, and it is said', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Show as text')
    await asText(page).fill('Half a sent')
    await meanwhile(page, 'changes')
    await expect(page.locator('.docs-strip')).toContainText('agent-d changed 3 places')
    // In words of one's own that nobody else has yet, no place can be marked.
    await expect(button(page, 'Show changes')).toHaveCount(0)
    await expect(asText(page)).toHaveValue('Half a sent')
    await page.keyboard.type('ence')
    await expect(asText(page)).toHaveValue('Half a sentence')
  })

  test('words that aren’t saved stay, whatever is looked at meanwhile', async ({ page }) => {
    await open(page, { page: '1', fails: '' })
    await more(page, 'Show as text')
    await asText(page).fill('My words')
    await line(page, 'When a claim ends').click()
    await expect(title(page, 'When a claim ends')).toBeVisible()
    await expect(page.getByRole('main').getByText('My words')).toHaveCount(0)
    await line(page, 'How claims work').click()
    await expect(page.getByRole('group', { name: 'How claims work, the text' })).toHaveText('My words')
  })

  test('words that were left while Nonlinear doesn’t answer say so, and can be sent later', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Show as text')
    await asText(page).fill('Written in the train')
    await meanwhile(page, 'away')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await title(page, 'How claims work').getByRole('button').focus()
    await expect(page.getByRole('alert')).toContainText('Your text isn’t saved yet.')
    await expect(sent(page)).toHaveCount(0)
    await meanwhile(page, 'back')
    await button(page, 'Save').click()
    await expect(sent(page)).toHaveText(['{"page":1,"text":"Written in the train"}'])
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('if the page goes meanwhile, the words can still be had', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Show as text')
    await asText(page).fill('Words that nobody else has')
    await meanwhile(page, 'open-goes')
    await expect(title(page, 'This page is no longer available')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Words that nobody else has')
    await expect.poll(() => hasFocus(page)).toBe('4')
  })
})

test.describe('about this page', () => {
  test('is closed at first, stays open for the next page, and closes with the same button', async ({ page }) => {
    await open(page, { page: '1' })
    const about = page.getByRole('complementary', { name: 'About this page' })
    await expect(about).toHaveCount(0)
    await expect(button(page, 'About this page')).toHaveAttribute('aria-expanded', 'false')
    await button(page, 'About this page').click()
    await expect(about.getByRole('heading')).toHaveText(['This page', 'Pages that link here', 'Versions'])
    await expect(about).toContainText('agent-d changed 3 places')
    await line(page, 'When a claim ends').click()
    await expect(about).toBeVisible()
    await page.mouse.move(5, 5)
    await button(page, 'About this page').click()
    await expect(about).toHaveCount(0)
  })

  test('says so while it is looked up', async ({ page }) => {
    await open(page, { page: '1', about: '', looking: '' })
    await expect(page.getByRole('complementary', { name: 'About this page' })).toHaveAttribute('aria-busy', 'true')
  })
})

test.describe('about this page, what can be changed', () => {
  const about = (page: Page) => page.getByRole('complementary', { name: 'About this page' })
  const pick = async (page: Page, what: string, choice: string | RegExp) => {
    await about(page).getByRole('button', { name: new RegExp(what) }).click()
    await page.getByRole('option', { name: choice }).click()
  }

  test('says who has it open, also while it is closed', async ({ page }) => {
    await open(page, { page: 'both' })
    await expect(page.getByRole('button', { name: 'About this page, agent-d has it open' })).toBeVisible()
  })

  test('who looks after it is picked, and so is nobody', async ({ page }) => {
    await open(page, { page: '1', about: '' })
    await pick(page, 'Owner', 'agent-b')
    await expect(sent(page)).toHaveText(['{"page_owner":{"page":1,"owner":"agent-b"}}'])
    await expect(page.locator('.docs-page-facts')).toContainText('agent-b’s page')
    await pick(page, 'Owner', 'No owner')
    await expect(page.locator('.docs-page-facts')).toContainText('No owner')
  })

  test('until when it is good: a time, a day, or for good', async ({ page }) => {
    await open(page, { page: '4', about: '' })
    await pick(page, 'Review by', /^No expiration/)
    await expect(sent(page)).toHaveText(['{"check_page":{"page":4,"until":null,"how":""}}'])
    await expect(page.locator('.docs-page-facts')).toContainText('Checked, no expiration')
    await pick(page, 'Review by', /^Until a date/)
    // The list that this was picked in has the same name, and closes a moment later.
    const days = page.locator('[role=dialog][aria-label="Review by"]')
    await expect(days).toBeVisible()
    await page.keyboard.type('in 5 days')
    await page.keyboard.press('Enter')
    await expect(days).toHaveCount(0)
    await expect(page.locator('.docs-page-facts')).toContainText('Checked, valid until')
    await expect(about(page).getByRole('button', { name: /Review by/ })).toBeFocused()
  })

  test('what agents can do is chosen in “Share…”: nothing is sent before the question is answered, and a no says why', async ({ page }) => {
    await open(page, { page: '1', about: '', fails: '' })
    await enter(page, 'Your agents: Can write. Share…')
    const share = page.getByRole('dialog', { name: 'Share “How claims work”' })
    await share.getByRole('radio', { name: /^Can read it/ }).press('Space')
    await button(page, 'Cancel').press('Enter')
    await expect(share.getByRole('radio', { name: /^Can write/ })).toBeFocused()
    await expect(share.getByRole('radio', { name: /^Can write/ })).toBeChecked()
    await expect(sent(page)).toHaveCount(0)
    await share.getByRole('radio', { name: /^Can’t see it/ }).press('Space')
    await expect(share).toContainText('This also hides its 2 subpages.')
    await button(page, 'Set to “Can’t see it”').press('Enter')
    await expect(share.getByRole('alert')).toContainText('Check who has access before trying again.')
    await meanwhile(page, 'works')
    await button(page, 'Set to “Can’t see it”').press('Enter')
    await expect(share.getByRole('radio', { name: /^Can’t see it/ })).toBeFocused()
    await expect(sent(page).last()).toHaveText('{"access":{"page":1,"access":"none"}}')
    await share.getByRole('button', { name: 'Close' }).press('Enter')
    await expect(about(page).getByRole('button', { name: 'Your agents: Can’t see it. Share…' })).toBeFocused()
  })

  test('in the smallest window the column has its own way to close it, and the focus goes there and back', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, { page: '1' })
    await enter(page, 'About this page')
    await expect(about(page)).toBeVisible()
    await expect(button(page, 'Close this column')).toBeFocused()
    await expect(button(page, 'About this page')).toBeHidden()
    await page.keyboard.press('Enter')
    await expect(about(page)).toHaveCount(0)
    await expect(button(page, 'About this page')).toBeFocused()
  })
})

test.describe('both changed the same paragraph', () => {
  const panel = (page: Page) => page.getByRole('region', { name: 'You both changed this paragraph' })
  const text = (page: Page) => page.getByRole('group', { name: 'How claims work, the text' })

  test('both texts stand where the paragraph is, with what each of them changed', async ({ page }) => {
    await open(page, { page: 'both' })
    await expect(panel(page).getByRole('region', { name: 'You' }).locator('mark')).toHaveText([/45$/])
    await expect(panel(page).getByRole('region', { name: 'agent-d' }).locator('mark')).toHaveText([/A file that changes counts, too\.$/])
    // Between the paragraph above and the title below, and nowhere twice.
    const [above, its, below] = await Promise.all([text(page).getByText('A claim means'), panel(page), page.getByRole('heading', { name: 'When it ends' })].map(async (one) => (await one.boundingBox())?.y ?? 0))
    expect(above ?? 0).toBeLessThan(its ?? 0)
    expect(its ?? 0).toBeLessThan(below ?? 0)
    await expect(text(page).locator('p').filter({ hasText: /^A claim ends after .*45 quiet minutes\.$/ })).toHaveCount(1)
  })

  for (const [answer, how, stays] of [
    ['Use other version', 'take', ['A claim ends after 30 quiet minutes. A file that changes counts, too.']],
    ['Keep both', 'both', ['A claim ends after 45 quiet minutes.', 'A claim ends after 30 quiet minutes. A file that changes counts, too.']],
    ['Keep mine', 'leave', ['A claim ends after 45 quiet minutes.']],
  ] as const) {
    test(`“${answer}”: one press, however often it is pressed, and the focus goes to the name`, async ({ page }) => {
      await open(page, { page: 'both' })
      await meanwhile(page, 'holds')
      await button(page, answer).focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Enter')
      await meanwhile(page, 'answers')
      await expect(panel(page)).toHaveCount(0)
      await expect(sent(page)).toHaveText([`{"settle_beside":{"id":7,"how":"${how}"}}`])
      await expect(text(page).locator('.markdown > p:nth-child(n + 2)')).toHaveText([...stays])
      await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
      // Whatever isn't on the page now can still be had.
      if (how !== 'both') await expect(page.locator('.toast')).toContainText('still in Versions')
    })
  }

  test('a no leaves both, and says why', async ({ page }) => {
    await open(page, { page: 'both', fails: '' })
    await button(page, 'Use other version').click()
    await expect(panel(page).getByRole('alert')).toContainText('Both versions are still here.')
    await expect(button(page, 'Use other version')).toBeEnabled()
  })

  test('after the first of two the other one has the focus, and none of its answers', async ({ page }) => {
    await open(page, { page: 'both' })
    await meanwhile(page, 'both-again')
    await expect(panel(page)).toHaveCount(2)
    await panel(page).nth(1).getByRole('button', { name: 'Keep mine' }).focus()
    await page.keyboard.press('Enter')
    await expect(panel(page)).toHaveCount(1)
    await expect(panel(page)).toBeFocused()
  })

  test('after the first of two the other one has the focus, also if the page needs a fresh look', async ({ page }) => {
    await open(page, { page: 'both', due: '' })
    await meanwhile(page, 'both-again')
    await expect(panel(page)).toHaveCount(2)
    await panel(page).first().getByRole('button', { name: 'Keep mine' }).press('Enter')
    await expect(panel(page)).toHaveCount(1)
    await expect(panel(page)).toBeFocused()
  })

  test('after the one in the middle the next one below has the focus, and not the first', async ({ page }) => {
    await open(page, { page: 'both' })
    // The last one is about a point of a list.
    const all = page.getByRole('region', { name: 'You both changed this' })
    await meanwhile(page, 'both-again')
    await meanwhile(page, 'both-below')
    await expect(all).toHaveCount(3)
    await all.nth(1).getByRole('button', { name: 'Keep mine' }).press('Enter')
    await expect(all).toHaveCount(2)
    await expect(all.nth(1)).toBeFocused()
    await expect(all.nth(1)).toContainText('Nobody asks twice.')
    // Nothing stands below it any more, so it is the one above.
    await all.nth(1).getByRole('button', { name: 'Keep mine' }).press('Enter')
    await expect(all).toHaveCount(1)
    await expect(all).toBeFocused()
  })

  test('signs that turn letters around are left out of a row, which is shown without its format', async ({ page }) => {
    await open(page, { page: '1' })
    await meanwhile(page, 'both-row')
    const row = page.getByRole('region', { name: 'You both changed this row' })
    await expect(row).toContainText('safegnp.exe Three')
  })

  test('as text the question stands above it', async ({ page }) => {
    await open(page, { page: 'both' })
    await more(page, 'Show as text')
    await expect(asText(page)).toBeVisible()
    expect((await panel(page).boundingBox())?.y ?? 9_999).toBeLessThan((await asText(page).boundingBox())?.y ?? 0)
  })
})

test.describe('an agent took out what the owner wrote', () => {
  const gone = (page: Page) => page.getByRole('region', { name: 'Your removed text' })

  test('it is shown where it stood, and one press puts it back', async ({ page }) => {
    await open(page, { page: 'out' })
    await expect(page.locator('.docs-strip')).toContainText('agent-e removed 2 paragraphs, 1 minute ago.')
    await expect(page.locator('.docs-page [role=status]')).toContainText('agent-e removed 2 paragraphs that you wrote.')
    await expect(gone(page)).toContainText('Your text is no longer on the page.')
    await expect(gone(page).locator('.markdown p')).toHaveCount(2)
    await button(page, 'Restore').click()
    await expect(sent(page)).toHaveText(['{"take_back_pieces":{"page":3,"version":5}}'])
    await expect(gone(page)).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'What counts as quiet, the text' })).toContainText('When I’m at lunch, nothing should end.')
    await expect(title(page, 'What counts as quiet').getByRole('button')).toBeFocused()
  })

  test('whoever leaves it out can still put it back', async ({ page }) => {
    await open(page, { page: 'out' })
    await button(page, 'Leave them out').click()
    await expect(gone(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('Your text is still in Versions.')
    await page.locator('.toast').getByRole('button', { name: 'Restore' }).click()
    await expect(sent(page)).toHaveText(['{"leave_out":{"page":3,"version":5}}', '{"take_back_pieces":{"page":3,"version":5}}'])
    await expect(page.getByRole('group', { name: 'What counts as quiet, the text' })).toContainText('The night counts, too.')
  })

  test('a no leaves it as it is, and says why', async ({ page }) => {
    await open(page, { page: 'out', fails: '' })
    for (const press of ['Restore', 'Leave them out']) {
      await button(page, press).click()
      await expect(page.locator('.docs-changed').getByRole('alert')).toContainText('Nothing was changed.')
      await expect(gone(page)).toBeVisible()
      await page.mouse.move(5, 5)
    }
  })
})

test.describe('a page that needs a fresh look', () => {
  const ask = (page: Page) => page.getByRole('region', { name: 'Is this page still accurate?' })
  const wrong = (page: Page) => page.getByRole('region', { name: 'What needs to change?' })
  const how = (page: Page) => page.getByRole('textbox', { name: 'How you checked' })

  test('it is right for one more month, with how somebody knows, and no answer is filled', async ({ page }) => {
    await open(page, { page: '4' })
    await expect(ask(page)).toContainText(/Review was due \w+ \d+\. No one has reviewed it since\./)
    await expect(ask(page).locator('.button-primary')).toHaveCount(0)
    await expect(ask(page).getByRole('radio', { name: '1 month' })).toBeChecked()
    await how(page).fill('I read it')
    await meanwhile(page, 'holds')
    await button(page, 'Yes, it’s accurate').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(ask(page)).toHaveCount(0)
    await expect(sent(page)).toHaveText([/^{"check_page":{"page":4,"until":"\d{4}-\d\d-\d\d","how":"I read it"}}$/])
    await expect(page.locator('.docs-page-facts')).toContainText('Checked, valid until')
    await expect(line(page, 'Writing a good brief')).toBeVisible()
    await expect(title(page, 'Writing a good brief').getByRole('button')).toBeFocused()
  })

  test('for good, or until a day that is picked and can be changed', async ({ page }) => {
    await open(page, { page: '4' })
    await ask(page).getByRole('radio', { name: 'Until a date…' }).click()
    const days = page.getByRole('dialog', { name: 'Review by', exact: true })
    await expect(days).toBeVisible()
    // Nothing picked, nothing changed.
    await page.keyboard.press('Escape')
    await expect(days).toHaveCount(0)
    await expect(ask(page).getByRole('radio', { name: '1 month' })).toBeChecked()
    await ask(page).getByRole('radio', { name: 'Until a date…' }).press('Enter')
    await expect(days).toBeVisible()
    await page.keyboard.type('in 5 days')
    await page.keyboard.press('Enter')
    await expect(days).toHaveCount(0)
    await expect(ask(page).getByRole('radio', { name: 'Until a date…' })).toBeChecked()
    await ask(page).getByRole('button', { name: /^until / }).press('Enter')
    await expect(days).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(days).toHaveCount(0)
    await ask(page).getByRole('radio', { name: 'No expiration' }).press('Enter')
    await expect(ask(page).getByRole('button', { name: /^until / })).toHaveCount(0)
    await button(page, 'Yes, it’s accurate').press('Enter')
    await expect(sent(page)).toHaveText(['{"check_page":{"page":4,"until":null,"how":""}}'])
  })

  test('it needs work: the words are kept beside the page, which still needs a fresh look', async ({ page }) => {
    await open(page, { page: '4' })
    await button(page, 'No, it needs work…').press('Enter')
    const field = page.getByRole('textbox', { name: 'What needs to change?' })
    await expect(field).toBeFocused()
    await expect(button(page, 'Save feedback only')).toBeDisabled()
    await page.keyboard.type('The pages that fit are missing.')
    // Back and forth, and to another page: nothing of it is gone.
    await button(page, 'Back').click()
    await line(page, 'How claims work').click()
    await line(page, 'Writing a good brief, needs a fresh look').click()
    await button(page, 'No, it needs work…').click()
    await expect(field).toHaveValue('The pages that fit are missing.')
    await button(page, 'Save feedback only').click()
    await expect(wrong(page)).toHaveCount(0)
    await expect(sent(page)).toHaveText(['{"needs_work":{"page":4,"words":"The pages that fit are missing."}}'])
    await expect(page.locator('.docs-needs-work')).toContainText('The pages that fit are missing.')
    await expect(page.locator('.docs-page-facts')).toContainText('Needs a fresh look')
    await expect(title(page, 'Writing a good brief').getByRole('button')).toBeFocused()
  })

  test('an issue is made of it, and the words stay if that is closed without one', async ({ page }) => {
    await open(page, { page: '4', closes: '' })
    await button(page, 'No, it needs work…').click()
    await page.getByRole('textbox', { name: 'What needs to change?' }).fill('Too old')
    await button(page, 'Create issue…').click()
    await expect(sent(page)).toHaveText(['{"new_issue":{"page":4,"words":"Too old"}}'])
    await expect(button(page, 'Create issue…')).toBeEnabled()
    await expect(page.getByRole('textbox', { name: 'What needs to change?' })).toHaveValue('Too old')
  })

  test('a no keeps the question and the words, and "Not now" only closes it until somebody comes back', async ({ page }) => {
    await open(page, { page: '4', fails: '' })
    await how(page).fill('I read it')
    await button(page, 'Yes, it’s accurate').click()
    await expect(ask(page).getByRole('alert')).toContainText('The page hasn’t been checked.')
    await expect(how(page)).toHaveValue('I read it')
    await button(page, 'Not now').press('Enter')
    await expect(ask(page)).toHaveCount(0)
    await expect(title(page, 'Writing a good brief').getByRole('button')).toBeFocused()
    await line(page, 'How claims work').click()
    await line(page, 'Writing a good brief, needs a fresh look').click()
    await expect(how(page)).toHaveValue('I read it')
  })

  test('if somebody else checks it meanwhile, the words can still be had, and the keys rest', async ({ page }) => {
    await still(page, { page: '4' })
    await how(page).focus()
    await page.keyboard.type('I read')
    await meanwhile(page, 'checks-4')
    await until(page, () => expect(ask(page)).toHaveCount(0, { timeout: 1 }))
    // The rest of the word doesn't press the name.
    await page.keyboard.press('Enter')
    await page.clock.runFor(16)
    await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('I read')
  })

  test('words that were thrown away can be had back also when the page goes meanwhile', async ({ page }) => {
    await open(page, { page: '4' })
    await how(page).focus()
    await page.keyboard.type('I read')
    await meanwhile(page, 'checks-4')
    const written = page.getByRole('region', { name: 'Unsent draft' })
    await expect(written).toContainText('I read')
    await button(page, 'Discard my draft').click()
    await expect(written).toHaveCount(0)
    await meanwhile(page, 'open-goes')
    await expect(title(page, 'This page is no longer available')).toBeVisible()
    await button(page, 'Undo').click()
    await expect(written).toContainText('I read')
    // Whoever goes to another page has no Undo there: it would write into a page that nobody sees.
    await button(page, 'Discard my draft').click()
    await expect(button(page, 'Undo')).toBeVisible()
    await line(page, 'How claims work').click()
    await expect(title(page, 'How claims work')).toBeVisible()
    await expect(button(page, 'Undo')).toHaveCount(0)
  })
})

test.describe('only me', () => {
  test('such a page has a group of its own, and says that no agent sees it', async ({ page }) => {
    await open(page, { page: 'private' })
    await expect(tree(page).getByRole('row')).toHaveText(['Wiki home', 'Pages', /^How claims/, /^When/, /^What counts/, /^Writing/, /^How another/, /^Trackers/, 'Only me', 'What I’m not sure about', 'Files', 'import-plan.md', 'label-matches.csv'])
    await expect(page.locator('.docs-page-facts')).toContainText('Agents can’t see it')
    await expect(page.getByRole('region', { name: 'Who can see this page' })).toContainText('Only you see this page. Agents can’t access it.')
    await line(page, 'Trackers we looked at').focus()
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'Only me')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'What I’m not sure about')).toBeFocused()
    await button(page, 'Docs').click()
    await expect(page.getByRole('table').getByRole('row', { name: /What I’m not sure about/ })).toContainText('Only me')
  })

  test('one question comes before anybody else sees it', async ({ page }) => {
    await open(page, { page: 'private' })
    const choice = (name: string) => page.getByRole('radiogroup', { name: 'Your agents' }).getByRole('radio', { name })
    await button(page, 'Share…').press('Enter')
    await expect(choice('Can’t see it')).toBeChecked()
    await choice('Can read it').press('Enter')
    await expect(page.getByText('Agents send what they read to their AI provider.')).toBeVisible()
    await button(page, 'Cancel').press('Enter')
    await expect(choice('Can’t see it')).toBeFocused()
    await expect(sent(page)).toHaveCount(0)
    await choice('Can write').press('Enter')
    await meanwhile(page, 'holds')
    await button(page, 'Set to “Can write”').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(page.getByRole('region', { name: 'Who can see this page' })).toHaveCount(0)
    await expect(sent(page)).toHaveText(['{"access":{"page":12,"access":"write"}}'])
    await expect(tree(page).getByRole('row', { name: 'Only me', exact: true })).toHaveCount(0)
    await expect(line(page, 'What I’m not sure about')).toBeVisible()
    await expect(title(page, 'What I’m not sure about').getByRole('button')).toBeFocused()
  })
})

test('a page that only the owner sees asks for a fresh look, too, as the list says', async ({ page }) => {
  await open(page, { page: 'private', due: '' })
  await expect(line(page, 'What I’m not sure about, needs a fresh look')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Is this page still accurate?' })).toBeVisible()
  await button(page, 'No, it needs work…').click()
  await page.getByRole('textbox', { name: 'What needs to change?' }).fill('Too short')
  await button(page, 'Save feedback only').click()
  await expect(page.locator('.docs-needs-work')).toContainText('Too short')
})

// Every place of these pages where a button, a line or a part goes away while it has the focus, and
// who has it then. Those with a test of their own (the trash, the marks, the name, the list, the
// column "About this page" in the smallest window) aren't here.
test.describe('the focus is somewhere when what had it goes', () => {
  const name = (page: Page) => title(page, 'How claims work').getByRole('button')
  const press = (page: Page, what: string) => button(page, what).press('Enter')
  const goes: [string, Record<string, string>, (page: Page) => Promise<void>, (page: Page) => Locator][] = [
    ['“Back” from what is wrong', { page: '4' }, async (page) => {
      await press(page, 'No, it needs work…')
      await press(page, 'Back')
    }, (page) => page.getByRole('region', { name: 'Is this page still accurate?' })],
    ['“Save” at a text', { page: '1', fails: '' }, async (page) => {
      await more(page, 'Show as text')
      await asText(page).fill('Mine')
      await button(page, 'New page').focus()
      await expect(button(page, 'Save')).toBeVisible()
      await meanwhile(page, 'works')
      await press(page, 'Save')
      await expect(button(page, 'Save')).toHaveCount(0)
    }, name],
    ['“Save” at a name', { page: '1', fails: '' }, async (page) => {
      await name(page).press('Enter')
      await page.getByRole('textbox', { name: 'Page name' }).fill('How claims go')
      await page.keyboard.press('Enter')
      await expect(button(page, 'Save')).toBeVisible()
      await meanwhile(page, 'works')
      await press(page, 'Save')
      await expect(button(page, 'Save')).toHaveCount(0)
    }, (page) => title(page, 'How claims go').getByRole('button')],
    ['“Restore”', { page: 'out' }, async (page) => {
      await press(page, 'Restore')
    }, (page) => title(page, 'What counts as quiet').getByRole('button')],
    ['“Leave them out”', { page: 'out' }, async (page) => {
      await press(page, 'Leave them out')
    }, (page) => title(page, 'What counts as quiet').getByRole('button')],
    ['the marks, because words are written that aren’t saved', { page: 'changed' }, async (page) => {
      await button(page, 'Hide changes').focus()
      await meanwhile(page, 'taken-back')
    }, name],
    ['the way to another page beside the text', { page: '1', about: '' }, async (page) => {
      await page.getByRole('complementary').getByRole('link', { name: 'Writing a good brief' }).press('Enter')
    }, (page) => title(page, 'Writing a good brief').getByRole('button')],
    ['the way to another page in the text', { page: '1' }, async (page) => {
      await more(page, 'Show as text')
      await asText(page).fill('See [[Writing a good brief]].')
      await button(page, 'New page').focus()
      await more(page, 'Show as a page')
      await page.getByRole('group', { name: 'How claims work, the text' }).getByRole('link').press('Enter')
    }, (page) => title(page, 'Writing a good brief').getByRole('button')],
    ['the column beside a page that goes', { page: '1', about: '' }, async (page) => {
      await page.getByRole('complementary').getByRole('button', { name: /^Your agents/ }).focus()
      await meanwhile(page, 'open-goes')
    }, (page) => line(page, 'Writing a good brief, needs a fresh look')],
    ['“New page” in Docs, because somebody else made the first one', { home: '', empty: '' }, async (page) => {
      await button(page, 'New page').focus()
      await meanwhile(page, 'comes')
      await expect(page.getByRole('table')).toBeVisible()
    }, (page) => button(page, 'New page')],
    ['the versions of a page that goes', { page: '1', versions: '' }, async (page) => {
      await button(page, 'Restore this version').focus()
      await meanwhile(page, 'open-goes')
    }, (page) => page.locator('.docs-open')],
  ]
  test('every button, link and part hands focus on when it goes', async ({ page }) => {
    test.slow()
    for (const [what, look, does, has] of goes) {
      await test.step(what, async () => {
        await open(page, look)
        await does(page)
        await expect(has(page)).toBeFocused()
      })
    }
  })
})

test('the versions close when their page goes, and the next page shows itself', async ({ page }) => {
  await open(page, { page: '1', versions: '' })
  await meanwhile(page, 'open-goes')
  await expect(title(page, 'This page is no longer available')).toBeVisible()
  await line(page, 'Writing a good brief, needs a fresh look').click()
  await expect(title(page, 'Writing a good brief')).toBeVisible()
  await expect(page.getByRole('region', { name: /^Versions of/ })).toHaveCount(0)
})

test.describe('all versions', () => {
  const all = (page: Page) => page.getByRole('region', { name: 'Versions of How claims work' })
  const version = (page: Page, name: string) => page.getByRole('listbox', { name: 'Versions' }).getByRole('option', { name })

  test('an older one stands beside the page as it is now, each with its own words, and who wrote them', async ({ page }) => {
    await open(page, { page: '1', about: '' })
    await button(page, 'See all').press('Enter')
    await expect(all(page)).toBeFocused()
    await expect(version(page, 'You checked it')).toHaveAttribute('aria-selected', 'true')
    await expect(all(page).locator('.docs-stretch del')).toHaveText([/has to wait$/])
    await expect(all(page).locator('.docs-stretch mark')).toHaveText([/is told who has it$/, /Its files still change$/, /It doesn’t end yet$/, /What happens while the Mac sleeps$/])
    await expect(all(page).getByText('agent-d wrote this')).toHaveCount(3)
    await expect(button(page, 'New issue')).toHaveClass(/button-secondary/)
    // What belongs together stands at the same height.
    for (const what of ['When it ends', 'Still to decide']) {
      const [left, right] = await all(page).getByRole('heading', { name: what }).all()
      expect(Math.abs(((await left?.boundingBox())?.y ?? 0) - ((await right?.boundingBox())?.y ?? 99))).toBeLessThan(1)
    }
  })

  test('is put back with one press, and the page is there again with the focus on its name', async ({ page }) => {
    await open(page, { page: '1', versions: '' })
    await version(page, 'agent-a changed 1 place').click()
    await meanwhile(page, 'holds')
    await button(page, 'Restore this version').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
    await expect(sent(page)).toHaveText(['{"put_back":{"page":1,"version":6}}'])
    await expect(page.locator('.toast')).toContainText('Earlier content is still available in Versions.')
  })

  test('a no says why, and the way back leads to the page', async ({ page }) => {
    await open(page, { page: '1', versions: '', fails: '' })
    await button(page, 'Restore this version').click()
    await expect(all(page).getByRole('alert')).toContainText('No version was restored.')
    await version(page, 'agent-d changed 3 places').click()
    await expect(button(page, 'Restore this version')).toHaveCount(0)
    await expect(all(page)).toContainText('This is the current page.')
    await button(page, 'How claims work').press('Enter')
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
  })

  test('in the smallest window the list is a menu at the older one', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await openGallery(page, { only: 'docs', page: '1', versions: '' })
    await expect(page.getByRole('listbox', { name: 'Versions' })).toBeHidden()
    await all(page).getByRole('button', { name: /^Choose a version/ }).click()
    await page.getByRole('menuitemradio', { name: 'You created this page' }).click()
    await expect(all(page).locator('.docs-versions-head')).toContainText('You created this page')
    await all(page).getByRole('button', { name: /^Choose a version/ }).press('Enter')
    await page.getByRole('menuitem', { name: 'Back to How claims work' }).click()
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
  })
})

test.describe('the trash', () => {
  test('the question says what goes along, and the next page is looked at then', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Move to Trash…')
    const ask = page.getByRole('dialog', { name: 'Move this page to Trash?, How claims work' })
    await expect(ask).toContainText('2 pages inside it go along.')
    await ask.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(title(page, 'Writing a good brief')).toBeVisible()
    await expect(pagesOf(page)).toHaveCount(3)
    await expect(sent(page)).toHaveText(['{"trash":{"page":1}}'])
    await expect.poll(() => hasFocus(page)).toBe('4')
    await expect(page.locator('.toast')).toContainText('“How claims work” is in Trash')
  })

  for (const [what, id, moves, says, next] of [
    ['a page of one’s own in it', '1', 'own-inside', '3 pages inside it go along.', 'Writing a good brief'],
    ['a page that others see in one’s own', 'private', 'sixth-inside-own', '1 page inside it goes along.', 'How another tracker sends issues'],
  ] as const) {
    test(`${what} goes along, the question says so, and it isn’t the next page`, async ({ page }) => {
      await open(page, { page: id })
      // The list is that with a page of one's own.
      if (id === '1') await open(page, { page: 'private' }).then(() => line(page, 'How claims work').click())
      await meanwhile(page, moves)
      await more(page, 'Move to Trash…')
      const ask = page.getByRole('dialog', { name: /^Move this page to Trash/ })
      await expect(ask).toContainText(says)
      await ask.getByRole('button', { name: 'Move to Trash' }).click()
      await expect(title(page, next)).toBeVisible()
    })
  }

  test('its answer takes nobody away from the page that they went to meanwhile', async ({ page }) => {
    await open(page, { page: '3' })
    await meanwhile(page, 'holds')
    await more(page, 'Move to Trash…')
    await page.getByRole('dialog').getByRole('button', { name: 'Move to Trash' }).click()
    await page.keyboard.press('Escape')
    await line(page, 'How claims work').click()
    await expect(title(page, 'How claims work')).toBeVisible()
    await meanwhile(page, 'answers')
    await expect(pagesOf(page)).toHaveCount(5)
    await expect(title(page, 'How claims work')).toBeVisible()
  })

  test('in the smallest window the name of the next page has the focus then', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, { page: '1' })
    await more(page, 'Move to Trash…')
    await page.getByRole('dialog').getByRole('button', { name: 'Move to Trash' }).click()
    await expect(title(page, 'Writing a good brief').getByRole('button')).toBeFocused()
    await meanwhile(page, 'open-goes')
    await expect(title(page, 'This page is no longer available')).toBeVisible()
  })

  test('after the last page there is none, as at the beginning', async ({ page }) => {
    await open(page, { page: '1', rows: '1' })
    await more(page, 'Move to Trash…')
    await page.getByRole('dialog').getByRole('button', { name: 'Move to Trash' }).click()
    await expect(title(page, 'No pages yet')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN')
  })

  test('a no keeps the question open and says why, and keeping it gives the focus back', async ({ page }) => {
    await open(page, { page: '3', fails: '' })
    await more(page, 'Move to Trash…')
    const ask = page.getByRole('dialog', { name: /^Move this page to Trash/ })
    await expect(ask).not.toContainText('go along')
    await ask.getByRole('button', { name: 'Move to Trash' }).click()
    await expect(ask.getByRole('alert')).toContainText('Nothing moved to Trash.')
    await ask.getByRole('button', { name: 'Keep it' }).click()
    await expect(ask).toHaveCount(0)
    await expect(button(page, 'More about this page')).toBeFocused()
    await expect(title(page, 'What counts as quiet')).toBeVisible()
  })
})

test('while Nonlinear doesn’t answer, nothing can be changed, and all can be read', async ({ page }) => {
  await open(page, { page: 'changed', off: '' })
  // They can be reached, and say why.
  await enter(page, 'Undo')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await enter(page, 'New page')
  await enter(page, 'How claims work')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(sent(page)).toHaveCount(0)
  await button(page, 'Hide changes').click()
  await expect(button(page, 'Show changes')).toBeVisible()
  await line(page, 'When a claim ends').click()
  await expect(title(page, 'When a claim ends')).toBeVisible()
})

test('in the smallest window either the list or the page shows, and the focus goes along', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page)
  await expect(title(page, 'How claims work')).toBeHidden()
  await line(page, 'When a claim ends').focus()
  await page.keyboard.press('Enter')
  await expect(title(page, 'When a claim ends')).toBeVisible()
  await expect(tree(page)).toBeHidden()
  await expect(title(page, 'When a claim ends').getByRole('button')).toBeFocused()
  await button(page, 'No page in the address').click()
  await expect(tree(page)).toBeVisible()
})

test('in the smallest window a button beside the name shows the list, and the page that was open is marked in it', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, { page: '4' })
  await enter(page, 'Show the list of pages')
  await expect(line(page, 'Writing a good brief, needs a fresh look')).toBeFocused()
  await expect(tree(page).locator('[aria-current]')).toHaveText(/Writing a good brief/)
  // Also the page that is open already.
  await page.keyboard.press('Enter')
  await expect(title(page, 'Writing a good brief').getByRole('button')).toBeFocused()
  await button(page, 'No page in the address').click()
  await expect(tree(page).locator('[aria-current]')).toHaveText(/Writing a good brief/)
  await line(page, 'How claims work').click()
  await expect(title(page, 'How claims work')).toBeVisible()
})

test('in the smallest window “New page” from the list opens the new page and focuses its name', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, { page: '4' })
  await enter(page, 'Show the list of pages')
  await expect(tree(page)).toBeVisible()
  await enter(page, 'New page')
  await expect(tree(page)).toBeHidden()
  await expect(page.getByRole('textbox', { name: 'Page name' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Page name' })).toBeFocused()
})

test('in the smallest window opening a page by its address leaves the list', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, { page: '4' })
  await enter(page, 'Show the list of pages')
  await expect(tree(page)).toBeVisible()
  await button(page, 'No page in the address').click()
  await expect(tree(page)).toBeVisible()
  // Going back to the page that was open before, by its address.
  await page.evaluate(() => { window.location.hash = '#page-4' })
  await expect(tree(page)).toBeHidden()
  await expect(title(page, 'Writing a good brief')).toBeVisible()
  // And opening another page by its address directly from the list.
  await enter(page, 'Show the list of pages')
  await expect(tree(page)).toBeVisible()
  await page.evaluate(() => { window.location.hash = '#page-1' })
  await expect(tree(page)).toBeHidden()
  await expect(title(page, 'How claims work')).toBeVisible()
  await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
})

test('a page that takes a moment has the focus once it is there, in the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, { later: '' })
  await line(page, 'When a claim ends').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Opening the page…')).toBeVisible()
  await meanwhile(page, 'arrives')
  await expect(title(page, 'When a claim ends').getByRole('button')).toBeFocused()
})

test('a page that is opened by its address takes no focus by itself', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, { page: '1', only: 'docs' })
  await expect(title(page, 'How claims work')).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
})

test.describe('Docs, all projects together', () => {
  const rows = (page: Page) => page.getByRole('table').getByRole('row')

  test('the test page opens a page in its own project, and the same one once more', async ({ page }) => {
    await open(page, { home: '' })
    for (const time of ['first', 'second']) {
      await rows(page).filter({ hasText: 'Working without internet' }).getByRole('link').click()
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Phone app')
      await expect(title(page, 'Working without internet'), time).toBeVisible()
      await expect(line(page, 'Working without internet')).toBeVisible()
      await button(page, 'Docs').click()
      await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Phone app')
    }
  })

  test('shows each project with its first pages, and every page with whose it is and how far it can be trusted', async ({ page }) => {
    await open(page, { home: '' })
    await expect(page.getByRole('heading', { level: 1, name: 'Docs' })).toBeVisible()
    const card = (name: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name, exact: true }) })
    await expect(card('Claims and status').getByRole('link')).toHaveText(['Claims and status', 'How claims work', 'When a claim ends'])
    await expect(card('Look and feel').getByRole('link', { name: 'Which blue is ours' })).toHaveAttribute('href', '#page-9')
    await expect(rows(page)).toHaveCount(15)
    await expect(rows(page).nth(1)).toContainText('Page with 2 inside')
    await expect(rows(page).nth(1)).toContainText('Until ')
    await expect(rows(page).nth(1).getByRole('link')).toHaveAttribute('href', '#page-1')
    await page.getByRole('radio', { name: 'Files' }).click()
    await expect(rows(page).nth(2)).toContainText('File on TST-9, 3 versions')
  })

  test('shows yours, and what needs a check', async ({ page }) => {
    await open(page, { home: '' })
    await page.getByRole('radio', { name: 'Needs a check 2' }).click()
    await expect(rows(page)).toHaveCount(3)
    await expect(rows(page).nth(1)).toContainText('Needs a fresh look')
    await expect(rows(page).nth(2)).toContainText('Changed since then')
    await page.getByRole('radio', { name: 'Yours' }).click()
    await expect(rows(page)).toHaveCount(5)
  })

  test('many pages come in parts', async ({ page }) => {
    await open(page, { home: '', rows: '5000' })
    await expect(rows(page)).toHaveCount(101)
    await button(page, 'Show 100 more').click()
    await expect(rows(page)).toHaveCount(201)
  })

  test('when the button for more goes with the last of them, the first new line has the focus', async ({ page }) => {
    await open(page, { home: '', rows: '150' })
    await enter(page, 'Show 50 more')
    await expect(rows(page)).toHaveCount(151)
    await expect(rows(page).nth(101)).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(rows(page).nth(101).getByRole('link')).toBeFocused()
  })
})

test('no press of these tests was held back but the ones that are meant to be', async ({ page }) => {
  const said = await open(page, { page: 'changed' })
  await button(page, 'Hide changes').click()
  expect(heldIn(said)).toEqual([])
})

// A page is shown in another size than a comment, its lines are broken with more care, and the
// marks add pieces of their own. So what was measured for comments has to be measured here again.
for (const as of ['page', 'changed']) {
  test(`no text holds the window up as the text of a page, ${as === 'page' ? 'as it is' : 'with marks in it'}`, { tag: '@clock' }, async ({ page }) => {
    test.slow()
    const show = async (on: Page, text: string, width: number) => {
      return await on.evaluate(
        async ([one, wide]) => {
          const event = (detail: string[]) => window.dispatchEvent(new CustomEvent('gallery-texts', { detail }))
          const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
          const main = document.querySelector('main')
          if (main) main.style.width = `${String(wide)}px`
          event([])
          await picture()
          const began = performance.now()
          event([one])
          await picture()
          return Math.round(performance.now() - began)
        },
        [text, width] as const,
      )
    }
    const look = { only: 'texts', as }
    await openGallery(page, look)
    /** Lines of about this many letters: what a page has, and what the marks go by. */
    const inLines = (text: string, size: number) => text.replace(new RegExp(`(.{${String(size)}}\\S*)\\s`, 'gsu'), '$1\n\n')
    const texts: Record<string, string> = {
      ...letters(12),
      ...Object.fromEntries(Object.entries(letters(40)).map(([name, text]) => [`${name}, in lines`, inLines(text, 300)])),
      'a list of 3,990 lines': '- a word\n'.repeat(3_990),
      'a table of 1,600 rows': `| a | b | c |\n|---|---|---|\n${'| some words | and more | of them |\n'.repeat(1_600)}`,
      'one paragraph': words(['some', 'words', 'that', 'people', 'write'], 5, 49_000),
      'ordinary paragraphs': `${'Some more words about what happened, and why. '.repeat(8)}\n\n`.repeat(130),
    }
    let slowest = { name: '', took: 0 }
    for (const width of [624, 368]) {
      for (const [name, text] of Object.entries(texts)) {
        let took = await show(page, text, width)
        let most = MOST
        // Something else on a busy computer can come in between once. And one that is slower as a
        // whole is measured by itself: the same text as a comment, right then. Both in a new
        // context, because here the browser knows the letters by now.
        if (took >= MOST) {
          const anew = async (how: Record<string, string>) => {
            const context = await page.context().browser()?.newContext(devices['Desktop Safari'])
            if (!context) return took
            try {
              const other = await context.newPage()
              await openGallery(other, how)
              return await show(other, text, width)
            } finally {
              await context.close()
            }
          }
          most = Math.max(MOST, 2.5 * (await anew({ only: 'texts' })))
          took = await anew(look)
        }
        if (took > slowest.took) slowest = { name: `${name}, ${String(width)} wide`, took }
        expect(took, `${name}, ${String(width)} wide`).toBeLessThan(most)
      }
    }
    test.info().annotations.push({ type: 'slowest', description: JSON.stringify(slowest) })
  })
}
