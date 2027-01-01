import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { enter, expectNoBarriers, MOST, openGallery, openStill, twoPalettes, undoToast, until } from './gallery.ts'
import { toEndOfLine } from './keys.ts'
import { expectBigEnough, expectNothingCutOff, looks } from './well-made.ts'

// A folder of the Mac in Docs, with its files. A made-up one in the gallery.

const open = (page: Page, look: Record<string, string> = {}) => openGallery(page, { only: 'folders', ...look })
/** The same with a clock that stands still. */
const still = (page: Page, look: Record<string, string> = {}) => openStill(page, { only: 'folders', ...look })
const IDEAS = 'Work/Ideas for the phone.md'
const CODE = 'Work/count-words.js'
const COSTS = 'Work/costs.csv'
const KEYS = 'Work/keys.env'

const tree = (page: Page) => page.getByRole('treegrid', { name: 'Notes', exact: true })
const line = (page: Page, name: string) => tree(page).getByRole('row', { name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
const where = (page: Page) => page.getByRole('heading', { level: 1 })
const save = process.platform === 'darwin' ? 'Meta+s' : 'Control+s'

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
})

const states: Record<string, string>[] = [
  { add: '' }, { open: 'Work' }, { open: KEYS }, { open: IDEAS }, { open: CODE }, { changes: '' }, { open: COSTS }, { open: IDEAS, out: '' }, { away: '' },
  { open: 'Recipes', fails: '' }, { open: KEYS, agents: '' },
]
for (const { theme, mode } of twoPalettes) {
  test(`${theme}, ${mode}: the folders can be read, and have nothing to complain about`, async ({ page }) => {
    test.slow()
    for (const state of states) {
      const said = await open(page, { theme, mode, ...state })
      await expect(where(page)).toBeVisible()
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
      await open(page, { mode: look.colorScheme, theme: look.theme, ...('font' in look && { font: look.font }), ...state })
      await expect(where(page)).toBeVisible()
      await expectNothingCutOff(page, `${name}, ${JSON.stringify(state)}`)
      expect(await expectBigEnough(page)).toBeGreaterThan(4)
    }
  })
}

test.describe('adding a folder', () => {
  const answer = (page: Page, name: string) => page.getByRole('radio', { name: new RegExp(`^${name}`) })

  test('agents start with no access and files stay read-only', async ({ page }) => {
    await open(page, { add: '' })
    await expect(answer(page, 'No')).toBeChecked()
    await expect(answer(page, 'Only look')).toBeChecked()
    await expect(answer(page, 'Read and write')).not.toBeChecked()
    await expect(answer(page, 'Agents can read and write')).toBeDisabled()
    await meanwhile(page, 'holds')
    await button(page, 'Add this folder').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(sent(page)).toHaveText(['{"add_folder":{"write":false,"agents":"no","agents_see_keys":false,"project":null,"hidden":false}}'])
  })

  test('sharing a folder never shares password files', async ({ page }) => {
    await open(page, { add: '' })
    await answer(page, 'Read and write').press('Space')
    await answer(page, 'Agents can read and write').press('Space')
    await expect(answer(page, 'Agents can read and write')).toBeChecked()
    await answer(page, 'Only look').press('Space')
    await expect(answer(page, 'Agents can read Agents')).toBeChecked()
    await expect(page.getByRole('switch', { name: 'Include files that may contain passwords' })).toHaveCount(0)
    await button(page, 'Add this folder').click()
    await expect(sent(page)).toHaveText(['{"add_folder":{"write":false,"agents":"read","agents_see_keys":false,"project":null,"hidden":false}}'])
  })

  test('what most people never need is folded', async ({ page }) => {
    await open(page, { add: '' })
    await expect(page.getByRole('switch', { name: 'Show hidden files' })).toBeHidden()
    await page.getByRole('button', { name: /^More options/ }).press('Enter')
    await page.getByRole('switch', { name: 'Show hidden files' }).press('Space')
    await page.getByRole('button', { name: /Project$/ }).click()
    await page.getByRole('option', { name: 'Phone app' }).click()
    await button(page, 'Add this folder').click()
    await expect(sent(page)).toHaveText([/"project":2,"hidden":true/])
  })

  test('another folder begins with “no” again', async ({ page }) => {
    await open(page, { add: '' })
    await answer(page, 'Agents can read Agents').press('Space')
    await button(page, 'Choose another…').press('Enter')
    await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible()
    await expect(answer(page, 'No')).toBeChecked()
    await expect(button(page, 'Choose another…')).toBeFocused()
    await page.getByRole('radio', { name: 'Agents can read Agents send what they read to their AI provider.', exact: true }).press('Space')
    await button(page, 'Add this folder').click()
    await expect(sent(page).last()).toHaveText('{"add_folder":{"write":false,"agents":"read","agents_see_keys":false,"project":null,"hidden":false}}')
  })

  test('a no keeps the answers, and says why', async ({ page }) => {
    await open(page, { add: '', fails: '' })
    await answer(page, 'Agents can read Agents').press('Space')
    await button(page, 'Add this folder').click()
    await expect(page.getByRole('alert')).toContainText('Couldn’t save the folder settings.')
    await expect(answer(page, 'Agents can read Agents')).toBeChecked()
  })
})

test.describe('looking through a folder', () => {
  test('it opens folder by folder with the arrows, and Enter opens what the line stands for', async ({ page }) => {
    await open(page)
    await expect(tree(page).getByRole('row')).toHaveCount(5)
    await line(page, 'Daily').focus()
    await page.keyboard.press('ArrowRight')
    // Nobody had looked into it yet.
    await expect(sent(page)).toHaveText(['{"folder":{"id":1,"path":"Daily"}}'])
    await expect(line(page, 'Monday')).toHaveAttribute('aria-level', '2')
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'Monday')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(line(page, 'Daily')).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await expect(line(page, 'Monday')).toHaveCount(0)
    await expect(line(page, 'Daily')).toHaveAttribute('aria-expanded', 'false')
    await line(page, 'Work').click()
    await expect(where(page)).toHaveText('Work')
    await expect(line(page, 'Work')).toHaveAttribute('aria-current', 'page')
  })

  for (const [by, look, does] of [
    ['with Enter in the list', {}, (page: Page) => line(page, 'Recipes').press('Enter')],
    ['by its address', { open: 'Recipes' }, () => Promise.resolve()],
  ] as const) {
    test(`a folder that nobody has unfolded yet is looked into when it is opened ${by}`, async ({ page }) => {
      await open(page, look)
      await does(page)
      await expect(where(page)).toHaveText('Recipes')
      await expect(page.getByRole('main').getByRole('table')).toContainText('Bread')
      await expect(sent(page)).toHaveText(['{"folder":{"id":1,"path":"Recipes"}}'])
    })
  }

  test('a folder whose name has a line break is looked into by its whole path', async ({ page }) => {
    await open(page, { broken: '', open: 'Work\nOld' })
    await expect(page.getByRole('main').getByRole('table')).toContainText('Inside')
    await expect(sent(page)).toHaveText(['{"folder":{"id":1,"path":"Work\\nOld"}}'])
  })

  test('a folder that wasn’t looked into while its disk was away is looked into once the disk is back', async ({ page }) => {
    await still(page, { fails: '' })
    await meanwhile(page, 'disk-goes')
    await page.evaluate(() => { window.location.hash = '#Recipes' })
    const column = page.locator('.folder-column')
    const away = column.locator('.docs-strip')
    await expect(away).toContainText('Can’t reach “Blue disk”.')
    await expect(sent(page)).toHaveText(['{"folder":{"id":1,"path":"Recipes"}}'])
    await page.clock.runFor(200)
    await meanwhile(page, 'works')
    await expect(away).toBeVisible()
    await meanwhile(page, 'disk-back')
    await expect(sent(page)).toHaveCount(2)
    await page.clock.runFor(200)
    await expect(column.getByRole('link', { name: 'Bread' })).toBeVisible()
    await expect(away).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('if Nonlinear doesn’t answer when the disk comes back, that waits until it does', async ({ page }) => {
    await still(page, { fails: '' })
    await meanwhile(page, 'disk-goes')
    await page.evaluate(() => { window.location.hash = '#Recipes' })
    const column = page.locator('.folder-column')
    const away = column.locator('.docs-strip')
    await expect(away).toContainText('Can’t reach “Blue disk”.')
    await expect(sent(page)).toHaveText(['{"folder":{"id":1,"path":"Recipes"}}'])
    await page.clock.runFor(200)
    await meanwhile(page, 'works')
    const before = await sent(page).count()
    await meanwhile(page, 'away')
    await meanwhile(page, 'disk-back')
    await page.clock.runFor(200)
    await expect(sent(page)).toHaveCount(before)
    await meanwhile(page, 'back')
    await expect(sent(page)).toHaveCount(2)
    await page.clock.runFor(200)
    await expect(column.getByRole('link', { name: 'Bread' })).toBeVisible()
    await expect(away).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('so it is if the no of the disk that was away comes only once the disk is back', async ({ page }) => {
    await open(page)
    await meanwhile(page, 'disk-goes')
    await meanwhile(page, 'holds')
    await page.evaluate(() => { window.location.hash = '#Recipes' })
    await expect(sent(page)).toHaveText(['{"folder":{"id":1,"path":"Recipes"}}'])
    await meanwhile(page, 'disk-back')
    // The answer is there, but nobody has given it yet.
    await expect.poll(async () => {
      await page.evaluate(() => {
        for (const does of ['fails', 'answers', 'works', 'holds']) window.dispatchEvent(new CustomEvent('gallery-do', { detail: does }))
      })
      return sent(page).count()
    }).toBe(2)
    await meanwhile(page, 'answers')
    await expect(page.locator('.folder-column').getByRole('link', { name: 'Bread' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(sent(page)).toHaveCount(2)
  })

  test('if it can’t be looked into, that is said with the way to try again, and the list folds it', async ({ page }) => {
    await open(page, { fails: '' })
    await line(page, 'Recipes').focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('region', { name: 'Notes' }).getByRole('alert')).toContainText('Couldn’t load “Recipes”.')
    await expect(line(page, 'Recipes')).toHaveAttribute('aria-expanded', 'false')
    await line(page, 'Recipes').press('Enter')
    await expect(page.locator('.folder-column').getByRole('alert')).toContainText('Couldn’t load this folder.')
    await meanwhile(page, 'works')
    await page.locator('.folder-column').getByRole('button', { name: 'Check again' }).press('Enter')
    await expect(page.getByRole('main').getByRole('table')).toContainText('Bread')
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('as long as the folder itself or a search has no answer, nobody says that there is nothing', async ({ page }) => {
    await open(page, { later: '', seeks: '', slow: '900' })
    await expect(page.getByRole('region', { name: 'Notes' })).toContainText('Looking…')
    await expect(page.getByText('This folder is empty.')).toHaveCount(0)
    await expect(line(page, 'Work')).toBeVisible()
    await page.getByRole('textbox', { name: 'Find by name' }).fill('colors')
    const found = page.getByRole('treegrid', { name: 'Found in Notes' })
    await expect(found).toContainText('Looking…')
    await expect(page.getByText('No matching names.')).toHaveCount(0)
    await meanwhile(page, 'finds')
    await expect(found.getByRole('row')).toHaveCount(1)
    await page.getByRole('textbox', { name: 'Find by name' }).fill('nothing like it')
    await expect(page.getByText('No matching names.')).toBeVisible()
  })

  test('signs that turn letters around are in no name that is shown', async ({ page }) => {
    await open(page, { turned: '', open: 'Work' })
    await expect(page.getByRole('main').getByRole('table').getByRole('link')).toHaveText('photognp.js')
    await line(page, 'Work').getByRole('button').click()
    await line(page, 'photognp.js').click()
    await expect(where(page)).toHaveText('photognp.js')
    // Neither for VoiceOver.
    expect(await page.getByRole('main').evaluate((one) => /[\u202a-\u202e\u2066-\u2069]/.test(one.textContent + [...one.querySelectorAll('[aria-label]')].map((its) => its.getAttribute('aria-label')).join()))).toBe(false)
    await expect(page.getByRole('textbox', { name: 'photognp.js, as text' })).toBeVisible()
  })

  test('the sign before a folder unfolds it and opens nothing', async ({ page }) => {
    await open(page)
    await line(page, 'Work').getByRole('button').click()
    await expect(line(page, 'Colors')).toBeVisible()
    await expect(where(page)).toHaveText('Notes')
  })

  test('says what each thing is, and only the name of what may hold passwords', async ({ page }) => {
    await open(page, { open: 'Work' })
    const rows = page.getByRole('table').getByRole('row')
    await expect(rows).toHaveCount(8)
    await expect(rows.nth(4)).toContainText('Table, 14 rows')
    await expect(rows.nth(7)).toContainText('May hold passwords')
    await expect(rows.nth(7).getByRole('link')).toHaveCount(0)
    await expect(page.locator('.folder-who')).toContainText('Nonlinear can write here. Agents don’t see this folder.')
    await rows.nth(7).getByRole('button').click()
    await expect(page.getByRole('region', { name: 'Show this file?' })).toBeVisible()
  })

  test('finds by name, wherever something lies, and leads there', async ({ page }) => {
    await open(page)
    await page.getByRole('textbox', { name: 'Find by name' }).fill('colors')
    const found = page.getByRole('treegrid', { name: 'Found in Notes' }).getByRole('row')
    await expect(found).toHaveCount(2)
    await expect(found.nth(1)).toContainText('Daily/Old')
    await found.nth(1).click()
    await expect(where(page)).toHaveText('Colors')
    await page.getByRole('textbox', { name: 'Find by name' }).fill('nothing like it')
    await expect(page.getByText('No matching names.')).toBeVisible()
    // Without words the folders are there again, unfolded down to what is open.
    await page.getByRole('textbox', { name: 'Find by name' }).fill('')
    await expect(tree(page).locator('[aria-current]')).toHaveText('Colors')
    await expect(line(page, 'Old')).toHaveAttribute('aria-level', '2')
  })

  test('a new note comes where one is, once, and its name has the focus', async ({ page }) => {
    await open(page, { open: IDEAS })
    await meanwhile(page, 'holds')
    await button(page, 'New note').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(page.getByRole('textbox', { name: 'Page name' })).toBeFocused()
    await expect(sent(page)).toHaveText(['{"new_note":{"folder":"Work","name":"New note"}}'])
  })

  test('where Nonlinear only looks, nothing can be written, and it says what to do', async ({ page }) => {
    await open(page, { open: IDEAS, look: '' })
    await enter(page, 'New note')
    await expect(page.getByRole('tooltip')).toHaveText('Allow Nonlinear to write to this folder in its settings first')
    await enter(page, 'Ideas for the phone')
    await expect(page.getByRole('textbox', { name: 'Page name' })).toHaveCount(0)
    await expect(page.locator('.docs-page-facts')).toContainText('Read only')
    await expect(sent(page)).toHaveCount(0)
  })

  test('in the smallest window either the list or what is open shows, and the way at the top leads back', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, { open: 'Work' })
    await expect(tree(page)).toBeHidden()
    await expect(page.getByRole('navigation', { name: 'Where you are' }).getByRole('link')).toHaveText(['Docs', 'Notes'])
    await button(page, 'The folder itself').click()
    await expect(tree(page)).toBeVisible()
  })
})

test.describe('a note', () => {
  const field = (page: Page) => page.getByRole('textbox', { name: 'Ideas for the phone, as text' })
  const asText = async (page: Page) => {
    await button(page, 'More about this note').click()
    await page.getByRole('menuitem', { name: 'Show as text' }).click()
    await expect(field(page)).toBeFocused()
  }

  test('shows what is written above its text, and its links lead to other notes', async ({ page }) => {
    await open(page, { open: IDEAS })
    await expect(page.locator('.docs-properties')).toContainText('phone, ideas')
    const text = page.getByRole('group', { name: 'Ideas for the phone, the text' })
    await expect(text).not.toContainText('tags')
    await expect(text.getByRole('link', { name: 'Colors' })).toHaveAttribute('href', '#Work/Colors.md')
    await expect(page.locator('.save-bar')).toContainText('This is the file Ideas for the phone.md.')
  })

  test('saves itself two seconds after the last letter, and says how far it is', async ({ page }) => {
    await still(page, { open: IDEAS })
    await page.getByRole('button', { name: 'More about this note' }).click()
    await page.getByRole('menuitem', { name: 'Show as text' }).click()
    await until(page, () => expect(field(page)).toBeFocused({ timeout: 1 }))
    await page.keyboard.type('A')
    await page.clock.runFor(1_900)
    await page.keyboard.type('B')
    await page.clock.runFor(1_900)
    await expect(sent(page)).toHaveCount(0)
    await expect(page.locator('.docs-page-facts')).toContainText('Not saved yet')
    await page.clock.runFor(200)
    await expect(sent(page)).toHaveText([/^{"page":100,"text":"---\\ntags: [^"]*---\\n\\nABWhat I want/])
    await page.clock.runFor(200)
    await expect(page.locator('.docs-page-facts')).toContainText('Saved in the file')
    // The field is still there: nobody has left it.
    await expect(field(page)).toBeFocused()
  })

  test('says why it isn’t saved, also while somebody writes on', async ({ page }) => {
    await open(page, { open: IDEAS, fails: '' })
    await asText(page)
    await page.keyboard.type('Mine')
    await expect(page.getByRole('alert')).toContainText('Your text isn’t saved yet.')
    await expect(field(page)).toBeFocused()
    await page.keyboard.type(' and more')
    await expect(field(page)).toHaveValue(/Mine and moreWhat I want/)
    await meanwhile(page, 'works')
    await page.keyboard.type('.')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('.docs-page-facts')).toContainText('Saved in the file')
  })

  test('what another program took out stands where it was, and comes back with one press', async ({ page }) => {
    await open(page, { open: IDEAS, out: '' })
    await expect(page.locator('.docs-strip')).toContainText('Another program removed 2 of your lines, just now.')
    const gone = page.getByRole('region', { name: 'Your removed text' })
    await expect(gone).toContainText('You wrote this here 4 minutes ago. It’s no longer in the file.')
    expect((await gone.boundingBox())?.y ?? 0).toBeGreaterThan((await page.getByText('It should look like the Mac').boundingBox())?.y ?? 9_999)
    await button(page, 'Restore').click()
    await expect(gone).toHaveCount(0)
    await expect(page.getByRole('group', { name: 'Ideas for the phone, the text' })).toContainText('One press answers, and the phone can stay locked.')
    await expect(sent(page)).toHaveText(['{"take_back_pieces":{"page":100,"version":4}}'])
  })

  for (const when of ['once the field is there', 'while the menu still closes']) {
    test(`as text one writes below its tags, ${when}, and they stay its tags`, async ({ page }) => {
      await open(page, { open: IDEAS })
      if (when === 'once the field is there') await asText(page)
      else {
        await button(page, 'More about this note').click()
        await page.getByRole('menuitem', { name: 'Show as text' }).click()
      }
      await page.keyboard.type('Mine. ')
      await expect(field(page)).toHaveValue(/^---\ntags: .*\n.*\n---\n\nMine\. What I want/)
      await button(page, 'More about this note').click()
      await page.getByRole('menuitem', { name: 'Show as a note' }).click()
      await expect(page.locator('.docs-properties')).toContainText('phone, ideas')
    })
  }

  test('a note that is nothing but tags keeps them, wherever somebody writes on', async ({ page }) => {
    await open(page, { open: 'Work/Colors.md', tags: '' })
    await button(page, 'More about this note').click()
    await page.getByRole('menuitem', { name: 'Show as text' }).click()
    await page.keyboard.type('Blue')
    await expect(page.getByRole('textbox', { name: 'Colors, as text' })).toHaveValue('---\ntags: [blue]\n---\nBlue')
  })

  for (const [when, goes, says, comes] of [
    ['while its disk is away', 'disk-goes', 'Last known version', 'disk-back'],
    ['where Nonlinear may only look since', 'only-look', 'Read only', 'may-write'],
  ] as const) {
    test(`is not saved ${when}, and what was written is still there`, async ({ page }) => {
      await still(page, { open: IDEAS })
      await page.getByRole('button', { name: 'More about this note' }).click()
      await page.getByRole('menuitem', { name: 'Show as text' }).click()
      await until(page, () => expect(field(page)).toBeFocused({ timeout: 1 }))
      await page.keyboard.type('Mine ')
      await meanwhile(page, goes)
      await page.clock.runFor(5_000)
      await expect(page.locator('.docs-page-facts')).toContainText(says)
      await expect(sent(page)).toHaveCount(0)
      await expect(field(page)).toHaveValue(/Mine What I want/)
      await meanwhile(page, comes)
      await page.clock.runFor(2_500)
      await expect(sent(page)).toHaveCount(1)
    })
  }

  test('while Nonlinear doesn’t answer nothing says that a note is saved by itself', async ({ page }) => {
    await open(page, { open: IDEAS })
    const foot = page.getByText('This is the file')
    await expect(foot).toContainText('Changes save 2 seconds after you stop typing.')
    await meanwhile(page, 'away')
    await expect(foot).not.toContainText('It is saved')
    await meanwhile(page, 'back')
    await expect(foot).toContainText('Changes save 2 seconds after you stop typing.')
  })

  test('another program takes out lines while somebody writes: no letter goes, and it is said', async ({ page }) => {
    await open(page, { open: IDEAS, slow: '4000' })
    await asText(page)
    await page.keyboard.type('Mine ')
    await meanwhile(page, 'takes-out')
    await expect(page.locator('.docs-strip')).toContainText('Another program removed 2 of your lines')
    await expect(field(page)).toHaveValue(/---\n\nMine What I want/)
    await expect(field(page)).toBeFocused()
  })

  test('is put in the Mac’s trash after a question, and the folder is looked at then', async ({ page }) => {
    await open(page, { open: IDEAS })
    await button(page, 'More about this note').click()
    await page.getByRole('menuitem', { name: 'Move to your Mac’s Trash…' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Move to your Mac’s Trash' }).click()
    await expect(where(page)).toHaveText('Work')
    await expect(line(page, 'Ideas for the phone')).toHaveCount(0)
    await expect(sent(page)).toHaveText([`{"to_trash":"${IDEAS}"}`])
    await expect(line(page, 'Work')).toBeFocused()
  })

  test('in the smallest window, where there is no list then, the folder has the focus after that', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page, { open: IDEAS })
    await button(page, 'More about this note').click()
    await page.getByRole('menuitem', { name: 'Move to your Mac’s Trash…' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Move to your Mac’s Trash' }).click()
    await expect(where(page)).toHaveText('Work')
    await expect(page.locator('.folder-open')).toBeFocused()
  })

  test('if it goes while somebody writes in it, the words can still be had', async ({ page }) => {
    await open(page, { open: IDEAS, slow: '4000' })
    await asText(page)
    await page.keyboard.type('Only mine ')
    await meanwhile(page, 'open-goes')
    await expect(page.getByText('This note is no longer available')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Only mine')
  })

  test('words that were thrown away can be had back when the note goes, and when it is there again', async ({ page }) => {
    await open(page, { open: IDEAS, slow: '4000' })
    await asText(page)
    await page.keyboard.type('Only mine ')
    await meanwhile(page, 'open-goes')
    const written = page.getByRole('region', { name: 'Unsent draft' })
    await expect(written).toContainText('Only mine')
    await button(page, 'Discard my draft').click()
    await expect(written).toHaveCount(0)
    await meanwhile(page, 'open-back')
    await expect(page.getByText('This note is no longer available')).toHaveCount(0)
    await expect(page.locator('.folder-open')).not.toContainText('Only mine')
    await undoToast(page).click()
    await expect(page.locator('.folder-open')).toContainText('Only mine')
  })

  test('throwing away twice before “Undo” brings both texts back', async ({ page }) => {
    await open(page, { open: IDEAS, slow: '4000' })
    await asText(page)
    await page.keyboard.type('First mine ')
    await meanwhile(page, 'open-goes')
    await button(page, 'Discard my draft').click()
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toHaveCount(0)
    await meanwhile(page, 'open-back')
    await page.mouse.move(5, 5)
    await asText(page)
    await page.keyboard.type('Second mine ')
    await meanwhile(page, 'open-goes')
    await page.mouse.move(5, 5)
    await button(page, 'Discard my draft').click()
    await expect(page.locator('.toast')).toContainText('Discarded 2 drafts')
    await meanwhile(page, 'open-back')
    await undoToast(page).click()
    await expect(page.locator('.folder-open')).toContainText('First mine')
    await expect(page.locator('.folder-open')).toContainText('Second mine')
  })

  test('each note keeps its own draft when another one is opened', async ({ page }) => {
    await open(page, { open: IDEAS, fails: '' })
    await asText(page)
    await page.keyboard.type('Only for ideas. ')
    await expect(field(page)).toHaveValue(/Only for ideas\. What I want/)
    await line(page, 'Colors').click()
    await expect(where(page)).toHaveText('Colors')
    await expect(page.getByRole('group', { name: 'Colors, the text' })).not.toContainText('Only for ideas.')
    await expect(page.getByRole('group', { name: 'Colors, the text' })).toContainText('This is the note “Colors”.')
    await line(page, 'Ideas for the phone').click()
    await expect(where(page)).toHaveText('Ideas for the phone')
    await expect(page.getByRole('group', { name: 'Ideas for the phone, the text' })).toContainText('Only for ideas. What I want')
  })

  test('goes on saving by itself after a slow save, while somebody writes on', async ({ page }) => {
    await still(page, { open: IDEAS })
    await page.getByRole('button', { name: 'More about this note' }).click()
    await page.getByRole('menuitem', { name: 'Show as text' }).click()
    await until(page, () => expect(field(page)).toBeFocused({ timeout: 1 }))
    await page.keyboard.type('A')
    await meanwhile(page, 'holds')
    await page.clock.runFor(2_100)
    await expect(sent(page)).toHaveCount(1)
    await expect(page.locator('.docs-page-facts')).toContainText('Saving…')
    await page.keyboard.type('B')
    await page.clock.runFor(3_000)
    await expect(sent(page)).toHaveCount(1)
    await meanwhile(page, 'answers')
    await until(page, () => expect(page.locator('.docs-page-facts')).toContainText('Not saved yet', { timeout: 1 }))
    await page.clock.runFor(2_100)
    await expect(sent(page)).toHaveCount(2)
    await expect(sent(page).last()).toHaveText(/^{"page":100,"text":"---\\ntags: [^"]*---\\n\\nABWhat I want/)
    await page.clock.runFor(200)
    await expect(page.locator('.docs-page-facts')).toContainText('Saved in the file')
  })

  test('lines above the text that nobody knows are shown, and stay in the file as they are', async ({ page }) => {
    await open(page, { open: IDEAS })
    await asText(page)
    const before = await field(page).inputValue()
    const withComment = before.replace('---\n', '---\n# kept for Obsidian\n')
    await field(page).fill(withComment)
    await button(page, 'More about this note').click()
    await page.getByRole('menuitem', { name: 'Show as a note' }).click()
    await expect(page.locator('.docs-properties')).toContainText('# kept for Obsidian')
    await expect(page.locator('.docs-properties')).toContainText('phone, ideas')
    await expectNoBarriers(page)
    await asText(page)
    await expect(field(page)).toHaveValue(withComment)
  })
})

test.describe('a file as text', () => {
  const field = (page: Page) => page.getByRole('textbox', { name: 'count-words.js, as text' })
  const bars = (page: Page) => page.locator('.code-written').evaluateAll((all) => all.map((one) => [(one as HTMLElement).offsetTop / 21, (one as HTMLElement).offsetHeight / 21]))

  test('says that it isn’t saved, marks the lines, and is saved with ⌘S', async ({ page }) => {
    await open(page, { open: CODE })
    await expect(button(page, 'Save')).toBeDisabled()
    await field(page).press(toEndOfLine)
    await page.keyboard.type(' And more.')
    await page.keyboard.press('Enter')
    await expect(page.locator('.file-frame-state')).toHaveText('Not saved yet')
    await expect.poll(() => bars(page)).toEqual([[0, 2]])
    await page.keyboard.press(save)
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveText([/^{"page":200,"text":"\/\/ How many words does each note have\? And more\.\\n\\n/])
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(page.locator('.code-written')).toHaveCount(0)
    await expect(field(page)).toBeFocused()
  })

  test('Undo takes back what was written', async ({ page }) => {
    await open(page, { open: CODE })
    const before = await field(page).inputValue()
    await field(page).press(toEndOfLine)
    await page.keyboard.type('xyz')
    await button(page, 'Undo').click()
    await expect(field(page)).toHaveValue(before)
    await expect(field(page)).toBeFocused()
    await expect(page.locator('.file-frame-state')).toHaveText('')
  })

  test('lines that end as on Windows are no change by themselves', async ({ page }) => {
    await open(page, { open: CODE, windows: '' })
    await field(page).focus()
    await page.keyboard.type('Z')
    await expect(page.locator('.code-written')).toHaveCount(1)
    await expect(page.locator('.file-frame-state')).toHaveText('Not saved yet')
    await page.keyboard.press('Backspace')
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(page.locator('.code-written')).toHaveCount(0)
  })

  test('the line that somebody is at has a ground, and its number stands on it', async ({ page }) => {
    await open(page, { open: CODE })
    await expect(page.locator('.code-at')).toHaveCount(0)
    await field(page).focus()
    await expect(page.locator('.code-at')).toHaveCount(1)
    // Which of two things that lie on each other is above. Neither takes a press, so for this they do.
    const isAbove = await page.locator('.code-at').evaluate((ground) => {
      const numbers = document.querySelector<HTMLElement>('.code-numbers')
      if (!numbers || !(ground instanceof HTMLElement) || !ground.parentElement) return false
      ground.parentElement.style.pointerEvents = 'auto'
      const { left, top } = ground.getBoundingClientRect()
      return document.elementFromPoint(left + 20, top + 10) === numbers
    })
    expect(isAbove).toBe(true)
  })

  test('the numbers go along when a long file is scrolled', async ({ page }) => {
    await open(page, { open: CODE })
    await field(page).fill(Array.from({ length: 400 }, (_, i) => `line ${String(i)}`).join('\n'))
    await field(page).evaluate((one) => { one.scrollTop = 2_100 })
    await expect.poll(() => page.locator('.code-beside').evaluate((one) => new DOMMatrix(getComputedStyle(one).transform).m42)).toBe(-2_100)
  })

  test('a no keeps what was written and says why, and what another program writes takes no letter away', async ({ page }) => {
    await open(page, { open: CODE, fails: '' })
    await field(page).press(toEndOfLine)
    await page.keyboard.type(' Mine')
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toContainText('It isn’t saved.')
    await meanwhile(page, 'code-changes')
    await expect(field(page)).toHaveValue(/have\? Mine\n/)
    await expect(button(page, 'Save')).toBeEnabled()
  })

  test('what was thrown away while it was gone can be had back when it is there again', async ({ page }) => {
    await open(page, { open: CODE })
    await field(page).focus()
    await page.keyboard.type('Only mine')
    await meanwhile(page, 'open-goes')
    await button(page, 'Discard my draft').click()
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toHaveCount(0)
    await meanwhile(page, 'open-back')
    await expect(field(page)).not.toHaveValue(/Only mine/)
    await undoToast(page).click()
    await expect(field(page)).toHaveValue(/Only mine/)
  })

  test('throwing away twice before “Undo” brings both texts back', async ({ page }) => {
    await open(page, { open: CODE })
    await field(page).focus()
    await page.keyboard.type('First mine ')
    await meanwhile(page, 'open-goes')
    await button(page, 'Discard my draft').click()
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toHaveCount(0)
    await meanwhile(page, 'open-back')
    await field(page).focus()
    await page.keyboard.type('Second mine ')
    await meanwhile(page, 'open-goes')
    await page.mouse.move(5, 5)
    await button(page, 'Discard my draft').click()
    await expect(page.locator('.toast')).toContainText('Discarded 2 drafts')
    await meanwhile(page, 'open-back')
    await undoToast(page).click()
    await expect(field(page)).toHaveValue(/First mine /)
    await expect(field(page)).toHaveValue(/Second mine /)
  })

  test('if it goes meanwhile, that is said', async ({ page }) => {
    await open(page, { open: CODE })
    await field(page).focus()
    await page.keyboard.type('Only mine')
    await meanwhile(page, 'open-goes')
    await expect(page.getByText('This file is no longer available')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Only mine')
  })
})

test.describe('a file that may hold passwords', () => {
  const ask = (page: Page) => page.getByRole('region', { name: 'Show this file?' })

  test('is only a name until somebody says so, and is closed again after something else was opened', async ({ page }) => {
    await open(page, { open: KEYS })
    await expect(ask(page).locator('.button-primary')).toHaveCount(0)
    await expect(page.getByText(/PASSWORD=/)).toHaveCount(0)
    await button(page, 'Show file anyway').press('Enter')
    await expect(page.getByRole('group', { name: 'keys.env' })).toContainText('PASSWORD=not-a-real-password')
    await expect(page.getByRole('textbox', { name: /as text/ })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'keys.env' })).toBeFocused()
    await line(page, 'Colors').click()
    await line(page, 'keys.env, may hold passwords').click()
    await expect(ask(page)).toBeVisible()
    await expect(page.getByText(/PASSWORD=/)).toHaveCount(0)
    await button(page, 'Keep closed').click()
    await expect(where(page)).toHaveText('Work')
  })

  test('says that agents can see it where the switch is on, and that they don’t where it is off', async ({ page }) => {
    for (const [look, isSeen] of [[{ agents: '' }, true], [{}, false]] as const) {
      await open(page, { open: KEYS, ...look })
      await expect(ask(page)).toContainText(isSeen ? 'Agents can see this file because you’ve allowed access in the folder settings.' : 'Its contents won’t appear in search or history or be sent to agents.')
      if (isSeen) await expect(ask(page)).toContainText('Its contents won’t appear in search or history.')
      await button(page, 'Show file anyway').click()
      await expect(page.locator('.keys-acts')).toContainText(isSeen ? 'Agents can see this file.' : 'Agents can’t see this file.')
    }
  })

  const change = async (page: Page, words: string, press = 'Edit without a copy') => {
    await button(page, 'Show file anyway').click()
    await button(page, 'Edit file…').click()
    await button(page, press).click()
    await page.getByRole('textbox', { name: 'keys.env, as text' }).fill(words)
  }
  /** As the app asks, with its own script. */
  const asks = readFileSync(join(import.meta.dirname, '../../crates/app/src/leaving.js'), 'utf8').trim()
  const closing = (page: Page) => page.evaluate<string>(`(${asks})("begin")`)

  test('what was typed in it is there again after something else was open, and is saved as it was going to be', async ({ page }) => {
    await open(page, { open: KEYS })
    await change(page, 'PASSWORD=mine')
    await line(page, 'Colors').click()
    await expect(where(page)).toHaveText('Colors')
    await line(page, 'keys.env, may hold passwords').click()
    // It says so without showing any of it.
    await expect(page.getByText('You have unsaved changes.')).toBeVisible()
    await expectNoBarriers(page)
    await expectNothingCutOff(page, 'a file with passwords that somebody was writing in')
    await expect(page.getByText(/PASSWORD=/)).toHaveCount(0)
    await button(page, 'Show file anyway').click()
    await expect(page.getByRole('group', { name: 'keys.env' })).toContainText('PASSWORD=not-a-real-password')
    await button(page, 'Resume draft').press('Enter')
    const field = page.getByRole('textbox', { name: 'keys.env, as text' })
    await expect(field).toHaveValue('PASSWORD=mine')
    await expect(page.getByRole('region', { name: 'Changing keys.env' })).toBeFocused()
    await field.press(save)
    await expect(sent(page)).toHaveText([`{"save_file":{"path":"${KEYS}","keeps_old":false}}`])
    await line(page, 'Colors').click()
    await line(page, 'keys.env, may hold passwords').click()
    await expect(page.getByText('You have unsaved changes.')).toHaveCount(0)
  })

  test('what was typed in it can be thrown away, with a way back', async ({ page }) => {
    await open(page, { open: KEYS })
    await change(page, 'PASSWORD=mine')
    await line(page, 'Colors').click()
    await line(page, 'keys.env, may hold passwords').click()
    await button(page, 'Discard changes').press('Enter')
    await expect(page.getByText('You have unsaved changes.')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'keys.env' })).toBeFocused()
    expect(await closing(page)).toBe('none')
    await undoToast(page).click()
    await button(page, 'Resume draft').click()
    await expect(page.getByRole('textbox', { name: 'keys.env, as text' })).toHaveValue('PASSWORD=mine')
  })

  test('the window asks before it closes as long as something typed in one is only here, and never says what', async ({ page }) => {
    // The store has listened since the window opened, and says for its part that all is saved.
    await page.addInitScript(() => {
      window.addEventListener('nonlinear:leaving', (event) => {
        ;(event as CustomEvent<{ state?: string }>).detail.state = 'done'
      })
    })
    await open(page, { open: KEYS })
    expect(await closing(page)).toBe('done')
    await change(page, 'PASSWORD=mine')
    await line(page, 'Colors').click()
    expect(await closing(page)).toBe('needs_you')
    await expect(page.locator('.toast')).toContainText('“keys.env” isn’t saved')
    await expect(page.locator('.toast')).not.toContainText('PASSWORD')
    await expect(sent(page)).toHaveCount(0)
    await line(page, 'keys.env, may hold passwords').click()
    await button(page, 'Resume draft').click()
    await page.getByRole('textbox', { name: 'keys.env, as text' }).press(save)
    await expect(page.locator('.file-frame-state')).toHaveText('')
    expect(await closing(page)).toBe('done')
  })

  test('if it goes meanwhile, what was typed in it can still be had', async ({ page }) => {
    await open(page, { open: KEYS })
    await change(page, 'PASSWORD=mine')
    await meanwhile(page, 'open-goes')
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('PASSWORD=mine')
  })

  for (const [press, keeps, says] of [
    ['Save a copy and edit', true, 'You can restore the previous version of this file.'],
    ['Edit without a copy', false, 'No copy of the previous version is kept.'],
  ] as const) {
    test(`“Edit file…” says first that the old one is kept: “${press}”`, async ({ page }) => {
      await open(page, { open: KEYS })
      await button(page, 'Show file anyway').click()
      await button(page, 'Edit file…').press('Enter')
      await expect(page.getByRole('region', { name: 'Change this file?' })).toContainText('The current version stays in history so you can restore it.')
      await button(page, press).press('Enter')
      await expect(page.locator('.save-bar')).toContainText(says)
      const field = page.getByRole('textbox', { name: 'keys.env, as text' })
      await field.fill('PASSWORD=another')
      await field.press(save)
      await expect(sent(page)).toHaveText([`{"save_file":{"path":"${KEYS}","keeps_old":${String(keeps)}}}`])
      await expect(page.locator('.file-frame-state')).toHaveText('')
    })
  }

  test('what is written back while a save is on its way stays unsaved, and is saved next', async ({ page }) => {
    await open(page, { open: KEYS })
    await change(page, 'SERVICE=example\nPASSWORD=changed\n')
    const field = page.getByRole('textbox', { name: 'keys.env, as text' })
    await meanwhile(page, 'holds')
    await field.press(save)
    await expect(sent(page)).toHaveCount(1)
    await field.fill('SERVICE=example\nPASSWORD=not-a-real-password\n')
    await meanwhile(page, 'answers')
    await expect(field).toHaveValue('SERVICE=example\nPASSWORD=not-a-real-password\n')
    await expect(page.locator('.file-frame-state')).toHaveText('Not saved yet')
    await expect(button(page, 'Save')).toBeEnabled()
    await field.press(save)
    await expect(sent(page)).toHaveCount(2)
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(field).toHaveValue('SERVICE=example\nPASSWORD=not-a-real-password\n')
  })
})

test.describe('a table', () => {
  const cell = (page: Page, row: number, column: number) => page.locator(`[data-cell="${String(row)}:${String(column)}"]`)
  /** The cell that has the focus. What stands around the table has cells in it, too, and counts by its class. */
  const at = (page: Page) => page.evaluate(() => {
    const { activeElement: has } = document
    return (has?.matches('[role=gridcell], [role=rowheader]') ? has.querySelector('[data-cell]')?.getAttribute('data-cell') : undefined) ?? `${has?.tagName ?? ''} ${has?.className ?? ''}`
  })

  test('the arrows go from cell to cell, a letter begins to write, and Enter goes on below', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 4, 1).click()
    await expect.poll(() => at(page)).toBe('4:1')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => at(page)).toBe('4:2')
    await page.keyboard.press('ArrowLeft')
    await expect.poll(() => at(page)).toBe('4:1')
    await page.keyboard.type('28')
    await expect(page.getByRole('textbox', { name: 'How much, Coffee' })).toHaveValue('28')
    await expect(page.locator('.grid-row[data-written]')).toHaveCount(1)
    // The arrows are the field's own meanwhile.
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.type('.')
    await page.keyboard.press('Enter')
    await expect(cell(page, 4, 1)).toHaveText('2.8')
    await expect.poll(() => at(page)).toBe('5:1')
    await expect(page.locator('.file-frame-state')).toHaveText('Not saved yet')
    await expect(page.locator('.grid-row[data-written]')).toHaveCount(1)
    await expect(sent(page)).toHaveCount(0)
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveText([`{"change_table":{"path":"${COSTS}","changes":[{"row":4,"column":1,"to":"2.8"}]}}`])
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(cell(page, 4, 1)).toHaveText('2.8')
  })

  test('Enter begins with what is there, Tab goes to the right, and Esc leaves it as it was', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 0, 0).click()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('textbox', { name: 'What, Internet' })).toHaveValue('Internet')
    await expect(page.locator('.grid-row[data-written]')).toHaveCount(0)
    await page.keyboard.type('!')
    await page.keyboard.press('Tab')
    await expect(cell(page, 0, 0)).toHaveText('Internet!')
    await expect.poll(() => at(page)).toBe('0:1')
    await page.keyboard.type('9')
    await page.keyboard.press('Escape')
    await expect(cell(page, 0, 1)).toHaveText('45')
    await expect.poll(() => at(page)).toBe('0:1')
    // Whoever writes the old words again has changed nothing.
    await cell(page, 0, 0).click()
    await page.keyboard.press('Enter')
    await page.getByRole('textbox', { name: 'What, Internet!' }).fill('Internet')
    await page.keyboard.press('Enter')
    await expect(page.locator('.grid-row[data-written]')).toHaveCount(0)
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await button(page, 'Undo').click()
    await expect(cell(page, 0, 0)).toHaveText('Internet!')
    await button(page, 'Undo').click()
    await expect(cell(page, 0, 0)).toHaveText('Internet')
    await expect(page.locator('.file-frame-state')).toHaveText('')
  })

  test('a press beside the cell keeps what was written, and ⌘S saves it from within', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 4).dblclick()
    await page.getByRole('textbox', { name: 'Note, Phone' }).fill('Mine')
    await cell(page, 6, 0).click()
    await expect(cell(page, 1, 4)).toHaveText('Mine')
    await cell(page, 2, 1).dblclick()
    await page.keyboard.type('0')
    await page.keyboard.press(save)
    await expect(cell(page, 2, 1)).toHaveText('110')
  })

  test('what looks like a sum stays a text, and a no keeps every change', async ({ page }) => {
    await open(page, { open: COSTS, fails: '' })
    await cell(page, 0, 1).click()
    await page.keyboard.type('=1+1')
    await page.keyboard.press('Enter')
    await expect(cell(page, 0, 1)).toHaveText('=1+1')
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toContainText('It isn’t saved.')
    await expect(cell(page, 0, 1)).toHaveText('=1+1')
  })

  test('if it goes meanwhile, what was written can still be had', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 4, 1).click()
    await page.keyboard.type('28')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'open-goes')
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Coffee, column 2: 28')
  })

  test('each letter is kept at once: also without Enter, and if its row goes out of sight', async ({ page }) => {
    await open(page, { open: COSTS, rows: '20000' })
    await cell(page, 2, 1).click()
    await page.keyboard.type('28')
    await expect(page.locator('.file-frame-state')).toHaveText('Not saved yet')
    const grid = page.getByRole('grid', { name: 'costs.csv' })
    await grid.evaluate((one) => { one.scrollTop = 100_000 })
    await expect(cell(page, 0, 1)).toHaveCount(0)
    await page.keyboard.type('5')
    await meanwhile(page, 'open-goes')
    await expect(page.getByRole('region', { name: 'Unsent draft' })).toContainText('Thing 3, column 2: 285')
  })

  test('the focus stays in the table at its edges, and when the next row isn’t drawn', async ({ page }) => {
    await open(page, { open: COSTS, rows: '20000' })
    await cell(page, 0, 1).click()
    await page.keyboard.type('1')
    await page.keyboard.press('Shift+Enter')
    await expect(page.getByRole('textbox', { name: 'How much, Thing 1' })).toHaveCount(0)
    await expect.poll(() => at(page)).toBe('0:1')
    await page.keyboard.type('2')
    await page.getByRole('grid', { name: 'costs.csv' }).evaluate((one) => { one.scrollTop = 100_000 })
    await expect(cell(page, 1, 1)).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect.poll(() => at(page)).toBe('0:1')
    await expect(cell(page, 0, 1)).toHaveText('2')
  })

  test('whoever goes somewhere else while a cell is open gets there', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 0, 1).click()
    await page.keyboard.type('46')
    const find = page.getByRole('textbox', { name: 'Find by name' })
    await find.click()
    await expect(cell(page, 0, 1)).toHaveText('46')
    await expect(find).toBeFocused()
    await page.keyboard.type('cos')
    await expect(find).toHaveValue('cos')
    // A press on nothing keeps the words, too, and the focus isn't lost.
    await cell(page, 0, 1).click()
    await page.keyboard.type('47')
    await page.locator('.file-frame-state').click()
    await expect(cell(page, 0, 1)).toHaveText('47')
    await expect.poll(() => at(page)).not.toMatch(/^BODY|^INPUT/)
  })

  test('Enter takes a word that is offered, as in Japanese, and doesn’t leave the cell', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 0, 0).dblclick()
    const field = page.getByRole('textbox', { name: 'What, Internet' })
    await field.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true })
    await expect(field).toBeFocused()
    await field.press('Enter')
    await expect(field).toHaveCount(0)
  })

  const lost = (page: Page) => page.getByRole('region', { name: 'Unsent draft' })

  test('a change goes along with its row when another program puts one in above', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'row-comes')
    await expect(cell(page, 0, 0)).toHaveText('Rent')
    await expect(cell(page, 1, 1)).toHaveText('45')
    await expect(cell(page, 2, 0)).toHaveText('Phone')
    await expect(cell(page, 2, 1)).toHaveText('99')
    await expect(lost(page)).toHaveCount(0)
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveText([`{"change_table":{"path":"${COSTS}","changes":[{"row":2,"column":1,"to":"99"}]}}`])
    await expect(cell(page, 2, 1)).toHaveText('99')
    await expect(page.locator('.file-frame-state')).toHaveText('')
  })

  test('whoever is writing in a row meanwhile goes on in it, with the focus', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('9')
    await meanwhile(page, 'row-comes')
    await expect(cell(page, 0, 0)).toHaveText('Rent')
    const field = page.getByRole('textbox', { name: 'How much, Phone' })
    await expect(field).toBeFocused()
    await page.keyboard.type('8')
    await expect(field).toHaveValue('98')
    await page.keyboard.press('Enter')
    await expect(cell(page, 2, 1)).toHaveText('98')
    await expect.poll(() => at(page)).toBe('3:1')
  })

  for (const [what, does] of [['was changed', 'phone-changes'], ['is gone', 'phone-goes']] as const) {
    test(`if its row ${what}, what was written asks and isn’t saved into another one`, async ({ page }) => {
      await open(page, { open: COSTS })
      await cell(page, 1, 1).click()
      await page.keyboard.type('99')
      await page.keyboard.press('Enter')
      await cell(page, 4, 1).click()
      await page.keyboard.type('28')
      await page.keyboard.press('Enter')
      await meanwhile(page, does)
      await expect(lost(page)).toContainText('in “How much” of the row “Phone”, which has since changed or been removed')
      await expect(lost(page)).toContainText('99')
      await expect(page.locator('.grid')).not.toContainText('99')
      await expectNoBarriers(page)
      await expectNothingCutOff(page, 'words of a row that is gone')
      await expect(page.locator('.grid-row[data-written]')).toHaveCount(1)
      await button(page, 'Save').click()
      await expect(sent(page)).toHaveText([new RegExp(`"changes":\\[{"row":${what === 'is gone' ? '3' : '4'},"column":1,"to":"28"}\\]`)])
      await expect(page.locator('.file-frame-state')).toHaveText('')
      // It is still there, can be thrown away, and had back.
      await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
      await expect(lost(page)).toHaveCount(0)
      await undoToast(page).click()
      await expect(lost(page)).toContainText('99')
    })

    test(`if the row that somebody writes in ${what}, the cell closes, and no letter goes`, async ({ page }) => {
      await still(page, { open: COSTS })
      await cell(page, 1, 1).click()
      await until(page, () => expect(cell(page, 1, 1)).toBeVisible({ timeout: 1 }))
      await page.keyboard.type('99')
      await meanwhile(page, does)
      await until(page, () => expect(lost(page)).toContainText('99', { timeout: 1 }))
      await expect(page.locator('.grid-field')).toHaveCount(0)
      expect(await at(page)).toMatch(/^\d+:\d+$/)
      // The rest of the word changes nothing else.
      await page.keyboard.type('9')
      await page.clock.runFor(50)
      await expect(page.locator('.grid-field')).toHaveCount(0)
    })
  }

  test('what is written while the changes before are being saved is there afterwards, in the same row, too', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await meanwhile(page, 'holds')
    await page.keyboard.press(save)
    await cell(page, 1, 4).dblclick()
    await page.keyboard.type('!')
    await meanwhile(page, 'answers')
    await expect(sent(page)).toHaveCount(1)
    await expect(page.getByRole('textbox', { name: 'Note, Phone' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(cell(page, 1, 1)).toHaveText('99')
    await expect(cell(page, 1, 4)).toHaveText('With the tablet!')
    await expect(page.locator('.file-frame-state')).toHaveText('Not saved yet')
    await expect(lost(page)).toHaveCount(0)
    await page.keyboard.press(save)
    await expect(sent(page).last()).toHaveText(`{"change_table":{"path":"${COSTS}","changes":[{"row":1,"column":4,"to":"With the tablet!"}]}}`)
  })

  test('Undo stays off for changes whose save is on its way, still undoes newer ones, and works again if the save is refused', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await expect(button(page, 'Undo')).toBeEnabled()
    await meanwhile(page, 'holds')
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveCount(1)
    await expect(button(page, 'Undo')).toBeDisabled()
    await cell(page, 0, 1).click()
    await page.keyboard.type('50')
    await page.keyboard.press('Enter')
    await expect(cell(page, 0, 1)).toHaveText('50')
    await expect(button(page, 'Undo')).toBeEnabled()
    await button(page, 'Undo').click()
    await expect(cell(page, 0, 1)).toHaveText('45')
    await expect(cell(page, 1, 1)).toHaveText('99')
    await expect(button(page, 'Undo')).toBeDisabled()
    await meanwhile(page, 'answers')
    await expect(cell(page, 1, 1)).toHaveText('99')
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(button(page, 'Undo')).toBeDisabled()
    await cell(page, 0, 1).click()
    await page.keyboard.type('60')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'fails')
    await meanwhile(page, 'holds')
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveCount(2)
    await expect(button(page, 'Undo')).toBeDisabled()
    await meanwhile(page, 'answers')
    await expect(page.getByRole('alert')).toContainText('It isn’t saved.')
    await expect(button(page, 'Undo')).toBeEnabled()
    await button(page, 'Undo').click()
    await expect(cell(page, 0, 1)).toHaveText('45')
    await expect(page.locator('.file-frame-state')).toHaveText('')
  })

  test('what was thrown away after the table went can be had back', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 4, 1).click()
    await page.keyboard.type('28')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'open-goes')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await undoToast(page).click()
    await expect(lost(page)).toContainText('28')
  })

  test('what was thrown away before the table went can be had back, and after it is there again', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'phone-goes')
    await expect(lost(page)).toContainText('99')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await meanwhile(page, 'open-goes')
    await expect(page.getByText('This file is no longer available')).toBeVisible()
    await undoToast(page).click()
    await expect(lost(page)).toContainText('99')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await meanwhile(page, 'open-back')
    await expect(page.locator('.grid')).toBeVisible()
    await undoToast(page).click()
    await expect(lost(page)).toContainText('99')
  })

  test('throwing away drafts twice before “Undo” brings both batches back', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'open-goes')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('Draft discarded')
    await meanwhile(page, 'open-back')
    await expect(page.locator('.grid')).toBeVisible()
    // Keys rest for a moment after something has come by itself.
    await expect(async () => {
      await cell(page, 1, 1).click()
      await page.keyboard.type('5')
      await expect(page.getByRole('textbox', { name: 'How much, Phone' })).toHaveValue('5', { timeout: 200 })
    }).toPass()
    await page.keyboard.press('Enter')
    await expect(cell(page, 1, 1)).toHaveText('5')
    await cell(page, 4, 1).click()
    await page.keyboard.type('28')
    await page.keyboard.press('Enter')
    await expect(cell(page, 4, 1)).toHaveText('28')
    await meanwhile(page, 'open-goes')
    await page.mouse.move(5, 5)
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('Discarded 2 drafts')
    await meanwhile(page, 'open-back')
    await expect(page.locator('.grid')).toBeVisible()
    await undoToast(page).click()
    await expect(cell(page, 1, 1)).toHaveText('5')
    await expect(cell(page, 4, 1)).toHaveText('28')
    await expect(lost(page)).toContainText('99')
  })

  for (const [when, goes, why, comes] of [
    ['while Nonlinear doesn’t answer', 'away', 'Unavailable while Nonlinear isn’t responding', 'back'],
    ['when Nonlinear may only look', 'only-look', 'Allow Nonlinear to write to this folder in its settings first', 'may-write'],
  ] as const) {
    test(`an open cell turns read-only ${when}, keeps what was typed, and can be copied`, async ({ page }) => {
      await open(page, { open: COSTS })
      await cell(page, 1, 1).click()
      await page.keyboard.type('9')
      const field = page.getByRole('textbox', { name: 'How much, Phone' })
      await expect(field).toHaveValue('9')
      await meanwhile(page, goes)
      await expect(field).toBeFocused()
      await expect(field).toHaveAttribute('readonly')
      await expect(field).not.toBeDisabled()
      await expect(page.getByRole('tooltip')).toHaveText(why)
      await page.keyboard.type('8')
      await page.keyboard.press('Backspace')
      await expect(field).toHaveValue('9')
      await page.keyboard.press('ControlOrMeta+a')
      expect(await field.evaluate((one) => {
        const its = one as HTMLInputElement
        return its.value.slice(its.selectionStart ?? 0, its.selectionEnd ?? 0)
      })).toBe('9')
      await meanwhile(page, comes)
      await expect(field).toBeFocused()
      await expect(field).not.toHaveAttribute('readonly')
      await expect(page.getByRole('tooltip')).toHaveCount(0)
      await page.keyboard.press(toEndOfLine)
      await page.keyboard.type('8')
      await expect(field).toHaveValue('98')
      await meanwhile(page, goes)
      await expect(field).toHaveAttribute('readonly')
      await expect(page.getByRole('tooltip')).toHaveText(why)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('tooltip')).toHaveCount(0)
      await expect(field).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(field).toHaveCount(0)
      await expect.poll(() => at(page)).toBe('1:1')
      await expect(cell(page, 1, 1)).toHaveText('98')
    })
  }

  test('an open field stays in its row when a save makes the row above it the same', async ({ page }) => {
    await open(page, { open: COSTS })
    // The first row becomes what the second one says, cell by cell.
    for (const column of [0, 1, 2, 3, 4]) {
      const words = (await cell(page, 1, column).textContent()) ?? ''
      await cell(page, 0, column).click()
      if (words === '') await page.keyboard.press('Backspace')
      else {
        await page.keyboard.type(words)
        await page.keyboard.press('Enter')
      }
      await expect(cell(page, 0, column)).toHaveText(words)
    }
    await meanwhile(page, 'holds')
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveCount(1)
    await cell(page, 1, 1).dblclick()
    const field = page.getByRole('textbox', { name: /^How much, / })
    await expect(field).toBeFocused()
    const below = await field.boundingBox()
    await meanwhile(page, 'answers')
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(field).toBeFocused()
    expect((await field.boundingBox())?.y).toBe(below?.y)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('77')
    await page.keyboard.press('Enter')
    await expect(cell(page, 1, 1)).toHaveText('77')
    await expect(cell(page, 0, 1)).not.toHaveText('77')
    await page.keyboard.press(save)
    await expect(sent(page).last()).toHaveText(`{"change_table":{"path":"${COSTS}","changes":[{"row":1,"column":1,"to":"77"}]}}`)
  })

  test('saving a row so that it matches an earlier one still keeps later edits on that row', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 0).click()
    await page.keyboard.type('Internet')
    await page.keyboard.press('Enter')
    await cell(page, 1, 1).click()
    await page.keyboard.type('45')
    await page.keyboard.press('Enter')
    await cell(page, 1, 3).click()
    await page.keyboard.type('2021')
    await page.keyboard.press('Enter')
    await cell(page, 1, 4).click()
    await page.keyboard.press('Backspace')
    await expect(cell(page, 1, 4)).toHaveText('')
    await meanwhile(page, 'holds')
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveCount(1)
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(cell(page, 0, 1)).toHaveText('45')
    await expect(cell(page, 1, 1)).toHaveText('99')
    await expect(lost(page)).toHaveCount(0)
    await page.keyboard.press(save)
    await expect(sent(page)).toHaveCount(2)
    await expect(sent(page).last()).toHaveText(`{"change_table":{"path":"${COSTS}","changes":[{"row":1,"column":1,"to":"99"}]}}`)
    await expect(cell(page, 0, 1)).toHaveText('45')
    await expect(cell(page, 1, 1)).toHaveText('99')
  })

  test('when the row under the keyboard goes away, keys that change a cell rest for a moment', async ({ page }) => {
    await still(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await until(page, async () => { expect(await at(page)).toBe('1:1') })
    await page.clock.runFor(1_000)
    await meanwhile(page, 'phone-goes')
    await until(page, () => expect(cell(page, 1, 0)).toHaveText('Music', { timeout: 1 }))
    await page.keyboard.press('Backspace')
    await page.keyboard.type('9')
    await page.clock.runFor(50)
    await expect(cell(page, 1, 1)).toHaveText('11')
    await expect(page.locator('.grid-field')).toHaveCount(0)
    await page.keyboard.press('ArrowDown')
    await until(page, async () => { expect(await at(page)).toBe('2:1') })
    await page.clock.runFor(500)
    await page.keyboard.press('Backspace')
    await expect(cell(page, 2, 1)).toHaveText('')
  })

  test('when another program puts a row in above, an arrow followed at once by a key changes nothing until a pause', async ({ page }) => {
    await still(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await until(page, async () => { expect(await at(page)).toBe('1:1') })
    await page.clock.runFor(1_000)
    await meanwhile(page, 'row-comes')
    await until(page, () => expect(cell(page, 0, 0)).toHaveText('Rent', { timeout: 1 }))
    await page.keyboard.press('ArrowUp')
    await until(page, async () => { expect(await at(page)).toBe('1:1') })
    await page.keyboard.press('Backspace')
    await page.keyboard.type('9')
    await page.clock.runFor(50)
    await expect(cell(page, 1, 1)).toHaveText('45')
    await expect(page.locator('.grid-field')).toHaveCount(0)
    await page.clock.runFor(500)
    await page.keyboard.press('Backspace')
    await expect(cell(page, 1, 1)).toHaveText('')
  })

  test('“Undo” never writes over newer words in the same cell, and brings the old ones back to copy', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'phone-goes')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await meanwhile(page, 'phone-back')
    await expect(cell(page, 1, 0)).toHaveText('Phone')
    await cell(page, 1, 1).click()
    await page.keyboard.type('55')
    await page.keyboard.press('Enter')
    await expect(cell(page, 1, 1)).toHaveText('55')
    await undoToast(page).click()
    await expect(cell(page, 1, 1)).toHaveText('55')
    await expect(lost(page)).toContainText('in “How much” of the row “Phone”, where you’ve made a newer edit')
    await expect(lost(page)).toContainText('99')
    await expectNoBarriers(page)
    await button(page, 'Save').click()
    await expect(sent(page)).toHaveText([`{"change_table":{"path":"${COSTS}","changes":[{"row":1,"column":1,"to":"55"}]}}`])
    await expect(cell(page, 1, 1)).toHaveText('55')
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(lost(page)).toContainText('99')
  })

  test('“Undo” while the row is gone again still keeps the newer words over the older ones when it returns', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'phone-goes')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await meanwhile(page, 'phone-back')
    await expect(cell(page, 1, 0)).toHaveText('Phone')
    await cell(page, 1, 1).click()
    await page.keyboard.type('55')
    await page.keyboard.press('Enter')
    await expect(cell(page, 1, 1)).toHaveText('55')
    await meanwhile(page, 'phone-goes')
    await expect(lost(page)).toContainText('55')
    await undoToast(page).click()
    await expect(lost(page)).toContainText('99')
    await expect(lost(page)).toContainText('where you’ve made a newer edit')
    await meanwhile(page, 'phone-back')
    await expect(cell(page, 1, 0)).toHaveText('Phone')
    await expect(cell(page, 1, 1)).toHaveText('55')
    await expect(lost(page)).toContainText('99')
    await expect(lost(page)).not.toContainText('55')
    await button(page, 'Save').click()
    await expect(sent(page)).toHaveText([`{"change_table":{"path":"${COSTS}","changes":[{"row":1,"column":1,"to":"55"}]}}`])
    await expect(cell(page, 1, 1)).toHaveText('55')
    await expect(page.locator('.file-frame-state')).toHaveText('')
    await expect(lost(page)).toContainText('99')
  })

  test('throwing away two lost edits to the same cell before “Undo” keeps the newer one in the cell', async ({ page }) => {
    await open(page, { open: COSTS })
    await cell(page, 1, 1).click()
    await page.keyboard.type('99')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'phone-goes')
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await meanwhile(page, 'phone-back')
    await expect(cell(page, 1, 0)).toHaveText('Phone')
    await cell(page, 1, 1).click()
    await page.keyboard.type('55')
    await page.keyboard.press('Enter')
    await expect(cell(page, 1, 1)).toHaveText('55')
    await meanwhile(page, 'phone-goes')
    await expect(lost(page)).toContainText('55')
    await page.mouse.move(5, 5)
    await lost(page).getByRole('button', { name: 'Discard my draft' }).click()
    await expect(lost(page)).toHaveCount(0)
    await undoToast(page).click()
    await meanwhile(page, 'phone-back')
    await expect(cell(page, 1, 0)).toHaveText('Phone')
    await expect(cell(page, 1, 1)).toHaveText('55')
    await expect(lost(page)).toContainText('99')
    await expect(lost(page)).toContainText('where you’ve made a newer edit')
  })

  test('20,000 rows: only what is in sight is drawn, and a letter is drawn within a second', { tag: '@clock' }, async ({ page }) => {
    await open(page, { open: COSTS, rows: '20000' })
    const rows = page.locator('.grid-row')
    await expect(cell(page, 0, 1)).toBeVisible()
    expect(await rows.count()).toBeGreaterThan(5)
    expect(await rows.count()).toBeLessThan(80)
    await cell(page, 0, 1).click()
    await expect.poll(() => at(page)).toBe('0:1')
    const took = await page.evaluate(async () => {
      const began = performance.now()
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: '7', bubbles: true, cancelable: true }))
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return performance.now() - began
    })
    test.info().annotations.push({ type: 'milliseconds', description: String(took) })
    expect(took).toBeLessThan(MOST)
    const field = page.getByRole('textbox', { name: 'How much, Thing 1' })
    await expect(field).toHaveValue('7')
    const next = await field.evaluate(async (one) => {
      const began = performance.now()
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      document.execCommand('insertText', false, '8')
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
      return { took: performance.now() - began, value: (one as HTMLInputElement).value }
    })
    test.info().annotations.push({ type: 'milliseconds for the next letter', description: String(next.took) })
    expect(next.value).toBe('78')
    expect(next.took).toBeLessThan(MOST)
  })
})

test.describe('what Nonlinear changed here', () => {
  const back = (page: Page) => page.locator('.folder-go').getByRole('button')

  test('stands by day, and those that are ticked are put back together', async ({ page }) => {
    await open(page, { changes: '' })
    await expect(page.getByRole('region', { name: 'Yesterday' }).getByRole('listitem').first()).toContainText('You moved it to your Mac’s Trash')
    await expect(back(page)).toBeDisabled()
    await page.getByRole('checkbox', { name: 'Ideas for the phone. You added 2 lines' }).press('Space')
    await expect(back(page)).toHaveText('Restore 1 file')
    await page.getByRole('checkbox', { name: /^Colors/ }).press('Space')
    await expect(back(page)).toHaveText('Restore 2 files')
    await meanwhile(page, 'holds')
    await back(page).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await meanwhile(page, 'answers')
    await expect(sent(page)).toHaveText(['{"put_back_outside":[9,7]}'])
    await expect(page.getByText('You restored it')).toHaveCount(2)
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('2 files restored')
  })

  test('a no puts none back, says why, and keeps what is ticked', async ({ page }) => {
    await open(page, { changes: '', fails: '' })
    await page.getByRole('checkbox', { name: /^costs/ }).press('Space')
    await back(page).click()
    await expect(page.getByRole('alert')).toContainText('No version was restored.')
    await expect(page.getByRole('checkbox', { name: /^costs/ })).toBeChecked()
  })
})

// Every place of the folders where a button, a line or a part goes away or turns itself off while it
// has the focus, and who has it then. Those with a test of their own (a note in the trash, the cells
// of a table, "Show more", throwing away what was typed in a file with passwords) aren't here.
test.describe('the focus is somewhere when what had it goes', () => {
  const pane = (page: Page) => page.locator('.folder-open')
  const press = (page: Page, what: string) => button(page, what).press('Enter')
  const goes: [string, Record<string, string>, (page: Page) => Promise<void>, (page: Page) => Locator][] = [
    ['“Save” of a file', { open: CODE }, async (page) => {
      await page.getByRole('textbox', { name: 'count-words.js, as text' }).fill('Mine')
      await press(page, 'Save')
      await expect(page.locator('.file-frame-state')).toHaveText('')
    }, (page) => page.getByRole('textbox', { name: 'count-words.js, as text' })],
    ['“Save” of a table', { open: COSTS }, async (page) => {
      await page.locator('[data-cell="1:1"]').click()
      await page.keyboard.type('28')
      await page.keyboard.press('Enter')
      await press(page, 'Save')
      await expect(page.locator('.file-frame-state')).toHaveText('')
    }, (page) => page.getByRole('gridcell').filter({ has: page.locator('[data-cell="2:1"]') })],
    ['“Undo” of the last change of a table', { open: COSTS }, async (page) => {
      await page.locator('[data-cell="1:1"]').click()
      await page.keyboard.type('28')
      await page.keyboard.press('Enter')
      await press(page, 'Undo')
    }, (page) => page.getByRole('gridcell').filter({ has: page.locator('[data-cell="2:1"]') })],
    ['“Close” at a file with passwords', { open: KEYS }, async (page) => {
      await press(page, 'Show file anyway')
      await press(page, 'Close')
    }, (page) => line(page, 'Work')],
    ['“Keep closed”', { open: KEYS }, async (page) => {
      await press(page, 'Keep closed')
    }, (page) => line(page, 'Work')],
    ['the way back from the versions of a note', { open: IDEAS, about: '' }, async (page) => {
      await press(page, 'See all')
      await expect(page.getByRole('region', { name: 'Versions of Ideas for the phone' })).toBeFocused()
      await press(page, 'Ideas for the phone')
    }, (page) => page.getByRole('heading', { level: 2, name: 'Ideas for the phone' }).getByRole('button')],
    ['“Restore this version” at a note', { open: IDEAS, about: '' }, async (page) => {
      await press(page, 'See all')
      await press(page, 'Restore this version')
    }, (page) => page.getByRole('heading', { level: 2, name: 'Ideas for the phone' }).getByRole('button')],
    ['the versions of a note that goes', { open: IDEAS, about: '' }, async (page) => {
      await press(page, 'See all')
      await button(page, 'Restore this version').focus()
      await meanwhile(page, 'open-goes')
    }, pane],
    ['a file that goes', { open: CODE }, async (page) => {
      await page.getByRole('textbox', { name: 'count-words.js, as text' }).focus()
      await meanwhile(page, 'open-goes')
    }, pane],
    ['a table that goes', { open: COSTS }, async (page) => {
      await page.locator('[data-cell="1:1"]').click()
      await meanwhile(page, 'open-goes')
    }, pane],
    ['the way to a file in the list of a folder', { open: 'Work' }, async (page) => {
      await page.getByRole('main').getByRole('table').getByRole('link', { name: 'costs.csv' }).press('Enter')
      await expect(where(page)).toHaveText('costs.csv')
    }, pane],
    ['“Show file anyway” in the list of a folder', { open: 'Work' }, async (page) => {
      await page.getByRole('main').getByRole('table').getByRole('button').press('Enter')
    }, pane],
    ['the way to another note in the text', { open: IDEAS }, async (page) => {
      await page.getByRole('group', { name: 'Ideas for the phone, the text' }).getByRole('link', { name: 'Colors' }).press('Enter')
      await expect(where(page)).toHaveText('Colors')
    }, pane],
    ['a step of the way at the top', { open: IDEAS }, async (page) => {
      await page.getByRole('navigation', { name: 'Where you are' }).getByRole('link', { name: 'Work' }).press('Enter')
      await expect(where(page)).toHaveText('Work')
    }, pane],
    ['“Changes by Nonlinear”', { open: 'Work' }, async (page) => {
      await page.getByRole('link', { name: 'Changes by Nonlinear' }).press('Enter')
      await expect(where(page)).toHaveText('Changes by Nonlinear')
    }, pane],
    ['the button that has put files back', { changes: '' }, async (page) => {
      await page.getByRole('checkbox', { name: /^costs/ }).press('Space')
      await press(page, 'Restore 1 file')
      await expect(page.locator('.toast')).toContainText('1 file restored')
    }, (page) => page.getByRole('checkbox').first()],
    ['“Edit file…” at a file with passwords', { open: KEYS }, async (page) => {
      await press(page, 'Show file anyway')
      await press(page, 'Edit file…')
    }, (page) => page.getByRole('region', { name: 'keys.env' })],
    ['“Cancel”', { open: KEYS }, async (page) => {
      await press(page, 'Show file anyway')
      await press(page, 'Edit file…')
      await press(page, 'Cancel')
    }, (page) => page.getByRole('region', { name: 'keys.env' })],
    ['“Save” of a file with passwords', { open: KEYS }, async (page) => {
      await press(page, 'Show file anyway')
      await press(page, 'Edit file…')
      await press(page, 'Edit without a copy')
      await page.getByRole('textbox', { name: 'keys.env, as text' }).fill('Mine')
      await press(page, 'Save')
      await expect(page.locator('.file-frame-state')).toHaveText('')
    }, (page) => page.getByRole('textbox', { name: 'keys.env, as text' })],
    ['“Check again” at a folder that wasn’t looked into', { open: 'Recipes', fails: '' }, async (page) => {
      await expect(button(page, 'Check again')).toBeVisible()
      await meanwhile(page, 'works')
      await press(page, 'Check again')
      await expect(page.getByRole('main').getByRole('table')).toBeVisible()
    }, pane],
    ['“Discard draft” at the last cell whose row went', { open: COSTS }, async (page) => {
      await page.locator('[data-cell="1:1"]').click()
      await page.keyboard.type('28')
      await page.keyboard.press('Enter')
      await meanwhile(page, 'phone-goes')
      await press(page, 'Discard my draft')
      await expect(page.getByRole('region', { name: 'Unsent draft' })).toHaveCount(0)
    }, (page) => page.getByRole('main')],
    ['“Show in Finder”, because the disk goes', { open: 'Work' }, async (page) => {
      await button(page, 'Show in Finder').focus()
      await meanwhile(page, 'disk-goes')
      await expect(button(page, 'Show in Finder')).toHaveCount(0)
    }, pane],
    ['a file that goes while its line has it', { open: CODE }, async (page) => {
      await line(page, 'count-words.js').focus()
      await meanwhile(page, 'open-goes')
      await expect(line(page, 'count-words.js')).toHaveCount(0)
    }, (page) => line(page, 'old-logo.png')],
    ['a file that goes while its line in the folder has it', { open: 'Work' }, async (page) => {
      await page.getByRole('main').getByRole('table').getByRole('link', { name: 'Colors' }).focus()
      await meanwhile(page, 'colors-goes')
      await expect(page.getByRole('main').getByRole('table').getByRole('link', { name: 'Colors' })).toHaveCount(0)
    }, (page) => page.getByRole('main').getByRole('table').getByRole('row', { name: /^costs\.csv/ })],
    ['a row of a table that goes while one of its cells has it', { open: COSTS }, async (page) => {
      await page.locator('[data-cell="1:1"]').click()
      await meanwhile(page, 'phone-goes')
      await expect(page.locator('[data-cell="1:0"]')).toHaveText('Music')
    }, (page) => page.getByRole('gridcell').filter({ has: page.locator('[data-cell="1:1"]') })],
    ['what is beside a note that goes', { open: IDEAS, about: '' }, async (page) => {
      await page.getByRole('complementary').getByRole('button').first().focus()
      await meanwhile(page, 'open-goes')
    }, (page) => page.locator('.folder-list :focus')],
    ['“Add this folder”, with its page', { add: '' }, async (page) => {
      await press(page, 'Add this folder')
      await expect(where(page)).toHaveText('Notes')
    }, (page) => page.getByRole('main')],
    ['“Add a folder…”, with its page', {}, async (page) => {
      await press(page, 'Add a folder…')
      await expect(where(page)).toHaveText('Add a folder')
    }, (page) => page.getByRole('main')],
    ['“Check again”, because the disk is back', { away: '' }, async (page) => {
      await page.locator('.folder-column').getByRole('button', { name: 'Check again' }).focus()
      await meanwhile(page, 'disk-back')
    }, pane],
  ]
  test('every button, line and part hands focus on when it goes', async ({ page }) => {
    test.slow()
    for (const [what, look, does, has] of goes) {
      await test.step(what, async () => {
        await open(page, look)
        await does(page)
        await expect(has(page)).toBeFocused()
      })
    }
  })

  test('a line that opens something in the smallest window, where the list goes then', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await open(page)
    await line(page, 'Read me first').press('Enter')
    await expect(where(page)).toHaveText('Read me first')
    await expect(pane(page)).toBeFocused()
  })
})

test('more changes come as the list scrolls and the keyboard stays on the same change', async ({ page }) => {
  await open(page, { changes: '150' })
  const first = page.getByRole('checkbox', { name: /^Note 1\./ })
  const next = page.getByRole('checkbox', { name: /^Note 101\./ })
  await expect(next).toHaveCount(0)
  await first.focus()
  await page.getByRole('checkbox', { name: /^Note 100\./ }).scrollIntoViewIfNeeded()
  await expect(next).toHaveCount(1)
  await expect(first).toBeFocused()
  await page.keyboard.press('Space')
  await expect(first).toBeChecked()
})

test('many things in a folder come in parts, and the first new one has the focus when the button goes', async ({ page }) => {
  await open(page, { open: 'Work', entries: '150' })
  const first = page.getByRole('main').getByRole('table').getByRole('row', { name: /^Note 101 / })
  await expect(first).toHaveCount(0)
  await button(page, 'Show 50 more').press('Enter')
  await expect(button(page, 'Show 50 more')).toHaveCount(0)
  await expect(first).toBeFocused()
})

test('the disk is away: all can be read, nothing can be changed, and "Check again" says how it is', async ({ page }) => {
  await open(page, { away: '' })
  await expect(page.locator('.folder-column .docs-strip')).toContainText('Can’t reach “Blue disk”. Unavailable since')
  await enter(page, 'New note')
  await expect(page.getByRole('tooltip')).toHaveText('Reconnect “Blue disk” first')
  await expect(button(page, 'Show in Finder')).toHaveCount(0)
  await page.locator('.folder-column').getByRole('button', { name: 'Check again' }).click()
  await expect(page.locator('.folder-column').getByRole('alert')).toContainText('is still offline')
  await meanwhile(page, 'disk-back')
  await expect(page.locator('.docs-strip')).toHaveCount(0)
  await expect(button(page, 'Show in Finder')).toBeVisible()
})
