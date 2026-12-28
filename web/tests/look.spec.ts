import { readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { contrast } from '../src/theme/contrast.ts'
import { enter, expectNoBarriers, openGallery, palettes } from './gallery.ts'

/** A color as the browser gives it back, as `#rrggbb`. */
const hex = (rgb: string) =>
  `#${(rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`

for (const { theme, mode } of palettes) {
  test(`${theme}, ${mode}: every part can be read, and the page has nothing to complain about`, async ({ page }) => {
    const said = await openGallery(page, { theme, mode })
    await expect(page.locator('html')).toHaveAttribute('data-theme', `${theme}-${mode}`)
    await expectNoBarriers(page)
    expect(said).toEqual([])
  })

  test(`${theme}, ${mode}: menus, pickers and questions can be read`, async ({ page }) => {
    test.slow() // axe looks several times, and on a busy computer that takes long
    const said = await openGallery(page, { theme, mode })

    await enter(page, 'Filter')
    await expect(page.getByRole('searchbox', { name: 'Filter by' })).toHaveAttribute('aria-activedescendant')
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('menuitemcheckbox', { name: 'Overdue' })).toBeVisible()
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('searchbox', { name: 'Filter by' })).toBeFocused()
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Labels' }).click()
    await page.getByRole('option', { name: 'Small' }).click()
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Move the card' }).click()
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')

    // A day: one is looked at in the month, then something is typed that is none.
    await enter(page, '2026-12-28')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')
    await expect(page.locator('.month-day[data-looked]')).toHaveText('29')
    await expectNoBarriers(page, '.pop')
    await page.getByRole('textbox', { name: 'Type a day' }).fill('soonish')
    await expect(page.locator('.day-odd')).toBeVisible()
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    await enter(page, '2026-12-01 to 2027-01-08')
    await expect(page.locator('.month-day[data-band]')).toHaveCount(39)
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')

    // What the server found, and why something is off.
    await page.getByRole('button', { name: 'Add another' }).click()
    await page.keyboard.type('claim')
    await expect(page.locator('.pop mark')).toHaveCount(4)
    await expectNoBarriers(page, '.pop')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'End claim', exact: true }).hover()
    await expect(page.getByRole('tooltip')).toBeVisible()
    // It goes as soon as what the pointer is at can't be seen. So that stays in sight too.
    await expectNoBarriers(page, '.off-why, [data-off]:hover')
    await expect(page.getByRole('tooltip')).toBeVisible()
    expect(said).toEqual([])
  })

  test(`${theme}, ${mode}: dialogs and toasts can be read`, async ({ page }) => {
    test.slow()
    const said = await openGallery(page, { theme, mode })
    const press = (name: string) => page.getByRole('button', { name, exact: true }).click()

    for (const name of ['With buttons', 'With a long text', 'Both values, long', 'Both values, short', 'The command menu']) {
      await press(name)
      await expectNoBarriers(page, '.dialog-frame')
      await page.keyboard.press('Escape')
      await expect(page.locator('.veil')).toHaveCount(0)
    }

    await press('With a second line')
    await press('Seven that stay')
    await press('Something was refused')
    await expectNoBarriers(page, '.toasts')
    expect(said).toEqual([])
  })

  test(`${theme}, ${mode}: Tab gets everywhere, and shows where it is`, async ({ page }) => {
    await openGallery(page, { theme, mode })
    const places = await walk(page)
    // Each part that can be used is among them.
    for (const name of [
      'Create issue', 'Search', 'What should your agents call you?', 'Description', 'Title',
      'Ticked', 'Create another', 'Comments', 'Board', 'iCloud Drive', 'In review', 'Plum', 'Keep High', 'More', 'Filter',
      'Status', 'Labels', 'Which one leads it?', 'guide (example.com)', 'TST-14, Two agents can’t claim the same issue',
      'Table',
    ]) {
      expect(places.map((place) => place.name).join('\n'), name).toContain(name)
    }
    const faint = places.filter(({ ring, ground }) => !ring || contrast(hex(ring), hex(ground)) < 3)
    expect(faint).toEqual([])
  })
}

/** Goes through the page with Tab. At each stop: what it is, the color of what shows that
    the keyboard is there, and the color around that. */
async function walk(page: Page) {
  const places: { name: string; ring: string | null; ground: string }[] = []
  // The three plain lists at the top belong to the gallery, not to us.
  await page.locator('.gallery-top select').last().focus()
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press('Tab')
    const place = await page.evaluate(() => {
      const at = document.activeElement
      if (!at || at === document.body || at.closest('.gallery-top')) return null
      const clear = 'rgba(0, 0, 0, 0)'
      const groundOf = (from: Element | null): string => {
        for (let one = from; one; one = one.parentElement) {
          const color = getComputedStyle(one).backgroundColor
          if (color !== clear) return color
        }
        return clear
      }
      const name = [
        at.getAttribute('aria-label'),
        ...(at.getAttribute('aria-labelledby')?.split(' ') ?? []).map((id) => document.getElementById(id)?.textContent),
        ...('labels' in at ? [...((at.labels ?? []) as NodeListOf<Element>)].map((label) => label.textContent) : []),
        at.textContent,
      ].join(' ')
      // A ring around the thing itself, or around the label of a box that can't be seen.
      for (const one of [at, at.closest('label')]) {
        const style = one && getComputedStyle(one)
        if (style && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2) {
          const inside = parseFloat(style.outlineOffset) < 0
          return { name, ring: style.outlineColor, ground: groundOf(inside ? one : one.parentElement) }
        }
      }
      // Where one writes it is the edge of the field, or the caret alone.
      const field = at.closest('.field-box')
      if (!field) return { name, ring: null, ground: clear }
      const style = getComputedStyle(field)
      const ring = field.closest('.field-bare') ? getComputedStyle(at).caretColor : style.borderTopColor
      return { name, ring, ground: groundOf(field.parentElement) }
    })
    if (!place) return places
    places.push(place)
  }
  throw new Error('Tab never came to the end of the page.')
}

test('what can be pressed is at least 24 by 24 pixels', async ({ page }) => {
  await openGallery(page)
  await page.getByRole('button', { name: 'With something to press' }).click()
  await page.getByRole('button', { name: 'One that stays' }).click()
  const small = await page.evaluate(() => {
    const found: string[] = []
    let seen = 0
    const all = '.gallery-part, .toasts'
    for (const one of document.querySelectorAll(
      ['button', 'input', 'textarea', '[role=link]', 'a'].map((what) => `:is(${all}) ${what}`).join(),
    )) {
      // Links within a line of text may be as low as the line.
      if (one.closest('.markdown p, .markdown li')) continue
      const target = one.closest('label') ?? one
      if (target.closest('[aria-hidden=true], [hidden]') || !target.checkVisibility()) continue
      target.scrollIntoView({ block: 'center' })
      const { x, y, width, height } = target.getBoundingClientRect()
      seen++
      // Not what it measures, but what a press half a pixel within 24 by 24 really hits.
      const [middleX, middleY] = [x + width / 2, y + height / 2]
      const hits = [[-11.5, 0], [11.5, 0], [0, -11.5], [0, 11.5]].every(([dx = 0, dy = 0]) => {
        const hit = document.elementFromPoint(middleX + dx, middleY + dy)
        return hit && (target.contains(hit) || hit.closest('.field-box')?.contains(target))
      })
      if (!hits) found.push(`${String(width)} by ${String(height)}: ${target.outerHTML.slice(0, 160)}`)
    }
    return { found, seen }
  })
  expect(small.found).toEqual([])
  expect(small.seen).toBeGreaterThan(60)
})

test('a browser gets only the fonts that are used', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    const name = /([A-Za-z]+)-[\w-]+\.(woff2|ttf)$/.exec(request.url())?.[1]
    if (name) asked.push(name)
  })
  await page.goto(`http://127.0.0.1:${process.env['WINDOW_PORT'] ?? ''}/`)
  await expect(page.getByRole('heading', { name: 'Nonlinear' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  expect(asked).toEqual(['AtkinsonHyperlegibleNext'])

  for (const [font, file] of [['lexend', ['Lexend']], ['literata', ['Literata']], ['mac', []]] as const) {
    asked.length = 0
    await openGallery(page, { font })
    // The gallery also shows code.
    expect(asked.sort()).toEqual([...file, 'JetBrainsMono'].sort())
  }
})

test('light or dark follows the Mac, also while the window is open', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await openGallery(page, { mode: 'mac', theme: 'indigo' })
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-theme', 'indigo-light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(html).toHaveAttribute('data-theme', 'indigo-dark')
  await expect(html).toHaveCSS('color-scheme', 'dark')
})

test('nothing moves if the Mac says so', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openGallery(page)
  await page.getByRole('button', { name: 'One that stays' }).click()
  await page.getByRole('button', { name: 'With buttons' }).click()
  await expect(page.getByRole('dialog', { name: 'Add an account' })).toBeVisible()
  const moving = () =>
    page.evaluate(() => document.getAnimations().filter((one) => one.playState === 'running').length)
  expect(await moving()).toBe(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await moving()).toBeGreaterThan(0)
})

test('lines are as strong as quiet words if the Mac asks for more contrast', async ({ page }) => {
  await openGallery(page)
  const edge = () =>
    page.getByRole('button', { name: 'With buttons' }).evaluate((one) => getComputedStyle(one).borderTopColor)
  const faint = await edge()
  await page.emulateMedia({ contrast: 'more' })
  expect(contrast(hex(await edge()), '#ffffff')).toBeGreaterThan(4.5)
  expect(contrast(hex(faint), '#ffffff')).toBeLessThan(3)
})

for (const font of ['atkinson', 'lexend', 'shantell-sans']) {
  test(`in the smallest window no words are cut off: ${font}`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 640 })
    await openGallery(page, { font })
    expect(await cutOff(page)).toEqual([])
    for (const name of ['With buttons', 'Both values, long', 'Both values, short']) {
      await page.getByRole('button', { name, exact: true }).click()
      expect(await cutOff(page), name).toEqual([])
      const box = await page.locator('.dialog-frame').boundingBox()
      expect(box?.y, name).toBeGreaterThanOrEqual(24)
      expect((box?.y ?? 0) + (box?.height ?? 0), name).toBeLessThanOrEqual(640 - 24)
      await page.keyboard.press('Escape')
      await expect(page.locator('.veil')).toHaveCount(0)
    }
  })
}

/** Words that are wider than what they stand in, where nothing scrolls. */
function cutOff(page: Page) {
  return page.evaluate(() => {
    const found: string[] = []
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page')
    for (const one of document.querySelectorAll('body *')) {
      if (one.closest('.unseen, svg, select, input, textarea, [aria-hidden=true]')) continue
      // React Aria puts what only VoiceOver reads into boxes of one pixel.
      if (one.clientWidth <= 1) continue
      const { overflowX } = getComputedStyle(one)
      const wide = one.scrollWidth - one.clientWidth
      if (one.clientWidth > 0 && wide > 1 && overflowX !== 'auto' && overflowX !== 'scroll') {
        found.push(`${String(wide)} pixels: ${one.outerHTML.slice(0, 160)}`)
      }
    }
    return found
  })
}

test('the gallery is in nothing that ships', () => {
  const folder = join(import.meta.dirname, '../dist')
  const dist = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  expect(dist).toContain('index.html')
  // A tool can leave a hidden folder. Its contents still count, apart from Finder files.
  const galleries = dist.filter((name) => {
    if (!/gallery/i.test(name) || basename(name) === '.DS_Store') return false
    return !basename(name).startsWith('.') || !statSync(join(folder, name)).isDirectory()
  })
  expect(galleries).toEqual([])
})
