import type { Page } from '@playwright/test'
import type { NewIssue } from '../src/wire/NewIssue.ts'
import { expect, test, type Nonlinear } from './nonlinear.ts'
import { breaks, button, choose, fact, field, file, has, heading, hold, part, pathOf, row, statusNamed, there } from './real-parts.ts'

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

  test('while a file is on its way: its line stays, and it is attached once, to the ID of now', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const files = page.getByRole('region', { name: 'Files', exact: true })
    const attaches = await hold(page, '"attach"')
    await files.locator('input[type=file]').setInputFiles([{ name: 'one.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') }, { name: 'two.csv', mimeType: 'text/csv', buffer: Buffer.from('c,d') }])
    await attaches.isHeld()
    await expect(files).toContainText('two.csv')
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(files).toContainText('one.csv')
    await expect(files).toContainText('two.csv')
    await expect(files).toContainText('0 of 2 attached')
    attaches.go('on')
    await expect.poll(async () => (await there(nonlinear, 'WEB-1')).attachments.map(({ name, versions }) => [name, versions.length]).sort()).toEqual([['one.csv', 1], ['two.csv', 1]])
    await expect(files).toContainText('2 of 2 attached')
  })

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

  test('while the draft of half a word is on its way', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"set_draft"', { reach: true })
    await field(page, 'Comment').click()
    await page.keyboard.type('Hello th')
    await held.isHeld()
    await move(nonlinear, id)
    await expect.poll(() => pathOf(page)).toBe('/issue/WEB-1')
    await expect(field(page, 'Comment')).toHaveValue('Hello th')
    await page.keyboard.type('ere')
    held.go('on')
    await expect(field(page, 'Comment')).toHaveValue('Hello there')
    await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('"Hello there"')
    await expect.poll(() => drafts(nonlinear)).toEqual(['draft.WEB-1.comment'])
    await expect(field(page, 'Comment')).toHaveValue('Hello there')
  })

  test('while a question is answered', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id: its.id, anyway: false, with: [] } })
    await agent.call({ ask: { issue: its.id, question: 'Which blue?', choices: ['Light', 'Dark'], pick: null, reason: null, meanwhile: null } })
    await field(its.page, 'Or write your own answer').click()
    await movesWhileTyping(nonlinear, its, 'Or write your own answer', '')
    await its.page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, 'WEB-1')).asks[0]?.answer).toBe(words.trim())
    await nothingIsLeft(nonlinear)
  })

  const lines = async (nonlinear: Nonlinear) => (await there(nonlinear, 'WEB-1')).done_means.map(({ text }) => text)
  test('while a line of “Done means” is changed', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'It is dry').click()
    await movesWhileTyping(nonlinear, its, 'Requirement', 'It is dry')
    await its.page.keyboard.press('Enter')
    await expect.poll(() => lines(nonlinear)).toEqual(['It is blue', `It is dry${words}`, 'It is packed'])
    await nothingIsLeft(nonlinear)
  })

  test('while a new line of “Done means” is written', async ({ nonlinear, openWindow }) => {
    const its = await opened(nonlinear, openWindow)
    await button(its.page, 'Add requirement').click()
    await movesWhileTyping(nonlinear, its, 'New requirement', '')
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
    await expect(page.getByText('Changes haven’t been saved yet. Your text is in a draft.')).toHaveCount(0)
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
    await button(page, `Requirement ${String(line)} isn’t marked as met. Mark as met`).click()
    await button(page, 'Mark as met without proof').click()
  }
  const linesOf = async (nonlinear: Nonlinear, id: string) => (await there(nonlinear, id)).done_means.map(({ text, met_at }) => (met_at === null ? text : `${text} ✓`))
  const said = (page: Page) => page.locator('.toast')

  test('a no to new words for a line stands in “Not saved”, and at the line when somebody comes back', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await button(page, 'It is blue').click()
    await field(page, 'Requirement').fill('It is quite blue')
    await page.keyboard.press('Enter')
    await held.isHeld()
    await list(page)
    held.go('no')
    await expect(page.getByText('1 change isn’t saved')).toBeVisible()
    await button(page, 'Review change').click()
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
    await button(page, 'Review change').click()
    await left.getByRole('button', { name: 'Retry save' }).click()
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
    await expect(said(page)).toContainText('Someone else changed this requirement to “It is bone dry”.')
    await expect.poll(() => linesOf(nonlinear, id)).toEqual(['It is blue ✓', 'It is bone dry', 'It is packed'])
  })

  test('new words for a line that somebody has shown meanwhile: it is said that they wait on its page', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"field":"done_means"')
    await tick(page, 1)
    await held.isHeld()
    await button(page, 'It is dry').click()
    await field(page, 'Requirement').fill('It is quite dry')
    await page.keyboard.press('Enter')
    await list(page)
    await nonlinear.call({ prove: { id, line: 2, text: 'I felt it.', attachment: null } })
    held.go('on')
    await expect(said(page)).toContainText(id)
    await expect(said(page)).toContainText('Someone else already marked this requirement as met. Your draft is on the issue page.')
    await page.goBack()
    await expect(page.getByRole('region', { name: 'Done means' })).toContainText('Changes haven’t been saved yet. Your text is in a draft.')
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

  test('a file that is refused holds the window, stands in “Not saved” by its name, and can be sent again from there', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"attach":')
    const files = part(page, 'Files')
    await files.locator('input[type=file]').setInputFiles([{ name: 'one.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') }])
    await held.isHeld()
    await list(page)
    held.go('no')
    // Nobody is on its page, so a message says it at once. Once that is read, the list has it.
    const said = page.locator('.toast').filter({ hasText: '“one.csv” wasn’t attached.' })
    await expect(said).toContainText('The test said no.')
    await expect(page.getByText('1 change isn’t saved')).toHaveCount(0)
    await said.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByText('1 change isn’t saved')).toBeVisible()
    expect(await (await leaves(page))()).toEqual(['needs_you'])
    // Whoever wanted to close the window hears why it stays, and that is one message too.
    const stays = page.locator('.toast').filter({ hasText: 'This window stays open because 1 file wasn’t attached.' })
    await expect(stays).toContainText('one.csv')
    await expect(page.getByText('1 change isn’t saved')).toHaveCount(0)
    await stays.getByRole('button', { name: 'Discard change' }).press('Escape')
    await expect(stays).toHaveCount(0)
    await button(page, 'Review change').click()
    const left = page.getByRole('dialog')
    await expect(left).toContainText(`A file for ${id}`)
    await expect(left).toContainText('The test said no.')
    await expect(left).toContainText('one.csv')
    await page.keyboard.press('Escape')
    await expect(left).toHaveCount(0)
    await page.goBack()
    await expect(files).toContainText('The test said no.')
    // It is said once: at the file, as long as that is on the screen.
    await expect(page.getByText('1 change isn’t saved')).toHaveCount(0)
    await list(page)
    await button(page, 'Review change').click()
    await left.getByRole('button', { name: 'Retry save' }).click()
    await expect.poll(async () => (await there(nonlinear, id)).attachments.map(({ name, versions }) => [name, versions.length])).toEqual([['one.csv', 1]])
    await expect(page.getByText('1 change isn’t saved')).toHaveCount(0)
    // It can be on its way for a moment longer than the bar says.
    expect((await (await leaves(page))()).at(-1)).toBe('done')
  })
})

test.describe('the trash, from the page of an issue that an agent has', () => {
  const more = async (page: Page, id: string) => {
    await button(page, `More about ${id}`).click()
    await page.mouse.move(3, 3)
    return page.getByRole('menuitem', { name: 'Move to Trash' })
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
    await expect(page.getByRole('region', { name: 'Claimed by agent-a' })).toBeVisible()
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
    await expect(page.locator('.toast')).toContainText(`Moved ${id} to Trash.`)
  })

  test('also if it takes the issue while the menu is open, and anew if another one takes it while it is asked', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const line = await more(page, id)
    await expect(line).toBeVisible()
    const first = await claims(nonlinear, id, 'agent-a')
    await expect(page.getByRole('region', { name: 'Claimed by agent-a', includeHidden: true })).toBeAttached()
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
    // No shortcut counts while the list still fades.
    await expect(page.locator('.pop')).toHaveCount(0)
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
    await expect(page.locator('.toast')).toContainText(`Undid the change to the title of ${id}.`)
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

  /** A project, and its settings in a window that has changed the state of it already. */
  const inSettings = async (nonlinear: Nonlinear, openWindow: Opens) => {
    const id = await nonlinear.call({ owner: { add_project: { team: 'TST', name: 'Look and feel', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } } })
    const page = await openWindow({ path: `/project/${String(id)}/settings`, mayComplain: true })
    const now = async () => {
      const it = (await nonlinear.call({ window: 'basics' })).projects.find((one) => one.id === id)
      return [it?.name, it?.state]
    }
    await page.getByRole('radio', { name: 'Paused' }).click()
    await expect.poll(now).toEqual(['Look and feel', 'paused'])
    return { id, page, now }
  }

  test('a setting that was refused, and then saved from “Not saved”, is the last change', async ({ nonlinear, openWindow }) => {
    const { page, now } = await inSettings(nonlinear, openWindow)
    const name = await hold(page, '"field":"name"')
    await field(page, 'Name').fill('Look')
    await page.keyboard.press('Enter')
    await name.isHeld()
    name.go('no')
    await button(page, 'Review change').click()
    await page.getByRole('dialog', { name: 'Not saved' }).getByRole('button', { name: 'Retry save' }).click()
    await expect.poll(now).toEqual(['Look', 'paused'])
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await undo(page)
    await expect.poll(now).toEqual(['Look and feel', 'paused'])
    await undo(page)
    await expect.poll(now).toEqual(['Look and feel', 'planned'])
  })

  test('a setting that somebody else had changed first, and that “Use mine” saves, is the last change', async ({ nonlinear, openWindow }) => {
    const { id, page, now } = await inSettings(nonlinear, openWindow)
    await field(page, 'Description').fill('Calm at night.')
    await nonlinear.call({ edit: [{ what: { project: id }, changes: [{ field: 'goal', from: '', to: 'Pleasant all day.' }] }] })
    await page.keyboard.press('Meta+Enter')
    await page.locator('main').focus()
    const both = page.getByRole('alertdialog')
    await expect(both.or(button(page, 'Review change')).first()).toBeVisible()
    if (!(await both.isVisible())) await button(page, 'Review change').click()
    await both.getByRole('button', { name: 'Use mine' }).click()
    const goal = async () => (await nonlinear.call({ window: 'basics' })).projects.find((one) => one.id === id)?.goal
    await expect.poll(goal).toBe('Calm at night.')
    await expect(both).toHaveCount(0)
    await undo(page)
    await expect.poll(goal).toBe('Pleasant all day.')
    expect(await now()).toEqual(['Look and feel', 'paused'])
  })

  test('a change from before a backup that is saved there is the last change there', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    // The server starts anew for the copy, so the window opens after that.
    const before = await nonlinear.copyData()
    const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    const title = await hold(page, '"field":"title"')
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await page.keyboard.press('Enter')
    await title.isHeld()
    title.go('no')
    await expect(page.locator('.issue-top')).toContainText('The test said no.')
    // Something else, so that the backup is other data. That counts once the window has heard of it.
    await nonlinear.call({ comment: { id, body: 'It takes a day.' } })
    await expect(page.getByText('It takes a day.')).toBeVisible()
    await nonlinear.stop()
    await nonlinear.startAgain({ folder: before })
    await expect(button(page, 'Review change')).toBeVisible({ timeout: 30_000 })
    await priority(page, 'High')
    await has(nonlinear, id).toBe({ priority: 2 })
    await button(page, 'Review change').click()
    await page.getByRole('dialog', { name: 'Not saved' }).getByRole('button', { name: 'Retry save' }).click()
    await has(nonlinear, id).toBe({ title: 'Dye it twice', priority: 2 })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await undo(page)
    const ask = page.getByRole('alertdialog')
    await has(nonlinear, id).toBe({ title: 'Dye the wool', priority: 2 })
    await expect(ask).toHaveCount(0)
  })

  test('right after coming back to a window it is about the last change, also one from another window', async ({ nonlinear, openWindow }) => {
    const [one, two] = [await file(nonlinear.call, 'Dye the wool'), await file(nonlinear.call, 'Card the wool')]
    const rename = (id: string, from: string, to: string) => nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from, to }] }] })
    const page = await openWindow({ path: '/team/TST/issues?view=list' })
    await rename(one, 'Dye the wool', 'Dye it twice')
    await expect(page.getByText('Dye it twice')).toBeVisible()
    // A window behind another one asks for nothing of this.
    await page.evaluate(() => {
      document.hasFocus = () => false
      window.dispatchEvent(new Event('blur'))
    })
    await rename(two, 'Card the wool', 'Card it twice')
    await expect(page.getByText('Card it twice')).toBeVisible()
    await page.evaluate(() => {
      document.hasFocus = () => true
      window.dispatchEvent(new Event('focus'))
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', metaKey: true, bubbles: true, cancelable: true }))
    })
    await expect(page.getByText('Card the wool')).toBeVisible()
    await expect(page.getByText('Dye it twice')).toBeVisible()
  })

  test('⌘Z waits when the issue came back from a backup but its owner history got a 500', async ({ nonlinear, openWindow }) => {
    const id = await file(nonlinear.call, 'Dye the wool')
    const before = await nonlinear.copyData()
    const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    const owner = '"can_go_back"'
    const read = page.waitForResponse((one) => (one.request().postData() ?? '').includes(owner))
    await nonlinear.call({ edit: [{ what: { issue: id }, changes: [{ field: 'title', from: 'Dye the wool', to: 'Dye it twice' }] }] })
    await (await read).finished()
    await expect(heading(page, 'Dye it twice')).toBeVisible()
    await nonlinear.stop()
    // The first read breaks, the next ones wait, also that of the key. Everything else comes as usual.
    const retry = await hold(page, owner, { times: Infinity })
    await breaks(page, owner)
    await nonlinear.startAgain({ folder: before })
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await retry.isHeld()
    await undo(page)
    await expect(page.locator('.toast').filter({ hasText: 'Couldn’t undo this change.' })).toContainText('Nonlinear didn’t identify the last change in time.')
    // An answer after that comes too late to take anything back.
    retry.go('on')
    await expect(heading(page, 'Dye the wool')).toBeVisible()
  })

  test('after going back to a backup no old number counts: what this window changed there goes first, and what isn’t on the page is asked about', async ({ nonlinear, openWindow }) => {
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
    // This window has changed nothing in this data, so it is the last change of the owner's there.
    await undo(page)
    await has(nonlinear, id).toBe({ title: 'Dye the wool', priority: 0 })
    // What this window changes since then goes before any of those.
    await priority(page, 'Low')
    await expect.poll(priorities).toEqual([4, 1, 1, 1, 1, 1, 1])
    await undo(page)
    await expect.poll(priorities).toEqual([0, 1, 1, 1, 1, 1, 1])
    await undo(page)
    const ask = page.getByRole('alertdialog', { name: 'Undo a change that isn’t on this page?' })
    await expect(ask).toContainText(`Your last change was “${others.at(-1) ?? ''}, you changed the priority`)
    await button(page, 'Cancel').click()
    await expect(ask).toHaveCount(0)
    expect(await priorities()).toEqual([0, 1, 1, 1, 1, 1, 1])
  })
})

test.describe('an issue that goes while somebody writes on its page', () => {
  const writes = async (page: Page) => {
    await page.locator('.issue-text').first().click()
    await field(page, 'Description').fill('With indigo and a lot of salt.')
  }
  const trash = (nonlinear: Nonlinear, id: string) => nonlinear.call({ owner: { trash: [{ kind: 'issue', id, held_by: null }] } })
  const kept = (page: Page) => page.getByRole('region', { name: 'Unsent draft' })

  test('in the trash: that is said, the words stand there, and one press puts it back with them', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await writes(page)
    await trash(nonlinear, id)
    await expect(page.getByRole('heading', { name: `${id} is in Trash` })).toBeVisible()
    await expect(page.locator('main')).toContainText('Your text is saved as a draft.')
    await expect(kept(page)).toContainText('in the description')
    await expect(kept(page)).toContainText('With indigo and a lot of salt.')
    await button(page, 'Restore').click()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
    await expect(page.locator('main')).toContainText('With indigo and a lot of salt.')
    await expect(page.locator('main')).toContainText('Changes haven’t been saved yet. Your text is in a draft.')
    await has(nonlinear, id).toBe({ description: 'With indigo.' })
  })

  test('if it can’t be put back, the server’s reason is said, and the button is there still', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await trash(nonlinear, id)
    const back = await hold(page, '"put_back"')
    await button(page, 'Restore').click()
    back.go('no')
    await expect(page.locator('.toast')).toContainText('The test said no.')
    await expect(page.locator('.toast')).toHaveCount(1)
    await expect(page.locator('main')).not.toContainText('Your words')
    await button(page, 'Restore').click()
    await expect(heading(page, 'Dye the wool')).toBeVisible()
  })

  test('removed for good: that is said, and the words can still be copied', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    // The words are only in this window yet. With a draft the server would ask before it empties.
    const draft = await hold(page, '"set_draft"', { times: 9 })
    await writes(page)
    await trash(nonlinear, id)
    await expect(button(page, 'Restore')).toBeVisible()
    const { items } = await nonlinear.call({ window: 'trash' })
    await nonlinear.call({ owner: { empty_trash: items.map((one) => ({ kind: one.kind, id: one.id, event: one.event })) } })
    draft.go('on')
    await expect(page.getByRole('heading', { name: `${id} was permanently removed` })).toBeVisible()
    await expect(button(page, 'Restore')).toHaveCount(0)
    await expect(kept(page)).toContainText('With indigo and a lot of salt.')
    await expect(kept(page).getByRole('button', { name: 'Copy draft' })).toBeVisible()
  })
})

test.describe('Nonlinear stops answering while somebody types', () => {
  const words = ' the gate was open and the dog ran, so we gave up again'
  const HERE = 'Only in this window until Nonlinear responds.'

  for (const [name, before, opens] of [
    ['Comment', '', (page: Page) => field(page, 'Comment').click()],
    ['Description', 'With indigo.', (page: Page) => page.locator('.issue-text').first().click()],
  ] as const) {
    test(`${name}: every letter stands there, and is a draft once it is back`, async ({ nonlinear, openWindow }) => {
      const { id, page } = await opened(nonlinear, openWindow)
      await opens(page)
      await page.keyboard.press('End')
      const typing = page.keyboard.type(words, { delay: 40 })
      await expect(field(page, name)).not.toHaveValue(before)
      await nonlinear.stop()
      await typing
      await expect(page.getByText(HERE)).toBeVisible()
      await expect(field(page, name)).toHaveValue(before + words)
      await expect(field(page, name)).toBeFocused()
      // What needs Nonlinear stays off, and says why.
      await expect(button(page, `More about ${id}`)).toBeVisible()
      await expect(fact(page, 'priority').getByRole('button')).toHaveAccessibleDescription(/Unavailable while Nonlinear isn’t responding/)
      await page.keyboard.type(' and again')
      await nonlinear.startAgain()
      await expect(page.getByText(HERE)).toHaveCount(0)
      await expect(field(page, name)).toBeFocused()
      await page.keyboard.type('!')
      await expect(field(page, name)).toHaveValue(`${before}${words} and again!`)
      await expect.poll(async () => JSON.stringify(await nonlinear.call({ window: 'drafts' }))).toContain('and again!')
      await page.keyboard.press('Meta+Enter')
      if (name === 'Comment') await expect.poll(async () => (await there(nonlinear, id)).comments.map(({ body }) => body)).toEqual([`${words} and again!`.trim()])
      else await has(nonlinear, id).toBe({ description: `${before}${words} and again!` })
      await expect.poll(() => drafts(nonlinear)).toEqual([])
    })
  }

  test('a title can be begun then too: it is kept, and saved once somebody asks for that', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await nonlinear.stop()
    await expect(page.getByText('Unavailable while Nonlinear isn’t responding').first()).toBeAttached()
    await button(page, 'Dye the wool').click()
    await field(page, 'Title').fill('Dye it twice')
    await expect(page.locator('.issue-top').getByText(HERE)).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Dye it twice')).toBeVisible()
    await nonlinear.startAgain()
    await page.locator('.issue-top').getByRole('button', { name: 'Save' }).click()
    await has(nonlinear, id).toBe({ title: 'Dye it twice' })
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })
})

test.describe('the page is loaded again before the server has answered', () => {
  test('a second comment with the same words stays in its field until it too is saved', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const body = 'The vat is warm.'
    await nonlinear.call({ comment: { id, body } })
    await expect(page.locator('.issue-said')).toContainText(body)
    const [first] = (await there(nonlinear, id)).comments
    if (!first) throw new Error('The first comment is missing.')
    await page.clock.setFixedTime(new Date(first.at + 500))
    // Also the one that a page sends once more when it goes.
    const held = await hold(page, '"comment":{"id"', { times: 2 })
    await field(page, 'Comment').fill(body)
    await expect.poll(() => drafts(nonlinear)).toHaveLength(1)
    await page.keyboard.press('Meta+Enter')
    await held.isHeld()
    await page.reload()
    held.go('no')
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('nonlinear.sent'))).toBeNull()
    await expect(field(page, 'Comment')).toHaveValue(body)
    expect((await there(nonlinear, id)).comments).toHaveLength(1)
  })

  test('a comment saved before a 500 doesn’t come back as a draft', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    await breaks(page, '"comment":{"id"')
    await field(page, 'Comment').fill('The vat is warm.')
    await expect.poll(() => drafts(nonlinear)).toHaveLength(1)
    await page.keyboard.press('Meta+Enter')
    await expect(page.getByText('It broke.')).toBeVisible()
    await page.reload()
    await expect(page.locator('.issue-said')).toContainText('The vat is warm.')
    await expect.poll(() => drafts(nonlinear)).toEqual([])
    await expect(field(page, 'Comment')).toHaveValue('')
    expect((await there(nonlinear, id)).comments).toHaveLength(1)
  })

  test('a comment that is saved doesn’t stand in its field again', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"comment":{"id"', { reach: true })
    await field(page, 'Comment').fill('The vat is warm.')
    await page.keyboard.press('Meta+Enter')
    await held.isHeld()
    await expect.poll(async () => (await there(nonlinear, id)).comments.length).toBe(1)
    // It is a draft as long as nobody has heard a yes.
    await expect.poll(() => drafts(nonlinear)).toHaveLength(1)
    await page.reload()
    await expect(page.locator('.issue-said')).toContainText('The vat is warm.')
    await expect(field(page, 'Comment')).toHaveValue('')
    await expect.poll(() => drafts(nonlinear)).toEqual([])
  })

  for (const [what, words, sends] of [
    ['title', 'Dye it twice', async (page: Page) => {
      await button(page, 'Dye the wool').click()
      await field(page, 'Title').fill('Dye it twice')
    }],
    ['done_means', 'It is sent', async (page: Page) => {
      await button(page, 'Add requirement').click()
      await field(page, 'New requirement').fill('It is sent')
    }],
  ] as const) {
    test(`what was sent for ${what} is no draft any more once it is saved, and other words stay one`, async ({ nonlinear, openWindow }) => {
      const { id, page } = await opened(nonlinear, openWindow)
      await field(page, 'Comment').fill('Half a thought')
      const held = await hold(page, `"field":"${what}"`, { reach: true })
      await sends(page)
      await page.keyboard.press('Enter')
      await held.isHeld()
      await expect.poll(async () => JSON.stringify(await there(nonlinear, id))).toContain(words)
      await expect.poll(() => drafts(nonlinear)).toHaveLength(2)
      await page.reload()
      await expect(page.getByText(words, { exact: true })).toHaveCount(1)
      await expect.poll(() => drafts(nonlinear)).toEqual([`draft.${id}.comment`])
      await expect(page.getByText('Changes haven’t been saved yet. Your text is in a draft.')).toHaveCount(0)
      await expect(field(page, 'Comment')).toHaveValue('Half a thought')
    })
  }
})

test.describe('what was sent and what comes back', () => {
  test('what is typed after a comment was sent stays in its field', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"comment":{"id"')
    await field(page, 'Comment').click()
    await page.keyboard.type('The vat is warm.')
    await page.keyboard.press('Meta+Enter')
    await held.isHeld()
    await page.keyboard.press('Enter')
    await page.keyboard.type('And blue')
    held.go('on')
    await expect.poll(async () => (await there(nonlinear, id)).comments.map(({ body }) => body)).toEqual(['The vat is warm.'])
    await expect(field(page, 'Comment')).toHaveValue('And blue')
    await expect(field(page, 'Comment')).toBeFocused()
  })

  test('a comment that was refused, changed and sent again is there once, and nothing is left of the first', async ({ nonlinear, openWindow }) => {
    const { id, page } = await opened(nonlinear, openWindow)
    const held = await hold(page, '"comment":{"id"')
    held.go('no')
    await field(page, 'Comment').click()
    await page.keyboard.type('Warm')
    await page.keyboard.press('Meta+Enter')
    await expect(page.getByText('The test said no.')).toBeVisible()
    await page.keyboard.type(' and blue')
    await page.keyboard.press('Meta+Enter')
    await expect.poll(async () => (await there(nonlinear, id)).comments.map(({ body }) => body)).toEqual(['Warm and blue'])
    await expect(page.getByText('The test said no.')).toHaveCount(0)
    await expect.poll(() => drafts(nonlinear)).toEqual([])
    await expect(page.locator('.not-saved-bar')).toHaveCount(0)
  })
})

test.describe('the list', () => {
  const trash = async (page: Page, id: string) => {
    await row(page, id).click({ modifiers: ['Meta'] })
    await page.getByRole('toolbar').getByRole('button', { name: 'Trash' }).click()
    const question = page.getByRole('dialog', { name: `Put ${id} in the trash?` })
    await expect(question).toContainText(`agent-a has ${id}.`)
    await question.getByRole('button', { name: 'Put in the trash' }).click()
  }
  const claimed = async (nonlinear: Nonlinear) => {
    const status = await statusNamed(nonlinear, 'To do')
    const id = await file(nonlinear.call, 'Dye the wool', { status })
    const agent = await nonlinear.asAgent('agent-a')
    await agent.call({ claim: { id, anyway: false, with: [] } })
    return { id, agent }
  }

  test('the trash ends the claim that was asked about', async ({ nonlinear, openWindow }) => {
    const { id } = await claimed(nonlinear)
    const page = await openWindow({ path: '/team/TST/issues' })
    await trash(page, id)
    await expect(page.locator('.toast')).toContainText(`Moved ${id} to Trash.`)
    await expect(row(page, id)).toHaveCount(0)
  })

  test('and no other: if somebody else has it by then, nothing goes and that is said', async ({ nonlinear, openWindow }) => {
    const { id, agent } = await claimed(nonlinear)
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
    const held = await hold(page, '"trash":[')
    await trash(page, id)
    await held.isHeld()
    await agent.call({ unclaim: { id, reason: null } })
    await (await nonlinear.asAgent('agent-b')).call({ claim: { id, anyway: false, with: [] } })
    held.go('on')
    await expect(page.locator('.toast')).toContainText('agent-b')
    await has(nonlinear, id).toBe({ claim: expect.objectContaining({ crew: 'agent-b' }) as never })
    await expect(row(page, id)).toBeVisible()
  })

  test('hears of a no: what somebody else does later isn’t taken for one’s own', async ({ nonlinear, openWindow }) => {
    const status = await statusNamed(nonlinear, 'To do')
    const done = await statusNamed(nonlinear, 'Done')
    const [first, second] = [await file(nonlinear.call, 'Dye the wool', { status, priority: 1 }), await file(nonlinear.call, 'Card the fleece', { status, priority: 2 })]
    // What is done goes out of sight.
    await nonlinear.call({ window: { set_pref: { key: 'view.team-1', value: { filter: [], groupBy: 'status', sortBy: 'priority', show: ['number'], finished: 'none' } } } })
    const page = await openWindow({ path: '/team/TST/issues', mayComplain: true })
    await expect(row(page, second)).toBeVisible()
    // Keys rest for a moment after the list has come.
    await page.waitForTimeout(500)
    const held = await hold(page, '"field":"status"')
    await row(page, first).focus()
    await page.keyboard.press('s')
    await choose(page, 'Done')
    held.go('no')
    await expect(page.locator('.toast')).toContainText('The test said no.')
    await row(page, first).focus()
    // A key that comes right behind it is meant for the one that has gone.
    await page.evaluate((next) => {
      window.addEventListener('focusin', ({ target }) => {
        if (!(target instanceof HTMLElement) || target.dataset['issue'] !== next) return
        setTimeout(() => {
          target.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true }))
          Object.assign(window, { hasPressed: true })
        })
      })
    }, second)
    await nonlinear.call({ edit: [{ what: { issue: first }, changes: [{ field: 'status', from: status, to: done }] }] })
    await expect(row(page, second)).toBeFocused()
    await page.waitForFunction(() => 'hasPressed' in window)
    await expect(page.locator('.pop')).toHaveCount(0)
  })
})

test.describe('a long list', () => {
  test.use({ issues: 300 })
  test('whoever comes back from an issue is where they were, far down', async ({ openWindow }) => {
    // The issue shows its pictures. The file of a made-up one isn't there, which a quick server says at once,
    // and going back stops one that is still on its way.
    const causes = [/^failed: \/v1\/blobs\/[0-9a-f]{64}$/, /^error: Failed to load resource: .* 404 \(Not Found\)$/]
    const page = await openWindow({ path: '/team/TST/issues', causes })
    const list = page.locator('[data-place]').filter({ has: page.locator('[data-issue]') }).first()
    await expect(row(page, 'TST-1').or(page.locator('[data-issue]')).first()).toBeVisible()
    await list.evaluate((one) => { one.scrollTop = 4_000 })
    await expect.poll(() => list.evaluate((one) => one.scrollTop)).toBe(4_000)
    const box = await list.boundingBox()
    if (!box) throw new Error('There is no list')
    // One in the middle of what shows.
    const id = await list.evaluate((one, middle) => {
      const its = [...one.querySelectorAll<HTMLElement>('[data-issue]')].find((line) => line.getBoundingClientRect().top > middle)
      return its?.dataset['issue'] ?? ''
    }, box.y + box.height / 2)
    expect(id).not.toBe('')
    await row(page, id).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => pathOf(page)).toBe(`/issue/${id}`)
    await page.goBack()
    await expect(row(page, id)).toBeFocused()
    await expect(row(page, id)).toBeInViewport({ ratio: 1 })
    expect(Math.abs((await list.evaluate((one) => one.scrollTop)) - 4_000)).toBeLessThan(2)
  })
})

test.describe('a board with many columns', () => {
  const COLUMNS = 24
  const names = Array.from({ length: COLUMNS }, (_, i) => `Step ${String(i + 1).padStart(2, '0')}`)
  /** A status for each step, with one issue in it, and the board at its first column. */
  async function many(nonlinear: Nonlinear, openWindow: Opens) {
    for (const name of names) await nonlinear.call({ owner: { add_status: { team: 'TST', name, kind: 'progress' } } } as never)
    const { teams } = await nonlinear.call({ window: 'basics' })
    const statuses = names.map((name) => teams[0]?.statuses.find((one) => one.name === name)?.id ?? 0)
    const ids: string[] = []
    for (const [i, status] of statuses.entries()) ids.push(await file(nonlinear.call, `Issue of ${names[i] ?? ''}`, { status }))
    const page = await openWindow({ path: '/team/TST/issues?view=board' })
    await expect(row(page, ids[0] ?? '')).toBeVisible()
    // The last ones are far away, and have no cards yet.
    await expect(row(page, ids.at(-1) ?? '')).toHaveCount(0)
    await expect(page.locator('.issue-column').filter({ has: page.getByRole('heading', { name: names.at(-1) ?? '' }) })).toHaveAttribute('data-far', 'true')
    await page.waitForTimeout(500)
    return { page, ids, first: ids[0] ?? '', last: ids.at(-1) ?? '' }
  }

  test('the arrows go over all of them, and back', async ({ nonlinear, openWindow }) => {
    const { page, ids, first, last } = await many(nonlinear, openWindow)
    await row(page, first).focus()
    for (const id of ids.slice(1)) {
      await page.keyboard.press('ArrowRight')
      await expect(row(page, id)).toBeFocused()
    }
    await expect(row(page, last)).toBeInViewport({ ratio: 1 })
    // Held down, faster than cards can come: it stops nowhere for good.
    await expect(async () => {
      await page.keyboard.press('ArrowLeft')
      await expect(row(page, first)).toBeFocused({ timeout: 20 })
    }).toPass({ intervals: [1] })
  })

  test('a card is carried to the last one with the keys, and keeps the focus', async ({ nonlinear, openWindow }) => {
    const { page, first } = await many(nonlinear, openWindow)
    await row(page, first).focus()
    await page.keyboard.down('Alt')
    for (let i = 1; i < COLUMNS; i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.up('Alt')
    await has(nonlinear, first).toBe({ status: names.at(-1) ?? '' })
    await expect(row(page, first)).toBeFocused()
    await expect(row(page, first)).toBeInViewport({ ratio: 1 })
  })

  test('a card is dragged to one that had no cards when the drag began', async ({ nonlinear, openWindow }) => {
    const { page, first, last } = await many(nonlinear, openWindow)
    await row(page, first).hover()
    await page.mouse.down()
    await page.mouse.move(500, 400, { steps: 6 })
    await page.locator('.issue-board').evaluate((board) => { board.scrollLeft = board.scrollWidth })
    await expect(row(page, last)).toBeVisible()
    const box = await row(page, last).boundingBox()
    if (!box) throw new Error('It isn’t there')
    await expect(async () => {
      await page.mouse.move(box.x + 40, box.y + box.height + 60, { steps: 4 })
      await expect(page.locator('[data-drop-target]').first()).toBeAttached({ timeout: 200 })
    }).toPass()
    await page.mouse.up()
    await has(nonlinear, first).toBe({ status: names.at(-1) ?? '' })
  })

  test('an issue that gets a status far away takes the focus along, and whoever comes back from it is there again', async ({ nonlinear, openWindow }) => {
    const { page, first } = await many(nonlinear, openWindow)
    await row(page, first).focus()
    await page.keyboard.press('s')
    await choose(page, names.at(-1) ?? '')
    await has(nonlinear, first).toBe({ status: names.at(-1) ?? '' })
    await expect(row(page, first)).toBeFocused()
    await expect(row(page, first)).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Enter')
    await expect(heading(page, `Issue of ${names[0] ?? ''}`)).toBeVisible()
    await page.goBack()
    await expect(row(page, first)).toBeFocused()
    await expect(row(page, first)).toBeInViewport({ ratio: 1 })
  })
})
