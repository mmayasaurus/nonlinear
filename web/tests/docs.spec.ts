import { devices, expect, test, type Page } from '@playwright/test'
import { enter, expectNoBarriers, heldIn, MOST, openGallery, openStill, palettes, press, pointAt, twice, until } from './gallery.ts'
import { letters, words } from './texts.ts'
import { expectBigEnough, expectNothingCutOff, looks } from './well-made.ts'

// The pages of a project, and "Docs": all projects together. Made-up ones in the gallery.

const open = (page: Page, look: Record<string, string> = {}) => openDocs(page, openGallery, look)
/** The same with a clock that stands still. */
const still = (page: Page, look: Record<string, string> = {}) => openDocs(page, openStill, look)
async function openDocs<T>(page: Page, how: (page: Page, look: Record<string, string>) => Promise<T>, look: Record<string, string>) {
  const said = await how(page, { only: 'docs', ...look })
  await expect(look['empty'] === undefined && look['home'] === undefined && page.viewportSize()?.width !== 960 ? tree(page).getByRole('row').first() : page.getByRole('heading', { level: 1 })).toBeVisible()
  return said
}
const tree = (page: Page) => page.getByRole('treegrid', { name: 'Pages' })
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

const states: Record<string, string>[] = [{ page: '1' }, { page: 'changed', about: '' }, { empty: '' }, { home: '' }]
for (const { theme, mode } of palettes) {
  // The usual theme with every state, and the one with the most colors in all the others.
  test(`${theme}, ${mode}: the pages can be read, and have nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const state of theme === palettes[0]?.theme ? states : states.slice(1, 2)) {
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
        only: 'docs', mode: look.colorScheme, ...('theme' in look && { theme: look.theme }), ...('font' in look && { font: look.font }), ...state,
      })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expectNothingCutOff(page, `${name}, ${JSON.stringify(state)}`)
      expect(await expectBigEnough(page)).toBeGreaterThan(4)
    }
  })
}

test.describe('the list', () => {
  test('the pages lie in each other, the open one says so, and arrows and Enter open another one', async ({ page }) => {
    await open(page, { page: '1' })
    await expect(tree(page).getByRole('row')).toHaveCount(6)
    await expect(line(page, 'When a claim ends')).toHaveAttribute('aria-level', '2')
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

  test('the arrow to the left goes to the page above, hides none, and no page says that it can be folded', async ({ page }) => {
    await open(page, { page: '1' })
    await line(page, 'What counts as quiet').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(line(page, 'How claims work')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await expect(line(page, 'How claims work')).toBeFocused()
    await expect(tree(page).getByRole('row')).toHaveCount(6)
    await expect(tree(page).locator('[aria-expanded]')).toHaveCount(0)
    // The same from a page that has others in it and lies in one itself.
    await meanwhile(page, 'deeper')
    await line(page, 'When a claim ends').focus()
    await page.keyboard.press('ArrowLeft')
    await expect(line(page, 'How claims work')).toBeFocused()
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
    await expect(it).toHaveAttribute('aria-level', '2')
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
    const name = page.getByRole('textbox', { name: 'Name of this page' })
    await expect(name).toBeFocused()
    await page.keyboard.type('What we decided')
    await page.keyboard.press('Enter')
    await page.clock.runFor(2_000)
    await expect(title(page, 'What we decided')).toBeVisible()
    await expect(title(page, 'What we decided').getByRole('button')).toBeFocused()
    await expect(line(page, 'What we decided')).toBeVisible()
  })

  test('opens its name only once, and not each time that somebody comes back', async ({ page }) => {
    await open(page, { page: '1' })
    await button(page, 'New page').click()
    await expect(page.getByRole('textbox', { name: 'Name of this page' })).toBeFocused()
    await page.keyboard.type('What we decided')
    await page.keyboard.press('Enter')
    await line(page, 'When a claim ends').click()
    await expect(title(page, 'When a claim ends')).toBeVisible()
    await line(page, 'What we decided').click()
    await expect(title(page, 'What we decided')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Name of this page' })).toHaveCount(0)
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
    await expect(page.getByRole('alert')).toContainText('There is no new page.')
    await expect(page.getByRole('alert')).toContainText('Try again in a moment.')
    await expect(tree(page).getByRole('row')).toHaveCount(6)
    await expect(button(page, 'New page')).toBeFocused()
  })

  test('is the one thing to do while there is none', async ({ page }) => {
    await open(page, { empty: '' })
    await expect(title(page, 'No pages yet')).toBeVisible()
    await expect(button(page, 'New issue')).toHaveClass(/button-secondary/)
    await button(page, 'New page').click()
    await expect(page.getByRole('textbox', { name: 'Name of this page' })).toBeFocused()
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
  const name = (page: Page) => page.getByRole('textbox', { name: 'Name of this page' })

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
    await expect(page.getByText('A page needs a name.')).toBeVisible()
    await button(page, 'Take the old one back').click()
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
    await expect(page.getByText('A page needs a name.')).toBeVisible()
    // Whoever only looks at the page isn't taken into the field.
    await expect(name(page)).not.toBeFocused()
    await expect(button(page, 'Save it')).toHaveCount(0)
    await expect(sent(page)).toHaveCount(0)
    await button(page, 'Take the old one back').click()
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
    await button(page, 'Save it').click()
    await expect(line(page, 'Another name')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('what an agent changed', () => {
  test('is marked where it stands, word by word, with a number beside each place', async ({ page }) => {
    await open(page, { page: 'changed' })
    const text = page.getByRole('group', { name: 'How claims work, the text with the marks' })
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
    await button(page, 'Hide the marks').click()
    await expect(page.locator('.docs-page mark, .docs-page del')).toHaveCount(0)
    await expect(button(page, 'Show the marks')).toBeFocused()
    await meanwhile(page, 'changes-again')
    await expect(page.locator('.docs-strip')).toContainText('agent-c changed 1 place')
    await expect(page.locator('.docs-page mark')).toHaveCount(0)
    await button(page, 'Show the marks').click()
    await expect(page.locator('.page-place')).toHaveText(['1'])
  })

  test('is taken back with one press, however often it is pressed, and the focus goes to the name', async ({ page }) => {
    await open(page, { page: 'changed' })
    await meanwhile(page, 'holds')
    await button(page, 'Take them back').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Take them back')).toBeFocused()
    await meanwhile(page, 'answers')
    await expect(page.locator('.docs-strip')).toHaveCount(0)
    await expect(sent(page)).toHaveText(['{"take_back":{"page":1,"version":9}}'])
    await expect(page.getByRole('group', { name: 'How claims work, the text' })).toContainText('Anyone after that has to wait.')
    await expect(title(page, 'How claims work').getByRole('button')).toBeFocused()
    await expect(page.locator('.toast')).toContainText('What agent-d changed was taken back')
  })

  test('a no leaves all as it is, says why, and it can be pressed again', async ({ page }) => {
    await open(page, { page: 'changed', fails: '' })
    await button(page, 'Take them back').click()
    await expect(page.getByRole('alert')).toContainText('Nothing was taken back.')
    await expect(page.locator('.page-place')).toHaveCount(3)
    await meanwhile(page, 'works')
    await page.mouse.move(5, 5)
    await button(page, 'Take them back').click()
    await expect(page.locator('.docs-strip')).toHaveCount(0)
  })

  test('a change that comes while the first is being taken back stays', async ({ page }) => {
    await open(page, { page: 'changed' })
    await meanwhile(page, 'holds')
    await button(page, 'Take them back').click()
    await meanwhile(page, 'changes-again')
    await meanwhile(page, 'answers')
    await expect(page.locator('.docs-strip')).toContainText('agent-c changed 1 place')
    await expect(button(page, 'Take it back')).toBeEnabled()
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
    await button(page, 'Take them back').click()
    await expect(page.locator('.toast')).toContainText('What agent-d changed was taken back')
    await expect(page.locator('.toast')).toContainText('1 place stayed, because somebody has written there since.')
    await expect(page.getByRole('group', { name: 'How claims work, the text' })).toContainText('Anyone after that hears who has it.')
  })

  test('the owner’s words aren’t saved yet: the message says that they still have it, and they write nothing over', async ({ page }) => {
    await open(page, { page: 'changed' })
    await more(page, 'Show as text')
    await asText(page).fill(`${await asText(page).inputValue()}My own line.`)
    await meanwhile(page, 'fails')
    await button(page, 'New page').focus()
    await expect(page.getByRole('alert')).toContainText('What you wrote isn’t saved yet.')
    await meanwhile(page, 'works')
    await button(page, 'Take them back').click()
    await expect(page.locator('.toast')).toContainText('The words that you haven’t saved yet still have it in them.')
    await button(page, 'Save it').click()
    await expect(page.getByRole('alert')).toContainText('Somebody else changed this page since you began')
    await expect(asText(page)).toHaveValue(/My own line\.$/)
  })

  test('words that aren’t saved yet stay in sight, whatever somebody else changes', async ({ page }) => {
    await open(page, { page: '1', fails: '' })
    await more(page, 'Show as text')
    await asText(page).fill('Only my words')
    await button(page, 'New page').focus()
    await expect(page.getByRole('alert')).toContainText('What you wrote isn’t saved yet.')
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
        await page.keyboard.press('Enter')
      }
      await page.keyboard.type('Now ')
      await expect(asText(page)).toBeFocused()
      await expect(asText(page)).toHaveValue(/^Now A claim means/)
      await page.keyboard.type('and here. ')
      await expect(asText(page)).toHaveValue(/^Now and here\. A claim means/)
    })
  }

  test('what an agent writes meanwhile takes no letter away, and it is said', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Show as text')
    await asText(page).fill('Half a sent')
    await meanwhile(page, 'changes')
    await expect(page.locator('.docs-strip')).toContainText('agent-d changed 3 places')
    // In words of one's own that nobody else has yet, no place can be marked.
    await expect(button(page, 'Show the marks')).toHaveCount(0)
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
    await expect(page.getByRole('alert')).toContainText('What you wrote isn’t saved yet.')
    await expect(sent(page)).toHaveCount(0)
    await meanwhile(page, 'back')
    await button(page, 'Save it').click()
    await expect(sent(page)).toHaveText(['{"page":1,"text":"Written in the train"}'])
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('if the page goes meanwhile, the words can still be had', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Show as text')
    await asText(page).fill('Words that nobody else has')
    await meanwhile(page, 'open-goes')
    await expect(title(page, 'This page isn’t there any more')).toBeVisible()
    await expect(page.getByRole('region', { name: 'You were writing' })).toContainText('Words that nobody else has')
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
    await expect(about.getByRole('heading')).toHaveText(['Here now', 'Pages that link here', 'Earlier versions'])
    await expect(about).toContainText('What agent-c wrote wasn’t taken')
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

test.describe('the trash', () => {
  test('the question says what goes along, and the next page is looked at then', async ({ page }) => {
    await open(page, { page: '1' })
    await more(page, 'Put it in the trash…')
    const ask = page.getByRole('dialog', { name: 'Put this page in the trash?, How claims work' })
    await expect(ask).toContainText('2 pages inside it go along.')
    await ask.getByRole('button', { name: 'Put in the trash' }).click()
    await expect(title(page, 'Writing a good brief')).toBeVisible()
    await expect(tree(page).getByRole('row')).toHaveCount(3)
    await expect(sent(page)).toHaveText(['{"trash":{"page":1}}'])
    await expect.poll(() => hasFocus(page)).toBe('4')
    await expect(page.locator('.toast')).toContainText('“How claims work” is in the trash')
  })

  test('its answer takes nobody away from the page that they went to meanwhile', async ({ page }) => {
    await open(page, { page: '3' })
    await meanwhile(page, 'holds')
    await more(page, 'Put it in the trash…')
    await page.getByRole('dialog').getByRole('button', { name: 'Put in the trash' }).click()
    await page.keyboard.press('Escape')
    await line(page, 'How claims work').click()
    await expect(title(page, 'How claims work')).toBeVisible()
    await meanwhile(page, 'answers')
    await expect(tree(page).getByRole('row')).toHaveCount(5)
    await expect(title(page, 'How claims work')).toBeVisible()
  })

  test('in the smallest window the name of the next page has the focus then', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, { page: '1' })
    await more(page, 'Put it in the trash…')
    await page.getByRole('dialog').getByRole('button', { name: 'Put in the trash' }).click()
    await expect(title(page, 'Writing a good brief').getByRole('button')).toBeFocused()
    await meanwhile(page, 'open-goes')
    await expect(title(page, 'This page isn’t there any more')).toBeVisible()
  })

  test('after the last page there is none, as at the beginning', async ({ page }) => {
    await open(page, { page: '1', rows: '1' })
    await more(page, 'Put it in the trash…')
    await page.getByRole('dialog').getByRole('button', { name: 'Put in the trash' }).click()
    await expect(title(page, 'No pages yet')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('MAIN')
  })

  test('a no keeps the question open and says why, and keeping it gives the focus back', async ({ page }) => {
    await open(page, { page: '3', fails: '' })
    await more(page, 'Put it in the trash…')
    const ask = page.getByRole('dialog', { name: /^Put this page in the trash/ })
    await expect(ask).not.toContainText('go along')
    await ask.getByRole('button', { name: 'Put in the trash' }).click()
    await expect(ask.getByRole('alert')).toContainText('Nothing was put in the trash.')
    await ask.getByRole('button', { name: 'Keep it' }).click()
    await expect(ask).toHaveCount(0)
    await expect(button(page, 'More about this page')).toBeFocused()
    await expect(title(page, 'What counts as quiet')).toBeVisible()
  })
})

test('while Nonlinear doesn’t answer, nothing can be changed, and all can be read', async ({ page }) => {
  await open(page, { page: 'changed', off: '' })
  // They can be reached, and say why.
  await enter(page, 'Take them back')
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
  await enter(page, 'New page')
  await enter(page, 'How claims work')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(sent(page)).toHaveCount(0)
  await button(page, 'Hide the marks').click()
  await expect(button(page, 'Show the marks')).toBeVisible()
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

  test('shows each project with its first pages, and every page with whose it is and how far it can be trusted', async ({ page }) => {
    await open(page, { home: '' })
    await expect(page.getByRole('heading', { level: 1, name: 'Docs' })).toBeVisible()
    await expect(page.getByRole('link', { name: /^Claims and status/ })).toContainText('How claims workWriting a good brief')
    await expect(rows(page)).toHaveCount(12)
    await expect(rows(page).nth(1)).toContainText('Page with 2 inside')
    await expect(rows(page).nth(1)).toContainText('Until ')
    await expect(rows(page).nth(1).getByRole('link')).toHaveAttribute('href', '#page-1')
  })

  test('shows yours, and what needs a check', async ({ page }) => {
    await open(page, { home: '' })
    await page.getByRole('radio', { name: 'Needs a check 2' }).click()
    await expect(rows(page)).toHaveCount(3)
    await expect(rows(page).nth(1)).toContainText('Needs a fresh look')
    await expect(rows(page).nth(2)).toContainText('Changed since then')
    await page.getByRole('radio', { name: 'Yours' }).click()
    await expect(rows(page)).toHaveCount(4)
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
  await button(page, 'Hide the marks').click()
  expect(heldIn(said)).toEqual([])
})

// A page is shown in another size than a comment, its lines are broken with more care, and the
// marks add pieces of their own. So what was measured for comments has to be measured here again.
for (const as of ['page', 'changed']) {
  test(`no text holds the window up as the text of a page, ${as === 'page' ? 'as it is' : 'with marks in it'}`, async ({ page }) => {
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
