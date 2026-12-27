import type { Store } from '../src/store/store.ts'
import type { Edit } from '../src/wire/Edit.ts'
import { expect, expectNothingCutOff, expectRefusalIsSaid, expectWellMade, looks, test } from './nonlinear.ts'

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

test('a change that is refused has to be said, and a screen that keeps it to itself is found', async ({ nonlinear, openWindow }) => {
  // The browser writes down each answer that is a no.
  const page = await openWindow({ shows: 'dev', mayComplain: true })
  await expect(page.getByRole('row').first()).toBeVisible()
  const edit = (edits: Edit[]) =>
    page.evaluate((all) => {
      const { store } = window as unknown as { store: Store }
      store.edit(JSON.parse(all) as Edit[]).catch(() => undefined)
    }, JSON.stringify(edits))
  const { title, priority, description } = await nonlinear.call({ view: { id: 'TST-2' } })
  // Something short: a message says it.
  await expectRefusalIsSaid(page, () => edit([{ what: { issue: 'TST-2' }, changes: [{ field: 'priority', from: priority, to: 1 }] }]))
  // Words that no screen shows: they are in the list behind the bar.
  await expectRefusalIsSaid(page, () => edit([{ what: { issue: 'TST-2' }, changes: [{ field: 'title', from: title, to: 'Another title' }] }]))
  await page.keyboard.press('Escape')
  // What a screen shows by itself, beside its field. The letters before that are only a draft.
  const field = page.getByRole('textbox', { name: 'The title of TST-1', exact: true })
  await expectRefusalIsSaid(page, async () => {
    await field.fill('Typed into the field')
    await field.press('Enter')
  })
  // That screen shows only the first thing of its issue beside the field, and takes the others
  // from the window's list all the same. Without the page's own list of everything, the second
  // one is said nowhere.
  await page.getByRole('list', { name: 'Not saved' }).evaluate((list: HTMLElement) => {
    list.style.display = 'none'
  })
  const second = () => edit([{ what: { issue: 'TST-1' }, changes: [{ field: 'description', from: description, to: 'Kept quiet' }] }])
  await expect(expectRefusalIsSaid(page, second, { timeout: 2_000 })).rejects.toThrow(/nothing in the window says/)
  // And what changes nothing is no change.
  await expect(expectRefusalIsSaid(page, () => Promise.resolve(), { timeout: 1_000 })).rejects.toThrow(/sent nothing that changes/)
})
