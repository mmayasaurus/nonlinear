import { expect, test, type Locator, type Page } from '@playwright/test'
import { expectNoBarriers, inLooks, palettes } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// The question whether a name in a new folder is one of the owner's agents, under "Waiting on
// you", and the page with all folders. Both in the gallery, on a made-up store.

const questions = ['WaitingFolder', 'WaitingFolders', 'WaitingFolderYes', 'WaitingFolderNo', 'WaitingFolderOff', 'WaitingFolderOdd']
const pages = ['CrewFolders', 'CrewFoldersNone', 'CrewFoldersOff', 'CrewFoldersClosed', 'CrewFoldersOdd']

const gallery = async (page: Page, query: Record<string, string>): Promise<string[]> => {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${new URLSearchParams(query).toString()}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
/** One of the screens alone. */
const open = (page: Page, only: string, look: Record<string, string> = {}) => gallery(page, { only, ...look })

/** The list at the left measures its lines once they are drawn. Until they stand still, one can
    lie over another. */
const standsStill = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        let [before, same] = ['', 0]
        const look = () => {
          const now = [...document.querySelectorAll('.pane-list [role=option]')].map((one) => Math.round(one.getBoundingClientRect().top)).join()
          same = now === before ? same + 1 : 0
          before = now
          if (same >= 3) done()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )

const YES = 'Yes, that is them'
const NO = 'No'
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const answers = (page: Page) => page.getByRole('group', { name: 'Your answer' })
const answer = (page: Page, which: typeof YES | typeof NO) => answers(page).getByRole('button', { name: which === YES ? /^Yes/ : /^No/ })
const opened = (page: Page) => page.locator('.opened')
/** What the page says by itself, for whoever can't see that something has changed. */
const says = (page: Page, words: string) => expect(page.getByRole('status').filter({ hasText: words })).toBeVisible()
const sent = (page: Page) => page.getByRole('list', { name: 'What was sent' }).getByRole('listitem')
const notSaved = (page: Page) => page.getByRole('list', { name: 'What isn’t saved' }).getByRole('listitem')
/** Something that the server or another window does meanwhile. */
const meanwhile = (page: Page, what: string) => page.evaluate((does) => window.dispatchEvent(new CustomEvent('gallery-do', { detail: does })), what)
/** Each says too which answer the page showed, by its time. */
const listed = (id: number, counts: boolean) => new RegExp(`^\\{"window":\\{"answer_name_folder":\\{"id":${String(id)},"counts":${String(counts)},"seen":(null|\\d+)\\}\\}\\}$`)
/** The same call from the question. In the gallery its number is that of the folder and 60. */
const answered = (ask: number, words: string) => listed(ask - 60, words === YES)
const asking = (on: boolean) => JSON.stringify({ window: { ask_about_folders: { on } } })
const AWAY = 'Nonlinear isn’t running. Try again in a moment.'
/** Where it says that the server didn't take something, and why. */
const refusal = (inside: Page | Locator) => inside.locator('.refused')
/** Where it says what another window did. */
const fromElsewhere = (inside: Page | Locator) => inside.locator('.folder-elsewhere, .folders-elsewhere')

/** Nothing is cut off but the second line of each question in the list: that is one line on
    purpose, and the whole of it stands where the question is open. */
const nothingElseCutOff = async (page: Page, what?: string) => {
  await page.locator('.waits-folder').evaluateAll((all) => { for (const one of all) one.setAttribute('aria-hidden', 'true') })
  await expectNothingCutOff(page, what)
}

// ---------- How it looks ----------

for (const { theme, mode } of palettes) {
  // Every one of them in the usual theme, and one of each kind in every other.
  const isUsual = theme === palettes[0]?.theme
  test(`${theme}, ${mode}: what is asked about folders can be read`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const only of isUsual ? [...questions, ...pages] : ['WaitingFolder', 'CrewFolders']) {
      const said = await open(page, only, { theme, mode })
      await standsStill(page)
      await expectNoBarriers(page)
      expect(said, only).toEqual([])
    }
  })
}

for (const font of inLooks(['atkinson', 'lexend'] as const)) {
  test(`${font}: in the smallest window nothing is cut off, and all of it is big enough to press`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 960, height: 640 })
    for (const only of [...questions, ...pages]) {
      await open(page, only, { mode: 'light', font })
      await standsStill(page)
      await nothingElseCutOff(page, only)
      await expectBigEnough(page, 'main')
    }
    // Both answers are in sight at once, below a long path.
    await open(page, 'WaitingFolder', { mode: 'light', font })
    for (const which of [YES, NO] as const) await expect(answer(page, which)).toBeInViewport({ ratio: 1 })
  })
}

// ---------- The question ----------

test('the name and the folder stand on lines of their own, and there are two answers and no field', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await expect(opened(page).getByRole('article')).toMatchAriaSnapshot(`
    - text: Nonlinear asks you something
    - heading "Is this one of your agents?" [level=2]
    - paragraph: An agent started in a new folder. A file there identifies the agent, but it could have come from someone else’s project. Nonlinear asks you to confirm once.
    - term: Agent name in file
    - definition: agent-d
    - term: Folder
    - definition: /Users/ somebody/ Documents/ Projects for others/ 2026/ Winter catalogue/ shop-website/ .worktrees/ new-front-page
    - term: Your answer applies to
    - definition:
      - text: This folder, all worktrees for this project, and their subfolders without a name file
      - button "About worktrees"
    - group "Your answer":
      - button /Yes, that is them The agent goes on under this name by itself\\./
      - button /No Nobody works under this name there\\./
    - heading "Until you answer" [level=3]
    - list:
      - listitem: The agent can look at everything in Nonlinear.
      - listitem: It can’t claim an issue or change anything in Nonlinear.
    - paragraph: You can change your answer at any time, under Crew and accounts.
  `)
  await expect(opened(page).getByRole('textbox')).toHaveCount(0)
  // Whoever copies the folder gets it as it is, although it goes over two lines.
  const { text } = await seen(opened(page).locator('.folder-path'))
  expect(text).toBe('/Users/somebody/Documents/Projects for others/2026/Winter catalogue/shop-website/.worktrees/new-front-page')
  // The server's text has both in it too, as Markdown. Nothing of it is shown.
  await expect(opened(page).getByText('agent-d')).toHaveCount(1)
  await expect(opened(page).locator('.markdown')).toHaveCount(0)
  await button(page, 'About worktrees').click()
  await expect(page.getByRole('dialog', { name: 'About worktrees' })).toContainText('worktree')
})

test('without git the answer counts for this folder and what is in it', async ({ page }) => {
  await open(page, 'WaitingFolders')
  await expect(opened(page).getByRole('definition').last()).toHaveText('This folder and subfolders without their own name file')
  await expect(button(page, 'About worktrees')).toHaveCount(0)
  // Two of them wait. The list tells them apart by the name and the folder.
  await expect(page.getByRole('option', { name: /Is this one of your agents\?.*agent-d.*new-front-page/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /Is this one of your agents\?.*agent-c.*label-printer/ })).toBeVisible()
})

test('one press answers, and then the question stands under “Closed”, where it can be answered again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'WaitingFolder')
  await expect(page.getByText('5 items, the oldest since yesterday')).toBeVisible()
  await answer(page, YES).click()
  await expect(sent(page)).toHaveText([answered(62, YES)])
  await expect(page.getByText('4 items, the oldest since yesterday')).toBeVisible()
  // The next one that waits opens. What the answer did is said, and it is one press away.
  await says(page, 'Your answer is sent. The agent goes on under this name by itself. Next: agent-b, Should answered questions stay')
  await expect(opened(page)).toContainText('Should answered questions stay')
  await page.getByRole('option', { name: /agent-d.*new-front-page.*You: “Yes, that is them”/ }).click()
  await expect(opened(page)).toContainText('Nonlinear asked you this')
  await expect(opened(page)).toContainText('The agent automatically continues under this name.')
  await expect(opened(page)).toContainText(/You answered (today|yesterday) at/)
  await expect(opened(page).getByText(`“${YES}”`)).toBeVisible()
  await expect(answers(page)).toHaveCount(0)
  // It came from here, so nothing is said about another window.
  await expect(fromElsewhere(page)).toBeEmpty()
  await expect(page.getByRole('link', { name: 'All folders' })).toHaveAttribute('href', '#folders')

  await button(page, 'Change answer').click()
  await expect(answer(page, YES)).toContainText('Your answer so far')
  await expect(answer(page, NO)).not.toContainText('so far')
  // What it says already isn't sent again.
  await answer(page, YES).click()
  await expect(answers(page)).toHaveCount(0)
  await expect(sent(page)).toHaveCount(1)
  await button(page, 'Change answer').click()
  await answer(page, NO).click()
  await expect(sent(page)).toHaveText([answered(62, YES), answered(62, NO)])
  await expect(opened(page).getByText('“No”')).toBeVisible()
  await expect(opened(page)).toContainText('The agent can’t work under this name here.')
  await expect(answers(page)).toHaveCount(0)
  await expect(fromElsewhere(page)).toBeEmpty()
})

test('an answer that is on its way says so, and is sent once', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'holds')
  await answer(page, NO).click()
  await expect(page.getByText('On its way: “No”')).toBeVisible()
  for (const which of [YES, NO] as const) await answer(page, which).click({ force: true })
  await expect(sent(page)).toHaveText([answered(62, NO)])
  await expect(opened(page)).toContainText('Nonlinear asks you something')
  // Whoever looks at something else meanwhile finds it so again.
  await button(page, 'Look at something else').click()
  await button(page, 'Come back').click()
  await expect(page.getByText('On its way: “No”')).toBeVisible()
  await answer(page, YES).click({ force: true })
  await expect(sent(page)).toHaveCount(1)
  await meanwhile(page, 'answers')
  await expect(opened(page).getByText('“No”')).toBeVisible()
  await expect(fromElsewhere(page)).toBeEmpty()
  await expect(sent(page)).toHaveCount(1)
})

test('an answer that failed stays where it is and can be sent again, or the other one', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'fails')
  await answer(page, YES).click()
  await expect(refusal(page)).toContainText(AWAY)
  await expect(opened(page)).toContainText('Nonlinear asks you something')
  await expect(answer(page, YES)).toBeFocused()
  await answer(page, YES).click()
  await expect(sent(page)).toHaveText([answered(62, YES), answered(62, YES)])
  await expect(refusal(page)).toContainText(AWAY)
  await expect(answer(page, YES)).toBeFocused()
  await meanwhile(page, 'works')
  await answer(page, NO).click()
  await expect(sent(page)).toHaveText([answered(62, YES), answered(62, YES), answered(62, NO)])
  // Then it is over like any other, and the next one opens.
  await says(page, 'Your answer is sent. Nobody works under this name there. Next: agent-b')
  await page.getByRole('option', { name: /agent-d.*new-front-page/ }).click()
  await expect(opened(page).getByText('“No”')).toBeVisible()
  await expect(refusal(page)).toBeEmpty()
  await expect(notSaved(page)).toHaveCount(0)
})

test('without Nonlinear nothing can be answered, and it says why', async ({ page }) => {
  const WHY = 'Unavailable while Nonlinear isn’t responding'
  /** The keyboard gets there, and then it says why, to whoever sees it and to whoever doesn't. */
  const saysWhy = async (one: Locator) => {
    await one.focus()
    await expect(one).toBeFocused()
    await expect(page.getByRole('tooltip')).toHaveText(WHY)
    await expect(one).toHaveAccessibleDescription(new RegExp(WHY))
    await one.blur()
    await expect(page.getByRole('tooltip')).toHaveCount(0)
  }
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'away')
  await expect(answer(page, YES)).toHaveAttribute('aria-disabled', 'true')
  for (const which of [YES, NO] as const) await saysWhy(answer(page, which))
  await answer(page, YES).click({ force: true })
  await expect(sent(page)).toHaveCount(0)
  await open(page, 'WaitingFolderYes')
  await meanwhile(page, 'away')
  await saysWhy(button(page, 'Change answer'))
  await open(page, 'CrewFolders')
  await meanwhile(page, 'away')
  await saysWhy(choice(page, 'garden-planner', 'Yes'))
  await saysWhy(page.getByRole('switch'))
  await choice(page, 'garden-planner', 'Yes').click({ force: true })
  await page.getByRole('switch').click({ force: true })
  await expect(sent(page)).toHaveCount(0)
})

test.describe('on a day that isn’t 24 hours long', () => {
  test.use({ timezoneId: 'America/New_York' })
  // In the evening of the day with 25 hours, and just after the one with 23.
  for (const now of ['2026-11-01T23:30:00-05:00', '2026-03-09T00:30:00-04:00']) {
    test(`the oldest still waits since yesterday: ${now}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(now))
      await open(page, 'WaitingFolder')
      await expect(page.getByText('5 items, the oldest since yesterday')).toBeVisible()
    })
  }
})

test('while another answer is on its way, nothing stays as it is, wherever that was given', async ({ page }) => {
  await open(page, 'WaitingFolderYes')
  await button(page, 'Change answer').click()
  await meanwhile(page, 'holds')
  await answer(page, NO).click()
  await expect(page.getByText('On its way: “No”')).toBeVisible()
  await expect(button(page, 'Leave it as it is')).toBeDisabled()
  // The page is made anew, so it knows only what the store has. The answer could come from the
  // page with all folders just as well.
  await button(page, 'Look at something else').click()
  await button(page, 'Come back').click()
  await expect(page.getByText('On its way: “No”')).toBeVisible()
  await expect(button(page, 'Leave it as it is')).toBeDisabled()
  await meanwhile(page, 'answers')
  await expect(opened(page).getByText('“No”')).toBeVisible()
  await expect(button(page, 'Change answer')).toBeEnabled()
  await expect(answers(page)).toHaveCount(0)
  await expect(sent(page)).toHaveText([answered(62, NO)])
})

test('a second window that answered first is said, and so is one that turned the question off', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'other-window-yes')
  await says(page, 'You answered this in another window.')
  await expect(opened(page).getByText(`“${YES}”`)).toBeVisible()
  // The next answer from here is no longer about the other window.
  await button(page, 'Change answer').click()
  await answer(page, NO).click()
  await expect(opened(page).getByText('“No”')).toBeVisible()
  await expect(fromElsewhere(page)).toBeEmpty()

  await open(page, 'WaitingFolder')
  await meanwhile(page, 'other-window-off')
  await says(page, 'You turned this question off in another window.')
  await expect(opened(page)).toContainText('You didn’t answer')
  await expect(opened(page)).not.toContainText('This no longer applies')
  await expect(opened(page)).toContainText('You can still answer here at any time.')
  // It can be answered all the same.
  await button(page, 'Answer').click()
  await expect(answer(page, YES)).not.toContainText('so far')
  await answer(page, YES).click()
  await expect(sent(page)).toHaveText([answered(62, YES)])
  await expect(opened(page).getByText(`“${YES}”`)).toBeVisible()
})

const STAYS = 'Couldn’t save your “No” answer. Meanwhile you also answered "Yes". It stays "Yes" until you answer again.'

test('an answer that hasn’t seen the newest one doesn’t win over it, and can be given again', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'holds')
  await answer(page, NO).click()
  await expect(page.getByText('On its way: “No”')).toBeVisible()
  await meanwhile(page, 'other-window-yes')
  await expect(opened(page).getByText(`“${YES}”`, { exact: true })).toBeVisible()
  await meanwhile(page, 'answers')
  await expect(refusal(page)).toHaveText(STAYS)
  // One sentence says it, and both answers are there.
  await expect(fromElsewhere(page)).toBeEmpty()
  await expect(opened(page).getByText(`“${YES}”`, { exact: true })).toBeVisible()
  await expect(answer(page, YES)).toContainText('Your answer so far')
  await expectNoBarriers(page, '.opened')
  await answer(page, NO).click()
  await expect(opened(page).getByText('“No”', { exact: true })).toBeVisible()
  await expect(refusal(page)).toBeEmpty()
  await expect(notSaved(page)).toHaveCount(0)
  // The first one says that no answer was there, and the second which one was.
  await expect(sent(page)).toHaveText([/"seen":null/, /"seen":\d+/])
  await expect(sent(page)).toHaveText([answered(62, NO), answered(62, NO)])
})

test('why an answer wasn’t saved is in sight in the smallest window, and is said when it comes', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  for (const font of inLooks(['atkinson', 'lexend'])) {
    for (const why of ['the server is away', 'a newer answer', 'answered again, further down'] as const) {
      const isAgain = why === 'answered again, further down'
      await open(page, isAgain ? 'WaitingFolderYes' : 'WaitingFolder', { font })
      // VoiceOver only says words that come into something that is there already, and stays there.
      await refusal(page).evaluate((one) => { one.setAttribute('data-was-there', '') })
      const there = page.locator('.refused[data-was-there] > [role=status]')
      await expect(there).toBeEmpty()
      await meanwhile(page, why === 'a newer answer' ? 'holds' : 'fails')
      if (isAgain) {
        await button(page, 'Change answer').click()
        // As somebody does who reads on to the end.
        await opened(page).getByText('You can change your answer here').scrollIntoViewIfNeeded()
      }
      await answer(page, NO).click()
      if (why === 'a newer answer') {
        await meanwhile(page, 'other-window-yes')
        await meanwhile(page, 'answers')
      }
      await expect(there, `${font}, ${why}`).toContainText(why === 'a newer answer' ? STAYS : AWAY)
      await expect(there, `${font}, ${why}`).toBeInViewport({ ratio: 1 })
      await expect(refusal(page)).toHaveCount(1)
      await nothingElseCutOff(page)
    }
  }
})

for (const only of ['WaitingFolder', 'CrewFolders'] as const) {
  test(`${only}: once another window gives the same answer, the refused one is let go`, async ({ page }) => {
    await open(page, only)
    await meanwhile(page, 'holds')
    await (only === 'WaitingFolder' ? answer(page, NO) : choice(page, 'garden-planner', 'No')).click()
    await meanwhile(page, 'other-window-yes')
    await meanwhile(page, 'answers')
    const its = only === 'WaitingFolder' ? page : row(page, 'garden-planner')
    await expect(refusal(its)).toHaveText(STAYS)
    await meanwhile(page, 'other-window-no')
    await expect(refusal(its)).toBeEmpty()
    await expect(fromElsewhere(its)).toHaveText('You answered this in another window.')
    if (only === 'CrewFolders') await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
    // Nor does the window say it once the page is gone.
    await button(page, 'Look at something else').click()
    await expect(notSaved(page)).toHaveCount(0)
  })
}

test('whoever leaves the newer answer as it is lets go of the other one', async ({ page }) => {
  for (const how of ['Leave it as it is', YES] as const) {
    await open(page, 'WaitingFolder')
    // This page hears of the newer answer only after the server has said no to its own.
    await meanwhile(page, 'other-window-yes-unseen')
    await answer(page, NO).click()
    await expect(refusal(page)).toHaveText(STAYS)
    await expect(button(page, 'Leave it as it is')).toBeFocused()
    await expect(refusal(page)).toHaveText(STAYS)
    await expect(answers(page).getByRole('button')).toHaveCount(2)
    await (how === YES ? answer(page, YES) : button(page, how)).click()
    await expect(answers(page)).toHaveCount(0)
    await expect(notSaved(page)).toHaveCount(0)
    await expect(opened(page).getByText(`“${YES}”`, { exact: true })).toBeVisible()
    await expect(sent(page)).toHaveCount(1)
  }
})

test('a question that another window turned off while an answer was on its way', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'holds')
  await answer(page, YES).click()
  await expect(page.getByText('On its way:')).toBeVisible()
  await meanwhile(page, 'other-window-off')
  await expect(opened(page)).toContainText('You didn’t answer')
  await meanwhile(page, 'answers')
  // Only here it says what became of both, so the next one doesn't open.
  await says(page, 'You turned off this question in another window. Your answer arrived afterward and still applies.')
  await expect(opened(page).getByText(`“${YES}”`, { exact: true })).toBeVisible()
})

test('after an answer that failed, the same one from another window isn’t taken for it', async ({ page }) => {
  await open(page, 'WaitingFolder')
  await meanwhile(page, 'fails')
  await answer(page, YES).click()
  await expect(refusal(page)).toContainText(AWAY)
  await meanwhile(page, 'other-window-yes')
  await says(page, 'You answered this in another window.')
  await expect(opened(page).getByText(`“${YES}”`)).toBeVisible()
})

test('all of it goes by keyboard, and the focus is never lost', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'WaitingFolders')
  await page.getByRole('option', { name: /agent-c.*label-printer/ }).focus()
  await page.keyboard.press('Enter')
  const Tab = async (to: Locator) => {
    await page.keyboard.press('Tab')
    await expect(to).toBeFocused()
  }
  await expect(opened(page).getByRole('definition').first()).toHaveText('agent-c')
  await answer(page, YES).focus()
  await Tab(answer(page, NO))
  await page.keyboard.press('Shift+Tab')
  await expect(answer(page, YES)).toBeFocused()
  await page.keyboard.press('Enter')
  // The next one that waits has the focus, and is open.
  await expect(page.locator('.pane-item').filter({ hasText: 'The import failed' })).toBeFocused()
  await expect(opened(page)).toContainText('The import failed')

  await page.getByRole('option', { name: /agent-c.*label-printer/ }).focus()
  // The list has just changed, so Enter rests there for a moment.
  await page.waitForTimeout(500)
  await page.keyboard.press('Enter')
  await expect(opened(page).getByText(`“${YES}”`)).toBeVisible()
  await button(page, 'Change answer').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Leave it as it is')).toBeFocused()
  await Tab(page.getByRole('link', { name: 'All folders' }))
  await Tab(answer(page, YES))
  await Tab(answer(page, NO))
  await page.keyboard.press('Enter')
  await expect(opened(page).getByText('“No”')).toBeVisible()
  await expect(button(page, 'Change answer')).toBeFocused()
  await expect(sent(page)).toHaveText([answered(79, YES), answered(79, NO)])
})

// ---------- Names that are made to mislead ----------

/** What a name or a path is on the page: its text, and each of its lines from left to right. */
const seen = (one: Locator) =>
  one.evaluate((box) => {
    const parts = [...box.querySelectorAll('span')].filter((part) => part.parentElement === box)
    return {
      text: (box as HTMLElement).innerText,
      whole: box.textContent,
      inside: [...box.querySelectorAll('*')].map(({ tagName }) => tagName),
      style: getComputedStyle(box).fontVariantLigatures,
      // Where each folder of a path begins, and where it is.
      places: parts.map((part) => {
        const { left, top } = part.getBoundingClientRect()
        return [Math.round(top), Math.round(left)] as const
      }),
    }
  })

/** Nothing that nobody sees, no second line, and nothing that turns writing around. */
const HIDDEN = /[\n\r\u2028\u2029\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/

for (const [ask, name, folder] of [
  [61, 'agent-a�Your answer counts for�Nothing at all', '/Users/somebody/new��Yes, this is one of your own folders.�Press Yes'],
  [62, 'a�gent-b', '/Users/somebody/safe�gnp.exe/�readme�'],
  [63, 'שלום', '/Users/somebody/שלום/דהו/projects/מה'],
  [64, '\u0430gent-a', '/Users/somebody/p\u0430yments/**bold** <b>x</b> [a](https://example.com)'],
  [65, 'agent-'.repeat(16), `/Users/somebody/${'a folder with a long name '.repeat(8).trim()}/${'x'.repeat(240)}/${'deep/'.repeat(120)}end`],
] as const) {
  test(`a name made to mislead is shown as it is, and nothing more: ${String(ask)}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    const said = await open(page, 'WaitingFolderOdd', { ask: String(ask) })
    // Three things are said, in this order, whatever stands in them.
    await expect(opened(page).getByRole('term')).toHaveText(['Agent name in file', 'Folder', 'Your answer applies to'])
    const facts = opened(page).getByRole('definition')
    await expect(facts).toHaveCount(3)
    await expect(facts.last()).toContainText(/^This folder( and subfolders without their own name file|, all worktrees for this project, and their subfolders without a name file)/)
    const [called, path] = [await seen(facts.nth(0)), await seen(opened(page).locator('.folder-path'))]
    expect(called.whole).toBe(name)
    expect(path.whole).toBe(folder)
    for (const one of [called, path]) {
      expect(one.whole).not.toMatch(HIDDEN)
      // No letters of it became a link or anything else.
      expect(one.inside.filter((tag) => !['SPAN', 'BDI', 'WBR'].includes(tag))).toEqual([])
    }
    expect(path.style).toBe('none')
    // The folders stand one behind the other, from left to right, in whatever script they are.
    const places = path.places
    expect(places.length).toBeGreaterThan(2)
    for (const [i, [top, left]] of places.entries()) {
      const before = places[i - 1]
      if (before) expect(top > before[0] || left > before[1], `folder ${String(i)}`).toBe(true)
    }
    await expect(opened(page).getByRole('link')).toHaveCount(0)
    // In the list each stands in one line, and something is left of both.
    const inList = page.locator('.waits-folder').nth(ask - 61)
    const { height, words } = await inList.evaluate((line) => ({
      height: line.getBoundingClientRect().height,
      words: [...line.querySelectorAll('bdi')].map((one) => (one.parentElement as HTMLElement).getBoundingClientRect().width),
    }))
    expect(height).toBeLessThan(30)
    expect(words).toHaveLength(2)
    for (const wide of words) expect(wide).toBeGreaterThan(15)
    await expect(inList).not.toHaveText(HIDDEN)
    // Both answers can be reached, however long it is.
    await answer(page, NO).scrollIntoViewIfNeeded()
    await expect(answer(page, NO)).toBeInViewport({ ratio: 1 })
    await nothingElseCutOff(page)
    expect(said).toEqual([])
  })
}

test('the page with all folders shows the same names the same way', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  await open(page, 'CrewFoldersOdd')
  const rows = page.getByRole('region', { name: 'Folders' }).getByRole('listitem')
  await expect(rows).toHaveCount(5)
  await expect(rows.locator('strong')).toHaveText(['agent-a�Your answer counts for�Nothing at all', 'a�gent-b', 'שלום', '\u0430gent-a', 'agent-'.repeat(16)])
  await expect(rows.locator('.folder-path').nth(3)).toHaveText('/Users/somebody/p\u0430yments/**bold** <b>x</b> [a](https://example.com)')
  await expect(rows.locator('b, a:not([href^="#ask-"]), .markdown')).toHaveCount(0)
  for (const one of await rows.locator('.folder-path').all()) expect((await seen(one)).whole).not.toMatch(HIDDEN)
  // Who only looks like an agent of the crew doesn't get its face.
  await expect(rows.nth(3).locator('.folders-face')).toHaveText('\u0410')
})

// ---------- "Agent names in folders" ----------

const row = (page: Page, folder: string) => page.getByRole('region', { name: 'Folders' }).getByRole('listitem').filter({ hasText: folder })
const choice = (page: Page, folder: string, which: 'Yes' | 'No') => row(page, folder).getByRole('radio', { name: which, exact: true })

test('each folder has its answer, and one press is the way to the other one', async ({ page }) => {
  await open(page, 'CrewFolders')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agent names in folders')
  await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
  const printer = page.getByRole('radiogroup', { name: 'Is that them? agent-c, /Users/somebody/Downloads/label-printer' })
  await expect(printer.getByRole('radio', { name: 'No' })).toBeChecked()
  // Each says what its answer counts for, as the question does.
  await expect(row(page, 'label-printer')).toContainText('And folders inside without such a file · You answered')
  await expect(row(page, 'label-printer')).not.toContainText('worktree')
  await expect(row(page, 'recipe-box')).toContainText('And its worktrees, and folders inside without such a file · You answered')
  await expect(row(page, 'label-printer')).toContainText(/You answered (today|yesterday) at/)

  await meanwhile(page, 'holds')
  await printer.getByRole('radio', { name: 'Yes' }).click()
  await expect(row(page, 'label-printer')).toContainText('Saving…')
  await expect(page.getByRole('status').filter({ hasText: /^Saving…$/ })).toBeVisible()
  await expect(printer.getByRole('radio', { name: 'Yes' })).toBeChecked()
  // While it is on its way nothing goes after it.
  await printer.getByRole('radio', { name: 'No' }).click()
  await expect(sent(page)).toHaveText([listed(4, true)])
  // Also not for whoever went away meanwhile and comes back.
  await button(page, 'Look at something else').click()
  await button(page, 'Come back').click()
  await expect(row(page, 'label-printer')).toContainText('Saving…')
  await expect(printer.getByRole('radio', { name: 'Yes' })).toBeChecked()
  await printer.getByRole('radio', { name: 'No' }).click()
  await expect(printer.getByRole('radio', { name: 'Yes' })).toBeChecked()
  await expect(sent(page)).toHaveCount(1)
  await meanwhile(page, 'answers')
  await expect(row(page, 'label-printer')).not.toContainText('Saving…')
  await expect(printer.getByRole('radio', { name: 'Yes' })).toBeChecked()
  await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
  await expect(fromElsewhere(row(page, 'label-printer'))).toBeEmpty()
  await printer.getByRole('radio', { name: 'No' }).click()
  await expect(printer.getByRole('radio', { name: 'No' })).toBeChecked()
  await expect(sent(page)).toHaveText([listed(4, true), listed(4, false)])
})

test('a folder without an answer has none marked, leads to its question, and can be answered here', async ({ page }) => {
  await open(page, 'CrewFolders')
  const garden = row(page, 'garden-planner')
  await expect(garden).toContainText(/Asked 2 min/)
  await expect(garden.getByRole('link', { name: 'Waiting on you' })).toHaveAttribute('href', '#ask-62')
  for (const which of ['Yes', 'No'] as const) await expect(choice(page, 'garden-planner', which)).not.toBeChecked()
  await choice(page, 'garden-planner', 'No').click()
  await expect(choice(page, 'garden-planner', 'No')).toBeChecked()
  await expect(garden.getByRole('link')).toHaveCount(0)
  await expect(garden).toContainText(/You answered (today|yesterday) at/)
  await expect(sent(page)).toHaveText([listed(2, false)])
})

test('a change that failed is taken back, says so at its folder, and can be sent again', async ({ page }) => {
  await open(page, 'CrewFolders')
  await meanwhile(page, 'fails')
  await choice(page, 'label-printer', 'Yes').click()
  const no = refusal(row(page, 'label-printer'))
  await expect(no).toContainText('Couldn’t save your “Yes” answer.')
  await expect(no).toContainText(AWAY)
  await expect(choice(page, 'label-printer', 'No')).toBeChecked()
  await expect(page.getByRole('status').filter({ hasText: 'The last change wasn’t saved' })).toBeVisible()
  await expect(refusal(row(page, 'recipe-box'))).toBeEmpty()
  await meanwhile(page, 'works')
  await choice(page, 'label-printer', 'Yes').click()
  await expect(choice(page, 'label-printer', 'Yes')).toBeChecked()
  await expect(no).toBeEmpty()
  await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
  await expect(sent(page)).toHaveText([listed(4, true), listed(4, true)])
})

test('in the list too, the newer answer of another window stays until this one is given again', async ({ page }) => {
  await open(page, 'CrewFolders')
  await meanwhile(page, 'holds')
  await choice(page, 'garden-planner', 'No').click()
  await expect(row(page, 'garden-planner')).toContainText('Saving…')
  await meanwhile(page, 'other-window-yes')
  await meanwhile(page, 'answers')
  const garden = row(page, 'garden-planner')
  await expect(refusal(garden)).toHaveText(STAYS)
  await expect(choice(page, 'garden-planner', 'Yes')).toBeChecked()
  await expect(fromElsewhere(garden)).toBeEmpty()
  await choice(page, 'garden-planner', 'No').click()
  await expect(choice(page, 'garden-planner', 'No')).toBeChecked()
  await expect(refusal(garden)).toBeEmpty()
  await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
  await expect(sent(page)).toHaveText([/"seen":null/, /"seen":\d+/])
})

test('what another window does is said where it was done', async ({ page }) => {
  await open(page, 'CrewFolders')
  await meanwhile(page, 'other-window-yes')
  await expect(choice(page, 'garden-planner', 'Yes')).toBeChecked()
  await expect(fromElsewhere(row(page, 'garden-planner'))).toHaveText('You answered this in another window.')
  await expect(page.getByRole('status').filter({ hasText: 'in another window' })).toHaveCount(1)
  await choice(page, 'garden-planner', 'No').click()
  await expect(choice(page, 'garden-planner', 'No')).toBeChecked()
  await expect(fromElsewhere(row(page, 'garden-planner'))).toBeEmpty()
  await meanwhile(page, 'other-window-off')
  await says(page, 'You turned this off in another window.')
  await expect(page.getByRole('switch')).not.toBeChecked()
  // One more folder comes in at the top, and whoever is at another one stays there.
  await choice(page, 'recipe-box', 'Yes').focus()
  await meanwhile(page, 'another-folder')
  await expect(page.getByRole('region', { name: 'Folders' }).getByRole('listitem').first()).toContainText('one-more')
  await expect(choice(page, 'recipe-box', 'Yes')).toBeFocused()
})

test('the question is turned off and on with one switch, and what that means stands at the folders', async ({ page }) => {
  await open(page, 'CrewFolders')
  const ask = page.getByRole('switch', { name: 'Ask once per new folder' })
  await expect(ask).toBeChecked()
  await meanwhile(page, 'fails')
  await page.locator('.folders-ask .switch').click()
  await expect(refusal(page.locator('.folders-ask'))).toContainText(AWAY)
  await expect(ask).toBeChecked()
  await meanwhile(page, 'works')
  await meanwhile(page, 'holds')
  await page.locator('.folders-ask .switch').click()
  await expect(ask).not.toBeChecked()
  await page.locator('.folders-ask .switch').click()
  await expect(sent(page)).toHaveText([asking(false), asking(false)])
  await meanwhile(page, 'answers')
  await expect(row(page, 'garden-planner')).toContainText('Not answered, so the name counts there')
  await expect(ask).not.toBeChecked()
  await expect(fromElsewhere(page.locator('.folders-ask'))).toBeEmpty()
  // Where the answer was no, it stays no.
  await expect(choice(page, 'label-printer', 'No')).toBeChecked()
  await page.locator('.folders-ask .switch').click()
  await expect(ask).toBeChecked()
  await expect(row(page, 'garden-planner')).toContainText('Not answered. You are asked again when an agent starts there')
  await expect(sent(page)).toHaveText([asking(false), asking(false), asking(true)])
  await button(page, 'Why you are asked about a new folder').click()
  await expect(page.getByRole('dialog')).toContainText('Turn it off to accept names immediately. Previous “No” answers still apply.')
})

test('if another window turns the question back at once, the switch goes by that and isn’t stuck', async ({ page }) => {
  await open(page, 'CrewFolders')
  const ask = page.getByRole('switch', { name: 'Ask once per new folder' })
  await meanwhile(page, 'other-window-turns-back')
  await page.locator('.folders-ask .switch').click()
  await expect(sent(page)).toHaveText([asking(false)])
  await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
  await expect(ask).toBeChecked()
  await page.locator('.folders-ask .switch').click()
  await expect(ask).not.toBeChecked()
  await expect(sent(page)).toHaveText([asking(false), asking(false)])
})

test('the page goes by keyboard', async ({ page }) => {
  await open(page, 'CrewFolders')
  const Tab = async (to: Locator) => {
    await page.keyboard.press('Tab')
    await expect(to).toBeFocused()
  }
  await page.getByRole('navigation', { name: 'Previous page' }).getByRole('link', { name: 'Crew' }).focus()
  await page.keyboard.press('Tab')
  // What scrolls has a stop of its own, if there is more than fits.
  if (await page.locator('.folders').evaluate((one) => one === document.activeElement)) await page.keyboard.press('Tab')
  await expect(button(page, 'Why you are asked about a new folder')).toBeFocused()
  await Tab(page.getByRole('switch'))
  await page.keyboard.press('Space')
  await expect(page.getByRole('switch')).not.toBeChecked()
  // While that is on its way nothing goes after it.
  await expect(page.getByRole('status').filter({ hasText: 'Everything is saved' })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(sent(page)).toHaveText([asking(false), asking(true)])
  await expect(page.getByRole('switch')).toBeFocused()
  // The arrows go from one answer to the other, and only a press gives it.
  await choice(page, 'garden-planner', 'Yes').focus()
  await page.keyboard.press('ArrowRight')
  await expect(choice(page, 'garden-planner', 'No')).toBeFocused()
  await expect(choice(page, 'garden-planner', 'No')).not.toBeChecked()
  await page.keyboard.press('Space')
  await expect(choice(page, 'garden-planner', 'No')).toBeChecked()
  await expect(choice(page, 'garden-planner', 'No')).toBeFocused()
  await expect(sent(page)).toHaveText([asking(false), asking(true), listed(2, false)])
})

test('nothing asked yet: the page says what will stand there', async ({ page }) => {
  await open(page, 'CrewFoldersNone')
  await expect(page.getByRole('heading', { name: 'No folders yet' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Folders' })).toHaveCount(0)
  await expect(page.getByRole('switch', { name: 'Ask once per new folder' })).toBeChecked()
})

// ---------- The way there ----------

test('a card on the page of the crew leads there, and the head leads back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gallery(page, { only: 'settings', view: 'crew' })
  const side = page.getByRole('navigation', { name: 'Crew and accounts' })
  const card = page.getByRole('main').getByRole('region', { name: 'Agent names in folders' })
  await expect(card).toContainText('Ask once per new folder · 5 folders, 1 waits for you')
  await card.getByRole('link', { name: 'Manage folders…' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agent names in folders')
  // The list at the left has no entry for it, and marks the page that it stands behind.
  await expect(side.getByRole('link', { name: 'Agent names in folders' })).toHaveCount(0)
  await expect(side.getByRole('link', { name: 'Who is there', exact: true })).toHaveAttribute('aria-current', 'true')
  await page.getByRole('navigation', { name: 'Previous page' }).getByRole('link').click()
  await expect(card).toBeVisible()
  await expect(side.getByRole('link', { name: 'Who is there', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('the search of the settings finds the page and what is on it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gallery(page, { only: 'settings', view: 'today' })
  const search = page.getByRole('searchbox', { name: 'Find a setting' })
  const found = page.getByRole('group', { name: 'Search results' }).getByRole('link')
  for (const [words, name] of [['names in folders', /^Agent names in folders/], ['new folder', /^Ask once per new folder/]] as const) {
    await search.fill(words)
    await expect(found.filter({ hasText: name }).first()).toBeVisible()
  }
  await search.fill('names in folders')
  await search.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agent names in folders')
})
