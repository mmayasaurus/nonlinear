import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expectNoBarriers, openGallery } from './gallery.ts'
import { toStartOfText, undo } from './keys.ts'
import { expect, expectBigEnough, expectNothingCutOff, looks, test, type Nonlinear } from './nonlinear.ts'
import { file, statusNamed } from './real-parts.ts'

async function worktree(nonlinear: Nonlinear) {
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
  writeFileSync(join(main, 'unchanged.txt'), 'first\nsecond\nthird\n')
  git(main, 'add', 'unchanged.txt')
  git(main, 'commit', '--allow-empty', '-qm', 'Start')
  git(main, 'worktree', 'add', '-qb', 'work', cwd)
  save('.env', 'leave this closed')
  return { save, id, cwd, git }
}

test('a saved file shows at once, whoever reads keeps their place, and a file with passwords stays closed', async ({ nonlinear, openWindow }) => {
  const { id, save, cwd, git } = await worktree(nonlinear)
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

test('find unchanged code, recover a draft, join another write and resolve a conflict before saving', async ({ nonlinear, openWindow }) => {
  const { id, save, cwd } = await worktree(nonlinear)
  save('many.txt', 'marker\n'.repeat(350))
  save('z-marker.txt', 'a file name')
  const disk = () => readFileSync(join(cwd, 'unchanged.txt'), 'utf8')
  const page = await openWindow({ path: `/issue/${id}?view=code`, causes: [/^failed: \/v1\/(changes|call)$/] })
  const editor = page.getByRole('textbox', { name: 'File contents' })
  await expect(page.getByRole('button', { name: /Find files/ })).toBeVisible()
  const find = async (scroll = false) => {
    await page.keyboard.press('Meta+p')
    const dialog = page.getByRole('dialog', { name: 'Find files and code' })
    if (scroll) {
      await dialog.getByRole('searchbox').fill('marker')
      const items = dialog.getByRole('menuitem')
      await expect(items).toHaveCount(100)
      await expect(items.first()).toContainText('z-marker.txt')
      const menu = dialog.getByRole('menu')
      for (const last of [199, 299, 350]) {
        await menu.evaluate((list) => { list.scrollTop = list.scrollHeight })
        await expect(items.last()).toContainText(`Line ${String(last)}`)
      }
      // The old search expired while the folder shrank. Give the next
      // request an unknown cursor instead of waiting for the timeout.
      save('many.txt', 'marker\n'.repeat(49))
      let expire = true
      await page.route('**/v1/call', (route) => {
        const body = route.request().postDataJSON() as { op: { window?: { code_find?: { next: string | null } } } }
        const search = body.op.window?.code_find
        if (!expire || !search?.next) return route.fallback()
        expire = false
        search.next = crypto.randomUUID()
        return route.fallback({ postData: JSON.stringify(body) })
      })
      await menu.evaluate((list) => { list.scrollTop = 0 })
      await expect(items).toHaveCount(50)
      await expect(items.first()).toContainText('z-marker.txt')
      await expect(items.last()).toContainText('Line 49')
      await expect(dialog.getByText(/^This work folder · 50 results\./)).toBeVisible()
    }
    await dialog.getByRole('searchbox').fill('second')
    await expect(dialog.getByRole('menuitem')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(editor).toBeVisible()
  }
  await find(true)
  await page.keyboard.type('my ')
  await expect(page.getByText('Draft saved', { exact: true })).toBeVisible()
  expect(disk()).toBe('first\nsecond\nthird\n')
  await page.reload()
  await expect(page.getByText('Drafts (1)', { exact: true })).toBeVisible()
  save('unchanged.txt', 'first\nsecond\nthird\nmore\n')
  await find()
  await expect(editor).toContainText('my second')
  await expect(editor).toContainText('more')
  await page.keyboard.press('Meta+s')
  await expect.poll(disk).toBe('first\nmy second\nthird\nmore\n')
  await expect(page.getByRole('button', { name: 'Earlier versions' })).toBeVisible()
  await editor.press(toStartOfText)
  await page.keyboard.type('ours ')
  save('unchanged.txt', 'theirs\nmy second\nthird\nmore\n')
  await expect(page.getByRole('button', { name: 'Take both' })).toBeVisible()
  await page.getByRole('button', { name: 'Take mine' }).click()
  expect(disk()).toMatch(/^theirs/)
  await page.getByRole('button', { name: /^Save( |$)/ }).click()
  await expect.poll(disk).toBe('ours first\nmy second\nthird\nmore\n')
})

test('undo keeps incoming lines, and a removed file leaves a draft to copy', async ({ nonlinear, openWindow }) => {
  const { id, save, cwd, git } = await worktree(nonlinear)
  save('notes.txt', 'top\nmiddle\nbottom\n')
  const page = await openWindow({ path: `/issue/${id}?view=code`, causes: [/^error: Failed to load resource: .* 400 /, /^failed: \/v1\/(changes|call)$/] })
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const editor = page.getByRole('textbox', { name: 'File contents' })
  await expect(editor).toBeFocused()
  await page.keyboard.type('my ')
  save('notes.txt', 'top\nmiddle\nbottom\nadded\n')
  await expect(editor).toContainText('added')
  await page.keyboard.press(undo)
  await expect(editor).not.toContainText('my top')
  await expect(editor).toContainText('added')
  await page.keyboard.type('kept ')
  await expect(page.getByText('Draft saved', { exact: true })).toBeVisible()
  // A merge can arrive while the draft is open, with no change on disk.
  const commit = git(cwd, 'rev-parse', 'HEAD').toString().trim()
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { view?: { id: string } } }
    if (op.view?.id !== id) return route.fallback()
    const response = await route.fetch()
    const answer = await response.json() as { ok: { pulls: unknown[] } }
    answer.ok.pulls.push({ number: 7, repo: 'a/b', branch: 'work', state: 'merged', from_outside: false, work: { commit } })
    await route.fulfill({ response, json: answer })
  })
  await nonlinear.call({ comment: { id, body: 'Merged.' } })
  await expect(page.getByText(/Pull request 7 was merged/)).toBeVisible()
  await expect(editor).toContainText('kept ')
  renameSync(join(cwd, 'notes.txt'), join(cwd, 'moved.txt'))
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible()
  await expect(editor).toContainText('kept ')
  await expect(page.getByRole('button', { name: 'Copy draft' })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.reload()
  await expect(page.getByText('Drafts (1)', { exact: true })).toBeVisible()
  expect(readFileSync(join(cwd, 'moved.txt'), 'utf8')).toBe('top\nmiddle\nbottom\nadded\n')
})

test('a note on lines reaches the agent, stays at its lines, and is answered there', async ({ nonlinear, openWindow }) => {
  const id = await file(nonlinear.call, 'Talk about lines', { status: await statusNamed(nonlinear, 'To do') })
  const agent = await nonlinear.asAgent('agent-a')
  await agent.call({ claim: { id, anyway: false, with: [] } })
  const [place] = await nonlinear.call({ window: { code_folders: { id } } })
  if (!place?.path.startsWith(join(nonlinear.folder, 'crew-'))) throw new Error('Expected the test work folder')
  const cwd = place.path
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd, env: { PATH: process.env['PATH'], GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_GLOBAL: '/dev/null' } })
  const lines = Array.from({ length: 30 }, (_, i) => `let line_${String(i + 1)} = store.take(${String(i + 1)});\n`)
  const save = (all: readonly string[]) => { writeFileSync(join(cwd, 'one.rs'), all.join('')) }
  save(lines)
  const page = await openWindow({ path: `/issue/${id}?view=code` })
  const box = page.getByRole('region', { name: 'Code', exact: true })
  const row = (words: string) => box.locator('.code-line').filter({ hasText: words })
  await row('line_10 ').locator('.code-gutter').click()
  await row('line_11 ').locator('.code-gutter').click({ modifiers: ['Shift'] })
  await page.keyboard.press('n')
  const field = page.getByRole('textbox', { name: 'Your note' })
  await expect(field).toBeFocused()
  await field.fill('Why twice?')
  // What is written survives leaving the page.
  await page.getByRole('link', { name: 'Issue', exact: true }).click()
  await page.getByRole('link', { name: 'Code', exact: true }).click()
  await expect(field).toHaveValue('Why twice?')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  const sign = page.getByRole('button', { name: 'Open note 1: Why twice?' })
  await expect(row('line_10 ').getByRole('button')).toHaveCount(1)
  save(['// new\n', '// new\n', ...lines])
  await expect(row('line_10 ').locator('.code-gutter')).toContainText('12')
  await expect(row('line_10 ').getByRole('button')).toHaveCount(1)
  await sign.click()
  const thread = page.getByRole('dialog', { name: /Note 1, one\.rs, lines 12 to 13/ })
  await expect(thread).toBeVisible()
  await agent.call({ answer_note: { note: 1, text: 'Took one out.', did: true, change_ref: null } })
  await expect(thread.getByText('Took one out.')).toBeVisible()
  save(lines.filter((_, i) => i !== 9 && i !== 10))
  await page.getByRole('button', { name: '1 note', exact: true }).click()
  const list = page.getByRole('complementary', { name: 'Notes' })
  await expect(list.getByText('Lines not found')).toBeVisible()
  await expect(list.getByText('let line_10 = store.take(10);')).toBeVisible()
  await expectNoBarriers(page)
  // Its heading names other lines once those are gone.
  await page.getByRole('dialog', { name: /Note 1, one\.rs/ }).getByRole('button', { name: 'Approve and resolve' }).click()
  await expect(page.getByRole('button', { name: 'Notes', exact: true })).toBeVisible()
  await page.locator('main').focus()
  await page.keyboard.press('Meta+z')
  await expect(page.getByRole('button', { name: '1 note', exact: true })).toBeVisible()
})

const states = ['none', 'empty', 'waits', 'unreadable', 'gone', 'reverted', 'text', 'same', 'new', 'deleted', 'generated', 'picture', 'other', 'hidden', 'long', 'writes', 'notes']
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
