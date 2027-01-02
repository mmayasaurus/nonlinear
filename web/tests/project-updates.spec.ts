import { expect, type Page } from '@playwright/test'
import { button, called, enter, expectGood, expectGoodInside, looks, open, others, shown, smallLooks, test } from './planning.ts'

// The next update of a project, the graph when there is no day to say, and a project that waits.

for (const look of looks) {
  test(`${look.theme}, ${look.mode}, ${String(look.size.width)} wide: every state can be read, and fits`, async ({ page }) => {
    test.slow()
    await expectGood(page, look, ['UpdateWrite', 'UpdateNew', 'ProjectYoung', 'ProjectGrows', 'ProjectWaits', 'ProjectWaitsLong'])
  })
}

const words = (page: Page) => page.getByRole('textbox', { name: 'Update text' })
const health = (page: Page, name: string) => page.getByRole('radio', { name })
const counts = (page: Page) => page.getByRole('region', { name: 'Counted by Nonlinear' })
const drafts = (page: Page) => page.evaluate(() => (window as unknown as { drafts: Record<string, { from: string; text: string }> }).drafts)
const answerNext = (page: Page, detail?: 'no') => page.evaluate((with_) => { window.dispatchEvent(new CustomEvent('gallery-next', { detail: with_ })) }, detail)

test('a draft says by whom and since when, and what was counted stands beside it', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await expect(page.getByRole('heading', { name: 'Update for December 16' })).toBeVisible()
  await expect(page.locator('.update-who')).toHaveText('agent-e wrote this draft 2 hours ago. 2 more issues were completed since then.')
  await expect(health(page, 'On track')).toBeChecked()
  await expect(words(page)).toHaveValue(/^The old issues are here/)
  await expect(counts(page).getByRole('listitem')).toHaveText([
    '5 doneTST-21, TST-33, TST-34 and 2 more', '1 addedTST-53', '2 sent backTST-21 and TST-12', '1 stuckTST-35', '2 waiting on youTST-15 and TST-6',
  ])
  await expect(counts(page)).toContainText('31 hours of work. These figures are included automatically and can’t be edited.')
  await expect(page.getByRole('region', { name: 'Earlier updates' }).getByRole('listitem')).toHaveText(['At riskDecember 14', 'On trackDecember 7', 'On trackNovember 30'])
  await enter(page, '2 more issues completed since the draft: show issues')
  await enter(page, '5 done, since the last update, on December 14: show the issues')
  expect(await called(page)).toEqual(['onShowIssues Finished since the draft was written: TST-33, TST-34', 'onShowIssues Done, since the last update: TST-21, TST-33, TST-34, TST-24, TST-25'])
})

test('"On track" beside a late milestone: both stand there, and neither changes the other', async ({ page }) => {
  await open(page, 'UpdateWrite')
  const late = page.locator('.update-late')
  await expect(late).toHaveText('The milestone Everything out of the other tracker was due yesterday. 4 of 16 issues still open. The update will show both the missed due date and your “On track” rating.'.replace('yesterday', 'on Sunday'))
  await health(page, 'At risk').click()
  await expect(late).toHaveCount(0)
  await expect(health(page, 'At risk')).toBeChecked()
  // The arrow keys only go along. Nothing is chosen before Enter or Space.
  await page.keyboard.press('ArrowRight')
  await expect(health(page, 'Off track')).toBeFocused()
  await expect(health(page, 'At risk')).toBeChecked()
  await page.keyboard.press('Space')
  await expect(health(page, 'Off track')).toBeChecked()
})

test('Publish sends what stands there, once, and then the field has the focus', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await words(page).fill('It is all here.')
  await health(page, 'At risk').click()
  await button(page, 'Publish').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(words(page)).toHaveValue('')
  expect(await called(page)).toEqual(['onPublish 2 at_risk: It is all here.'])
  await expect(words(page)).toBeFocused()
  expect(await drafts(page)).toEqual({})
  await expect(page.getByRole('region', { name: 'Earlier updates' }).getByRole('listitem').first()).toHaveText('At riskDecember 16')
})

test('after a no, or without an answer, nothing that was written is gone', async ({ page }) => {
  for (const answers of ['no', 'never']) {
    await open(page, 'UpdateWrite', { answers })
    await words(page).fill('It is all here.')
    await enter(page, 'Publish')
    await expect.poll(() => called(page)).toHaveLength(1)
    // The no has come once the button is free again.
    if (answers === 'no') {
      await expect(button(page, 'Publish')).not.toHaveAttribute('data-pending')
      await expect(page.locator('.refused')).toHaveText('Not published. The server said no. What you wrote is still here.')
    }
    expect((await drafts(page))['update']?.text).toBe('It is all here.')
    // Whoever writes on meanwhile isn't held up.
    await words(page).pressSequentially(' And more.')
    await expect(words(page)).toHaveValue('It is all here. And more.')
    expect((await drafts(page))['update']?.text).toBe('It is all here. And more.')
    if (answers === 'no') await expect(page.locator('.refused')).toHaveText('Not published. The server said no. What you wrote is still here.')
  }
})

test('a refusal stands beside the buttons until the next try, for Publish and for Keep', async ({ page }) => {
  await open(page, 'UpdateWrite', { answers: 'wait' })
  await words(page).fill('It is all here.')
  await enter(page, 'Publish')
  await expect(button(page, 'Publish')).toHaveAttribute('data-pending')
  await answerNext(page, 'no')
  await expect(button(page, 'Publish')).not.toHaveAttribute('data-pending')
  await expect(page.locator('.refused')).toHaveText('Not published. The server said no. What you wrote is still here.')
  await expect(words(page)).toHaveValue('It is all here.')

  await enter(page, 'Save draft')
  await expect(button(page, 'Save draft')).toHaveAttribute('data-pending')
  await expect(page.locator('.refused')).toBeEmpty()
  await answerNext(page, 'no')
  await expect(button(page, 'Save draft')).not.toHaveAttribute('data-pending')
  await expect(page.locator('.refused')).toHaveText('Not saved. The server said no. What you wrote is still here.')
  await expect(words(page)).toHaveValue('It is all here.')

  await enter(page, 'Save draft')
  await expect(page.locator('.refused')).toBeEmpty()
  await answerNext(page)
  await expect(button(page, 'Save draft')).not.toHaveAttribute('data-pending')
  await expect(page.locator('.refused')).toBeEmpty()
})

test('what is written while a save is on its way stays, also if it matches what stood there before', async ({ page }) => {
  for (const action of ['Save draft', 'Publish'] as const) {
    await open(page, 'UpdateWrite', { answers: 'wait' })
    const original = await words(page).inputValue()
    await words(page).fill('It is all here.')
    await enter(page, action)
    await expect(button(page, action)).toHaveAttribute('data-pending')
    await words(page).fill(original)
    await answerNext(page)
    await expect(button(page, action)).not.toHaveAttribute('data-pending')
    await expect(words(page)).toHaveValue(original)
    expect((await drafts(page))['update']?.text).toBe(original)
    await expect(page.locator('.update-changed')).toHaveCount(0)
  }
})

test('without a draft nothing is chosen, and nothing can be sent before somebody did', async ({ page }) => {
  await open(page, 'UpdateNew')
  for (const name of ['On track', 'At risk', 'Off track']) await expect(health(page, name)).not.toBeChecked()
  await expect(button(page, 'Publish')).toBeDisabled()
  await words(page).fill('It begins.')
  await expect(button(page, 'Publish')).toBeDisabled()
  await health(page, 'On track').click()
  await expect(button(page, 'Publish')).toBeEnabled()
  await enter(page, 'Save draft')
  expect(await called(page)).toEqual(['onKeep new on_track: It begins.'])
  await expect(page.locator('.update-who')).toContainText('You wrote this draft')
  await expect(button(page, /^More options/)).toHaveText(/Nonlinear requests an update every second Friday/)
  await enter(page, /^More options/)
  expect((await called(page)).at(-1)).toBe('onEvery')
})

test('if an agent changes its draft while the owner writes, neither text is lost', async ({ page }) => {
  const theirs = { id: 2, health: 'on_track', drafted_by: 'agent-e', at: Date.UTC(2026, 11, 16, 12), done_since: [], text: 'Another text of the agent.' }
  await open(page, 'UpdateWrite')
  await words(page).fill('My own words.')
  await others(page, { draft: theirs })
  await expect(words(page)).toHaveValue('My own words.')
  const said = page.getByText('agent-e changed the draft while you were editing. Your changes are still here.')
  await expect(said).toBeVisible()
  // One sentence about it is enough.
  await expect(page.getByText(/updated this draft while you had it open/)).toHaveCount(0)
  // Until both were compared, a press would put the owner's words over ones that they haven't read.
  await page.waitForTimeout(500)
  await enter(page, 'Publish')
  await enter(page, 'Save draft')
  expect(await called(page)).toEqual([])
  await enter(page, 'Compare both')
  await expect(page.getByRole('alertdialog')).toContainText('Another text of the agent.')
  await enter(page, 'Use mine')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(words(page)).toHaveValue('My own words.')
  await expect(said).toHaveCount(0)

  await others(page, { draft: { ...theirs, text: 'A third one.' } })
  await enter(page, 'Compare both')
  await enter(page, 'Keep saved draft')
  await expect(words(page)).toHaveValue('A third one.')
  await expect(said).toHaveCount(0)
  // Whoever has just compared both needs no word about it.
  await expect(page.getByText(/updated this draft while you had it open/)).toHaveCount(0)
  // Who isn't writing just sees the new one.
  await others(page, { draft: { ...theirs, text: 'A fourth one.' } })
  await expect(words(page)).toHaveValue('A fourth one.')
})

test('if the draft is published elsewhere while the owner writes, their words aren’t published after it by themselves', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await words(page).fill('My own words.')
  await others(page, { draft: null })
  await expect(page.getByText('The saved draft is gone. Your text is still here.')).toBeVisible()
  await expect(button(page, 'Publish')).toBeDisabled()
  // Right after a change the page takes no press.
  await page.waitForTimeout(500)
  await enter(page, 'Use text for next update')
  await expect(words(page)).toBeFocused()
  await health(page, 'On track').click()
  await enter(page, 'Publish')
  expect(await called(page)).toEqual(['onPublish new on_track: My own words.'])
})

test('throwing one’s own words away in "Compare both" has an Undo', async ({ page }) => {
  const theirs = { id: 2, health: 'on_track', drafted_by: 'agent-e', at: Date.UTC(2026, 11, 16, 12), done_since: [], text: 'Another text of the agent.' }
  await open(page, 'UpdateWrite')
  await words(page).fill('My own words.')
  await others(page, { draft: theirs })
  await enter(page, 'Compare both')
  await enter(page, 'Keep saved draft')
  await expect(words(page)).toHaveValue('Another text of the agent.')
  await expect(page.locator('.toasts')).toContainText('Draft discarded')
  await enter(page, 'Undo')
  await expect(words(page)).toHaveValue('My own words.')
})

/** The page's own clock stands still until the test moves it on. Otherwise a busy Mac would decide. */
const stopClock = (page: Page) => page.evaluate(() => {
  const from = performance.now()
  const moved = { by: 0 }
  performance.now = () => from + moved.by
  Object.assign(window, { goOn: (by: number) => { moved.by += by } })
})
const goOn = (page: Page, by: number) => page.evaluate((ms) => { (window as unknown as { goOn: (by: number) => void }).goOn(ms) }, by)
const anew = { id: 2, health: 'off_track', drafted_by: 'agent-e', at: Date.UTC(2026, 11, 16, 12), done_since: [], text: 'Nobody has read this.' }

test('if an agent writes its draft anew, nothing is published in that moment, and it says so', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await stopClock(page)
  await button(page, 'Publish').focus()
  await others(page, { draft: { ...anew, health: 'on_track' } })
  await expect(words(page)).toHaveValue('Nobody has read this.')
  await expect(page.getByRole('status').filter({ hasText: 'agent-e updated this draft while you had it open.' })).toBeVisible()
  // By key, and as VoiceOver presses.
  await page.keyboard.press('Enter')
  await button(page, 'Publish').evaluate((one) => { (one as HTMLElement).click() })
  await goOn(page, 399)
  await enter(page, 'Save draft')
  await enter(page, 'Publish')
  expect(await called(page)).toEqual([])
  // Whoever pressed hears that nothing was sent, and why.
  const tooSoon = page.locator('.refused').filter({ hasText: 'This draft changed just before you pressed.' })
  await expect(tooSoon).toContainText('Not published.')
  await goOn(page, 2)
  await enter(page, 'Publish')
  await expect(tooSoon).toHaveCount(0)
  expect(await called(page)).toEqual(['onPublish 2 on_track: Nobody has read this.'])
})

for (const { size: window, ...look } of smallLooks) {
  test(`${look.theme}, ${look.mode}: what is said about a new draft can be read, and fits`, async ({ page }) => {
    await page.setViewportSize(window)
    await open(page, 'UpdateWrite', look)
    await others(page, { draft: anew })
    await expect(page.locator('.update-anew')).not.toBeEmpty()
    await expectGoodInside(page, 'main')
  })
}

test('only another health is a change too, also beside the one that the owner chose', async ({ page }) => {
  await open(page, 'UpdateWrite')
  const text = await words(page).inputValue()
  await health(page, 'At risk').focus()
  await page.keyboard.press('Space')
  await stopClock(page)
  await others(page, { draft: { ...anew, text } })
  await expect(health(page, 'At risk')).toBeChecked()
  const said = page.getByText('agent-e updated this draft while you had it open and set the status to “Off track”.')
  await expect(said).toBeVisible()
  await enter(page, 'Publish')
  expect(await called(page)).toEqual([])
  await goOn(page, 401)
  // Whoever writes or chooses something has seen it.
  await words(page).fill('Another one.')
  await expect(said).toHaveCount(0)
  await others(page, { draft: { ...anew, text, health: 'on_track' } })
  const other = page.getByText('agent-e updated this draft while you had it open and set the status to “On track”.')
  await expect(other).toBeVisible()
  await health(page, 'Off track').focus()
  await page.keyboard.press('Space')
  await expect(other).toHaveCount(0)
  await others(page, { draft: { ...anew, text } })
  await expect(said).toBeVisible()
  await goOn(page, 401)
  await enter(page, 'Publish')
  await expect(said).toHaveCount(0)
  expect(await called(page)).toEqual(['onPublish 2 off_track: Another one.'])
})

test('what the owner keeps as a draft isn’t said to be written anew', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await words(page).fill('My own words.')
  await enter(page, 'Save draft')
  await expect(page.locator('.update-who')).toContainText('You wrote this draft')
  await expect(page.getByText(/updated this draft while you had it open/)).toHaveCount(0)
  await enter(page, 'Publish')
  await expect.poll(() => called(page)).toHaveLength(2)
})

test('after one’s own save has come back, the same words from somebody else count as a change', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await words(page).fill('My own words.')
  await enter(page, 'Save draft')
  await expect(page.locator('.update-who')).toContainText('You wrote this draft')
  await expect(page.getByText(/updated this draft while you had it open/)).toHaveCount(0)
  await stopClock(page)
  await others(page, { draft: { ...anew, health: 'on_track', text: 'Another draft.' } })
  await expect(words(page)).toHaveValue('Another draft.')
  await goOn(page, 401)
  await others(page, { draft: { ...anew, health: 'on_track', text: 'My own words.' } })
  await expect(words(page)).toHaveValue('My own words.')
  await expect(page.getByRole('status').filter({ hasText: 'agent-e updated this draft while you had it open.' })).toBeVisible()
  await enter(page, 'Publish')
  expect(await called(page)).toEqual(['onKeep 2 on_track: My own words.'])
  await goOn(page, 401)
  await enter(page, 'Publish')
  expect(await called(page)).toEqual(['onKeep 2 on_track: My own words.', 'onPublish 2 on_track: My own words.'])
})

test('before the first update a number says since when it was counted', async ({ page }) => {
  await open(page, 'UpdateNew')
  await enter(page, /^\d+ done, since the project began: show the issues$/)
  expect((await called(page))[0]).toMatch(/^onShowIssues Done, since the project began: /)
})

test('it copies as Markdown', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await enter(page, 'Copy as Markdown')
  const [markdown = ''] = await called(page)
  expect(markdown).toContain('## Claims and status: update for December 16')
  expect(markdown).toContain('The milestone Everything out of the other tracker was due on December 13. 4 of 16 issues still open.')
  expect(markdown).toContain('- 2 sent back: TST-21, TST-12')
})

test('while Nonlinear doesn’t answer, nothing is sent, and what was counted still opens', async ({ page }) => {
  await open(page, 'UpdateWrite', { off: '1' })
  await enter(page, 'Publish')
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await enter(page, 'Save draft')
  await enter(page, '1 stuck, since the last update, on December 14: show the issues')
  expect(await called(page)).toEqual(['onShowIssues Stuck, since the last update: TST-35'])
})

test('in the smallest window what was counted is one line under the words', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'UpdateWrite')
  await expect(counts(page)).toHaveText('Counted by Nonlinear5 done1 added2 sent back1 stuck2 waiting on you')
  expect((await counts(page).boundingBox())?.y).toBeGreaterThan((await words(page).boundingBox())?.y ?? 0)
  await expect(button(page, 'Publish')).toBeInViewport()
})

const says = (page: Page) => page.locator('.course-says')

test('too young: it says when it can be read, and after how many weeks can be set', async ({ page }) => {
  await open(page, 'ProjectYoung')
  await expect(says(page)).toHaveText('It’s too early to estimate a finish date. Estimates need 3 full weeks of data. So far, 2 of 3. Check again on Monday.')
  await expect(says(page).locator('strong')).toHaveText('It’s too early to estimate a finish date.')
  const more = button(page, /^More options/)
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  await more.click()
  const after = page.getByRole('radiogroup', { name: 'Estimate a finish date after' })
  await expect(after.getByRole('radio', { name: '3 weeks' })).toBeChecked()
  await expect(page.getByText('Estimates based on only one or two weeks are often inaccurate.')).toBeVisible()
  const press = async (name: string) => {
    await after.getByRole('radio', { name }).focus()
    await page.keyboard.press('Enter')
  }
  await press('Never')
  await expect(says(page)).toHaveCount(0)
  // The way back stays.
  await press('Other…')
  await page.keyboard.type('x')
  await expect(page.getByText('Enter a whole number greater than 0.')).toBeVisible()
  await page.keyboard.press('Backspace')
  await page.keyboard.type('5')
  await page.keyboard.press('Enter')
  await expect(after.getByRole('radio', { name: '5 weeks' })).toBeChecked()
  await expect(says(page)).toContainText('Estimates need 5 full weeks')
  expect(await called(page)).toEqual(['onSayAfter never', 'onSayAfter 5'])
})

test('a number that was just chosen is waited for, and any number can be typed', async ({ page }) => {
  await open(page, 'ProjectYoung', { answers: 'never' })
  await enter(page, /^More options/)
  const after = page.getByRole('radiogroup', { name: 'Estimate a finish date after' })
  await after.getByRole('radio', { name: '1 week' }).focus()
  await page.keyboard.press('Enter')
  const course = page.getByRole('region', { name: 'Issues, week by week' })
  await expect(says(page)).toHaveCount(0)
  await expect(course).toContainText('Counting…')
  await after.getByRole('radio', { name: 'Other…' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('1000')
  await page.keyboard.press('Enter')
  await expect(after.getByRole('radio', { name: '1,000 weeks' })).toBeChecked()
  expect(await called(page)).toEqual(['onSayAfter 1', 'onSayAfter 1000'])
})

test('it grows: the numbers are said, those that were added open, and the choice stays reachable', async ({ page }) => {
  await open(page, 'ProjectGrows')
  await expect(says(page)).toHaveText('Work is added faster than it’s completed. In the last 8 weeks, 24 issues were added and 12 were finished. At this rate, the work won’t finish.')
  await enter(page, 'Show 24 added issues')
  expect((await called(page))[0]).toMatch(/^onShowIssues Issues added during this period: (TST-\d+, ){23}TST-\d+$/)
  await enter(page, /^More options/)
  const after = page.getByRole('radiogroup', { name: 'Estimate a finish date after' })
  await expect(after.getByRole('radio', { name: '3 weeks' })).toBeChecked()
  await after.getByRole('radio', { name: 'Never' }).focus()
  await page.keyboard.press('Enter')
  await expect(says(page)).toHaveCount(0)
  expect((await called(page))[1]).toBe('onSayAfter never')
})

test('a project that would begin too early says so, with both ways out', async ({ page }) => {
  await open(page, 'ProjectWaits')
  const note = page.getByRole('heading', { name: 'This project starts 11 days before Claims and status ends' })
  await expect(note).toBeVisible()
  await expect(page.getByText('Phone app waits for Claims and status. It starts on January 18, but the other project ends on January 29.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Claims and status ends on January 29. Phone app starts on January 18: 11 days of overlap.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open the timeline' })).toHaveAttribute('href', '#timeline')
  // The first unfinished milestone is current even before the first update.
  await expect(page.getByText('Now', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Latest update' }).getByRole('button', { name: 'Write update…' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Milestones' })).toContainText('This project depends on Claims and status. Agents see its issues last in each group, urgent and non-urgent.')
  await expect(page.getByRole('slider')).toHaveCount(0)

  await button(page, 'Delay by 11 days').focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(note).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Milestones' })).toBeFocused()
  expect(await called(page)).toEqual(['onShift 11'])
  await expect(button(page, 'Start date: January 29')).toBeVisible()
})

test('it doesn’t have to wait, and one that ends earlier isn’t in its way', async ({ page }) => {
  await open(page, 'ProjectWaits')
  await enter(page, 'Remove dependency')
  await expect(page.getByRole('heading', { name: /^This project starts/ })).toHaveCount(0)
  expect(await called(page)).toEqual(['onWaitsFor 1 off'])
  await expect(page.getByRole('region', { name: 'Milestones' })).not.toContainText('Agents see its issues last in each group, urgent and non-urgent.')

  await open(page, 'ProjectWaits')
  const other = await shown(page)
  await others(page, { others: [{ ...other, waits_for: [], project: { ...other.project, id: 1, name: 'Claims and status', state: 'started', due_on: '2027-01-10' } }] })
  await expect(page.getByRole('heading', { name: /^This project starts/ })).toHaveCount(0)
  // It still waits, and says so.
  await expect(page.getByRole('region', { name: 'Milestones' })).toContainText('Agents see its issues last in each group, urgent and non-urgent.')
})

test('the timeline link gives the focus to Milestones when the projects no longer overlap', async ({ page }) => {
  await open(page, 'ProjectWaits')
  await page.getByRole('link', { name: 'Open the timeline' }).focus()
  await others(page, { others: [] })
  await expect(page.getByRole('region', { name: 'Milestones' })).toBeFocused()
})

test('Look at both gives the focus back to the words when the other draft goes', async ({ page }) => {
  await open(page, 'UpdateWrite')
  await words(page).fill('My own words.')
  await others(page, { draft: { id: 2, health: 'on_track', drafted_by: 'agent-a', at: Date.UTC(2026, 11, 16, 12), done_since: [], text: 'Other words.' } })
  await button(page, 'Compare both').focus()
  await others(page, { draft: null })
  await expect(words(page)).toBeFocused()
  await expect(words(page)).toHaveValue('My own words.')
})

test('a project that runs already isn’t told that it begins too early', async ({ page }) => {
  await open(page, 'ProjectWaits')
  const planned = await shown(page)
  await others(page, { planned: { ...planned, project: { ...planned.project, state: 'started', starts_on: '2026-12-01' } } })
  await expect(page.getByRole('region', { name: 'Issues, week by week' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^This project starts/ })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'On the timeline' })).toHaveCount(0)
})

test('the words on the timeline stand below both bars, and count only the days on which both run', async ({ page }) => {
  await open(page, 'ProjectWaits')
  const planned = await shown(page)
  for (const [starts_on, due_on, days] of [['2026-12-20', '2027-01-30', 40], ['2027-01-05', '2027-01-20', 15], ['2027-01-18', '2027-03-31', 11]] as const) {
    await others(page, { planned: { ...planned, project: { ...planned.project, starts_on, due_on } } })
    const words = page.locator('.waits-long')
    await expect(words).toHaveText(`${String(days)} days of overlap`)
    const under = await words.evaluate((one) => {
      const { top, left, right } = one.getBoundingClientRect()
      const time = one.closest('.waits-time')?.getBoundingClientRect()
      const lowest = Math.max(...[...document.querySelectorAll('.waits-bar, .waits-both')].map((bar) => bar.getBoundingClientRect().bottom))
      return { isBelow: top >= lowest, isInside: left >= (time?.left ?? 0) - 1 && right <= (time?.right ?? 0) + 1 }
    })
    expect(under, starts_on).toEqual({ isBelow: true, isInside: true })
  }
  // How far it has to move is something else: until the other one ends.
  await others(page, { planned: { ...planned, project: { ...planned.project, starts_on: '2027-01-05', due_on: '2027-01-20' } } })
  await expect(button(page, 'Delay by 24 days')).toBeVisible()
  // When the other project starts later, the days together begin with the later of the two starts.
  const laterOther = { ...planned, waits_for: [], project: { ...planned.project, id: 1, name: 'Claims and status', state: 'started', starts_on: '2027-01-20', due_on: '2027-01-29' } }
  await others(page, { planned: { ...planned, project: { ...planned.project, starts_on: '2027-01-18', due_on: '2027-03-31' } }, others: [laterOther] })
  await expect(button(page, 'Delay by 11 days')).toBeVisible()
  await expect(page.locator('.waits-long')).toHaveText('9 days of overlap')
  await expect(page.getByRole('img', { name: 'Claims and status ends on January 29. Phone app starts on January 18: 9 days of overlap.' })).toBeVisible()
  const edges = await page.locator('.waits-time').evaluate((time) => {
    const bars = [...time.querySelectorAll('.waits-bar')].map((one) => one.getBoundingClientRect().left)
    const both = time.querySelector('.waits-both')?.getBoundingClientRect().left ?? 0
    return { otherLeft: bars[0] ?? 0, mineLeft: bars[1] ?? 0, bothLeft: both }
  })
  expect(edges.otherLeft).toBeGreaterThan(edges.mineLeft)
  expect(Math.abs(edges.bothLeft - edges.otherLeft)).toBeLessThan(1)
  // If this one finishes before the other starts, no days run at the same time.
  await others(page, { planned: { ...planned, project: { ...planned.project, starts_on: '2027-01-05', due_on: '2027-01-15' } }, others: [laterOther] })
  await expect(page.locator('.waits-both')).toHaveCount(0)
  await expect(page.locator('.waits-long')).toHaveCount(0)
  await expect(button(page, 'Delay by 24 days')).toBeVisible()
})

test('after a no the note stays, and can be pressed again', async ({ page }) => {
  await open(page, 'ProjectWaits', { answers: 'no' })
  await enter(page, 'Delay by 11 days')
  await expect.poll(async () => {
    await page.keyboard.press('Enter')
    return (await called(page)).length
  }).toBeGreaterThan(1)
  await expect(page.getByRole('heading', { name: /^This project starts 11 days/ })).toBeVisible()
})

/** The overlap note goes away, and in the very moment in which it goes a key comes. Whether the page hears it. */
const hearsAKeyAfterWaits = (page: Page, detail: object | null) => page.evaluate(async (with_) => {
  let hears = false
  const listen = () => { hears = true }
  document.addEventListener('keydown', listen)
  window.dispatchEvent(with_ === null ? new CustomEvent('gallery-next') : new CustomEvent('gallery-others', { detail: with_ }))
  while (document.querySelector('.waits-note')) await new Promise((go) => { setTimeout(go) })
  await Promise.resolve()
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }))
  document.removeEventListener('keydown', listen)
  return hears
}, detail)

test('after a refused press on the overlap note, a removal elsewhere rests the keys for a moment', async ({ page }) => {
  for (const name of ['Delay by 11 days', 'Remove dependency'] as const) {
    await open(page, 'ProjectWaits', { answers: 'wait' })
    await enter(page, name)
    await expect(button(page, name)).toHaveAttribute('data-pending')
    await expect.poll(() => called(page)).toHaveLength(1)
    await answerNext(page, 'no')
    await expect(button(page, name)).not.toHaveAttribute('data-pending')
    await expect(button(page, name)).toBeFocused()
    const planned = await shown(page)
    expect(await hearsAKeyAfterWaits(page, { planned: { ...planned, waits_for: [] } }), name).toBe(false)
    await expect(page.getByRole('region', { name: 'Milestones' })).toBeFocused()
  }
})

test('a change that the owner sent on the overlap note lets the keys go on at once', async ({ page }) => {
  await open(page, 'ProjectWaits', { answers: 'never' })
  await enter(page, 'Delay by 11 days')
  await expect(button(page, 'Delay by 11 days')).toHaveAttribute('data-pending')
  const planned = await shown(page)
  expect(await hearsAKeyAfterWaits(page, { planned: { ...planned, waits_for: [] } })).toBe(true)
  await expect(page.getByRole('region', { name: 'Milestones' })).toBeFocused()

  await open(page, 'ProjectWaits', { answers: 'wait' })
  await enter(page, 'Remove dependency')
  await expect(button(page, 'Remove dependency')).toHaveAttribute('data-pending')
  await expect.poll(() => called(page)).toHaveLength(1)
  expect(await hearsAKeyAfterWaits(page, null)).toBe(true)
  await expect(page.getByRole('region', { name: 'Milestones' })).toBeFocused()
})
