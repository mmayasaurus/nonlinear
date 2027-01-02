import type { Page } from '@playwright/test'
import { settingsHref, settingsPages, type SettingsPage, type SettingsPageId } from '../src/screens/settings/table.ts'
import { inLooks, palettes, twoPalettes } from './gallery.ts'
import { expect, expectBigEnough, expectNoBarriers, expectNothingCutOff, expectWellMade, test } from './nonlinear.ts'
import { waitForKeys } from './real-parts.ts'
import { isOnlySlow } from './said.ts'

// The settings left list: visual/split/scroll gallery checks (`gallery.html?only=settings`) and
// real-frame checks against `shell.tsx` (`openWindow({ shows: 'shell' })`) with the real pages.

const shell = { shows: 'shell' } as const

async function openGallery(page: Page, params: Record<string, string> = {}): Promise<string[]> {
  const said: string[] = []
  page.on('console', (message) => { if (!isOnlySlow(message)) said.push(`${message.type()}: ${message.text()}`) })
  page.on('pageerror', (error) => said.push(`error: ${error.message}`))
  const query = new URLSearchParams({ only: 'settings', mode: 'light', ...params })
  await page.goto(`http://127.0.0.1:${process.env['GALLERY_PORT'] ?? ''}/gallery.html?${query.toString()}`)
  await expect(page.getByRole('main')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return said
}

const path = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search
const nav = (page: Page, name = 'Settings') => page.getByRole('navigation', { name })
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1, exact: true })
const findBox = (page: Page) => page.getByRole('searchbox', { name: 'Find a setting' })
const resultsGroup = (page: Page) => page.getByRole('group', { name: 'Search results' })

/** Whether the focus is on the row of a setting, or on what is in it. */
const isOn = (page: Page, id: string) => page.evaluate((one) => {
  const at = document.activeElement?.closest(`[data-setting="${one}"]`)
  return at !== null && at !== undefined
}, id)
const entries = ['General', 'Appearance', 'Notifications', 'Search', 'Backups', 'Permissions', 'Chats and memory', 'Rules', 'Tools and skills', 'AI accounts', 'Local models']

const looked = process.env['PALETTES'] === 'all' ? palettes : twoPalettes

// ---- Gallery: visual layouts, split areas, small-window scroll, and Tab with foot + edge ----

for (const { theme, mode } of looked) {
  test(`${theme}, ${mode}: settings list views are readable with no barriers or cut-off text`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const [label, params] of [
      ['general', {}],
      ['accounts', { at: '/settings/accounts' }],
      ['chats', { at: '/settings/chats' }],
      ['find', { find: 'refresh' }],
    ] as const) {
      await test.step(label, async () => {
        const said = await openGallery(page, { theme, mode, ...params })
        await expectNoBarriers(page)
        await expectNothingCutOff(page, label)
        await expectBigEnough(page)
        expect(said).toEqual([])
      })
    }
  })
}

test('Settings has eleven entries in three groups, no top tabs, "Everything is saved", and the foot strip', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const said = await openGallery(page)
  const side = nav(page, 'Settings')
  await expect(side).toBeVisible()
  await expect(side.getByRole('button', { name: 'Back to app' })).toBeVisible()
  await expect(findBox(page)).toBeVisible()

  for (const group of ['App', 'Agents', 'AI']) await expect(side.getByRole('heading', { name: group, level: 2, exact: true })).toBeVisible()
  await expect(side.locator('a[data-setting-nav]')).toHaveText(entries)
  await expect(side.getByRole('link', { name: 'General', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(side.getByRole('link', { name: 'Appearance', exact: true })).not.toHaveAttribute('aria-current')

  // Page head has its own name, "Everything is saved", and no top tabs.
  await expect(heading(page, 'General')).toBeVisible()
  await expect(page.getByRole('main').getByText('Everything is saved')).toBeVisible()
  await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)

  // Foot strip shows Waiting on you with its number and the agents on shift.
  const foot = side.getByRole('group', { name: 'Waiting on you and agents on shift' })
  await expect(foot.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeVisible()
  await expect(foot.getByRole('link', { name: /agent-a.*Working/ })).toBeVisible()
  await expect(foot.getByRole('link', { name: /agent-d.*Waiting on you/ })).toBeVisible()
  await expect(foot.getByRole('link', { name: /agent-b.*Stuck/ })).toBeVisible()

  // Switching pages updates the heading and current marker, never showing top tabs.
  for (const pageName of entries.slice(1)) {
    await side.getByRole('link', { name: pageName, exact: true }).click()
    await expect(heading(page, pageName)).toBeVisible()
    await expect(side.getByRole('link', { name: pageName, exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)
  }
  expect(said).toEqual([])
})

test('Find a setting looks through every page and updates aria-activedescendant', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page)
  const search = findBox(page)
  await search.click()
  await search.fill('refresh')
  const results = resultsGroup(page)
  await expect(results).toContainText('3 found')
  const links = results.getByRole('link')
  await expect(links).toHaveCount(3)

  const id0 = await links.nth(0).getAttribute('id')
  const id1 = await links.nth(1).getAttribute('id')
  const id2 = await links.nth(2).getAttribute('id')
  expect(id0).toBeTruthy()
  await expect(search).toHaveAttribute('aria-activedescendant', id0 ?? '')
  await expect(links.nth(0)).toHaveAttribute('aria-current', 'true')

  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', id1 ?? '')
  await expect(links.nth(1)).toHaveAttribute('aria-current', 'true')

  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', id2 ?? '')
  await expect(links.nth(2)).toHaveAttribute('aria-current', 'true')

  await search.press('Enter')
  await expect(heading(page, 'Chats and memory')).toBeVisible()
})

test('in the smallest window (960 by 640) all eleven entries and the foot are in sight', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  const said = await openGallery(page, { font: 'lexend' })
  await expectNoBarriers(page)
  await expectNothingCutOff(page)
  await expectBigEnough(page)

  const metrics = await page.evaluate(() => {
    const scroll = document.querySelector('.set-side-scroll')
    const foot = document.querySelector('.set-side-foot')
    return {
      pageOverflow: document.documentElement.scrollHeight - window.innerHeight,
      listHidden: scroll ? scroll.scrollHeight - scroll.clientHeight : -1,
      footBottom: foot ? foot.getBoundingClientRect().bottom : 0,
    }
  })
  expect(metrics.pageOverflow).toBe(0)
  expect(metrics.listHidden).toBe(0)
  expect(metrics.footBottom).toBeLessThanOrEqual(640)

  await expect(page.getByRole('link', { name: 'Local models', exact: true })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeInViewport({ ratio: 1 })
  expect(said).toEqual([])
})

test('with foot and edge: arrows walk list and agents, Tab takes five stops to the page, and VoiceOver hears one landmark', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page)
  const side = nav(page, 'Settings')

  // One landmark "Settings", persistent status, page groups, foot strip, and resize edge.
  await expect(side).toMatchAriaSnapshot(`
    - navigation "Settings":
      - button "Back to app"
      - searchbox "Find a setting"
      - status
      - group "App":
        - heading "App" [level=2]
        - list:
          - listitem:
            - link "General"
          - listitem:
            - link "Appearance"
          - listitem:
            - link "Notifications"
          - listitem:
            - link "Search"
          - listitem:
            - link "Backups"
      - group "Agents":
        - heading "Agents" [level=2]
        - list:
          - listitem:
            - link "Permissions"
          - listitem:
            - link "Chats and memory"
          - listitem:
            - link "Rules"
          - listitem:
            - link "Tools and skills"
      - group "AI":
        - heading "AI" [level=2]
        - list:
          - listitem:
            - link "AI accounts"
          - listitem:
            - link "Local models"
      - group "Waiting on you and agents on shift":
        - link "Waiting on you 4"
        - heading "On shift now" [level=2]:
          - button "On shift now" [expanded]
        - list "Agents on shift":
          - listitem:
            - link /agent-a/
          - listitem:
            - link /agent-c/
          - listitem:
            - link /agent-d/
          - listitem:
            - link /agent-b/
      - separator "Sidebar width"
  `)

  // Arrows move across all groups in the list.
  const entry = (name: string) => side.getByRole('link', { name, exact: true })
  await entry('General').focus()
  for (const name of entries.slice(1)) {
    await page.keyboard.press('ArrowDown')
    await expect(entry(name)).toBeFocused()
  }
  await page.keyboard.press('Home')
  await expect(entry('General')).toBeFocused()
  await page.keyboard.press('End')
  await expect(entry('Local models')).toBeFocused()

  // Tab from the list stops at the heading and once among the agents.
  await page.keyboard.press('Tab')
  await expect(side.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(side.getByRole('button', { name: 'On shift now' })).toBeFocused()

  await page.keyboard.press('Tab')
  await expect(side.getByRole('link', { name: /agent-a/ })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(side.getByRole('link', { name: /agent-c/ })).toBeFocused()
  await page.keyboard.press('End')
  await expect(side.getByRole('link', { name: /agent-b/ })).toBeFocused()
  await page.keyboard.press('Home')
  await expect(side.getByRole('link', { name: /agent-a/ })).toBeFocused()

  await page.keyboard.press('Tab')
  const edge = side.getByRole('separator', { name: 'Sidebar width' })
  await expect(edge).toBeFocused()
  await edge.press('Home')
  await expect(edge).toHaveAttribute('aria-valuemin', '212')
  await expect(edge).toHaveAttribute('aria-valuenow', '212')

  await page.keyboard.press('Tab')
  const insideMain = await page.evaluate(() => document.getElementById('content')?.contains(document.activeElement) ?? false)
  expect(insideMain).toBe(true)
})

test('Tools and skills: a long list goes on while it scrolls, and a list that can’t be read says so above it', async ({ page }) => {
  const said = await openGallery(page, { more: '250' })
  await nav(page).getByRole('link', { name: 'Tools and skills', exact: true }).click()
  await page.getByRole('radio', { name: 'Skills', exact: true }).press('Space')
  const list = page.getByRole('list', { name: 'Skills', exact: true })
  await expect(page.getByText('251 skills in')).toBeVisible()
  await expect(list.locator(':scope > li').first()).toContainText('Some skills may be missing')
  await expect(list).not.toContainText('Guide 0250')
  for (const guide of ['Guide 0099', 'Guide 0199', 'Guide 0250']) await list.getByRole('heading', { name: new RegExp(guide) }).scrollIntoViewIfNeeded()
  await expect(list.getByRole('heading', { name: /Guide/ })).toHaveCount(250)
  expect(said).toEqual([])
})

// ---- Real Shell (`shell.tsx`) with real stage 1 pages ----

test('in the real Shell: Tab + Enter (80 ms), pointer click, everyday words, dimmed list Enter, and first-page titles', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await mainNav(page).getByRole('link', { name: 'Settings', exact: true }).click()

  // The first page carries its name in the title and main landmark, too.
  await expect(heading(page, 'General')).toBeVisible()
  await expect(page).toHaveTitle('Settings: General')
  await expect(page.getByRole('main')).toHaveAccessibleName('Settings: General')
  await expectWellMade(page)

  const side = nav(page, 'Settings')
  await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)

  // Tab from "Find a setting" to a hit on another page, then press Enter with 80 ms hold.
  await side.getByRole('link', { name: 'Permissions', exact: true }).click()
  await expect(heading(page, 'Permissions')).toBeVisible()
  const search = findBox(page)
  const results = resultsGroup(page)
  await search.click()
  await search.fill('typeface')
  await expect(results).toContainText('1 found')
  const fontHit = results.getByRole('link', { name: /^Whole app/ })
  await expect(search).toHaveAttribute('aria-activedescendant', (await fontHit.getAttribute('id')) ?? '')
  await page.keyboard.press('Tab')
  await expect(fontHit).toBeFocused()
  await page.keyboard.press('Enter', { delay: 80 })
  await expect(heading(page, 'Appearance')).toBeVisible()
  expect(path(page)).toBe('/settings/appearance?setting=font')
  await expect(search).toHaveValue('')
  await expect(page.locator('[data-setting=font] :focus')).toHaveCount(1)

  // Pointer click on a hit ("colour" finds "Theme") empties search and focuses the setting.
  await search.click()
  await search.fill('colour')
  await results.getByRole('link', { name: /^Theme/ }).click()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { checked: true })).toBeFocused()

  // Slash and switch words find settings and move focus there.
  await search.click()
  await search.fill('Light/dark')
  await search.press('Enter')
  await expect(page.getByRole('radiogroup', { name: 'Light or dark' }).getByRole('radio', { checked: true })).toBeFocused()

  await search.click()
  await search.fill('an agent is stuck')
  await search.press('Enter')
  await expect(heading(page, 'Notifications')).toBeVisible()
  await expect(page.locator('[data-setting="tell-me.stuck"]').getByRole('switch')).toBeFocused()

  // Enter on a dimmed list entry while searching opens the page, empties search, and marks it open.
  await search.click()
  await search.fill('backups')
  await expect(page.locator('.set-side-groups')).toHaveAttribute('data-dimmed', 'true')
  const permissionsLink = side.getByRole('link', { name: 'Permissions', exact: true })
  await permissionsLink.focus()
  await page.keyboard.press('Enter', { delay: 80 })
  await expect(heading(page, 'Permissions')).toBeVisible()
  await expect(search).toHaveValue('')
  await expect(permissionsLink).toHaveAttribute('aria-current', 'page')

  // Nothing found says so, Clear search empties and keeps focus, Esc empties first then leaves.
  await search.click()
  await search.fill('xyznothing')
  await expect(results).toContainText('Nothing found')
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()

  await search.fill('backups')
  await expect(results).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await expect(side).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
})

test('in the real Shell: ⌘-click on a setting opens its own tab with the part of the page', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/settings' })
  await findBox(page).fill('typeface')
  await resultsGroup(page).getByRole('link', { name: /^Whole app/ }).click({ modifiers: ['Meta'] })
  await expect(heading(page, 'Appearance')).toBeVisible()
  expect(new URL(page.url()).search).toBe('?setting=font')
  const tabs = page.getByRole('tablist', { name: 'Window tabs' }).getByRole('tab')
  await expect(tabs).toHaveCount(2)
  await expect.poll(() => isOn(page, 'font')).toBe(true)
  await tabs.first().click()
  await expect(heading(page, 'General')).toBeVisible()
  await nav(page, 'Settings').getByRole('link', { name: 'Appearance', exact: true }).click()
  await expect(heading(page, 'Appearance')).toBeVisible()
  await expect(findBox(page)).toHaveValue('')
  await expect(page.getByRole('main')).toBeFocused()
})

test('in the real Shell: Your name resets on Esc, keeps settings open while writing, and passes ⌘[ through', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await mainNav(page).getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(heading(page, 'General')).toBeVisible()

  const nameField = page.getByRole('textbox', { name: 'Your name' })
  await nameField.fill('Someone else')
  await nameField.press('Escape')
  await expect(nameField).toHaveValue('Owner')
  await expect(nav(page, 'Settings')).toBeVisible()

  // Even when nothing is written, Esc in a writing field on the page does not kick out of settings.
  await nameField.press('Escape')
  await expect(nav(page, 'Settings')).toBeVisible()

  // Unused keys like ⌘[ pass through Your name to the window and navigate back.
  await nameField.press('Meta+[')
  await expect(heading(page, 'Inbox')).toBeVisible()
  expect(path(page)).toBe('/inbox')
})

test('in the real Shell: Back to app and Esc survive a reload via history entry state', async ({ openWindow }) => {
  // Loading the page again cuts off what it still asks for.
  const page = await openWindow({ ...shell, path: '/team/TST/issues?view=board', causes: [/^failed: \/v1\/(changes|call)$/] })
  await expect(heading(page, 'All issues of Test')).toBeVisible()

  await mainNav(page).getByRole('link', { name: 'Settings', exact: true }).click()
  const side = nav(page, 'Settings')
  await side.getByRole('link', { name: 'Appearance', exact: true }).click()
  await side.getByRole('link', { name: 'Permissions', exact: true }).click()
  await expect(heading(page, 'Permissions')).toBeVisible()

  await page.reload()
  await expect(heading(page, 'Permissions')).toBeVisible()
  await side.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues?view=board')

  // Same with Esc after reload.
  await mainNav(page).getByRole('link', { name: 'Settings', exact: true }).click()
  await side.getByRole('link', { name: 'Backups', exact: true }).click()
  await expect(heading(page, 'Backups')).toBeVisible()
  await page.reload()
  await expect(heading(page, 'Backups')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading(page, 'All issues of Test')).toBeVisible()
  expect(path(page)).toBe('/team/TST/issues?view=board')
})

test('in the real Shell: renamed buttons keep focus via data-setting and missing settings say so', async ({ openWindow }) => {
  const page = await openWindow({ ...shell, path: '/settings?settings=empty' })
  await expect(heading(page, 'General')).toBeVisible()
  const search = findBox(page)
  const messages = page.getByRole('region', { name: 'Messages' })

  // Backups: "Back up now" -> "Try again" gets focus; "Restore from a backup" says none yet.
  await search.click()
  await search.fill('Back up now')
  await search.press('Enter')
  await expect(heading(page, 'Backups')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused()

  await search.click()
  await search.fill('Restore from a backup')
  await search.press('Enter')
  await expect(messages).toContainText('No backups to restore yet.')

  // Crew stands in the app: "Add an agent" opens it there, with the focus on "Resume draft".
  await search.click()
  await search.fill('Add an agent')
  await search.press('Enter')
  await expect(heading(page, 'Crew')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume adding an agent' })).toBeFocused()
  await expect(mainNav(page)).toBeVisible()
  await page.keyboard.press('Meta+[')
  await expect(heading(page, 'Backups')).toBeVisible()

  await search.click()
  await search.fill('Retired')
  await search.press('Enter')
  await expect(messages).toContainText('No retired agents.')
  await page.keyboard.press('Meta+[')
  await expect(heading(page, 'Backups')).toBeVisible()

  // AI accounts: "Add an account" -> "Resume draft" gets focus; "Refresh" says no account yet.
  await search.click()
  await search.fill('Add an account')
  await search.press('Enter')
  await expect(heading(page, 'AI accounts')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Resume account setup' })).toBeFocused()

  await search.click()
  await search.fill('sign-in status')
  await search.press('Enter')
  await expect(messages).toContainText('No accounts to refresh yet.')
})

test('every setting is found by its name with the keyboard, its fold opens, and it has the focus or the window says why it isn’t there', async ({ openWindow }) => {
  test.slow()
  const page = await openWindow({ path: '/settings', mayComplain: true })
  await expect(heading(page, 'General')).toBeVisible()
  const search = findBox(page)
  const messages = page.getByRole('region', { name: 'Messages' })
  const landed = () => page.evaluate(() => {
    const content = document.getElementById('content')
    const active = document.activeElement
    return content !== null && active !== null && active !== content && content.contains(active)
  })
  /** What isn't there although nothing in the table says that it can be missing. All of it at once. */
  const missing: string[] = []
  for (const [id, { name, behind, settings }] of Object.entries(settingsPages as Readonly<Record<SettingsPageId, SettingsPage>>)) {
    // Practice stands behind a row of General, and has no entry of its own.
    if (behind !== undefined) continue
    await test.step(name, async () => {
      for (const setting of settings) {
        const why = setting.ifMissing ?? `${setting.name} isn’t on this page right now.`
        await search.focus()
        await search.fill(setting.name)
        const hit = resultsGroup(page).locator(`a[href="${settingsHref(id as SettingsPageId, { setting: setting.id })}"]`)
        await hit.focus()
        await page.keyboard.press('Enter')
        await expect(heading(page, name)).toBeVisible()
        const isThere = async () => await landed() ? 'there' : (await messages.textContent())?.includes(why) ? 'missing' : 'looked for'
        await expect.poll(isThere, `${name} > ${setting.name}`).not.toBe('looked for')
        if (!(await landed())) {
          if (setting.ifMissing === undefined) missing.push(`${name} > ${setting.name}`)
        } else if (setting.folded) await expect(page.locator(`[data-setting="${setting.id}"]`)).toBeVisible()
      }
    })
  }
  expect(missing).toEqual([])
})

test('the command menu finds a setting by its old name, too, and opens the fold that it is in', async ({ openWindow }) => {
  // The window with the made-up pages has no command menu.
  const page = await openWindow({ path: '/settings' })
  await waitForKeys(heading(page, 'General'))
  const menu = page.getByRole('dialog', { name: 'Command menu' })
  for (const [words, name, id] of [
    ['words in a passage', 'Words per passage', 'finding.words'],
    ['the non command', 'Terminal tool (non)', 'the-command-non'],
    ['agent names in folders', 'Ask before trusting an agent name in a new folder', 'ask-about-folders'],
  ] as const) {
    await page.keyboard.press('Meta+k')
    await menu.getByRole('searchbox').fill(words)
    // What comes up under a pointer that rests takes no press.
    await page.mouse.move(3, 3)
    await menu.getByRole('menuitem', { name }).first().click()
    await expect(menu).toHaveCount(0)
    await expect.poll(() => isOn(page, id)).toBe(true)
  }
})

for (const size of ['usual', 'least'] as const) {
  test(`the list and old addresses in the ${size} window: eleven entries, and the right row with the focus on it`, async ({ openWindow }) => {
    test.slow()
    for (const [old, name, id] of [
      ['/preferences/look?part=fonts', 'Appearance', 'font'],
      ['/preferences/docs', 'General', 'word-count'],
      ['/preferences?setting=tell-me.stuck', 'Notifications', 'tell-me.stuck'],
      ['/preferences/permissions?group=ai', 'Permissions', 'by-ai'],
      ['/crew/accounts?setting=api-keys', 'AI accounts', 'api-keys'],
      // Today's address, with a row that is folded.
      ['/settings/search?setting=finding.words', 'Search', 'finding.words'],
    ] as const) {
      await test.step(old, async () => {
        // The reload below ends what is on its way.
        const page = await openWindow({ path: old, size, causes: [/^failed: \/v1\/(changes|call)$/] })
        await expect(heading(page, name)).toBeVisible()
        await expect(nav(page).locator('a[data-setting-nav]')).toHaveText(entries)
        await expect(nav(page).getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page')
        await expect.poll(() => isOn(page, id)).toBe(true)
        await expect(page.locator(`[data-setting="${id}"]`).first()).toBeInViewport()
        await expectWellMade(page)
        await page.reload()
        await expect.poll(() => isOn(page, id)).toBe(true)
        await expect(page.locator(`[data-setting="${id}"]`).first()).toBeInViewport()
        await page.close()
      })
    }
  })
}

for (const scrolls of [false, true]) {
  test(`what comes in above a setting ${scrolls ? 'moves nothing once somebody has scrolled' : 'leaves it in sight'}`, async ({ openWindow }) => {
    const page = await openWindow({ path: '/settings', size: 'least' })
    await waitForKeys(heading(page, 'General'))
    let answer = () => {}
    const waits = new Promise<void>((resolve) => { answer = resolve })
    await page.route('**/v1/call', async (route) => {
      const { op } = route.request().postDataJSON() as { op: unknown }
      if (JSON.stringify(op) === '{"window":"finding"}') await waits
      await route.fallback()
    })
    await findBox(page).fill('Words per passage')
    await findBox(page).press('Enter')
    await expect.poll(() => isOn(page, 'finding.words')).toBe(true)
    const row = page.locator('[data-setting="finding.words"]')
    await expect(row).toBeInViewport()
    const above = page.getByRole('heading', { name: 'Search by meaning', exact: true }).first()
    await expect(above).toHaveCount(0)
    const box = page.locator('.prefs-scroll')
    if (scrolls) {
      await box.hover()
      await page.mouse.wheel(0, -5_000)
      await expect.poll(() => box.evaluate((one) => one.scrollTop)).toBe(0)
    }
    answer()
    await expect(above).toBeAttached()
    await page.waitForTimeout(300)
    if (scrolls) expect(await box.evaluate((one) => one.scrollTop)).toBe(0)
    else await expect(row).toBeInViewport()
  })
}

test('in the real Shell: late-loading pages focus the found setting without false missing messages, give up on input, and report missing once loaded', async ({ openWindow }) => {
  const slow = await openWindow({ ...shell, path: '/settings?delay=600' })
  await expect(slow.getByRole('textbox', { name: 'Your name' })).toBeVisible({ timeout: 5_000 })
  const slowSearch = findBox(slow)
  const slowMessages = slow.getByRole('region', { name: 'Messages' })
  await slowSearch.click()
  await slowSearch.fill('Retired')
  await slowSearch.press('Enter')
  await expect(heading(slow, 'Crew')).toBeVisible()
  await expect(slow.locator('main [aria-busy="true"]')).toBeVisible()
  await expect(slowMessages).not.toContainText('No retired agents.')
  await expect(slow.getByRole('button', { name: /^Reactivate / }).first()).toBeFocused({ timeout: 5_000 })
  await expect(slowMessages).not.toContainText('No retired agents.')

  // Crew stands in the app. The settings are one step back.
  await slow.keyboard.press('Meta+[')
  await expect(heading(slow, 'General')).toBeVisible()

  // User starts typing in "Find a setting" before the delayed page arrives: focus is not stolen.
  await slowSearch.click()
  await slowSearch.fill('Back up now')
  await slowSearch.press('Enter')
  await expect(heading(slow, 'Backups')).toBeVisible()
  await expect(slow.locator('main [aria-busy="true"]')).toBeVisible()
  await slowSearch.click()
  await slowSearch.fill('font')
  await expect(slow.getByRole('button', { name: 'Back up now' })).toBeVisible({ timeout: 5_000 })
  await expect(slowSearch).toBeFocused()
  await expect(slowMessages).not.toContainText('isn’t on this page')

  // Truly missing: stays quiet while loading, says missing only after loaded.
  const missing = await openWindow({ ...shell, path: '/settings?delay=600&settings=empty' })
  await expect(missing.getByRole('textbox', { name: 'Your name' })).toBeVisible({ timeout: 5_000 })
  const missingSearch = findBox(missing)
  const missingMessages = missing.getByRole('region', { name: 'Messages' })
  await missingSearch.click()
  await missingSearch.fill('Retired')
  await missingSearch.press('Enter')
  await expect(heading(missing, 'Crew')).toBeVisible()
  await expect(missing.locator('main [aria-busy="true"]')).toBeVisible()
  await expect(missingMessages).not.toContainText('No retired agents.')
  await expect(missing.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 5_000 })
  await expect(missingMessages).toContainText('No retired agents.')
})

test('in the real Shell: Back to app forgets an overwritten forward step and opens Waiting on you', async ({ openWindow }) => {
  // Reviewer's steps: Inbox, Settings, "Waiting on you" at the foot, ⌘[, Appearance, Permissions, "Back to app".
  const page = await openWindow({ ...shell, path: '/inbox' })
  await expect(heading(page, 'Inbox')).toBeVisible()
  await mainNav(page).getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(heading(page, 'General')).toBeVisible()

  const side = nav(page, 'Settings')
  await side.locator('.set-side-waiting').click()
  await expect(heading(page, 'Waiting on you')).toBeVisible()

  await page.keyboard.press('Meta+[')
  await expect(heading(page, 'General')).toBeVisible()
  await side.getByRole('link', { name: 'Appearance', exact: true }).click()
  await expect(heading(page, 'Appearance')).toBeVisible()
  await side.getByRole('link', { name: 'Permissions', exact: true }).click()
  await expect(heading(page, 'Permissions')).toBeVisible()

  await side.getByRole('button', { name: 'Back to app' }).click()
  await expect(heading(page, 'Waiting on you')).toBeVisible()
  expect(path(page)).toBe('/waiting')
})

test('when a focused agent at the foot goes off shift, focus moves to the agent standing there now, else Waiting on you', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 1440, height: 900 })
  await openGallery(page)
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000))
  const side = nav(page, 'Settings')

  const allAgents = [
    { id: 1, name: 'agent-a', portrait: 'sheep-white', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=1' },
    { id: 2, name: 'agent-c', portrait: 'skein-red', state: 'Working', color: 'mut', loud: false, href: '/crew?agent=3' },
    { id: 3, name: 'agent-d', portrait: 'sheep-four-horns', state: 'Waiting on you', color: 'ask', loud: true, href: '/crew?agent=4' },
    { id: 4, name: 'agent-b', portrait: 'skein-yellow', state: 'Stuck', color: 'stuck', loud: true, href: '/crew?agent=2' },
  ]
  const setAgents = (ids: number[]) =>
    page.evaluate(
      (next) => window.dispatchEvent(new CustomEvent('gallery-agents', { detail: next })),
      ids.map((id) => allAgents.find((one) => one.id === id)).filter(Boolean),
    )

  // Focused middle agent (agent-c, spot 2) goes off shift -> agent-d (now spot 2) gets focus, arrows keep working.
  await side.getByRole('link', { name: /agent-c/ }).focus()
  await setAgents([1, 3, 4])
  await expect(side.getByRole('link', { name: /agent-d/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'General')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(side.getByRole('link', { name: /agent-b/ })).toBeFocused()

  // Focused last agent (agent-b) goes off shift -> new last agent (agent-d) gets focus.
  await setAgents([1, 3])
  await expect(side.getByRole('link', { name: /agent-d/ })).toBeFocused()

  // Reordering while focused keeps focus with the same agent.
  await setAgents([3, 1])
  await expect(side.getByRole('link', { name: /agent-d/ })).toBeFocused()

  // Focused first agent goes off shift -> remaining agent gets focus; then last agent goes -> Waiting on you gets focus.
  await setAgents([1])
  await expect(side.getByRole('link', { name: /agent-a/ })).toBeFocused()
  await page.clock.runFor(450)
  await setAgents([])
  await expect(side.getByRole('link', { name: 'Waiting on you 4', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'General')).toBeVisible()
  await page.clock.runFor(450)
  await page.keyboard.press('Enter')
  await expect(heading(page, 'General')).toBeHidden()
})

test('without Waiting on you, the last agent hands focus back to the open settings page', async ({ page }) => {
  await openGallery(page, { nowaiting: '1' })
  const side = nav(page)
  await expect(side.getByRole('link', { name: 'Waiting on you 4', exact: true })).toHaveCount(0)
  await side.getByRole('link', { name: /agent-a/ }).focus()
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('gallery-agents', { detail: [] })))
  await expect(side.getByRole('link', { name: 'General', exact: true })).toBeFocused()
})

test('in a low window the agents are one row of faces, with a sign for who waits or is stuck, and names on hover', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 640 })
  for (const mode of inLooks(['light', 'dark'])) {
    const said = await openGallery(page, { mode })
    await expectWellMade(page)
    expect(said).toEqual([])
    if (process.env['PICTURES']) await page.screenshot({ path: `${process.env['PICTURES']}/faces-${mode}.png` })
  }
  const row = nav(page).getByRole('list', { name: 'Agents on shift' })
  // VoiceOver hears what the signs say.
  const faces = ['agent-a: Working', 'agent-c: Working', 'agent-d: Waiting on you', 'agent-b: Stuck'].map((name) => row.getByRole('link', { name, exact: true }))
  await expect(row.getByRole('link')).toHaveCount(faces.length)
  const boxes = await Promise.all(faces.map(async (face) => face.boundingBox()))
  expect(new Set(boxes.map((box) => box?.y)).size, 'they stand in one row').toBe(1)
  await expect(row.locator('.side-face-sign')).toHaveCount(2)
  // From somewhere else, as a hand does.
  await page.mouse.move(500, 300)
  await page.mouse.move(400, 300)
  await faces[2]?.hover()
  await expect(page.getByRole('tooltip')).toHaveText('agent-d: Waiting on you')
  // The arrows go along the row, both ways.
  await faces[0]?.focus()
  await page.keyboard.press('ArrowRight')
  if (faces[1]) await expect(faces[1]).toBeFocused()
  await page.keyboard.press('End')
  if (faces[3]) await expect(faces[3]).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  if (faces[2]) await expect(faces[2]).toBeFocused()
})

test('resizing across the small-window breakpoint keeps focus on the focused agent link in both directions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const said = await openGallery(page)
  const side = nav(page)
  const list = side.getByRole('list', { name: 'Agents on shift' })

  // Focus agent-c in the tall list, then shrink below the small-window breakpoint.
  await list.getByRole('link', { name: /agent-c/ }).focus()
  await expect(list.getByRole('link', { name: /agent-c/ })).toBeFocused()
  await page.setViewportSize({ width: 960, height: 640 })
  await expect(list).toHaveClass(/side-faces/)
  await expect(list.getByRole('link', { name: 'agent-c: Working', exact: true })).toBeFocused()

  // ArrowRight moves along the face row; growing back keeps focus and leaves no tooltip open.
  await page.keyboard.press('ArrowRight')
  await expect(list.getByRole('link', { name: 'agent-d: Waiting on you', exact: true })).toBeFocused()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(list).toHaveClass(/set-side-agents/)
  await expect(list.getByRole('link', { name: /agent-d/ })).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveCount(0)

  // ArrowDown and Enter continue working on the list after resizing back.
  await page.keyboard.press('ArrowDown')
  await expect(list.getByRole('link', { name: /agent-b/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading(page, 'Crew')).toBeVisible()
  expect(said).toEqual([])
})
