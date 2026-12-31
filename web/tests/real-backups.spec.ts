import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { Call } from '../src/wire/Call.ts'
import { expect, expectWellMade, picture, test, type Nonlinear } from './nonlinear.ts'

// The page of the backups on a real server with real backups, and the window of one that is looked
// into, which has a server of its own.

const heading = (page: Page) => page.getByRole('heading', { name: 'Backups', level: 1 })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const state = (page: Page) => page.locator('.backups-now')
const places = (page: Page) => page.getByRole('list', { name: 'Backup locations' })

const backupsOf = (nonlinear: Nonlinear) => nonlinear.call({ window: 'backups' })
/** What the Mac was asked for, in that order. */
const asked = ({ folder }: Nonlinear) => lines(join(folder, '../mac.jsonl'))
function lines(file: string): Record<string, unknown>[] {
  try {
    return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '').map((line) => JSON.parse(line) as Record<string, unknown>)
  } catch {
    return []
  }
}

/** Nonlinear makes no two by hand within a minute, and a backup is as old as its folder says. An
    hour would be too much: then it makes one by itself. */
function fiveMinutesPass({ folder }: Nonlinear) {
  const all = join(folder, 'backups')
  for (const name of readdirSync(all)) {
    const [, day, hour, minute, rest] = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)(.*)$/.exec(name) ?? []
    if (day === undefined || hour === undefined || minute === undefined || rest === undefined) continue
    const before = new Date(Date.parse(`${day}T${hour}:${minute}:00Z`) - 5 * 60_000).toISOString()
    renameSync(join(all, name), join(all, `${before.slice(0, 13)}-${before.slice(14, 16)}${rest}`))
  }
}

/** The owner picks this folder in the Mac's window. */
async function picks(page: Page, folder: string) {
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as Call
    if (typeof op !== 'object' || !('window' in op) || typeof op.window !== 'object' || !('pick_folder' in op.window)) return route.fallback()
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...((await response.json()) as object), ok: folder } })
  })
}

async function attach(nonlinear: Nonlinear, issue: string, name: string, content: string) {
  const key = new URL(nonlinear.withKey()).hash.replace('#key=', '')
  const response = await fetch(`${nonlinear.address}/v1/blobs`, { method: 'PUT', headers: { Authorization: `Bearer ${key}` }, body: content })
  const { sha } = ((await response.json()) as { ok: { sha: string } }).ok
  await nonlinear.call({ attach: { issue, name, sha } })
  return sha
}

const file = (nonlinear: Nonlinear, title: string) =>
  nonlinear.call({ create: { issue: { team: 'TST', title, description: '', kind: null, priority: 0, area: null, status: null, project: null, parent: null, labels: [], outside: false, owners: [], due_on: null, touches: [], done_means: [], files: [] }, anyway: true } })

/** The last thing the Mac was asked for. The number on the app's icon can come right after it. */
const lastAsked = (nonlinear: Nonlinear) => asked(nonlinear).filter((one) => typeof one === 'string' || !('badge' in one)).at(-1)

test('a backup is made, the second folder is chosen and its disk goes away, and Nonlinear stops answering', async ({ nonlinear, openWindow }, testInfo) => {
  fiveMinutesPass(nonlinear)
  const page = await openWindow({ path: '/waiting', mayComplain: true })
  await page.getByRole('link', { name: 'View backups' }).click()
  await expect(heading(page)).toBeVisible()
  await expect(state(page)).toContainText('Backups are working. Latest backup')
  await expect(places(page)).toContainText('1 backup,')
  await expect(places(page)).toContainText('No second folder')

  await button(page, 'Back up now').click()
  await expect(places(page)).toContainText('2 backups,')
  expect((await backupsOf(nonlinear)).snapshots).toHaveLength(2)
  // Another one so soon is refused, and the server says why.
  await page.mouse.move(5, 5)
  await button(page, 'Back up now').click()
  await expect(page.getByText('A backup was made less than a minute ago.')).toBeVisible()

  const second = join(testInfo.outputDir, 'copies')
  mkdirSync(second, { recursive: true })
  await picks(page, second)
  await button(page, 'Choose…').click()
  await expect(state(page)).toContainText('Both folders are on the same disk.')
  // It gets its first backup at once.
  await expect(places(page)).toContainText('3 backups,')
  await expect.poll(async () => (await backupsOf(nonlinear)).second?.last_copy ?? null).not.toBeNull()
  // Nobody tells of a disk that is pulled out. Whoever comes back to the window sees it.
  renameSync(second, `${second}-away`)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(places(page)).toContainText('The disk is disconnected. The last copy is from')
  await expect(state(page)).toContainText('Backups are working. Latest backup')

  await button(page, 'Show in Finder').click()
  await expect.poll(() => lastAsked(nonlinear)).toEqual({ show_in_finder: { path: join(nonlinear.folder, 'backups') } })

  await nonlinear.kill()
  await expect(page.getByRole('status', { name: 'Nonlinear isn’t responding' })).toBeVisible()
  await expect(places(page)).toContainText('3 backups,')
  await button(page, 'Back up now').focus()
  await expect(page.getByRole('tooltip')).toHaveText('Unavailable while Nonlinear isn’t responding')
})

test('a damaged file is put back, and the page leads to which one', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear, 'Dye the wool')
  const sha = await attach(nonlinear, id, 'recipe.txt', 'indigo')
  fiveMinutesPass(nonlinear)
  await nonlinear.call({ owner: 'back_up_now' })
  writeFileSync(join(nonlinear.folder, 'files', sha.slice(0, 2), sha), 'spoiled')
  fiveMinutesPass(nonlinear)
  const page = await openWindow({ path: '/preferences/backups' })
  await button(page, 'Back up now').click()
  const found = page.getByRole('list', { name: 'Attached files' })
  await expect(found).toContainText('Nonlinear put back these files from a backup.')
  expect(readFileSync(join(nonlinear.folder, 'files', sha.slice(0, 2), sha), 'utf8')).toBe('indigo')
  await found.getByRole('link', { name: /^See which files/ }).click()
  await expect(page.getByRole('main')).toContainText(`recipe.txt (${id}`)
})

test('from looking inside a backup to going back to it: the question counts what it lacks, also while agents work on', async ({ browser, nonlinear, openWindow }, testInfo) => {
  const [backup] = (await backupsOf(nonlinear)).snapshots
  if (!backup) throw new Error('The test copy has no backup.')
  const id = await file(nonlinear, 'Dye the wool')
  const page = await openWindow({ path: '/preferences/backups' })
  await button(page, /^Preview backup, /).click()
  const copies = () => lines(join(nonlinear.folder, '../copies.jsonl'))
  await expect.poll(copies).toHaveLength(1)
  await expect(page.locator('.backups-times > p')).toContainText('A backup preview is open.')
  await expect(button(page, /^Preview backup, /)).toBeDisabled()
  const [copy] = copies()

  // The window that the app opens for it. The key goes from the address at once.
  const inside = await browser.newPage()
  await inside.goto(`http://127.0.0.1:${String(copy?.['port'])}/preferences/backups#key=${String(copy?.['key'])}`)
  const bar = inside.getByRole('status', { name: 'About this copy' })
  await expect(bar).toContainText('You can view everything in this backup. It’s read-only.')
  await expect(inside.getByRole('main')).toContainText('a copy, so it has no backups')
  await button(inside, 'Restore this backup…').click()
  const address = `/preferences/backups?go_back=${String(backup.at)}`
  await expect.poll(() => lastAsked(nonlinear)).toEqual({ new_window: { address } })
  // Something of the owner's in the folder of the copy stays, and the window says so first.
  const { folder } = await (async () => {
    const response = await fetch(`http://127.0.0.1:${String(copy?.['port'])}/v1/call`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${String(copy?.['key'])}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: crypto.randomUUID(), place: { program: 'test', folder: '/', worktree: null, session: null }, op: { window: 'kept_in_copies' } }),
    })
    return ((await response.json()) as { ok: { folder: string } }).ok
  })()
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'mine.txt'), 'the owner’s')
  await button(inside, 'Close').click()
  const kept = inside.getByRole('dialog', { name: 'What you changed here is kept' })
  await expect(kept).toContainText('You unpacked or changed 1 file')
  await expect(kept).toContainText(folder)
  await kept.getByRole('button', { name: 'Show in Finder' }).click()
  await expect.poll(() => asked(nonlinear).at(-1)).toEqual({ show_in_finder: { path: folder } })
  await kept.getByRole('button', { name: 'Close the window' }).click()
  await expect.poll(() => lastAsked(nonlinear)).toEqual({ close_copy: { port: copy?.['port'] } })
  await inside.close()

  // The question, in the window of every day.
  const question = await openWindow({ path: address })
  const ask = question.getByRole('dialog', { name: /^Restore the backup from / })
  await expect(ask).toContainText('This backup doesn’t include these later changes: 1 new issue')
  await expect(ask).not.toContainText('working now')
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id, anyway: false, with: [] } })
  await expect(ask).toContainText('1 agent is working now.')
  await picture(question, testInfo.outputPath('go-back.png'))
  // A press on words that came less than 1.5 seconds ago is held back, so this one is made again.
  await expect(async () => {
    await ask.getByRole('button', { name: /^Restore backup from / }).click({ timeout: 1000 })
    await expect(ask).toContainText('Nonlinear will restart shortly.', { timeout: 500 })
  }).toPass()
  await expect.poll(() => lastAsked(nonlinear)).toMatchObject({ go_back: { to: backup.at } })
  // The app asks the windows once more, and one of them has something that isn't saved.
  await question.evaluate(() => window.dispatchEvent(new CustomEvent('nonlinear:leaving', { detail: { how: 'stayed' } })))
  await expect(ask).toContainText('Nonlinear will then restart.')
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeEnabled()
})

test('the real page has room in the smallest window', async ({ nonlinear, openWindow }, testInfo) => {
  mkdirSync(testInfo.outputDir, { recursive: true })
  await nonlinear.call({ owner: { set_second_backup_folder: { folder: testInfo.outputDir, from: null } } })
  const page = await openWindow({ path: '/preferences/backups', size: 'least', font: 'lexend' })
  await expect(places(page)).toContainText('Both folders are on the same disk')
  await expectWellMade(page)
})
