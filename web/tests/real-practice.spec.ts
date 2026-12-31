import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Call } from '../src/wire/Call.ts'
import type { PracticeProgress } from '../src/wire/PracticeProgress.ts'
import type { PracticeReport } from '../src/wire/PracticeReport.ts'
import { expect, test } from './nonlinear.ts'

test('Practice before the first copy, without a key', async ({ openWindow, nonlinear }) => {
  const page = await openWindow({ path: '/preferences', mayComplain: true })
  await page.getByRole('link', { name: 'Copy from Linear…' }).click()
  await expect(page.getByText('No key saved yet.')).toBeVisible()
  await expect(page.getByRole('main').locator('input, textarea')).toHaveCount(0)
  const paste = page.getByRole('button', { name: 'Paste the key…' })
  const cancelled = page.waitForResponse((response) => response.url().endsWith('/v1/call') &&
    response.request().postData()?.includes('"ask_linear_key"') === true)
  await paste.press('Enter')
  expect(await (await cancelled).json()).toMatchObject({ ok: null })
  await expect(paste).toBeFocused()
  await expect(paste).toBeEnabled()
  for (const window of ['linear_key', 'practice_look', 'practice_report', 'practice_progress'] as const) {
    expect(await nonlinear.call({ window })).toBeNull()
  }
  await expect(nonlinear.call({ window: 'practice_teams' })).rejects.toThrow(/key first/)
  await expect(nonlinear.call({ window: 'practice_open' })).rejects.toThrow(/Create a practice copy in Preferences first\./)
  await expect(nonlinear.call({ window: 'practice_discard' })).rejects.toThrow(/No unfinished copy found\. Check Practice again\./)
  for (const window of [{ practice_throw_away: { since: 1 } }, { practice_agents: { since: 1, on: true } }]) {
    await expect(nonlinear.call({ window })).rejects.toThrow(/The practice copy changed\. Review it again before deciding\./)
  }
  await expect(nonlinear.call({ window: { practice_start: { teams: ['TST'], since: null } } })).rejects.toThrow(/key first/)
  const unfinished = nonlinear.folder + ' Practice, unfinished'
  mkdirSync(unfinished, { mode: 0o700 })
  writeFileSync(join(unfinished, 'run.json'), JSON.stringify({ teams: ['TST'], choices: null, replaces: null }))
  const other = await openWindow({ path: '/preferences/practice', mayComplain: true })
  await expect(other.getByRole('button', { name: 'Resume' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Discard practice copy…' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discard copy' }).click()
  await expect(page.getByRole('alert')).toContainText('This Mac has no Trash.')
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible()
})

test.use({ issues: 20 })

test('fill, check, open, compare and throw away a practice copy', async ({ openWindow, nonlinear, browser }) => {
  const page = await openWindow({ path: '/preferences/practice', mayComplain: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const since = Date.now()
  const folder = nonlinear.folder + ' Practice'
  const note = (at: number) => {
    writeFileSync(join(folder, 'practice.json'), JSON.stringify({ since: at, filled: 'linear', agents: false, after: 0 }))
  }
  const teams = [{ id: 'team', key: 'TST', name: 'Test', issue_count: 24, outside: true }]
  const started = [{ id: 'start', team: 'team', name: 'Checking', email: null, issue_count: 2, kind: 'started', outside: true }]
  const step = { done: false, counts: {} }
  const choosing: PracticeProgress = {
    phase: 'choosing', teams: ['team'], steps: [step, step, step, step, step], current: null,
    doing: null, waits_until: null, wait_ms: null, problem: null,
    choose: {
      teams, started, groups: [],
      statuses: [...started, { id: 'end', team: 'team', name: 'Finished', email: null, issue_count: 22, kind: 'completed', outside: true }],
      people: [{ id: 'one', team: null, name: 'Person', email: 'one@example.com', issue_count: 2, kind: null, outside: true }],
      suggested: { me: null, crew: {}, started: {}, type_group: null, area_group: null },
    },
  }
  const report: PracticeReport = {
    theirs: 'The saved text', outside: true, all_there: true,
    lines: [{ kind: 'issues', linear: 24, fetched: 24, here: 24, kept_only: 0 }],
    missing: [], odd: [], kept_here: 0, changed_meanwhile: [], files: 0, bytes: 0, trash: {}, took_ms: 20,
  }
  // test_copy has no Linear port. Stand in for the import, then let the server read
  // and open a copy of the same test database it uses for every other page.
  let picking = false
  const thrown: number[] = []
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as Call
    if (typeof op === 'string' || !('window' in op)) return route.fallback()
    const what = op.window
    const answer = (ok: unknown) => route.fulfill({ json: { ok, notice: null } })
    if (what === 'linear_key' || what === 'ask_linear_key') return answer({ whose: 'Owner', workspace: 'Test', since })
    if (what === 'practice_teams') return answer(teams)
    if (what === 'practice_progress' && picking) return answer(choosing)
    if (typeof what === 'string') return route.fallback()
    if ('practice_start' in what) {
      expect(what.practice_start).toEqual({ teams: ['team'], since: null })
      picking = true
      return answer(null)
    }
    if ('practice_choose' in what) {
      expect(what.practice_choose).toMatchObject({ me: 'one', started: { start: 'needs_check' } })
      picking = false
      mkdirSync(folder, { mode: 0o700 })
      copyFileSync(join(nonlinear.finished, 'nonlinear.db'), join(folder, 'nonlinear.db'))
      writeFileSync(join(folder, 'run.json'), JSON.stringify({ teams: ['team'], choices: what.practice_choose, replaces: null }))
      writeFileSync(join(folder, 'comparison.json'), JSON.stringify(report))
      writeFileSync(join(folder, 'comparison.md'), report.theirs)
      note(since)
      return answer(null)
    }
    if ('practice_throw_away' in what) {
      thrown.push(what.practice_throw_away.since)
      const response = await route.fetch()
      // The server checks the copy and closes it. The stand-in Mac has no Trash.
      if (response.status() !== 502) return route.fulfill({ response })
      expect(await response.json()).toMatchObject({ message: 'This Mac has no Trash.' })
      renameSync(folder, folder + ' in the Trash')
      return answer(null)
    }
    return route.fallback()
  })
  await page.reload()
  await button('Choose teams').click()
  await page.getByRole('checkbox', { name: /TST/ }).press('Space')
  await button('Continue').click()
  await page.getByRole('button', { name: /Who is Person/ }).click()
  await page.getByRole('option', { name: 'You', exact: true }).click()
  await page.getByRole('button', { name: /matched automatically/ }).click()
  await expect(page.locator('.practice-line').filter({ hasText: 'Finished' })).toContainText('22 issues')
  await page.getByRole('button', { name: /Checking/ }).click()
  await page.getByRole('option', { name: 'Needs a check' }).click()
  await button('Create practice copy').click()
  await expect(page.getByText('All items were copied.')).toBeVisible()
  await button('Save report…').press('Enter')
  await expect(button('Save report…')).toBeEnabled()
  await expect(button('Save report…')).toBeFocused()
  await expect(page.getByText('Report saved.')).toHaveCount(0)

  await button('Discard practice copy…').click()
  note(since + 1)
  await button('Discard copy').click()
  await expect(page.getByRole('alert')).toContainText('The practice copy changed.')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(thrown).toEqual([since])

  await button('Open Practice').click()
  const copies = join(nonlinear.folder, '../copies.jsonl')
  await expect.poll(() => existsSync(copies) && readFileSync(copies, 'utf8').endsWith('\n')).toBe(true)
  const copy = JSON.parse(readFileSync(copies, 'utf8')) as { port: number; key: string }
  const inside = await browser.newPage()
  await inside.addInitScript((key) => {
    Object.defineProperty(window, 'givenKey', { configurable: true, get() { Reflect.deleteProperty(window, 'givenKey'); return key } })
  }, copy.key)
  await inside.goto(`http://127.0.0.1:${String(copy.port)}/preferences`)
  await inside.getByRole('link', { name: 'Compare 20' }).click()
  await expect(inside.getByRole('heading', { name: '1 of 20' })).toBeVisible()
  await expect(inside.getByRole('heading', { name: /An issue with the number/ })).toBeVisible()
  await expect(inside.getByRole('link', { name: 'Open in Linear' })).toHaveCount(0)
  await inside.getByRole('button', { name: 'Wrong', exact: true }).click()
  const saved = inside.waitForResponse((response) => response.url().endsWith('/v1/call') &&
    response.request().postData()?.includes('Missing file') === true)
  await inside.getByRole('textbox', { name: 'What looks different?' }).fill('Missing file')
  await saved
  // The test issues have no imported URL. Give the first one a link on reload.
  const url = 'https://linear.app/test/issue/TST-1'
  await inside.route('**/v1/call', (route) => {
    const { op } = route.request().postDataJSON() as Call
    if (typeof op !== 'string' && 'window' in op && typeof op.window !== 'string' && 'practice_issue_url' in op.window) {
      return route.fulfill({ json: { ok: url, notice: null } })
    }
    return route.fallback()
  })
  await inside.reload()
  await expect(inside.getByRole('textbox', { name: 'What looks different?' })).toHaveValue('Missing file')
  await expect(inside.getByRole('button', { name: 'Wrong', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const opened = inside.waitForResponse((response) => response.url().endsWith('/v1/call') &&
    response.request().postData()?.includes('"open_link"') === true)
  await inside.getByRole('link', { name: 'Open in Linear' }).click()
  expect((await opened).request().postDataJSON()).toMatchObject({ op: { window: { open_link: { url } } } })
  await inside.close()
  await button('Discard practice copy…').click()
  await button('Discard copy').click()
  await expect(button('Choose teams')).toBeVisible()
  expect(thrown).toEqual([since, since + 1])
  expect(await nonlinear.call({ window: 'practice_look' })).toBeNull()
})
