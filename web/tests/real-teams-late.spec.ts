import type { Page } from '@playwright/test'
import { expect, test, type Asks, type Nonlinear } from './nonlinear.ts'
import { breaks, button, file, heading, hold, pathOf } from './real-parts.ts'
import { selectAll, toEndOfLine } from './keys.ts'

// Teams, projects, the shared brain and "Waiting on you", when things don't come in the order in
// which somebody expects them: a yes that is late, a window that was closed and opened again, a
// page that was loaded anew, two windows at once, and a server that is away for a moment.

const basics = (nonlinear: Nonlinear) => nonlinear.call({ window: 'basics' })
const drafts = async (nonlinear: Nonlinear) => JSON.stringify(await nonlinear.call({ window: 'drafts' }))
const field = (page: Page, name: string | RegExp) => page.getByRole('textbox', { name })
const inMenu = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name })
const dialog = (page: Page, name?: string | RegExp) => page.getByRole('dialog', name === undefined ? {} : { name })
const line = (page: Page, name: string) => page.locator('.team-line').filter({ has: page.getByText(name, { exact: true }) }).first()
const lost = (page: Page) => page.getByRole('region', { name: 'You were writing' })
/** The pointer goes somewhere else: what has just come up under one that rests takes no press. */
const away = (page: Page) => page.mouse.move(3, 3)
/** Nothing in the window says that something isn't saved. */
const allIsSaved = async (page: Page) => {
  await expect(page.getByText(/isn’t saved|aren’t saved/)).toHaveCount(0)
}

const label = (nonlinear: Nonlinear, name: string, group: string | null = null) =>
  nonlinear.call({ owner: { add_label_to_team: { team: 'TST', group, name, color: null } } })
const project = (nonlinear: Nonlinear, name: string) =>
  nonlinear.call({ owner: { add_project: { team: 'TST', name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
const projects = async (nonlinear: Nonlinear) => (await basics(nonlinear)).projects.map(({ name }) => name)
const labels = async (nonlinear: Nonlinear) => (await basics(nonlinear)).labels.map(({ name }) => name)
const statuses = async (nonlinear: Nonlinear) => (await basics(nonlinear)).teams[0]?.statuses.map(({ name }) => name) ?? []

/** The calls that have these words, by the number of their request. */
function calls(page: Page, words: string) {
  const all: string[] = []
  page.on('request', (request) => {
    const said = request.url().endsWith('/v1/call') ? (request.postData() ?? '') : ''
    if (said.includes(words)) all.push((JSON.parse(said) as { request_id: string }).request_id)
  })
  return all
}
/** Until the server has these words as a draft. */
const isKept = (nonlinear: Nonlinear, words: string) => expect.poll(() => drafts(nonlinear)).toContain(words)

const page = { statuses: '/team/TST/settings/statuses', labels: '/team/TST/settings/labels' }
const asReview = (of: Page) => of.locator('.choice-line').filter({ hasText: 'In review' }).click()
const intoTrash = async (of: Page, name: string) => {
  await button(of, `More about ${name}`).click()
  await inMenu(of, 'Put it in the trash…').click()
  await expect(dialog(of, `Put ${name} in the trash?`)).toContainText('You can put it back')
  await away(of)
}
const putIt = (of: Page) => dialog(of).getByRole('button', { name: 'Put it in the trash' }).click()

test.describe('a yes closes only its own window', () => {
  test('a second status is being written when the yes for the first one comes', async ({ openWindow }) => {
    const of = await openWindow({ path: page.statuses })
    const held = await hold(of, 'add_status', { reach: true })
    await button(of, 'Add a status').click()
    await field(of, 'Name').fill('First')
    await asReview(of)
    await field(of, 'Name').press('Enter')
    await held.isHeld()
    await of.keyboard.press('Escape')
    await expect(dialog(of)).toHaveCount(0)
    await away(of)
    await button(of, /: add a status$/).click()
    await field(of, 'Name').press(selectAll)
    await of.keyboard.type('Wait for ')
    held.go('on')
    await expect(line(of, 'First')).toHaveCount(1)
    await of.keyboard.type('the paint')
    await expect(field(of, 'Name')).toHaveValue('Wait for the paint')
  })

  test('a second label is being written when the yes for the first one comes, also in the same window', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: page.labels })
    const held = await hold(of, 'add_label_to_team', { reach: true })
    await button(of, 'Add a label').click()
    await field(of, 'Name').fill('First')
    await of.keyboard.press('Enter')
    await held.isHeld()
    // Without closing it: whoever writes on goes on with what is left.
    await field(of, 'Name').press(selectAll)
    await of.keyboard.type('Sec')
    held.go('on')
    await expect(line(of, 'First')).toHaveCount(1)
    await of.keyboard.type('ond')
    await expect(field(of, 'Name')).toHaveValue('Second')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await labels(nonlinear)).toEqual(expect.arrayContaining(['First', 'Second']))
  })

  test('the question about one label stays when another one is in the trash, and so does the one about joining', async ({ nonlinear, openWindow }) => {
    for (const name of ['Dyed', 'Felted', 'Spun', 'Woven']) await label(nonlinear, name)
    const of = await openWindow({ path: page.labels, mayComplain: true })
    const held = await hold(of, '"trash":[', { reach: true })
    await intoTrash(of, 'Dyed')
    await putIt(of)
    await held.isHeld()
    // The answer is held, and the page hears of the change all the same. Then the question is gone by itself, and
    // an Esc would leave the settings.
    await dialog(of).press('Escape', { timeout: 1_000 }).catch(() => undefined)
    await expect(dialog(of)).toHaveCount(0)
    await intoTrash(of, 'Felted')
    held.go('on')
    await expect(line(of, 'Dyed')).toHaveCount(0)
    await expect(of.locator('.toast').filter({ hasText: 'Dyed is in the trash.' })).toBeVisible()
    await expect(dialog(of, 'Put Felted in the trash?')).toBeVisible()
    await of.keyboard.press('Escape')

    const join = await hold(of, 'join_labels', { reach: true })
    const ask = async (name: string) => {
      await away(of)
      await button(of, `More about ${name}`).click()
      await inMenu(of, 'Join it with another label…').click()
      await expect(dialog(of, `Join ${name} with another label`)).toBeVisible()
      await away(of)
    }
    await ask('Spun')
    await of.locator('.choice-line').filter({ hasText: 'Felted' }).click()
    await button(of, 'Join them').click()
    await join.isHeld()
    await of.keyboard.press('Escape')
    await ask('Woven')
    join.go('on')
    await expect(of.locator('.toast').filter({ hasText: 'Spun is joined with Felted.' })).toBeVisible()
    await expect(dialog(of, 'Join Woven with another label')).toBeVisible()
  })

  test('whoever is somewhere else when the trash says yes stays there', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const of = await openWindow({ path: `/project/${String(id)}/settings`, mayComplain: true })
    const held = await hold(of, '"trash":[', { reach: true })
    await button(of, 'Put this project in the trash…').click()
    await expect(dialog(of)).toContainText('Nobody is working on it now')
    await away(of)
    await putIt(of)
    await held.isHeld()
    await of.keyboard.press('Escape')
    await of.getByRole('link', { name: 'My issues' }).click()
    await expect(heading(of, 'My issues')).toBeVisible()
    held.go('on')
    await expect(of.locator('.toast').filter({ hasText: 'Look and feel is in the trash.' })).toBeVisible()
    expect(pathOf(of)).toBe('/mine')
  })
})

test.describe('what was sent once isn’t sent again', () => {
  for (const [what, path, open, words, has] of [
    ['a status', page.statuses, 'Add a status', 'add_status', statuses],
    ['a label', page.labels, 'Add a label', 'add_label_to_team', labels],
    ['a group', page.labels, 'Add a group', 'add_label_to_team', labels],
  ] as const) {
    test(`${what}: closed while it is on its way, opened again, and Enter once more`, async ({ nonlinear, openWindow }) => {
      const of = await openWindow({ path, mayComplain: true })
      const sent = calls(of, words)
      // A group that is there already is no new one any more, also before the yes is here.
      const held = await hold(of, words, { reach: what !== 'a group' })
      await button(of, open).click()
      if (what === 'a group') await field(of, 'Name of the group').fill('Size')
      const name = field(of, what === 'a group' ? 'Its first label' : 'Name')
      await name.fill('Trying')
      if (what === 'a status') await asReview(of)
      await name.press('Enter')
      await held.isHeld()
      await of.keyboard.press('Escape')
      await expect(dialog(of)).toHaveCount(0)
      await away(of)
      await button(of, new RegExp(`: ${open.toLowerCase()}$`)).click()
      await expect(name).toHaveValue('Trying')
      await name.press('Enter')
      await expect(dialog(of).getByRole('button', { name: 'Close' })).toBeVisible()
      held.go('on')
      await expect.poll(() => has(nonlinear)).toContain('Trying')
      await expect(name).toHaveValue('')
      await allIsSaved(of)
      expect(sent).toHaveLength(1)
    })
  }

  test('a team: closed while it is on its way, opened again, and Enter once more', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/mine', mayComplain: true })
    const add = async () => {
      await away(of)
      await button(of, /, go to another team$/).click()
      await inMenu(of, 'Add a team').click()
    }
    const sent = calls(of, 'add_team')
    const held = await hold(of, 'add_team', { reach: true })
    await add()
    await field(of, 'What is it called?').fill('Garden')
    await of.keyboard.press('Enter')
    await held.isHeld()
    await of.keyboard.press('Escape')
    await add()
    await field(of, 'What is it called?').press('Enter')
    await expect(dialog(of).getByRole('button', { name: 'Close' })).toBeVisible()
    held.go('on')
    await expect.poll(async () => (await basics(nonlinear)).teams.length).toBe(2)
    await expect(field(of, 'What is it called?')).toHaveValue('')
    await allIsSaved(of)
    expect(sent).toHaveLength(1)
  })

  test('a project: the page is loaded anew while it is on its way, and it is still one', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    const sent = calls(of, 'add_project')
    const held = await hold(of, 'add_project', { reach: true })
    await field(of, 'Name').fill('Night shift')
    await isKept(nonlinear, 'Night shift')
    await of.keyboard.press('Enter')
    await held.isHeld()
    await expect.poll(() => projects(nonlinear)).toEqual(['Night shift'])
    await of.reload()
    await expect(field(of, 'Name')).toHaveValue('Night shift')
    await field(of, 'Name').press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await projects(nonlinear)).toEqual(['Night shift'])
    expect(sent.length).toBeGreaterThan(1)
    expect(new Set(sent).size).toBe(1)
    await expect.poll(() => drafts(nonlinear)).not.toContain('Night shift')
    await allIsSaved(of)

    // The next one of that name is another one: this one is there, and somebody saw it.
    await of.getByRole('link', { name: 'Add a project' }).click()
    await field(of, 'Name').fill('Night shift')
    await of.keyboard.press('Enter')
    await expect.poll(() => projects(nonlinear)).toHaveLength(2)
  })

  test('a project: the server broke after it made it, the window was closed and opened again, and it is still one', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    await breaks(of, 'add_project')
    await field(of, 'Name').fill('Night shift')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toContainText('It broke.')
    await expect.poll(() => projects(nonlinear)).toEqual(['Night shift'])
    await of.keyboard.press('Escape')
    await expect(dialog(of)).toHaveCount(0)
    await away(of)
    await of.getByRole('link', { name: 'Add a project' }).click()
    await field(of, 'Name').press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await projects(nonlinear)).toEqual(['Night shift'])
    await allIsSaved(of)
  })

  test('a project that was made and is in the trash by now is made anew, and not only said to be', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    const sent = calls(of, 'add_project')
    const intoTheTrash = async () => {
      await expect.poll(() => projects(nonlinear)).toEqual(['Night shift'])
      const [made] = (await basics(nonlinear)).projects
      const its = of.locator('nav a', { hasText: 'Night shift' })
      await expect(its).toHaveCount(1)
      await nonlinear.call({ owner: { trash: [{ kind: 'project', id: String(made?.id) }] } })
      expect(await projects(nonlinear)).toEqual([])
      // With the last project another link "Add a project" comes in the sidebar, and a press on the one
      // before it would be lost.
      await expect(its).toHaveCount(0)
      return made?.id
    }
    // The server broke after it made it, and the same words go out once more: from this very window,
    // and from one that was closed and opened again.
    for (const isClosed of [false, true]) {
      await breaks(of, 'add_project')
      await field(of, 'Name').fill('Night shift')
      await field(of, 'What it is for').fill('In the morning I see what they did.')
      await field(of, 'Name').press('Enter')
      await expect(dialog(of)).toContainText('It broke.')
      const first = await intoTheTrash()
      if (isClosed) {
        await of.keyboard.press('Escape')
        await expect(dialog(of)).toHaveCount(0)
        await away(of)
        await of.getByRole('link', { name: 'Add a project' }).click()
      }
      const before = sent.length
      await field(of, 'Name').press('Enter')
      await expect(dialog(of)).toHaveCount(0)
      const [again] = (await basics(nonlinear)).projects
      expect(again).toMatchObject({ name: 'Night shift', goal: 'In the morning I see what they did.' })
      expect(again?.id).not.toBe(first)
      expect(sent.length).toBe(before + 2)
      await expect.poll(() => drafts(nonlinear)).not.toContain('Night shift')
      await allIsSaved(of)
      await intoTheTrash()
      await away(of)
      if (!isClosed) await of.getByRole('link', { name: 'Add a project' }).click()
    }
  })

  test('a project that goes into the trash before the yes for it is here stays there', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    const sent = calls(of, 'add_project')
    // Once the window is closed by then, and once it still stands there.
    for (const isClosed of [true, false]) {
      const held = await hold(of, 'add_project', { reach: true })
      const before = sent.length
      await field(of, 'Name').fill('Night shift')
      await isKept(nonlinear, 'Night shift')
      await of.keyboard.press('Enter')
      await held.isHeld()
      if (isClosed) {
        await of.keyboard.press('Escape')
        await expect(dialog(of)).toHaveCount(0)
      }
      await expect(of.locator('.side').getByText('Night shift')).toHaveCount(1)
      await nonlinear.call({ owner: { trash: [{ kind: 'project', id: String((await basics(nonlinear)).projects[0]?.id) }] } })
      await expect(of.locator('.side').getByText('Night shift')).toHaveCount(0)
      const looked = of.waitForResponse((response) => (response.request().postData() ?? '').includes('"window":"basics"'))
      held.go('on')
      await looked
      if (isClosed) {
        await away(of)
        await of.getByRole('link', { name: 'Add a project' }).click()
      } else await expect(dialog(of)).toContainText('Night shift is in the trash. What you wrote is still here.')
      await expect(field(of, 'Name')).toHaveValue('Night shift')
      await expect(button(of, 'Add Night shift')).toBeEnabled()
      expect(await projects(nonlinear)).toEqual([])
      expect(sent).toHaveLength(before + 1)
      await allIsSaved(of)
    }
    // Whoever wants another one of the same words gets it, under a new number.
    await field(of, 'Name').press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await projects(nonlinear)).toEqual(['Night shift'])
    expect(new Set(sent).size).toBe(3)
  })

  test('a project: a letter that was written and taken away again makes no second one', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    await breaks(of, 'add_project')
    await field(of, 'Name').fill('Night shift')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toContainText('It broke.')
    await expect.poll(() => projects(nonlinear)).toEqual(['Night shift'])
    await of.keyboard.type('s')
    await expect(field(of, 'Name')).toHaveValue('Night shifts')
    await of.keyboard.press('Backspace')
    await expect(field(of, 'Name')).toHaveValue('Night shift')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await projects(nonlinear)).toEqual(['Night shift'])
    await allIsSaved(of)
  })

  test('a project: if nobody can say whether it is there, the window says so, and the next Enter finds out', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    const held = await hold(of, 'add_project', { reach: true })
    await field(of, 'Name').fill('Night shift')
    await of.keyboard.press('Enter')
    await held.isHeld()
    let isBroken = true
    await of.route('**/v1/call', async (route) => {
      if (!isBroken || !(route.request().postData() ?? '').includes('"window":"basics"')) return route.fallback()
      await route.fulfill({ status: 500, json: { stand_down: null, message: 'It broke.', detail: null, notice: null } })
    })
    held.go('on')
    const says = dialog(of).getByText('Nonlinear can’t tell yet whether it was added.')
    await expect(says).toBeVisible()
    await expect(dialog(of)).toContainText('It broke. Press “Add Night shift” again to find out. It is never added twice. What you wrote is still here.')
    isBroken = false
    await expect(async () => {
      await field(of, 'Name').press('Enter')
      await expect(dialog(of)).toHaveCount(0, { timeout: 2_000 })
    }).toPass()
    expect(await projects(nonlinear)).toEqual(['Night shift'])
    await expect.poll(() => drafts(nonlinear)).not.toContain('Night shift')
    await allIsSaved(of)
  })

  test('a project: the same words once more in an emptied draft, after the first one went into the trash', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    const held = await hold(of, 'add_project', { reach: true })
    await field(of, 'Name').fill('Night shift')
    await isKept(nonlinear, 'Night shift')
    await of.keyboard.press('Enter')
    await held.isHeld()
    await expect.poll(() => projects(nonlinear)).toEqual(['Night shift'])
    await of.reload()
    await expect(field(of, 'Name')).toHaveValue('Night shift')
    await field(of, 'Name').fill('')
    await of.keyboard.press('Escape')
    await expect(dialog(of)).toHaveCount(0)
    await nonlinear.call({ owner: { trash: [{ kind: 'project', id: String((await basics(nonlinear)).projects[0]?.id) }] } })
    await away(of)
    await of.getByRole('link', { name: 'Add a project' }).click()
    await field(of, 'Name').fill('Night shift')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await projects(nonlinear)).toEqual(['Night shift'])
  })

  test('a project: other words after the page was loaded anew are another project', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/projects/new', mayComplain: true })
    const held = await hold(of, 'add_project', { reach: true })
    await field(of, 'Name').fill('Night shift')
    await isKept(nonlinear, 'Night shift')
    await of.keyboard.press('Enter')
    await held.isHeld()
    await of.reload()
    await expect(field(of, 'Name')).toHaveValue('Night shift')
    await field(of, 'Name').fill('Day shift')
    await of.keyboard.press('Enter')
    await expect.poll(async () => (await projects(nonlinear)).sort()).toEqual(['Day shift', 'Night shift'])
  })

  test('two presses on “Choose a folder…” open one window of the Mac', async ({ openWindow }) => {
    const of = await openWindow({ path: '/waiting', mayComplain: true })
    const held = await hold(of, 'pick_folder', { times: 2 })
    const choose = button(of, 'Choose a folder…')
    await choose.press('Enter')
    await held.isHeld()
    await choose.press('Enter')
    await expect(choose).toBeFocused()
    // A second one would have been on its way before this one is answered.
    await of.evaluate(() => fetch('/').then(() => undefined))
    expect(held.count()).toBe(1)
    held.go('no')
    await expect(of.locator('.toast').filter({ hasText: 'No folder was chosen.' })).toBeVisible()
  })

  test('two presses on “Sign in…” open one sign-in', async ({ openWindow }) => {
    const of = await openWindow({ path: '/mine', mayComplain: true })
    await of.route('**/v1/call', async (route) => {
      if (!(route.request().postData() ?? '').includes('{"window":"github"}')) return route.fallback()
      const response = await route.fetch()
      const said = (await response.json()) as { ok: object }
      await route.fulfill({ response, json: { ...said, ok: { gh: 'not_signed_in', repos: [] } } })
    })
    const held = await hold(of, 'sign_in', { times: 2 })
    await away(of)
    await button(of, 'Test, go to another team').click()
    await inMenu(of, 'Settings of this team').click()
    await of.getByRole('link', { name: 'GitHub' }).click()
    const signIn = button(of, 'Sign in…')
    await signIn.press('Enter')
    await held.isHeld()
    await signIn.press('Enter')
    await of.evaluate(() => fetch('/').then(() => undefined))
    expect(held.count()).toBe(1)
    held.go('no')
    await expect(of.locator('.toast').filter({ hasText: 'The sign-in wasn’t opened.' })).toBeVisible()
  })
})

test.describe('while Nonlinear is away', () => {
  test('the names of a team and of a status take every letter, say where they are, and can be saved once it is back', async ({ nonlinear, openWindow }) => {
    const general = await openWindow({ path: '/team/TST/settings', mayComplain: true })
    const list = await openWindow({ path: page.statuses, mayComplain: true })
    await field(general, 'Name').fill('Wo')
    await button(list, 'Backlog, change its name').click()
    await field(list, 'Name of Backlog').press(selectAll)
    await list.keyboard.type('Some ')
    await nonlinear.kill()
    for (const of of [general, list]) await expect(of.getByText(/doesn’t answer/).first()).toBeVisible()
    await general.keyboard.type('ol')
    await list.keyboard.type('day')
    await expect(field(general, 'Name')).toHaveValue('Wool')
    await expect(field(list, 'Name of Backlog')).toHaveValue('Some day')
    for (const of of [general, list]) await expect(of.getByRole('main').getByText('Kept only in this window until Nonlinear answers.')).toBeVisible()
    await general.keyboard.press('Tab')
    await list.keyboard.press('Tab')
    await nonlinear.startAgain()
    // Nothing goes by itself: it is a draft now, as any other that was left half written.
    for (const of of [general, list]) {
      await expect(of.getByText('This isn’t saved yet.')).toBeVisible()
      await button(of, 'Save it').click()
    }
    await expect.poll(async () => (await basics(nonlinear)).teams[0]?.name).toBe('Wool')
    await expect.poll(() => statuses(nonlinear)).toContain('Some day')
    await expect(button(list, 'Some day, change its name')).toBeVisible()
    for (const of of [general, list]) await expect(of.getByRole('main').getByText(/Kept only|isn’t saved/)).toHaveCount(0)
  })

  test('a name that was written before Nonlinear went away says that it isn’t saved too, and only once', async ({ nonlinear, openWindow }) => {
    const general = await openWindow({ path: '/team/TST/settings', mayComplain: true })
    const list = await openWindow({ path: page.statuses, mayComplain: true })
    await field(general, 'Name').fill('Wool')
    await button(list, 'Backlog, change its name').click()
    await field(list, 'Name of Backlog').fill('Some day')
    await isKept(nonlinear, 'Wool')
    await isKept(nonlinear, 'Some day')
    await nonlinear.kill()
    for (const of of [general, list]) {
      await expect(of.getByText(/doesn’t answer/).first()).toBeVisible()
      await of.keyboard.press('Tab')
      await expect(of.getByText('This isn’t saved yet.')).toBeVisible()
      await expect(button(of, 'Save it')).toHaveAccessibleDescription('Not while Nonlinear doesn’t answer')
    }
    // Whoever writes on is told by the field where the words are, and not twice.
    await field(general, 'Name').press(toEndOfLine)
    await general.keyboard.type('en')
    await general.keyboard.press('Tab')
    await expect(field(general, 'Name')).not.toBeFocused()
    await expect(general.getByRole('main').getByText('Kept only in this window until Nonlinear answers.')).toBeVisible()
    await expect(general.getByText('This isn’t saved yet.')).toBeHidden()
    await nonlinear.startAgain()
    for (const of of [general, list]) await button(of, 'Save it').click()
    await expect.poll(async () => (await basics(nonlinear)).teams[0]?.name).toBe('Woolen')
    await expect.poll(() => statuses(nonlinear)).toContain('Some day')
  })

  test('a field in a window that is over hears that it was left, and says that its words aren’t saved', async ({ nonlinear, openWindow }) => {
    const of = await openWindow({ path: '/team/TST/settings', mayComplain: true })
    await field(of, 'Name').fill('Wool')
    await isKept(nonlinear, 'Wool')
    await nonlinear.stop()
    await nonlinear.startAgain({ key: `nlw_${'b'.repeat(43)}` })
    await expect(of.getByRole('status', { name: 'This window can’t save anything any more' })).toBeVisible()
    await expect(field(of, 'Name')).toBeFocused()
    await of.keyboard.press('Tab')
    await expect(of.getByText('This isn’t saved yet.')).toBeVisible()
    await expect(field(of, 'Name')).toHaveValue('Wool')
  })

  test('a name that a new page finds half written says so, with a button that saves it',async ({ nonlinear, openWindow }) => {
    await label(nonlinear, 'Old idea')
    const general = await openWindow({ path: '/team/TST/settings', mayComplain: true })
    const list = await openWindow({ path: page.labels, mayComplain: true })
    await field(general, 'Name').fill('Wool')
    await button(list, 'Old idea, change its name').click()
    await field(list, 'Name of Old idea').fill('New idea')
    await isKept(nonlinear, 'Wool')
    await isKept(nonlinear, 'New idea')
    for (const of of [general, list]) {
      await of.reload()
      await expect(of.getByText('This isn’t saved yet.')).toBeVisible()
      await button(of, 'Save it').click()
    }
    await expect.poll(async () => (await basics(nonlinear)).teams[0]?.name).toBe('Wool')
    await expect.poll(() => labels(nonlinear)).toContain('New idea')
    // Whoever pressed it goes on from the name.
    await expect(button(list, 'New idea, change its name')).toBeFocused()
  })
})

test.describe('words whose place has gone', () => {
  test.beforeEach(async ({ nonlinear }) => {
    // A new copy begins with a notice of Nonlinear's own.
    for (const { id } of await nonlinear.call('ask_list')) await nonlinear.call({ owner: { answer: { ask: id, answer: 'You closed it.' } } })
  })
  const ask = (agent: Asks, issue: string, question: string) =>
    agent.call({ ask: { issue, question, choices: [], pick: null, reason: null, meanwhile: null } })
  const opened = (of: Page) => of.getByRole('region', { name: 'What is open' })

  test('Cancel keeps a new rule even if the project inherits the same words', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const text = 'Keep it calm.'
    await nonlinear.call({ learn: { kind: 'rule', text, project: null, source: null } })
    const brain = await openWindow({ path: `/project/${String(id)}/brain`, mayComplain: true })
    await expect(brain.locator('.brain-lines')).toContainText(text)
    await button(brain, 'Add a rule').click()
    await field(brain, 'Add a rule').fill(text)
    await button(brain, 'Cancel').click()
    await expect(button(brain, 'Go on writing: add a rule')).toBeVisible()
    await isKept(nonlinear, text)
    await brain.reload()
    await button(brain, 'Go on writing: add a rule').click()
    await expect(field(brain, 'Add a rule')).toHaveValue(text)
    // Also the one that a page sends once more when it goes.
    const held = await hold(brain, '"learn"', { times: 2 })
    await brain.keyboard.press('Meta+Enter')
    await held.isHeld()
    await brain.reload()
    held.go('no')
    await expect(brain.locator('.brain-lines')).toContainText(text)
    await expect(button(brain, 'Go on writing: add a rule')).toBeVisible()
    await isKept(nonlinear, text)
  })

  test('an answer and a rule that were saved don’t come back as unsaved after a reload', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    await ask(agent, issue, 'Blue or green?')
    const waits = await openWindow({ path: '/waiting', mayComplain: true })
    const answer = await hold(waits, '"answer":{"ask"', { reach: true })
    await opened(waits).getByRole('textbox').fill('Blue, dark.')
    await isKept(nonlinear, 'Blue, dark.')
    await waits.keyboard.press('Meta+Enter')
    await answer.isHeld()
    await expect.poll(async () => (await nonlinear.call({ view: { id: issue } })).asks[0]?.answer).toBe('Blue, dark.')
    await waits.reload()
    await expect(waits.getByText('Nothing waits for you').or(waits.getByRole('listbox', { name: 'What waits for you' }))).toBeVisible()
    await expect.poll(() => drafts(nonlinear)).not.toContain('Blue, dark.')
    await expect(lost(waits)).toHaveCount(0)

    const id = await project(nonlinear, 'Look and feel')
    const brain = await openWindow({ path: `/project/${String(id)}/brain`, mayComplain: true })
    const rule = await hold(brain, '"learn"', { reach: true })
    await button(brain, 'Add a rule').click()
    await brain.keyboard.type('Keep it calm.')
    await isKept(nonlinear, 'Keep it calm.')
    await brain.keyboard.press('Meta+Enter')
    await rule.isHeld()
    await brain.reload()
    await expect(brain.locator('.brain-lines').first()).toContainText('Keep it calm.')
    await expect(button(brain, 'Add a rule')).toBeVisible()
    await expect.poll(() => drafts(nonlinear)).not.toContain('Keep it calm.')
  })

  test('nobody hears that a question is over before the window knows it', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    const id = await ask(agent, issue, 'Blue or green?')
    await ask(agent, issue, 'How long?')
    const of = await openWindow({ path: '/waiting', mayComplain: true })
    await of.getByRole('option', { name: /Blue or green/ }).click()
    await opened(of).getByRole('textbox').fill('Blue, I thi')
    await isKept(nonlinear, 'Blue, I thi')
    await nonlinear.call({ owner: { answer: { ask: id, answer: 'Green.' } } })
    // The draft leads to its question, and that is asked of its issue.
    const held = await hold(of, `{"view":{"id":"${issue}"}}`, { times: 9 })
    await of.reload()
    await held.isHeld()
    await expect(of.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(lost(of)).toHaveCount(0)
    held.go('on')
    await expect(lost(of)).toContainText('as an answer to “Blue or green?”, which is over')
    await expect(lost(of)).toContainText('Blue, I thi')
    // It is there itself, too, with what was answered.
    await expect(of.getByRole('option', { name: /Blue or green/ })).toContainText('Green.')
  })

  test('words for an old question that come from another window wait until the window knows that question', async ({ nonlinear, openWindow }) => {
    const agent = await nonlinear.asAgent('agent-a')
    const issue = await file(nonlinear.call, 'Dye the wool')
    const id = await ask(agent, issue, 'Blue or green?')
    await nonlinear.call({ owner: { answer: { ask: id, answer: 'Green.' } } })
    const of = await openWindow({ path: '/waiting', mayComplain: true })
    await expect(of.getByText('Nothing waits for you')).toBeVisible()
    const held = await hold(of, `{"view":{"id":"${issue}"}}`, { times: 9 })
    await nonlinear.call({ window: { set_draft: { key: `draft.${issue}.answer ${String(id)}`, copied_to: null, there: null, value: { from: '', text: 'Blue, I thi' } } } })
    // It asks the issue for that question, so it has the words by now.
    await held.isHeld()
    await expect(lost(of)).toHaveCount(0)
    held.go('on')
    await expect(lost(of)).toContainText('as an answer to “Blue or green?”, which is over')
  })

  test('the name of a label or a group that has gone is still there to read, after a reload too', async ({ nonlinear, openWindow }) => {
    const wool = await label(nonlinear, 'Wool')
    const big = await label(nonlinear, 'Big', 'Size')
    const of = await openWindow({ path: page.labels, mayComplain: true })
    await button(of, 'Wool, change its name').click()
    await field(of, 'Name of Wool').fill('Soft wool')
    await isKept(nonlinear, 'Soft wool')
    await expect(lost(of)).toHaveCount(0)
    await nonlinear.call({ owner: { trash: [{ kind: 'label', id: String(wool) }] } })
    await expect(lost(of)).toContainText('Soft wool')
    await button(of, 'More about the group Size').click()
    await inMenu(of, 'Change its name…').click()
    await field(of, 'Name').fill('Width')
    await isKept(nonlinear, 'Width')
    await nonlinear.call({ edit: [{ what: { label: big }, changes: [{ field: 'group', from: 'Size', to: 'How big' }] }] })
    await of.reload()
    await expect(lost(of)).toContainText('Soft wool')
    await expect(lost(of)).toContainText('Width')
    // Whatever comes back takes its words back.
    await nonlinear.call({ edit: [{ what: { label: big }, changes: [{ field: 'group', from: 'How big', to: 'Size' }] }] })
    await expect(lost(of)).not.toContainText('Width')
    await expect(lost(of)).toContainText('Soft wool')
  })

  test('the window for the name of a group never becomes one for another group or another name', async ({ nonlinear, openWindow }) => {
    const groups = async () => Object.fromEntries((await basics(nonlinear)).labels.map(({ name, group }) => [name, group]))
    const big = await label(nonlinear, 'Big', 'Size')
    const small = await label(nonlinear, 'Small', 'Size')
    await label(nonlinear, 'Dark', 'Tone')
    const of = await openWindow({ path: page.labels, mayComplain: true })
    const rename = async (group: string) => {
      await away(of)
      await button(of, `More about the group ${group}`).click()
      await inMenu(of, /its name…$/).click()
      await expect(dialog(of, `Another name for the group ${group}`)).toBeVisible()
    }
    // The first label of the group goes to another one.
    await rename('Size')
    await field(of, 'Name').fill('How b')
    await nonlinear.call({ edit: [{ what: { label: big }, changes: [{ field: 'group', from: 'Size', to: 'Tone' }] }] })
    await expect(of.locator('.team-group', { hasText: 'Size' }).locator('xpath=following-sibling::li[1]')).toContainText('Small')
    await expect(dialog(of)).toHaveCount(0)
    await expect(button(of, 'More about the group Size')).toBeFocused()
    await of.keyboard.type('ig')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    expect(await groups()).toMatchObject({ Big: 'Tone', Small: 'Size', Dark: 'Tone' })

    // Another window gives it another name. What was begun is there to read.
    await rename('Size')
    await expect(field(of, 'Name')).toHaveValue('How b')
    await field(of, 'Name').fill('Large')
    await nonlinear.call({ edit: [{ what: { label: small }, changes: [{ field: 'group', from: 'Size', to: 'How big' }] }] })
    await expect(dialog(of)).toHaveCount(0)
    await expect(button(of, 'More about the group How big')).toBeFocused()
    await expect(lost(of)).toContainText('as another name for the group Size, which isn’t here any more')
    await expect(lost(of)).toContainText('Large')
    // It doesn’t come up again by itself once a group is called so.
    await nonlinear.call({ edit: [{ what: { label: small }, changes: [{ field: 'group', from: 'How big', to: 'Size' }] }] })
    await expect(button(of, 'More about the group Size')).toBeVisible()
    await expect(dialog(of)).toHaveCount(0)
    expect(await groups()).toMatchObject({ Small: 'Size' })
  })

  test('new words for a line of the brain that has gone are there after a reload, and those for another project’s aren’t', async ({ nonlinear, openWindow }) => {
    const [id, other] = [await project(nonlinear, 'Look and feel'), await project(nonlinear, 'Claims')]
    const rule = await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: id } })
    await nonlinear.call({ learn: { kind: 'rule', text: 'One at a time.', source: null, project: other } })
    const write = async (of: Page, words: string) => {
      await button(of, /^More about: /).click()
      await inMenu(of, 'Change its words').click()
      await field(of, 'This rule').fill(words)
      await isKept(nonlinear, words)
    }
    const elsewhere = await openWindow({ path: `/project/${String(other)}/brain` })
    await write(elsewhere, 'Never two at a time.')
    const of = await openWindow({ path: `/project/${String(id)}/brain`, mayComplain: true })
    await write(of, 'Keep it very calm.')
    await nonlinear.call({ owner: { trash: [{ kind: 'fact', id: String(rule) }] } })
    await expect(lost(of)).toContainText('Keep it very calm.')
    await of.reload()
    await expect(lost(of)).toContainText('Keep it very calm.')
    await expect(lost(of)).not.toContainText('Never two at a time.')
  })

  test('an older draft that names no project shows once its line has gone, and one whose line is elsewhere doesn’t', async ({ nonlinear, openWindow }) => {
    const [id, other] = [await project(nonlinear, 'Look and feel'), await project(nonlinear, 'Claims')]
    const learn = (text: string) => nonlinear.call({ learn: { kind: 'rule', text, source: null, project: other } })
    const older = (fact: number, text: string) => nonlinear.call({ window: { set_draft: { key: `draft.fact-${String(fact)}.text`, there: null, value: { from: '', text } } } })
    const [gone, there] = [await learn('Keep it calm.'), await learn('One at a time.')]
    await older(gone, 'Keep it very calm.')
    await older(there, 'Never two at a time.')
    await nonlinear.call({ owner: { trash: [{ kind: 'fact', id: String(gone) }] } })
    const of = await openWindow({ path: `/project/${String(id)}/brain` })
    await expect(lost(of)).toContainText('Its project is unknown')
    await expect(lost(of)).toContainText('Keep it very calm.')
    await expect(lost(of)).not.toContainText('Never two at a time.')
  })

  test('a rule that counts everywhere has its own draft in each project, and only the one that is saved goes out', async ({ nonlinear, openWindow }) => {
    const [id, other] = [await project(nonlinear, 'Look and feel'), await project(nonlinear, 'Claims')]
    const rule = await nonlinear.call({ learn: { kind: 'rule', text: 'Keep it calm.', source: null, project: null } })
    const begin = async (of: Page) => {
      await button(of, /^More about: /).click()
      await inMenu(of, 'Change its words').click()
    }
    const one = await openWindow({ path: `/project/${String(id)}/brain` })
    await begin(one)
    await field(one, 'This rule').fill('Only half')
    await isKept(nonlinear, 'Only half')
    const two = await openWindow({ path: `/project/${String(other)}/brain` })
    await begin(two)
    await expect(field(two, 'This rule')).toHaveValue('Keep it calm.')
    await field(two, 'This rule').fill('Keep it very calm.')
    await two.keyboard.press('Meta+Enter')
    await expect(two.locator('.brain-lines')).toContainText('Keep it very calm.')
    await expect.poll(async () => (await nonlinear.call({ window: { brain: { project: null, before: null, limit: 10 } } })).lines).toMatchObject([{ id: rule, text: 'Keep it very calm.' }])
    await isKept(nonlinear, 'Only half')
  })

  test('whoever writes on while a rule is being saved keeps that', async ({ nonlinear, openWindow }) => {
    const id = await project(nonlinear, 'Look and feel')
    const of = await openWindow({ path: `/project/${String(id)}/brain` })
    const held = await hold(of, '"learn"', { reach: true })
    await button(of, 'Add a rule').click()
    await of.keyboard.type('Keep it calm.')
    await of.keyboard.press('Meta+Enter')
    await held.isHeld()
    await of.keyboard.type(' And quiet.')
    held.go('on')
    await expect(of.locator('.brain-lines')).toContainText('Keep it calm.')
    await of.keyboard.type(' Always.')
    await expect(field(of, 'Add a rule')).toHaveValue('Keep it calm. And quiet. Always.')
    await isKept(nonlinear, 'And quiet. Always.')
  })
})

test('“Change it anyway” at the proof keeps what somebody chose for another type', async ({ nonlinear, openWindow }) => {
  const [one, other] = [await openWindow({ path: '/team/TST/settings/proof' }), await openWindow({ path: '/team/TST/settings/proof', mayComplain: true })]
  const rules = async () => (await basics(nonlinear)).teams[0]?.proof_rules
  const held = await hold(other, 'proof_rules')
  await line(other, 'Chores').getByRole('radio', { name: 'You' }).click()
  await held.isHeld()
  await line(one, 'Bugs').getByRole('radio', { name: 'Checks' }).click()
  await expect.poll(rules).toMatchObject({ bug: 'checks' })
  held.go('on')
  await other.getByRole('alertdialog').getByRole('button', { name: 'Change it anyway' }).click()
  await expect.poll(rules).toMatchObject({ bug: 'checks', chore: 'owner' })
  await expect(line(other, 'Bugs').getByRole('radio', { name: 'Checks' })).toBeChecked()
})

test.describe('whoever works by keys goes on from where they were', () => {
  test('after a group has a new name, a label is in the trash, and two are joined', async ({ nonlinear, openWindow }) => {
    for (const name of ['Dyed', 'Felted', 'Spun']) await label(nonlinear, name)
    for (const [name, group] of [['Big', 'Size'], ['Dark', 'Tone']] as const) await label(nonlinear, name, group)
    const of = await openWindow({ path: page.labels, mayComplain: true })
    await button(of, 'More about the group Size').click()
    await inMenu(of, 'Change its name…').click()
    // It goes to another place in the list by that.
    await field(of, 'Name').fill('Width')
    await of.keyboard.press('Enter')
    await expect(dialog(of)).toHaveCount(0)
    await expect(button(of, 'More about the group Width')).toBeFocused()

    await intoTrash(of, 'Dyed')
    await putIt(of)
    await expect(line(of, 'Dyed')).toHaveCount(0)
    await expect(line(of, 'Felted')).toBeFocused()

    await button(of, 'More about Felted').click()
    await inMenu(of, 'Join it with another label…').click()
    await away(of)
    await of.locator('.choice-line').filter({ hasText: 'Spun' }).click()
    await button(of, 'Join them').click()
    await expect(line(of, 'Felted')).toHaveCount(0)
    await expect(line(of, 'Spun')).toBeFocused()
  })

  test('after the last label of the last group is in the trash, and after the last one of all', async ({ nonlinear, openWindow }) => {
    for (const [name, group] of [['Big', 'Size'], ['Dark', 'Tone']] as const) await label(nonlinear, name, group)
    const of = await openWindow({ path: page.labels, mayComplain: true })
    for (const [name, next] of [['Dark', line(of, 'Big')], ['Big', button(of, 'Add a label')]] as const) {
      // The window hears of it before the yes is here: the line has gone when the question closes.
      const held = await hold(of, '"trash":[', { reach: true })
      await intoTrash(of, name)
      await dialog(of).getByRole('button', { name: 'Put it in the trash' }).focus()
      await of.keyboard.press('Enter')
      await held.isHeld()
      await expect(line(of, name)).toHaveCount(0)
      held.go('on')
      await expect(dialog(of)).toHaveCount(0)
      await expect(next).toBeFocused()
    }
  })

  test('after a repository was taken off the team', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'repos', from: [], to: ['wool/dye', 'wool/spin'] }] }] })
    const of = await openWindow({ path: '/team/TST/settings/github' })
    await button(of, 'Unlink wool/dye').press('Enter')
    await expect(of.locator('.settings-line').filter({ hasText: 'wool/dye' })).toHaveCount(0)
    await expect(of.locator('.settings-line').filter({ hasText: 'wool/spin' })).toBeFocused()
  })
})

test('what was begun is named by the button that opens it again, and another choice takes the no away', async ({ nonlinear, openWindow }) => {
  await label(nonlinear, 'Big', 'Size')
  const of = await openWindow({ path: page.statuses, mayComplain: true })
  await button(of, 'Add a status').click()
  await field(of, 'Name').fill('to do')
  await asReview(of)
  await field(of, 'Name').press('Enter')
  const no = of.getByText('This team has a status called "To do" already.')
  await expect(no).toBeVisible()
  await of.locator('.choice-line').filter({ hasText: 'Backlog' }).click()
  await expect(no).toHaveCount(0)
  await of.keyboard.press('Escape')
  await expect(button(of, 'Go on writing: add a status')).toBeVisible()

  await of.getByRole('link', { name: 'Labels' }).click()
  await button(of, 'Add a label').click()
  await field(of, 'Name').fill('Wool')
  await of.keyboard.press('Escape')
  await expect(button(of, 'Go on writing: add a label')).toBeVisible()
  await away(of)
  await button(of, 'Add a group').click()
  await field(of, 'Name of the group').fill('Kind')
  await of.keyboard.press('Escape')
  await expect(button(of, 'Go on writing: add a group')).toBeVisible()
  await away(of)
  await button(of, 'More about the group Size').click()
  await inMenu(of, 'Change its name…').click()
  await field(of, 'Name').fill('Width')
  await of.keyboard.press('Escape')
  await button(of, 'More about the group Size').click()
  await expect(inMenu(of, 'Go on writing its name…')).toBeVisible()
})
