import type { Page, Request } from '@playwright/test'
import { toEndOfLine, toEndOfText } from './keys.ts'
import { expect, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'

// A page that is written where it is read, on a real server, with an agent as the second writer.

const make = async (nonlinear: Nonlinear, text: string) =>
  nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Notes', text } })
const read = (page: number) => ({ page: { page, version: null, section: null } })
const field = (window: Page) => window.getByRole('textbox', { name: 'Notes, the text' })
const agentIn = async (nonlinear: Nonlinear, page: number) => {
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
  return async (change: (text: string) => string) => {
    const { text } = await agent.call(read(page))
    const answer = await agent.call({
      write_page: { page, text: change(text), section: null, from: null, start: null, take_out: false, append: false, beside: false, cuts: false },
    })
    expect(answer).toHaveProperty('done')
  }
}

test('what an agent writes shows beside the cursor, and the piece with the cursor waits', async ({ nonlinear, openWindow }) => {
  const page = await make(nonlinear, 'First paragraph.\n\nSecond paragraph.\n\n* a point\n* another\n')
  const saved = async () => (await nonlinear.call(read(page))).text
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  await field(window).getByText('First paragraph.').click()
  await window.keyboard.press('End')
  const write = await agentIn(nonlinear, page)

  // Another piece: it shows at once, and what is typed here stays.
  await write((text) => text.replace('Second', 'Their second'))
  await expect(field(window).getByText('Their second paragraph.')).toBeVisible()
  await window.keyboard.type(' And mine. ')
  await expect.poll(saved).toBe('First paragraph. And mine.\n\nTheir second paragraph.\n\n* a point\n* another\n')

  // The piece with the cursor: it waits until the cursor leaves, and then no word is lost.
  await write((text) => `${text.replace('And mine.', 'And mine, says the agent.')}\nA last line of theirs.\n`)
  await expect(field(window).getByText('A last line of theirs.')).toBeVisible()
  await expect(field(window).getByText('First paragraph. And mine.')).toBeVisible()
  // While that waits, what comes for another piece still shows.
  await write((text) => text.replace('A last line of theirs.', 'A last line of theirs, and one more thing.'))
  await expect(field(window).getByText('A last line of theirs, and one more thing.')).toBeVisible()
  await field(window).getByText('Their second paragraph.').click()
  await expect(field(window).getByText('And mine, says the agent.')).toBeVisible()

  // Both change one piece, and a third comes with the same answer. The question stands at the piece,
  // and the third shows although the cursor is still there.
  await window.keyboard.press('End')
  await write((text) => text.replace('Their second paragraph.', 'Their second paragraph, once more.'))
  await expect(field(window).getByText('Their second paragraph.', { exact: true })).toBeVisible()
  await window.keyboard.type(' My own words.')
  await write((text) => text.replace('* another', '* another point'))
  const question = window.getByRole('region', { name: 'You both changed this paragraph' })
  await expect(question).toBeVisible()
  await expect(field(window).getByText('another point')).toBeVisible()
  await expect(field(window)).toContainText('My own words.')
  const [first, asked, last] = await Promise.all([field(window).getByText('And mine, says the agent.'), question, field(window).getByText('a point', { exact: true })].map(async (one) => (await one.boundingBox())?.y ?? 0))
  expect(first ?? 0).toBeLessThan(asked ?? 0)
  expect(asked ?? 0).toBeLessThan(last ?? 0)

  // ⌘Z takes back what was typed here, and nothing of theirs.
  await field(window).getByText('A last line of theirs').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' Typed by mistake.')
  await window.keyboard.press('ControlOrMeta+z')
  await expect(field(window)).not.toContainText('Typed by mistake.')
  await expect(field(window)).toContainText('A last line of theirs, and one more thing.')
  // Another window has what was saved. To load this one anew would cut what is on its way.
  await expect.poll(saved).not.toContain('Typed by mistake.')
  const other = await openWindow({ path: `/docs?doc=${String(page)}` })
  await expect(field(other)).toContainText('And mine, says the agent.')
  await expect(field(other)).toContainText('My own words.')
  expect(await saved()).toContain('* a point\n* another point\n')
})

test('a page is made of blocks by the keyboard, and saved as Markdown', async ({ nonlinear, openWindow }) => {
  const page = await make(nonlinear, 'Before.\n')
  const invalid = await openWindow({ path: '/docs?doc=foo' })
  await expect(invalid.getByRole('heading', { name: 'Docs', level: 1 })).toBeVisible()
  await expect(invalid.getByRole('main')).toContainText('Notes')
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  await field(window).getByText('Before.').click()
  await window.keyboard.press('End')
  await window.keyboard.press('Enter')
  await window.keyboard.type('/check')
  await expect(window.getByRole('option', { name: 'Checklist' })).toHaveAttribute('aria-selected', 'true')
  await window.keyboard.press('Enter')
  await window.keyboard.type('Count the boxes')
  const box = field(window).getByRole('checkbox', { name: 'Done' })
  await expect(box).toHaveAttribute('aria-checked', 'false')
  await window.keyboard.press('ControlOrMeta+Enter')
  await expect(box).toHaveAttribute('aria-checked', 'true')
  await box.click()
  await expect(box).toHaveAttribute('aria-checked', 'false')
  await window.keyboard.press('Alt+Shift+ArrowUp')
  // Esc leaves the / as it is, and the page open.
  await window.keyboard.press('End')
  await window.keyboard.type(' /')
  await expect(window.getByRole('listbox', { name: 'Insert' })).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(window.getByRole('listbox')).toHaveCount(0)
  // The / and the blank before it.
  await window.keyboard.press('Backspace')
  await window.keyboard.press('Backspace')
  for (let left = 'boxes'.length; left > 0; left--) await window.keyboard.press('Shift+ArrowLeft')
  await window.keyboard.press('ControlOrMeta+b')
  await expect.poll(async () => (await nonlinear.call(read(page))).text).toBe('- [ ] Count the **boxes**\n\nBefore.\n')
  // Dragged by its grip, which also opens a menu when it is only pressed.
  await field(window).getByText('Count the').hover()
  const grip = await window.getByRole('button', { name: 'Change or move this block' }).boundingBox()
  const last = await field(window).getByText('Before.').boundingBox()
  if (!grip || !last) throw new Error('nothing to drag')
  await window.mouse.move(grip.x + 12, grip.y + 12)
  await window.mouse.down()
  await window.mouse.move(grip.x + 14, grip.y + 18, { steps: 4 })
  await window.mouse.move(last.x + 10, last.y + last.height - 2, { steps: 8 })
  await window.mouse.up()
  await expect.poll(async () => (await nonlinear.call(read(page))).text).toBe('Before.\n\n- [ ] Count the **boxes**\n')
})

test('a row goes where it is dragged, also before anybody wrote, and the grips go on afterwards', async ({ nonlinear, openWindow }) => {
  const page = await make(nonlinear, '| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |\n')
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const cell = (words: string) => field(window).getByText(words, { exact: true })
  const grip = window.getByRole('button', { name: 'Change or move this row' })
  const topAt = async (words: string) => {
    await cell(words).hover()
    return (await grip.boundingBox())?.y ?? 0
  }
  await cell('5').hover()
  const [from, to] = [await grip.boundingBox(), await cell('1').boundingBox()]
  if (!from || !to) throw new Error('nothing to drag')
  await window.mouse.move(from.x + 12, from.y + 12)
  await window.mouse.down()
  await window.mouse.move(from.x + 14, from.y + 6, { steps: 4 })
  await window.mouse.move(to.x + 6, to.y + 8, { steps: 8 })
  await window.mouse.up()
  await expect.poll(async () => (await nonlinear.call(read(page))).text).toMatch(/5 \| 6 \|\n\| 1 \| 2 \|\n\| 3 \| 4/)
  const first = await topAt('1')
  await expect.poll(() => topAt('3')).toBeGreaterThan(first)
  await grip.click()
  await expect(window.getByRole('menuitem', { name: 'Delete row' })).toBeVisible()
})

test.describe('lists of issues', () => {
  test.use({ issues: 5 })
  test('each list in a page shows its issues, and of very many the first twenty by themselves', async ({ nonlinear, openWindow }) => {
    const page = await make(nonlinear, Array.from({ length: 22 }, (_, i) => `List ${String(i + 1)}\n\n\`\`\`issues\nteam: TST\n\`\`\`\n`).join('\n'))
    const window = await openWindow({ path: `/docs?doc=${String(page)}` })
    const lists = window.getByRole('region', { name: 'Issues', exact: true })
    await expect(lists).toHaveCount(20)
    await expect(lists.first()).toContainText('TST-5')
    const others = window.getByRole('button', { name: 'Show issues', exact: true })
    await expect(others).toHaveCount(2)
    await others.last().click()
    await expect(lists).toHaveCount(21)
    await expect(lists.last()).toContainText('TST-5')
  })
})

test('a picture that is still on its way keeps its place while others write, and comes also after its page was left', async ({ nonlinear, openWindow }) => {
  const page = await make(nonlinear, 'First.\n\nMiddle.\n\nLast.\n')
  const other = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'Other', text: 'Something else.\n' } })
  const agentWrites = await agentIn(nonlinear, page)
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  let letGo: () => void = () => undefined
  let isHeld = Promise.resolve()
  const hold = () => { isHeld = new Promise((done) => { letGo = done }) }
  await window.route('**/v1/blobs', async (route) => {
    await isHeld
    await route.continue()
  })
  const paste = async () => {
    await field(window).getByText('Middle.').click()
    await field(window).evaluate((text) => {
      const has = new DataTransfer()
      has.items.add(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'image.png', { type: 'image/png' }))
      text.dispatchEvent(new ClipboardEvent('paste', { clipboardData: has, bubbles: true, cancelable: true }))
    })
  }
  const text = async () => (await nonlinear.call(read(page))).text
  hold()
  await paste()
  await agentWrites((now) => `On top.\n\n${now}`)
  await expect(field(window)).toContainText('On top.')
  expect(await text()).not.toContain('/file/')
  letGo()
  await expect.poll(text).toBe('On top.\n\nFirst.\n\nMiddle.\n\n![](/file/1)\n\nLast.\n')
  hold()
  await paste()
  await window.getByRole('row', { name: 'Other' }).click()
  await expect(window.getByRole('textbox', { name: 'Other, the text' })).toBeVisible()
  letGo()
  await expect.poll(text).toMatch(/Last\.\n\n!\[\]\(\/file\/2\)\n$/)
  expect((await nonlinear.call(read(other))).text).toBe('Something else.\n')
})

for (const { name, ...look } of looks) {
  test(`a page as it is written: ${name}`, async ({ nonlinear, openWindow }, testInfo) => {
    const id = await nonlinear.call({ create: { issue: { team: 'TST', title: 'Claims expire when an agent goes quiet', description: '', kind: null, priority: 0, area: null, status: null, project: null, parent: null, labels: [], outside: false, owners: [], due_on: null, touches: [], done_means: [], files: [] }, anyway: true } })
    const page = await make(nonlinear, `Some words.\n\n> [!note] A claim ends after 30 quiet minutes.\n\n## When it ends\n\n| When | Then |\n| --- | --- |\n| It is finished | It goes to review |\n\n- [x] 30 minutes\n- [ ] While the Mac sleeps\n\nStill missing: ${id}. See https://example.com\n`)
    const window = await openWindow({ path: `/docs?doc=${String(page)}`, ...look })
    await expect(field(window).getByRole('checkbox')).toHaveCount(2)
    await field(window).getByText('Some words.').click()
    await expect(window.getByRole('button', { name: 'Change or move this block' })).toBeVisible()
    await expectWellMade(window)
    await picture(window, testInfo.outputPath(`${name}.png`))
  })
}

test('a diagram is just a picture, and a mistake leaves the source editable', async ({ nonlinear, openWindow }) => {
  const fence = '\x60\x60\x60mermaid\n'
  const page = await make(nonlinear, fence + 'flowchart LR\n  A --> B\n\x60\x60\x60\n')
  const window = await openWindow({ path: '/docs?doc=' + String(page) })
  const diagram = window.getByRole('img', { name: 'Diagram', exact: true })
  await expect.poll(() => diagram.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await expect(window.locator('iframe[src="/diagram"]')).toHaveAttribute('sandbox', 'allow-scripts')
  await window.getByRole('button', { name: 'Edit diagram' }).click()
  const source = window.getByRole('textbox', { name: 'Mermaid diagram text' })
  await source.fill('not a diagram')
  await expect(window.getByText(/Check the diagram text/)).toBeVisible()
  await expect(source).toHaveValue('not a diagram')
  await expect.poll(async () => (await nonlinear.call(read(page))).text).toContain(fence + 'not a diagram')
})

test('a note follows a passage after new lines arrive without changing the page', async ({ nonlinear, openWindow }) => {
  const text = 'Above.\n\nA passage to keep.\n'
  const page = await make(nonlinear, text)
  const window = await openWindow({ path: '/docs?doc=' + String(page) })
  const paragraph = field(window).getByText('A passage to keep.')
  await paragraph.click()
  await window.keyboard.press(toEndOfText)
  await window.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+ArrowUp' : 'Control+Shift+Home')
  const bar = window.getByRole('toolbar', { name: 'Format' })
  await expect(bar).toBeVisible()
  await window.keyboard.press('Alt+Meta+m')
  const both = window.getByRole('textbox', { name: /Note on lines 1 to 3/ })
  await expect(both).toBeVisible()
  await expect(both).toBeFocused()
  await paragraph.click()
  await paragraph.selectText()
  await bar.getByRole('button', { name: 'Note' }).click()
  const fieldForNote = window.getByRole('textbox', { name: /Note on line 3/ })
  await expect(fieldForNote).toBeVisible()
  await expect(fieldForNote).toBeFocused()
  await fieldForNote.fill('Who checks this?')
  await window.getByRole('button', { name: 'Add note' }).click()
  const item = window.getByRole('list', { name: 'Notes' })
  await expect(item).toContainText('Who checks this?')
  expect((await nonlinear.call(read(page))).text).toBe(text)
  const write = await agentIn(nonlinear, page)
  await write((now) => 'Another line.\n\n' + now)
  await expect(item).toContainText('Line 5')
  const agent = await nonlinear.asAgent('agent-a')
  const [note] = await agent.call({ notes: { page } })
  if (!note) throw new Error('The agent can’t see the note.')
  await agent.call({ answer_note: { note: note.id, text: 'I checked it.', did: true, change_ref: '2' } })
  await window.getByRole('navigation').getByRole('link', { name: /^Inbox/ }).click()
  await window.getByRole('option', { name: /agent-a added a note or reply on a page/ }).click()
  await window.getByRole('link', { name: 'Open note' }).click()
  await expect(window.getByRole('list', { name: 'Discussion' })).toContainText('I checked it.')
  await paragraph.click()
  await paragraph.selectText()
  await expect(bar).toBeVisible()
  await window.keyboard.type('new words')
  await expect(field(window).getByText('new words', { exact: true })).toBeVisible()
})

test('a project’s first page is made with the button that says so, and begins with its name', async ({ nonlinear, openWindow }) => {
  const project = await nonlinear.call({
    owner: { add_project: { team: 'TST', name: 'Dye garden', goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } },
  })
  const window = await openWindow({ path: `/project/${String(project)}/pages` })
  await window.getByRole('main').getByRole('button', { name: 'New page' }).click()
  // Before the editor is open, Enter leads to the page as text. That saves the words just as they
  // were typed, and the line break at the end is the editor's.
  await expect(window.getByRole('textbox', { name: 'New page, the text' })).toBeVisible()
  await window.getByRole('textbox', { name: 'Page name' }).fill('Which plants we need')
  await window.keyboard.press('Enter')
  await window.keyboard.type('Woad for blue.')
  await expect.poll(async () => (await nonlinear.call({ page: { page: 1, version: null, section: null } })).text).toBe('Woad for blue.\n')
})

test('an older version never replaces an edit that is not on the screen', async ({ nonlinear, openWindow }) => {
  const id = await make(nonlinear, 'First words.\n')
  const write = await agentIn(nonlinear, id)
  await write(() => 'Second words.\n')
  const page = await openWindow({ path: `/docs?doc=${String(id)}` })
  await page.getByRole('button', { name: /^About this page/ }).click()
  const compares = (request: Request) => (request.postData() ?? '').includes('page_compare')
  const compared = page.waitForResponse((response) => compares(response.request()))
  // It opens with the version before the present one.
  await page.getByRole('button', { name: 'See all', exact: true }).click()
  const early = await (await compared).text()
  const back = page.getByRole('button', { name: 'Restore this version' })
  await expect(back).toBeEnabled()
  // The next comparison was still read before the edit, and the page and its versions after it.
  let isEarly = true
  await page.route('**/v1/call', (route) => isEarly && compares(route.request())
    ? route.fulfill({ contentType: 'application/json', body: early })
    : route.fallback())
  await write(() => 'Third words.\n')
  await expect(back).toBeDisabled()
  isEarly = false
  await write(() => 'Fourth words.\n')
  await expect(page.getByText('Fourth words.')).toBeVisible()
  await back.click()
  await expect.poll(async () => (await nonlinear.call(read(id))).text).toBe('First words.\n')
})

test('the_editing_bar_counts_from_the_start_and_stays_until_saved', async ({ nonlinear, openWindow }) => {
  const id = await make(nonlinear, 'First paragraph.\n\n## Later\n\nSecond paragraph.\n')
  const page = await openWindow({ path: `/docs?doc=${String(id)}`, mayComplain: true })
  const bar = page.locator('.page-foot')
  await expect(field(page)).toBeVisible()
  await expect(bar).toHaveCount(0)
  const first = field(page).getByText('First paragraph.')
  await first.click()
  await first.selectText()
  await expect(bar.getByRole('button', { name: '2 of 5 words' })).toBeVisible()
  // Collapse the selection before typing. End can scroll the window on a Mac.
  await page.keyboard.press('ArrowRight')
  await page.keyboard.type(' My words.')
  await expect.poll(async () => (await nonlinear.call(read(id))).text).toContain('First paragraph. My words.')
  await expect(bar.getByRole('button', { name: '7 words' })).toBeVisible()
  await expect(bar).toContainText('Saved')
  const write = await agentIn(nonlinear, id)
  await write((text) => text.replace('Second paragraph.', 'Second paragraph. Their words.'))
  await expect(bar.getByRole('button', { name: '9 words' })).toBeVisible()
  await expect(bar.getByRole('button', { name: /agent-a edited “Later”/ })).toBeVisible()
  await bar.getByRole('button', { name: /Compare changes.*2 words added, 0 removed/ }).click()
  const compare = page.getByRole('dialog', { name: 'Changes since you started editing' })
  await expect(compare).toContainText('My words.')
  await expect(compare).not.toContainText('Their words.')
  await page.keyboard.press('Escape')

  let refuse = true
  await page.route('**/v1/call', (route) => refuse && route.request().postData()?.includes('"write_page"')
    ? route.fulfill({ status: 400, json: { stand_down: null, message: 'The page changed. Try again.', detail: null, notice: null } })
    : route.fallback())
  await first.click()
  await page.keyboard.press(toEndOfLine)
  await page.keyboard.type(' Again.')
  await page.getByRole('button', { name: /^About this page/ }).focus()
  await expect(bar.getByRole('alert')).toContainText('The page changed. Try again.')
  await expect(field(page)).toContainText('Again.')
  refuse = false
  await bar.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await nonlinear.call(read(id))).text).toContain('My words. Again.')
  await expect.poll(async () => (await nonlinear.call(read(id))).text).toContain('Their words.')
  await expect(bar).toHaveCount(0)

  // The plain field keeps the draft on screen while another writer changes the page.
  await page.getByRole('button', { name: 'More about this page' }).click()
  await page.getByRole('menuitem', { name: 'Show as text' }).click()
  const plain = page.getByRole('textbox', { name: 'Notes, as text' })
  refuse = true
  const draft = 'A new line.\n' + await plain.inputValue()
  await plain.fill(draft)
  await write((text) => text.replace('Their words.', 'Another sentence.'))
  // The count comes a moment later and moves what stands beside it.
  await expect(bar.getByRole('button', { name: /Compare changes/ })).toBeVisible()
  await bar.getByRole('button', { name: 'agent-a edited “Later”' }).click()
  await expect(plain).toHaveValue(draft)
  await expect(plain).toBeFocused()
  expect(await plain.evaluate((field: HTMLTextAreaElement) => field.selectionStart)).toBe(draft.indexOf('Second paragraph.'))
})

test('a rename opens from the time below the title and puts back only the name', async ({ nonlinear, openWindow }) => {
  const id = await make(nonlinear, 'First words.\n')
  await nonlinear.call({ owner: { change_page: { page: id, change: { rename: { from: 'Notes', name: 'Later' } } } } })
  const page = await openWindow({ path: `/docs?doc=${String(id)}` })
  const facts = page.locator('.docs-page-facts')
  await expect(facts.getByRole('link', { name: 'you', exact: true })).toBeVisible()
  await facts.getByRole('button', { name: /Show versions/ }).click()
  await expect(page.locator('.docs-versions-says')).toContainText('Renamed from “Notes”')
  const write = await agentIn(nonlinear, id)
  await write(() => 'First words. More words.\n')
  await page.getByRole('button', { name: 'Restore previous name' }).click()
  await expect(field(page)).toContainText('More words.')
})

test('the last line stays above the editing bar at phone width', async ({ nonlinear, openWindow }) => {
  const id = await make(nonlinear, '## **Earlier section**\n\nOld **text**.\n\n' + 'A paragraph.\n\n'.repeat(43) + 'Last line.\n')
  const page = await openWindow({ path: `/docs?doc=${String(id)}` })
  await page.setViewportSize({ width: 375, height: 612 })
  await field(page).getByText('Last line.').click()
  await page.keyboard.press(toEndOfText)
  await page.keyboard.type(' Here.')
  const bar = page.locator('.page-foot')
  await expect(bar.getByRole('button', { name: '93 words' })).toBeVisible()
  await expect(bar.getByText(/characters/)).toBeHidden()
  await expect.poll(() => bar.evaluate((foot) => {
    const caret = window.getSelection()?.getRangeAt(0).getBoundingClientRect()
    return !!caret && caret.height > 0 && caret.top >= 0 && caret.bottom <= foot.getBoundingClientRect().top
  })).toBe(true)
  await expect.poll(() => bar.evaluate((foot) => {
    const offset = getComputedStyle(document.documentElement).getPropertyValue('--toasts-above')
    return window.innerHeight - 20 - Number.parseFloat(offset) <= foot.getBoundingClientRect().top + 1
  })).toBe(true)
  await bar.getByRole('button', { name: /Compare changes/ }).click()
  const comparison = page.getByRole('dialog', { name: 'Changes since you started editing' })
  await expect(comparison.locator('[data-changed]')).toHaveCount(2)
  await expect(comparison.locator('[data-changed]').last()).toContainText('Here.')
  await page.keyboard.press('Escape')
  await bar.getByRole('button', { name: '93 words' }).click()
  await expect(page.getByRole('dialog', { name: 'Word count' })).toContainText('tokens')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await bar.click({ button: 'right' })
  const setting = 'Word count while editing'
  await page.getByText(setting, { exact: true }).click()
  await expect(bar.getByRole('button', { name: '93 words' })).toHaveCount(0)
  const preferences = await openWindow({ path: '/preferences/docs' })
  const count = preferences.getByRole('switch', { name: setting })
  await expect(count).not.toBeChecked()
  await count.press('Space')
  await expect(bar.getByRole('button', { name: '93 words' })).toBeVisible()
  const write = await agentIn(nonlinear, id)
  await write((text) => text.replace('Old **text**.', 'Updated **text**.'))
  const changed = field(page).locator('p').filter({ hasText: 'Updated text.' })
  await expect(changed).not.toBeInViewport()
  await bar.getByRole('button', { name: 'agent-a edited “Earlier section”' }).click()
  await expect(changed).toBeInViewport()
})
