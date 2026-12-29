import { expect, test, type Page } from '@playwright/test'
import { icons, layersOf, type IconName } from '../src/icons/icons.ts'
import { enter, openGallery } from './gallery.ts'

// Stamp cuts its marks out in the color of the ground, which whatever has a ground of its own says
// as `--ko`. If that is wrong, the marks are too, and "All issues" looks like "To do".

/** Every icon and mark that can be seen, and those that stand on another color than `--ko` says. */
function grounds(page: Page) {
  return page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'))
    const plain = (color: string) => {
      probe.style.color = color
      return getComputedStyle(probe).color
    }
    let count = 0
    const wrong = new Set<string>()
    for (const mark of document.querySelectorAll('svg.mark:not(.grip)')) {
      if (!mark.checkVisibility() || mark.getBoundingClientRect().width === 0) continue
      count++
      let on = mark.parentElement
      while (on && getComputedStyle(on).backgroundColor === 'rgba(0, 0, 0, 0)') on = on.parentElement
      const ground = on ? getComputedStyle(on).backgroundColor : 'none'
      const says = plain(getComputedStyle(mark).getPropertyValue('--ko'))
      if (says !== ground) wrong.add(`${mark.parentElement?.className ?? ''}: ${says}, but on ${on?.className ?? ''} it is ${ground}`)
    }
    probe.remove()
    return { count, wrong: [...wrong] }
  })
}

test('every icon in every set, on every ground, light and dark', async ({ page }) => {
  const said = await openGallery(page, { only: 'icons' })
  const seen = await page.evaluate(() => {
    const names = document.querySelectorAll('.icon-sheet:first-of-type .icon-sheet-names > span + span').length
    const rows = [...document.querySelectorAll<HTMLElement>('.icon-sheet-row[data-set]')]
    const cut = [...document.querySelectorAll<SVGGElement>('.icon-sheet-ground g[stroke="var(--ko)"]')]
    return {
      names,
      rows: rows.length,
      full: rows.filter((row) => row.querySelectorAll('svg').length === names).length,
      sizes: [...new Set([...document.querySelectorAll('.icon-sheet-row svg')].map((one) => one.getBoundingClientRect().width))],
      cut: cut.length,
      cutWrong: cut.filter((one) => {
        const ground = one.closest('.icon-sheet-ground')
        return !ground || getComputedStyle(one).stroke !== getComputedStyle(ground).backgroundColor
      }).length,
    }
  })
  expect(seen.names).toBeGreaterThanOrEqual(62)
  // Light and dark, eight grounds, three sets, three sizes.
  expect(seen.rows).toBe(2 * 8 * 3 * 3)
  expect(seen.full).toBe(seen.rows)
  expect(seen.sizes).toEqual([16, 18, 24])
  // The marks inside of a body, and the gap around what lies over one.
  const cutOut = (Object.keys(icons) as IconName[]).filter((name) => layersOf(name).det ?? layersOf(name).over)
  expect(cutOut).toContain('mock')
  expect(seen.cut).toBe(2 * 8 * 3 * cutOut.length)
  expect(seen.cutWrong).toBe(0)
  expect((await grounds(page)).wrong).toEqual([])
  expect(said).toEqual([])
})

// In this theme no two grounds have the same color.
const look = { theme: 'fleece', mode: 'dark', icons: 'stamp' }
/** What only Stamp draws: a filled shape, or a thick line. */
const stamped = 'svg.mark g:is([stroke-width="1.3"], [stroke-width="2.9"])'
/** A page that takes no look from its address would show the usual one, where a card and the page
    have the same color, and nothing would ever be wrong. */
const open = async (page: Page, where: Record<string, string> = {}) => {
  const said = await openGallery(page, { ...look, ...where })
  await expect(page.locator('html')).toHaveAttribute('data-theme', `${look.theme}-${look.mode}`)
  return said
}

const pages = [
  { name: 'the parts', least: 100 },
  { name: 'a list of issues', only: 'issues', least: 50 },
  { name: 'a board', only: 'issues', layout: 'board', least: 30 },
  { name: 'questions and checks', only: 'shared', least: 5 },
] as const
for (const { name, least, ...where } of pages) {
  test(`what is cut out of an icon has the color of what lies behind it: ${name}`, async ({ page }) => {
    const said = await open(page, where)
    const { count, wrong } = await grounds(page)
    expect(count).toBeGreaterThan(least)
    expect(wrong).toEqual([])
    await expect(page.locator(stamped).first()).toBeVisible()
    expect(said).toEqual([])
  })
}

for (const layout of ['list', 'board']) {
  test(`the same while issues are chosen, and while somebody searches: ${layout}`, async ({ page }) => {
    const said = await open(page, { only: 'issues', layout })
    await page.locator('[data-issue="TST-21"]').focus()
    await page.keyboard.press('x')
    await expect(page.getByRole('toolbar').locator(stamped).first()).toBeVisible()
    expect((await grounds(page)).wrong).toEqual([])
    await page.keyboard.press('Escape')
    await page.keyboard.press('Meta+f')
    await expect(page.getByRole('searchbox', { name: 'Search in this view' })).toBeVisible()
    expect((await grounds(page)).wrong).toEqual([])
    expect(said).toEqual([])
  })
}

test('the same for what opens over the page, and for what is pointed at', async ({ page }) => {
  const said = await open(page)
  // What opens hangs on the page itself, and has the set of what opened it all the same.
  const expectRight = async (inside: string) => {
    await expect(page.locator(inside).locator(stamped).first()).toBeVisible()
    expect((await grounds(page)).wrong, inside).toEqual([])
  }
  // Held down by the keyboard, without a pointer near it.
  const search = page.getByRole('button', { name: 'Search', exact: true }).first()
  await search.focus()
  await page.keyboard.down('Space')
  await expectRight('.icon-button[data-pressed]:not([data-hovered])')
  await page.keyboard.up('Space')
  await search.hover()
  await expectRight('.icon-button[data-hovered]')

  await enter(page, 'Filter')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toHaveAttribute('aria-activedescendant')
  await expectRight('.pop')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('menuitemcheckbox', { name: 'Overdue' })).toBeVisible()
  await expectRight('.pop')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('searchbox', { name: 'Filter by' })).toBeFocused()
  await page.keyboard.press('Escape')

  for (const name of ['Both values, long', 'All that isn’t saved', 'The command menu']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expectRight('.dialog-frame')
    await page.keyboard.press('Escape')
    await expect(page.locator('.veil')).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Seven that stay', exact: true }).click()
  await page.getByRole('button', { name: 'Something was refused', exact: true }).click()
  await expectRight('.toasts')
  expect(said).toEqual([])
})
