import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page } from '@playwright/test'
import type { Had } from '../src/wire/Had.ts'
import type { IssueRow } from '../src/wire/IssueRow.ts'
import { pointAt, press } from './gallery.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'

// The window around every screen, tried with screens that are made up:
// src/screens/shell/made-up/screens.tsx. "My issues" and "Usage and stats" have no screen
// there, as most have none in the page that ships.

test.use({ issues: 60 })

const shell = { shows: 'shell' } as const
const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, level: 1 })
const entry = (page: Page, name: string | RegExp) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
/** What has the focus, by what it is known by. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const at = document.activeElement
    return at?.id === 'content' ? 'the screen' : (at?.getAttribute('data-key') ?? at?.getAttribute('aria-label') ?? at?.textContent ?? '')
  })
const keys = async (page: Page, ...all: string[]) => {
  for (const key of all) await page.keyboard.press(key)
}

/** As the app leads the window somewhere: `go` in crates/app/src/app.rs. */
const lead = (page: Page, address: string) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
const scrolled = (page: Page) => page.locator('[data-place]').evaluate((box) => box.scrollTop)
async function scrollTo(page: Page, top: number) {
  await page.locator('[data-place]').evaluate((box, to) => {
    box.scrollTo(0, to)
  }, top)
  await expect.poll(() => scrolled(page)).toBe(top)
  // The window hears of it with the next picture. Nobody leaves sooner than that, but a test does.
  await pictures(page, 3)
}
/** So many pictures of the page later, however slowly the computer draws them. */
const pictures = (page: Page, count: number, least = 0) =>
  page.evaluate(
    ([all, ms]) =>
      new Promise<void>((done) => {
        const began = performance.now()
        let left = all
        const next = () => {
          left -= 1
          if (left > 0 || performance.now() - began < ms) requestAnimationFrame(next)
          else done()
        }
        next()
      }),
    [count, least] as const,
  )
/** Whoever comes back finds a list as it was within a second, or ten pictures if those take
    longer. This is after that. */
const longAfter = (page: Page) => pictures(page, 15, 1_300)

/** For a look that opens a whole window each time: one window alone can take longer than the usual
    wait on a busy computer, and then the look would end before its first answer. */
const ANOTHER_WINDOW = { timeout: 90_000 }

// ---- How it looks, and what is in it ----

for (const { name, ...look } of looks) {
  test(`the window around a screen: ${name}`, async ({ openWindow }) => {
    const page = await openWindow({ ...shell, path: '/waiting', ...look })
    await expect(heading(page, 'Waiting on you')).toBeVisible()
    await expectWellMade(page)
    // What somebody hears who can't see it: the landmarks with their names.
    await expect(page.locator('body')).toMatchAriaSnapshot(`
      - button "Skip to the screen"
      - status "About this copy":
        - paragraph:
          - strong: Test copy
          - text: Nothing in here is real. Try anything you like.
      - region "Window":
        - button "Back" [disabled]
        - button "Forward" [disabled]
        - button "Hide main sidebar" [expanded]
        - button "Shortcuts"
      - navigation "Main":
        - button "Test, go to another team": Test
        - link "New issue"
        - list:
          - listitem:
            - link /Waiting on you \\d+/
          - listitem:
            - link "Inbox 12"
          - listitem:
            - link "All issues"
        - region "Projects":
          - heading "Projects" [level=2]:
            - button "Projects" [expanded]
          - link "Add a project"
          - list:
            - listitem:
              - link "project 0"
            - listitem:
              - link "project 1"
            - listitem:
              - link "project 2"
        - heading "On shift now" [level=2]:
          - button "On shift now" [expanded]
        - list "Agents on shift":
          - listitem:
            - link /agent-a:? Working/
          - listitem:
            - link /agent-b:? Checking/
          - listitem:
            - link /agent-c:? Waiting on you/
          - listitem:
            - link /agent-d:? On shift/
          - listitem:
            - link /agent-e:? Waiting on you/
          - listitem:
            - link /agent-f:? On shift/
          - listitem:
            - link /agent-g:? Waiting on you/
          - listitem:
            - link /agent-h:? On shift/
          - listitem:
            - link /agent-i:? On shift/
          - listitem:
            - link /agent-j:? On shift/
        - list:
          - listitem:
            - link "Crew and accounts"
          - listitem:
            - link "Trash"
          - listitem:
            - link "Preferences"
        - separator "Sidebar width"
      - main "Waiting on you":
        - heading "Waiting on you" [level=1]
        - button "Change something"
        - button "Add to Favorites"
        - button "Open guide for this screen"
        - text: A note
        - textbox "A note"
        - paragraph:
          - button "Do something"
          - button "Say something"
          - button "Break this screen"
        - status "Taken back": 0 taken back
      - region "Messages":
        - status
    `)
    await expect(entry(page, /^Waiting on you\b/)).toHaveAttribute('aria-current', 'page')
  })
}

test('the sidebar has an entry only for a screen that is built, and no key and no address lead to another', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await expect(entry(page, 'Inbox')).toBeVisible()
  // These two have a line in the list and no screen.
  await expect(entry(page, 'My issues')).toHaveCount(0)
  await expect(entry(page, 'Usage and stats')).toHaveCount(0)
  // The trash stands right above Preferences, the last one.
  await expect(page.locator('.side-foot .side-entry')).toHaveText(['Crew and accounts', 'Trash', 'Preferences'])
  await page.getByRole('main').focus()
  await keys(page, 'g', 'm')
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')

  const other = await openWindow({ ...shell, path: '/mine?without=/crew/:page?' })
  // Before the window is there, nothing is in it either, and nobody hears a key.
  await expect(entry(other, 'Inbox')).toBeVisible()
  await expect(entry(other, 'Crew and accounts')).toHaveCount(0)
  // The letter after G is used up, also if it leads nowhere: C alone would open "New issue".
  await other.getByRole('main').focus()
  await keys(other, 'g', 'c')
  await pictures(other, 5)
  await expect(other.getByRole('dialog')).toHaveCount(0)
  await expect(other.getByRole('heading', { name: 'Nothing is at this address' })).toBeVisible()
  await expect(other.getByText('No screen found at /mine.')).toBeVisible()
})

test('a window without any screen says so', async ({ openWindow }) => {
  for (const address of ['/', '/waiting']) {
    const page = await openWindow({ ...shell, path: `${address}?without=all` })
    await expect(heading(page, address === '/' ? 'Nonlinear' : 'Nothing here')).toBeVisible()
    await expect(page.getByRole('heading', { name: address === '/' ? 'No screens available yet' : 'Nothing is at this address' })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveCount(0)
    await expect(page.getByRole('main').getByRole('link')).toHaveCount(0)
    await expectWellMade(page)
  }
})

// Whatever screens the list has by now. A unit test beside the list looks at the list itself.
test('the page that ships opens with its own list of screens', async ({ openWindow }) => {
  const page = await openWindow({ path: '/' })
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page).toHaveTitle(/./)
  // No line of the list has this address, and none will.
  const nowhere = await openWindow({ path: '/nothing-here' })
  await expect(nowhere.getByRole('heading', { name: 'Nothing is at this address' })).toBeVisible()
  await expectWellMade(nowhere)
})

test('the screens that are made up are in nothing that ships', () => {
  const folder = join(import.meta.dirname, '../dist')
  const dist = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  expect(dist).toContain('index.html')
  expect(dist.filter((name) => /shell\.html|made-up/i.test(name))).toEqual([])
  const scripts = dist.filter((name) => name.endsWith('.js'))
  expect(scripts.length).toBeGreaterThan(0)
  // A sentence that only the made-up screens have, and one that the window itself has.
  const all = scripts.map((name) => readFileSync(join(folder, name), 'utf8')).join('\n')
  expect(all).not.toContain('A made-up fault.')
  expect(all).toContain('This screen stopped working')
})

// ---- Addresses ----

test('each screen has an address and a title, and the focus is where it begins', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/' })
  // The window begins at the first entry of the sidebar.
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')
  await expect(page).toHaveTitle('Waiting on you')

  await entry(page, 'Inbox').click()
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
  await expect(page).toHaveTitle('Inbox')
  expect(await focused(page)).toBe('the screen')
  await expect(page.getByRole('main')).toHaveAccessibleName('Inbox')
  await expect(entry(page, 'Inbox')).toHaveAttribute('aria-current', 'page')
  await expect(entry(page, /^Waiting on you\b/)).not.toHaveAttribute('aria-current')

  // A page of a screen, a place of the team, a project, an issue.
  await entry(page, 'Crew and accounts').click()
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'AI accounts' }).click()
  await expect(heading(page, 'AI accounts')).toBeVisible()
  expect(path(page)).toBe('/crew/accounts')
  await expect(page).toHaveTitle('Crew and accounts: AI accounts')
  await expect(page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'AI accounts' })).toHaveAttribute('aria-current', 'page')
  expect(await focused(page)).toBe('the screen')

  await page.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'Inbox')).toBeVisible()
  await entry(page, 'project 1').click()
  await expect(heading(page, 'project 1')).toBeVisible()
  expect(path(page)).toMatch(/^\/project\/\d+$/)
  await expect(page).toHaveTitle('project 1')
  await expect(entry(page, 'project 1')).toHaveAttribute('aria-current', 'page')
  await expect(entry(page, 'project 0')).not.toHaveAttribute('aria-current')

  await entry(page, 'All issues').click()
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues')
  await page.getByRole('row', { name: /^TST-3 / }).click()
  await expect(heading(page, 'TST-3')).toBeVisible()
  expect(path(page)).toBe('/issue/TST-3')
  await expect(page).toHaveTitle(/^TST-3, /)
})

test('going back and forward, by the keys and by the buttons of a mouse', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await entry(page, 'Inbox').click()
  await entry(page, 'Preferences').click()
  await expect(heading(page, 'General')).toBeVisible()
  await keys(page, 'Meta+[')
  await expect(heading(page, 'Inbox')).toBeVisible()
  await keys(page, 'Meta+[')
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  await keys(page, 'Meta+]')
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
  // In a field too, as in every browser.
  await keys(page, 'Meta+[')
  await page.getByRole('textbox', { name: 'A note' }).focus()
  await keys(page, 'Meta+]')
  await expect(heading(page, 'Inbox')).toBeVisible()

  const button = (which: number) => page.evaluate((number) => document.body.dispatchEvent(new MouseEvent('mouseup', { button: number, bubbles: true, cancelable: true })), which)
  await button(4)
  await expect(heading(page, 'General')).toBeVisible()
  await button(3)
  await expect(heading(page, 'Inbox')).toBeVisible()
  // The other buttons lead nowhere.
  for (const other of [0, 1, 2]) await button(other)
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')

  const forward = page.getByRole('button', { name: 'Forward', exact: true })
  await forward.click()
  await expect(heading(page, 'General')).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(heading(page, 'Inbox')).toBeVisible()

  // Whoever goes to where they are, by a press or by the keys, makes no step: one step back leads
  // away. Nothing of the screen begins anew either.
  await entry(page, 'All issues').click()
  await expect(forward).toBeDisabled()
  await expect(page.getByRole('row').first()).toBeVisible()
  await page.getByRole('row', { name: /^TST-2 / }).focus()
  await keys(page, 'x')
  for (let at = 0; at < 3; at++) {
    await page.mouse.move(5, 5)
    await entry(page, 'All issues').click()
  }
  await page.getByRole('main').focus()
  await keys(page, 'g', 'a', 'g', 'a')
  await expect(page.getByRole('status', { name: 'Marked' })).toHaveText('TST-2 is marked')
  await keys(page, 'Meta+[')
  await expect(heading(page, 'Inbox')).toBeVisible()
  await keys(page, 'Meta+]')
  await expect(page.getByRole('status', { name: 'Marked' })).toHaveText('TST-2 is marked')
})

for (const size of ['usual', 'least'] as const) {
  test(`whoever goes back is where they were, in a long list: ${size}`, async ({ openWindow }) => {
    const page = await openWindow({ ...shell, path: '/team/TST/issues', size })
    const list = page.locator('[data-place=issues]')
    await expect(page.getByRole('row').first()).toBeVisible()
    // Only the lines in sight are drawn, as in the real lists.
    expect(await page.getByRole('row').count()).toBeLessThan(45)
    await list.evaluate((box) => {
      box.scrollTo(0, 1_000)
    })
    await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(1_000)
    // By the keyboard: right after a scroll a long list takes no press of the pointer.
    const row = page.getByRole('row', { name: /^TST-36 / })
    await row.focus()
    await keys(page, 'Enter')
    await expect(heading(page, 'TST-36')).toBeVisible()
    expect(await focused(page)).toBe('the screen')

    await page.goBack()
    await expect(heading(page, 'All issues of Test')).toBeVisible()
    await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(1_000)
    await expect.poll(() => focused(page)).toBe('TST-36')
    // And forward again, to a screen that had no line with the focus.
    await page.goForward()
    await expect(heading(page, 'TST-36')).toBeVisible()
    await expect.poll(() => focused(page)).toBe('the screen')
    // Back by the key, with the same place.
    await keys(page, 'Meta+[')
    await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(1_000)
    await expect.poll(() => focused(page)).toBe('TST-36')
  })
}

test('a list whose lines come late is where it was once they are there, unless somebody did something in it', async ({ openWindow }) => {
  test.slow() // it comes back six times, and a busy computer draws only a few pictures a second
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  const lines = (count: number) =>
    page.evaluate((detail) => {
      window.dispatchEvent(new CustomEvent('made-up-lines', { detail }))
    }, count)
  /** The list has thirty lines each time that somebody comes back, and the rest comes later. */
  const awayAndBack = async () => {
    await page.getByRole('row', { name: 'line 60' }).focus()
    await keys(page, 'Enter')
    await expect(heading(page, 'TST-1')).toBeVisible()
    await page.goBack()
    // It is in sight at the top of thirty lines and at their end.
    await expect(page.getByRole('row', { name: 'line 20' })).toBeVisible()
  }
  await lead(page, '/pieces')
  await expect(page.getByRole('row').first()).toBeVisible()
  await lines(80)
  await scrollTo(page, 1_800)

  // They come soon, and until then the list is cut to what there is.
  await awayAndBack()
  await pictures(page, 10)
  await lines(80)
  await expect.poll(() => scrolled(page)).toBe(1_800)
  await expect.poll(() => focused(page)).toBe('line 60')

  // They come so late that the window has stopped trying. As long as there are too few, nothing
  // moves. The focus is on the screen meanwhile, and goes to the line once that is there.
  await awayAndBack()
  await longAfter(page)
  expect(await focused(page)).toBe('the screen')
  const cut = await scrolled(page)
  expect(cut).toBeGreaterThan(0)
  await lines(40)
  await pictures(page, 10)
  expect(await scrolled(page)).toBe(cut)
  await lines(80)
  await expect.poll(() => scrolled(page)).toBe(1_800)
  await expect.poll(() => focused(page)).toBe('line 60')

  // Whoever scrolls, types or presses there wants to be where they are now: while the window still
  // tries, and after that.
  const list = page.locator('[data-place]')
  for (const [does, act, after] of [
    ['scrolls', async () => { await list.hover(); await page.mouse.wheel(0, 20) }, 'late'],
    ['types', () => keys(page, 'ArrowDown'), 'soon'],
    ['presses', () => page.getByRole('heading', { name: 'In pieces' }).click(), 'soon'],
  ] as const) {
    await awayAndBack()
    await (after === 'late' ? longAfter(page) : pictures(page, 5))
    await act()
    await lines(80)
    await pictures(page, 10)
    expect(await scrolled(page), does).toBeLessThan(cut + 100)
    expect(await focused(page), does).not.toBe('line 60')
    await scrollTo(page, 1_800)
  }
})

/** Who has an issue, as somebody saw it who puts it into the trash. */
function hadBy(rows: readonly IssueRow[], id: string): Had | null {
  const claim = rows.find((one) => one.id === id)?.claim
  return claim ? { crew: claim.crew, since: claim.since } : null
}

/** Others put these into the trash while the page of an issue is open. Goes on once the window has
    heard of it. */
async function trashMeanwhile(page: Page, nonlinear: Nonlinear, ids: readonly string[]) {
  const there = page.getByRole('status', { name: 'How many issues there are' })
  const before = Number(await there.textContent())
  const { rows } = await nonlinear.call({ window: { rows: { current: { team: 'TST' } } } })
  await nonlinear.call({ owner: { trash: ids.map((id) => ({ kind: 'issue' as const, id, held_by: hadBy(rows, id) })) } })
  const isOpen = ids.some((id) => path(page) === `/issue/${id}`)
  if (isOpen) await expect(page.getByRole('heading', { name: /^TST-\d+ is in Trash$/ })).toBeVisible()
  else await expect(there).toHaveText(String(before - ids.length))
}
const issuesFrom = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, at) => `TST-${String(first + at)}`)
const line = (page: Page, id: string) => page.getByRole('row', { name: new RegExp(`^${id} `) })
/** The page of an issue, opened by its line while the list stands at its end, or so many pixels
    above that. */
async function openAtTheEnd(page: Page, id: string, above = 0) {
  await page.locator('[data-place]').evaluate((box, rest) => {
    box.scrollTo(0, box.scrollHeight - box.clientHeight - rest)
  }, above)
  await line(page, id).focus()
  await expect.poll(() => toTheEnd(page)).toBe(above)
  await pictures(page, 3)
  await keys(page, 'Enter')
  await expect(heading(page, id)).toBeVisible()
}
const toTheEnd = (page: Page) => page.locator('[data-place]').evaluate((box) => Math.round(box.scrollHeight - box.clientHeight - box.scrollTop))
/** Notes from now on how far up a list goes after it was further down, in pixels. With `press`
    somebody presses a key at the first of those moves. */
const noteWayUp = (page: Page, press = false) =>
  page.evaluate((isPressed) => {
    let lowest = 0
    let isDone = !isPressed
    document.documentElement.dataset['up'] = '0'
    document.addEventListener('scroll', ({ target }) => {
      if (!(target instanceof HTMLElement) || target.dataset['place'] === undefined) return
      lowest = Math.max(lowest, target.scrollTop)
      const up = Math.round(lowest - target.scrollTop)
      document.documentElement.dataset['up'] = String(Math.max(up, Number(document.documentElement.dataset['up'])))
      if (up < 50 || isDone) return
      isDone = true
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }))
    }, true)
  }, press)
const wayUp = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset['up']))

test('whoever stood at the end of a list that lost a line has the focus at once, and a key goes on from there', async ({ nonlinear, openWindow }) => {
  // The server says no when it is asked for an issue in the trash.
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  await openAtTheEnd(page, 'TST-55')
  await trashMeanwhile(page, nonlinear, ['TST-2'])
  await keys(page, 'Meta+[')
  await expect(line(page, 'TST-55')).toBeVisible()
  // Long before the window stops trying to bring the list to where it was.
  await pictures(page, 10)
  expect(await focused(page)).toBe('TST-55')
  await keys(page, 'ArrowDown')
  await expect.poll(() => focused(page)).toBe('TST-56')
  expect(await toTheEnd(page)).toBe(0)
})

test('if the opened issue itself is gone from the end of a list, the list doesn’t jump', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  await openAtTheEnd(page, 'TST-55')
  await trashMeanwhile(page, nonlinear, ['TST-55'])
  await noteWayUp(page)
  await keys(page, 'Meta+[')
  await expect(line(page, 'TST-56')).toBeVisible()
  await longAfter(page)
  expect(await focused(page)).toBe('the screen')
  expect(await toTheEnd(page)).toBe(0)
  expect(await wayUp(page), 'how far up the list went').toBe(0)
})

test('whoever comes back to a list that lost half of itself has the focus at once if their line is in sight', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  // Those above and below it: it is in sight at the end of what is left, and has the focus at once.
  await openAtTheEnd(page, 'TST-45')
  await trashMeanwhile(page, nonlinear, [...issuesFrom(2, 16), ...issuesFrom(46, 60)])
  await keys(page, 'Meta+[')
  await expect(line(page, 'TST-45')).toBeVisible()
  await pictures(page, 10)
  expect(await focused(page)).toBe('TST-45')
  await expect(line(page, 'TST-45')).toBeInViewport({ ratio: 1 })
  expect(await toTheEnd(page)).toBe(0)
})

test('whoever stood a little above the end of a list that lost a few lines has the focus on their line, in sight', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  // The opened line is the uppermost in sight each time. The list can only stand at its end then,
  // and the line is a little above what is in sight there: once it isn't drawn, and once it is.
  for (const [id, above, gone] of [['TST-37', 96, issuesFrom(2, 6)], ['TST-36', 132, issuesFrom(7, 16)]] as const) {
    await openAtTheEnd(page, id, above)
    await trashMeanwhile(page, nonlinear, gone)
    await keys(page, 'Meta+[')
    await expect.poll(() => focused(page)).toBe(id)
    await longAfter(page)
    expect(await focused(page)).toBe(id)
    await expect(line(page, id)).toBeInViewport({ ratio: 1 })
    // The look is over, so a key goes on from there and moves nothing else.
    await keys(page, 'ArrowDown')
    await expect.poll(() => focused(page)).not.toBe(id)
    await pictures(page, 5)
    await expect(line(page, id)).toBeInViewport({ ratio: 1 })
  }
})

test('a place that was in another view holds up nothing in the view that is there', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  // As a screen has it whose list and board have a place each.
  const rename = (from: string, to: string) =>
    page.locator(`[data-place=${from}]`).evaluate((box, name) => {
      box.setAttribute('data-place', name)
    }, to)
  await rename('issues', 'board')
  await scrollTo(page, 500)
  await rename('board', 'issues')
  await scrollTo(page, 1_000)
  await line(page, 'TST-36').focus()
  await keys(page, 'Enter')
  await expect(heading(page, 'TST-36')).toBeVisible()
  await keys(page, 'Meta+[')
  await expect(line(page, 'TST-36')).toBeVisible()
  await pictures(page, 10)
  expect(await focused(page)).toBe('TST-36')
  expect(await scrolled(page)).toBe(1_000)

  await keys(page, 'Enter')
  await expect(heading(page, 'TST-36')).toBeVisible()
  await trashMeanwhile(page, nonlinear, ['TST-36'])
  await noteWayUp(page)
  await keys(page, 'Meta+[')
  await expect(line(page, 'TST-37')).toBeVisible()
  await longAfter(page)
  expect(await focused(page)).toBe('the screen')
  expect(await scrolled(page)).toBe(1_000)
  expect(await wayUp(page), 'how far up the list went').toBe(0)
})

test('a key pressed while the window looks for the line leaves the list where it stood', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  await openAtTheEnd(page, 'TST-36', 200)
  // Many lines, and that one too: so it looks further up, and doesn't find it.
  await trashMeanwhile(page, nonlinear, [...issuesFrom(2, 20), 'TST-36'])
  await noteWayUp(page, true)
  await keys(page, 'Meta+[')
  await expect(line(page, 'TST-56')).toBeVisible()
  await expect.poll(() => wayUp(page), 'how far up the window looked').toBeGreaterThan(50)
  await pictures(page, 10)
  expect(await toTheEnd(page)).toBe(0)
  expect(await focused(page)).toBe('the screen')
})

test('whoever comes back to a list that others made shorter has the focus on their line, or on the screen if it is gone', async ({ nonlinear, openWindow }) => {
  // The server says no when it is asked for an issue in the trash.
  const page = await openWindow({ ...shell, path: '/team/TST/issues', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  await scrollTo(page, 1_000)
  await page.getByRole('row', { name: /^TST-36 / }).focus()
  await keys(page, 'Enter')
  await expect(heading(page, 'TST-36')).toBeVisible()
  const { rows } = await nonlinear.call({ window: { rows: { current: { team: 'TST' } } } })
  const trash = (ids: readonly string[]) =>
    nonlinear.call({ owner: { trash: ids.map((id) => ({ kind: 'issue' as const, id, held_by: hadBy(rows, id) })) } })
  // So many of those above it that the list can't stand where it stood, and its line is
  // further up than what is in sight.
  const above = rows.map(({ id }) => id).filter((id) => Number(id.slice(4)) < 29)
  const there = page.getByRole('status', { name: 'How many issues there are' })
  const before = Number(await there.textContent())
  await trash(above)
  // Not before the window has heard of it.
  await expect(there).toHaveText(String(before - above.length))
  await page.goBack()
  await expect(page.getByRole('row', { name: /^TST-40 / })).toBeVisible()
  await expect.poll(() => focused(page)).toBe('TST-36')
  await expect(page.getByRole('row', { name: /^TST-36 / })).toBeInViewport({ ratio: 1 })

  await keys(page, 'Enter')
  await expect(heading(page, 'TST-36')).toBeVisible()
  await trash(['TST-36'])
  await expect(page.getByRole('heading', { name: 'TST-36 is in Trash' })).toBeVisible()
  // From something in that screen, which goes with it.
  await page.getByRole('main').getByRole('link', { name: /^Go to / }).focus()
  await page.goBack()
  await expect(page.getByRole('row', { name: /^TST-40 / })).toBeVisible()
  await expect.poll(() => focused(page)).toBe('the screen')
})

test('a choice of a view is in the address, and is no step of its own on the way back', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await entry(page, 'All issues').click()
  await expect(page.getByText('Shown as a list.')).toBeVisible()
  const list = page.locator('[data-place=issues]')
  await expect(page.getByRole('row').first()).toBeVisible()
  await list.evaluate((box) => {
    box.scrollTo(0, 600)
  })
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(600)
  await page.getByRole('radio', { name: 'Board' }).click()
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues?view=board')
  // The screen is the same one: nothing in it began anew.
  expect(await list.evaluate((box) => box.scrollTop)).toBe(600)

  // What was remembered of the place goes along with the choice.
  await page.getByRole('row', { name: /^TST-24 / }).focus()
  await keys(page, 'Enter')
  await expect(heading(page, 'TST-24')).toBeVisible()
  await page.goBack()
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues?view=board')
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(600)
  await expect.poll(() => focused(page)).toBe('TST-24')
  // The usual one isn't written.
  await page.getByRole('radio', { name: 'List' }).click()
  await expect(page.getByText('Shown as a list.')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues')
  // One step back leaves the screen: the choices were none.
  await page.goBack()
  await expect(heading(page, 'Waiting on you')).toBeVisible()

  // Whoever opens the address sees the same. A choice that there isn't counts as the usual one.
  const second = await openWindow({ ...shell, path: '/team/TST/issues?view=board' })
  await expect(second.getByText('Shown as a board.')).toBeVisible()
  const third = await openWindow({ ...shell, path: '/team/TST/issues?view=cards' })
  await expect(third.getByText('Shown as a list.')).toBeVisible()
})

test('Back and Forward between list and board bring back the scroll and focus of each visit', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues' })
  await expect(page.getByRole('row').first()).toBeVisible()
  await scrollTo(page, 500)
  await line(page, 'TST-20').focus()
  await lead(page, '/team/TST/issues?view=board')
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  await scrollTo(page, 1_000)
  await line(page, 'TST-36').focus()

  await page.goBack()
  await expect(page.getByText('Shown as a list.')).toBeVisible()
  await expect.poll(() => scrolled(page)).toBe(500)
  await expect(line(page, 'TST-20')).toBeFocused()
  await page.goForward()
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  await expect.poll(() => scrolled(page)).toBe(1_000)
  await expect(line(page, 'TST-36')).toBeFocused()
})

test('two visits to the same screen keep their own marked lines without starting the screen anew', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues' })
  const marked = page.getByRole('status', { name: 'Marked' })
  await page.getByRole('row', { name: /^TST-2 / }).focus()
  await keys(page, 'x')
  await expect(marked).toHaveText('TST-2 is marked')
  // Choosing the board replaces this entry. Following the link makes a new one.
  await page.getByRole('radio', { name: 'Board' }).click()
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  await expect(marked).toHaveText('TST-2 is marked')
  await line(page, 'TST-2').focus()
  await entry(page, 'All issues').click()
  await expect(page.getByText('Shown as a list.')).toBeVisible()
  await expect(marked).toHaveText('Nothing is marked')
  const row = page.getByRole('row', { name: /^TST-3 / })
  await row.focus()
  await keys(page, 'x', 's')
  await expect(marked).toHaveText('TST-3 is marked')
  await page.goBack()
  await expect(marked).toHaveText('TST-2 is marked')
  await expect(line(page, 'TST-2')).toBeFocused()
  await expect(page.getByRole('status', { name: 'Changing' })).toHaveText('status of TST-3')
  await page.goForward()
  await expect(marked).toHaveText('TST-3 is marked')
  await expect(row).toBeFocused()
})

test('what a screen keeps for its place in the history is there again, and a new visit begins anew', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues' })
  await page.getByRole('row', { name: /^TST-2 / }).focus()
  // A key of the list of shortcuts that this screen takes.
  await keys(page, 'x')
  await expect(page.getByRole('status', { name: 'Marked' })).toHaveText('TST-2 is marked')
  await entry(page, 'Inbox').click()
  await expect(heading(page, 'Inbox')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('status', { name: 'Marked' })).toHaveText('TST-2 is marked')
  await entry(page, 'Inbox').click()
  await entry(page, 'All issues').click()
  await expect(page.getByRole('status', { name: 'Marked' })).toHaveText('Nothing is marked')
  // On a screen that doesn't take it, the key does nothing.
  await entry(page, 'Inbox').click()
  await keys(page, 'x')
  await expect(heading(page, 'Inbox')).toBeVisible()
})

test('an address that leads nowhere says so in plain words, with a way on', async ({ openWindow }) => {
  for (const [address, title, says] of [
    ['/nothing-here', 'Nothing is at this address', 'No screen found at /nothing-here.'],
    ['/issue/TST-99999', 'There is no issue TST-99999', 'There is no issue TST-99999'],
  ] as const) {
    const page = await openWindow({ ...shell, path: address, mayComplain: true })
    await expect(page.getByRole('heading', { name: title }), address).toBeVisible()
    await expect(page.getByText(says), address).toBeVisible()
    await expect(page).toHaveTitle('Nothing here')
    expect(path(page)).toBe(address)
    // The way on, and the sidebar works as ever.
    await page.getByRole('main').getByRole('link', { name: 'Go to Waiting on you' }).click()
    await expect(heading(page, 'Waiting on you')).toBeVisible()
    await entry(page, 'Inbox').click()
    await expect(heading(page, 'Inbox')).toBeVisible()
    await page.context().close()
  }
})

test('an address that leads nowhere is well made too', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/NONE/issues', size: 'least', font: 'lexend' })
  await expect(page.getByRole('heading', { name: 'There is no team “NONE”' })).toBeVisible()
  await expectWellMade(page)
})

test('the same thing written in another way leads to the one address that it has', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  const lead = (address: string) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
  for (const [written, right, title] of [
    ['/team/tst/issues?view=board', '/team/TST/issues?view=board', 'All issues of Test'],
  ] as const) {
    // As the first address of a window.
    const first = await openWindow({ ...shell, path: written })
    await expect(heading(first, title), written).toBeVisible()
    expect(path(first), written).toBe(right)
    await first.context().close()
    // And on the way: the other way of writing it isn't kept, so one step back leads to
    // where the owner was, and not to an address that leads forward again.
    await lead(written)
    await expect(heading(page, title), written).toBeVisible()
    expect(path(page), written).toBe(right)
    await page.goBack()
    await expect(heading(page, 'Inbox'), written).toBeVisible()
    expect(path(page), written).toBe('/inbox')
  }
})

test('the old ID of an issue that went to another team leads to the new one', async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
  const { issues: [moved] } = await nonlinear.call({ owner: { move_to_team: { ids: ['TST-4'], team: 'WEB', had: {} } } })
  expect(moved?.to).toBe('WEB-1')
  const page = await openWindow({ ...shell, path: '/issue/TST-4' })
  await expect(heading(page, 'WEB-1')).toBeVisible()
  expect(path(page)).toBe('/issue/WEB-1')
  await expect(page).toHaveTitle(/^WEB-1, /)
  // Also for a window that still has the old ID in a link, and one step back leaves the issue.
  await entry(page, 'Inbox').click()
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail: '/issue/TST-4' })))
  await expect(heading(page, 'WEB-1')).toBeVisible()
  expect(path(page)).toBe('/issue/WEB-1')
  await page.goBack()
  await expect(heading(page, 'Inbox')).toBeVisible()
})

test('an issue goes to another team while “New issue” stands over its page: that stays, and the page under it has the new address after', async ({ nonlinear, openWindow }) => {
  await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
  const page = await openWindow({ ...shell, path: '/issue/TST-4' })
  await expect(heading(page, 'TST-4')).toBeVisible()
  await page.keyboard.press('c')
  const title = page.getByRole('dialog', { name: 'New issue' }).getByLabel('Title')
  await title.pressSequentially('Card the')
  await nonlinear.call({ owner: { move_to_team: { ids: ['TST-4'], team: 'WEB', had: {} } } })
  // The page under it knows by now.
  await expect(page.locator('main .made-up a')).toHaveAttribute('href', '/team/WEB/issues')
  await expect(title).toBeFocused()
  await page.keyboard.type(' fleece')
  await expect(title).toHaveValue('Card the fleece')
  expect(path(page)).toBe('/new')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(() => path(page)).toBe('/issue/WEB-1')
  await expect(heading(page, 'WEB-1')).toBeVisible()
})

test('an issue that comes back from the trash has its name again', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/issue/TST-7', mayComplain: true })
  await expect(page).toHaveTitle(/^TST-7, /)
  const { rows } = await nonlinear.call({ window: { rows: { current: { team: 'TST' } } } })
  const held_by = hadBy(rows, 'TST-7')
  await nonlinear.call({ owner: { trash: [{ kind: 'issue', id: 'TST-7', held_by }] } })
  await expect(page.getByRole('heading', { name: 'TST-7 is in Trash' })).toBeVisible()
  await expect(page).toHaveTitle('Nothing here')
  await nonlinear.call({ owner: { put_back: [{ kind: 'issue', id: 'TST-7' }] } })
  await expect(heading(page, 'TST-7')).toBeVisible()
  await expect(page).toHaveTitle(/^TST-7, /)
  await expect(page.getByRole('main')).toHaveAccessibleName(/^TST-7, /)
})

test('the server takes every address that the window has for a screen, and the window answers at each of them', async ({ nonlinear, openWindow }) => {
  const all = readFileSync(join(import.meta.dirname, '../src/screens/addresses.txt'), 'utf8').trim().split('\n')
  expect(all.length).toBeGreaterThan(40)
  for (const address of all) {
    for (const asked of [address, `${address}?view=board`]) {
      const answer = await fetch(nonlinear.address + asked)
      expect(answer.status, asked).toBe(200)
      expect(answer.headers.get('content-type'), asked).toBe('text/html; charset=utf-8')
    }
  }
  // What the server takes for no screen, the window never makes an address of.
  for (const not of ['/a.b', '/issue/TST-1.html', '/assets/nothing', '//waiting', '/issue/a%2Fb']) {
    expect((await fetch(nonlinear.address + not)).status, not).toBe(404)
  }
  // A real load at an address of a screen, from the server itself, and a second one of it.
  const page = await openWindow({ path: '/nothing-here/TST-1?view=board' })
  await expect(heading(page, 'Nothing here')).toBeVisible()
  expect(path(page)).toBe('/nothing-here/TST-1?view=board')
})

// ---- Keys ----

test('G and a letter lead to a screen, and not while somebody types or something is open', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  for (const [letter, title, address] of [
    ['i', 'Inbox', '/inbox'],
    ['c', 'Crew', '/crew'],
    ['a', 'All issues of Test', '/team/TST/issues'],
    ['w', 'Waiting on you', '/waiting'],
  ] as const) {
    await keys(page, 'g', letter)
    await expect(heading(page, title)).toBeVisible()
    expect(path(page)).toBe(address)
    expect(await focused(page)).toBe('the screen')
  }
  // On a line of a list too, which takes some letters itself: the one after G belongs to G. If it
  // leads nowhere, nothing happens. Without G it is the line's.
  await keys(page, 'g', 'a')
  const line = page.getByRole('row', { name: /^TST-2 / })
  const changing = page.getByRole('status', { name: 'Changing' })
  for (const letter of ['a', 's', 'x', 'm']) {
    await line.focus()
    await keys(page, 'g', letter)
    await expect(heading(page, 'All issues of Test')).toBeVisible()
    await expect(changing, letter).toHaveText('')
    await expect(page.getByRole('status', { name: 'Marked' }), letter).toHaveText('Nothing is marked')
  }
  await line.focus()
  await keys(page, 's')
  await expect(changing).toHaveText('status of TST-2')
  await keys(page, 'g', 'w')
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  // In a field they are letters.
  const note = page.getByRole('textbox', { name: 'A note' })
  await note.focus()
  await keys(page, 'g', 'i', 'c', '?')
  await expect(note).toHaveValue('gic?')
  expect(path(page)).toBe('/waiting')
  // Something that is always there opens by its key, and while it is open no key leads away.
  await page.getByRole('main').focus()
  await keys(page, '?')
  const shortcuts = page.getByRole('dialog', { name: 'Shortcuts' })
  await expect(shortcuts).toBeVisible()
  await keys(page, 'g', 'i')
  await expect(shortcuts).toBeVisible()
  expect(path(page)).toBe('/waiting')
  await keys(page, 'Escape')
  await expect(shortcuts).toHaveCount(0)
  await keys(page, 'g', 'i')
  await expect(heading(page, 'Inbox')).toBeVisible()
  // Esc takes G back, non-chord keys pass through, and an IME key (229) leaves G waiting.
  await keys(page, 'g', 'a')
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  await keys(page, 'g', 'Escape', 'w')
  expect(path(page)).toBe('/team/TST/issues')
  await page.getByRole('row').first().focus()
  const first = await focused(page)
  await keys(page, 'g', 'ArrowDown')
  await expect.poll(() => focused(page)).not.toBe(first)
  await keys(page, 'g')
  await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    document.activeElement?.dispatchEvent(event)
  })
  await expect(page.getByRole('status', { name: 'Changing' })).toHaveText('')
  await keys(page, 'w')
  await expect(heading(page, 'Waiting on you')).toBeVisible()
})

test('a screen that stands alone has no sidebar, and no key leads away from it', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await lead(page, '/welcome')
  await expect(heading(page, 'Welcome')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
  await expectWellMade(page)
  // This one takes the focus itself, and keeps it.
  await expect(page.getByRole('button', { name: 'Begin' })).toBeFocused()
  await keys(page, 'g', 'c', 'c')
  await pictures(page, 5)
  await expect(heading(page, 'Welcome')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(path(page)).toBe('/welcome')
  // What leads nowhere is still there, and so is the way back.
  await keys(page, '?')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await keys(page, 'Escape', 'Meta+[')
  await expect(heading(page, 'Inbox')).toBeVisible()
})

test('a screen that stands over another one leaves it where it is, and closing leads back', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  // By its key, and by its button in the sidebar.
  for (const open of [() => keys(page, 'c'), () => entry(page, 'New issue').click()]) {
    await page.getByRole('main').focus()
    await open()
    const dialog = page.getByRole('dialog', { name: 'New issue' })
    await expect(dialog).toBeVisible()
    expect(path(page)).toBe('/new')
    await expect(page).toHaveTitle('New issue')
    // The screen below is still there, and the letter that opened it wasn't written.
    await expect(page.locator('main h1')).toHaveText('Inbox')
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toBeFocused()
    await expect(dialog.getByRole('textbox', { name: 'Title' })).toHaveValue('')
    await keys(page, 'Escape')
    await expect(dialog).toHaveCount(0)
    await expect(heading(page, 'Inbox')).toBeVisible()
    expect(path(page)).toBe('/inbox')
    await expect(page).toHaveTitle('Inbox')
  }
  // However somebody came to it, closing it is no step of its own: forward again, from what came
  // after it, or because the app asked for it a second time.
  const steps = () => page.evaluate(() => history.length)
  const dialog = page.getByRole('dialog', { name: 'New issue' })
  const before = await steps()
  await keys(page, 'Meta+]')
  await expect(dialog).toBeVisible()
  await keys(page, 'Escape')
  await expect(dialog).toHaveCount(0)
  expect(path(page)).toBe('/inbox')
  await keys(page, 'Meta+]')
  await expect(dialog).toBeVisible()
  await lead(page, '/new')
  await expect(dialog).toBeVisible()
  await keys(page, 'Escape')
  await expect(dialog).toHaveCount(0)
  await keys(page, 'Meta+]')
  await expect(dialog).toBeVisible()
  await lead(page, '/crew')
  await expect(page.locator('main h1')).toHaveText('Crew')
  await keys(page, 'Meta+[')
  await expect(dialog).toBeVisible()
  await keys(page, 'Escape')
  await expect(dialog).toHaveCount(0)
  await expect(heading(page, 'Crew')).toBeVisible()
  expect(await steps()).toBe(before + 1)
  // Over it lies what was opened last, and the way back is as it was: the dialog, then the Inbox.
  await keys(page, 'Meta+[')
  await expect(dialog).toBeVisible()
  await keys(page, 'Meta+[')
  await expect(heading(page, 'Inbox')).toBeVisible()
  await expect(dialog).toHaveCount(0)

  // Opened as the first thing, as the app's menu does: it stands over where the window begins.
  const first = await openWindow({ ...shell, path: '/new' })
  await expect(first.getByRole('dialog', { name: 'New issue' })).toBeVisible()
  await expect(first.locator('main h1')).toHaveText('Waiting on you')
  await first.getByRole('button', { name: 'Close, and keep the draft' }).click()
  await expect(heading(first, 'Waiting on you')).toBeVisible()
  expect(path(first)).toBe('/waiting')
})

test('Backspace leaves no screen, and still takes a letter away in a field', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await entry(page, /^Waiting on you\b/).click()
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  // Whether the key was let through to the web view, which would go back a page in the app.
  await page.evaluate(() => {
    const seen: boolean[] = []
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Backspace') seen.push(event.defaultPrevented)
    })
    Object.assign(window, { seen })
  })
  const seen = () => page.evaluate(() => (window as unknown as { seen: boolean[] }).seen)
  await keys(page, 'Backspace')
  await page.getByRole('button', { name: 'Do something' }).focus()
  await keys(page, 'Backspace', 'Shift+Backspace')
  expect(await seen()).toEqual([true, true, true])
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')
  const note = page.getByRole('textbox', { name: 'A note' })
  await note.fill('note')
  await keys(page, 'Backspace')
  await expect(note).toHaveValue('not')
  expect((await seen()).at(-1)).toBe(false)
})

test('⌘Z does what a message offers to take back, also behind something that is open', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  const back = page.getByRole('status', { name: 'Taken back' })
  const message = page.getByRole('region', { name: 'Messages' })
  await page.getByRole('button', { name: 'Do something' }).click()
  await expect(message.getByText('Something was done.')).toBeVisible()
  // A capital letter is the same key, as for every key of the list of shortcuts.
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', metaKey: true, bubbles: true, cancelable: true })))
  await expect(back).toHaveText('1 taken back')
  await expect(message.getByText('Something was done.')).toHaveCount(0)
  // Once: there is nothing more to take back.
  await keys(page, 'Meta+z')
  await expect(back).toHaveText('1 taken back')

  // Something else that a message offers isn't done by this key.
  await page.getByRole('button', { name: 'Say something' }).click()
  await expect(message.getByText('Something else happened.')).toBeVisible()
  await keys(page, 'Meta+z')
  await expect(message.getByText('Something else happened.')).toBeVisible()

  // In a field the key is the field's own.
  await page.getByRole('button', { name: 'Do something' }).click()
  const note = page.getByRole('textbox', { name: 'A note' })
  await note.pressSequentially('ab')
  await keys(page, 'Meta+z')
  await expect(message.getByText('Something was done.')).toBeVisible()
  await expect(back).toHaveText('1 taken back')

  // While something is open over the page, the message is still in reach.
  await page.getByRole('main').focus()
  await keys(page, '?')
  await expect(page.getByRole('dialog', { name: 'Shortcuts' })).toBeVisible()
  await keys(page, 'Meta+z')
  await expect(message.getByText('Something was done.')).toHaveCount(0)
  await keys(page, 'Escape')
  await expect(back).toHaveText('2 taken back')
})

// ---- For whoever can't see the screen, or uses no pointer ----

test('Tab begins with a way past the sidebar, and reaches everything in it', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  const skip = page.getByRole('button', { name: 'Skip to the screen' })
  // Nobody sees it until the keyboard is at it.
  await expect(page.locator('.skip')).toHaveCSS('clip-path', 'inset(50%)')
  await keys(page, 'Tab')
  await expect(skip).toBeFocused()
  await expect(page.locator('.skip')).toHaveCSS('clip-path', 'none')
  await expect(skip).toBeInViewport({ ratio: 1 })
  await expectBigEnough(page)
  await expectNothingCutOff(page)
  await keys(page, 'Enter')
  expect(await focused(page)).toBe('the screen')
  await keys(page, 'Tab')
  await expect(page.getByRole('button', { name: 'Change something' })).toBeFocused()

  // Without it: every entry, one after the other, and the edge at the end.
  await page.getByRole('list', { name: 'Agents on shift' }).waitFor()
  await skip.focus()
  const reached: string[] = []
  for (let at = 0; at < 21; at++) {
    await keys(page, 'Tab')
    reached.push((await focused(page)).replace(/\d+$/, ''))
  }
  expect(reached).toEqual([
    'Back',
    'Forward',
    'Hide main sidebar',
    'Shortcuts',
    'Test, go to another team',
    'New issue',
    'Waiting on you',
    'Inbox',
    'All issues',
    'Projects',
    'Add a project',
    'project ',
    'project ',
    'project ',
    'On shift now',
    // The letter of the picture comes first in the text. VoiceOver leaves it out.
    expect.stringMatching(/^A?agent-/),
    'Crew and accounts',
    'Trash',
    'Preferences',
    'Sidebar width',
    'Change something',
  ])
  // Fold both lists by keyboard. Only the other projects go away.
  await entry(page, 'project 1').click()
  const projects = page.getByRole('button', { name: 'Projects', exact: true })
  const shift = page.getByRole('button', { name: 'On shift now' })
  await projects.press('Space')
  await expect(projects).toBeFocused()
  await expect(projects).toHaveAccessibleDescription('2 hidden')
  await expect(projects.locator('.side-count')).toHaveText('2')
  await expect(entry(page, /^project /)).toHaveText('project 1')
  await shift.press('Enter')
  await expect(shift).toBeFocused()
  await expect(page.getByRole('list', { name: 'Agents on shift' })).toHaveCount(0)

  // Enter on an entry leads there.
  await entry(page, 'Preferences').focus()
  await keys(page, 'Enter')
  await expect(heading(page, 'General')).toBeVisible()
  expect(await focused(page)).toBe('the screen')
  await expect(shift).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['shell.shift.folded']).toBe(true)
  const other = await openWindow({ ...shell, path: '/waiting' })
  await expect(other.getByRole('button', { name: 'Projects', exact: true })).toHaveAttribute('aria-expanded', 'false')
  await expect(other.getByRole('button', { name: 'On shift now' })).toHaveAttribute('aria-expanded', 'false')

  // Hiding the focused link leaves a way back. A new window starts with the same choice.
  await entry(other, 'Inbox').focus()
  await keys(other, 'Control+Meta+s')
  await expect(other.getByRole('navigation', { name: 'Main' })).toBeHidden()
  await expect(other.getByRole('button', { name: 'Show main sidebar' })).toBeFocused()
  await expect(other.getByRole('status').filter({ hasText: 'Main sidebar hidden.' })).toHaveCount(1)
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs['shell.sidebar.hidden']).toBe(true)
  const next = await openWindow({ ...shell, path: '/waiting', size: 'least' })
  const show = next.getByRole('button', { name: 'Show main sidebar' })
  await expect(show).toHaveAttribute('aria-expanded', 'false')
  await expect(next.getByRole('button', { name: 'Shortcuts' })).toBeInViewport()
  await expectWellMade(next)
  await show.press('Enter')
  const hide = next.getByRole('button', { name: 'Hide main sidebar' })
  await expect(hide).toBeFocused()
  await expect(entry(next, 'Inbox')).toBeVisible()
  // Press the same spot again without moving the pointer or waiting for a new button.
  await pointAt(next, hide)
  await press(next)
  await expect(show).toBeVisible()
  await press(next, 2)
  await expect(hide).toBeVisible()
  await expect(other.getByRole('navigation', { name: 'Main' })).toBeHidden()
})

test('settings pages show the settings list in place of the sidebar, and Back to app or Esc returns', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await entry(page, 'Preferences').click()

  const settingsNav = page.getByRole('navigation', { name: 'Settings' })
  await expect(settingsNav).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
  await expect(heading(page, 'General')).toBeVisible()
  await expectWellMade(page)

  // Visit several settings pages across both groups, keeping their addresses.
  await settingsNav.getByRole('link', { name: 'Appearance' }).click()
  expect(path(page)).toBe('/preferences/look')
  await expect(heading(page, 'Appearance')).toBeVisible()
  await settingsNav.getByRole('link', { name: 'Hooks' }).click()
  expect(path(page)).toBe('/crew/hooks')
  await expect(heading(page, 'Hooks')).toBeVisible()

  // App keys keep working inside settings, and Esc closes dialogs before leaving settings.
  await keys(page, '?')
  const shortcuts = page.getByRole('dialog', { name: 'Shortcuts' })
  await expect(shortcuts).toBeVisible()
  await keys(page, 'Escape')
  await expect(shortcuts).toHaveCount(0)
  await expect(settingsNav).toBeVisible()

  // Back to app returns to where one was before settings.
  await settingsNav.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()

  // Same by Esc after entering settings and searching.
  await entry(page, 'Preferences').click()
  const search = settingsNav.getByRole('searchbox', { name: 'Find a setting' })
  await search.click()
  await search.fill('backups')
  await search.press('Enter')
  expect(path(page)).toBe('/preferences/backups')
  await expect(heading(page, 'Backups')).toBeVisible()
  await keys(page, 'Escape')
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')

  // Opened directly in settings: Back to app leads to the first screen.
  const direct = await openWindow({ ...shell, path: '/preferences/look' })
  await expect(heading(direct, 'Appearance')).toBeVisible()
  await direct.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(direct, 'Waiting on you')).toBeVisible()
  expect(path(direct)).toBe('/waiting')
  await direct.context().close()
})

test('the sidebar gets wider and narrower by the keyboard and by the pointer, and stays so', async ({ nonlinear, openWindow }) => {
  test.slow() // it opens more windows to see what was kept, and on a busy computer each takes long
  // A width that nobody can choose here counts for nothing, wherever it came from.
  await nonlinear.call({ window: { set_pref: { key: 'shell.sidebar', value: 9_000 } } })
  const page = await openWindow({ ...shell, path: '/waiting' })
  const side = page.getByRole('navigation', { name: 'Main' })
  const edge = page.getByRole('separator', { name: 'Sidebar width' })
  const width = () => side.evaluate((nav) => nav.getBoundingClientRect().width)
  expect(await width()).toBe(236)
  await expect(edge).toHaveAttribute('aria-valuetext', '236 pixels, the usual width')

  await edge.focus()
  await keys(page, 'ArrowRight', 'ArrowRight', 'ArrowRight')
  expect(await width()).toBe(284)
  await expect(edge).toHaveAttribute('aria-valuenow', '284')
  await expect(edge).toHaveAttribute('aria-valuetext', '284 pixels')
  await keys(page, 'ArrowLeft')
  expect(await width()).toBe(268)
  await expect(edge).toBeFocused()

  // By the pointer: as far as it moves.
  const box = await edge.boundingBox()
  if (!box) throw new Error('the edge of the sidebar is not there')
  await page.mouse.move(box.x + box.width / 2, box.y + 200)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + 220, { steps: 3 })
  expect(await width()).toBe(298)
  await page.mouse.move(box.x + box.width / 2 + 52, box.y + 220, { steps: 3 })
  await page.mouse.up()
  expect(await width()).toBe(320)
  // A press without a move changes nothing.
  await page.mouse.down()
  await page.mouse.up()
  expect(await width()).toBe(320)

  // The Mac breaks a press off, for example when another window comes up. Then the edge lets go.
  await page.mouse.down()
  await edge.dispatchEvent('pointercancel', { pointerId: 1, clientX: box.x + box.width / 2 + 52 })
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + 220)
  expect(await width()).toBe(320)
  await page.mouse.up()

  // It stays so: another window has it too, once the server has it.
  await expect.poll(async () => {
    const other = await openWindow({ ...shell, path: '/inbox' })
    const wide = await other.getByRole('navigation', { name: 'Main' }).evaluate((nav) => nav.getBoundingClientRect().width)
    await other.context().close()
    return wide
  }, ANOTHER_WINDOW).toBe(320)

  // Enter gives the usual width back, and a double press does too.
  await edge.focus()
  await keys(page, 'Enter')
  expect(await width()).toBe(236)
  await keys(page, 'End')
  expect(await width()).toBe(380)
  await edge.dblclick()
  expect(await width()).toBe(236)
})

test('the edge of the sidebar stays in the hand, also where words are marked', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  const side = page.getByRole('navigation', { name: 'Main' })
  const edge = page.getByRole('separator', { name: 'Sidebar width' })
  const words = heading(page, 'Waiting on you')
  await expect(words).toBeVisible()
  const width = () => side.evaluate((nav) => nav.getBoundingClientRect().width)
  // What the browser begins to mark or to drag by itself meanwhile.
  await page.evaluate(() => {
    document.body.dataset['began'] = ''
    for (const what of ['selectstart', 'dragstart']) window.addEventListener(what, () => { document.body.dataset['began'] = `${document.body.dataset['began'] ?? ''}${what} ` })
  })
  const line = await words.boundingBox()
  if (!line) throw new Error('there are no words')
  /** From the edge right over the words of the page, or back over those of the sidebar. */
  const pull = async (by: number) => {
    const box = await edge.boundingBox()
    if (!box) throw new Error('the edge of the sidebar is not there')
    const [x, y, was] = [box.x + box.width / 2, line.y + line.height / 2, await width()]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + by, y + 4, { steps: 6 })
    expect(await width()).toBe(was + by)
    await page.mouse.up()
    expect(await width()).toBe(was + by)
  }
  // Twice in a row: what the first one marked, the second one would drag.
  await pull(80)
  await pull(-60)
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('')
  await page.evaluate(() => { getSelection()?.selectAllChildren(document.body) })
  expect(await page.evaluate(() => getSelection()?.toString().length)).toBeGreaterThan(20)
  await pull(80)
  await pull(-60)
  await pull(40)
  expect(await page.evaluate(() => document.body.dataset['began'])).toBe('')
})

// The window's own complaints are looked at when it closes, see `openWindow`.
test('the sidebar is pulled beside a long list, and the browser has nothing to complain of', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues' })
  await expect(page.getByRole('row').first()).toBeVisible()
  const box = await page.getByRole('separator', { name: 'Sidebar width' }).boundingBox()
  if (!box) throw new Error('the edge of the sidebar is not there')
  const x = box.x + box.width / 2
  await page.mouse.move(x, 300)
  await page.mouse.down()
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(x + 100, 320, { steps: 12 })
    await page.mouse.move(x - 10, 320, { steps: 12 })
  }
  await page.mouse.up()
  await pictures(page, 5)
})

test('the window is drawn while the browser tells sizes, and the place of the messages isn’t watched anew', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  const edge = page.getByRole('separator', { name: 'Sidebar width' })
  await expect(edge).toHaveAttribute('aria-valuenow', '236')
  // Something deep in the page gets another size, and whoever hears it makes the window draw at
  // once, as React Aria's long lists do.
  await edge.evaluate(async (line) => {
    const deep = document.createElement('div')
    deep.style.cssText = 'position: fixed; width: 10px; height: 10px'
    line.parentElement?.querySelector('.side-entry')?.append(deep)
    const picture = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)))
    let isReady = false
    const drawn = new Promise<void>((done) => {
      new ResizeObserver(() => {
        // The first time it only says how big it is.
        if (!isReady) return
        line.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
        done()
      }).observe(deep)
    })
    await picture()
    await picture()
    isReady = true
    deep.style.width = '20px'
    await drawn
  })
  await expect(edge).toHaveAttribute('aria-valuenow', '252')
  await pictures(page, 5)
})

test('in the smallest window nothing is cut off, however wide the sidebar is', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues', size: 'least', font: 'lexend' })
  const side = page.getByRole('navigation', { name: 'Main' })
  const edge = page.getByRole('separator', { name: 'Sidebar width' })
  await expect(page.getByRole('row').first()).toBeVisible()
  // As the drawing of the smallest window has it.
  expect(await side.evaluate((nav) => nav.getBoundingClientRect().width)).toBe(224)
  await edge.focus()
  for (const [key, wide] of [['Home', 212], ['End', 380]] as const) {
    await keys(page, key)
    expect(await side.evaluate((nav) => nav.getBoundingClientRect().width)).toBe(wide)
    await expectNothingCutOff(page, key)
    await expectBigEnough(page)
    // The last entry is in sight, or can be scrolled to.
    await entry(page, 'Preferences').scrollIntoViewIfNeeded()
    await expect(entry(page, 'Preferences')).toBeInViewport({ ratio: 1 })
  }
})

test('in the smallest window all of the sidebar is in sight without scrolling, also with long names', async ({ nonlinear, openWindow }, testInfo) => {
  const long = 'A team with a name that is much longer than any sidebar can be'
  await nonlinear.call({ owner: { add_team: { prefix: 'LONG', name: long } } })
  for (const name of [`${long}, one`, `${long}, two`, 'Short']) {
    await nonlinear.call({ owner: { add_project: { team: 'LONG', name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
  }
  for (const colorScheme of ['light', 'dark'] as const) {
    const page = await openWindow({ ...shell, path: '/team/LONG/issues', size: 'least', font: 'lexend', colorScheme })
    await expect(page.locator('.side-project')).toHaveCount(3)
    for (const name of ['Crew and accounts', 'Trash', 'Preferences']) await expect(entry(page, name)).toBeInViewport({ ratio: 1 })
    const { hidden, free } = await page.locator('.side').evaluate((side) => {
      const [foot, last] = [side.querySelector('.side-foot'), [...side.querySelectorAll('.side-project')].at(-1)]
      if (!foot || !last) throw new Error('The sidebar has no projects or no foot.')
      return { hidden: side.scrollHeight - side.clientHeight, free: foot.getBoundingClientRect().top - last.getBoundingClientRect().bottom }
    })
    expect(hidden).toBe(0)
    // Two entries that aren't built here have to have their room too: each takes 34 pixels.
    expect(free).toBeGreaterThanOrEqual(20 + 2 * 34)
    await expectNothingCutOff(page)
    await entry(page, 'Trash').click()
    await expect(entry(page, 'Trash')).toHaveAttribute('aria-current', 'page')
    await picture(page, testInfo.outputPath(`sidebar-${colorScheme}.png`))
  }
})

test('the sidebar is as it is drawn, also with names that are too long for it', async ({ nonlinear, openWindow }) => {
  const long = 'A team with a name that is much longer than any sidebar can be'
  await nonlinear.call({ owner: { add_team: { prefix: 'LONG', name: long } } })
  await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
  for (const name of [`${long}, one`, 'Short']) {
    await nonlinear.call({ owner: { add_project: { team: 'LONG', name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
  }
  const page = await openWindow({ ...shell, path: '/team/LONG/issues' })
  const side = page.getByRole('navigation', { name: 'Main' })
  const box = (what: Locator) => what.evaluate((one) => one.getBoundingClientRect().toJSON() as DOMRect)
  const switcher = page.getByRole('button', { name: `${long}, go to another team` })
  await expect(switcher).toBeVisible()
  // Its places stand together: each entry is 32 pixels high, with 2 between them.
  const [inbox, all] = [await box(entry(page, /^Inbox/)), await box(entry(page, 'All issues'))]
  expect(all.top - inbox.bottom).toBe(2)
  // The button for a new issue ends 14 pixels before the edge: 10 of the sidebar and 4 of its head.
  const fresh = await box(entry(page, 'New issue'))
  expect((await box(side)).right - fresh.right).toBe(14)
  // A long name ends before that button, and the arrow that shows a menu is still there.
  expect((await box(switcher)).right).toBeLessThanOrEqual(fresh.left)
  expect((await box(switcher.locator('.side-team-caret'))).right).toBeLessThanOrEqual((await box(switcher)).right)
  // Projects are written thinner than the places above them, unless one is chosen.
  const short = entry(page, 'Short')
  await expect(short).toHaveCSS('font-weight', '400')
  await expect(entry(page, /^Inbox/)).toHaveCSS('font-weight', '500')
  const label = side.getByRole('heading', { name: 'Projects' })
  // Drawn: 6 pixels below the words, and 2 between the lines.
  await expect(label).toHaveCSS('padding-bottom', '6px')

  // Whoever points at a name that is cut off reads all of it. One that isn't has no such label.
  const cut = entry(page, `${long}, one`)
  for (const [what, says] of [[cut, `${long}, one`], [switcher, long], [short, null]] as const) {
    const name = what.locator('.title')
    await name.hover()
    expect(await name.getAttribute('title')).toBe(says)
    const { width, right } = await box(name)
    expect(width).toBeGreaterThan(20)
    expect(right).toBeLessThanOrEqual((await box(what)).right)
    expect((await box(name)).height).toBeLessThan(30)
  }
  await cut.click()
  await expect(cut).toHaveCSS('font-weight', '600')

  // The first day of a team: its first project is added where the projects will be.
  await lead(page, '/team/WEB/issues')
  await expect(heading(page, 'All issues of Website')).toBeVisible()
  await expect(side.getByRole('region', { name: 'Projects' }).getByRole('link')).toHaveCount(1)
  await page.mouse.move(5, 5)
  await entry(page, 'Add a project').click()
  await expect(page.getByRole('dialog', { name: 'Add a project' })).toBeVisible()
  expect(path(page)).toBe('/projects/new')
  // Without a screen for that the part stays away, as it does where nothing can be made.
  for (const more of ['without=/projects/new', 'copy=backup']) {
    const other = await openWindow({ ...shell, path: `/team/WEB/issues?${more}` })
    await expect(heading(other, 'All issues of Website')).toBeVisible()
    await expect(other.getByRole('heading', { name: 'Projects' })).toHaveCount(0)
    await expect(entry(other, 'Add a project')).toHaveCount(0)
  }
})

// ---- The team ----

test('the team’s menu leads to another team, and the sidebar shows what that one has', async ({ nonlinear, openWindow }) => {
  test.slow() // it opens more windows to see what was kept, and on a busy computer each takes long
  await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
  await nonlinear.call({ create: { issue: { team: 'WEB', title: 'A page about us', description: '', kind: 'feature', area: null, priority: 0, project: null, parent: null, labels: [], done_means: [], touches: [], outside: false, status: null, owners: [], due_on: null, files: [] }, anyway: true } })
  const page = await openWindow({ ...shell, path: '/team/TST/issues' })
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  await page.getByRole('button', { name: 'Test, go to another team' }).click()
  const menu = page.getByRole('menu', { name: 'Test, go to another team' })
  await expect(menu.getByRole('menuitemradio', { name: /Test/ })).toHaveAttribute('aria-checked', 'true')
  await expect(menu.getByRole('menuitemradio', { name: /Website/ })).toContainText('1 open')
  await expect(menu.getByRole('menuitemradio', { name: /Test/ })).toContainText(/\d+ open, \d+ wait for you/)
  // Only what has a screen: the settings have one here, and adding a team has none.
  await expect(menu.getByRole('menuitem', { name: 'Team settings' })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: 'Add a team' })).toHaveCount(0)
  await expectNoBarriers(page, '.pop')
  await expectNothingCutOff(page)
  expect(await expectBigEnough(page, '[role=menu]')).toBe(3)
  await menu.getByRole('menuitemradio', { name: /Website/ }).click()

  // The same place of the other team, and its projects: it has none.
  await expect(heading(page, 'All issues of Website')).toBeVisible()
  expect(path(page)).toBe('/team/WEB/issues')
  await expect(page.getByRole('button', { name: 'Website, go to another team' })).toBeVisible()
  await expect(entry(page, /^project/)).toHaveCount(0)
  await expect(page.getByRole('row', { name: /^WEB-1 / })).toBeVisible()
  // Elsewhere the sidebar stays with that team, and its entry leads there.
  await entry(page, 'Inbox').click()
  await entry(page, 'All issues').click()
  expect(path(page)).toBe('/team/WEB/issues')
  // An address of the other team takes the sidebar along.
  await page.goBack()
  await page.goBack()
  await page.goBack()
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Test, go to another team' })).toBeVisible()
  await expect(entry(page, 'project 0')).toBeVisible()

  // The team that was chosen is where another window begins.
  await page.getByRole('button', { name: 'Test, go to another team' }).click()
  await page.getByRole('menuitemradio', { name: /Website/ }).click()
  await expect(heading(page, 'All issues of Website')).toBeVisible()
  await expect.poll(async () => {
    const other = await openWindow({ ...shell, path: '/inbox' })
    const named = await other.getByRole('button', { name: /go to another team$/ }).textContent()
    await other.context().close()
    return named
  }, ANOTHER_WINDOW).toBe('Website')
  await page.goBack()
  await expect(heading(page, 'All issues of Test')).toBeVisible()

  // On a screen that is about a project or an issue another team can be chosen too: the sidebar
  // shows that one, and the screen stays. What was chosen in the address goes along to the same
  // place of another team.
  const team = (name: string) => page.getByRole('button', { name: `${name}, go to another team` })
  const choose = async (from: string, to: string) => {
    await page.mouse.move(5, 5)
    await team(from).click()
    await page.getByRole('menuitemradio', { name: new RegExp(to) }).click()
    await expect(team(to)).toBeVisible()
  }
  await lead(page, '/team/TST/issues?view=board')
  await choose('Test', 'Website')
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  expect(path(page)).toBe('/team/WEB/issues?view=board')
  await lead(page, '/project/1')
  await expect(heading(page, 'project 0')).toBeVisible()
  await expect(team('Test')).toBeVisible()
  await choose('Test', 'Website')
  await expect(heading(page, 'project 0')).toBeVisible()
  expect(path(page)).toBe('/project/1')
  // An issue takes the sidebar to its team, whatever was chosen before.
  await lead(page, '/issue/TST-3')
  await expect(heading(page, 'TST-3')).toBeVisible()
  await expect(team('Test')).toBeVisible()
  await choose('Test', 'Website')
  await expect(heading(page, 'TST-3')).toBeVisible()
  // Each time that somebody comes to it, and not only the first time.
  await lead(page, '/inbox')
  await expect(heading(page, 'Inbox')).toBeVisible()
  await expect(team('Website')).toBeVisible()
  await lead(page, '/issue/TST-3')
  await expect(team('Test')).toBeVisible()
  await lead(page, '/issue/web-1')
  await expect(heading(page, 'WEB-1')).toBeVisible()
  await expect(team('Website')).toBeVisible()
  await lead(page, '/project/1')
  await expect(team('Test')).toBeVisible()

  // The settings of the team, from its menu.
  await page.getByRole('button', { name: 'Test, go to another team' }).click()
  await page.getByRole('menuitem', { name: 'Team settings' }).click()
  await expect(heading(page, 'Settings of Test')).toBeVisible()
  expect(path(page)).toBe('/team/TST/settings')
})

test('whoever goes on while an address is put right stays where they went', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  // The window learns from the server how the issue is written. Here somebody presses another
  // link at the moment in which that answer has come and nothing is drawn yet.
  await page.evaluate(() => {
    const read = Reflect.get<Response, 'text'>(Response.prototype, 'text')
    Response.prototype.text = async function (this: Response) {
      const said = await read.call(this)
      if (window.location.pathname === '/issue/tst-3' && said.includes('"TST-3"')) {
        Response.prototype.text = read
        window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail: '/project/1' }))
        document.documentElement.dataset.went = 'on'
      }
      return said
    }
  })
  await lead(page, '/issue/tst-3')
  await expect(page.locator('html')).toHaveAttribute('data-went', 'on')
  await expect(heading(page, 'project 0')).toBeVisible()
  // The way to the right address would come within the next pictures.
  await pictures(page, 10)
  expect(path(page)).toBe('/project/1')
  await expect(heading(page, 'project 0')).toBeVisible()
  // Nobody goes on: the address is put right, as before.
  await lead(page, '/issue/tst-3')
  await expect(heading(page, 'TST-3')).toBeVisible()
  await expect.poll(() => path(page)).toBe('/issue/TST-3')
})

// ---- A second window ----

test('a link pressed with ⌘, or with the middle button, opens the same screen in a second window', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  const asked = () =>
    page.waitForRequest((request) => request.url().endsWith('/v1/call') && (request.postData() ?? '').includes('new_window'))
  for (const how of [{ modifiers: ['Meta' as const] }, { button: 'middle' as const }]) {
    const [request] = await Promise.all([asked(), entry(page, 'Preferences').click(how)])
    expect((request.postDataJSON() as { op: unknown }).op).toEqual({ window: { new_window: { address: '/preferences' } } })
    // The server takes one of these at a time and refuses a second one meanwhile, so the next
    // press waits for the answer to this one.
    expect((await request.response())?.ok()).toBe(true)
  }
  // With what is behind the `?`.
  await lead(page, '/inbox')
  const [withChoice] = await Promise.all([asked(), page.getByRole('link', { name: 'The board' }).click({ modifiers: ['Meta'] })])
  expect((withChoice.postDataJSON() as { op: unknown }).op).toEqual({ window: { new_window: { address: '/team/TST/issues?view=board' } } })
  expect((await withChoice.response())?.ok()).toBe(true)
  await lead(page, '/waiting')
  await page.getByRole('main').focus()
  // This window stays where it is.
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')
  // A plain press goes there in this window, and asks for none.
  let more = 0
  page.on('request', (request) => {
    if ((request.postData() ?? '').includes('new_window')) more += 1
  })
  await entry(page, 'Preferences').click()
  await expect(heading(page, 'General')).toBeVisible()
  expect(more).toBe(0)

  // What the server answers if the app opens no window is said.
  const refusal = { stand_down: null, message: 'There are 8 more windows already. Close one of them, then try again.', detail: null, notice: null }
  const again = await openWindow({ ...shell, path: '/waiting', mayComplain: true })
  await again.route('**/v1/call', async (route) => {
    if (!(route.request().postData() ?? '').includes('new_window')) return route.fallback()
    await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(refusal) })
  })
  await again.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Inbox' }).click({ modifiers: ['Meta'] })
  await expect(again.getByRole('region', { name: 'Messages' })).toContainText('No new window was opened.')
  await expect(again.getByRole('region', { name: 'Messages' })).toContainText('There are 8 more windows already.')
})

test('where the app leads the window, it goes without loading anew', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await page.evaluate(() => Object.assign(window, { sameLoad: true }))
  // As `go` in crates/app/src/app.rs does it: if nobody takes it, the app loads the address.
  const lead = (address: unknown) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('nonlinear:go', { cancelable: true, detail })), address)
  expect(await lead('/waiting')).toBe(false)
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')
  expect(await lead('/issue/TST-7')).toBe(false)
  await expect(heading(page, 'TST-7')).toBeVisible()
  expect(await page.evaluate(() => 'sameLoad' in window)).toBe(true)
  // Back leads to where the owner was.
  await page.goBack()
  await page.goBack()
  await expect(heading(page, 'Inbox')).toBeVisible()
  // Anything that is no address of the page is left to the app, which refuses it.
  for (const odd of ['//example.com', 'https://example.com', '', 7, null]) expect(await lead(odd), String(odd)).toBe(true)
  expect(path(page)).toBe('/inbox')
})

// ---- When something goes wrong ----

test('an error in one screen takes down that screen and not the window, and nothing typed is lost', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  const note = page.getByRole('textbox', { name: 'A note' })
  await note.fill('What I was writing')
  await page.getByRole('button', { name: 'Break this screen' }).click()
  const said = page.getByRole('alert')
  await expect(said.getByRole('heading', { name: 'This screen stopped working' })).toBeVisible()
  await expect(said).toContainText('The rest of the window works as before.')
  await expect(said).toContainText('What went wrong: A made-up fault.')
  // It still has its name, and the window around it is as it was.
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  await expect(page.getByRole('status', { name: 'About this copy' })).toBeVisible()
  // The button that was pressed is gone. By keyboard one goes on in the screen, not at the top.
  expect(await focused(page)).toBe('the screen')
  await expectWellMade(page)

  await said.getByRole('button', { name: 'Try again' }).click()
  await expect(note).toHaveValue('What I was writing')
  await expect(said).toHaveCount(0)
  expect(await focused(page)).toBe('the screen')

  // The sidebar goes on working, and another screen is whole.
  await page.getByRole('button', { name: 'Break this screen' }).click()
  await expect(said).toBeVisible()
  await entry(page, 'Inbox').click()
  await expect(heading(page, 'Inbox')).toBeVisible()
  await expect(said).toHaveCount(0)
  await keys(page, 'g', 'w')
  await expect(note).toHaveValue('What I was writing')
})

test('a screen that broke in one view is there again in another one', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues?breaks=board' })
  const said = page.getByRole('alert')
  const shown = page.getByText('Shown as a list.')
  await expect(shown).toBeVisible()
  await page.getByRole('radio', { name: 'Board' }).click()
  await expect(said.getByRole('heading', { name: 'This screen stopped working' })).toBeVisible()
  // Its own address without a choice: the same screen, as the list.
  await entry(page, 'All issues').click()
  await expect(shown).toBeVisible()
  await expect(said).toHaveCount(0)
  // The view that breaks says so once more, and stays that way.
  await page.getByRole('radio', { name: 'Board' }).click()
  await expect(said).toBeVisible()
  await said.getByRole('button', { name: 'Try again' }).click()
  await expect(said).toBeVisible()
})

test('what a screen gives the window can break too, and takes nothing else down', async ({ openWindow }) => {
  test.slow() // four windows in turn, and on a busy computer each takes long to open
  const messages = (page: Page) => page.getByRole('region', { name: 'Messages' })
  // The number beside an entry, which is a hook of the screen's.
  const count = await openWindow({ ...shell, path: '/waiting?breaks=count' })
  await expect(heading(count, 'Waiting on you')).toBeVisible()
  await expect(messages(count)).toContainText('The number beside “Inbox” stopped working.')
  await expect(messages(count)).toContainText('The rest of the window works as before. What went wrong: A made-up fault in count.')
  await expect(entry(count, 'Inbox')).toHaveText('Inbox')
  // What stays at the bottom of the window lies below the screen, and on nothing of it.
  const foot = await count.getByRole('main').evaluate((main) => main.getBoundingClientRect().bottom)
  expect(foot).toBeLessThanOrEqual(await count.locator('.toast').evaluate((one) => one.getBoundingClientRect().top))
  await expect(entry(count, /^Waiting on you\b/)).toHaveText(/Waiting on you\d+/)
  await entry(count, 'Inbox').click()
  await expect(heading(count, 'Inbox')).toBeVisible()

  // Something that is always there.
  const always = await openWindow({ ...shell, path: '/waiting?breaks=always' })
  await expect(heading(always, 'Waiting on you')).toBeVisible()
  await always.getByRole('main').focus()
  await keys(always, '?')
  await expect(messages(always)).toContainText('Shortcuts stopped working.')
  await expect(always.getByRole('dialog')).toHaveCount(0)
  await expect(heading(always, 'Waiting on you')).toBeVisible()
  await always.getByRole('main').focus()
  await keys(always, 'g', 'i')
  await expect(heading(always, 'Inbox')).toBeVisible()
  // "Try again" brings it back, closed. Opened, it breaks again and says so again.
  await messages(always).getByRole('button', { name: 'Try again' }).click()
  await expect(messages(always)).not.toContainText('Shortcuts stopped working.')
  await always.getByRole('main').focus()
  await keys(always, '?')
  await expect(messages(always)).toContainText('Shortcuts stopped working.')

  // A screen that stands over another: it goes, and the one below is there again.
  const over = await openWindow({ ...shell, path: '/inbox?breaks=over' })
  await expect(heading(over, 'Inbox')).toBeVisible()
  await entry(over, /^Waiting on you\b/).click()
  await over.getByRole('main').focus()
  await keys(over, 'c')
  await expect(messages(over)).toContainText('New issue stopped working.')
  await expect(heading(over, 'Waiting on you')).toBeVisible()
  expect(path(over)).toBe('/waiting')
  await expect(over.getByRole('dialog')).toHaveCount(0)
  await expect(over.getByRole('alert')).toHaveCount(0)
  // "Try again" opens it again.
  await over.evaluate(() => window.dispatchEvent(new Event('made-up-mended')))
  await messages(over).getByRole('button', { name: 'Try again' }).click()
  await expect(over.getByRole('dialog', { name: 'New issue' })).toBeVisible()
  expect(path(over)).toBe('/new')

  // The name of a screen.
  const name = await openWindow({ ...shell, path: '/issue/TST-3?breaks=name' })
  await expect(heading(name, 'TST-3')).toBeVisible()
  await expect(name).toHaveTitle('This screen')
  await expect(name.getByRole('main')).toHaveAccessibleName('This screen')
})

test('a screen stays as it is while something stands over it: its choice, what it keeps, and its place', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/team/TST/issues?view=board' })
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  const list = page.locator('[data-place=issues]')
  // Not before the list has its lines: until then there is nothing to scroll.
  await expect(page.getByRole('row').first()).toBeVisible()
  await list.evaluate((box) => {
    box.scrollTo(0, 500)
  })
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(500)
  // And not before the list has heard of it: it has drawn a line that is only in sight from there.
  await expect(page.getByRole('row', { name: /^TST-36 / })).toBeVisible()
  await page.getByRole('row', { name: /^TST-20 / }).focus()
  await keys(page, 'x')
  const marked = page.locator('output[aria-label=Marked]')
  await expect(marked).toHaveText('TST-20 is marked')
  await keys(page, 'c')
  const dialog = page.getByRole('dialog', { name: 'New issue' })
  await expect(dialog).toBeVisible()
  expect(path(page)).toBe('/new')
  // Behind it everything is as it was.
  await expect(page.locator('main .made-up-line')).toContainText('Shown as a board.')
  await expect(marked).toHaveText('TST-20 is marked')
  expect(await list.evaluate((box) => box.scrollTop)).toBe(500)
  // What is typed in it are letters, and no key of the list below.
  await dialog.getByRole('textbox', { name: 'Title' }).pressSequentially('x')
  // If the list below moves meanwhile, that is noted for its own place in the history.
  await list.evaluate((box) => {
    box.scrollTo(0, 540)
  })
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(540)
  await keys(page, 'Escape')
  await expect(dialog).toHaveCount(0)
  expect(path(page)).toBe('/team/TST/issues?view=board')
  await expect(page.getByText('Shown as a board.')).toBeVisible()
  await expect(marked).toHaveText('TST-20 is marked')
  expect(await list.evaluate((box) => box.scrollTop)).toBe(540)
  // The focus is back on the line that it was on, and the list is where it was.
  await expect.poll(() => focused(page)).toBe('TST-20')
  // And all of it is still kept for the way back.
  await keys(page, 'Enter')
  await expect(heading(page, 'TST-20')).toBeVisible()
  await page.goBack()
  await expect(marked).toHaveText('TST-20 is marked')
  await expect.poll(() => list.evaluate((box) => box.scrollTop)).toBe(540)
  await expect.poll(() => focused(page)).toBe('TST-20')
})

test('a link to a page elsewhere is opened outside of the window, and a no is said once', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox', mayComplain: true })
  const link = page.getByRole('link', { name: 'A page elsewhere' })
  const [request] = await Promise.all([
    page.waitForRequest((asked) => asked.url().endsWith('/v1/call') && (asked.postData() ?? '').includes('open_link')),
    link.click(),
  ])
  expect((request.postDataJSON() as { op: unknown }).op).toEqual({ window: { open_link: { url: 'https://example.com/a-page' } } })
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
  await expect(page.getByRole('region', { name: 'Messages' })).toHaveText('')

  const refusal = { stand_down: null, message: 'No browser could be opened. Try again.', detail: null, notice: null }
  await page.route('**/v1/call', async (route) => {
    if (!(route.request().postData() ?? '').includes('open_link')) return route.fallback()
    await route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(refusal) })
  })
  await link.click()
  const messages = page.getByRole('region', { name: 'Messages' })
  await expect(messages).toContainText('The link wasn’t opened.')
  await expect(messages.getByText('No browser could be opened. Try again.')).toHaveCount(1)
})

test('when Nonlinear doesn’t answer, a bar says since when, everything can be read, and it comes back by itself', async ({ nonlinear, openWindow }, testInfo) => {
  const page = await openWindow({ ...shell, path: '/waiting', mayComplain: true })
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  const bar = page.getByRole('status', { name: 'Nonlinear isn’t responding' })
  await expect(bar).toHaveCount(0)
  await nonlinear.kill()
  await expect(bar).toBeVisible()
  await expect(bar).toContainText(/Showing data as of \d{1,2}:\d\d (AM|PM)\. You can’t make changes\. Nonlinear retries automatically\./)
  // What would change something is off and says why. Going elsewhere changes nothing.
  const change = page.getByRole('button', { name: 'Change something' })
  await expect(change).toHaveAttribute('data-off')
  await expect(change).toHaveAccessibleDescription('Unavailable while Nonlinear isn’t responding')
  await expectWellMade(page)
  await picture(page, testInfo.outputPath('away.png'))
  await entry(page, 'All issues').click()
  await expect(page.getByRole('row').first()).toBeVisible()
  await expect(bar).toBeVisible()

  // The width of the sidebar can't be kept now, so it is only so in this window.
  const edge = page.getByRole('separator', { name: 'Sidebar width' })
  await edge.focus()
  await keys(page, 'ArrowRight')
  expect(await page.getByRole('navigation', { name: 'Main' }).evaluate((nav) => nav.getBoundingClientRect().width)).toBe(252)
  await expect(page.getByRole('region', { name: 'Messages' })).toHaveText('')

  await bar.getByRole('button', { name: 'Try now' }).click()
  await expect(bar).toBeVisible()
  await nonlinear.startAgain()
  await expect(bar).toHaveCount(0)
  await expect(page.getByRole('row').first()).toBeVisible()
})

test('a window whose Nonlinear was started again says itself that it is over', async ({ nonlinear, openWindow }, testInfo) => {
  const page = await openWindow({ ...shell, path: '/waiting', mayComplain: true })
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  await nonlinear.kill()
  await nonlinear.startAgain({ key: `nlw_${'b'.repeat(43)}` })
  const bar = page.getByRole('status', { name: 'This window can no longer save changes' })
  await expect(bar).toBeVisible()
  await expect(bar).toContainText('Nonlinear restarted. This window can no longer save changes.')
  await expect(bar).toContainText('Copy your unsaved work, then close this window and open a new one.')
  await expect(bar).toContainText(/Showing data as of \d{1,2}:\d\d (AM|PM)\./)
  await expect(page.getByRole('button', { name: 'Change something' })).toHaveAccessibleDescription('Open a new window to make changes')
  // What is there can still be read, and the sidebar leads to it.
  await entry(page, 'All issues').click()
  await expect(page.getByRole('row').first()).toBeVisible()
  await expectWellMade(page)
  await picture(page, testInfo.outputPath('over.png'))
})

test('a copy says which kind it is, and the everyday one says nothing', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/waiting' })
  const bar = (of: Page) => of.getByRole('status', { name: 'About this copy' })
  // What the server of these tests says of itself.
  await expect(bar(page)).toHaveText('Test copy Nothing in here is real. Try anything you like.')

  const backup = await openWindow({ ...shell, path: '/waiting?copy=backup', size: 'least', font: 'lexend' })
  await expect(bar(backup)).toHaveText('Backup from today, 1:10 PM You can view everything in this backup. It’s read-only.Restore this backup…Close')
  await expectWellMade(backup)
  // Nothing can be made in it, so nothing offers to: no "New issue", and no key for it.
  await expect(entry(page, 'New issue')).toBeVisible()
  await expect(entry(backup, 'New issue')).toHaveCount(0)
  await expect(entry(backup, 'Inbox')).toBeVisible()
  await backup.getByRole('main').focus()
  await keys(backup, 'c')
  await keys(backup, 'g', 'i')
  await expect(heading(backup, 'Inbox')).toBeVisible()
  await expect(backup.getByRole('dialog')).toHaveCount(0)
  const practice = await openWindow({ ...shell, path: '/waiting?copy=practice', size: 'least', font: 'lexend' })
  await expect(bar(practice)).toHaveText('Practice Filled with Test from Linear, today, 1:10 PM · Changes here won’t affect your real board.Discard copy…Close')
  await expectWellMade(practice)
  const everyday = await openWindow({ ...shell, path: '/waiting?copy=everyday' })
  await expect(heading(everyday, 'Waiting on you')).toBeVisible()
  await expect(bar(everyday)).toHaveCount(0)
})

// ---- Pictures, to look at the window by eye ----
// SHOTS=/a/folder npx playwright test tests/shell.spec.ts -g "pictures of"

const shots = process.env['SHOTS']
for (const colorScheme of ['light', 'dark'] as const) {
  for (const size of ['usual', 'least'] as const) {
    test(`pictures of the window: ${colorScheme}, ${size}`, async ({ nonlinear, openWindow }) => {
      test.skip(shots === undefined, 'Only when SHOTS names a folder to put them in.')
      test.setTimeout(180_000)
      const look = { ...shell, theme: 'fleece', colorScheme, size, mayComplain: true } as const
      const file = (what: string) => join(shots ?? '', `${what}-${colorScheme}-${size === 'usual' ? '1440x900' : '960x640'}.png`)
      for (const [what, address, title] of [
        ['bar-test-copy', '/waiting', 'Waiting on you'],
        ['bar-none', '/team/TST/issues?copy=everyday', 'All issues of Test'],
        ['bar-backup', '/crew/accounts?copy=backup', 'AI accounts'],
        ['bar-practice', '/team/TST/issues?copy=practice', 'All issues of Test'],
        ['nothing-at-this-address', '/mine?copy=everyday', 'Nothing here'],
      ] as const) {
        const page = await openWindow({ ...look, path: address })
        await expect(heading(page, title)).toBeVisible()
        if (address.startsWith('/team')) await expect(page.getByRole('row').first()).toBeVisible()
        await picture(page, file(what))
        await page.context().close()
      }
      // A team on its first day, and one whose name and project are longer than the sidebar.
      const long = 'A team with a name that is much longer than any sidebar can be'
      await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
      await nonlinear.call({ owner: { add_team: { prefix: 'LONG', name: long } } })
      for (const name of [`${long}, one`, 'Short']) {
        await nonlinear.call({ owner: { add_project: { team: 'LONG', name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
      }
      for (const [what, address] of [['first-day-of-a-team', '/team/WEB/issues'], ['long-names', '/team/LONG/issues'], ['alone', '/welcome']] as const) {
        const other = await openWindow({ ...look, path: `${address}?copy=everyday` })
        await expect(other.getByRole('heading', { level: 1 })).toBeVisible()
        await picture(other, file(what))
        await other.context().close()
      }
      const page = await openWindow({ ...look, path: '/team/TST/issues' })
      await page.getByRole('button', { name: 'Test, go to another team' }).click()
      await expect(page.getByRole('menu')).toBeVisible()
      // It fades in.
      await page.evaluate(() => Promise.all(document.getAnimations().map((one) => one.finished)))
      await picture(page, file('team-menu'))
      await keys(page, 'Escape')
      await entry(page, /^Waiting on you\b/).click()
      await page.getByRole('button', { name: 'Break this screen' }).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await picture(page, file('a-screen-that-broke'))
      await page.getByRole('button', { name: 'Try again' }).click()
      await keys(page, 'Tab')
      await page.getByRole('button', { name: 'Skip to the screen' }).focus()
      await picture(page, file('skip-to-the-screen'))
      await entry(page, 'All issues').click()
      await expect(page.getByRole('row').first()).toBeVisible()
      await nonlinear.kill()
      await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
      await picture(page, file('bar-nonlinear-doesnt-answer'))
      await nonlinear.startAgain({ key: `nlw_${'c'.repeat(43)}` })
      await expect(page.getByRole('status', { name: 'This window can no longer save changes' })).toBeVisible()
      await picture(page, file('bar-this-window-is-over'))
    })
  }
}
