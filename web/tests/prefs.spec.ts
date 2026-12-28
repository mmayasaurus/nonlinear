import { expect, test, type Page } from '@playwright/test'
import { usualLook } from '../src/theme/look.ts'
import { expectNoBarriers, heldIn, palettes, sayHeld } from './gallery.ts'

/** Opens one of the screens in `src/gallery/prefs.tsx`, and gives back what the page
    complains about. A press that was held back is printed, so that nobody looks for long why
    a click did nothing. */
async function open(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  if (!listening.has(page)) await sayHeld(page)
  listening.add(page)
  page.on('console', (message) => {
    const line = `${message.type()}: ${message.text()}`
    if (heldIn([line]).length > 0) console.log(`    ${message.text()}`)
    else said.push(line)
  })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'prefs', mode: 'light', show, ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main').or(page.getByRole('dialog')).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const listening = new WeakSet<Page>()

/** Nothing of this kind was asked for. It looks at once: a toast goes away by itself, so whoever
    waits for that sees nothing wrong. */
async function expectNotSaid(page: Page, words: string | RegExp) {
  expect(await page.getByText(words).count()).toBe(0)
}

const pages = [
  'Preferences', 'PreferencesOff', 'PreferencesUnasked', 'PreferencesLook',
  'Backups', 'BackupsTrouble', 'BackupsSame', 'BackupsNone', 'LookInside', 'BarTest', 'BarPractice',
  'History', 'HistoryAll', 'Trash', 'TrashNothing',
  'StartYou', 'StartTeam', 'StartTeamRefused', 'StartBackup', 'StartBackupFolder', 'StartAgent', 'StartNon',
]
const dialogs = [
  'TellMe', 'TellMeOff', 'GoBack', 'GoBackCounting', 'GoBackFailed', 'KeptCopies',
  'HistoryChanged', 'HistoryChangedText', 'HistoryChangedMany', 'TrashEmpty',
]

// The usual theme each time, and all of them with `THEMES=all`. That takes about four minutes.
const looks = palettes.filter(({ theme }) => theme === usualLook.theme || process.env['THEMES'] === 'all')
for (const { theme, mode } of looks) {
  test(`${theme}, ${mode}: every screen can be read, also in the smallest window`, async ({ page }) => {
    test.slow() // axe looks at each of them
    for (const [width, height] of [[1440, 900], [960, 640]] as const) {
      await page.setViewportSize({ width, height })
      for (const show of [...pages, ...dialogs]) {
        await test.step(`${show}, ${String(width)}`, async () => {
          const said = await open(page, show, { theme, mode })
          await expectNoBarriers(page, dialogs.includes(show) ? '.dialog-frame' : undefined)
          // Nothing stands out at the right, where nobody would find it.
          const wide = await page.evaluate(() =>
            [...document.querySelectorAll('main, .prefs-scroll, .past-scroll, .thrown-scroll, .empty-scroll, .start-scroll, .dialog-body')].filter(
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
  await expect(name).toHaveValue('Fred')
  await name.fill('Fred B ')
  await name.press('Tab')
  await expect(name).toHaveValue('Fred B')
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
  await expectNotSaid(page, 'The Mac would ask now.')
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
  await expectNotSaid(page, 'It would go back now.')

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
  await expectNotSaid(page, 'It would be taken back anyway.')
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

test('the first start goes on by Enter, and only the first step can’t be left for later', async ({ page }) => {
  await open(page, 'StartYou')
  await expect(page.getByRole('textbox', { name: 'What should your agents call you?' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Do this later' })).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expectNotSaid(page, /^It would go on with/)
  await page.keyboard.type(' Fred ')
  await page.keyboard.press('Enter')
  await expect(page.getByText('It would go on with "Fred"')).toBeVisible()
  for (const show of ['StartTeam', 'StartBackup', 'StartAgent']) {
    await open(page, show)
    await page.getByRole('button', { name: 'Do this later' }).click()
    await expect(page.getByText('It would go on without this.')).toBeVisible()
  }
})

test('what the issues of a team begin with goes by its name, until somebody writes something else', async ({ page }) => {
  await open(page, 'StartTeam')
  const begins = page.getByRole('textbox', { name: 'What do its issues begin with?' })
  await page.keyboard.type('Recipe book')
  await expect(begins).toHaveValue('REC')
  await expect(page.getByText('The first one will be called REC-1.')).toBeVisible()
  await begins.fill('1st')
  await expect(page.getByText('That can’t be used.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await begins.fill('tst')
  await page.getByRole('textbox', { name: 'What is it called?' }).fill('Another name')
  await expect(begins).toHaveValue('TST')
  await page.keyboard.press('Enter')
  await expect(page.getByText('{"name":"Another name","prefix":"TST"}')).toBeVisible()

  // What a team is stands behind the little "i", and not in the open.
  await expectNotSaid(page, /A team holds projects/)
  await page.getByRole('button', { name: 'What a team is' }).click()
  await expect(page.getByRole('dialog', { name: 'What a team is' })).toHaveText('A team holds projects and issues that belong together.')
})

test('a second folder is chosen before it is used, and one on the same disk is warned about', async ({ page }) => {
  await open(page, 'StartBackupFolder')
  await expect(page.getByRole('radio', { name: /^Another folder/ })).toBeChecked()
  await page.getByRole('button', { name: 'Choose a folder…', exact: true }).click()
  await expect(page.getByText('This folder is on the same disk as the first one. If that disk breaks, both are gone.')).toBeVisible()
  await page.getByRole('button', { name: 'Use this folder' }).click()
  await expect(page.getByText('{"folder":"/Volumes/Copies/Nonlinear"}')).toBeVisible()
})

test('the first agent has a name before it is added, and the link for non can be left out', async ({ page }) => {
  await open(page, 'StartNon')
  await expect(page.getByRole('button', { name: 'Add this agent' })).toBeDisabled()
  await page.keyboard.type('agent-a')
  await page.getByRole('checkbox', { name: /^Let your agents find Nonlinear/ }).press('Space')
  await page.getByRole('button', { name: 'Add agent-a' }).click()
  await expect(page.getByText('"program":"claude","linkNon":false')).toBeVisible()
})

test('what somebody changed in the copies of a backup is named before its window closes', async ({ page }) => {
  await open(page, 'KeptCopies')
  const ask = page.getByRole('dialog', { name: 'What you changed here is kept' })
  await expect(ask).toContainText('You unpacked or changed 3 files')
  await expect(ask).toContainText('/tmp/nonlinear-looked/copies')
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expectNotSaid(page, 'This window would close.')
})
