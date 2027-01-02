import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, heldIn, MOST, paste, pointAt, sayHeld, twoPalettes, wear } from './gallery.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'
import { isOnlySlow } from './said.ts'

// Chats with made-up models and no server: `gallery.html?only=chats`. Everything is done with
// the keys alone, unless a test is about the pointer.

const BIG = { width: 1440, height: 900 }
const SMALL = { width: 960, height: 640 }

async function open(page: Page, hash: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'chats', mode: 'light', ...look })
  // Another place after the # alone wouldn't load it anew.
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
/** What the page was asked to do, by its handlers. */
const did = (page: Page) => page.evaluate(() => (window as unknown as { did?: unknown[] }).did ?? [])
/** The made-up server says yes, or says no with these words. Only with `wait`. */
const answer = (page: Page, no?: string) => tell(page, 'gallery-answer', no)
const chat = (page: Page, name: string) => page.getByRole('region', { name: `Chat: ${name}` })
const field = (page: Page) => page.getByRole('textbox', { name: /^Write to/ })
const choose = async (page: Page, name: string, line: string | RegExp) => {
  await press(page, `More about ${name}`)
  await page.getByRole('menuitem', { name: line }).focus()
  await page.keyboard.press('Enter')
}
const which = (page: Page) => page.getByRole('searchbox', { name: 'Which model?' })
const option = (page: Page, name: string | RegExp) => page.getByRole('option', { name })
/** How far it is from the end of what was said, in pixels. */
const toEnd = (page: Page) =>
  page.getByRole('group', { name: 'What was said' }).evaluate((one) => Math.round(one.scrollHeight - one.scrollTop - one.clientHeight))

test('Show more reaches the last file changed by a reply', async ({ page }) => {
  const errors = await open(page, 'chats/second', { changed: '1' })
  await press(page, /405 files changed/)
  const files = page.getByRole('list', { name: 'Changed files' }).getByRole('listitem')
  await expect(files).toHaveCount(12)
  await press(page, 'Show 100 more')
  await press(page, 'Show 100 more')
  expect(await did(page)).toEqual([])
  await press(page, 'Show 100 more')
  await expect(files).toHaveCount(312)
  await press(page, 'Show 93 more')
  await expect(files.last()).toContainText('file-405.ts')
  expect(await did(page)).toEqual([['turn files', 300], ['turn files', 400]])
  await press(page, 'Show fewer')
  await expect(files).toHaveCount(12)
  expect(errors).toEqual([])
})

// ---------------------------------------------------------------- A new chat

test('Enter in “New chat” starts the model that was used last', async ({ page }) => {
  const said = await open(page, 'chats/second')
  await press(page, 'New chat')
  await expect(which(page)).toBeFocused()
  await expect(option(page, /^GPT-6.3-Astra/)).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toContainText('Start GPT-6.3-Astra')
  await page.keyboard.press('Enter')
  await expect(chat(page, 'New chat')).toBeVisible()
  expect(await did(page)).toEqual([['new', { model: 5, tuning: null, isTab: false }]])
  expect(said).toEqual([])
})

test('typing finds a model by its name, its account and its company, and the arrows choose', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  for (const [typed, count] of [['gemma', 1], ['account 2', 2], ['anthropic', 4], ['openai', 2], ['gpu-box', 1]] as const) {
    await which(page).fill(typed)
    await expect(page.getByRole('option')).toHaveCount(count)
  }
  await which(page).fill('anthropic')
  await expect(page.getByRole('option')).toHaveCount(4)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { selected: true })).toHaveText(/Sonnet 5.6/)
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['new', { model: 2, tuning: null, isTab: false }]])
})

test('what isn’t there is said, and Enter starts nothing', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  await which(page).pressSequentially('nobody')
  await expect(page.getByText('No model is found for “nobody”.')).toBeVisible()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('an account that isn’t signed in stands last, and its line signs in', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  const last = page.getByRole('option').last()
  await expect(last).toContainText('Work plan')
  await expect(last).toContainText('Not signed in')
  await which(page).fill('work plan')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['sign in', { account: { program: 'codex', account: 3 } }]])
})

test('a press on “Sign in…” signs in, also if its line is marked already', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  await which(page).fill('work plan')
  await expect(page.getByRole('option')).toHaveAttribute('aria-selected', 'true')
  await pointAt(page, page.getByText('Sign in…'))
  await page.mouse.down()
  await page.mouse.up()
  expect(await did(page)).toEqual([['sign in', { account: { program: 'codex', account: 3 } }]])
})

test('each limit of a plan says what is left, the tightest first, or that nobody knows', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  const group = (name: string) => page.getByRole('group', { name })
  await expect(group('Claude, account 1')).toContainText(/This week, all models: 38% left.*5 hours: 88% left/)
  await expect(group('Claude, account 2')).toContainText('What is left: Not known')
  await expect(group('Codex')).toContainText('This week: 9% left')
  await expect(group('Ollama')).toContainText('Costs money by use')
})

test('“Work in a project” is available only in the trial app when no model can do it here', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  const work = page.getByRole('radio', { name: /Work in a project/ })
  await expect(work).toBeDisabled()
  await expect(page.getByRole('dialog')).toContainText('Available only in the trial app')
})

test('May I? sends the owner to the Mac without giving the page a yes or losing a draft', async ({ page }) => {
  const said = await open(page, 'chats/second', { may: '1' })
  await field(page).fill('Allow once')
  await expect(page.getByText('May I?', { exact: true })).toBeVisible()
  await expect(button(page, /^Allow/)).toHaveCount(0)
  await press(page, 'Review request…')
  expect(await did(page)).toEqual([['work pane', null]])
  await expect(field(page)).toBeFocused()
  const mode = button(page, 'Project access…')
  expect(await mode.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(28)
  await press(page, 'Project access…')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('Allow once')
  expect(said).toEqual([])
})

test('a model is set before its chat begins, and a no stands in the window', async ({ page }) => {
  await open(page, 'chats', { wait: '1' })
  await press(page, 'New chat')
  await press(page, 'Medium')
  await page.getByRole('slider', { name: 'Effort' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(button(page, 'High')).toBeVisible()
  await press(page, 'Start GPT-6.3-Astra')
  await answer(page, 'All programs are busy. Close one, and try again.')
  await expect(page.getByRole('dialog', { name: 'New chat' })).toContainText('Not started. All programs are busy. Close one, and try again.')
  expect(await did(page)).toEqual([['new', { model: 5, tuning: { effort: 'high' }, isTab: false }]])
})

test('a list of more than three choices in “New chat” goes by the keys', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  await which(page).fill('sonnet')
  await expect(page.getByRole('option')).toHaveCount(2)
  await press(page, 'High')
  const tone = page.getByRole('button', { name: /Tone/ })
  await tone.focus()
  await page.keyboard.press('Enter')
  const list = page.getByRole('listbox', { name: 'Tone' })
  await expect(list.getByRole('option')).toHaveCount(4)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(list).toHaveCount(0)
  await expect(tone).toContainText('Brief')
  // It chose there, and started nothing.
  expect(await did(page)).toEqual([])
  // The keys come back a moment after the list has gone. Before that, nobody hears `Esc`.
  await expect(tone).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(tone).toHaveCount(0)
  await press(page, 'Start Sonnet 5.6')
  expect(await did(page)).toEqual([['new', { model: 2, tuning: { tone: 'brief' }, isTab: false }]])
})

for (const isTurnedOff of [true, false]) {
  test(`“New chat” shows a paid switch that is usually on, and it can be turned off there: ${isTurnedOff ? 'turned off' : 'left on'}`, async ({ page }) => {
    await open(page, 'chats')
    await press(page, 'New chat')
    await which(page).fill('sonnet 2')
    await expect(page.getByRole('option')).toHaveCount(1)
    const fast = page.getByRole('switch', { name: 'Fast mode. This is real money, also on a plan.' })
    await expect(fast).toBeChecked()
    // Only a setting that starts on can be changed here.
    await expect(page.getByRole('dialog').getByRole('switch')).toHaveCount(1)
    // Another setting takes nothing away from it.
    await press(page, 'Low')
    await page.getByRole('slider', { name: 'Effort' }).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    await expect(fast).toBeChecked()
    if (isTurnedOff) {
      await fast.focus()
      await page.keyboard.press('Space')
      await expect(fast).not.toBeChecked()
      await expect(page.getByRole('tooltip')).toHaveText('You can’t turn this back on while starting a chat.')
      await page.keyboard.press('Space')
      await expect(fast).not.toBeChecked()
    }
    await press(page, 'Start Sonnet 5.6')
    expect(await did(page)).toEqual([['new', { model: 4, tuning: { effort: 'medium', ...(isTurnedOff && { fast_mode: false }) }, isTab: false }]])
    const foot = page.locator('.chat-foot')
    if (isTurnedOff) await expect(foot).not.toContainText('Fast mode')
    else await expect(foot).toContainText('Fast mode is on. This is real money, also on a plan.')
  })
}

test('“New chat” keeps what was set for each model, also after a look at another one', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  await which(page).fill('sonnet 2')
  await expect(page.getByRole('option')).toHaveCount(1)
  const fast = page.getByRole('switch', { name: 'Fast mode. This is real money, also on a plan.' })
  await fast.focus()
  await page.keyboard.press('Space')
  await expect(fast).not.toBeChecked()
  await which(page).fill('astra')
  await expect(fast).toHaveCount(0)
  await press(page, 'Medium')
  await page.getByRole('slider', { name: 'Effort' }).focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(button(page, 'High')).toBeVisible()
  await which(page).fill('sonnet 2')
  await expect(fast).not.toBeChecked()
  await which(page).fill('astra')
  await expect(button(page, 'High')).toBeVisible()
  await which(page).fill('sonnet 2')
  await press(page, 'Start Sonnet 5.6')
  expect(await did(page)).toEqual([['new', { model: 4, tuning: { fast_mode: false }, isTab: false }]])
  await expect(page.locator('.chat-foot')).not.toContainText('Fast mode')
})

test('nothing is open yet: one press starts a chat, and without a model it says where they come from', async ({ page }) => {
  await open(page, 'chats')
  await expect(page.getByRole('heading', { name: 'Start a chat' })).toBeVisible()
  await press(page, /^Gemma 27B/)
  await expect(chat(page, 'New chat')).toBeVisible()
  await open(page, 'chats', { none: '1' })
  await press(page, 'Every model…')
  await expect(page.getByText('There is no model yet.')).toBeVisible()
})

// ---------------------------------------------------------------- Talking

test('Enter sends the words, Shift and Enter makes a line, and the draft goes once the server has it', async ({ page }) => {
  const said = await open(page, 'chats/second', { wait: '1' })
  await field(page).focus()
  await page.keyboard.type('One')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('Two')
  await field(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await field(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 })
  expect(await did(page)).toEqual([])
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('One\nTwo')
  // A second Enter is no second message.
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['say', { words: 'One\nTwo', files: [] }]])
  await answer(page, 'The Mac’s disk is full. Make room, and send it again.')
  await expect(chat(page, 'A second opinion')).toContainText('Not sent. The Mac’s disk is full. Make room, and send it again. What you wrote is still here.')
  await expect(field(page)).toHaveValue('One\nTwo')
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toBeFocused()
  await expect(page.locator('.said-owner').last()).toContainText('One\nTwo')
  expect(said).toEqual([])
})

test('the words appear as they come, what is finished gets its format, and Stop keeps what had come', async ({ page }) => {
  await open(page, 'chats/writes')
  const last = page.locator('.said-model').last()
  await tell(page, 'gallery-words', '\n\n**Bold** words, and\n\nthe *next* par')
  await expect(last.locator('strong')).toHaveText('Bold')
  // This one can still change.
  await expect(last.locator('.said-coming')).toHaveText('the *next* par')
  await expect(last).toHaveAttribute('aria-busy', 'true')
  await press(page, 'Stop')
  await expect(last.locator('em')).toHaveText('next')
  await expect(page.getByRole('status').filter({ hasText: 'Stopped here' })).toContainText('What had come is kept.')
  await expect(field(page)).toBeFocused()
  await press(page, 'Ask again')
  expect(await did(page)).toEqual(['stop', 'ask again'])
})

test('the page follows the words only while it is at the end', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'chats/writes')
  for (let i = 0; i < 30; i++) await tell(page, 'gallery-words', `\n\nPart ${String(i)} of it.`)
  await expect.poll(() => toEnd(page)).toBe(0)
  await page.getByRole('group', { name: 'What was said' }).hover()
  await page.mouse.wheel(0, -400)
  await expect.poll(() => toEnd(page)).toBeGreaterThan(200)
  const top = () => page.getByRole('group', { name: 'What was said' }).evaluate((one) => one.scrollTop)
  await expect(async () => {
    const before = await top()
    await page.evaluate(() => new Promise(requestAnimationFrame))
    expect(await top()).toBe(before)
  }).toPass()
  const before = await top()
  await tell(page, 'gallery-words', '\n\nMore of it.\n\nAnd more.')
  await expect(page.getByText('And more.')).toBeAttached()
  expect(await top()).toBe(before)
  // At the end again it goes along again.
  await page.getByRole('group', { name: 'What was said' }).focus()
  await page.keyboard.press('End')
  await expect.poll(() => toEnd(page)).toBe(0)
  await tell(page, 'gallery-words', '\n\nThe very last.\n\nOne.')
  await expect(page.getByText('The very last.')).toBeInViewport()
})

test('older messages come in above, and what one reads stays where it is', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'chats/old')
  const list = page.getByRole('group', { name: 'What was said' })
  await list.evaluate((one) => { one.scrollTop = 0 })
  const first = page.getByText('Question 1: which color is that?')
  const at = async () => Math.round((await first.boundingBox())?.y ?? 0)
  const button_ = button(page, 'Show what was said before')
  const [before, height] = [await at(), (await button_.boundingBox())?.height ?? 0]
  await button_.click()
  await expect(page.getByText('Older words 1')).toBeAttached()
  await expect(button_).toHaveCount(0)
  // The button itself has gone from above it.
  expect(Math.abs((await at()) - before)).toBeLessThanOrEqual(height + 20)
})

for (const [what, text] of [
  ['many short parts', Array.from({ length: 2_500 }, (_, i) => `Part ${String(i)} has a **word** in bold and \`some code\` in it, and more.\n\n`).join('')],
  ['one line of 200 KB', 'word '.repeat(40_000)],
] as const) {
  test(`an answer of 200 KB doesn’t make the page stand still: ${what}`, { tag: '@clock' }, async ({ page }, { annotations }) => {
    await open(page, 'chats/writes')
    // It comes in 50 pieces, as fast as the page takes them.
    const longest = await page.evaluate(async (all) => {
      let longest = 0
      const size = Math.ceil(all.length / 50)
      for (let at = 0; at < all.length; at += size) {
        const began = performance.now()
        window.dispatchEvent(new CustomEvent('gallery-words', { detail: all.slice(at, at + size) }))
        await new Promise(requestAnimationFrame)
        await new Promise((done) => setTimeout(done))
        longest = Math.max(longest, performance.now() - began)
      }
      return longest
    }, text)
    annotations.push({ type: 'at the most', description: `${String(Math.round(longest))} ms` })
    expect(longest).toBeLessThan(MOST)
    await expect.poll(() => toEnd(page)).toBeLessThan(5)
    // What was read already stays as it is when the answer is over, and isn't read again.
    const parts = page.locator('.said-model').last().locator('.said-parts > .markdown')
    const [first, count] = [await parts.first().elementHandle({ timeout: 1000 }).catch(() => null), await parts.count()]
    const end = await page.evaluate(async () => {
      const began = performance.now()
      window.dispatchEvent(new CustomEvent('gallery-end'))
      await new Promise(requestAnimationFrame)
      await new Promise((done) => setTimeout(done))
      return performance.now() - began
    })
    annotations.push({ type: 'its end', description: `${String(Math.round(end))} ms` })
    expect(end).toBeLessThan(MOST)
    await expect(page.locator('.said-coming')).toHaveCount(0)
    if (count > 1) expect(await first?.evaluate((one) => one === [...document.querySelectorAll('.said-model')].at(-1)?.querySelector('.markdown'))).toBe(true)
    else expect(what).toContain('one line')
    await expect(field(page)).toBeEditable()
  })
}

test('an answer with code, a table, HTML and a picture is only text with a format', async ({ page }) => {
  await open(page, 'chats/code')
  const last = page.locator('.said-model').last()
  await expect(last.locator('pre')).toContainText('fn claims() -> usize {')
  await expect(last.getByRole('table')).toBeVisible()
  await expect(last.locator('img')).toHaveCount(0)
  await expect(last).toContainText('is only text')
})

test('copying either message gives its original words, including Markdown', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (text: string) => { (window as unknown as { copied: string }).copied = text; return Promise.resolve() } },
    })
  })
  await open(page, 'chats/code')
  await press(page, 'Copy reply')
  await expect(page.getByText('Copied')).toBeVisible()
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
  expect(copied).toContain('Three things, and then you are **done**:')
  expect(copied).toContain('| agent-a | yes |')
  await press(page, 'Copy your message')
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe('How do I test a claim?')
})

test('VoiceOver hears an answer once, when it is whole', async ({ page }) => {
  await open(page, 'chats/writes')
  const heard = page.locator('.chat-main > [role=status]')
  await tell(page, 'gallery-words', 'Deep Kale,')
  await expect(page.locator('.said-coming')).toContainText('Deep Kale,')
  await expect(heard).toHaveText('')
  await tell(page, 'gallery-words', ' **Rain Barrel**.')
  await tell(page, 'gallery-end')
  await expect(heard).toHaveText(/^Gemma 27B: Moss Hour,.* Juniper, Deep Kale, Rain Barrel\.$/)
})

test('VoiceOver hears an answer also if it is whole when it comes, and nothing of one without words', async ({ page }) => {
  await open(page, 'chats/second')
  const heard = page.locator('.chat-main > [role=status]')
  await expect(heard).toHaveText('')
  await tell(page, 'gallery-comes', 'All of it **at once**.')
  await expect(heard).toHaveText('GPT-6.3-Astra: All of it at once.')
  await field(page).focus()
  await page.keyboard.type('More?')
  await page.keyboard.press('Enter')
  await expect(heard).toHaveText('GPT-6.3-Astra is writing.')
  await press(page, 'Stop')
  await expect(button(page, 'Stop')).toHaveCount(0)
  await expect(heard).toHaveText('')
})

for (const [how, height] of [['with room for all of it', 900], ['with less room than it needs then', 420]] as const) {
  test(`older messages fill the room above a short talk, and what one reads stays where it is: ${how}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height })
    await open(page, 'chats/short')
    const first = page.getByText('And this one?')
    expect(await toEnd(page)).toBe(0)
    const before = (await first.boundingBox())?.y ?? 0
    await press(page, 'Show what was said before')
    // The time beside each message takes a line. In the low window the top of the older line is clipped.
    await expect(page.getByText('Older words 6')).toBeInViewport({ ratio: height === 420 ? 0.9 : 1 })
    expect(Math.abs(((await first.boundingBox())?.y ?? 0) - before)).toBeLessThanOrEqual(1)
    const reads = page.getByRole('group', { name: 'What was said' })
    expect(await reads.evaluate((one) => one.scrollHeight > one.clientHeight)).toBe(height < 900)
  })
}

test('only the words that were sent go out of the line, and what was written after them stays', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await field(page).focus()
  await page.keyboard.type('First question')
  await page.keyboard.press('Enter')
  await page.keyboard.type(' and more')
  await answer(page)
  await expect(field(page)).toHaveValue(' and more')
  await expect(field(page)).toBeFocused()
})

// ---------------------------------------------------------------- Presses, and where the focus goes

/** Which chat, what is pressed there, what that asks for, and whether the button stays. */
const presses: [string, string, string, boolean?][] = [
  ['runs', 'Continue', 'continue'],
  ['runs', 'Ask again', 'ask again'],
  ['stuck', 'Try again', 'continue'],
  ['missing', 'Try again', 'continue'],
  ['notes', 'Try again', 'continue', true],
  ['unsent', 'Send now', 'continue'],
  ['failed', 'Ask again', 'ask again'],
  ['writes', 'Stop', 'stop'],
  ['line', 'Cancel', 'stop', true],
  ['old', 'Show what was said before', 'older'],
]
for (const [name, what, asks, stays = false] of presses) {
  test(`“${what}” in “${name}” asks for just that, its no is in sight, and the focus is never nowhere`, async ({ page }) => {
    await open(page, `chats/${name}`, { wait: '1' })
    await press(page, what)
    expect(await did(page)).toEqual([asks])
    await answer(page, 'The disk is full.')
    const no = page.getByText('The disk is full.')
    await expect(no).toHaveCount(1)
    await expect(no).toBeInViewport({ ratio: 1 })
    await press(page, what)
    await expect(no).toHaveCount(0)
    await answer(page)
    expect(await did(page)).toEqual([asks, asks])
    if (!stays) await expect(button(page, what)).toHaveCount(0)
    const reads = page.getByRole('group', { name: 'What was said' })
    await expect(asks === 'older' ? reads : stays ? button(page, what) : field(page)).toBeFocused()
  })
}

test('“Show all of it” leaves the focus with what was said', async ({ page }) => {
  await open(page, 'chats/second')
  await field(page).fill(Array.from({ length: 6 }, (_, i) => `Part ${String(i)} ${'a'.repeat(4000)}`).join('\n'))
  await field(page).focus()
  await page.keyboard.press('Enter')
  await press(page, 'Show all of it')
  await expect(button(page, 'Show all of it')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'What was said' })).toBeFocused()
})

test('Stop can be pressed while something else is on its way', async ({ page }) => {
  await open(page, 'chats/writes', { wait: '1' })
  await choose(page, 'Names for wool colors', 'Move to Trash')
  await press(page, 'Stop')
  expect(await did(page)).toEqual([['trash', 2], 'stop'])
  await answer(page, 'The trash is locked.')
  await expect(page.getByText('Not in Trash. The trash is locked.')).toBeInViewport({ ratio: 1 })
})

test('a new chat has the keyboard at once', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, 'New chat')
  await expect(which(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(chat(page, 'New chat')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.type('Hello you')
  await expect(field(page)).toHaveValue('Hello you')
})

test('a chat that was found has the keyboard at once', async ({ page }) => {
  await open(page, 'chats/second,runs')
  await press(page, 'All chats')
  await page.keyboard.type('green yarn')
  await expect(page.getByRole('listbox', { name: 'Chats with “green yarn”' }).getByRole('option')).toHaveCount(3)
  await page.keyboard.press('Enter')
  await expect(chat(page, 'Names for wool colors')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(field(page)).toBeFocused()
})

test('a model on “Start a chat” leads into the line of its chat', async ({ page }) => {
  await open(page, 'chats', { wait: '1' })
  await press(page, /^GPT-6.3-Astra/)
  await answer(page)
  await expect(chat(page, 'New chat')).toBeVisible()
  await expect(field(page)).toBeFocused()
})

test('what goes by itself with the focus in it gives it to the line to write in', async ({ page }) => {
  // The answer is over, and “Stop” with it.
  await open(page, 'chats/writes')
  await button(page, 'Stop').focus()
  await tell(page, 'gallery-end')
  await expect(button(page, 'Stop')).toHaveCount(0)
  await expect(field(page)).toBeFocused()

  // The words are gone, and an answer is still being written: nothing is there to send.
  await open(page, 'chats/writes', { wait: '1' })
  await field(page).fill('And ten for gray.')
  await field(page).press('Enter')
  await button(page, 'Send').focus()
  await answer(page)
  await expect(button(page, 'Send')).toHaveCount(0)
  await expect(field(page)).toBeFocused()
})

for (const [what, holds] of [['the button that asked', 'Ask a model that sees pictures…'], ['“Send”', 'Send']] as const) {
  test(`once the picture went to another model, the focus is in the line and not nowhere: from ${what}`, async ({ page }) => {
    await open(page, 'chats/yarn', { wait: '1' })
    await press(page, 'Ask a model that sees pictures…')
    await expect(which(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // The window gives the focus back first.
    await expect(button(page, 'Ask a model that sees pictures…')).toBeFocused()
    await button(page, holds).focus()
    await answer(page)
    await expect(page.getByRole('list', { name: 'Goes along' })).toHaveCount(0)
    await expect(field(page)).toBeFocused()
  })
}

test('the last file that is left out leaves the focus in the line', async ({ page }) => {
  await open(page, 'chats/charts')
  await press(page, 'Leave out numbers.csv')
  await expect(page.getByRole('listitem').filter({ hasText: 'chart-2.png' })).toBeFocused()
  await press(page, 'Leave out chart-2.png')
  await expect(page.getByRole('list', { name: 'Goes along' })).toHaveCount(0)
  await expect(field(page)).toBeFocused()
})

for (const [name, what] of [['New chat', 'Models'], ['All chats', 'All chats']] as const) {
  test(`Tab leads into the list of “${name}”, and one sees that`, async ({ page }) => {
    await page.setViewportSize(SMALL)
    await open(page, 'chats/second')
    await press(page, name)
    await expect(page.getByRole('searchbox')).toBeFocused()
    await page.keyboard.press('Tab')
    const list = page.getByRole('listbox', { name: what })
    await expect(list).toBeFocused()
    await expect(list).toHaveCSS('outline-style', 'solid')
  })
}

// ---------------------------------------------------------------- “New chat”, and a slow server

test('a second Enter in “New chat” asks for no second chat', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, 'New chat')
  await expect(which(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  expect(await did(page)).toHaveLength(1)
})

test('a no to a new chat stands on the page if its window is closed', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, 'New chat')
  await expect(which(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await answer(page, 'The disk is full.')
  await expect(page.getByText('Not started. The disk is full.')).toBeInViewport({ ratio: 1 })
  await press(page, 'New chat')
  await expect(page.getByText('Not started. The disk is full.')).toHaveCount(1)
})

test('a late yes to “New chat” closes nothing else, and takes the focus from nobody', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, 'New chat')
  await expect(which(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await press(page, 'All chats')
  const find = page.getByRole('searchbox', { name: 'Find a chat by its words' })
  await expect(find).toBeFocused()
  await page.keyboard.type('green')
  await answer(page)
  await expect(chat(page, 'New chat')).toHaveCount(1)
  await expect(find).toBeFocused()
  await expect(find).toHaveValue('green')
})

test('whoever closed “New chat” keeps the focus when the chat comes late', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, 'New chat')
  await expect(which(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'New chat')).toBeFocused()
  await answer(page)
  await expect(chat(page, 'New chat')).toBeVisible()
  await expect(button(page, 'New chat')).toBeFocused()
})

for (const [name, line] of [['New chat', 'Which model?'], ['All chats', 'Find a chat by its words']] as const) {
  test(`one Esc closes “${name}”, also with something typed`, async ({ page }) => {
    await open(page, 'chats/second')
    await press(page, name)
    await expect(page.getByRole('searchbox', { name: line })).toBeFocused()
    await page.keyboard.type('g')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(button(page, name)).toBeFocused()
  })
}

// ---------------------------------------------------------------- Files

test('files go along, one can be left out, and what a model doesn’t take is said before sending', async ({ page }) => {
  await open(page, 'chats/charts')
  await press(page, 'Leave out numbers.csv')
  await expect(page.getByRole('list', { name: 'Goes along' }).getByRole('listitem')).toHaveCount(1)
  await field(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['say', { words: 'And like this?', files: ['chart-2.png'] }]])

  await open(page, 'chats/yarn')
  const here = chat(page, 'Which name fits')
  await expect(here).toContainText('Gemma 27B reads text only. The picture can’t go along.')
  await field(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await press(page, 'Leave the picture out')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['say', { words: 'Which of them fits this one?', files: [] }]])
})

test('nothing is sent before all files are here, and none that was refused goes missing without a word', async ({ page }) => {
  await open(page, 'chats/slow')
  await field(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await button(page, 'Send').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Not before the files are here')
  await expect(chat(page, 'Files on their way')).toContainText('On its way')
  await expect(chat(page, 'Files on their way')).toContainText('It is larger than 25 MB.')
  await press(page, 'Leave out film.mov')
  await field(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await button(page, 'Send').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Leave out the file that didn’t get here')
  await press(page, 'Leave out plan.pdf')
  await field(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['say', { words: 'What is in them?', files: ['notes.txt'] }]])
})

test('“Ask a model that sees pictures…” says which ones do, and the words and the picture go along', async ({ page }) => {
  await open(page, 'chats/yarn', { wait: '1' })
  await press(page, 'Ask a model that sees pictures…')
  const list = page.getByRole('dialog', { name: 'Ask a model that sees pictures' })
  await expect(option(page, /^Opus 5.6/).first()).toContainText('Sees pictures')
  await expect(option(page, /^Gemma 27B/)).toContainText('Reads text only')
  // Nobody knows it of this one, so nothing is said.
  await expect(option(page, /^Qwen 480B/)).not.toContainText(/pictures|text only/)
  await expect(list.getByRole('option', { selected: true })).toContainText('Sees pictures')
  await expect(list).toContainText('What you wrote and the picture go along.')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['ask too', { model: 1, words: 'Which of them fits this one?', files: ['yarn.jpg'] }]])
  // They stay until the server has them.
  await expect(field(page)).toHaveValue('Which of them fits this one?')
  await answer(page, 'The disk is full.')
  await expect(page.getByText('Not asked. The disk is full.')).toBeInViewport({ ratio: 1 })
  await press(page, 'Ask a model that sees pictures…')
  await expect(list).toBeVisible()
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(field(page)).toHaveValue('')
  await expect(page.getByRole('list', { name: 'Goes along' })).toHaveCount(0)
})

test('a picture that is pasted into the line goes along, and a text stays a text', async ({ page }) => {
  await open(page, 'chats/second')
  await field(page).focus()
  const paste = (words?: string) =>
    page.evaluate((text) => {
      const data = new DataTransfer()
      if (text === undefined) data.items.add(new File(['x'], 'shot.png', { type: 'image/png' }))
      else data.setData('text/plain', text)
      return document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }))
    }, words)
  expect(await paste()).toBe(false)
  await expect(page.getByRole('list', { name: 'Goes along' })).toContainText('.png')
  expect(await paste('words')).toBe(true)
  await expect(page.getByRole('list', { name: 'Goes along' }).getByRole('listitem')).toHaveCount(1)
})

test('files that are let go over a chat go along with that chat, and a folder doesn’t', async ({ page }) => {
  await open(page, 'chats/second,runs')
  const taken = await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'plan.txt', { type: 'text/plain' }))
    const over = document.querySelectorAll('.chat')[1]
    const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
    over?.dispatchEvent(event)
    return event.defaultPrevented
  })
  expect(taken).toBe(true)
  await expect(chat(page, 'How a claim runs out').getByRole('list', { name: 'Goes along' })).toContainText('plan.txt')
  await expect(chat(page, 'A second opinion').getByRole('list', { name: 'Goes along' })).toHaveCount(0)
})

test('a file that comes to a chat while Nonlinear is away isn’t added, and the window says so', async ({ page }) => {
  await open(page, 'chats/second,runs')
  await tell(page, 'gallery-off')
  // The page has to have heard of it, or it takes the file, and rightly.
  await expect(chat(page, 'A second opinion').getByRole('button', { name: 'Add a file' })).toBeDisabled()
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'plan.txt', { type: 'text/plain' }))
    document.querySelector('.chat')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  await expect(page.getByText('The file wasn’t added')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Goes along' })).toHaveCount(0)
  expect(await did(page)).toEqual([])
})

test('what is let go or pasted in a small window isn’t for the chat behind it', async ({ page }) => {
  const along = page.getByRole('list', { name: 'Goes along' })
  await open(page, 'chats/writes')
  await press(page, /^Model: /)
  await press(page, 'Instructions for this chat…')
  await expect(page.getByRole('textbox', { name: 'Instructions for this chat' })).toBeFocused()
  await paste(page, ['shot.png'], '.tune-text textarea')
  await press(page, 'Back')
  await press(page, /^Everything there is to set…/)
  await expect(page.getByRole('dialog', { name: 'Tuning Gemma 27B' })).toBeVisible()
  const letGo = (at: string) =>
    page.evaluate((where) => {
      const data = new DataTransfer()
      data.items.add(new File(['x'], 'plan.txt', { type: 'text/plain' }))
      return ['dragover', 'drop'].map((kind) => {
        const event = new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: data })
        document.querySelector(where)?.dispatchEvent(event)
        // Or the web view would leave the page and open the file.
        return event.defaultPrevented
      })
    }, at)
  expect(await letGo('.fine-row')).toEqual([true, true])
  expect(await letGo('.veil')).toEqual([true, true])
  await press(page, 'Done')
  expect(await did(page)).toEqual([])
  await expect(along).toHaveCount(0)
})

test('while an answer is written, one more message can be sent', async ({ page }) => {
  await open(page, 'chats/writes')
  await expect(button(page, 'Send')).toHaveCount(0)
  await field(page).fill('And ten for gray.')
  await expect(button(page, 'Stop')).toBeVisible()
  await field(page).press('Enter')
  expect(await did(page)).toEqual([['say', { words: 'And ten for gray.', files: [] }]])
})

// ---------------------------------------------------------------- When something comes in between

const troubles: [string, string, string, string[]][] = [
  ['runs', 'How a claim runs out', 'Stopped here', ['Continue', 'Ask again']],
  ['letter', 'Thank-you letter', 'You’ve reached the limit for Claude, account 2', ['Ask again', 'Go on with another model…']],
  ['phone', 'Colors for the phone', 'Sign in to Codex with your plan', ['Sign in…', 'Ask again', 'Go on with another model…']],
  ['stuck', 'Warm grays', 'Gemma 27B can’t go on yet', ['Try again', 'Its settings…', 'Go on with another model…']],
  ['missing', 'Without its program', 'Codex isn’t on this Mac', ['Try again', 'Go on with another model…']],
  ['failed', 'One that failed', 'Opus 5.6 couldn’t finish', ['Ask again', 'Go on with another model…']],
  ['unsent', 'One that wasn’t sent', 'Not sent yet', ['Send now', 'Go on with another model…']],
  ['notes', 'Release notes', 'gpu-box doesn’t answer', ['Try again', 'Go on with another model…']],
  ['line', 'Error wording', 'Waits for gpu-box. Next up.', ['Cancel']],
]
for (const [name, title, says, actions] of troubles) {
  test(`${says}: it says so where the answer would go on, and what can be done`, async ({ page }) => {
    await open(page, `chats/${name}`)
    const card = chat(page, title).locator('.halt')
    await expect(card).toContainText(says)
    await expect(card.getByRole('button')).toHaveText([...actions, ''])
  })
}

test('while nothing can be sent, what was written stays, and the button says why', async ({ page }) => {
  await open(page, 'chats/letter')
  await field(page).focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await expect(field(page)).toHaveValue('Warmer, please. She knitted it herself.')
  await button(page, 'Send').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Not before the plan starts again')
})

test('a chat goes on with another model, and what was written stays', async ({ page }) => {
  await open(page, 'chats/letter')
  await press(page, 'Go on with another model…')
  await which(page).fill('gemma')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(button(page, /^Model: Gemma 27B/)).toBeVisible()
  await expect(field(page)).toHaveValue('Warmer, please. She knitted it herself.')
  await expect(field(page)).toBeFocused()
  expect(await did(page)).toEqual([['model', 6]])
})

test('a model that is starting says so, and one can write already', async ({ page }) => {
  await open(page, 'chats/starts')
  const here = chat(page, 'Names for yarns')
  await expect(here).toContainText('Gemma 27B is starting')
  await expect(here).toContainText('Last time that took 25 seconds.')
  await expect(here).toContainText('Waits until it’s ready')
  await expect(field(page)).toBeEditable()
})

test('the line below says where the words go, and never more than somebody knows', async ({ page }) => {
  const foot = page.locator('.chat-foot')
  for (const [name, says] of [
    ['second', 'Nonlinear asks the program to answer without tools. Counts toward your plan.'],
    ['stuck', 'Stays on this Mac. Just talks, and costs nothing.'],
    ['checklist', 'Runs on gpu-box. What you write goes there. Just talks. It can’t open files or run anything.'],
    ['notes', 'Runs on gpu-box. What you write goes there. Nothing goes anywhere else while it’s away.'],
    ['money', 'Runs at Ollama. What you write goes there, and it counts toward your account there. Just talks. It can’t open files or run anything. Costs money by use.'],
  ] as const) {
    await open(page, `chats/${name}`)
    if (name === 'second') await expect(foot.locator(':scope > div').filter({ hasText: /\S/ })).toHaveText([says, 'Codex · This week · 9% left'])
    else await expect(foot).toHaveText(says)
  }
  // Only what the server says today.
  await open(page, 'chats/stuck', { plain: '1' })
  await expect(foot).toHaveText('Runs on this Mac. Just talks. It can’t open files or run anything. May cost money.')
  // A switch that nobody lists any more is on.
  await open(page, 'chats/paid')
  await expect(foot).toContainText('“fast_mode” is on. This may cost money, also on a plan.')
})

test('where nobody said whether a model costs money, the list says that it may', async ({ page }) => {
  await open(page, 'chats', { plain: '1' })
  await expect(button(page, /^Gemma 27B/)).toContainText('May cost money.')
  await press(page, 'New chat')
  await expect(page.getByRole('group', { name: 'On this Mac' })).toContainText('May cost money')
  await expect(page.getByRole('dialog')).not.toContainText('Costs nothing')
})

test('“Sign in…” can be read with the pointer on its line, too', async ({ page }) => {
  await open(page, 'chats')
  await press(page, 'New chat')
  await expect(option(page, /^Work plan/)).toBeVisible()
  await pointAt(page, page.getByText('Not signed in'))
  await expect(option(page, /^Work plan/)).toHaveAttribute('data-hovered', 'true')
  const color = (what: string) => page.locator(what).evaluate((one) => getComputedStyle(one).color)
  expect(await color('.pick-sign-in')).toBe(await color('.pick-off .pick-name'))
})

// ---------------------------------------------------------------- The menu

test('a chat is renamed where its name stands, and a no keeps what was written', async ({ page }) => {
  const said = await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Rename')
  const name = page.getByRole('textbox', { name: 'Name of this chat' })
  await expect(name).toBeFocused()
  await page.keyboard.type('Who wins')
  await page.keyboard.press('Enter')
  await answer(page, 'That name is too long. Make it shorter.')
  await expect(page.getByText('Not renamed. That name is too long. Make it shorter.')).toBeVisible()
  await expect(name).toHaveValue('Who wins')
  await name.press('Enter')
  await answer(page)
  await expect(page.getByRole('heading', { name: 'Who wins' })).toBeVisible()
  await expect(button(page, 'More about Who wins')).toBeFocused()
  expect(said).toEqual([])
})

test('Esc takes the old name back', async ({ page }) => {
  await open(page, 'chats/second')
  await choose(page, 'A second opinion', 'Rename')
  await page.getByRole('textbox', { name: 'Name of this chat' }).fill('Something else')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'A second opinion' })).toBeVisible()
  expect(await did(page)).toEqual([])
})

test('a name that was refused isn’t sent again by leaving it, and Esc ends the no as well', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Rename')
  const name = page.getByRole('textbox', { name: 'Name of this chat' })
  await expect(name).toBeFocused()
  await page.keyboard.type('Who wins')
  await page.keyboard.press('Enter')
  await answer(page, 'That name is too long.')
  const no = page.getByText('Not renamed. That name is too long.')
  await expect(no).toBeVisible()
  await field(page).focus()
  expect(await did(page)).toEqual([['rename', 'Who wins']])
  await expect(name).toHaveValue('Who wins')
  await expect(no).toBeVisible()
  // Enter asks again, and so does leaving it with another name.
  await name.press('Enter')
  await answer(page, 'That name is too long.')
  await name.fill('Who')
  await field(page).focus()
  expect(await did(page)).toEqual([['rename', 'Who wins'], ['rename', 'Who wins'], ['rename', 'Who']])
  await answer(page, 'That name is too short.')
  await name.press('Escape')
  await expect(page.getByRole('heading', { name: 'A second opinion' })).toBeVisible()
  await expect(page.getByText('Not renamed.')).toHaveCount(0)
  await choose(page, 'A second opinion', 'Rename')
  await expect(name).toHaveValue('A second opinion')
  await expect(page.getByText('Not renamed.')).toHaveCount(0)
  await page.keyboard.press('Escape')
})

test('a no to a new name still comes if Esc was pressed before it', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Rename')
  await expect(page.getByRole('textbox', { name: 'Name of this chat' })).toBeFocused()
  await page.keyboard.type('Who wins')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await answer(page, 'The disk is full.')
  await expect(page.getByText('Not renamed. The disk is full.')).toBeInViewport({ ratio: 1 })
})

test('“Rename” opens nothing any more if somebody went somewhere else meanwhile', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, 'More about A second opinion')
  await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible()
  await page.evaluate(() => {
    const line = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((one) => one.textContent.includes('Rename'))
    // As soon as the menu is gone, and before it has given the focus back.
    new MutationObserver((_, watch) => {
      if (document.querySelector('[role=menu]')) return
      watch.disconnect()
      document.querySelector<HTMLElement>('.chat-write textarea')?.focus()
    }).observe(document.body, { childList: true, subtree: true })
    line?.click()
  })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await button(page, 'More about A second opinion').focus()
  await expect(page.getByRole('textbox', { name: 'Name of this chat' })).toHaveCount(0)
  await expect(button(page, 'More about A second opinion')).toBeFocused()
})

test('what is typed right after “Rename” is the new name, and none of it is lost', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, 'More about A second opinion')
  await page.getByRole('menuitem', { name: 'Rename' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Who wins')
  const name = page.getByRole('textbox', { name: 'Name of this chat' })
  await expect(name).toHaveValue('Who wins')
  await expect(name).toBeFocused()
  await field(page).focus()
  await expect(page.getByRole('heading', { name: 'Who wins' })).toBeVisible()
  expect(await did(page)).toEqual([['rename', 'Who wins']])
})

test('“Go on renaming” goes on at the end of what was written, also for the letters that come at once', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Rename')
  const name = page.getByRole('textbox', { name: 'Name of this chat' })
  await expect(name).toBeFocused()
  await page.keyboard.type('Who')
  await page.keyboard.press('Enter')
  await page.keyboard.type(' wins')
  // Another chat, and back: what was written is still a draft. The focus isn't in the chat that
  // goes, or the keys would rest for a moment.
  await button(page, 'New chat').focus()
  await page.evaluate(() => { window.location.hash = 'chats/runs' })
  await expect(chat(page, 'How a claim runs out')).toBeVisible()
  await page.evaluate(() => { window.location.hash = 'chats/second' })
  await press(page, 'More about A second opinion')
  await page.getByRole('menuitem', { name: 'Go on renaming' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.type(' here')
  await expect(name).toHaveValue('Who wins here')
  await expect(name).toBeFocused()
})

test('to the trash and back', async ({ page }) => {
  await open(page, 'chats/second')
  await choose(page, 'A second opinion', 'Move to Trash')
  await expect(chat(page, 'A second opinion')).toHaveCount(0)
  await expect(page.getByText('“A second opinion” is in Trash')).toBeVisible()
  await press(page, 'Put it back')
  await expect(chat(page, 'A second opinion')).toBeVisible()
  expect(await did(page)).toEqual([['trash', 1], ['put back', 1]])
})

test('a chat that goes late leaves the focus on the page', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Move to Trash')
  await expect(button(page, 'More about A second opinion')).toBeFocused()
  await answer(page)
  await expect(chat(page, 'A second opinion')).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('“Make an issue from this” hands on the words and saves nothing, and another model is asked in a chat of its own', async ({ page }) => {
  await open(page, 'chats/second')
  await choose(page, 'A second opinion', 'Make an issue from this')
  await choose(page, 'A second opinion', 'Ask another model too…')
  await which(page).fill('gemma')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([
    ['issue', { title: 'A second opinion', description: '> And if the first one stops answering?\n\nGPT-6.3-Astra:\n\nThen its claim should run out by itself, and the next one gets it.' }],
    ['ask too', { model: 6 }],
  ])
})

test('a late yes to a new name takes the focus from nobody who writes', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Rename')
  await expect(page.getByRole('textbox', { name: 'Name of this chat' })).toBeFocused()
  await page.keyboard.type('Who wins')
  await page.keyboard.press('Enter')
  await field(page).focus()
  await page.keyboard.type('Hello')
  await answer(page)
  await expect(page.getByRole('heading', { name: 'Who wins' })).toBeVisible()
  await page.keyboard.type(' there')
  await expect(field(page)).toHaveValue('Hello there')
  await expect(field(page)).toBeFocused()
})

test('what is written on in the name after Enter stays, and Esc ends it for good', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await choose(page, 'A second opinion', 'Rename')
  const name = page.getByRole('textbox', { name: 'Name of this chat' })
  await expect(page.getByRole('textbox', { name: 'Name of this chat' })).toBeFocused()
  await page.keyboard.type('Who wins')
  await page.keyboard.press('Enter')
  await page.keyboard.type(' in the end')
  await answer(page)
  await expect(name).toHaveValue('Who wins in the end')
  await expect(name).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'More about Who wins')).toBeFocused()
  // Begun anew, and the yes to the old one comes only now.
  await choose(page, 'Who wins', 'Rename')
  await answer(page)
  await expect(name).toBeFocused()
  expect(await did(page)).toEqual([['rename', 'Who wins'], ['rename', 'Who wins in the end']])
})

for (const [how, no] of [['a yes', undefined], ['a no', 'The disk is full.']] as const) {
  test(`a name that is written on after Enter is saved by leaving it: after ${how}`, async ({ page }) => {
    await open(page, 'chats/second', { wait: '1' })
    await choose(page, 'A second opinion', 'Rename')
    const name = page.getByRole('textbox', { name: 'Name of this chat' })
    await expect(name).toBeFocused()
    await page.keyboard.type('Who wins')
    await page.keyboard.press('Enter')
    await page.keyboard.type(' in the end')
    await field(page).focus()
    await page.keyboard.type('Hello')
    await answer(page, no)
    await expect.poll(() => did(page)).toEqual([['rename', 'Who wins'], ['rename', 'Who wins in the end']])
    await answer(page)
    await expect(page.getByRole('heading', { name: 'Who wins in the end' })).toBeVisible()
    await expect(name).toHaveCount(0)
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveValue('Hello')
  })
}

// ---------------------------------------------------------------- Finding one

test('a chat is found by its words, and Enter opens it', async ({ page }) => {
  const said = await open(page, 'chats/second')
  await press(page, 'All chats')
  await expect(page.getByRole('option').first()).toContainText('Open')
  await page.keyboard.type('green yarn')
  await expect(page.getByRole('listbox', { name: 'Chats with “green yarn”' }).getByRole('option')).toHaveCount(3)
  await expect(page.locator('.chat-find-line mark').first()).toHaveText('green')
  await expect(page.getByRole('dialog')).toContainText('3 chats. 1 more is in Trash.')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(chat(page, 'Names for yarns')).toBeVisible()
  expect(said).toEqual([])
})

test('“All chats” begins anew each time, also after a search', async ({ page }) => {
  await open(page, 'chats/second')
  const search = page.getByRole('searchbox', { name: 'Find a chat by its words' })
  await press(page, 'All chats')
  await page.keyboard.type('green yarn')
  await expect(page.getByRole('option')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await press(page, 'All chats')
  await expect(search).toHaveValue('')
  await expect(page.getByRole('dialog').getByRole('status')).not.toContainText('Searching')
  await expect(page.getByRole('option').first()).toContainText('Open')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([['open', 1]])
})

test('with the pointer, a tab opens for the chosen result or the chosen new model', async ({ page }) => {
  await page.setViewportSize(SMALL)
  await open(page, 'chats/second', { tabs: '1' })
  await button(page, 'All chats').click()
  await page.getByText('Open in a tab', { exact: true }).click()
  await option(page, /^Names for wool colors/).click()
  expect(await did(page)).toEqual([['open as a tab', 2]])
  await button(page, 'All chats').click()
  await expect(page.getByRole('checkbox', { name: 'Open in a tab' })).not.toBeChecked()
  await page.keyboard.press('Escape')
  await button(page, 'New chat').click()
  await option(page, /^GPT-6.3-Astra/).click()
  await button(page, 'Start chat in a tab').click()
  expect(await did(page)).toEqual([['open as a tab', 2], ['new', { model: 5, tuning: null, isTab: true }]])
})

test('a search that was refused says why, and doesn’t go on searching for ever', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, 'All chats')
  await page.keyboard.type('g')
  await answer(page, 'A search can have 200 letters at most. Look for fewer words.')
  const box = page.getByRole('dialog')
  await expect(box).toContainText('Not searched. A search can have 200 letters at most. Look for fewer words.')
  await expect(box).not.toContainText('Searching…')
  // What stands there was found for other words, so Enter opens none of it.
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
  await page.keyboard.type('r')
  await expect(box).toContainText('Searching…')
  await expect(box).not.toContainText('Not searched.')
})

for (const isTab of [false, true]) {
  for (const [name, does] of [['All chats', [isTab ? 'open as a tab' : 'open', 1]], ['New chat', ['new', { model: 5, tuning: null, isTab }]]] as const) {
    test(`with the keys in the list of “${name}” itself, ${isTab ? 'Shift and Enter opens a tab' : 'Enter opens a chat'}`, async ({ page }) => {
      await page.setViewportSize(SMALL)
      await open(page, 'chats/second', { tabs: '1' })
      await press(page, name)
      await expect(page.getByRole('searchbox')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('listbox')).toBeFocused()
      await page.keyboard.press(isTab ? 'Shift+Enter' : 'Enter')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(await did(page)).toEqual([does])
    })
  }
}

// The clock stands still, so that Enter comes right after the change also on a busy Mac.
for (const [name, line, goes, first, then] of [
  ['All chats', 'Find a chat by its words', ['gallery-chat-goes', '1'], 'A second opinion', ['open', 2]],
  ['New chat', 'Which model?', ['gallery-model-goes', '5'], 'GPT-6.3-Astra', ['new', { model: 6, tuning: null, isTab: false }]],
] as const) {
  test(`“${name}”: Enter waits if somebody else just took the marked line away`, async ({ page }) => {
    await page.clock.install()
    await open(page, 'chats/writes')
    await press(page, name)
    await expect(page.getByRole('searchbox', { name: line })).toBeFocused()
    await expect(option(page, new RegExp(`^${first}`))).toHaveCount(1)
    await page.clock.pauseAt(Date.now() + 60_000)
    await tell(page, goes[0], goes[1])
    await expect(async () => {
      await page.clock.runFor(8)
      await expect(option(page, new RegExp(`^${first}`))).toHaveCount(0, { timeout: 50 })
    }).toPass({ intervals: [5] })
    await page.keyboard.press('Enter')
    expect(await did(page)).toEqual([])
    await page.clock.runFor(1_000)
    await page.keyboard.press('Enter')
    expect(await did(page)).toEqual([then])
  })
}

test('each chat has the sign of where its model runs', async ({ page }) => {
  await open(page, 'chats/second')
  await press(page, 'All chats')
  const sign = async (name: string) => page.getByRole('option', { name: new RegExp(`^${name}`) }).locator('.mark').first().evaluate((one) => one.outerHTML)
  const [cloud, here, computer, company] = [await sign('A second opinion'), await sign('Warm grays'), await sign('Release checklist'), await sign('What the cloud costs')]
  expect(company).toBe(cloud)
  expect(new Set([cloud, here, computer]).size).toBe(3)
})

/** Opens the list from the menu of the small window, and picks a model by its name. */
const goOnWith = async (page: Page, name: string) => {
  await press(page, /^Model: /)
  await press(page, /Choose another model$/)
  const list = page.getByRole('dialog', { name: 'Go on with another model' })
  await expect(which(page)).toBeFocused()
  await which(page).fill(name)
  await expect(list.getByRole('option')).not.toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(list).toHaveCount(0)
}

test('of two models picked one after the other the last one counts', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  await goOnWith(page, 'Astra')
  await goOnWith(page, 'Gemma')
  expect(await did(page)).toEqual([['model', 5]])
  await answer(page)
  await expect.poll(() => did(page)).toEqual([['model', 5], ['model', 6]])
  await answer(page)
  await expect(button(page, /^Model: Gemma 27B/)).toBeVisible()
  expect(await did(page)).toHaveLength(2)
})

test('a second model follows the first even after leaving the chat', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  await goOnWith(page, 'Astra')
  await goOnWith(page, 'Gemma')
  await button(page, 'New chat').focus()
  await page.evaluate(() => { window.location.hash = 'chats/runs' })
  await expect(chat(page, 'How a claim runs out')).toBeVisible()
  await answer(page)
  await expect.poll(() => did(page)).toEqual([['model', 5], ['model', 6]])
  await answer(page)
  await page.evaluate(() => { window.location.hash = 'chats/code' })
  await expect(button(page, /^Model: Gemma 27B/)).toBeVisible()
})

test('the model that a chat had can be picked again while another one is on its way', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  await goOnWith(page, 'Astra')
  await press(page, /^Model: /)
  await press(page, /Choose another model$/)
  const list = page.getByRole('dialog', { name: 'Go on with another model' })
  await list.getByRole('option').filter({ hasText: 'Astra' }).click()
  const go = button(page, 'Go on with GPT-6.3-Astra')
  await go.focus()
  await expect(page.getByRole('tooltip')).toHaveText('It is chosen already')
  await list.getByRole('option').filter({ hasText: 'Opus 5.6' }).first().click()
  await press(page, 'Go on with Opus 5.6')
  await answer(page)
  await expect.poll(() => did(page)).toEqual([['model', 5], ['model', 1]])
  await answer(page)
  await expect(button(page, /^Model: Opus 5.6/)).toBeVisible()
})

test('after a no to the first model the last one still goes out', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  await goOnWith(page, 'Astra')
  await goOnWith(page, 'Gemma')
  await answer(page, 'It isn’t on the list.')
  await expect.poll(() => did(page)).toEqual([['model', 5], ['model', 6]])
  await answer(page, 'The disk is full.')
  await expect(page.getByText('It stays with this model. The disk is full.')).toBeInViewport({ ratio: 1 })
  expect(await did(page)).toHaveLength(2)
})

test('while one chat with another model begins, the list says why no second one can', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  for (const isFirst of [true, false]) {
    await choose(page, 'A second opinion', 'Ask another model too…')
    await expect(which(page)).toBeFocused()
    await which(page).fill('gemma')
    await expect(page.getByRole('option')).toHaveCount(1)
    await page.keyboard.press('Enter')
    if (isFirst) await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  expect(await did(page)).toHaveLength(1)
  await button(page, 'Ask Gemma 27B too').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Not before the last one has begun')
  await answer(page)
  await button(page, 'Ask Gemma 27B too').focus()
  await page.keyboard.press('Enter')
  expect(await did(page)).toHaveLength(2)
})

test('“Go on with another model” begins on another one, and the chat’s own says why it is off', async ({ page }) => {
  await open(page, 'chats/letter')
  await press(page, 'Go on with another model…')
  const list = page.getByRole('dialog', { name: 'Go on with another model' })
  await expect(list.getByRole('option', { selected: true })).not.toContainText('This chat’s')
  await list.getByRole('option').filter({ hasText: 'This chat’s' }).click()
  const go = button(page, 'Go on with Sonnet 5.6')
  await go.focus()
  await expect(page.getByRole('tooltip')).toHaveText('This chat has it already')
  await page.keyboard.press('Enter')
  await expect(list).toBeVisible()
  expect(await did(page)).toEqual([])
})

test('until the answer is here it says that it is searching, and Enter opens nothing', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, 'All chats')
  await page.keyboard.type('g')
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Searching…')
  await page.keyboard.press('Enter')
  expect(await did(page)).toEqual([])
})

// ---------------------------------------------------------------- Everywhere

test('two chats beside each other are two: each has its own words', async ({ page }) => {
  await open(page, 'chats/second,runs')
  await chat(page, 'A second opinion').getByRole('textbox').fill('Only here')
  await expect(chat(page, 'How a claim runs out').getByRole('textbox')).toHaveValue('')
  const ids = await page.evaluate(() => [...document.querySelectorAll('[id]')].map(({ id }) => id))
  expect(new Set(ids).size).toBe(ids.length)
})

test('while Nonlinear doesn’t answer, nothing is sent, and one can still read and copy', async ({ page }) => {
  await open(page, 'chats/second', { off: '1' })
  await button(page, 'Send').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
  await expect(button(page, 'Copy reply').first()).toBeEnabled()
  await press(page, 'More about A second opinion')
  await expect(page.getByRole('menuitem', { name: /Rename/ })).toHaveAttribute('aria-disabled', 'true')
})

test('Tab gets from what was said to all that can be done in a chat', async ({ page }) => {
  await open(page, 'chats/runs')
  await button(page, 'More about How a claim runs out').focus()
  const seen: string[] = []
  for (let i = 0; i < 13; i++) {
    await page.keyboard.press('Tab')
    seen.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? ''))
  }
  expect(seen).toEqual(['What was said', 'Copy your message', 'New chat from your message', 'More about your message', 'Copy reply', 'New chat from this reply', 'More about this reply', 'Continue', 'Ask again', 'Copy error', 'Write to GPT-6.3-Astra', 'Model: GPT-6.3-Astra, Medium', 'Add a file'])
})

const screens: [string, string, ((page: Page) => Promise<void>)?][] = [
  ['nothing open', 'chats'],
  ['two chats', 'chats/checklist,notes'],
  ['four that stopped', 'chats/runs+phone,letter+stuck'],
  ['files', 'chats/charts,yarn'],
  ['code and words that come', 'chats/code,writes'],
  ['waiting', 'chats/starts,line'],
  ['a new chat', 'chats/second', (page) => press(page, 'New chat')],
  ['finding one', 'chats/second', (page) => press(page, 'All chats')],
]
for (const [name, hash, does] of screens) {
  test(`${name}: no barriers in the smallest window with the widest font, nothing cut off, all big enough`, async ({ page }) => {
    await page.setViewportSize(SMALL)
    const said = await open(page, hash, { font: 'lexend' })
    await does?.(page)
    const inside = does ? '.dialog-frame' : undefined
    await expectNoBarriers(page, inside)
    await expectNothingCutOff(page, name)
    await expectBigEnough(page, does ? '.dialog' : undefined)
    expect(heldIn(said)).toEqual([])
    expect(said).toEqual([])
  })
}

for (const name of ['notes', 'charts', 'code', 'stuck', 'letter', 'money']) {
  test(`a chat stands in 320 pixels: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await open(page, `alone/${name}`)
    await expectNothingCutOff(page, name)
    await expectBigEnough(page)
  })
}
test('a chat stands in 320 pixels also with a very long name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await open(page, 'alone/long')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('every theme, light and dark, can be read', async ({ page }) => {
  await page.setViewportSize(BIG)
  await open(page, 'chats/runs+phone,yarn+stuck', twoPalettes[0])
  for (const [index, { theme, mode }] of twoPalettes.entries()) {
    await wear(page, theme, mode)
    await expectNoBarriers(page, undefined, { onlyColors: index > 0 })
  }
})
