import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expectNoBarriers, openGallery } from './gallery.ts'
import { expect, expectBigEnough, expectNothingCutOff, looks, test } from './nonlinear.ts'
import { file, statusNamed } from './real-parts.ts'

test('a saved file shows at once, whoever reads keeps their place, and a file with passwords stays closed', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'See what changed', { status: await statusNamed(nonlinear, 'To do') })
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id, anyway: false, with: [] } })
  const [place] = await nonlinear.call({ window: { code_folders: { id } } })
  if (!place?.path.startsWith(join(nonlinear.folder, 'crew-'))) throw new Error('Expected the test work folder')
  const cwd = place.path
  const main = join(nonlinear.folder, 'repository')
  mkdirSync(main)
  const git = (at: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=agent-a', '-c', 'user.email=agent-a@example.com', ...args], {
    cwd: at, env: { PATH: process.env['PATH'], GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_GLOBAL: '/dev/null' },
  })
  const save = (name: string, text: string) => { writeFileSync(join(cwd, name), text) }
  git(main, 'init', '-q', '-b', 'main')
  git(main, 'commit', '--allow-empty', '-qm', 'Start')
  git(main, 'worktree', 'add', '-qb', 'work', cwd)
  save('.env', 'leave this closed')
  save('one.txt', '<img src="missing">\n')
  const lines = Array.from({ length: 300 }, (_, i) => `line ${String(i + 1)}\n`)
  save('two.txt', lines.join(''))

  // A commit can come between the news of a change and the reading of that file. Then it isn't a
  // change any more, and the next look, a moment later, takes it off the list.
  const page = await openWindow({ path: `/issue/${id}`, causes: [/^error: Failed to load resource: .* 400 /] })
  let followed = 0
  page.on('request', (request) => { if (request.url().includes('/v1/folders/')) followed++ })
  await page.getByRole('link', { name: 'Code', exact: true }).click()
  const choose = (name: string) => page.getByRole('row').getByText(name, { exact: true }).click()
  await choose('.env')
  const reveal = page.getByRole('button', { name: 'Show file anyway', exact: true })
  await expect(reveal).toBeVisible()
  await expect(page.getByText('leave this closed')).toHaveCount(0)
  await reveal.click()
  await expect(page.getByText('leave this closed')).toBeVisible()

  await choose('one.txt')
  await expect(page.getByText('<img src="missing">')).toBeVisible()
  await expect(page.locator('img[src="missing"]')).toHaveCount(0)
  save('one.txt', 'another line\n')
  await expect(page.getByText('another line')).toBeVisible()

  await choose('two.txt')
  const box = page.getByRole('region', { name: 'Code', exact: true })
  const read = box.getByText('line 200', { exact: true })
  await read.scrollIntoViewIfNeeded()
  const before = await read.boundingBox()
  save('two.txt', `${lines.slice(0, 50).join('')}${'new above\n'.repeat(30)}${lines.slice(50).join('')}`)
  await expect(page.getByText('330 added')).toBeVisible()
  const after = await read.boundingBox()
  if (!before || !after) throw new Error('The line disappeared while reading.')
  expect(Math.abs(after.y - before.y)).toBeLessThan(2)

  await choose('.env')
  await expect(reveal).toBeVisible()
  await expect(page.getByText('leave this closed')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show file anyway, .env' }).click()
  await expect(page.getByText('leave this closed')).toBeVisible()
  // A working watch needs only one connection.
  expect(followed).toBe(1)

  // A commit in a worktree changes nothing in its own folder.
  await page.getByRole('button', { name: 'Compare changes' }).click()
  await page.getByRole('option', { name: 'Since the last commit' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'one.txt' })).toBeVisible()
  git(cwd, 'add', '-A')
  git(cwd, 'commit', '-qm', 'Done')
  await expect(page.getByRole('heading', { name: 'No changes yet' })).toBeVisible()
})

const states = ['none', 'empty', 'waits', 'unreadable', 'gone', 'reverted', 'text', 'same', 'new', 'deleted', 'generated', 'picture', 'other', 'hidden', 'long']
for (const { name, theme, colorScheme, size, ...look } of looks) {
  test(`every state of Code: ${name}`, async ({ page }) => {
    test.slow()
    await page.setViewportSize(size === 'least' ? { width: 960, height: 640 } : { width: 1440, height: 900 })
    for (const show of states) {
      const said = await openGallery(page, { only: 'code', show, theme, mode: colorScheme, ...look })
      await expectNoBarriers(page)
      await expectNothingCutOff(page)
      await expectBigEnough(page)
      expect(said, show).toEqual([])
    }
  })
}
