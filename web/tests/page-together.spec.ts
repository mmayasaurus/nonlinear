import type { Page } from '@playwright/test'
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
  await field(window).getByText('Their second paragraph.').click()
  await expect(field(window).getByText('And mine, says the agent.')).toBeVisible()

  // ⌘Z takes back what was typed here, and nothing of theirs.
  await window.keyboard.press('End')
  await window.keyboard.type(' Typed by mistake.')
  await window.keyboard.press('Meta+z')
  await expect(field(window)).not.toContainText('Typed by mistake.')
  await expect(field(window)).toContainText('A last line of theirs.')
  await window.reload()
  await expect(field(window)).toContainText('And mine, says the agent.')
  expect(await saved()).toContain('* a point\n* another\n')
})

test('a page is made of blocks by the keyboard, and saved as Markdown', async ({ nonlinear, openWindow }) => {
  const page = await make(nonlinear, 'Before.\n')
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
  await window.keyboard.press('Meta+Enter')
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
  await window.keyboard.press('Backspace')
  await window.keyboard.press('Shift+Alt+ArrowLeft')
  await window.keyboard.press('Meta+b')
  await expect.poll(async () => (await nonlinear.call(read(page))).text).toBe('- [ ] Count the **boxes**\n\nBefore.\n')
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
