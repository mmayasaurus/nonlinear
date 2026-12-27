import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers } from './gallery.ts'

/** Opens one of the screens in `src/gallery/prefs.tsx`, and gives back what the page
    complains about. */
async function open(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'prefs', mode: 'light', show, ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main').or(page.getByRole('dialog')).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const pages = [
  'Preferences', 'PreferencesOff', 'PreferencesUnasked', 'PreferencesLook',
  'Backups', 'BackupsTrouble', 'BackupsSame', 'BackupsNone', 'LookInside', 'BarTest', 'BarPractice',
  'History', 'HistoryAll', 'Trash', 'TrashNothing',
]
const dialogs = [
  'TellMe', 'TellMeOff', 'GoBack', 'GoBackCounting', 'GoBackFailed',
  'HistoryChanged', 'HistoryChangedText', 'HistoryChangedMany', 'TrashEmpty',
]

for (const mode of ['light', 'dark'] as const) {
  test(`${mode}: every screen can be read, also in the smallest window`, async ({ page }) => {
    test.slow() // axe looks at each of them
    for (const [width, height] of [[1440, 900], [960, 640]] as const) {
      await page.setViewportSize({ width, height })
      for (const show of [...pages, ...dialogs]) {
        await test.step(`${show}, ${String(width)}`, async () => {
          const said = await open(page, show, { mode })
          await expectNoBarriers(page, dialogs.includes(show) ? '.dialog-frame' : undefined)
          // Nothing stands out at the right, where nobody would find it.
          const wide = await page.evaluate(() =>
            [...document.querySelectorAll('main, .prefs-scroll, .past-scroll, .thrown-scroll, .empty-scroll, .dialog-body')].filter(
              (one) => one.scrollWidth > one.clientWidth,
            ).length,
          )
          expect(wide).toBe(0)
          expect(said).toEqual([])
          page.removeAllListeners()
        })
      }
    }
  })
}

test('a name is saved when its field is left, and an empty one never', async ({ page }) => {
  await open(page, 'Preferences')
  const name = page.getByRole('textbox', { name: 'Your name' })
  await name.fill('   ')
  await name.press('Tab')
  await expect(page.getByText('Your agents have to call you something. Write a name.')).toBeVisible()
  await name.press('Escape')
  await expect(name).toHaveValue('Sam')
  await name.fill('Robin ')
  await name.press('Tab')
  await expect(name).toHaveValue('Robin')
})

test('what the Mac tells is chosen by the keyboard, and is off while nothing answers', async ({ page }) => {
  await open(page, 'Preferences')
  const finished = page.getByRole('switch', { name: 'Somebody finished an issue' })
  await expect(finished).not.toBeChecked()
  await finished.focus()
  await page.keyboard.press('Space')
  await expect(finished).toBeChecked()

  await open(page, 'Preferences', { off: '' })
  await finished.focus()
  await page.keyboard.press('Space')
  await expect(finished).not.toBeChecked()
  await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
})

test('the Mac isn’t asked before a yes, and Esc is no yes', async ({ page }) => {
  await open(page, 'TellMe')
  const ask = page.getByRole('dialog', { name: 'Should your Mac tell you when an agent needs you?' })
  await expect(ask).toContainText('agent-b got stuck')
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(page.getByText('The Mac would ask now.')).toHaveCount(0)
})

test('going back says what is lost and what is kept, before anything can happen', async ({ page }) => {
  await open(page, 'GoBackCounting')
  const ask = page.getByRole('dialog', { name: /^Go back to / })
  await expect(ask).toContainText('Counting what happened since then…')
  await expect(ask.getByRole('button', { name: /^Go back to / })).toBeDisabled()

  await open(page, 'GoBack')
  await expect(ask).toContainText('What happened since then isn’t in it: 2 new issues, 9 comments and 31 other changes.')
  await expect(ask).toContainText('You can come back. Nonlinear first makes a backup of how it is now.')
  await expect(ask).toContainText('“Nonlinear before December 26”')
  await expect(ask).toContainText('7 agents are working now. Their claims end, and Nonlinear tells them why.')
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(page.getByText('It would go back now.')).toHaveCount(0)

  await open(page, 'GoBack')
  await ask.getByRole('button', { name: /^Go back to / }).click()
  await expect(page.getByText('It would go back now.')).toBeVisible()
})

test('only the window of a backup leads back to it', async ({ page }) => {
  const back = page.getByRole('button', { name: 'Go back to this backup…' })
  await open(page, 'LookInside')
  await expect(page.getByText('You can look at everything in it, and change nothing.')).toBeVisible()
  await expect(back).toBeVisible()
  for (const show of ['BarTest', 'BarPractice']) {
    await open(page, show)
    await expect(page.getByRole('region', { name: 'Which copy this is' })).toBeVisible()
    await expect(back).toHaveCount(0)
  }
})

test('all backups can be seen, and the button for that keeps the focus', async ({ page }) => {
  await open(page, 'Backups')
  const hours = page.getByRole('region', { name: 'Every hour' })
  await expect(hours.getByRole('listitem')).toHaveCount(3)
  const more = hours.getByRole('button', { name: /^\d+ more from / })
  const hidden = parseInt((await more.textContent()) ?? '')
  expect(hidden).toBeGreaterThan(30)
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(hours.getByRole('listitem')).toHaveCount(3 + hidden)
  await expect(hours.getByRole('button', { name: 'Show fewer' })).toBeFocused()
})

test('the history has an Undo only for what can be taken back, and says why not for the rest', async ({ page }) => {
  await open(page, 'History')
  const lines = page.getByRole('listitem')
  const line = (words: string) => lines.filter({ hasText: words })
  await expect(line('agent-a claimed it').getByRole('button')).toHaveCount(0)
  await expect(line('agent-a claimed it')).toContainText('Can’t be undone')
  await expect(line('agent-a added a label')).toContainText('Taken back')
  await expect(page.getByText('can’t be undone, because an agent went on from there.')).toBeVisible()
  await expect(page.getByText('What is new can’t be undone. Put it in the trash instead.')).toBeVisible()

  await line('You changed the priority').first().getByRole('button', { name: 'Undo: You changed the priority' }).focus()
  await page.keyboard.press('Enter')
  await expect(line('You changed the priority').first()).toContainText('Taken back')
})

test('the history of everything names the issue of each line, and shows whose lines are asked for', async ({ page }) => {
  await open(page, 'HistoryAll')
  const lines = page.locator('.past-line')
  await expect(lines).toHaveCount(12)
  await expect(lines.getByRole('link', { name: /^TST-\d+ / })).toHaveCount(12)
  await page.getByRole('radio', { name: 'You' }).click()
  await expect(lines).toHaveCount(3)
  await page.getByRole('radio', { name: 'Agents' }).click()
  await expect(lines).toHaveCount(8)
})

test('what has changed since is shown beside the old value, and Esc keeps what is there', async ({ page }) => {
  await open(page, 'HistoryChanged')
  const ask = page.getByRole('alertdialog', { name: 'The priority has changed since then' })
  await expect(ask.getByRole('button', { name: /^Keep Medium/ })).toBeVisible()
  await expect(ask.getByRole('button', { name: /^Put back Urgent/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(page.getByText('It would be taken back anyway.')).toHaveCount(0)
})

test('nothing in the trash is ticked at first, and only what is ticked goes, after the word', async ({ page }) => {
  await open(page, 'Trash')
  await page.getByRole('button', { name: 'Empty the trash' }).click()
  const ask = page.getByRole('dialog', { name: 'Remove these for good?' })
  await expect(ask.getByRole('checkbox')).toHaveCount(6)
  await expect(ask.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(ask).toContainText('This can’t be undone.')
  const word = ask.getByRole('textbox', { name: 'Type remove to go on' })
  await word.fill('remove')
  await expect(ask.getByRole('button', { name: 'Nothing is ticked' })).toBeDisabled()

  await ask.getByRole('checkbox', { name: /^TST-16/ }).press('Space')
  await ask.getByRole('checkbox', { name: /^Maybe later/ }).press('Space')
  const go = ask.getByRole('button', { name: 'Remove 2 things for good' })
  await expect(go).toBeEnabled()
  await word.fill('remov')
  await expect(go).toBeDisabled()
  await word.press('Enter')
  await word.fill('remove')
  await go.click()
  await expect(page.getByText('These would go: issue TST-16, label 4', { exact: true })).toBeVisible()

  // Opened again it starts anew.
  await page.getByRole('button', { name: 'Empty the trash' }).click()
  await expect(ask.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(word).toHaveValue('')
})
