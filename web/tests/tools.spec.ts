import { expect, expectNothingCutOff, expectWellMade, looks, test } from './nonlinear.ts'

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
