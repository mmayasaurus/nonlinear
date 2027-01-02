import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, palettes, pointAt, press, sayHeld, twice, twoPalettes, openGallery } from './gallery.ts'
import { isOnlySlow } from './said.ts'

/** Opens one of the screens in `src/gallery/prefs.tsx`, and gives back what the page
    complains about. A press that was held back is printed, so that nobody looks for long why
    a click did nothing. */
async function open(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  let said = listening.get(page)
  if (!said) {
    const heard: string[] = []
    said = heard
    listening.set(page, heard)
    await sayHeld(page)
    page.on('console', (message) => {
      if (isOnlySlow(message)) return
      const line = `${message.type()}: ${message.text()}`
      if (heldIn([line]).length === 0) heard.push(line)
      else if (!quiet.has(page)) console.log(`    ${message.text()}`)
    })
    page.on('pageerror', (error) => heard.push(`error: ${error.message}`))
  }
  said.length = 0
  const query = new URLSearchParams({ only: 'prefs', mode: 'light', show, ...more })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main').or(page.getByRole('dialog')).or(page.getByRole('alertdialog')).first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

/** What each page has complained about since it opened something. */
const listening = new WeakMap<Page, string[]>()
/** Where presses are held back on purpose, nobody has to read each one. */
const quiet = new WeakSet<Page>()

/** The same, and then the clock of the page stands still. It only goes on by
    `page.clock.runFor`, so the times of a test are those of the page, however busy the Mac is. */
async function openStill(page: Page, show: string, more: Record<string, string> = {}): Promise<string[]> {
  quiet.add(page)
  await page.clock.install()
  const said = await open(page, show, more)
  await page.clock.pauseAt(Date.now() + 60_000)
  return said
}

/** What the screen asked for so far, in order. */
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: string[] }).asked)
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

/** The pointer goes to one end of something: two buttons of two steps can lie over each other
    only in part. */
async function pointAtEnd(page: Page, name: string, end: 'left' | 'right') {
  const box = await button(page, name).boundingBox()
  if (!box) throw new Error(`"${name}" is not on the page.`)
  await page.mouse.move(end === 'left' ? box.x + 6 : box.x + box.width - 6, box.y + box.height / 2)
}

/** Two presses of one hand, this far apart in milliseconds. The server takes less and more. */
const gaps = [30, 300, 700, 1400]

/** Lets whatever is opening or closing finish. A window that is on its way out still counts as
    visible, so every check that something stays open waits for this first. */
async function settled(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((one) => one.effect?.getComputedTiming().endTime !== Infinity)
        .map((one) => one.finished.catch(() => undefined)),
    ),
  )
}

/** Nothing of this kind was asked for. It looks at once: a toast goes away by itself, so whoever
    waits for that sees nothing wrong. */
async function expectNotSaid(page: Page, words: string | RegExp) {
  expect(await page.getByText(words).count()).toBe(0)
}

/** All of it can be seen: nothing lies over it, and no edge of what scrolls cuts it off. What is
    scrolled away counts as visible otherwise. */
async function expectInSight(one: Locator) {
  await expect(one).toBeVisible()
  const seen = await one.evaluate((at) => {
    const { left, right, top, bottom } = at.getBoundingClientRect()
    return [top + 2, (top + bottom) / 2, bottom - 2].every((y) => at.contains(document.elementFromPoint((left + right) / 2, y)))
  })
  expect(seen).toBe(true)
}

// Screens already checked in real-preferences.spec.ts (Preferences, PreferencesLook, History,
// HistoryAll, Trash, StartYou, StartTeam, StartBackup, StartAgent) aren't repeated here.
const pages = [
  'PreferencesOff', 'PreferencesUnasked',
  'Backups', 'BackupsTrouble', 'BackupsSame', 'BackupsNone', 'BackupsFewHours', 'BackupsCopyFailed', 'LookInside', 'BarTest', 'BarPractice',
  'HistorySteps', 'HistoryOneSteps', 'HistoryLoading', 'TrashNothing',
  'StartTeamRefused', 'StartBackupFolder', 'StartAccounts', 'StartAccountsSigningIn', 'StartAccountsLooking', 'StartNon',
]
const dialogs = [
  'TellMe', 'TellMeOff', 'GoBack', 'GoBackCounting', 'GoBackUnknown', 'GoBackFailed', 'KeptCopies',
  'HistoryChanged', 'HistoryChangedText', 'HistoryChangedMany', 'HistoryChangedClaim', 'HistoryChangedStuck', 'TrashEmpty', 'TrashDrafts',
]

// One light and one dark palette, and all of them with `THEMES=all`.
//
// All tests of a browser run one after the other on GitHub, so this walk looks at each screen
// once in each look: axe reads it in the light at full size and in the dark in the smallest
// window, and the other size is only measured, without loading the screen again. So the usual
// run doesn't read the light side in the smallest window, nor the dark one at full size. With
// `THEMES=all` axe reads every screen at both sizes in every look. That takes some minutes.
const isAll = process.env['THEMES'] === 'all'
const looks = isAll ? palettes : twoPalettes
const sizes = { full: { width: 1440, height: 900 }, smallest: { width: 960, height: 640 } }

/** Nothing stands out at the right, where nobody would find it. */
async function expectNothingAtTheSide(page: Page) {
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll('main, .prefs-scroll, .past-scroll, .thrown-scroll, .empty-scroll, .start-scroll, .dialog-body')].filter(
      (one) => one.scrollWidth > one.clientWidth,
    ).length,
  )
  expect(wide).toBe(0)
}

for (const { theme, mode } of looks) {
  test(`${theme}, ${mode}: every screen can be read, and nothing stands out at the side in the smallest window`, async ({ page }) => {
    test.slow() // axe looks at each of them
    const [first, second] = mode === 'light' ? [sizes.full, sizes.smallest] : [sizes.smallest, sizes.full]
    const onlyColors = mode === 'dark' && !isAll
    for (const show of [...pages, ...dialogs]) {
      await test.step(show, async () => {
        const inside = dialogs.includes(show) ? '.dialog-frame' : undefined
        await page.setViewportSize(first)
        const said = await open(page, show, { theme, mode })
        await expectNoBarriers(page, inside, { onlyColors })
        await expectNothingAtTheSide(page)
        await page.setViewportSize(second)
        if (isAll) await expectNoBarriers(page, inside)
        await expectNothingAtTheSide(page)
        expect(said).toEqual([])
      })
    }
  })
}

/** A key as an input method leaves it: the Enter that takes a word, the Esc that takes a
    proposal back. */
const played = (one: Locator, key: string, more: { keyCode: number; isComposing?: boolean }) =>
  one.evaluate((at, [name, init]) => at.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })), [key, more] as const)

test('a name is a draft until the server has it: a no, an empty name and a server that is away lose nothing', async ({ page }) => {
  await open(page, 'Preferences')
  const name = page.getByRole('textbox', { name: 'Your name' })
  const saved = page.locator('.prefs-saved')
  await expect(saved).toHaveText('Everything is saved')
  // An empty name is never sent, and "saved" isn't said beside it.
  await name.fill('   ')
  await name.press('Tab')
  await expect(page.getByText('Enter a name for your agents to use.')).toBeVisible()
  await expect(saved).toHaveText('Your name isn’t saved yet')
  await name.press('Enter')
  expect(await asked(page)).toEqual([])
  await name.press('Escape')
  await expect(name).toHaveValue('Owner')
  await expect(saved).toHaveText('Everything is saved')

  // The Enter that takes a word of an input method saves no half name, and its Esc throws nothing away.
  await name.fill('ふれ')
  await played(name, 'Enter', { keyCode: 229 })
  await played(name, 'Enter', { keyCode: 13, isComposing: true })
  await played(name, 'Escape', { keyCode: 229 })
  await expect(name).toHaveValue('ふれ')
  expect(await asked(page)).toEqual([])

  // Enter saves, and so does leaving the field.
  await name.fill('Owner B')
  await name.press('Enter')
  await expect(saved).toHaveText('Everything is saved')
  await name.fill('Owner C')
  await name.press('Tab')
  await expect(name).toHaveValue('Owner C')
  expect(await asked(page)).toEqual(['name "Owner B"', 'name "Owner C"'])

  // Nonlinear goes away while somebody types: what was typed stays, and nothing says "saved".
  await name.fill('Owner D')
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await name.press('Tab')
  await expect(name).toHaveValue('Owner D')
  await expect(saved).toHaveText('Your name isn’t saved yet')

  // The server says no: the name that was typed is still there, with the server's words.
  await open(page, 'Preferences', { refuses: '' })
  // It is the same name with a space behind it, which is cut off before it is sent.
  await name.fill('agent-a ')
  await name.press('Enter')
  await expect(name).toHaveValue('agent-a ')
  const no = page.getByText('It wasn’t saved. An agent is called that already. Take another name.')
  await expect(no).toBeVisible()
  await expect(saved).toHaveText('Your name wasn’t saved')
  // That was said of this name, and not of the next one that somebody types.
  await page.keyboard.press('Backspace')
  await page.keyboard.type('b')
  await expect(saved).toHaveText('Your name isn’t saved yet')
  await expect(no).toHaveCount(0)

  // The page beside it doesn't say "saved" either.
  await open(page, 'PreferencesLook', { written: '' })
  await expect(saved).toHaveText('Your name wasn’t saved')

  // A switch that wasn't saved is said first: nothing else on the page says so.
  await open(page, 'Preferences', { saving: 'failed' })
  await name.fill('Owner B')
  await expect(name).toHaveValue('Owner B')
  await expect(saved).toHaveText('The last change wasn’t saved')
})

test('each switch of General and Notifications sets what it says, and all of them are off while nothing answers', async ({ page }) => {
  await open(page, 'PreferencesNotices')
  const finished = page.getByRole('switch', { name: 'Issue completed' })
  await expect(finished).not.toBeChecked()
  await finished.focus()
  await page.keyboard.press('Space')
  await expect(finished).toBeChecked()
  await page.getByRole('switch', { name: 'Agent stuck' }).press('Space')
  expect(await asked(page)).toEqual(['tell finished true', 'tell stuck false'])
  await open(page, 'Preferences')
  await page.getByRole('switch', { name: 'Open at login' }).press('Space')
  await button(page, 'Link non').click()
  expect(await asked(page)).toEqual(['at login true', 'link non'])
  // What the command is stands behind its "i".
  await expectNotSaid(page, 'Agents use this command to connect to Nonlinear.')

  await open(page, 'PreferencesNotices', { off: '' })
  await finished.focus()
  await page.keyboard.press('Space')
  await expect(finished).not.toBeChecked()
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toEqual([])

  // Before the Mac has said whether Nonlinear starts with it, nobody can set it.
  await open(page, 'Preferences', { login: 'unknown' })
  const atLogin = page.getByRole('switch', { name: 'Open at login' })
  await atLogin.focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('tooltip')).toHaveText('Waiting for your Mac to confirm this setting')
  expect(await asked(page)).toEqual([])
})

test('Notifications says whether the Mac shows them', async ({ page }) => {
  await openStill(page, 'PreferencesUnasked')
  const says = page.getByRole('region', { name: 'Mac notifications' })
  await expect(says).toContainText('Your Mac hasn’t asked for permission.')
  await button(page, 'Request permission…').focus()
  await page.keyboard.press('Enter')
  expect(await asked(page)).toEqual(['mac unasked'])
  // The Mac allows it now: the row says so, and its button keeps the focus.
  await page.evaluate(() => window.dispatchEvent(new Event('mac-allows')))
  await expect(says).toContainText('Allowed on this Mac')
  await page.clock.runFor(50)
  await expect(button(page, 'Open System Settings…')).toBeFocused()

  await open(page, 'PreferencesOff')
  await expect(says).toContainText('Notifications for Nonlinear are off in macOS System Settings.')
  await button(page, 'Open System Settings…').click()
  expect(await asked(page)).toEqual(['mac off'])
})

test('the look is what was picked: light or dark, the theme and the height of a row', async ({ page }) => {
  await open(page, 'PreferencesLook')
  await page.getByRole('radio', { name: 'Dark', exact: true }).click()
  await page.getByRole('radio', { name: 'Compact' }).click()
  const said = await asked(page)
  expect((JSON.parse((said[0] ?? '').replace(/^look /, '')) as { mode: string }).mode).toBe('dark')
  expect(said.slice(1)).toEqual(['row height compact'])
  // The second theme of the list, and the page wears it.
  const themes = page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio')
  await themes.nth(1).focus()
  await page.keyboard.press('Space')
  await expect(themes.nth(1)).toBeChecked()
  const picked = JSON.parse(((await asked(page)).at(-1) ?? '').replace(/^look /, '')) as { theme: string; mode: string }
  expect(picked.mode).toBe('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', `${picked.theme}-dark`)

  await open(page, 'PreferencesLook', { off: '' })
  await page.getByRole('radio', { name: 'Compact' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toEqual([])
})

test('the Mac isn’t asked before a yes, and each answer of both windows does what it says', async ({ page }) => {
  await open(page, 'TellMe')
  const ask = page.getByRole('dialog', { name: 'Get a notification on this Mac when an agent needs you?' })
  await expect(ask).toContainText('agent-b got stuck')
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  expect(await asked(page)).toEqual(['not now'])
  await open(page, 'TellMe')
  await ask.getByRole('button', { name: 'Request permission' }).click()
  expect(await asked(page)).toEqual(['ask'])

  // The Mac took it for a no. Its settings open, and this stays open meanwhile.
  await open(page, 'TellMeOff')
  const off = page.getByRole('dialog', { name: 'Notifications are off' })
  await off.getByRole('button', { name: 'Open System Settings' }).click()
  await settled(page)
  await expect(off).toBeVisible()
  await off.getByRole('button', { name: 'Leave it off' }).click()
  await expect(off).toHaveCount(0)
  expect(await asked(page)).toEqual(['open settings', 'leave it off'])
})

test('going back needs a new press when the counts change under a finger or a key', async ({ page }) => {
  await openStill(page, 'GoBack')
  const ask = page.getByRole('dialog', { name: /^Restore the backup from / })
  const go = ask.getByRole('button', { name: /^Restore backup from / })
  await settled(page)
  for (const [key, count] of [['Enter', 10], ['Space', 11], ['pointer', 12]] as const) {
    await page.clock.runFor(1500)
    await pointAt(page, go)
    await go.focus()
    if (key === 'pointer') await page.mouse.down()
    else await page.keyboard.down(key)
    await page.evaluate(() => window.dispatchEvent(new Event('another-comment')))
    await expect(ask).toContainText(`${String(count)} comments`)
    await page.clock.runFor(1500)
    if (key === 'pointer') await page.mouse.up()
    else await page.keyboard.up(key)
    expect(await asked(page)).toEqual([])
  }
  await page.clock.runFor(1500)
  await go.press('Enter')
  expect(await asked(page)).toEqual(['go back {"issues":2,"comments":12,"others":31}'])
})

test('going back says what is lost and what is kept, and nothing can stop or repeat it halfway', async ({ page }) => {
  await open(page, 'GoBackCounting')
  const ask = page.getByRole('dialog', { name: /^Restore the backup from / })
  const go = ask.getByRole('button', { name: /^Restore backup from / })
  await expect(ask).toContainText('Counting changes since this backup…')
  await expect(go).toBeDisabled()

  await openStill(page, 'GoBack', { wait: '200' })
  await expect(ask).toContainText('This backup doesn’t include these later changes: 2 new issues, 9 comments and 31 other changes.')
  await expect(ask).toContainText('Nonlinear backs up your current database first.')
  await expect(ask).toContainText('“Nonlinear before December 26”')
  await expect(ask).toContainText('7 agents are working now. Their claims end, and Nonlinear tells them why.')
  // A press beside it is no answer, and Esc is a no. A window that is still coming up takes
  // no press beside it anyway, so this waits until it is there.
  await settled(page)
  await page.mouse.move(40, 300)
  await page.mouse.click(8, 8)
  await page.clock.runFor(50)
  await settled(page)
  await expect(ask).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  expect(await asked(page)).toEqual([])

  // The yes says which numbers it was for. While it goes back, nothing closes it or sends it again.
  await openStill(page, 'GoBack', { wait: '200' })
  await go.focus()
  await page.keyboard.press('Enter')
  await page.clock.runFor(210)
  const going = ask.getByRole('button', { name: 'Restoring…' })
  await expect(going).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await settled(page)
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  await expect(ask).toBeVisible()
  expect(await asked(page)).toEqual(['go back {"issues":2,"comments":9,"others":31}'])

  // Why it failed is said in the server's words, and whether something was changed.
  await open(page, 'GoBackFailed')
  await expect(ask.getByRole('alert')).toHaveText(
    'Restore failed. Nothing changed. There is no room on the disk for another backup. Free up some space, then try again.',
  )
  await open(page, 'GoBackHalfway')
  await expect(ask.getByRole('alert')).toContainText('The restore failed after it started. Start Nonlinear again.')

  // While Nonlinear doesn't answer, no yes is sent.
  await open(page, 'GoBack')
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await go.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toEqual([])
})

test('only the window of a backup leads back to it, and closing it is no going back', async ({ page }) => {
  const back = page.getByRole('button', { name: 'Restore this backup…' })
  await open(page, 'LookInside')
  await expect(page.getByText('You can view everything in this backup. It’s read-only.')).toBeVisible()
  await expect(back).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  expect(await asked(page)).toEqual(['close window'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  for (const show of ['BarTest', 'BarPractice']) {
    await open(page, show)
    await expect(page.getByRole('region', { name: 'Copy type' })).toBeVisible()
    await expect(back).toHaveCount(0)
  }
})

test('the page of the backups says what is wrong and what each button does, and keeps the focus when something goes', async ({ page }) => {
  // A second folder on the same disk, and something that is left over.
  await openStill(page, 'BackupsSame', { wait: '50' })
  const now = page.locator('.backups-now')
  await expect(now).toHaveAttribute('data-state', 'warned')
  await expect(now).toContainText('Backups on this Mac are working. Both folders are on the same disk.')
  await button(page, 'Remove unfinished copy').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  await expect(page.getByText('Incomplete restore')).toHaveCount(0)
  expect(await asked(page)).toEqual(['take away'])
  // The box is gone. The list above it has the focus, and no button.
  await expect(page.getByRole('list', { name: 'Backup locations' })).toBeFocused()
  await button(page, 'Choose…').click()
  await button(page, 'Show in Finder').click()
  expect(await asked(page)).toEqual(['take away', 'choose second', 'show in Finder'])

  // The last backup failed: no green mark, the server's words, and a way to try again.
  await open(page, 'BackupsTrouble')
  await expect(now).toHaveAttribute('data-state', 'trouble')
  await expect(now).toContainText('The last backup failed. Your previous backups are still available.')
  await expect(page.getByText('Free up disk space. Check that you can write to the "backups" folder')).toBeVisible()
  // A disk that has been away for two days is trouble. One that was there yesterday isn't.
  await expect(page.getByText('Folder unavailable')).toBeVisible()
  await button(page, 'Try again').click()
  expect(await asked(page)).toEqual(['back up'])
  await open(page, 'BackupsAwayToday')
  await expect(page.getByText('The disk is disconnected.')).toBeVisible()
  await expectNotSaid(page, 'Folder unavailable')
  await expect(now).toHaveAttribute('data-state', 'fine')
  // The disk stays away into the next day without anyone reopening Preferences.
  await page.clock.fastForward('02:00:00')
  await expect(now).toHaveAttribute('data-state', 'warned')
  await expect(page.getByText('Folder unavailable')).toBeVisible()

  // The copy to the second folder failed: "working" doesn't stand beside a green mark.
  await open(page, 'BackupsCopyFailed')
  await expect(now).toHaveAttribute('data-state', 'warned')
  await expect(now).toContainText('Backups on this Mac are working. The last copy to the second folder failed.')
  await expect(page.getByText('The disk “Old photos” is full.')).toBeVisible()
})

test('all backups can be seen and told apart, and the one that is pressed is the one that opens', async ({ page }) => {
  await open(page, 'Backups')
  const hours = page.getByRole('region', { name: 'Every hour' })
  await expect(hours.getByRole('listitem')).toHaveCount(3)
  const more = hours.getByRole('button', { name: '21 more from today and yesterday' })
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(hours.getByRole('listitem')).toHaveCount(24)
  await expect(hours.getByRole('button', { name: 'Show fewer' })).toBeFocused()

  // A Mac that is on for three hours a day keeps what is a week old by the hour still.
  await open(page, 'BackupsFewHours')
  const days = page.getByRole('region', { name: 'Every day' })
  // How many there are, and not how many days: two of them are of one day.
  await hours.getByRole('button', { name: /^21 more, back to / }).click()
  await days.getByRole('button', { name: '30 more', exact: true }).click()
  await page.getByRole('region', { name: 'Every month' }).getByRole('button', { name: /^\d more$/ }).click()
  const names = await page.getByRole('button', { name: /^Preview backup, / }).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? ''))
  expect(names).toHaveLength(58)
  expect(new Set(names).size).toBe(names.length)
  // Two of one day have their time, by the day and by the month. One that is alone has none.
  const namesIn = (group: string) =>
    page.getByRole('region', { name: group }).getByRole('button', { name: /^Preview backup, / }).evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? ''))
  const withTime = (all: string[]) => all.filter((name) => /, \d+:\d\d [AP]M$/.test(name))
  expect(withTime(await namesIn('Every day'))).toHaveLength(2)
  expect(withTime(await namesIn('Every month'))).toHaveLength(2)
  expect((await namesIn('Every day')).filter((name) => /^Preview backup, \w+day, \w+ \d+$/.test(name)).length).toBeGreaterThan(27)

  // The next backup is made, and the list shows three: the line with the focus goes. The one
  // before it has the focus then, and Enter opens nothing.
  await open(page, 'Backups')
  await hours.getByRole('button', { name: /^Preview backup, / }).nth(2).focus()
  const above = await hours.getByRole('listitem').nth(1).innerText()
  await page.evaluate(() => window.dispatchEvent(new Event('backed-up')))
  await expect(hours.getByRole('listitem').nth(2)).toHaveText(above, { useInnerText: true })
  await expect(hours.getByRole('listitem').nth(2)).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await asked(page)).toEqual([])

  // The second one of the list opens, not the first.
  await open(page, 'BackupsFewHours')
  await hours.getByRole('button', { name: /^Preview backup, / }).nth(1).click()
  expect(await asked(page)).toEqual(['look inside -300'])
  await expect(hours.getByRole('listitem').nth(1).getByRole('button')).toHaveText('Opening…')
})

test('the history has an Undo only for what can be taken back, says why not for the rest, and leaves the focus on the line', async ({ page }) => {
  await openStill(page, 'History', { wait: '50' })
  const lines = page.locator('.past-line')
  const line = (words: string) => lines.filter({ hasText: words })
  await expect(line('agent-a claimed it').getByRole('button')).toHaveCount(0)
  await expect(line('agent-a claimed it')).toContainText('Can’t be undone')
  await expect(line('agent-a added a label')).toContainText('Taken back')
  await expect(page.getByText('You can’t undo claims, answers, final checks, or proof because an agent has continued the work.')).toBeVisible()
  await expect(page.getByText('You can’t undo creation. Move the new item to Trash instead.')).toBeVisible()

  // The second line that can be taken back, by the keyboard. Taking it back writes a line of
  // its own on top, so the line is looked up by its number.
  const second = lines.filter({ has: page.getByRole('button', { name: /^Undo: / }) }).nth(1)
  const key = (await second.getAttribute('data-key')) ?? ''
  await second.getByRole('button').focus()
  await page.keyboard.press('Enter')
  // While it works on it, Enter does nothing more.
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  const taken = page.locator(`.past-line[data-key="${key}"]`)
  await expect(taken).toContainText('agent-a changed the priority')
  await expect(taken).toContainText('Taken back')
  expect(await asked(page)).toEqual([`undo ${key}`])
  // Its button is gone. The line itself has the focus, and no button of another line.
  await expect(taken).toBeFocused()

  // Two on their way: the first one can't be sent again while the second one goes.
  const undos = lines.getByRole('button', { name: /^Undo: / })
  await openStill(page, 'History', { wait: '200' })
  for (const i of [0, 1, 0, 1]) {
    await undos.nth(i).focus()
    await page.keyboard.press('Enter')
  }
  expect(await asked(page)).toHaveLength(2)
  await page.clock.runFor(210)
  await expect(lines.filter({ hasText: 'Taken back' })).toHaveCount(3)

  // At midnight "Today" becomes "Yesterday", and whoever is on a line stays on it.
  const still = lines.filter({ has: page.getByRole('button', { name: /^Undo: / }) }).nth(1).getByRole('button')
  await still.focus()
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await page.clock.fastForward('24:00:00')
  await expect(page.getByRole('heading', { name: 'Today' })).toHaveCount(0)
  await expect(still).toBeFocused()

  // While Nonlinear doesn't answer nothing is taken back, and a no from the server is said.
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toHaveLength(2)
  // It is in sight far down in a long history too, and the focus stays where it was.
  await page.setViewportSize(sizes.smallest)
  await openStill(page, 'History', { wait: '50', refuses: '', many: '' })
  await undos.nth(30).focus()
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  await expect(page.getByRole('alert')).toHaveText('Couldn’t undo this change. TST-14 is in Trash. Restore it first.')
  await expectInSight(page.getByRole('alert'))
  await expect(undos.nth(30)).toBeFocused()
})

test('an undo that takes back more than its line says so, and asks first with the issues that it is about', async ({ page }) => {
  await openStill(page, 'History', { wait: '100' })
  const line = page.locator('.past-line').filter({ hasText: 'with 19 other issues' })
  const key = (await line.getAttribute('data-key')) ?? ''
  const all = line.getByRole('button', { name: 'Undo all: You changed the priority, with 19 other issues' })
  await expect(all).toHaveText('Undo all')
  await all.focus()
  await page.keyboard.press('Enter')
  const ask = page.getByRole('alertdialog', { name: 'Undo all of these changes?' })
  // Until it is known which issues they are, nobody can say yes.
  await expect(ask).toContainText('Finding affected issues…')
  await expect(ask.getByRole('button', { name: 'Undo all' })).toBeDisabled()
  await page.keyboard.press('Enter')
  await page.clock.runFor(110)
  await expect(ask).toContainText('They are about 20 issues:')
  await expect(ask.getByRole('listitem')).toHaveCount(20)
  await expect(ask.getByRole('listitem').nth(13)).toHaveText('TST-14Issue number 14')
  // Enter was no yes, a press beside it is no answer, and Esc is none.
  await settled(page)
  await page.mouse.move(40, 300)
  await page.mouse.click(8, 8)
  await page.clock.runFor(50)
  await settled(page)
  await expect(ask).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  expect(await asked(page)).toEqual([])
  // The focus comes back with the next picture, and the clock of the page stands still.
  await page.clock.runFor(50)
  await expect(all).toBeFocused()

  await page.keyboard.press('Enter')
  await ask.getByRole('button', { name: 'Undo all' }).focus()
  await page.keyboard.press('Enter')
  await expect(ask).toHaveCount(0)
  expect(await asked(page)).toEqual([`undo ${key}`])
  await page.clock.runFor(110)
  // What takes it back is a line of its own, and says "with 19 other issues" too.
  const taken = page.locator(`.past-line[data-key="${key}"]`)
  await expect(taken).toContainText('Taken back')
  await expect(taken).toBeFocused()
  await expectNotSaid(page, /back already/)

  // An agent takes it back while the question is open. There is nothing left to say yes to:
  // the question goes, a line says who it was, and the focus is on the line of the history.
  await openStill(page, 'History')
  await all.focus()
  await page.keyboard.press('Enter')
  await ask.getByRole('button', { name: 'Undo all' }).focus()
  await page.evaluate(() => window.dispatchEvent(new Event('undone-elsewhere')))
  await expect(ask).toHaveCount(0)
  // The keys rest: what somebody was about to press was meant for the question.
  const isHeld = await page.evaluate(() => !document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true })))
  expect(isHeld).toBe(true)
  await page.keyboard.press('Enter')
  await page.clock.runFor(50)
  await expect(page.getByText('agent-a already undid these changes.')).toBeVisible()
  await expect(taken).toBeFocused()
  expect(await asked(page)).toEqual([])

  // Nonlinear goes away while the question is open: its yes is off, and says why.
  await openStill(page, 'History')
  await all.focus()
  await page.keyboard.press('Enter')
  await expect(ask).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await ask.getByRole('button', { name: 'Undo all' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toEqual([])
})

test('what one call did stands together with one Undo, and who took something back is said if it is known', async ({ page }) => {
  await openStill(page, 'HistorySteps')
  const lines = page.locator('.past-line')
  const at = (event: number) => page.locator(`.past-line[data-key="${String(event)}"]`)
  await expect(lines).toHaveCount(13)
  await expect(at(921).getByRole('button')).toHaveText('Undo all 2')
  // Three changes of one call: one face, one time and one button for all of them.
  const all = at(902).getByRole('button', { name: 'Undo all 3: agent-a changed the priority, with 2 others' })
  await expect(all).toHaveText('Undo all 3')
  await expect(at(902)).not.toContainText('others')
  for (const event of [901, 900]) {
    await expect(at(event)).toHaveAttribute('data-further')
    await expect(at(event).getByRole('button')).toHaveCount(0)
    await expect(at(event).locator('.portrait, time')).toHaveCount(0)
    await expect(at(event)).toContainText('Undone with the adjacent changes')
  }
  // No edge between them, and one above the next call.
  await expect(at(901)).toHaveCSS('border-top-width', '0px')
  await expect(at(891)).toHaveCSS('border-top-width', '1px')
  // What only came along makes nothing more of it: one change, one plain Undo.
  await expect(at(891).getByRole('button')).toHaveText('Undo')
  await expect(at(890)).toContainText('Can’t be undone')

  await expect(at(881)).toContainText('Taken back by agent-a')
  await expect(at(870)).toContainText('Taken back')
  await expect(at(870)).not.toContainText('Taken back by')
  await expect(at(860)).toContainText('You added the hooks')

  // The first of that call is further back. There are more, and nobody says how many.
  await expect(at(851)).toContainText('with others')
  await at(851).getByRole('button', { name: 'Undo all: You moved it to another project, with others' }).focus()
  await page.keyboard.press('Enter')
  const ask = page.getByRole('alertdialog', { name: 'Undo all of these changes?' })
  await expect(ask).toContainText('There may be more changes than this page shows.')
  // Nobody knows how many issues they are about, so no number is said.
  await expect(ask).toContainText('On this page they are about:')
  await expect(ask).not.toContainText('1 issue')
  await expect(ask.getByRole('listitem')).toHaveText(['TST-14Two agents can’t claim the same issue'])
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  expect(await asked(page)).toEqual([])
  await page.clock.runFor(50)

  // Three at once: asked first, sent once, and all three are taken back then.
  await all.focus()
  await page.keyboard.press('Enter')
  const three = page.getByRole('alertdialog', { name: 'Undo all 3 changes?' })
  // All of that call is here, so its issues can be counted.
  await expect(three).toContainText('They are about 1 issue:')
  await three.getByRole('button', { name: 'Undo all 3' }).focus()
  await page.keyboard.press('Enter')
  await expect(at(902)).toContainText('Taken back by you')
  expect(await asked(page)).toEqual(['undo 902'])
  for (const event of [901, 900]) await expect(at(event)).toContainText('Taken back')
})

test('in the history of one issue, the question before an undo says that other issues may go back too', async ({ page }) => {
  await openStill(page, 'HistoryOneSteps')
  await expect(page.locator('.past-line')).toHaveCount(7)
  // The first change of the one call is here, and that of the other isn't. Either can have
  // changed other issues, whose lines are never on this page.
  for (const name of ['Undo all: agent-a changed the priority, with 1 other issue', 'Undo all: You moved it to another project, with others']) {
    await button(page, name).focus()
    await page.keyboard.press('Enter')
    const ask = page.getByRole('alertdialog', { name: 'Undo this action?' })
    await expect(ask).toContainText('This action may have changed other issues. Undo reverses the entire action.')
    // No number, and no list with nothing in it but the issue that the whole page is about.
    await expect(ask).not.toContainText(/\d+ issue/)
    await expect(ask.getByRole('listitem')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(ask).toHaveCount(0)
    await page.clock.runFor(450)
  }
  expect(await asked(page)).toEqual([])
  // Only the first change of this call is here. The other one was about a project, and nothing says so.
  await expect(page.locator('.past-line[data-key="920"]').getByRole('button')).toHaveText('Undo…')
  await page.locator('.past-line[data-key="920"]').getByRole('button').focus()
  await page.keyboard.press('Enter')
  const ask = page.getByRole('alertdialog', { name: 'Undo this action?' })
  await expect(ask).toContainText('This action may have changed other issues. Undo reverses the entire action.')
  await expect(ask).not.toContainText(/\d/)
  expect(await asked(page)).toEqual([])
  await ask.getByRole('button', { name: 'Undo all' }).focus()
  await page.keyboard.press('Enter')
  expect(await asked(page)).toEqual(['undo 920'])
})

test('in the smallest window only the lines of a history can be scrolled, and never the whole page', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  for (const show of ['History', 'HistorySteps', 'HistoryOneSteps']) {
    await openStill(page, show)
    const [inside, whole] = await page.evaluate(() => {
      const lines = document.querySelector('.past-scroll')
      return [lines ? lines.scrollHeight - lines.clientHeight : 0, document.documentElement.scrollHeight - window.innerHeight]
    })
    // There is something to scroll, or this would say nothing.
    if (show !== 'HistoryOneSteps') expect(inside, show).toBeGreaterThan(0)
    expect(whole, show).toBe(0)
  }
})

test('the history of everything names the issue of each line, shows whose lines are asked for, and says what is missing', async ({ page }) => {
  await openStill(page, 'HistoryAll', { wait: '50' })
  const lines = page.locator('.past-line')
  await expect(lines).toHaveCount(12)
  await expect(lines.getByRole('link', { name: /^TST-\d+ / })).toHaveCount(12)
  await page.getByRole('radio', { name: 'You' }).click()
  await expect(lines).toHaveCount(3)
  await page.getByRole('radio', { name: 'Agents' }).click()
  await expect(lines).toHaveCount(8)
  await page.getByRole('radio', { name: 'Everyone' }).click()

  // The earlier ones are the last: the button goes, and the first line that came has the focus.
  await button(page, 'Show earlier activity').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  await expect(lines).toHaveCount(14)
  await expect(button(page, 'Show earlier activity')).toHaveCount(0)
  await expect(lines.nth(12)).toBeFocused()
  expect(await asked(page)).toEqual(['more'])

  // Nothing of the owner's among what is loaded isn't "You haven't changed anything".
  await open(page, 'HistoryAgents')
  await page.getByRole('radio', { name: 'You' }).click()
  await expect(page.getByText('No matches so far')).toBeVisible()
  await expect(page.getByText('None of the changes shown so far is yours. Show earlier ones to look further back.')).toBeVisible()
  await expectNotSaid(page, 'You haven’t changed anything.')

  // The clock went back over midnight, and today comes twice. No line is shown twice, or for
  // somebody else, after the filter has changed.
  await open(page, 'HistoryAll', { jump: '' })
  for (const [whose, count] of [['You', 2], ['Everyone', 5], ['Agents', 3], ['You', 2], ['Everyone', 5]] as const) {
    await page.getByRole('radio', { name: whose }).click()
    await expect(lines, whose).toHaveCount(count)
  }

  // While the first lines are on their way the page says so.
  await open(page, 'HistoryLoading')
  await expect(page.getByRole('status').filter({ hasText: 'Loading the history…' })).toBeVisible()
  await expectNotSaid(page, 'Nothing here')
})

test('what has changed since is shown beside the old value, each answer does what it says, and Esc keeps what is there', async ({ page }) => {
  // What each answer of each form of the question asks for. The mark of what was shown goes
  // with a yes, so that the server can tell if it is another list by then.
  const forms = [
    ['HistoryChanged', 'The priority of TST-14 has changed since then', /^Keep Medium/, /^Put back Urgent/],
    ['HistoryChangedText', 'The description of TST-14 has changed since then', 'Keep current', 'Restore previous value'],
    ['HistoryChangedMany', '2 things have changed since then', 'Keep current', 'Undo anyway'],
  ] as const
  for (const [show, title, keep, putBack] of forms) {
    const ask = page.getByRole('alertdialog', { name: title })
    await open(page, show)
    await ask.getByRole('button', { name: keep }).click()
    await expect(ask, show).toHaveCount(0)
    expect(await asked(page), show).toEqual(['keep'])
    await open(page, show)
    await ask.getByRole('button', { name: putBack }).click()
    await expect(ask, show).toHaveCount(0)
    expect(await asked(page), show).toEqual(['put back mark-1'])
  }
  // Who would lose something by it is said in the form with two answers too.
  await open(page, 'HistoryChanged')
  await expect(page.getByRole('alertdialog')).toContainText('You set it to Medium today at 2:25 PM. agent-b owns TST-14 by now, and would lose it.')
  // Several: each line names its issue, and who would lose something is said.
  await open(page, 'HistoryChangedMany')
  const many = page.getByRole('alertdialog', { name: '2 things have changed since then' })
  await expect(many.getByRole('listitem')).toContainText(['TST-14, priority', 'TST-21, due date', 'TST-23, claim'])
  await expect(many).toContainText('agent-a would lose the issue that it works on.')
  await page.keyboard.press('Escape')
  await expect(many).toHaveCount(0)
  expect(await asked(page)).toEqual(['keep'])
  await expectNotSaid(page, 'It would be taken back anyway.')
})

test('the question before an undo makes sense for a claim and for "stuck", and is off, busy or refused like any other', async ({ page }) => {
  // A claim that began since: nobody "set it to agent-a", and nothing "goes back to none".
  await open(page, 'HistoryChangedClaim')
  const claim = page.getByRole('alertdialog', { name: 'Something has changed since then' })
  await expect(claim).toContainText('If you continue, a claim ends.')
  await expect(claim.getByRole('listitem')).toHaveText(['TST-1, claimagent-a works on TST-1 by now, and that would end.'])
  await expect(claim).not.toContainText(/set it to|Go back to none|Now:/)

  await open(page, 'HistoryChangedStuck')
  const stuck = page.getByRole('alertdialog', { name: 'Something has changed since then' })
  await expect(stuck.getByRole('listitem')).toHaveText(['TST-1, stuckNow: stuck, “The build fails on this Mac”. Before: not stuck.'])
  await expect(stuck).toContainText('If you continue, the current value will be overwritten.')

  // While Nonlinear doesn't answer, no yes is sent. A no still closes it.
  for (const [show, putBack] of [['HistoryChanged', /^Put back Urgent/], ['HistoryChangedText', 'Restore previous value'], ['HistoryChangedMany', 'Undo anyway']] as const) {
    await open(page, show, { off: '' })
    await page.getByRole('alertdialog').getByRole('button', { name: putBack }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tooltip'), show).toHaveText('Unavailable while Nonlinear isn’t responding')
    expect(await asked(page), show).toEqual([])
  }

  // While it works on it, it can't be pressed again, and Esc doesn't close it. A no from
  // the server is said in its words, and the question stays.
  await page.setViewportSize(sizes.smallest)
  await openStill(page, 'HistoryChangedMany', { wait: '200', refuses: '', many: '', closed: '' })
  await button(page, 'Open it').focus()
  await page.keyboard.press('Enter')
  const many = page.getByRole('alertdialog')
  const anyway = many.getByRole('button', { name: 'Undo anyway' })
  // Whoever has read all of the list is at its end.
  await many.getByRole('listitem').last().scrollIntoViewIfNeeded()
  await anyway.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await settled(page)
  await expect(many).toBeVisible()
  await expect(many.getByRole('button', { name: 'Keep current' })).toBeDisabled()
  expect(await asked(page)).toEqual(['put back mark-1'])
  await page.clock.runFor(210)
  await expect(many.getByRole('alert')).toHaveText('Couldn’t undo this change. TST-14 is in Trash. Restore it first.')
  await expectInSight(many.getByRole('alert'))
  await expect(anyway).toBeFocused()

  // The list is another one by now: it is a new question, and Enter is no answer to it.
  await page.evaluate(() => window.dispatchEvent(new Event('changed-again')))
  await expect(many.getByRole('listitem').first()).toContainText('Now: Low.')
  await expect(anyway).not.toBeFocused()
  await page.keyboard.press('Enter')
  await page.clock.runFor(210)
  expect(await asked(page)).toEqual(['put back mark-1'])
  await anyway.click()
  expect(await asked(page)).toEqual(['put back mark-1', 'put back mark-2'])
  await page.clock.runFor(210)
  // Closing it leads back to where it came from, although it was another question then. So
  // does the form with two answers.
  await page.keyboard.press('Escape')
  await expect(many).toHaveCount(0)
  await page.clock.runFor(50)
  await expect(button(page, 'Open it')).toBeFocused()
  await openStill(page, 'HistoryChanged', { closed: '' })
  await button(page, 'Open it').focus()
  await page.keyboard.press('Enter')
  await many.getByRole('button', { name: /^Put back Urgent/ }).focus()
  await page.evaluate(() => window.dispatchEvent(new Event('changed-again')))
  await expect(many.getByRole('button', { name: /^Keep Low/ })).toBeVisible()
  await page.clock.runFor(50)
  await expect(many).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(many).toHaveCount(0)
  await page.clock.runFor(50)
  await expect(button(page, 'Open it')).toBeFocused()
})

test('what is put back is the line that was pressed, the next line has the focus then, and a no is said', async ({ page }) => {
  await openStill(page, 'Trash', { wait: '50' })
  const lines = page.locator('.thrown-line')
  // The second line, by the keyboard. While it works on it, Enter does nothing more.
  await lines.nth(1).getByRole('button').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  expect(await asked(page)).toEqual(['put back file 3'])
  await expect(lines).toHaveCount(5)
  // The line that came up has the focus, and not its button: Enter twice puts one thing back.
  await expect(lines.nth(1)).toBeFocused()
  await expect(lines.nth(1)).toContainText('Never mind, I found it.')
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  expect(await asked(page)).toHaveLength(1)

  // Two on their way: the first one can't be sent again while the second one goes.
  await openStill(page, 'Trash', { wait: '200' })
  for (const i of [1, 3, 1, 3]) {
    await lines.nth(i).getByRole('button').focus()
    await page.keyboard.press('Enter')
  }
  expect(await asked(page)).toEqual(['put back file 3', 'put back label 4'])
  await page.clock.runFor(210)
  await expect(lines).toHaveCount(4)

  // While Nonlinear doesn't answer, nothing is put back.
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await lines.nth(0).getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toHaveLength(2)

  // The server says no: its words stand there, and the thing is still in the trash.
  await openStill(page, 'Trash', { wait: '50', refuses: '' })
  await lines.nth(1).getByRole('button').focus()
  await page.keyboard.press('Enter')
  await page.clock.runFor(60)
  await expect(page.getByRole('alert')).toHaveText('Couldn’t restore this item. TST-14 is gone for good, so its file has nowhere to go.')
  await expect(lines).toHaveCount(6)
  await expect(lines.nth(1).getByRole('button')).toBeFocused()

  // What stays of what was removed for good, and why. Nothing of it "is tried again".
  await open(page, 'TrashNothing')
  await expect(page.getByRole('status').filter({ hasText: 'Traces' })).toContainText(
    '2 files of what you removed for good stay, because they may belong to a newer copy of your data. Nonlinear never removes them by itself.',
  )
})

test('emptying the trash stays as it is while it removes, sends nothing while nothing answers, and says a no', async ({ page }) => {
  const empty = page.getByRole('dialog', { name: 'Permanently remove these items?' })
  const word = empty.getByRole('textbox', { name: 'Type remove to go on' })
  const tick = async (name: RegExp) => {
    await empty.getByRole('checkbox', { name }).focus()
    await page.keyboard.press('Space')
  }
  await openStill(page, 'TrashEmpty', { wait: '200' })
  // Files are spoken of only if one of them goes.
  await tick(/^Maybe later/)
  await expect(empty).toContainText('Existing backups still contain copies')
  await expect(empty).not.toContainText('What was in files stays')
  await tick(/^old-claim-test\.csv/)
  await expect(empty).toContainText('What was in files stays in the backup folder for as long as that is there.')
  await word.fill('remove')
  // A press beside it is no answer.
  await settled(page)
  await page.mouse.click(8, 8)
  await settled(page)
  await expect(empty).toBeVisible()
  const go = empty.getByRole('button', { name: 'Remove 2 things for good' })
  await go.focus()
  await page.keyboard.press('Enter')
  await page.clock.runFor(210)
  // It removes now: nothing closes it, and nothing more can be ticked.
  await expect(empty.getByRole('button', { name: 'Removing…' })).toBeVisible()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await settled(page)
  await expect(empty.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  await tick(/^TST-16/)
  await expect(empty.getByRole('checkbox', { checked: true })).toHaveCount(2)
  await settled(page)
  await expect(empty).toBeVisible()
  expect(await asked(page)).toEqual(['remove file 3, label 4 [903,904]'])

  // Nonlinear goes away after the word was typed: no yes is sent.
  await openStill(page, 'TrashEmpty')
  await tick(/^TST-16/)
  await word.fill('remove')
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await empty.getByRole('button', { name: 'Remove 1 thing for good' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toEqual([])
})

test('the question about drafts keeps the focus and says a second no above the list', async ({ page }) => {
  await page.setViewportSize(sizes.smallest)
  await openStill(page, 'TrashDrafts', { wait: '200', refuses: '' })
  const ask = page.getByRole('alertdialog', { name: 'Permanently remove these items?' })
  await expect(ask.getByRole('alert')).toContainText('You had begun to write a comment on TST-16.')
  const yes = button(page, 'Remove these too')
  await yes.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Keep everything')).toBeDisabled()
  await page.clock.runFor(210)
  await expect(yes).toBeFocused()
  await expectInSight(ask.getByRole('alert').filter({ hasText: 'There is no room' }))
  expect(await asked(page)).toEqual(['remove issue TST-16 anyway mark-1 [916]'])
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await button(page, 'Empty Trash').press('Enter')
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(yes).toHaveCount(0)
})

test('a question about drafts takes no yes while the server is away', async ({ page }) => {
  await open(page, 'TrashDrafts')
  await page.evaluate(() => window.dispatchEvent(new Event('goes-away')))
  await button(page, 'Remove these too').press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  expect(await asked(page)).toEqual([])
  // The first Esc takes away only the words that say why.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
})

test('nothing in the trash is ticked at first, and only what is ticked goes, after the word', async ({ page }) => {
  await open(page, 'Trash')
  await page.getByRole('button', { name: 'Empty Trash' }).click()
  const ask = page.getByRole('dialog', { name: 'Permanently remove these items?' })
  await expect(ask.getByRole('checkbox')).toHaveCount(6)
  await expect(ask.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(ask).toContainText('This can’t be undone.')
  const word = ask.getByRole('textbox', { name: 'Type remove to go on' })
  await word.fill('remove')
  await expect(ask.getByRole('button', { name: 'Nothing selected' })).toBeDisabled()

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
  await page.getByRole('button', { name: 'Empty Trash' }).click()
  await expect(ask.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(word).toHaveValue('')

  // The server says no: its words stand above the word that was typed, in sight in the smallest
  // window too, and what was ticked is still ticked.
  await page.setViewportSize(sizes.smallest)
  await open(page, 'TrashEmpty', { refuses: '', copies: '3' })
  // With a file, and with older copies, there is the most to read.
  await ask.getByRole('checkbox', { name: /^old-claim-test/ }).press('Space')
  await word.fill('remove')
  await ask.getByRole('button', { name: 'Remove 1 thing for good' }).click()
  await expect(ask.getByRole('alert')).toHaveText('That didn’t work. There is no room on the disk to do this safely. Free up some space, then try again.')
  await expectInSight(ask.getByRole('alert'))
  const [no, field] = [await ask.getByRole('alert').boundingBox(), await word.boundingBox()]
  expect((no?.y ?? 0) + (no?.height ?? 0)).toBeLessThanOrEqual(field?.y ?? 0)
  await expect(ask.getByRole('checkbox', { checked: true })).toHaveCount(1)
  await expect(ask.getByRole('button', { name: 'Remove 1 thing for good' })).toBeEnabled()
})

test('the first start goes on by Enter once, loses no letter, and only the first step can’t be left for later', async ({ page }) => {
  await open(page, 'StartYou')
  await expect(page.getByRole('textbox', { name: 'What should your agents call you?' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Do this later' })).toHaveCount(0)
  await page.keyboard.press('Enter')
  expect(await asked(page)).toEqual([])
  await page.keyboard.type(' Owner ')
  await page.keyboard.press('Enter')
  expect(await asked(page)).toEqual(['go "Owner"'])
  for (const show of ['StartTeam', 'StartBackup', 'StartAccountsNone', 'StartAgent']) {
    await open(page, show)
    await page.getByRole('button', { name: 'Do this later' }).click()
    await expect(page.getByText('It would go on without this.')).toBeVisible()
  }

  // While a step is being saved, Enter sends nothing more, and the field takes no letter:
  // what is typed then would go with the step, and nobody would see it go.
  await openStill(page, 'Start', { wait: '200' })
  const name = page.getByRole('textbox', { name: 'What should your agents call you?' })
  await page.keyboard.type('Own')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('er')
  await expect(name).toHaveValue('Own')
  // Whatever else sends the form meanwhile sends nothing either.
  await page.locator('form').evaluate((form: HTMLFormElement) => {
    form.requestSubmit()
  })
  await expect(name).toHaveAttribute('aria-describedby', /.+/)
  await page.clock.runFor(210)
  expect(await asked(page)).toEqual(['you "Own"'])
  // The step for a second folder has no field. The page has the focus there, not nothing.
  await page.keyboard.type('Recipes')
  await page.keyboard.press('Enter')
  await page.clock.runFor(210)
  await expect(heading(page, 'Second backup folder')).toBeVisible()
  await expect(page.locator('.start-page')).toBeFocused()

  // "Do this later" keeps the focus while it is saved, and after a no.
  await openStill(page, 'Start', { step: '2', wait: '200', refuses: '' })
  const later = button(page, 'Do this later')
  await later.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(later).toBeFocused()
  await page.clock.runFor(210)
  await expect(page.getByRole('alert')).toHaveText(/^There is no room on the disk/)
  await expect(later).toBeFocused()
  expect(await asked(page)).toEqual(['no backup'])

  // While a step is saved, nothing in it answers: not the button for another folder, and not
  // the tick for the link. What is sent is what it said at the press.
  await page.getByRole('radio', { name: /^Another folder/ }).press('Space')
  await button(page, 'Choose a folder…').press('Enter')
  await button(page, 'Use this folder').press('Enter')
  await button(page, 'Choose another folder…').press('Enter')
  await expect(page.getByRole('tooltip')).toHaveText('Saving…')
  expect((await asked(page)).slice(1)).toEqual(['choose folder', 'backup {"folder":"/Volumes/Copies/Nonlinear"}'])
  await openStill(page, 'Start', { step: '4', non: '', wait: '200' })
  await page.keyboard.type('agent-a')
  await page.keyboard.press('Enter')
  const link = page.getByRole('checkbox', { name: /^Link non/ })
  await link.press('Space')
  await expect(page.getByRole('tooltip')).toHaveText('Saving…')
  await expect(link).toBeChecked()
})

test('what the issues of a team begin with goes by its name, a no is said, and a name without Latin letters says what is missing', async ({ page }) => {
  await open(page, 'StartTeam')
  const begins = page.getByRole('textbox', { name: 'Issue ID prefix' })
  await page.keyboard.type('Recipe book')
  await expect(begins).toHaveValue('REC')
  await expect(page.getByText('Your first issue will be REC-1.')).toBeVisible()
  await begins.fill('1st')
  await expect(page.getByText('That can’t be used.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()
  await begins.fill('tst')
  await page.getByRole('textbox', { name: 'Team name' }).fill('Another name')
  await expect(begins).toHaveValue('TST')
  await page.keyboard.press('Enter')
  expect(await asked(page)).toEqual(['go {"name":"Another name","prefix":"TST"}'])
  // Small letters in the middle become large ones, and the cursor stays behind them.
  await begins.evaluate((field: HTMLInputElement) => {
    field.focus()
    field.setSelectionRange(1, 1)
  })
  await page.keyboard.type('ab')
  await expect(begins).toHaveValue('TABST')

  // What a team is stands behind the little "i", and not in the open.
  await expectNotSaid(page, /A team groups related projects/)
  // It is as large as anything that can be pressed has to be.
  const about = await page.getByRole('button', { name: 'What a team is' }).boundingBox()
  expect(Math.min(about?.width ?? 0, about?.height ?? 0)).toBeGreaterThanOrEqual(24)
  await page.getByRole('button', { name: 'What a team is' }).click()
  await expect(page.getByRole('dialog', { name: 'What a team is' })).toHaveText('A team groups related projects and issues.')

  // Nothing of such a name can begin an issue, and the step says so.
  await open(page, 'StartTeam')
  await page.keyboard.type('羊毛')
  await expect(begins).toHaveValue('')
  await expect(page.getByText('Enter an issue ID prefix. Use 1 to 7 letters (A–Z) or digits (0–9), starting with a letter.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled()

  // The server's no stands in the step, in its words.
  await open(page, 'StartTeamRefused')
  await expect(page.getByRole('alert')).toHaveText('There is a team called that already. Take another name.')
})

test('a second folder is what was picked: chosen before it is used, warned about on the same disk, and never iCloud by itself', async ({ page }) => {
  await open(page, 'StartBackupFolder')
  const cloud = page.getByRole('radio', { name: /^iCloud Drive/ })
  const other = page.getByRole('radio', { name: /^Another folder/ })
  await expect(other).toBeChecked()
  await page.getByRole('button', { name: 'Choose a folder…', exact: true }).click()
  await expect(page.getByText('Both backup folders are on the same disk. If it fails, you’ll lose both copies.')).toBeVisible()
  await page.getByRole('button', { name: 'Use this folder' }).click()
  expect(await asked(page)).toEqual(['go {"folder":"/Volumes/Copies/Nonlinear"}'])

  // iCloud Drive is on and picked beforehand. Whoever picks a folder gets the folder.
  await open(page, 'StartBackup')
  await expect(cloud).toBeChecked()
  await other.focus()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: 'Choose a folder…', exact: true }).click()
  await page.getByRole('button', { name: 'Use this folder' }).click()
  expect(await asked(page)).toEqual(['go {"folder":"/Volumes/Copies/Nonlinear"}'])

  // It is turned off while the step is open: it isn't what is picked any more, and can't be.
  await open(page, 'StartBackup')
  await page.evaluate(() => window.dispatchEvent(new Event('cloud-off')))
  await expect(page.getByText('It is turned off on this Mac')).toBeVisible()
  await expect(cloud).toBeDisabled()
  await expect(other).toBeChecked()
  await expect(page.getByRole('button', { name: 'Use iCloud Drive' })).toHaveCount(0)
  await button(page, 'Choose a folder…').press('Enter')
  expect(await asked(page)).toEqual([])
  // It is on again. The folder that was chosen stays chosen, and Enter sends that one.
  await page.evaluate(() => window.dispatchEvent(new Event('cloud-on')))
  await expect(cloud).toBeEnabled()
  await expect(other).toBeChecked()
  // Also if somebody had gone back to iCloud Drive before it was turned off once more.
  await cloud.press('Space')
  await expect(cloud).toBeChecked()
  await page.evaluate(() => window.dispatchEvent(new Event('cloud-off')))
  await expect(other).toBeChecked()
  await page.evaluate(() => window.dispatchEvent(new Event('cloud-on')))
  await expect(cloud).toBeEnabled()
  await button(page, 'Use this folder').press('Enter')
  expect(await asked(page)).toEqual(['go {"folder":"/Volumes/Copies/Nonlinear"}'])

  // It is on again while the Mac's window is open, before anybody has picked a folder there.
  await openStill(page, 'StartBackup', { wait: '200' })
  await page.evaluate(() => window.dispatchEvent(new Event('cloud-off')))
  await button(page, 'Choose a folder…').press('Enter')
  await page.evaluate(() => window.dispatchEvent(new Event('cloud-on')))
  await expect(cloud).toBeEnabled()
  await page.clock.runFor(210)
  await expect(other).toBeChecked()
  await expect(button(page, 'Use this folder')).toBeVisible()
})

test('the first agent is the one that was put together: its name, its face, its account, and the link for non only if wanted', async ({ page }) => {
  await open(page, 'StartNon')
  await expect(page.getByRole('button', { name: 'Add this agent' })).toBeDisabled()
  await page.keyboard.type('agent-a')
  await page.getByRole('radiogroup', { name: 'Pick a face' }).getByRole('radio').nth(1).press('Space')
  await page.getByRole('checkbox', { name: /^Link non/ }).press('Space')
  await page.getByRole('button', { name: 'Add agent-a' }).click()
  expect(await asked(page)).toEqual(['go {"name":"agent-a","face":"sheep-brown","account":"Claude, account 1","linkNon":false}'])

  // The programs on this Mac are found a moment after the step is there. The best is picked then.
  await open(page, 'StartAgentLate')
  await page.keyboard.type('agent-b')
  await expect(page.getByRole('button', { name: 'Add agent-b' })).toBeDisabled()
  await page.evaluate(() => window.dispatchEvent(new Event('programs-found')))
  await page.getByRole('button', { name: 'Add agent-b' }).click()
  expect(await asked(page)).toEqual(['go {"name":"agent-b","face":"sheep-white","account":"Claude, account 1","linkNon":false}'])
})

test('long names and titles leave everything in its place in the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const box = async (one: Locator) => (await one.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  // The head of a history: the issue's ID is still there, and nothing lies on "History".
  await open(page, 'History', { long: '' })
  const id = await box(page.getByRole('link', { name: 'TST-14', exact: true }))
  const title = await box(heading(page, 'History'))
  expect(id.width).toBeGreaterThan(40)
  expect(id.x + id.width).toBeLessThanOrEqual(title.x)
  expect(title.x + title.width).toBeLessThanOrEqual((await box(page.getByRole('radiogroup', { name: 'Whose changes' }))).x)
  // A title of 500 letters ends after a line, and its line is as high as the others.
  await open(page, 'HistoryAll', { long: '' })
  const lines = page.locator('.past-line')
  expect((await box(lines.nth(0))).height).toBeLessThan((await box(lines.nth(1))).height + 4)
  // In the trash it ends after two, and a long name beside it leaves it room.
  await open(page, 'Trash', { long: '' })
  const thrown = await box(page.locator('.thrown-line').first().locator('.title'))
  expect(thrown.width).toBeGreaterThan(250)
  expect(thrown.height).toBeLessThan(60)
})

test('what somebody changed in the copies of a backup is named before its window closes, and each answer does what it says', async ({ page }) => {
  await open(page, 'KeptCopies')
  const ask = page.getByRole('dialog', { name: 'What you changed here is kept' })
  await expect(ask).toContainText('You unpacked or changed 3 files')
  await expect(ask).toContainText('/tmp/nonlinear-looked/copies')
  await ask.getByRole('button', { name: 'Show in Finder' }).click()
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  expect(await asked(page)).toEqual(['show in Finder', 'stay'])
  await open(page, 'KeptCopies')
  await ask.getByRole('button', { name: 'Close the window' }).click()
  expect(await asked(page)).toEqual(['close window'])
})

for (const gap of gaps) {
  test(`in the first start the second of two presses does nothing, ${String(gap)} ms later`, async ({ page }) => {
    await openStill(page, 'Start', { wait: '100' })
    await page.keyboard.type('Owner')
    await page.keyboard.press('Enter')
    await page.clock.runFor(110)
    await page.keyboard.type('Recipes')
    // The buttons of the next step lie nearly where these are.
    await pointAt(page, button(page, 'Continue'))
    await twice(page, gap)
    await page.clock.runFor(110)
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(await asked(page)).toEqual(['you "Owner"', 'team {"name":"Recipes","prefix":"REC"}'])

    // The next step has "Do this later" too, under the right end of this one.
    await pointAtEnd(page, 'Do this later', 'right')
    await twice(page, gap)
    await page.clock.runFor(110)
    await expect(heading(page, 'Your AI accounts')).toBeVisible()
    expect((await asked(page)).slice(2)).toEqual(['no backup'])

    // Whoever has moved the pointer means what it is on now.
    await pointAt(page, button(page, 'Do this later'))
    await press(page)
    expect((await asked(page)).slice(3)).toEqual(['no accounts'])
    await page.clock.runFor(110)
    await expect(heading(page, 'Your first agent')).toBeVisible()

    // Under its left end lies the button of the next step that turns something on.
    await openStill(page, 'Start', { wait: '100' })
    await page.keyboard.type('Owner')
    await page.keyboard.press('Enter')
    await page.clock.runFor(110)
    await pointAtEnd(page, 'Do this later', 'left')
    await twice(page, gap)
    await page.clock.runFor(110)
    await expect(heading(page, 'Second backup folder')).toBeVisible()
    expect(await asked(page)).toEqual(['you "Owner"', 'no team'])
  })
}

test('of two presses on Undo and on Put back only the first one counts, whatever comes under the pointer', async ({ page }) => {
  for (const show of ['History', 'HistoryAll']) {
    await openStill(page, show, { wait: '50' })
    const undos = page.getByRole('button', { name: /^Undo: / })
    for (const gap of gaps) {
      // The second one that can be taken back. What is taken back writes a line on top, so
      // the line above lies under the pointer then.
      const line = page.locator('.past-line').filter({ has: undos }).nth(1)
      const key = await line.getAttribute('data-key')
      const before = (await asked(page)).length
      await pointAt(page, line.getByRole('button'))
      await twice(page, gap)
      await page.clock.runFor(60)
      expect((await asked(page)).slice(before), `${show}, ${String(gap)} ms apart`).toEqual([`undo ${key ?? ''}`])
      await expect(page.locator(`.past-line[data-key="${key ?? ''}"]`)).toContainText('Taken back')
      await page.mouse.move(5, 5)
    }
  }

  await openStill(page, 'Trash', { wait: '50' })
  const lines = page.locator('.thrown-line')
  for (const [i, gap] of gaps.entries()) {
    // The second line. When it goes, the next one comes up under the pointer.
    const key = await lines.nth(1).getAttribute('data-key')
    const before = (await asked(page)).length
    await pointAt(page, lines.nth(1).getByRole('button'))
    await twice(page, gap)
    await page.clock.runFor(60)
    expect((await asked(page)).slice(before), `${String(gap)} ms apart`).toHaveLength(1)
    await expect(page.locator(`.thrown-line[data-key="${key ?? ''}"]`)).toHaveCount(0)
    await expect(lines).toHaveCount(5 - i)
    await page.mouse.move(5, 5)
  }
  // Whoever has seen for a moment and a half what lies there now means it.
  await pointAt(page, lines.nth(0).getByRole('button'))
  await twice(page, 700)
  await page.clock.runFor(1500)
  await press(page)
  await page.clock.runFor(60)
  await expect(lines).toHaveCount(0)
  expect(await asked(page)).toHaveLength(gaps.length + 2)
})

test('a second press closes no question again, sends nothing twice, and ticks nothing that has just come', async ({ page }) => {
  await openStill(page, 'LookInside', { wait: '200' })
  const back = page.getByRole('dialog', { name: /^Restore the backup from / })
  for (const gap of [30, 200, 500]) {
    await pointAt(page, button(page, 'Restore this backup…'))
    await twice(page, gap)
    await settled(page)
    await expect(back, `${String(gap)} ms apart`).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(back).toHaveCount(0)
    await page.mouse.move(5, 5)
  }
  await pointAt(page, button(page, 'Restore this backup…'))
  await press(page)
  // The page hears only 200 ms later that it has begun.
  await pointAt(page, back.getByRole('button', { name: /^Restore backup from / }))
  await twice(page, 30)
  await page.clock.runFor(250)
  await expect(back.getByRole('button', { name: 'Restoring…' })).toBeVisible()
  expect(await asked(page)).toEqual(['go back {"issues":2,"comments":9,"others":31}'])

  await openStill(page, 'TrashEmpty', { wait: '200' })
  const empty = page.getByRole('dialog', { name: 'Permanently remove these items?' })
  const lines = empty.locator('.empty-line')
  const ticked = empty.getByRole('checkbox', { checked: true })
  // Something is thrown away in another window, and the list moves under the pointer.
  await pointAt(page, lines.nth(1).locator('.tick'))
  await page.evaluate(() => window.dispatchEvent(new Event('thrown-elsewhere')))
  await expect(lines).toHaveCount(7)
  await press(page)
  await expect(ticked).toHaveCount(0)
  await pointAt(page, lines.nth(2).locator('.tick'))
  await press(page)
  await expect(empty.getByRole('checkbox', { name: /^old-claim-test\.csv/ })).toBeChecked()
  await empty.getByRole('textbox', { name: 'Type remove to go on' }).fill('remove')
  await pointAt(page, empty.getByRole('button', { name: 'Remove 1 thing for good' }))
  await twice(page, 30)
  await page.clock.runFor(250)
  expect(await asked(page)).toEqual(['remove file 3 [903]'])
})

test('a compact row in the list of issues is a quarter lower, so a third more of them have room', async ({ page }) => {
  await openGallery(page, { only: 'issues' })
  // What the window writes into <html> once "Compact" is picked: src/theme/chosen-look.ts.
  const heights = () => page.locator('.issue-row').evaluateAll((all) => all.slice(0, 8).map((one) => one.getBoundingClientRect().height))
  await expect(page.locator('.issue-row').first()).toBeVisible()
  const roomy = Math.min(...(await heights()))
  await page.evaluate(() => { document.documentElement.dataset['rows'] = 'compact' })
  await expect.poll(async () => Math.min(...(await heights()))).toBeLessThanOrEqual(roomy * 0.8)
})
