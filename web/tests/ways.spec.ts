import { expect, test, type Page } from '@playwright/test'
import type { Edit } from '../src/wire/Edit.ts'
import { openGallery } from './gallery.ts'

// Every way to come to a line, times every kind of change that an agent can make to the lists
// a moment before. Somebody has looked at a line, goes on from there, and types "s",
// "canceled", Enter without looking again. On the line that they meant, that cancels the
// issue. Each try looks at one thing: did those keys reach another issue than the one they
// reach when no agent does anything. Reached means changed, opened, or asked about.
//
// The clock of the page runs as the real one does, so an agent's change and a key race as they
// do for somebody at the keyboard. It is the page's own only so that the time in which
// somebody looked at a line before all of this doesn't have to be waited for.
//
// A try in which the Mac is so slow that the keys come a pause apart says nothing: after a
// pause a key is for what shows. It is made again, and never fails the test.

// `window.gallery` is what the gallery page of the issues keeps for the tests, see issues.spec.ts.

/** In milliseconds. Longer than the pause: whoever had the focus on a line for so long has seen it. */
const SEEN = 450
/** Well below the pause, so that a try that counts is one where no key came after a pause. */
const SOON = 250
/** Between the key that leads to a line and the first letter, and between the letters. */
const [FIRST, NEXT] = [40, 25]

test.use({ viewport: { width: 1280, height: 1000 } })

type Layout = 'board' | 'list'
/** The lists as they show, each from the top down: the columns of a board, or the one list. */
type Lists = readonly (readonly string[])[]

const row = (page: Page, id: string | undefined) => page.locator(`[data-issue="${id ?? ''}"]`)
const chooses = async (page: Page, id: string | undefined) => {
  await row(page, id).focus()
  await page.keyboard.press('x')
}
const twoChosen = async (page: Page, [list = []]: Lists) => {
  await chooses(page, list[0])
  await chooses(page, list[1])
  await expect(page.getByRole('toolbar')).toBeVisible()
}

interface Way {
  name: string
  only?: Layout
  /** Brings the focus to where the way begins. */
  begin: (page: Page, lists: Lists, layout: Layout) => Promise<void>
  /** The key that leads to a line. Without one it is an agent who makes the focus move. */
  key?: string
  agent?: (lists: Lists) => Edit
  /** The line that the keys are for, if that isn't where the key leads. */
  meant?: (lists: Lists) => string | undefined
  /** The line that an agent's change is about, if that isn't the one that was meant. */
  about?: (lists: Lists) => string | undefined
}

const from = (list: number, line: number) => (page: Page, lists: Lists) => row(page, lists[list]?.at(line)).focus()
const second = ([list = []]: Lists) => list[1]
const edit = (issue: string | undefined, changes: Record<string, unknown>): Edit =>
  ({ what: { issue: issue ?? '' }, changes: Object.entries(changes).map(([field, to]) => ({ field, from: null, to })) }) as Edit
const finished = (issue: string | undefined) => edit(issue, { status: 7, claim: null })

const ways: readonly Way[] = [
  { name: 'the arrow down', begin: from(0, 1), key: 'ArrowDown' },
  { name: 'the arrow up', begin: from(0, 3), key: 'ArrowUp' },
  // If the last line has just gone, the arrow leads nowhere, and the line before it keeps the focus.
  { name: 'the arrow down to the last line', begin: from(0, -2), key: 'ArrowDown' },
  // To the card at the same height. From the third one down, so that cards above it can get taller.
  { name: 'the arrow to the right', only: 'board', begin: from(0, 2), key: 'ArrowRight' },
  { name: 'the arrow to the left', only: 'board', begin: from(1, 2), key: 'ArrowLeft' },
  { name: 'Home', begin: from(0, 3), key: 'Home' },
  { name: 'End', begin: from(0, 1), key: 'End' },
  { name: 'the page key down', begin: from(0, 0), key: 'PageDown' },
  { name: 'the page key up', begin: from(0, -1), key: 'PageUp' },
  { name: 'Tab into the lists', begin: (page) => page.getByRole('button', { name: 'Display', exact: true }).focus(), key: 'Tab' },
  {
    name: 'Shift and Tab back into the lists',
    // Tab leaves the list: for the next column of a board, or for nothing at all.
    begin: async (page, lists) => {
      await from(0, 1)(page, lists)
      await page.keyboard.press('Tab')
    },
    key: 'Shift+Tab',
  },
  {
    name: 'Esc from the search',
    begin: async (page, lists) => {
      await from(0, 1)(page, lists)
      await page.keyboard.press('Meta+f')
      await expect(page.getByRole('searchbox', { name: 'Search in this view' })).toBeFocused()
    },
    key: 'Escape',
  },
  {
    name: 'Esc from the bar for several',
    begin: async (page, lists) => {
      await twoChosen(page, lists)
      await page.getByRole('button', { name: 'Trash', exact: true }).focus()
    },
    key: 'Escape',
  },
  {
    name: '“Select none” in the bar for several',
    begin: async (page, lists) => {
      await twoChosen(page, lists)
      await page.getByRole('button', { name: /^Select none/ }).focus()
    },
    key: 'Enter',
  },
  {
    name: 'a menu that somebody closes',
    begin: async (page, lists) => {
      await from(0, 1)(page, lists)
      await page.keyboard.press('s')
      await expect(page.getByRole('menu', { name: `Status of ${second(lists) ?? ''}` })).toBeVisible()
      // The field to search in has the focus then.
      await expect.poll(() => page.evaluate(() => document.activeElement?.closest('.pop') !== null)).toBe(true)
    },
    key: 'Escape',
  },
  { name: 'a card that an agent moves to another column or group', begin: from(0, 1), agent: (lists) => edit(second(lists), { status: 5 }), meant: second },
  {
    name: 'the neighbor of a line that an agent finishes',
    begin: from(0, 1),
    agent: (lists) => finished(second(lists)),
    // The keys were for the line that went. So they may reach nothing at all.
    meant: second,
    about: ([list = []]) => list[2],
  },
]

const kinds = ['the line itself goes', 'the one above it goes', 'the one below it goes', 'one comes above it', 'those above it get taller'] as const

/** What an agent does for this kind of change, about this line. `null`: there is no such line. */
async function changeOf(page: Page, kind: (typeof kinds)[number], about: string, lists: Lists, taken: readonly (string | null | undefined)[]): Promise<Edit[] | null> {
  const list = lists.find((one) => one.includes(about)) ?? []
  const at = list.indexOf(about)
  const [above, below] = [list[at - 1], list[at + 1]]
  if (kind === 'the line itself goes') return [finished(about)]
  if (kind === 'the one above it goes') return above === undefined ? null : [finished(above)]
  if (kind === 'the one below it goes') return below === undefined ? null : [finished(below)]
  if (kind === 'those above it get taller') {
    const taller = at > 0 ? list.slice(0, at) : [about]
    const title = 'A long title that takes three lines on a card because it goes on and on and on for quite a while longer than the others'
    return taller.map((id) => edit(id, { title, flags: ['stuck', 'waiting_on_you', 'flagged'] }))
  }
  const rows = await page.evaluate(() => window.gallery.rows.map(({ id, status, order }) => ({ id, status, order })))
  const [its, over] = [rows.find(({ id }) => id === about), rows.find(({ id }) => id === above)]
  // One that has nothing to do with any of this, from as far away as there is one.
  const other = lists.flat().reverse().find((id) => ![about, above, below, ...taken].includes(id) && rows.find((one) => one.id === id)?.status !== its?.status)
  if (!its || other === undefined) return null
  return [edit(other, { status: its.status, order: over?.status === its.status ? (over.order + its.order) / 2 : its.order - 0.5 })]
}

const shown = (page: Page): Promise<string[][]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('[role=grid]')].map((grid) =>
      [...grid.querySelectorAll<HTMLElement>('[data-issue]')]
        .sort((one, other) => one.getBoundingClientRect().top - other.getBoundingClientRect().top)
        .map((one) => one.dataset['issue'] ?? ''),
    ),
  )
const focused = (page: Page) => page.evaluate(() => document.activeElement?.closest<HTMLElement>('[data-issue]')?.dataset['issue'] ?? null)

/** One try. `kind` is what an agent changes `wait` milliseconds before the first key. Without
    one, no agent does anything but what the way itself is, and it says where the way leads. */
async function tries(page: Page, layout: Layout, way: Way, kind: (typeof kinds)[number] | null, wait: number, meant?: string) {
  // In a list, what is finished goes out of sight like this, as it does on a board.
  await openGallery(page, { only: 'issues', layout, ...(layout === 'list' && { finished: 'none' }) })
  await expect(page.locator('[data-issue]').first()).toBeVisible()
  const lists = await shown(page)
  await way.begin(page, lists, layout)
  const began = await focused(page)
  // Somebody looks at where they are, for longer than a pause.
  await page.clock.fastForward(SEEN)
  const about = way.about?.(lists) ?? meant ?? ''
  const change = kind === null ? [] : await changeOf(page, kind, about, lists, [began, meant])
  if (change === null) return null
  const agents = [...(way.agent ? [way.agent(lists)] : []), ...change]
  // In one go, so that only these few milliseconds lie between the agent's change and the key.
  await page.evaluate(async ([edits, wait]) => {
    const times: number[] = []
    Object.assign(window, { times })
    window.addEventListener('keydown', () => times.push(performance.now()), true)
    if (edits.length === 0) return
    // All of it in one step, as it comes from the server.
    window.dispatchEvent(new CustomEvent('gallery-edit', { detail: edits }))
    times.push(performance.now())
    await new Promise((done) => setTimeout(done, wait))
  }, [agents as unknown[], wait] as const)
  if (way.key !== undefined) await page.keyboard.press(way.key)
  // Where the way leads, however long the focus takes to get there. With an agent, somebody
  // who types on doesn't wait for that.
  if (kind === null) await expect.poll(() => focused(page)).not.toBeNull()
  else await page.waitForTimeout(FIRST)
  const came = await focused(page)
  await page.keyboard.type('scanceled', { delay: NEXT })
  await page.keyboard.press('Enter')
  // Nothing to wait for: it is about what does not happen.
  await page.waitForTimeout(120)
  const times = await page.evaluate(() => (window as unknown as { times: number[] }).times)
  const apart = times.slice(1).map((time, i) => time - (times[i] ?? time))
  const reached = await page.evaluate(() => {
    const ids = new Set<string>()
    for (const edits of window.gallery.sent) for (const { what } of edits) ids.add('issue' in what ? what.issue : '?')
    for (const id of [...window.gallery.opened, ...window.gallery.trashed.flat()]) ids.add(id)
    // A menu or a question that is open now is for an issue too, and names it.
    for (const open of document.querySelectorAll('[role=menu], [role=dialog], [role=alertdialog]')) {
      for (const [id] of `${open.getAttribute('aria-label') ?? ''} ${open.textContent}`.matchAll(/TST-\d+/g)) ids.add(id)
    }
    return [...ids]
  })
  return { lists, came, reached, counts: Math.max(0, ...apart) < SOON }
}

for (const layout of ['board', 'list'] as const) {
  for (const way of ways) {
    if (way.only !== undefined && way.only !== layout) continue
    test(`on a ${layout}, ${way.name}: what is typed without looking reaches no other issue, whatever an agent changed a moment before`, async ({ page }) => {
      await page.clock.install()
      // First with no agent but the one that the way itself may be: where it leads, and that
      // the keys work there at once.
      const alone = await tries(page, layout, way, null, 100)
      const meant = way.meant?.(alone?.lists ?? []) ?? alone?.came ?? ''
      expect(meant, 'the line that the way leads to').toMatch(/^TST-/)
      expect(alone?.reached, 'with no agent, the keys are for that line, at once').toEqual(way.about ? [] : [meant])

      for (const kind of kinds) {
        for (const wait of [5, 100]) {
          const what = `${kind}, ${String(wait)} ms before`
          let said: 'nothing' | 'something' | 'no such line' = 'nothing'
          for (let again = 0; again < 4 && said === 'nothing'; again++) {
            const tried = await tries(page, layout, way, kind, wait, meant)
            if (tried === null) said = 'no such line'
            else if (tried.counts) {
              said = 'something'
              expect.soft(tried.reached.filter((id) => id !== meant), `${what}: the keys were for ${meant}, and the focus came to ${tried.came ?? 'no line'}`).toEqual([])
            }
          }
          if (said === 'nothing') test.info().annotations.push({ type: 'says nothing', description: `${what}: the keys came too slowly four times` })
          if (said === 'no such line') test.info().annotations.push({ type: 'no such line', description: what })
        }
      }
    })
  }
}
