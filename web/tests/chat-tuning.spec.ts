import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, palettes } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// How a model is set, with made-up models: `gallery.html?only=chats`.

async function open(page: Page, hash: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'chats', mode: 'light', ...look })
  await page.goto('about:blank')
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}#${hash}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const press = async (page: Page, name: string | RegExp) => {
  await button(page, name).focus()
  await page.keyboard.press('Enter')
}
const tell = (page: Page, what: string, detail?: string) =>
  page.evaluate(([name, more]) => window.dispatchEvent(new CustomEvent(name ?? '', { detail: more })), [what, detail])
const did = (page: Page) => page.evaluate(() => (window as unknown as { did?: unknown[] }).did ?? [])
const small = (page: Page) => page.getByRole('dialog', { name: 'Model and how it is set' })
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true })

test('the small window has what the server lists for this model, and nothing else', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, 'Model: GPT-6.3-Astra, Medium, Fast')
  await expect(small(page)).toMatchAriaSnapshot(`
    - dialog "Model and how it is set":
      - button "GPT-6.3-Astra · Codex . Choose another model"
      - button "Reset"
      - heading "Effort" [level=3]
      - text: Medium
      - group "Effort":
        - slider "Effort"
      - heading "Fast" [level=3]
      - paragraph: Twice as fast. Uses more of your plan.
      - switch "Fast" [checked]
      - heading "Answers" [level=3]
      - radiogroup "Answers":
        - radio "Short"
        - radio "Normal" [checked]
        - radio "Long"
      - paragraph: This counts from your next message on.
      - status
      - button "Instructions for this chat…"
      - button "Use for new chats with GPT-6.3-Astra"
      - status
      - status
      - text: "Counts toward your plan. This week: 9% left"
  `)
  await expect(small(page)).not.toContainText('real money')
})

test('an effort is set with the arrow keys, says its name, and the button says it too', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, /^Model: /)
  await slider(page, 'Effort').focus()
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Medium')
  await page.keyboard.press('ArrowRight')
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'High')
  expect(await did(page)).toEqual([['tune', { tuning: { fast: true, effort: 'high' }, instructions: '' }]])
  await page.keyboard.press('Escape')
  await expect(button(page, 'Model: GPT-6.3-Astra, High, Fast')).toBeFocused()
})

test('“Reset” and “Use for new chats”', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, /^Model: GPT/)
  await press(page, 'Use for new chats with GPT-6.3-Astra')
  await expect(small(page)).toContainText('New chats with this model begin like this now.')
  await press(page, 'Reset')
  await expect(small(page)).not.toContainText('New chats with this model begin like this now.')
  await expect(page.getByRole('switch', { name: 'Fast' })).not.toBeChecked()
  expect(await did(page)).toEqual([['usual', { fast: true }], ['tune', { tuning: {}, instructions: '' }]])
})

test('a no stands in the window, and what the model has comes back', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await page.getByRole('radio', { name: 'Long' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('radio', { name: 'Long' })).toBeChecked()
  await tell(page, 'gallery-answer', 'That choice isn’t on the list. Look at the models again.')
  await expect(small(page)).toContainText('Not changed. That choice isn’t on the list. Look at the models again.')
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()
})

test('what costs real money is off, in sight, and changes only after the Mac’s own yes', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  await press(page, /^Model: Opus/)
  await expect(small(page)).toContainText('This is real money, also on a plan.')
  const fast = page.getByRole('switch', { name: 'Fast mode. This is real money, also on a plan.' })
  await expect(fast).not.toBeChecked()
  await fast.focus()
  await page.keyboard.press('Space')
  await expect(small(page)).toContainText('Say yes in the small window of the Mac. Nothing changes before that.')
  await expect(fast).not.toBeChecked()
  expect(await did(page)).toEqual([['money', { setting: 'fast_mode', isOn: true }]])
  await tell(page, 'gallery-answer')
  await expect(fast).toBeChecked()
  await expect(small(page)).not.toContainText('Say yes in the small window')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Model: Opus 5.6, High, Fast mode')).toBeVisible()
})

test('a no to what costs money is said there, and nothing has changed', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  await press(page, /^Model: Opus/)
  const credits = page.getByRole('switch', { name: 'Paid credits. This is real money, also on a plan.' })
  await credits.focus()
  await page.keyboard.press('Space')
  await expect(small(page)).toContainText('Say yes in the small window of the Mac.')
  // One question at a time.
  await page.getByRole('switch', { name: /^Fast mode/ }).focus()
  await page.keyboard.press('Space')
  expect(await did(page)).toEqual([['money', { setting: 'credits', isOn: true }]])
  await tell(page, 'gallery-answer', 'You said no in the window of the Mac.')
  await expect(small(page)).toContainText('Not changed. You said no in the window of the Mac.')
  await expect(small(page)).not.toContainText('Say yes in the small window')
  await expect(credits).not.toBeChecked()
})

test('what costs real money never goes along: not into new chats, and no “Reset” touches it', async ({ page }) => {
  await open(page, 'chats/code')
  await press(page, /^Model: Opus/)
  await page.getByRole('switch', { name: /^Fast mode/ }).focus()
  await page.keyboard.press('Space')
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowLeft')
  await press(page, 'Use for new chats with Opus 5.6')
  await press(page, 'Reset')
  await expect(page.getByRole('switch', { name: /^Fast mode/ })).toBeChecked()
  expect((await did(page)).slice(1)).toEqual([
    ['tune', { tuning: { fast_mode: true, effort: 'medium' }, instructions: '' }],
    ['usual', { effort: 'medium' }],
    ['tune', { tuning: { fast_mode: true }, instructions: '' }],
  ])
})

test('the instructions are a draft until they are saved', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await press(page, 'Instructions for this chat…')
  const text = page.getByRole('textbox', { name: 'Instructions for this chat' })
  await expect(text).toBeFocused()
  await page.keyboard.type('Answer briefly.')
  await page.keyboard.press('Escape')
  await press(page, /^Model: GPT/)
  await press(page, 'Go on writing the instructions…')
  await expect(text).toHaveValue('Answer briefly.')
  await press(page, 'Save')
  await tell(page, 'gallery-answer', 'They are too long. Make them shorter.')
  await expect(page.getByText('Not saved. They are too long. Make them shorter. What you wrote is still here.')).toBeVisible()
  await press(page, 'Save')
  await tell(page, 'gallery-answer')
  await expect(small(page)).toContainText('There are some')
  expect((await did(page)).at(-1)).toEqual(['tune', { tuning: { fast: true }, instructions: 'Answer briefly.' }])
})

test('a model that isn’t on the list any more says so, and another one can be chosen', async ({ page }) => {
  await open(page, 'chats/gone')
  await press(page, /^Model: A model that has gone/)
  await expect(small(page)).toContainText('This model isn’t on the list any more. Choose another one to go on.')
  await press(page, /Choose another model$/)
  await expect(page.getByRole('dialog', { name: 'Go on with another model' })).toBeVisible()
})

async function openFine(page: Page, look: Record<string, string> = {}) {
  const said = await open(page, 'chats/writes', look)
  await press(page, /^Model: Gemma/)
  await press(page, /^Everything there is to set… 9 more/)
  await expect(page.getByRole('dialog', { name: 'Tuning Gemma 27B' })).toBeVisible()
  // It has the same sliders, and fades away.
  await expect(small(page)).toHaveCount(0)
  return said
}

test('a number is set by typing and by the arrow keys, and outside of its limits it says what they are', async ({ page }) => {
  await openFine(page)
  const typed = page.getByRole('textbox', { name: 'Imagination, as a number' })
  await typed.fill('3')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A number from 0 to 2.')).toBeVisible()
  expect(await did(page)).toEqual([])
  await typed.fill('0.5')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A number from 0 to 2.')).toHaveCount(0)
  await expect(slider(page, 'Imagination')).toHaveValue('0.5')
  await slider(page, 'Imagination').focus()
  await page.keyboard.press('ArrowRight')
  await expect(typed).toHaveValue('0.52')
  expect(await did(page)).toEqual([0.5, 0.52].map((temperature) => ['tune', { tuning: { temperature }, instructions: '' }]))
})

test('a number is dragged, and sent once it is let go', async ({ page }) => {
  await openFine(page)
  const box = await page.locator('.fine-row').filter({ hasText: 'Imagination' }).locator('.slider-track').boundingBox()
  if (!box) throw new Error('There is no slider.')
  const at = (share: number) => [box.x + box.width * share, box.y + box.height / 2] as const
  await page.mouse.move(...at(0.6))
  await page.mouse.down()
  await page.mouse.move(...at(0.3), { steps: 5 })
  await page.mouse.move(...at(0.25), { steps: 5 })
  expect(await did(page)).toEqual([])
  await page.mouse.up()
  expect(await did(page)).toEqual([['tune', { tuning: { temperature: 0.5 }, instructions: '' }]])
})

test('a set of numbers is one press, and changing one of them makes it “My own”', async ({ page }) => {
  await openFine(page)
  const start = page.getByRole('radiogroup', { name: 'Start from' })
  await expect(start.getByRole('radio', { name: 'Imaginative' })).toBeChecked()
  await start.getByRole('radio', { name: 'Careful' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('textbox', { name: 'Imagination, as a number' })).toHaveValue('0.2')
  await page.getByRole('textbox', { name: 'Imagination, as a number' }).fill('0.3')
  await page.keyboard.press('Tab')
  await expect(start.getByRole('radio', { name: 'My own' })).toBeChecked()
  await press(page, 'Back to the model’s own')
  await expect(start.getByRole('radio', { name: 'Normal' })).toBeChecked()
  await press(page, 'Done')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Write to Gemma 27B' })).toBeFocused()
})

test('a free line is sent when it is left', async ({ page }) => {
  await openFine(page)
  await page.getByRole('textbox', { name: 'Stops at' }).fill('The end')
  await page.keyboard.press('Tab')
  expect(await did(page)).toEqual([['tune', { tuning: { temperature: 1.2, stop: 'The end' }, instructions: '' }]])
})

test('a model on this Mac: what is changed counts from its next start, and the chats that wait are named', async ({ page }) => {
  await open(page, 'mac')
  await expect(page.getByText('Running, for 2 chats. What you change counts from its next start.')).toBeVisible()
  await expect(button(page, 'Save and start again')).toBeDisabled()
  await page.getByRole('switch', { name: 'Looks at pictures' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('If it starts again now, “Names for wool colors” and “Warm grays” wait until it is back.')).toBeVisible()
  await press(page, 'Save')
  await press(page, 'Save and start again')
  expect(await did(page)).toEqual([false, true].map((again) => ['save', { again, changed: { pictures: true } }]))
  await press(page, 'Back to the usual')
  await expect(page.getByRole('textbox', { name: 'Keeps in mind, as a number' })).toHaveValue('32,000')
})

test('before a big model starts it says what it takes and who has to make room', async ({ page }) => {
  await open(page, 'big')
  const ask = page.getByRole('dialog', { name: 'Start Qwen 80B on this Mac?' })
  await expect(ask).toContainText('64 GB of memory, 18 GB free now')
  await expect(ask).toContainText('Ollama holds Qwen 32B, 20 GB in memory.')
  await expect(ask).toContainText('3 agents are working.')
  await press(page, 'Unload')
  await press(page, 'Use Gemma 27B')
  await press(page, 'Start it')
  expect(await did(page)).toEqual(['unload', 'other', 'start'])
})

const windows: [string, string | undefined, (page: Page, look: Record<string, string>) => Promise<unknown>][] = [
  ['the small window', '.popup', async (page, look) => { await open(page, 'chats/code', look); await press(page, /^Model: /) }],
  ['everything there is to set', '.dialog-frame', (page, look) => openFine(page, look)],
  ['a model on this Mac', undefined, (page, look) => open(page, 'mac', look)],
  ['before a big start', '.dialog-frame', (page, look) => open(page, 'big', look)],
]
for (const [name, inside, show] of windows) {
  test(`${name}: no barriers in any theme, and nothing cut off in the smallest window`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await show(page, { font: 'lexend' })
    await expectNothingCutOff(page, name)
    await expectBigEnough(page, inside === '.dialog-frame' ? '.dialog' : inside)
    for (const { theme, mode } of palettes) {
      await show(page, { theme, mode })
      await expectNoBarriers(page, inside)
    }
  })
}
