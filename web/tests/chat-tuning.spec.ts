import { expect, test, type Page } from '@playwright/test'
import { expectNoBarriers, sayHeld, twoPalettes } from './gallery.ts'
import { toEndOfText } from './keys.ts'
import { expectBigEnough, expectNothingCutOff } from './well-made.ts'

// How a model is set, with made-up models: `gallery.html?only=chats`.

async function open(page: Page, hash: string, look: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  await sayHeld(page)
  page.on('console', (message) => said.push(`${message.type()}: ${message.text()}`))
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  // `LATE=1 npx playwright test tests/chat-tuning.spec.ts`: each yes comes before the chat as it is then.
  const query = new URLSearchParams({ only: 'chats', mode: 'light', ...(process.env['LATE'] && { late: '1' }), ...look })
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
/** What goes out: only what was changed, and `null` for what goes back to its usual. */
const tuned = (tuning: Record<string, unknown>, instructions: string | null = null) => ['tune', { tuning, instructions }]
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
      - text: Counts toward your plan. Codex · This week · 9% left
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
  expect(await did(page)).toEqual([tuned({ effort: 'high' })])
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
  expect(await did(page)).toEqual([['usual', { fast: true }], tuned({ effort: null, fast: null, answers: null })])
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
    tuned({ effort: 'medium' }),
    ['usual', { effort: 'medium' }],
    tuned({ effort: null }),
  ])
})

// ---------------------------------------------------------------- When the server is slow

/** A press on a switch or a choice, with the keys. */
const space = async (page: Page, one: ReturnType<Page['getByRole']>) => {
  await one.focus()
  await page.keyboard.press('Space')
}
const answer = (page: Page, no?: string) => tell(page, 'gallery-answer', no)

const paidFast = (page: Page) => page.getByRole('switch', { name: 'Fast mode. This is real money, also on a plan.' })
/** Another setting first, or the paid switch first, and a no to the other setting that is tried again. */
const orders: [string, (page: Page) => Promise<void>][] = [
  ['the other setting is answered last', async (page) => {
    await space(page, paidFast(page))
    await slider(page, 'Effort').focus()
    await page.keyboard.press('ArrowRight')
    await answer(page)
    await answer(page)
  }],
  ['the other setting goes out first', async (page) => {
    await slider(page, 'Effort').focus()
    await page.keyboard.press('ArrowRight')
    await space(page, paidFast(page))
    await answer(page)
    await answer(page)
  }],
  ['the other setting waits for one more, and is refused once', async (page) => {
    await slider(page, 'Effort').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowLeft')
    await space(page, paidFast(page))
    await answer(page, 'The disk is full.')
    await answer(page)
    await page.waitForFunction(() => (window as unknown as { did: unknown[] }).did.length >= 2)
    await slider(page, 'Effort').focus()
    await page.keyboard.press('ArrowRight')
    await answer(page)
  }],
]
for (const [how, does] of orders) {
  for (const isOn of [true, false]) {
    test(`a paid switch stays as it was set last, and no other setting takes it along: ${isOn ? 'on' : 'off'}, ${how}`, async ({ page }) => {
      await open(page, 'chats/code', { wait: '1' })
      await press(page, /^Model: Opus/)
      if (!isOn) {
        await space(page, paidFast(page))
        await answer(page)
        await expect(paidFast(page)).toBeChecked()
      }
      await does(page)
      await expect(paidFast(page)).toBeChecked({ checked: isOn })
      const all = (await did(page)) as [string, { tuning?: Record<string, unknown> }][]
      expect(all.filter(([what]) => what === 'tune').length).toBeGreaterThan(0)
      for (const [what, given] of all) if (what === 'tune') expect(Object.keys(given.tuning ?? {})).not.toContain('fast_mode')
    })
  }
}

test('a switch of a model that isn’t listed any more stays as it is when the instructions are saved', async ({ page }) => {
  await open(page, 'chats/paid')
  await press(page, /^Model: A model that has gone/)
  await press(page, 'Instructions for this chat…')
  await expect(page.getByRole('textbox', { name: 'Instructions for this chat' })).toBeFocused()
  await page.keyboard.type('Answer briefly.')
  await press(page, 'Save')
  expect(await did(page)).toEqual([tuned({}, 'Answer briefly.')])
  await expect(page.locator('.chat-foot')).toContainText('“fast_mode” is on. This may cost money, also on a plan.')
})

/** The paid switch and the effort, each pressed first and each answered first. */
const races = [
  ['the switch is pressed and answered first', true, true], ['the switch is pressed first, and its yes comes late', true, false],
  ['the effort is pressed and answered first', false, false], ['the effort is pressed first, and its yes comes late', false, true],
] as const
for (const [kind, look, says] of [['marked as paid', {}, 'This is real money'], ['that nobody marked', { plain: '1' }, 'This may cost money']] as const) {
  for (const [how, isFirst, isAnsweredFirst] of races) {
    for (const isOn of [false, true]) {
      test(`the effort never brings back a switch ${kind} that is turned ${isOn ? 'on' : 'off'}: ${how}`, async ({ page }) => {
        await open(page, 'chats/code', { ...look, wait: '1' })
        await press(page, /^Model: Opus/)
        const fast = page.getByRole('switch', { name: `Fast mode. ${says}, also on a plan.` })
        if (!isOn) {
          await space(page, fast)
          await answer(page)
          await expect(fast).toBeChecked()
        }
        const effort = async () => {
          await slider(page, 'Effort').focus()
          await page.keyboard.press('ArrowRight')
        }
        if (isFirst) await space(page, fast)
        await effort()
        if (!isFirst) await space(page, fast)
        if (isFirst === isAnsweredFirst) await answer(page)
        else await tell(page, 'gallery-answer-last')
        await answer(page)
        await expect(small(page)).not.toContainText('Say yes in the small window')
        await expect(fast).toBeChecked({ checked: isOn })
        await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Extra high')
        await page.keyboard.press('Escape')
        await expect(page.locator('.chat-foot')).toContainText(isOn ? 'Fast mode is on.' : 'Counts toward your plan.')
        if (!isOn) await expect(page.locator('.chat-foot')).not.toContainText('Fast mode')
      })
    }
  }

  test(`a second window that doesn’t know it yet brings back no switch ${kind}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await open(page, 'chats/code', { ...look, two: '1' })
    const second = page.getByRole('region', { name: 'Second window' })
    const model = second.getByRole('button', { name: /^Model: Opus/ })
    const first = page.getByRole('button', { name: /^Model: Opus/ }).first()
    const fast = page.getByRole('switch', { name: /^Fast mode/ })
    const set = async (at: typeof first, does: () => Promise<void>) => {
      await at.focus()
      await page.keyboard.press('Enter')
      await does()
      await page.keyboard.press('Escape')
      await expect(small(page)).toHaveCount(0)
    }
    await set(first, async () => { await space(page, fast) })
    await expect(first).toHaveAccessibleName('Model: Opus 5.6, High, Fast mode')
    // Now the second one knows that it is on. Then it is turned off in the first one.
    await tell(page, 'gallery-knows')
    await set(first, async () => { await space(page, fast) })
    await set(model, async () => {
      await expect(fast).toBeChecked()
      await slider(page, 'Effort').focus()
      await page.keyboard.press('ArrowRight')
    })
    await tell(page, 'gallery-hears')
    await expect(first).toHaveAccessibleName('Model: Opus 5.6, Extra high')
    await expect(model).toHaveAccessibleName('Model: Opus 5.6, Extra high')
    expect((await did(page)).at(-1)).toEqual(tuned({ effort: 'extra_high' }))
  })
}

/** “Fast mode” is asked for, and the effort goes one step up meanwhile. `isSaved`: from “Extra high”,
    which the server has, and else from its usual. */
const stepUp = async (page: Page, isSaved: boolean) => {
  await open(page, 'chats/code', { wait: '1', late: '1' })
  await press(page, /^Model: Opus/)
  if (isSaved) {
    await slider(page, 'Effort').focus()
    await page.keyboard.press('ArrowRight')
    await answer(page)
  }
  await space(page, page.getByRole('switch', { name: /^Fast mode/ }))
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', isSaved ? 'Max' : 'Extra high')
}
for (const [how, isSaved, back, sent, says] of [
  ['one step back', true, (page: Page) => page.keyboard.press('ArrowLeft'), { effort: 'extra_high' }, 'Extra high'],
  ['“Reset”', false, (page: Page) => press(page, 'Reset'), { effort: null }, 'High'],
] as const) {
  test(`the last press goes out as it was pressed, also if a yes is here before the chat: ${how}`, async ({ page }) => {
    await stepUp(page, isSaved)
    await back(page)
    // The yes to the switch, and the chat with it. Then the yes to the step up.
    await answer(page)
    await expect(page.getByRole('switch', { name: /^Fast mode/ })).toBeChecked()
    await answer(page)
    await expect.poll(async () => (await did(page)).at(-1)).toEqual(tuned(sent))
    await answer(page)
    await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', says)
    // And so it stays.
    await page.keyboard.press('Escape')
    await expect(small(page)).toHaveCount(0)
    await expect(button(page, `Model: Opus 5.6, ${says}, Fast mode`)).toBeVisible()
    await page.waitForFunction((since) => performance.now() - since > 300, await page.evaluate(() => performance.now()))
    await expect(button(page, `Model: Opus 5.6, ${says}, Fast mode`)).toBeVisible()
  })
}

test('“Reset” in a window that doesn’t know yet what was set in another one still goes out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'chats/code', { two: '1' })
  const models = page.getByRole('button', { name: /^Model: Opus/ })
  await models.first().focus()
  await page.keyboard.press('Enter')
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(small(page)).toHaveCount(0)
  await expect(models.last()).toHaveAccessibleName('Model: Opus 5.6, High')
  await models.last().focus()
  await page.keyboard.press('Enter')
  await press(page, 'Reset')
  await tell(page, 'gallery-hears')
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'High')
  await page.keyboard.press('Escape')
  await expect(models.first()).toHaveAccessibleName('Model: Opus 5.6, High')
})

for (const [what, first, last] of [['How many words to pick from, as a number', '50', '64'], ['Stops at', 'The end', '']] as const) {
  test(`what is typed goes out, also if the old value shows again for a moment: ${what}`, async ({ page }) => {
    await openFine(page, { wait: '1', late: '1' })
    const line = page.getByRole('textbox', { name: what })
    await space(page, page.getByRole('radio', { name: 'Long' }))
    await line.fill(first)
    await page.keyboard.press('Enter')
    // The first yes brings a new chat, and only then the second one goes out.
    await answer(page)
    await expect.poll(() => did(page)).toHaveLength(2)
    await line.fill(last)
    await page.waitForFunction((since) => performance.now() - since > 300, await page.evaluate(() => performance.now()))
    await answer(page)
    await page.keyboard.press('Tab')
    await expect.poll(() => did(page)).toHaveLength(3)
    await answer(page)
    await page.waitForFunction((since) => performance.now() - since > 300, await page.evaluate(() => performance.now()))
    await expect(line).toHaveValue(last)
  })
}

test('as long as nobody says which switches cost money, each of them may, and the Mac asks', async ({ page }) => {
  await open(page, 'chats/code', { plain: '1' })
  await press(page, /^Model: Opus/)
  const money = small(page).getByRole('region', { name: 'What costs money' })
  await expect(money).toContainText('This may cost money, also on a plan.')
  await expect(money.getByRole('switch')).toHaveCount(2)
  await expect(small(page).getByRole('switch')).toHaveCount(2)
  await space(page, page.getByRole('switch', { name: 'Fast mode. This may cost money, also on a plan.' }))
  expect(await did(page)).toEqual([['money', { setting: 'fast_mode', isOn: true }]])
})

// ---------------------------------------------------------------- What was let go

const letGo = (page: Page) => tell(page, 'gallery-let-go')

test('a setting that was let go goes back, and the next one is sent', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await letGo(page)
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Medium')
  await space(page, page.getByRole('radio', { name: 'Long' }))
  await expect.poll(() => did(page)).toEqual([tuned({ effort: 'high' }), tuned({ answers: 'long' })])
  await answer(page)
  await expect(page.getByRole('radio', { name: 'Long' })).toBeChecked()
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Medium')
})

test('the last step of a slider counts even after leaving the chat', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Escape')
  await button(page, 'New chat').focus()
  await page.evaluate(() => { window.location.hash = 'chats/runs' })
  await expect.poll(() => did(page)).toEqual([tuned({ effort: 'high' }), tuned({ effort: 'medium' })])
  await answer(page)
  await answer(page)
  await page.evaluate(() => { window.location.hash = 'chats/second' })
  await press(page, /^Model: GPT/)
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Medium')
})

test('what was set after one that was let go still goes out', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await space(page, page.getByRole('radio', { name: 'Long' }))
  await letGo(page)
  await expect.poll(() => did(page)).toEqual([tuned({ effort: 'high' }), tuned({ answers: 'long' })])
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Medium')
})

test('instructions that were let go are still a draft, and can be saved', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await press(page, 'Instructions for this chat…')
  await expect(page.getByRole('textbox', { name: 'Instructions for this chat' })).toBeFocused()
  await page.keyboard.type('Answer briefly.')
  await press(page, 'Save')
  await letGo(page)
  await expect(page.getByRole('textbox', { name: 'Instructions for this chat' })).toHaveValue('Answer briefly.')
  await press(page, 'Save')
  await expect.poll(() => did(page)).toHaveLength(2)
  await answer(page)
  await expect(small(page)).toContainText('There are some')
})

test('a model that was let go isn’t the chat’s, and another one can be chosen', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  for (const name of ['Astra', 'Gemma']) {
    await press(page, /^Model: Opus/)
    await press(page, /Choose another model$/)
    await expect(page.getByRole('searchbox')).toBeFocused()
    await page.keyboard.type(name)
    await expect(page.getByRole('option')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    if (name === 'Astra') await letGo(page)
  }
  await expect.poll(() => did(page)).toEqual([['model', 5], ['model', 6]])
  await answer(page)
  await expect(button(page, /^Model: Gemma 27B/)).toBeVisible()
})

test('what is set while the last change is on its way counts, and goes out after it', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await space(page, page.getByRole('switch', { name: 'Fast' }))
  // The small window goes, and what is wanted stays.
  await page.keyboard.press('Escape')
  await expect(button(page, 'Model: GPT-6.3-Astra, High')).toBeFocused()
  expect(await did(page)).toEqual([tuned({ effort: 'high' })])
  await answer(page)
  await expect.poll(() => did(page)).toHaveLength(2)
  await expect(button(page, 'Model: GPT-6.3-Astra, High')).toBeVisible()
  await press(page, /^Model: GPT/)
  await expect(page.getByRole('switch', { name: 'Fast' })).not.toBeChecked()
  await space(page, page.getByRole('radio', { name: 'Long' }))
  await answer(page)
  await expect.poll(() => did(page)).toEqual([
    tuned({ effort: 'high' }), tuned({ fast: false }), tuned({ answers: 'long' }),
  ])
  await answer(page)
  await expect(page.getByRole('radio', { name: 'Long' })).toBeChecked()
  await expect(page.getByRole('switch', { name: 'Fast' })).not.toBeChecked()
  expect(await did(page)).toHaveLength(3)
})

test('after a no only that change goes back: what was set since goes out, and the no stays in sight', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await space(page, page.getByRole('switch', { name: 'Fast' }))
  await answer(page, 'That effort isn’t on the list.')
  await expect.poll(() => did(page)).toEqual([tuned({ effort: 'high' }), tuned({ fast: false })])
  await expect(slider(page, 'Effort')).toHaveAttribute('aria-valuetext', 'Medium')
  await expect(small(page)).toContainText('Not changed. That effort isn’t on the list.')
  await answer(page)
  await expect(page.getByRole('switch', { name: 'Fast' })).not.toBeChecked()
  await expect(small(page)).toContainText('Not changed. That effort isn’t on the list.')
})

test('the instructions and the settings go out together, each as it was set last', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await space(page, page.getByRole('switch', { name: 'Fast' }))
  await press(page, 'Instructions for this chat…')
  await page.keyboard.type('Answer briefly.')
  await press(page, 'Save')
  await answer(page)
  await expect.poll(() => did(page)).toEqual([tuned({ fast: false }), tuned({}, 'Answer briefly.')])
  await answer(page)
  await expect(small(page)).toContainText('There are some')
  await expect(page.getByRole('switch', { name: 'Fast' })).not.toBeChecked()
  // The line that led there has the focus again, and not nothing.
  await expect(button(page, /^Instructions for this chat…/)).toBeFocused()
})

test('what is written on after “Save” of the instructions stays', async ({ page }) => {
  await open(page, 'chats/second', { wait: '1' })
  await press(page, /^Model: GPT/)
  await press(page, 'Instructions for this chat…')
  await page.keyboard.type('Answer briefly.')
  await press(page, 'Save')
  const text = page.getByRole('textbox', { name: 'Instructions for this chat' })
  await text.focus()
  await page.keyboard.press(toEndOfText)
  await page.keyboard.type(' And kindly.')
  await answer(page)
  await expect(text).toHaveValue('Answer briefly. And kindly.')
  await expect(text).toBeFocused()
  await press(page, 'Save')
  await answer(page)
  expect(await did(page)).toEqual([tuned({}, 'Answer briefly.'), tuned({}, 'Answer briefly. And kindly.')])
})

test('a no that comes after its window was closed stands in the chat', async ({ page }) => {
  await open(page, 'chats/code', { wait: '1' })
  const here = page.getByRole('region', { name: 'Chat: How a claim is tested' })
  await press(page, /^Model: Opus/)
  await slider(page, 'Effort').focus()
  await page.keyboard.press('ArrowRight')
  await press(page, 'Use for new chats with Opus 5.6')
  await space(page, page.getByRole('switch', { name: /^Fast mode/ }))
  await page.keyboard.press('Escape')
  await expect(small(page)).toHaveCount(0)
  await answer(page, 'The effort isn’t on the list.')
  await answer(page, 'It can’t be kept.')
  await answer(page, 'You said no in the window of the Mac.')
  for (const no of ['Not changed. The effort isn’t on the list.', 'Not kept for new chats. It can’t be kept.', 'Not changed. You said no in the window of the Mac.']) {
    await expect(here.getByText(no)).toBeInViewport({ ratio: 1 })
  }
  // In the window it is said there, and not twice.
  await press(page, /^Model: Opus/)
  await expect(page.getByText('Not changed. The effort isn’t on the list.')).toHaveCount(1)
  await expect(small(page)).toContainText('The effort isn’t on the list.')
})

test('what costs real money is in sight as long as it is on, also in a narrow chat', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'chats/writes,second,code')
  const here = page.getByRole('region', { name: 'Chat: How a claim is tested' })
  const model = here.getByRole('button', { name: /^Model: Opus/ })
  await expect(here.locator('.chat-foot')).not.toContainText('real money')
  await model.focus()
  await page.keyboard.press('Enter')
  await space(page, page.getByRole('switch', { name: /^Fast mode/ }))
  await page.keyboard.press('Escape')
  await expect(small(page)).toHaveCount(0)
  await expect(here.locator('.chat-foot')).toContainText('Fast mode is on. This is real money, also on a plan.')
  await expect(model.getByText('Fast mode')).toBeVisible()
  await expect(model.getByText('Fast mode')).toBeInViewport({ ratio: 1 })
  const cut = await model.getByText('Fast mode').evaluate((one) => one.scrollWidth > one.clientWidth + 1 && one.clientWidth > 0)
  expect(cut).toBe(false)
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
  expect((await did(page)).at(-1)).toEqual(tuned({}, 'Answer briefly.'))
})

test('a model that isn’t on the list any more says so, and another one can be chosen', async ({ page }) => {
  await open(page, 'chats/gone')
  await press(page, /^Model: A model that has gone/)
  await expect(small(page)).toContainText('This model isn’t on the list any more. Choose another one to go on.')
  await press(page, /Choose another model$/)
  await expect(page.getByRole('dialog', { name: 'Go on with another model' })).toBeVisible()
})

async function openFine(page: Page, look: Record<string, string> = {}, hash = 'chats/writes') {
  const said = await open(page, hash, look)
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
  expect(await did(page)).toEqual([0.5, 0.52].map((temperature) => tuned({ temperature })))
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
  expect(await did(page)).toEqual([tuned({ temperature: 0.5 })])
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
  expect(await did(page)).toEqual([tuned({ stop: 'The end' })])
})

test('a no keeps the free line as it was typed, and stands at this line', async ({ page }) => {
  await openFine(page, { wait: '1' })
  const line = page.getByRole('textbox', { name: 'Anything else it takes' })
  const row = page.locator('.fine-row').filter({ hasText: 'Anything else it takes' })
  await line.focus()
  await page.keyboard.type('mirostat = 2, tau = 5.0')
  await page.keyboard.press('Enter')
  await answer(page, 'It doesn’t know “tau”.')
  await expect(page.getByText('Not changed. See “Anything else it takes”.')).toBeInViewport({ ratio: 1 })
  await expect(row).toContainText('It doesn’t know “tau”.')
  await expect(page.getByText('It doesn’t know “tau”.')).toHaveCount(1)
  await expect(line).toHaveValue('mirostat = 2, tau = 5.0')
  // Leaving the line asks nothing twice.
  await page.keyboard.press('Tab')
  expect(await did(page)).toHaveLength(1)
  await line.fill('mirostat = 2')
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(page.getByText('It doesn’t know “tau”.')).toHaveCount(0)
  await expect(line).toHaveValue('mirostat = 2')
  expect((await did(page)).at(-1)).toEqual(tuned({ else: 'mirostat = 2' }))
  await press(page, 'Back to the model’s own')
  await expect(line).toHaveValue('')
})

test('a no stays at its line until that changes, also if something else is set meanwhile', async ({ page }) => {
  await openFine(page, { wait: '1' })
  const line = page.getByRole('textbox', { name: 'Anything else it takes' })
  const row = page.locator('.fine-row').filter({ hasText: 'Anything else it takes' })
  await line.focus()
  await page.keyboard.type('tau = 5.0')
  await page.keyboard.press('Enter')
  await answer(page, 'It doesn’t know “tau”.')
  await expect(row).toContainText('It doesn’t know “tau”.')
  await slider(page, 'Imagination').focus()
  await page.keyboard.press('ArrowRight')
  await answer(page)
  await expect(slider(page, 'Imagination')).toHaveValue('1.22')
  await expect(line).toHaveValue('tau = 5.0')
  await expect(row).toContainText('It doesn’t know “tau”.')
  // Also in the chat, once the window is closed.
  await press(page, 'Done')
  await expect(page.getByText('Not changed. It doesn’t know “tau”.')).toBeInViewport({ ratio: 1 })
  await press(page, /^Model: Gemma/)
  await press(page, /^Everything there is to set… 9 more/)
  await expect(row).toContainText('It doesn’t know “tau”.')
  await line.fill('mirostat = 2')
  await expect(row).not.toContainText('It doesn’t know “tau”.')
})

test('a line that was put back as it was says nothing about saving', async ({ page }) => {
  await openFine(page, { wait: '1' })
  const row = page.locator('.fine-row').filter({ hasText: 'Stops at' })
  await slider(page, 'Imagination').focus()
  await page.keyboard.press('ArrowRight')
  const line = page.getByRole('textbox', { name: 'Stops at' })
  await line.focus()
  await page.keyboard.type('x')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Tab')
  await expect(row).not.toContainText('Not saved yet')
  await answer(page)
  await expect(slider(page, 'Imagination')).toHaveValue('1.22')
  await expect(row).not.toContainText('Not saved yet')
  expect(await did(page)).toHaveLength(1)
})

test('a no to a choice says why, and sends nobody to a line that doesn’t', async ({ page }) => {
  await openFine(page, { wait: '1' })
  await space(page, page.getByRole('radio', { name: 'Long' }))
  await answer(page, 'It can’t think for that long.')
  await expect(page.locator('.dialog-note')).toContainText('Not changed. It can’t think for that long.')
})

test('a line that was let go says that it isn’t saved', async ({ page }) => {
  await openFine(page, { wait: '1' })
  const line = page.getByRole('textbox', { name: 'Stops at' })
  const row = page.locator('.fine-row').filter({ hasText: 'Stops at' })
  await line.fill('The end')
  await page.keyboard.press('Tab')
  await expect(row).not.toContainText('Not saved yet')
  await letGo(page)
  await expect(line).toHaveValue('The end')
  await expect(row).toContainText('Not saved yet. Press Enter in it to save it.')
  await line.press('Enter')
  await answer(page)
  await expect(row).not.toContainText('Not saved yet')
  expect(await did(page)).toHaveLength(2)
})

/** Writes something into a free line that the server says no to, and closes the window. */
const refusedLine = async (page: Page, hash?: string) => {
  await openFine(page, { wait: '1' }, hash)
  await page.getByRole('textbox', { name: 'Anything else it takes' }).fill('tau = 5.0')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await answer(page, 'It doesn’t know “tau”.')
}

test('“Reset” throws no words away without a way back', async ({ page }) => {
  await refusedLine(page)
  await press(page, /^Model: Gemma/)
  await press(page, 'Reset')
  await expect(page.getByText('Your words were thrown away')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(small(page)).toHaveCount(0)
  await press(page, 'Undo that')
  await press(page, /^Model: Gemma/)
  await press(page, /^Everything there is to set… 9 more/)
  await expect(page.getByRole('textbox', { name: 'Anything else it takes' })).toHaveValue('tau = 5.0')
})

test('words for a setting that the next model doesn’t have can still be read and copied', async ({ page }) => {
  await refusedLine(page, 'alone/writes')
  const lost = page.getByRole('region', { name: 'You were writing' })
  await expect(lost).toHaveCount(0)
  await press(page, /^Model: Gemma/)
  await press(page, /Choose another model$/)
  await expect(page.getByRole('searchbox')).toBeFocused()
  await page.keyboard.type('Qwen 32B')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await answer(page)
  await expect(button(page, /^Model: Qwen 32B/)).toBeVisible()
  await expect(lost).toContainText('in “Anything else it takes”, which Qwen 32B doesn’t have')
  await expect(lost).toContainText('tau = 5.0')
  await expect(lost.getByRole('button', { name: 'Copy it' })).toBeInViewport({ ratio: 1 })
  for (const size of [{ width: 960, height: 640 }, { width: 320, height: 640 }]) {
    await page.setViewportSize(size)
    await expectNothingCutOff(page, `lost words, ${String(size.width)} wide`)
    await expectBigEnough(page)
    await expect(page.getByRole('textbox', { name: /^Write to/ })).toBeInViewport({ ratio: 1 })
  }
  await expectNoBarriers(page)
  await press(page, 'Throw mine away')
  await expect(lost).toHaveCount(0)
  await press(page, 'Undo that')
  await expect(lost).toContainText('tau = 5.0')
})

test('when Nonlinear stops answering, nothing in the big window can be set, and it can be closed', async ({ page }) => {
  await openFine(page)
  await tell(page, 'gallery-off')
  const box = page.getByRole('dialog', { name: 'Tuning Gemma 27B' })
  for (const name of ['Back to the model’s own', 'Use for new chats']) {
    await box.getByRole('button', { name }).focus()
    await expect(page.getByRole('tooltip')).toHaveText('Not while Nonlinear doesn’t answer')
    await page.keyboard.press('Enter')
  }
  await slider(page, 'Imagination').focus()
  await page.keyboard.press('ArrowRight')
  await space(page, page.getByRole('radio', { name: 'Careful' }))
  await space(page, page.getByRole('radio', { name: 'Long' }))
  expect(await did(page)).toEqual([])
  await box.getByRole('button', { name: 'Done' }).focus()
  await page.keyboard.press('Enter')
  await expect(box).toHaveCount(0)
})

test('what is typed in the big window while Nonlinear doesn’t answer stays there, and goes nowhere until it does', async ({ page }) => {
  await openFine(page)
  await tell(page, 'gallery-off')
  const box = page.getByRole('dialog', { name: 'Tuning Gemma 27B' })
  const number = box.getByRole('textbox', { name: 'Imagination, as a number' })
  const words = box.getByRole('textbox', { name: 'Stops at' })
  const typed = [[number, '0.3'], [words, 'The end']] as const
  for (const [field, text] of typed) {
    await field.fill(text)
    await expect(box).toContainText('Kept only in this window until Nonlinear answers.')
    await page.keyboard.press('Enter')
    await box.getByRole('button', { name: 'Done' }).focus()
    await expect(field).toHaveValue(text)
  }
  expect(await did(page)).toEqual([])
  // Nothing goes by itself when it is back, and each says what to do.
  await tell(page, 'gallery-on')
  for (const [field, text] of typed) {
    await expect(field).toHaveValue(text)
    await expect(field.locator('xpath=ancestor::li')).toContainText('Not saved yet. Press Enter in it to save it.')
  }
  expect(await did(page)).toEqual([])
  for (const [field] of typed) {
    await field.focus()
    await page.keyboard.press('Enter')
    await expect(field.locator('xpath=ancestor::li')).not.toContainText('Not saved yet')
  }
  const sent = JSON.stringify(await did(page))
  expect(sent).toContain('0.3')
  expect(sent).toContain('The end')
})

test('a no comes into sight below its line, also if that was the last one in sight', async ({ page }) => {
  await openFine(page, { wait: '1' })
  await page.getByRole('textbox', { name: 'The same answer again' }).focus()
  await page.keyboard.type('x')
  await page.keyboard.press('Enter')
  await answer(page, 'That isn’t a number.')
  const no = page.getByText('That isn’t a number.')
  await expect(no).toBeVisible()
  const foot = await page.locator('.dialog-foot').boundingBox()
  await expect.poll(async () => { const at = await no.boundingBox(); return at && foot && at.y + at.height <= foot.y }).toBe(true)
})

test('a free line is still there if the no comes after the window was closed', async ({ page }) => {
  await openFine(page, { wait: '1' })
  const line = page.getByRole('textbox', { name: 'Anything else it takes' })
  await line.fill('mirostat = 2, tau = 5.0')
  // Esc closes also from a line, and what was typed there goes out before.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await did(page)).toHaveLength(1)
  await answer(page, 'It doesn’t know “tau”.')
  await expect(page.getByText('Not changed. It doesn’t know “tau”.')).toBeVisible()
  await press(page, /^Model: Gemma/)
  await press(page, /^Everything there is to set… 9 more/)
  await expect(line).toHaveValue('mirostat = 2, tau = 5.0')
})

test('Esc closes everything there is to set, also from a number', async ({ page }) => {
  await openFine(page)
  await page.getByRole('textbox', { name: 'Imagination, as a number' }).fill('0.5')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await did(page)).toEqual([tuned({ temperature: 0.5 })])
})

for (const by of ['the keys', 'the pointer']) {
  test(`“Done” drops no number that is outside of its limits: with ${by}`, async ({ page }) => {
    await openFine(page)
    const typed = page.getByRole('textbox', { name: 'How many words to pick from, as a number' })
    await typed.fill('5000')
    if (by === 'the keys') await press(page, 'Done')
    else await button(page, 'Done').click()
    await expect(page.getByText('A number from 0 to 200.')).toBeVisible()
    await expect(typed).toBeFocused()
    await expect(typed).toHaveValue('5000')
    await typed.fill('50')
    await press(page, 'Done')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    expect(await did(page)).toEqual([tuned({ top_k: 50 })])
  })
}

for (const [what, says] of [['Back to the model’s own', '64'], ['Careful', '0.2']] as const) {
  test(`“${what}” lets go of a number outside its limits, and “Done” closes`, async ({ page }) => {
    await openFine(page)
    const isBack = what !== 'Careful'
    const typed = page.getByRole('textbox', { name: isBack ? 'How many words to pick from, as a number' : 'Imagination, as a number' })
    await typed.fill('5000')
    await page.keyboard.press('Enter')
    await expect(page.getByText(/^A number from/)).toBeVisible()
    if (isBack) await press(page, what)
    else await space(page, page.getByRole('radio', { name: what }))
    await expect(page.getByText(/^A number from/)).toHaveCount(0)
    await expect(typed).toHaveValue(says)
    await press(page, 'Done')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
}

test('Esc says the limits of a number once, and then it closes', async ({ page }) => {
  await openFine(page)
  await page.getByRole('textbox', { name: 'Imagination, as a number' }).fill('3')
  await page.keyboard.press('Escape')
  await expect(page.getByText('A number from 0 to 2.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await did(page)).toEqual([])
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

const mind = (page: Page) => page.getByRole('textbox', { name: 'Keeps in mind, as a number' })

test('a model on this Mac: “Back to the usual” lets go of a number that can’t be used', async ({ page }) => {
  await open(page, 'mac')
  await mind(page).fill('999999')
  await page.keyboard.press('Enter')
  await expect(page.getByText('A number from 0 to 96,000.')).toBeVisible()
  await press(page, 'Back to the usual')
  await expect(mind(page)).toHaveValue('32,000')
  await expect(page.getByText('A number from 0 to 96,000.')).toHaveCount(0)
})

test('a model on this Mac: “Back to the usual” throws no words away without a way back', async ({ page }) => {
  await open(page, 'mac')
  const line = page.getByRole('textbox', { name: 'Anything else it takes' })
  await line.fill('--threads 8')
  await press(page, 'Back to the usual')
  await expect(line).toHaveValue('')
  await press(page, 'Undo that')
  await expect(line).toHaveValue('--threads 8')
  await expect(mind(page)).toHaveValue('32,000')
})

test('a model on this Mac: nothing is saved past a number that can’t be used', async ({ page }) => {
  await open(page, 'mac')
  await space(page, page.getByRole('switch', { name: 'Looks at pictures' }))
  await mind(page).fill('999999')
  await press(page, 'Save and start again')
  await expect(page.getByText('A number from 0 to 96,000.')).toBeVisible()
  await expect(mind(page)).toBeFocused()
  expect(await did(page)).toEqual([])
})

for (const by of ['the keys', 'the pointer']) {
  test(`a model on this Mac: the first number that is typed can be saved at once: with ${by}`, async ({ page }) => {
    await open(page, 'mac')
    await mind(page).fill('64000')
    if (by === 'the keys') await press(page, 'Save')
    else await button(page, 'Save').click()
    expect(await did(page)).toEqual([['save', { again: false, changed: { mind: 64_000 } }]])
  })
}

test('a model on this Mac: what is put back as it was is no change', async ({ page }) => {
  await open(page, 'mac')
  const pictures = page.getByRole('switch', { name: 'Looks at pictures' })
  await space(page, pictures)
  await expect(button(page, 'Save and start again')).toBeEnabled()
  await space(page, pictures)
  await expect(button(page, 'Save and start again')).toBeDisabled()
  await expect(page.getByText(/^If it starts again now/)).toHaveCount(0)
  await mind(page).fill('48000')
  await expect(button(page, 'Save')).toBeDisabled()
})

test('a model on this Mac: once all of it is saved, the focus isn’t nowhere', async ({ page }) => {
  await open(page, 'mac', { wait: '1', takes: '1' })
  await space(page, page.getByRole('switch', { name: 'Looks at pictures' }))
  await press(page, 'Save')
  await answer(page)
  await expect(button(page, 'Save')).toBeDisabled()
  await expect(page.getByRole('heading', { name: 'Gemma 27B' })).toBeFocused()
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

test('a model on this Mac: while it is being saved nothing is sent twice, and a no keeps what was changed', async ({ page }) => {
  await open(page, 'mac', { wait: '1' })
  const line = page.getByRole('textbox', { name: 'Anything else it takes' })
  await line.fill('--threads 8')
  await press(page, 'Save')
  await page.keyboard.press('Enter')
  await answer(page, 'It doesn’t know “--threads”.')
  await expect(page.getByText('Not saved. It doesn’t know “--threads”. What you wrote is still here.')).toBeVisible()
  await expect(line).toHaveValue('--threads 8')
  await press(page, 'Save')
  await expect(page.getByText('It doesn’t know “--threads”.')).toHaveCount(0)
  expect(await did(page)).toEqual([1, 2].map(() => ['save', { again: false, changed: { else: '--threads 8' } }]))
})

test('before a big model starts: each no stands beside its own button, and neither waits for the other', async ({ page }) => {
  await open(page, 'big', { wait: '1' })
  const ask = page.getByRole('dialog', { name: 'Start Qwen 80B on this Mac?' })
  await expect(ask).toContainText('Change this limit under Your own models.')
  await expect(ask).toContainText('Models on your other computers never show this question.')
  await press(page, 'Unload')
  await press(page, 'Start it')
  expect(await did(page)).toEqual(['unload', 'start'])
  await answer(page, 'Ollama doesn’t answer.')
  await expect(ask.locator('.big-start-held')).toContainText('Not unloaded. Ollama doesn’t answer.')
  await answer(page, 'Too little memory is free.')
  await expect(ask.locator('.dialog-note')).toContainText('Not started. Too little memory is free.')
})

test('a model at a company says that it costs money by use, and that nobody sees how much is left', async ({ page }) => {
  await open(page, 'chats/money')
  await press(page, /^Model: Qwen 480B/)
  await expect(small(page).getByRole('region', { name: 'What costs money' })).toContainText(
    'Costs money by use. Counts toward your account at Ollama. Nonlinear can’t see how much is left.',
  )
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
    for (const [index, { theme, mode }] of twoPalettes.entries()) {
      await show(page, { theme, mode })
      await expectNoBarriers(page, inside, { onlyColors: index > 0 })
    }
  })
}
