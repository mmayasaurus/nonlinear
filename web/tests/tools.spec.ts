import type { Store } from '../src/store/store.ts'
import type { Edit } from '../src/wire/Edit.ts'
import { existsSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { expect, expectBigEnough, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, picture, test } from './nonlinear.ts'

// The tools that the tests of all screens use, tried on the page for development.

test.use({ issues: 40 })

for (const { name, ...look } of looks) {
  test(`a screen is looked at in this look: ${name}`, async ({ openWindow }) => {
    const page = await openWindow({ shows: 'dev', ...look })
    await expect(page.getByRole('row').first()).toBeVisible()
    const side = look.colorScheme
    const theme = 'theme' in look ? look.theme : 'fleece'
    await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${side}`)
    if ('font' in look) await expect(page.locator('html')).toHaveAttribute('data-font', look.font)
    expect(page.viewportSize()?.width).toBe(look.size === 'least' ? 960 : 1440)
    await expectWellMade(page)
    // What somebody hears who can't see it.
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - main:
        - heading /\\d+ issues/ [level=1]
        - paragraph: en-US
        - status: here
        - button "Change something"
        - textbox "The title of TST-1": An issue with the number 1
    `)
  })
}

test('the font that needs the most room is tried in the smallest window', () => {
  expect(looks.filter(({ size }) => size === 'least').map((look) => ('font' in look ? look.font : 'the usual one'))).toEqual(['lexend'])
})

// ---- What a window says in its console ----

const ready = async (page: Page) => {
  await expect(page.getByText('here', { exact: true })).toBeVisible()
}
/** It has been said, and the test has heard it: what the browser tells comes in the order in
    which it happened. */
const heard = (page: Page) => page.evaluate(() => new Promise((done) => setTimeout(done)))

const said: [string, (page: Page) => Promise<unknown>][] = [
  ['an error in its console', (page) => page.evaluate(() => { console.error('bad') })],
  ['a warning in its console', (page) => page.evaluate(() => { console.warn('bad') })],
  ['a line that was left in its console', (page) => page.evaluate(() => { console.log('left behind') })],
  ['an error that is thrown', (page) => page.evaluate(() => { setTimeout(() => { throw new Error('bad') }) })],
  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- that nobody catches it is the point
  ['a promise that breaks', (page) => page.evaluate(() => { Promise.reject(new Error('bad')) })],
  ['a style that the page may not have', (page) => page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = 'p { color: red }'
    document.head.append(style)
  })],
]
// Each of these has to fail, and only by what the tools find at its end: that it has to fail is
// its last line, so whatever goes wrong before that is a failure like any other. A window that
// `mayComplain` is no other in this.
for (const mayComplain of [false, true]) {
  for (const [what, act] of said) {
    test(`a test fails by ${what}${mayComplain ? ', also in a window that may complain' : ''}`, async ({ openWindow }) => {
      const page = await openWindow({ shows: 'dev', mayComplain })
      await ready(page)
      await act(page)
      await heard(page)
      test.fail()
    })
  }
  test(`a window that says nothing passes${mayComplain ? ', also one that may complain' : ''}`, async ({ openWindow }) => {
    const page = await openWindow({ shows: 'dev', mayComplain })
    await ready(page)
    await heard(page)
  })
}

const missing = (page: Page) =>
  page.evaluate(async () => {
    const answer = await fetch('/assets/nothing-of-that-name.js')
    return answer.status
  })

test('what the browser writes for an answer that is a no fails a test', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await ready(page)
  expect(await missing(page)).toBe(404)
  await heard(page)
  test.fail()
})

test('and it is all that passes in a window that may complain', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await ready(page)
  expect(await missing(page)).toBe(404)
  await heard(page)
})

test('a test names what it causes itself, and only that passes', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev', causes: [/^log: This test says it itself$/] })
  await ready(page)
  await page.evaluate(() => { console.log('This test says it itself') })
  await heard(page)
})

test('what a test names is not all that it may say', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev', causes: [/^log: This test says it itself$/] })
  await ready(page)
  await page.evaluate(() => { console.log('This test says it itself, and more') })
  await heard(page)
  test.fail()
})

// A window that stays goes on asking a server that is gone, and each one makes all tests after it
// slower: they share a browser.
test.describe('a test that fails by what its window says', () => {
  // One after the other in the same browser.
  test.describe.configure({ mode: 'serial' })

  test('leaves something in the console', async ({ openWindow }) => {
    const page = await openWindow({ shows: 'dev' })
    await ready(page)
    await page.evaluate(() => { console.log('left behind') })
    await heard(page)
    test.fail()
  })

  test('has closed its window all the same', ({ browser }) => {
    expect(browser.contexts()).toHaveLength(0)
  })
})

// ---- Pictures ----

for (const mayComplain of [false, true]) {
  test(`a picture of a window${mayComplain ? ' that may complain' : ''} is taken, and the test passes`, async ({ openWindow }, testInfo) => {
    const page = await openWindow({ shows: 'dev', mayComplain })
    await ready(page)
    const path = testInfo.outputPath('window.png')
    await picture(page, path)
    expect(existsSync(path)).toBe(true)
    // And once more, with what the first one caused long over.
    await picture(page, testInfo.outputPath('again.png'))
  })
}

test('no picture is taken of a window that has complained', async ({ openWindow }, testInfo) => {
  const page = await openWindow({ shows: 'dev' })
  await ready(page)
  await page.evaluate(() => { console.log('left behind') })
  const path = testInfo.outputPath('window.png')
  await expect(picture(page, path)).rejects.toThrow(/said before the picture[^]*left behind/)
  expect(existsSync(path)).toBe(false)
  // And the line fails the test at its end, as it does without a picture.
  test.fail()
})

test('what a picture causes passes only while it is taken', async ({ openWindow }, testInfo) => {
  const page = await openWindow({ shows: 'dev' })
  await ready(page)
  await picture(page, testInfo.outputPath('window.png'))
  // The same line as the picture's, from the page.
  await page.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = 'p { color: red }'
    document.head.append(style)
  })
  await heard(page)
  test.fail()
})

// ---- What is wrong with a screen ----

test('whatever is wrong with a screen is found', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await expect(page.getByRole('row').first()).toBeVisible()
  for (const [html, says] of [
    ['<div data-odd><p>Too long for this box</p></div>', /pixels too wide/],
    ['<div data-odd="low"><p>One line<br>and another</p></div>', /pixels too high/],
    ['<button data-odd>x</button>', /by/],
    ['<img data-odd src="data:,">', /image-alt/],
  ] as const) {
    await page.evaluate((what) => {
      const box = document.createElement('div')
      box.innerHTML = what
      document.querySelector('main')?.prepend(box)
      const odd = box.querySelector<HTMLElement>('[data-odd]')
      if (!odd) throw new Error('nothing odd')
      const isLow = odd.dataset['odd'] === 'low'
      const small = { width: isLow ? '400px' : '20px', height: '18px', padding: '0', lineHeight: '18px' }
      Object.assign(odd.style, small, { fontSize: '12px', overflow: 'hidden', whiteSpace: 'nowrap' })
      box.id = 'odd'
    }, html)
    await expect(expectWellMade(page)).rejects.toThrow(says)
    await page.evaluate(() => {
      document.getElementById('odd')?.remove()
    })
  }
  await expectNothingCutOff(page)
})

const put = (page: Page, html: string, style: Record<string, string>) =>
  page.evaluate(([what, how]) => {
    const box = document.createElement('div')
    box.id = 'odd'
    box.innerHTML = what
    document.querySelector('main')?.prepend(box)
    const odd = box.querySelector<HTMLElement>('[data-odd]')
    if (!odd) throw new Error('nothing odd')
    Object.assign(odd.style, how)
  }, [html, style] as const)
const takeAway = (page: Page) =>
  page.evaluate(() => {
    document.getElementById('odd')?.remove()
  })

test('what is too small to be pressed is found, whatever it is made of', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await expect(page.getByRole('row').first()).toBeVisible()
  const small = { width: '14px', height: '14px', fontSize: '12px', lineHeight: '14px', padding: '0', minHeight: '0', minWidth: '0' }
  const before = await expectBigEnough(page)
  for (const html of [
    '<div role="button" tabindex="0" data-odd>x</div>',
    '<div role="menu" aria-label="A menu"><div role="menuitem" tabindex="0" data-odd>x</div></div>',
    '<div role="listbox" aria-label="A list"><div role="option" tabindex="0" aria-selected="false" data-odd>x</div></div>',
    '<div role="tablist" aria-label="Tabs"><div role="tab" tabindex="0" aria-selected="false" data-odd>x</div></div>',
    '<div role="checkbox" aria-checked="false" aria-label="A box" tabindex="0" data-odd></div>',
    '<div role="switch" aria-checked="false" aria-label="A switch" tabindex="0" data-odd></div>',
    '<select aria-label="A choice" data-odd><option>a</option></select>',
  ]) {
    await put(page, html, small)
    await expect(expectBigEnough(page), html).rejects.toThrow(/14 by 14: /)
    // And one that is big enough counts as one more, and is no fault.
    await page.locator('[data-odd]').evaluate((odd: HTMLElement) => Object.assign(odd.style, { width: '30px', height: '30px' }))
    expect(await expectBigEnough(page), html).toBe(before + 1)
    await takeAway(page)
  }
})

test('words that stand where nobody gets to see them are found', async ({ openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  await expect(page.getByRole('row').first()).toBeVisible()
  await expectNothingCutOff(page)
  for (const [html, style, says] of [
    ['<p data-odd>Nobody sees this</p>', { position: 'fixed', left: '-300px', top: '10px' }, /pixels out of the window at the left: <p data-odd/],
    ['<p data-odd>Nobody sees this</p>', { position: 'fixed', left: '1500px', top: '10px' }, /pixels out of the window at the right: <p data-odd/],
    ['<p data-odd>Nobody sees this</p>', { position: 'fixed', top: '2000px' }, /pixels out of the window at the bottom: <p data-odd/],
    ['<p data-odd>Nobody sees this</p>', { position: 'fixed', top: '-200px' }, /pixels out of the window at the top: <p data-odd/],
    ['<p data-odd>Nobody sees this</p>', { position: 'absolute', left: '-300px', top: '10px' }, /pixels out of the window at the left: <p data-odd/],
    ['<div data-odd><p>Half of this is out</p></div>', { position: 'fixed', right: '-40px', top: '10px' }, /pixels out of the window at the right: <p>Half/],
    ['<input aria-label="A field" value="A very long text that has no room in here at all" data-odd>', { width: '60px', height: '30px' }, /pixels too little room for its text: <input/],
  ] as const) {
    await put(page, html, style)
    await expect(expectNothingCutOff(page), JSON.stringify(style)).rejects.toThrow(says)
    await takeAway(page)
  }
  // What stands in the window, and a field that has room, are no fault.
  await put(page, '<p data-odd>Everybody sees this</p>', { position: 'fixed', right: '0', bottom: '0' })
  await expectNothingCutOff(page)
  await takeAway(page)
  await put(page, '<input aria-label="A field" value="Short" data-odd>', { width: '200px', height: '30px' })
  await expectNothingCutOff(page)
  await takeAway(page)
  // Nor is what somebody can scroll to.
  await put(page, `<div data-odd>${'<br>'.repeat(40)}<p>Far down in a box that scrolls</p></div>`, { position: 'fixed', left: '0', top: '0', height: '50px', overflow: 'auto' })
  await expectNothingCutOff(page)
})

const edit = (page: Page, edits: Edit[]) =>
  page.evaluate((all) => {
    const { store } = window as unknown as { store: Store }
    store.edit(JSON.parse(all) as Edit[]).catch(() => undefined)
  }, JSON.stringify(edits))

test('a change that is refused has to be said, wherever a screen says it', async ({ nonlinear, openWindow }) => {
  // The browser writes down each answer that is a no.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  const { title, priority } = await nonlinear.call({ view: { id: 'TST-2' } })
  // Something short: a message says it.
  await expectRefusalIsSaid(page, () => edit(page, [{ what: { issue: 'TST-2' }, changes: [{ field: 'priority', from: priority, to: 1 }] }]))
  // Words that no screen shows: they are in the list behind the bar. Afterwards the list is
  // closed and nothing of it is left, so the next one can come at once.
  await expectRefusalIsSaid(page, () => edit(page, [{ what: { issue: 'TST-2' }, changes: [{ field: 'title', from: title, to: 'Another title' }] }]))
  await expect(page.getByRole('dialog', { name: 'Not saved' })).toHaveCount(0)
  await expect(page.locator('.not-saved-bar')).toHaveCount(0)
  await expect(page.locator('.toast[data-stays]')).toHaveCount(0)
  await expectRefusalIsSaid(page, () => edit(page, [{ what: { issue: 'TST-2' }, changes: [{ field: 'title', from: title, to: 'Yet another title' }] }]))
  expect(await page.evaluate(() => (window as unknown as { store: Store }).store.unsaved().length)).toBe(0)
  // What a screen shows by itself, beside its field. The letters before that are only a draft.
  const field = page.getByRole('textbox', { name: 'The title of TST-1', exact: true })
  await expectRefusalIsSaid(page, async () => {
    await field.fill('Typed into the field')
    await field.press('Enter')
  })
})

test('a screen that keeps a refusal to itself is found', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  const { description } = await nonlinear.call({ view: { id: 'TST-1' } })
  // A screen that takes all of its issue from the window's list and then shows nothing of it:
  // that one is said nowhere. Here the test hides what the page shows of it.
  for (const shows of [page.getByRole('list', { name: 'Not saved' }), page.getByLabel('What isn’t saved of TST-1')]) {
    await shows.evaluate((part: HTMLElement) => {
      part.style.display = 'none'
    })
  }
  const quiet = () => edit(page, [{ what: { issue: 'TST-1' }, changes: [{ field: 'description', from: description, to: 'Kept quiet' }] }])
  await expect(expectRefusalIsSaid(page, quiet, { timeout: 2_000 })).rejects.toThrow(/nothing in the window says/)
  // And what changes nothing is no change.
  await expect(expectRefusalIsSaid(page, () => Promise.resolve(), { timeout: 1_000 })).rejects.toThrow(/sent nothing that changes/)
})
