import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'
import { button, fact, field, file, has, heading, hold, pathOf, statusNamed, there } from './real-parts.ts'

// What happens while somebody is in the middle of something, on the real screens: the issue goes
// to another team, a no comes late, the window closes, the data is another.

type Opens = (how?: { path?: string; mayComplain?: boolean }) => Promise<Page>

async function opened(nonlinear: Nonlinear, openWindow: Opens, more: Partial<NewIssue> = {}) {
  const status = await statusNamed(nonlinear, 'To do')
  const id = await file(nonlinear.call, 'Dye the wool', { status, description: 'With indigo.', done_means: ['It is blue', 'It is dry', 'It is packed'], ...more })
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
  await expect(heading(page, 'Dye the wool')).toBeVisible()
  return { id, page }
}
const drafts = async (nonlinear: Nonlinear) => (await nonlinear.call({ window: 'drafts' })).map(({ key }) => key)

test.describe('the issue goes to another team', () => {
  test.beforeEach(({ nonlinear }) => nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } }))
  const move = (nonlinear: Nonlinear, id: string, team = 'WEB') => nonlinear.call({ owner: { move_to_team: { ids: [id], team, had: {} } } })
  const words = ' the gate was open and the dog ran, so we gave up again'

  /** Types without a pause, and the issue moves in the middle of it. Every letter stands in the
      same field afterwards, which has the focus still. */
  async function movesWhileTyping(nonlinear: Nonlinear, { id, page }: { id: string; page: Page }, name: string, before: string) {
    const its = field(page, name)
    await expect(its).toBeFocused()
    await its.evaluate((one) => { (window as unknown as { its: Element }).its = one })
    await page.keyboard.press('End')
    const typing = page.keyboard.type(words, { delay: 30 })
    await expect(its).not.toHaveValue(before)
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(its).not.toHaveValue(before + words)
    await typing
    await expect(its).toHaveValue(before + words)
    await expect(its).toBeFocused()
    expect(await its.evaluate((one) => (window as unknown as { its: Element }).its === one)).toBe(true)
    await expect(page.locator('.issue-id')).toHaveText('WEB-1')
  }
  /** What was typed is there once, under the ID of now. */
  const nothingIsLeft = (nonlinear: Nonlinear) => expect.poll(() => drafts(nonlinear)).toEqual([])

  test('while the title is typed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'Dye the wool').click()
    await movesWhileTyping(nonlinear, its, 'Title', 'Dye the wool')
    await its.page.keyboard.press('Enter')
    await has(nonlinear, 'WEB-1').toBe({ title: `Dye the wool${words}` })
    await nothingIsLeft(nonlinear)
  })

  test('while the description is typed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await its.page.locator('.issue-text').first().click()
    await movesWhileTyping(nonlinear, its, 'Description', 'With indigo.')
    await its.page.keyboard.press('Meta+Enter')
    await has(nonlinear, 'WEB-1').toBe({ description: `With indigo.${words}` })
    await nothingIsLeft(nonlinear)
  })

  test('while a comment is typed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await field(its.page, 'Comment').click()
    await movesWhileTyping(nonlinear, its, 'Comment', '')
    await its.page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, 'WEB-1')).comments.map(({ body }) => body)).toEqual([words.trim()])
    await nothingIsLeft(nonlinear)
  })

  test('while a question is answered', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: its.id, anyway: false, with: [] } })
    await agent.call({ ask: { issue: its.id, question: 'Which blue?', choices: ['Light', 'Dark'], pick: null, reason: null, meanwhile: null } })
    await field(its.page, 'Or say it your way').click()
    await movesWhileTyping(nonlinear, its, 'Or say it your way', '')
    await its.page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, 'WEB-1')).asks[0]?.answer).toBe(words.trim())
    await nothingIsLeft(nonlinear)
  })

  const lines = async (nonlinear: Nonlinear) => (await there(nonlinear, 'WEB-1')).done_means.map(({ text }) => text)
  test('while a line of “Done means” is changed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'It is dry').click()
    await movesWhileTyping(nonlinear, its, 'A line of Done means', 'It is dry')
    await its.page.keyboard.press('Enter')
    await expect.poll(() => lines(nonlinear)).toEqual(['It is blue', `It is dry${words}`, 'It is packed'])
    await nothingIsLeft(nonlinear)
  })

  test('while a new line of “Done means” is written', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'Add a line').click()
    await movesWhileTyping(nonlinear, its, 'A new line of Done means', '')
    await its.page.keyboard.press('Enter')
    await expect.poll(() => lines(nonlinear)).toEqual(['It is blue', 'It is dry', 'It is packed', words.trim()])
    await nothingIsLeft(nonlinear)
  })

  test('while a menu is open: it stays, and what is chosen in it counts', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await fact(page, 'priority').getByRole('button').click()
    const high = page.getByRole('option', { name: 'High' })
    await expect(high).toBeVisible()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(high).toBeVisible()
    await page.mouse.move(3, 3)
    await high.click()
    await has(nonlinear, 'WEB-1').toBe({ priority: 2 })
    await page.keyboard.press('Meta+z')
    await has(nonlinear, 'WEB-1').toBe({ priority: 0 })
  })

  test('while a title is on its way: it is no draft that somebody has to save', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(page.locator('.issue-id')).toHaveText('WEB-1')
    await expect(heading(page, 'Dye it twice')).toBeVisible()
    await expect(page.getByText('Not saved yet')).toHaveCount(0)
    title.go('on')
    await has(nonlinear, 'WEB-1').toBe({ title: 'Dye it twice' })
    await nothingIsLeft(nonlinear)
  })

  test('while a title is on its way, and the server says no: that stands at the title', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    title.go('no')
    await expect(page.locator('.issue-top')).toContainText('The test said no.')
    await page.locator('.issue-top').getByRole('button', { name: 'Try again' }).click()
    await has(nonlinear, 'WEB-1').toBe({ title: 'Dye it twice' })
  })

  test('nothing goes over to another issue: not a field, not a word', async ({ nonlinear, openWindow }) => {
    const other = await file(nonlinear.call, 'Card the fleece')
    const { id, page } = await opened(nonlinear, openWindow)
    await field(page, 'Comment').click()
    await page.keyboard.type('It smells')
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await page.evaluate((to) => {
      window.history.pushState(null, '', `/issue/${to}`)
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    }, other)
    await expect(heading(page, 'Card the fleece')).toBeVisible()
    await expect(field(page, 'Comment')).toHaveValue('')
    await expect(field(page, 'Comment')).not.toBeFocused()
    await page.goBack()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await expect(field(page, 'Comment')).toHaveValue('It smells')
  })
})

test.describe('the page is left before the server has answered', () => {
  const list = async (page: Page) => {
    await page.getByRole('link', { name: 'All issues' }).first().click()
    await expect(heading(page, 'All issues')).toBeVisible()
  }
  const tick = async (page: Page, line: number) => {
    await button(page, `Line ${String(line)} isn’t shown yet. Tick it`).click()
    await button(page, 'Tick it without proof').click()
  }
  const linesOf = async (nonlinear: Nonlinear, id: string) => (await there(nonlinear, id)).done_means.map(({ text, met_at }) => (met_at === null ? text : `${text} ✓`))
  const said = (page: Page) => page.locator('.toast')

  test('a no to new words for a line stands in “Not saved”, and at the line when somebody comes back', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await button(page, 'It is blue').click()
    await field(page, 'A line of Done means').fill('It is quite blue')
    await page.keyboard.press('Enter')
    await held.isHeld()
    await list(page)
    held.go('no')
    await expect(page.getByText('1 change isn’t saved')).toBeVisible()
    await button(page, 'Look at it').click()
    const left = page.getByRole('dialog')
    await expect(left).toContainText(id)
    await expect(left).toContainText('The test said no.')
    await expect(left).toContainText('It is quite blue')
    await page.keyboard.press('Escape')
    await page.goBack()
    await expect(page.getByRole('region', { name: 'Done means' })).toContainText('The test said no.')
    // It is said once: where it belongs, as long as that is on the screen.
    await expect(page.getByText('1 change isn’t saved')).toHaveCount(0)
    await list(page)
    await button(page, 'Look at it').click()
    await left.getByRole('button', { name: 'Save it again' }).click()
    await expect.poll(() => linesOf(nonlinear, id)).toEqual(['It is quite blue', 'It is dry', 'It is packed'])
    await expect(page.getByText('1 change isn’t saved')).toHaveCount(0)
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  test('a no to a tick is said with a message, once, under the ID that the issue has now', async ({ nonlinear, openWindow }) => {
    await nonlinear.call({ owner: { add_team: { prefix: 'WEB', name: 'Website' } } })
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await tick(page, 1)
    await held.isHeld()
    await nonlinear.call({ owner: { move_to_team: { ids: [id], team: 'WEB', had: {} } } })
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await list(page)
    held.go('no')
    await expect(said(page)).toHaveCount(1)
    await expect(said(page)).toContainText('WEB-1')
    await expect(said(page)).toContainText('The test said no.')
    expect(await linesOf(nonlinear, 'WEB-1')).toEqual(['It is blue', 'It is dry', 'It is packed'])
  })

  test('a tick that waited for another one, and whose line says something else by then, is said too', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await tick(page, 1)
    await held.isHeld()
    await tick(page, 2)
    await list(page)
    const [one, two, three] = (await there(nonlinear, id)).done_means
    if (!one || !two || !three) throw new Error('It has three lines')
    const at = (line: typeof one) => ({ id: line.id })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'done_means', from: [at(one), at(two), at(three)], to: [at(one), { id: two.id, text: 'It is bone dry' }, at(three)] }] }] })
    held.go('on')
    await expect(said(page)).toContainText(id)
    await expect(said(page)).toContainText('It says “It is bone dry” now.')
    await expect.poll(() => linesOf(nonlinear, id)).toEqual(['It is blue ✓', 'It is bone dry', 'It is packed'])
  })

  test('new words for a line that somebody has shown meanwhile: it is said that they wait on its page', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await tick(page, 1)
    await held.isHeld()
    await button(page, 'It is dry').click()
    await field(page, 'A line of Done means').fill('It is quite dry')
    await page.keyboard.press('Enter')
    await list(page)
    await nonlinear.call({ prove: { id, line: 2, text: 'I felt it.', attachment: null } })
    held.go('on')
    await expect(said(page)).toContainText(id)
    await expect(said(page)).toContainText('Somebody else showed meanwhile that this line works. Your words are kept as a draft on its page.')
    await page.goBack()
    await expect(page.getByRole('region', { name: 'Done means' })).toContainText('Not saved yet')
  })

  /** Asks the window as the app does before it closes it, until it doesn't say `saving` any more.
      It has been asked for the first time when this comes back, with what gives all it said. */
  const leaves = async (page: Page) => {
    await page.evaluate(() => {
      const all: string[] = []
      const ask = (how: string) => {
        const detail: { how: string; state?: string } = { how }
        window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail }))
        if (all.at(-1) !== detail.state) all.push(String(detail.state))
        return detail.state === 'saving'
      }
      const isFirst = ask('begin')
      const goOn = async () => {
        // Each turn of the page, so that no gap between two of them is too short to be seen.
        for (let goesOn = isFirst; goesOn; goesOn = ask('ask')) await new Promise((resolve) => { setTimeout(resolve) })
        return all
      }
      Object.assign(window, { left: goOn() })
    })
    return () => page.evaluate(() => (window as unknown as { left: Promise<string[]> }).left)
  }

  test('the window doesn’t close over ticks that wait for each other', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    for (const line of [1, 2, 3]) await tick(page, line)
    await held.isHeld()
    const answers = await leaves(page)
    held.go('on')
    expect(await answers()).toEqual(['saving', 'done'])
    // At this moment, and not a little later.
    expect(await linesOf(nonlinear, id)).toEqual(['It is blue ✓', 'It is dry ✓', 'It is packed ✓'])
  })

  test('a no while it closes keeps it open, and is said', async ({ nonlinear, openWindow }) => {
    const { page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await tick(page, 1)
    await held.isHeld()
    await list(page)
    const answers = await leaves(page)
    held.go('no')
    expect(await answers()).toEqual(['saving', 'needs_you'])
    await expect(said(page)).toContainText('The test said no.')
  })
})

test.describe('the trash, from the page of an issue that an agent has', () => {
  const more = async (page: Page, id: string) => {
    await button(page, `More about ${id}`).click()
    await page.mouse.move(3, 3)
    return page.getByRole('menuitem', { name: 'Put it in the trash' })
  }
  const claims = async (nonlinear: Nonlinear, id: string, name: string) => {
    const agent = await nonlinear.asAgent(name)
    await agent.call({ claim: { id, anyway: false, with: [] } })
    return agent
  }
  const question = (page: Page, id: string) => page.getByRole('dialog', { name: `Put ${id} in the trash?` })

  test('it is asked first, and says whose claim ends', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await claims(nonlinear, id, 'agent-a')
    await expect(page.getByRole('region', { name: 'agent-a has this' })).toBeVisible()
    await (await more(page, id)).click()
    await expect(question(page, id)).toContainText(`agent-a has ${id}.`)
    await expect(question(page, id)).toContainText('Its claim ends')
    await has(nonlinear, id).toBe({ claim: expect.objectContaining({ crew: 'agent-a' }) as never })
    await question(page, id).getByRole('button', { name: 'Keep it' }).click()
    await expect(question(page, id)).toHaveCount(0)
    await expect(button(page, `More about ${id}`)).toBeFocused()
    await (await more(page, id)).click()
    await question(page, id).getByRole('button', { name: 'Put in the trash' }).click()
    await expect(heading(page, 'All issues')).toBeVisible()
    await expect(page.locator('.toast')).toContainText(`${id} is in the trash.`)
  })

  test('also if it takes the issue while the menu is open, and anew if another one takes it while it is asked', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const line = await more(page, id)
    await expect(line).toBeVisible()
    const first = await claims(nonlinear, id, 'agent-a')
    await expect(page.getByRole('region', { name: 'agent-a has this', includeHidden: true })).toBeAttached()
    await line.click()
    await expect(question(page, id)).toContainText(`agent-a has ${id}.`)
    await first.call({ unclaim: { id, reason: null } })
    await claims(nonlinear, id, 'agent-b')
    await expect(question(page, id)).toHaveCount(0)
    await expect(page.locator('.toast')).toContainText('Nothing went to the trash.')
    await has(nonlinear, id).toBe({ claim: expect.objectContaining({ crew: 'agent-b' }) as never })
  })
})

test.describe('⌘Z', () => {
  const undo = async (page: Page) => {
    await page.locator('main').focus()
    await page.keyboard.press('Meta+z')
  }
  const priority = async (page: Page, name: string) => {
    await fact(page, 'priority').getByRole('button').click()
    await page.getByRole('option', { name }).click()
  }

  test('while the last change is on its way it waits for that one, and never takes back the one before', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await priority(page, 'High')
    await has(nonlinear, id).toBe({ priority: 2 })
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    await undo(page)
    title.go('on')
    await expect(page.locator('.toast')).toContainText('Took back')
    await has(nonlinear, id).toBe({ title: 'Dye the wool', priority: 2 })
    await undo(page)
    await has(nonlinear, id).toBe({ title: 'Dye the wool', priority: 0 })
  })

  test('if the server says no to the last change, it takes back nothing instead', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await priority(page, 'High')
    await has(nonlinear, id).toBe({ priority: 2 })
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    await undo(page)
    title.go('no')
    await expect(page.locator('.issue-top')).toContainText('The test said no.')
    await has(nonlinear, id).toBe({ priority: 2 })
    await expect(page.locator('.toast')).toHaveCount(0)
  })

  test('after going back to a backup it touches nothing that this window didn’t change there', async ({ nonlinear, openWindow }) => {
    const others: string[] = []
    for (let i = 0; i < 6; i++) others.push(await file(nonlinear.call, `Card fleece ${String(i)}`))
    const { id, page } = await opened(nonlinear, openWindow)
    const before = await nonlinear.copyData()
    const heard = page.waitForResponse((one) => (one.request().postData() ?? '').includes('"field":"priority"'))
    await priority(page, 'High')
    await (await heard).finished()
    await nonlinear.stop()
    await nonlinear.startAgain({ folder: before })
    for (const one of others) await nonlinear.call({ edit: [{ what: { issue: one }, changes: [{ field: 'priority', from: 0, to: 1 }] }] })
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye the old wool' }] }] })
    // The window has all of the other data.
    await expect(heading(page, 'Dye the old wool')).toBeVisible()
    await expect(fact(page, 'priority')).toContainText('No priority')
    const priorities = () => Promise.all([id, ...others].map(async (one) => (await there(nonlinear, one)).priority))
    await undo(page)
    // What this window changes since then can go back, and only that.
    await priority(page, 'Low')
    await expect.poll(priorities).toEqual([4, 1, 1, 1, 1, 1, 1])
    await undo(page)
    await expect.poll(priorities).toEqual([0, 1, 1, 1, 1, 1, 1])
    await undo(page)
    await expect(page.locator('.toast')).toHaveCount(1)
    expect(await priorities()).toEqual([0, 1, 1, 1, 1, 1, 1])
  })
})

test.describe('an issue that goes while somebody writes on its page', () => {
  const writes = async (page: Page) => {
    await page.locator('.issue-text').first().click()
    await field(page, 'Description').fill('With indigo and a lot of salt.')
  }
  const trash = (nonlinear: Nonlinear, id: string) => nonlinear.call({ owner: { trash: [{ kind: 'issue', id, held_by: null }] } })
  const kept = (page: Page) => page.getByRole('region', { name: 'You were writing' })

  test('in the trash: that is said, the words stand there, and one press puts it back with them', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await writes(page)
    await trash(nonlinear, id)
    await expect(page.getByRole('heading', { name: `${id} is in the trash` })).toBeVisible()
    await expect(page.locator('main')).toContainText('Your words are kept as a draft.')
    await expect(kept(page)).toContainText('in the description')
    await expect(kept(page)).toContainText('With indigo and a lot of salt.')
    await button(page, 'Put it back').click()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await expect(page.locator('main')).toContainText('With indigo and a lot of salt.')
    await expect(page.locator('main')).toContainText('Not saved yet')
    await has(nonlinear, id).toBe({ description: 'With indigo.' })
  })

  test('if it can’t be put back, the server’s reason is said, and the button is there still', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await trash(nonlinear, id)
    const back = await hold(page, '"put_back"')
    await button(page, 'Put it back').click()
    back.go('no')
    await expect(page.locator('.toast')).toContainText('The test said no.')
    await expect(page.locator('.toast')).toHaveCount(1)
    await expect(page.locator('main')).not.toContainText('Your words')
    await button(page, 'Put it back').click()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
  })

  test('removed for good: that is said, and the words can still be copied', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await writes(page)
    await trash(nonlinear, id)
    await expect(button(page, 'Put it back')).toBeVisible()
    const { items } = await nonlinear.call({ window: 'trash' })
    await nonlinear.call({ owner: { empty_trash: items.map((one) => ({ kind: one.kind, id: one.id, at: one.at })) } })
    await expect(page.getByRole('heading', { name: `${id} was removed for good` })).toBeVisible()
    await expect(button(page, 'Put it back')).toHaveCount(0)
    await expect(kept(page)).toContainText('With indigo and a lot of salt.')
    await expect(kept(page).getByRole('button', { name: 'Copy it' })).toBeVisible()
  })
})
