import { toEndOfLine, toStartOfLine } from './keys.ts'
import { expectNothingCutOff } from './well-made.ts'
import { expect, expectRefusalIsSaid, expectWellMade, looks, picture, test, type Nonlinear } from './nonlinear.ts'

// What others changed in a page since the owner had it in front of them, and "Suggesting", on a real server.

const lines = Array.from({ length: 60 }, (_, i) => `Line ${String(i + 1)} stays as it is.`)
const text = `The first agent to ask gets it.\n\n${lines.join('\n\n')}\n\nThe last words.\n`
const plain = { section: null, from: null, start: null, take_out: false, append: false, beside: false, cuts: false }

async function changed(nonlinear: Nonlinear) {
  const page = await nonlinear.call({ new_page: { project: null, parent: null, private: false, name: 'How claims work', text } })
  const write = async (name: string, change: (text: string) => string) => {
    const agent = await nonlinear.asAgent(name)
    await agent.call({ sign_on: { hooked: false, wrapped: false, take_over: false } })
    const { text: now } = await agent.call({ page: { page, version: null, section: null } })
    await agent.call({ write_page: { ...plain, page, text: change(now) } })
  }
  const saved = async () => (await nonlinear.call({ page: { page, version: null, section: null } })).text
  const unread = async () => (await nonlinear.call({ window: { page_since: { page, read: null } } })).places.length
  return { page, write, saved, unread }
}

for (const { name, ...look } of looks) {
  test(`what two agents changed: ${name}`, async ({ nonlinear, openWindow }, testInfo) => {
    const { page, write } = await changed(nonlinear)
    await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
    await write('agent-b', (was) => was.replace('Line 1 stays', 'Line 1 stays here'))
    const window = await openWindow({ path: `/docs?doc=${String(page)}`, ...look })
    await expect(window.locator('.docs-strip')).toContainText('changed 2 places since you last read this page')
    await expect(window.locator('.page-place .portrait')).toHaveCount(2)
    await expectWellMade(window)
    await picture(window, testInfo.outputPath('since.png'))
    // As narrow as a pane can be. The marks and the faces stand in the room at the left.
    await window.setViewportSize({ width: 700, height: 700 })
    const wide = () => window.locator('.docs-page').evaluate((one) => one.getBoundingClientRect().width)
    await window.setViewportSize({ width: Math.round(700 - await wide() + 320), height: 700 })
    await expect.poll(wide).toBeCloseTo(320, -1)
    await expect(window.locator('.page-place .portrait')).toHaveCount(2)
    for (const face of await window.locator('.page-place .portrait').all()) expect((await face.boundingBox())?.x).toBeGreaterThanOrEqual(0)
    await expectNothingCutOff(window)
    await picture(window, testInfo.outputPath('narrow.png'))
  })
}

test('only what stood in the window is read, and its marks are gone the next time', async ({ nonlinear, openWindow }) => {
  const { page, write, saved, unread } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  await write('agent-a', (was) => was.replace('The last words.', 'The very last words.'))
  const path = `/docs?doc=${String(page)}`
  const window = await openWindow({ path })
  const strip = window.locator('.docs-strip')
  await expect(strip).toContainText('agent-a changed 2 places')
  // The one below is far out of sight.
  await expect.poll(unread).toBe(1)
  await expect(window.locator('[data-changed]')).toHaveCount(2)
  await window.waitForTimeout(1500)
  expect(await unread()).toBe(1)
  await strip.getByRole('button', { name: 'Next change' }).click()
  await strip.getByRole('button', { name: 'Next change' }).click()
  await expect.poll(unread).toBe(0)
  // They stay as long as somebody is here, and nothing of them stands in the page.
  await expect(window.locator('[data-changed]')).toHaveCount(2)
  expect(await saved()).not.toContain('<')
  await write('agent-a', (was) => was.replace('Line 2 stays', 'Line 2 is new'))
  await expect(strip).toContainText('agent-a changed 1 place')
  const again = await openWindow({ path })
  await expect(again.locator('.docs-strip')).toContainText('agent-a changed 1 place')
})

test('the marks never take the text away from somebody who writes, and “Undo” takes only them back', async ({ nonlinear, openWindow }) => {
  const { page, write, saved } = await changed(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}`, mayComplain: true })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await field.getByText('Line 3 stays').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' Mine.')
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  await expect(window.locator('.docs-strip')).toContainText('agent-a changed 1 place')
  await window.keyboard.type(' And more.')
  await expect.poll(saved).toContain('it is. Mine. And more.')
  // It is marked in the very editor that they write in, and the old words are no part of its text.
  await expect(field.locator('[data-changed="1"]')).toHaveText('The first agent to ask is told that it has it.')
  await expect(field.locator('.changed-gone')).not.toHaveCount(0)
  await expectRefusalIsSaid(window, () => window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click())
  await window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(saved).toBe(text.replace('Line 3 stays as it is.', 'Line 3 stays as it is. Mine. And more.'))
  await expect(window.locator('.docs-strip')).toHaveCount(0)
})

test('nothing typed is lost between “Editing” and “Suggesting”, with an agent and a second window beside it', async ({ nonlinear, openWindow }) => {
  const { page, write, saved } = await changed(nonlinear)
  const path = `/docs?doc=${String(page)}`
  const window = await openWindow({ path, mayComplain: true })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  const mode = (name: string) => window.getByRole('radio', { name, exact: true })
  // Straight from an edit that isn't saved yet.
  await field.getByText('Line 3 stays').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' My edit.')
  await mode('Suggesting').click()
  await expect.poll(saved).toContain('it is. My edit.')
  await expect(field).toContainText('My edit.')
  await field.getByText('Line 4 stays').click()
  await window.keyboard.press('End')
  await window.keyboard.type(' My suggestion.')
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  await expect(field).toContainText('My suggestion.')
  await mode('Editing').click()
  await expect(field).not.toContainText('My suggestion.')
  expect(await saved()).not.toContain('My suggestion.')
  // A second window finds it, and so does this one after it was opened anew.
  const other = await openWindow({ path })
  await expect(other.getByText('You have an unsent suggestion for this page.')).toBeVisible()
  await window.reload()
  await window.getByRole('button', { name: 'Resume draft' }).click()
  await expect(field).toContainText('My suggestion.')
  await window.getByRole('button', { name: 'Suggest…' }).click()
  const box = window.getByRole('dialog', { name: 'Suggest a change' })
  await expect(box).toContainText('My suggestion.')
  await box.getByRole('textbox', { name: 'Why? (optional)' }).fill('It is clearer.')
  await expectRefusalIsSaid(window, () => box.getByRole('button', { name: 'Suggest' }).click())
  await box.getByRole('button', { name: 'Suggest' }).click()
  const review = window.getByRole('region', { name: 'Suggestions', exact: true })
  await expect(review.getByText('1 suggestion', { exact: true })).toBeVisible()
  await expect(review).toContainText('It is clearer.')
  expect(await saved()).not.toContain('My suggestion.')
  await review.getByRole('button', { name: 'Accept', exact: true }).click()
  await expect.poll(saved).toBe(text
    .replace('gets it.', 'is told that it has it.')
    .replace('Line 3 stays as it is.', 'Line 3 stays as it is. My edit.')
    .replace('Line 4 stays as it is.', 'Line 4 stays as it is. My suggestion.'))
  await expect(other.getByText('unsent suggestion')).toHaveCount(0)
})

test('with marks around it the cursor stands where somebody puts it, and their words go there', async ({ nonlinear, openWindow }) => {
  test.slow()
  const { page, write } = await changed(nonlinear)
  // New and gone in the middle, gone at the beginning, gone at the end, and a paragraph that is new.
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.').replace('Line 1 stays', 'Stays').replace('Line 2 stays as it is.', 'Line 2 stays').replace('Line 3 stays as it is.', 'New.\n\nLine 3 stays as it is.'))
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  const { keyboard } = window
  const wrong: string[] = []
  for (const text of ['The first agent to ask is told that it has it.', 'Stays as it is.', 'Line 2 stays', 'New.']) {
    const line = field.locator('p', { hasText: new RegExp(`^${text.replaceAll('.', '\\.')}$`) })
    await expect(line).toHaveAttribute('data-changed')
    const at = await line.evaluate((one) => [...one.parentElement?.querySelectorAll(':scope > p') ?? []].indexOf(one))
    const own = field.locator(':scope > p').nth(at)
    /** Writes, looks where it went, and takes it back. */
    const expectAt = async (how: string, before: string, after: string) => {
      await keyboard.type('#')
      const now = await own.textContent()
      if (now !== `${before}#${after}`) wrong.push(`${how}: ${String(now)}`)
      await keyboard.press('ControlOrMeta+z')
      await expect(own).toHaveText(text)
    }
    /** Where a letter stands in the window. */
    const spot = (letter: number, side: number) => own.evaluate((one, [nth, part]) => {
      const walk = document.createTreeWalker(one, NodeFilter.SHOW_TEXT)
      let left = nth
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const { length } = node as Text
        if (left < length) {
          const range = document.createRange()
          range.setStart(node, left)
          range.setEnd(node, left + 1)
          const { left: x, top, width, height } = range.getBoundingClientRect()
          return { x: x + width * part, y: top + height / 2 }
        }
        left -= length
      }
      throw new Error('There is no such letter.')
    }, [letter, side] as const)
    for (let i = 0; i < text.length; i += 1) {
      for (const [side, more] of [[0.2, 0], [0.8, 1]] as const) {
        const { x, y } = await spot(i, side)
        await window.mouse.click(x, y)
        await expectAt(`click at ${String(i)}, ${String(side)}`, text.slice(0, i + more), text.slice(i + more))
      }
    }
    const inside = async () => {
      const { x, y } = await spot(1, 0.2)
      await window.mouse.click(x, y)
    }
    for (let i = 0; i <= text.length; i += 1) {
      await inside()
      await keyboard.press(toStartOfLine)
      for (let n = 0; n < i; n++) await keyboard.press('ArrowRight')
      await expectAt(`start and ${String(i)} to the right`, text.slice(0, i), text.slice(i))
      await inside()
      await keyboard.press(toEndOfLine)
      for (let n = 0; n < i; n++) await keyboard.press('ArrowLeft')
      await expectAt(`end and ${String(i)} to the left`, text.slice(0, text.length - i), text.slice(text.length - i))
      if (i === 0) continue
      await inside()
      await keyboard.press(toStartOfLine)
      for (let n = 0; n < i; n++) await keyboard.press('Shift+ArrowRight')
      await expectAt(`${String(i)} chosen from the start`, '', text.slice(i))
    }
  }
  expect(wrong).toEqual([])
})

test('no key gets lost when the marks are drawn anew around the cursor', async ({ nonlinear, openWindow }) => {
  const { page, write, saved } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const { keyboard } = window
  const own = window.locator('.page-write > p').first()
  const text = 'The first agent to ask is told that it has it.'
  await expect(own).toHaveAttribute('data-changed')
  await own.click({ position: { x: 200, y: 8 } })
  // Right after the first press the editor takes a way to its very beginning for one of the browser's own.
  await window.waitForTimeout(400)
  await keyboard.press(toStartOfLine)
  await keyboard.press('ArrowRight')
  await keyboard.press('ArrowRight')
  for (let i = 0; i < 5; i++) {
    // Each of the two is saved while somebody goes on, and then the words of the passage are compared again.
    for (const [change, now] of [['#', text.replace('The', 'Th#e')], ['Backspace', text]] as const) {
      await (change === '#' ? keyboard.type(change) : keyboard.press(change))
      await expect(own).toHaveText(now)
      let isSaved = false
      for (let after = 0; after < 3; isSaved ||= (await saved()).startsWith(now), after += isSaved ? 1 : 0) {
        for (let n = 0; n < 9; n++) await keyboard.press('ArrowRight')
        for (let n = 0; n < 9; n++) await keyboard.press('ArrowLeft')
      }
      await expect(own.locator('mark')).not.toHaveCount(0)
    }
  }
})

test('a page with changes can be written in at once, and as text its changes stand above it', async ({ nonlinear, openWindow }) => {
  const { page, write, saved, unread } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', 'is told that it has it.'))
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await expect(field.locator('[data-changed="1"]')).toBeVisible()
  await field.getByText('is told that it has it.').click()
  await window.keyboard.press(toEndOfLine)
  await window.keyboard.type(' Mine.')
  await expect.poll(saved).toContain('The first agent to ask is told that it has it. Mine.')
  await write('agent-a', (was) => was.replace('Line 2 stays', 'Line 2 is new'))
  await window.getByRole('button', { name: 'More about this page' }).click()
  await window.getByRole('menuitem', { name: 'Show as text' }).click()
  const above = window.getByRole('group', { name: 'What changed' })
  await expect(above).toContainText('is new')
  await window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(saved).not.toContain('is new')
  await expect.poll(saved).toContain('Mine.')
  await expect.poll(unread).toBe(0)
})

test('a change below the edge of the window isn’t read with the paragraph around it', async ({ nonlinear, openWindow }) => {
  const long = `${'These words stay as they are and fill the window from top to bottom. '.repeat(120)}The end comes soon.`
  const { page, write, unread } = await changed(nonlinear)
  await nonlinear.call({ write_page: { ...plain, page, text: `${long}\n\nThe notes stay.\n`, start: text, take_out: true } })
  await write('agent-a', (was) => was.replace('comes soon.', 'is here.'))
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const mark = window.getByRole('textbox', { name: 'How claims work, the text' }).locator('mark')
  await expect(mark).toHaveCount(1)
  // The unchanged words fill the whole window, and what is new stands far below.
  await window.locator('.docs-page-scroll').evaluate((one) => { one.scrollTo(0, 700) })
  await expect(mark).not.toBeInViewport()
  await window.waitForTimeout(2500)
  expect(await unread()).toBe(1)
  await mark.scrollIntoViewIfNeeded()
  await expect.poll(unread).toBe(0)
})

test('Undo leaves what the owner wrote over, and says so', async ({ nonlinear, openWindow }) => {
  const { page, write, saved } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', 'is told.').replace('Line 2 stays as it is.', 'Line 2 is new.'))
  const window = await openWindow({ path: `/docs?doc=${String(page)}`, mayComplain: true })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await expect(field.locator('[data-changed]')).toHaveCount(2)
  await field.getByText('Line 2 is new.').click()
  await window.keyboard.press(toEndOfLine)
  for (let i = 0; i < 'new.'.length; i++) await window.keyboard.press('Backspace')
  await window.keyboard.type('mine.')
  await expect.poll(saved).toContain('Line 2 is mine.')
  await window.locator('.docs-strip').getByRole('button', { name: 'Undo' }).click()
  await expect(window.locator('.toast')).toContainText('Skipped 1 place with newer edits.')
  await expect.poll(saved).toBe(text.replace('Line 2 stays as it is.', 'Line 2 is mine.'))
})

test('a long change that is cut short is read only once it is shown in full, and the keyboard gets to all of a preview', async ({ nonlinear, openWindow }) => {
  test.slow()
  const { page, write, unread } = await changed(nonlinear)
  await write('agent-a', (was) => was.replace('gets it.', `${'has to wait for a while and then asks once more, '.repeat(140)}and gets it.`))
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  await window.getByRole('button', { name: 'More about this page' }).click()
  await window.getByRole('menuitem', { name: 'Show as text' }).click()
  const more = window.getByRole('button', { name: 'Show full passage' })
  await expect(more).toBeVisible()
  await window.waitForTimeout(2500)
  expect(await unread()).toBe(1)
  await more.press('Enter')
  await expect(more).toHaveCount(0)
  const passage = window.getByRole('group', { name: 'Change in line 1' })
  await expect(passage).toBeFocused()
  // It is higher than its box, and each part of it has to come by.
  const box = window.getByRole('group', { name: 'What changed' })
  const before = await box.evaluate((one) => [one.scrollTop + one.clientHeight, one.scrollHeight] as const)
  expect(before[0]).toBeLessThan(before[1] - 200)
  await box.evaluate((one) => { one.scrollTo(0, 0) })
  await window.waitForTimeout(2500)
  expect(await unread()).toBe(1)
  for (let i = 0; i < 15 && await unread() > 0; i++) {
    await box.evaluate((one) => { one.scrollBy(0, one.clientHeight * 0.8) })
    await window.waitForTimeout(2200)
  }
  expect(await unread()).toBe(0)

  await window.getByRole('button', { name: 'More about this page' }).click()
  await window.getByRole('menuitem', { name: 'Show as a page' }).click()
  await window.getByRole('radio', { name: 'Suggesting', exact: true }).click()
  await window.getByRole('button', { name: 'More about this page' }).click()
  await window.getByRole('menuitem', { name: 'Show as text' }).click()
  const plainField = window.getByRole('textbox', { name: 'How claims work, as text' })
  await plainField.fill((await plainField.inputValue()).replaceAll(/Line (\d) stays/g, 'Line $1 is new'))
  await window.getByRole('button', { name: 'Suggest…' }).click()
  const preview = window.getByRole('group', { name: 'What you changed' })
  await preview.focus()
  await window.keyboard.press('End')
  await expect.poll(() => preview.evaluate((one) => one.scrollTop)).toBeGreaterThan(0)
})

test('a file isn’t taken into a suggestion, and it says why', async ({ nonlinear, openWindow }) => {
  const { page, saved } = await changed(nonlinear)
  const window = await openWindow({ path: `/docs?doc=${String(page)}` })
  const field = window.getByRole('textbox', { name: 'How claims work, the text' })
  await window.getByRole('radio', { name: 'Suggesting', exact: true }).click()
  await field.getByText('Line 3 stays').click()
  await field.evaluate((one) => {
    const data = new DataTransfer()
    data.items.add(new File(['words'], 'notes.txt', { type: 'text/plain' }))
    one.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(window.locator('.toast')).toContainText('Files can’t be part of a suggestion yet. Switch to Editing to add one.')
  expect(await saved()).toBe(text)
  expect((await nonlinear.call({ page: { page, version: null, section: null } })).files).toHaveLength(0)
})
