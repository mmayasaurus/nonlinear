import type { QueuePage } from '../src/wire/QueuePage.ts'
import type { QueueRows } from '../src/wire/QueueRows.ts'
import type { Page } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, expectWellMade, looks, test, type Nonlinear } from './nonlinear.ts'
import { file, there, two } from './real-parts.ts'

const repo = 'a/b'
const path = 'src/a.rs'
const base = 'a'.repeat(40)
const first = 'b'.repeat(40)
const next = 'c'.repeat(40)
const list = (nodes: unknown[]) => ({ nodes, totalCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: null } })

// The server's usual look links the branch to the issue. Only the review asks for the words and files.
function answers(nonlinear: Nonlinear, id: string, head: string, blocker?: string, also?: string) {
  const at = head === first ? '2026-12-27T01:00:00Z' : '2026-12-27T01:10:00Z'
  const sha = (head === first ? 'd' : 'e').repeat(40)
  const line = head === first ? 'new' : 'changed again'
  const repository = { nameWithOwner: repo, databaseId: 123, isPrivate: true }
  const pull = { id: 'pull-1', number: 7, headRefOid: head, baseRefOid: base, updatedAt: at, body: also ? 'Fixes ' + also : '' }
  const post = (id: string, body: string, own = false) => ({
    id, body, createdAt: at, viewerDidAuthor: own, url: `https://github.com/${repo}/pull/7#discussion_r${id.slice(-1)}`, author: { __typename: 'User', login: own ? 'agent-a' : 'agent-b' },
  })
  const thread = { path, subjectType: 'LINE', startDiffSide: null, startLine: null, originalStartLine: null }
  const threads = [
    {
      ...thread, id: 'thread-1', diffSide: 'RIGHT', line: 2, originalLine: 2, isResolved: false, isOutdated: false,
      comments: list([{ ...post('comment-1', 'Why change this?'), diffHunk: `@@ -2 +2 @@\n-old\n+${line}` }, post('comment-2', 'It was counted twice.', true)]),
    },
    {
      ...thread, id: 'thread-2', diffSide: 'LEFT', line: null, originalLine: 4, isResolved: true, isOutdated: true,
      comments: list([{ ...post('comment-3', 'Leave this out.'), diffHunk: '@@ -4 +3,0 @@\n-removed long ago' }]),
    },
  ]
  if (also) threads.push({
    ...thread, id: 'thread-3', diffSide: 'RIGHT', line: 2, originalLine: 2, isResolved: false, isOutdated: false,
    comments: list([{ ...post('comment-4', 'Check this case too.'), author: { __typename: 'Bot', login: 'agent-b' }, diffHunk: '@@ -2 +2 @@\n-old\n+new' }]),
  })
  const checks = (conclusion: string) => ({ contexts: list([{ id: 'check-1', __typename: 'CheckRun', name: 'Tests', status: 'COMPLETED', conclusion,
    detailsUrl: `https://github.com/${repo}/actions/runs/1/job/42`, checkSuite: { app: { slug: 'github-actions' } } }]) })
  const statusCheckRollup = checks(also ? 'FAILURE' : 'SUCCESS')
  const branch = {
    ...pull, state: 'OPEN', title: 'The change to review', createdAt: at, isDraft: false, baseRefName: 'main',
    headRefName: id, headRepository: { nameWithOwner: repo }, isCrossRepository: false, viewerDidAuthor: true,
    author: { __typename: 'User', login: 'agent-a', id: '1' }, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN',
    isInMergeQueue: false, reviewDecision: null, totalCommentsCount: also ? 4 : 3, latestOpinionatedReviews: list([]), comments: list([]),
    reviewThreads: list(threads.map(({ path, line, isResolved, isOutdated }) => ({ path, line, isResolved, isOutdated }))),
    files: list([{ path, changeType: 'MODIFIED' }]), commits: { nodes: [{ commit: { oid: head, statusCheckRollup } }] },
  }
  const open = [branch]
  if (blocker) {
    const other = (number: number, headRefName: string, title: string, conclusion: string) => {
      const oid = String(number).repeat(40)
      return {
        ...branch, number, headRefName, title, id: `pull-${String(number)}`, headRefOid: oid, reviewThreads: list([]),
        commits: { nodes: [{ commit: { oid, statusCheckRollup: checks(conclusion) } }] },
      }
    }
    open.push(other(8, blocker, 'Fix the check', 'FAILURE'), other(9, 'unlinked', 'A separate change', 'SUCCESS'))
  }
  const answer = (name: string, body: unknown) => { writeFileSync(join(nonlinear.home, name), JSON.stringify(body)) }
  answer('look', { data: { repository: {
    ...repository, defaultBranchRef: { name: 'main' }, closed: list([]), open: list(open),
  } } })
  answer('details', { data: { viewer: { login: 'agent-a' }, repository: {
    ...repository, deployments: { nodes: [] },
    pullRequest: { ...pull, reviewThreads: list(threads), changedFiles: 1, reviews: list([]), comments: list([]), statusCheckRollup },
  } } })
  answer('compare', { base, files: [{ filename: path, previous_filename: null, status: 'modified', sha, additions: 1, deletions: 1 }] })
  const blob = (oid: string, text: string) => ({ oid, text, isBinary: false, isTruncated: false })
  answer('originals', { data: { repository: { ...repository, file0: { oid: 'f'.repeat(40) } } } })
  answer('file', { data: { repository: {
    ...repository, before: blob('f'.repeat(40), 'keep\nold\nend\n'), now: blob(sha, `keep\n${line}\nend\n`),
  } } })
}

async function linked(nonlinear: Nonlinear, blocker?: string, also?: string) {
  const id = await file(nonlinear.call, 'Review the branch')
  await nonlinear.call({ edit: [{ what: { team: 'TST' }, changes: [{ field: 'repos', from: [], to: [repo] }] }] })
  await nonlinear.stop()
  nonlinear.program('gh', `
    printf 'HTTP/2.0 200 OK\\r\\nDate: Sun, 27 Dec 2026 01:15:00 GMT\\r\\n\\r\\n'
    home=\${0%/*}/../..
    case "$7" in
      rate_limit) echo '{}' ;;
      repos/a/b/actions/jobs/42/logs) echo asked >> "$home/logs"; echo 'Test failed on line 4' ;;
      repos/a/b/compare/*) cat "$home/compare" ;;
      graphql) IFS= read -r query
        case "$query" in
          *mutation*) echo attempted >> "$home/mutations"; exit 1 ;;
          *'query Look('*) cat "$home/look" ;;
          *'query Details('*) cat "$home/details" ;;
          *'query Originals('*) cat "$home/originals" ;;
          *'query ReviewFile('*) cat "$home/file" ;;
          *) exit 1 ;;
        esac ;;
      *) exit 1 ;;
    esac`)
  const commit = async () => (await there(nonlinear, id)).pulls[0]?.work?.commit
  answers(nonlinear, id, first, blocker, also)
  await nonlinear.startAgain()
  await expect.poll(commit).toBe(first)
  return { id, commit }
}

test('a review keeps replies at the changed line, old comments at their original lines and Viewed only until a file changes', async ({ nonlinear, openWindow }) => {
  const { id, commit } = await linked(nonlinear)
  await nonlinear.call({ window: { set_draft: {
    key: `draft.${id}.review note thread-2`, there: null, value: { from: '', text: 'Please keep the earlier example.' },
  } } })
  // Loading the page again ends what was still on its way.
  const page = await openWindow({ path: `/issue/${id}`, ...looks[0], causes: [/^failed: \/v1\/(changes|call)$/] })
  const pull = page.getByRole('region', { name: 'Pull request 7 in a/b' })
  await pull.getByRole('link', { name: 'Review changes' }).click()
  const current = page.locator('.code-line:has(.code-cell[data-after="2"]) + article.review-thread')
  await expect(current.locator('.outside').filter({ hasText: 'Why change this?' })).toBeVisible()
  await expect(current).toContainText('It was counted twice.')
  const outdated = page.locator('article.review-thread[data-outdated]')
  await expect(outdated).toContainText('Leave this out.')
  await expect(outdated).toContainText('Original line 4')
  await expect(outdated.locator('pre')).toContainText('-removed long ago')
  const unsent = page.getByRole('region', { name: 'Unsent draft', exact: true })
  await expect(unsent).toContainText('Please keep the earlier example.')
  await expect(unsent.getByRole('button', { name: 'Copy draft' })).toBeVisible()
  await expectWellMade(page)
  const viewed = { name: `Viewed ${path}` }
  await page.getByRole('checkbox', viewed).press('Space')
  const pullId = (await there(nonlinear, id)).pulls[0]?.work?.id
  await expect.poll(async () => (await nonlinear.call({ window: 'basics' })).prefs[`review.viewed.${String(pullId)}`]).toHaveLength(1)
  // A note on an issue created from a pull inherits the issue’s outside flag.
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { notes?: { issue?: string }; window?: { code_folders?: { id: string } } } }
    const folders = op.window?.code_folders?.id === id
    if (!folders && op.notes?.issue !== id) return route.fallback()
    const response = await route.fetch()
    const said = await response.json() as { ok: unknown }
    const pin = { lines: { issue: id, folder: '1', path, side: 'now', from: 2, to: 2, quote: { lines: 'new', above: 'keep', below: 'end' } } }
    const note = { id: 1, pin, outside: true, found: 'sure', state: 'open', author: 'owner', body: 'My own note.', replies: [], seen_by: [] }
    const ok = folders ? [{ n: '1', path: nonlinear.folder, crew: [] }] : [note, { ...note, id: 2, author: 'agent-a', body: 'Another note.' }]
    return route.fulfill({ response, json: { ...said, ok } })
  })
  await page.reload()
  await expect(page.getByRole('checkbox', viewed)).toBeChecked()
  await expect(current).toContainText('My own note.')
  await expect(current).not.toContainText('Another note.')
  await current.getByRole('button', { name: 'Copy to reply' }).click()
  await expect(current.getByRole('textbox', { name: 'Reply' })).toHaveValue('My own note.')

  // Restart so the background look picks up the next push without a minute's wait.
  await page.close()
  await nonlinear.stop()
  answers(nonlinear, id, next)
  await nonlinear.startAgain()
  await expect.poll(commit).toBe(next)
  const later = await openWindow({ path: `/issue/${id}`, ...looks[1] })
  await later.getByRole('link', { name: 'Review', exact: true }).click()
  await expect(later.locator('.code-cell[data-after="2"]')).toContainText('changed again')
  await expect(later.getByRole('checkbox', viewed)).not.toBeChecked()
  await expectWellMade(later)
})

test('a reply, resolution and review survive a restart and a no at the Mac without posting to GitHub', async ({ nonlinear, openWindow }) => {
  const { id } = await linked(nonlinear)
  const reply = 'The count now starts at one.'
  const review = 'I checked both paths.'
  const thread = (page: Page) => page.locator('article.review-thread').filter({ hasText: 'Why change this?' })
  const response = (page: Page) => thread(page).getByRole('textbox', { name: `Reply at ${path}, line 2` })
  const resolve = (page: Page) => thread(page).getByRole('checkbox', { name: `Mark as resolved at ${path}, line 2` })
  const comment = (page: Page) => page.getByRole('textbox', { name: 'Review comment' })
  const page = await openWindow({ path: `/issue/${id}` })
  await page.getByRole('link', { name: 'Review', exact: true }).click()
  await thread(page).getByRole('button', { name: `Reply at ${path}, line 2`, exact: true }).click()
  await response(page).fill(reply)
  await resolve(page).press('Space')
  await page.getByRole('button', { name: 'Write a review comment' }).click()
  await comment(page).fill(review)
  await expect.poll(() => nonlinear.call({ window: 'drafts' })).toHaveLength(3)
  const url = new URL(page.url())
  await page.close()
  await nonlinear.stop()
  await nonlinear.startAgain()

  const again = await openWindow({ path: url.pathname + url.search, mayComplain: true })
  const pending = async () => {
    await expect(response(again)).toHaveValue(reply)
    await expect(resolve(again)).toBeChecked()
    await expect(comment(again)).toHaveValue(review)
  }
  await pending()
  const mutations = join(nonlinear.home, 'mutations')
  expect(existsSync(mutations)).toBe(false)
  const send = again.getByRole('button', { name: 'Send 3 to GitHub…' })
  await send.click()
  await expect(again.locator('.review-send').getByRole('alert')).toContainText('Nothing was sent. Your unsent drafts are still here.')
  const questions = readFileSync(join(nonlinear.folder, '../mac.jsonl'), 'utf8').trim().split('\n')
    .flatMap((line) => (JSON.parse(line) as { yes?: { words: string } }).yes?.words ?? [])
  expect(questions).toHaveLength(1)
  expect(questions[0]).toContain(reply)
  expect(questions[0]).toContain(`Resolve the thread at ${path}, line 2`)
  expect(questions[0]).toContain(review)
  expect(existsSync(mutations)).toBe(false)
  await expect(send).toBeEnabled()
  await again.reload()
  await pending()
})

test('the issue list groups and filters pull requests, and the review queue puts the one holding up more issues first', async ({ nonlinear, openWindow }) => {
  const blocker = await file(nonlinear.call, 'Repair the failing check')
  const waiting = await two(nonlinear)
  for (const to of [waiting.first, waiting.second]) {
    await nonlinear.call({ relate: { from: blocker, kind: 'blocks', to } })
  }
  await linked(nonlinear, blocker)
  const page = await openWindow({ path: '/team/TST/issues' })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const rows = page.locator('.queue-row')
  const pull = (number: number) => page.getByRole('link', { name: `Review pull request ${String(number)} in ${repo}` })
  await button('Pull requests').click()
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No linked issue' })).toBeVisible()
  await expect(rows).toHaveCount(3)
  for (const [name, number] of [['Checks failed', 8], ['Open conversations', 7]] as const) {
    await button(name).click()
    await expect(rows).toHaveCount(1)
    await expect(pull(number)).toBeVisible()
    await button(name).click()
    await expect(rows).toHaveCount(3)
  }
  // A status change from the next background look moves the focused pull.
  await pull(8).focus()
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { window?: { review_queue?: unknown } } }
    if (!op.window?.review_queue) return route.fallback()
    const response = await route.fetch()
    const said = await response.json() as { ok: QueueRows }
    const row = said.ok.rows.find((row) => row.mark.number === 8)
    if (row) row.group = 'clean'
    return route.fulfill({ response, json: said })
  })
  await nonlinear.call({ edit: [{ what: { issue: blocker }, changes: [{ field: 'title', from: 'Repair the failing check', to: 'Check repaired' }] }] })
  await expect(page.getByRole('heading', { name: 'Ready to merge' })).toBeVisible()
  await expect(pull(8)).toBeFocused()
  await button('Create issue').click()
  await expect(pull(9)).toContainText(/TST-\d+/)
  await expect(page.getByRole('heading', { name: 'No linked issue' })).toHaveCount(0)
  await button('Review queue').click()
  await expect(page.getByRole('heading', { name: 'Review queue' })).toBeVisible()
  await expect(rows).toHaveCount(3)
  await expect(rows.first().getByRole('link', { name: 'Review pull request 8 in a/b' })).toContainText('Blocks 2 issues')
})

test('two 560 px review panes keep focus local and put away only the confirmed reply', async ({ nonlinear, openWindow }) => {
  const { id } = await linked(nonlinear)
  const page = await openWindow({ path: `/issue/${id}`, mayComplain: true })
  await page.setViewportSize({ width: 1500, height: 900 })
  await page.getByRole('link', { name: 'Review', exact: true }).click()
  await expect(page.locator('.review-thread').first()).toBeVisible()
  await page.getByRole('tablist', { name: 'Window tabs' }).getByRole('tab', { selected: true }).press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Open beside', exact: true }).press('Enter')
  const panes = page.locator('[data-pane]')
  await expect(panes).toHaveCount(2)
  const outside = await page.locator('.window-panes').evaluate((box) => innerWidth - box.clientWidth)
  await page.setViewportSize({ width: outside + 2 * 560 + 9, height: 900 })
  await expect.poll(() => panes.evaluateAll((all) => all.map((pane) => pane.clientWidth))).toEqual([560, 560])
  const active = page.locator('#content')
  const thread = active.locator('article.review-thread').filter({ hasText: 'Why change this?' })
  await thread.getByRole('button', { name: `Reply at ${path}, line 2`, exact: true }).press('Enter')
  const reply = thread.getByRole('textbox', { name: `Reply at ${path}, line 2` })
  await expect(reply).toBeFocused()
  await reply.fill('I checked both paths.')
  await expect(page.getByRole('textbox', { name: `Reply at ${path}, line 2` })).toHaveCount(2)
  await expect(reply).toBeFocused()
  await thread.getByRole('checkbox', { name: `Mark as resolved at ${path}, line 2` }).press('Space')
  await active.getByRole('button', { name: 'Write a review comment' }).press('Enter')
  const comment = active.getByRole('textbox', { name: 'Review comment' })
  await expect(comment).toBeFocused()
  await comment.fill('One more thing.')
  await active.getByRole('button', { name: 'Choose what to send' }).press('Enter')
  await expect.poll(() => page.locator('.review, .review-bar, .review-send-bar, .review-thread, .review-pending')
    .evaluateAll((all) => all.filter((box) => box.scrollWidth > box.clientWidth + 1).map((box) => box.getAttribute('class')))).toEqual([])
  await page.route('**/v1/call', (route) => {
    const { op } = route.request().postDataJSON() as { op: { window?: { send_review?: unknown } } }
    if (!op.window?.send_review) return route.fallback()
    return route.fulfill({ status: 400, json: {
      message: 'The repository’s visibility changed.', detail: { completed: [{ kind: 'reply', thread: 'thread-1' }] },
    } })
  })
  await active.getByRole('button', { name: 'Send 3 to GitHub…' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Send 2 to GitHub…' })).toHaveCount(2)
  await expect(active.locator('.review-send').getByRole('alert')).toContainText('visibility changed')
  await expect(comment).toHaveValue('One more thing.')
  await expect(thread.getByRole('checkbox', { name: `Mark as resolved at ${path}, line 2` })).toBeChecked()
  await expect.poll(() => nonlinear.call({ window: 'drafts' })).toHaveLength(2)
})

test('the review queue loads the next hundred as the owner scrolls', async ({ nonlinear, openWindow }) => {
  await linked(nonlinear)
  const page = await openWindow({ path: '/team/TST/issues' })
  let firstRow: QueueRows['rows'][number] | undefined
  await page.route('**/v1/call', async (route) => {
    const { op } = route.request().postDataJSON() as { op: { window?: { review_queue?: { page: QueuePage } } } }
    const part = op.window?.review_queue?.page
    if (!part?.queue) return route.fallback()
    const response = await route.fetch()
    const said = await response.json() as { ok: QueueRows }
    firstRow ??= said.ok.rows[0]
    const example = firstRow
    if (!example) return route.fulfill({ response })
    const total = 107
    const rows = Array.from({ length: total }, (_, i) => ({
      ...example, pull: i + 1, mark: { ...example.mark, number: i + 1 },
    })).slice(part.offset, part.offset + part.limit)
    return route.fulfill({ response, json: { ...said, ok: { ...said.ok, total, rows } } })
  })
  await page.getByRole('button', { name: 'Pull requests', exact: true }).click()
  await page.getByRole('button', { name: 'Review queue', exact: true }).click()
  const queue = page.locator('.queue-list')
  await expect(queue.locator('.issue-group-count')).toHaveText('107')
  await expect(queue.locator('.queue-row')).toHaveCount(100)
  await queue.evaluate((list) => { list.scrollTop = list.scrollHeight })
  await expect(queue.locator('.queue-row')).toHaveCount(107)
})

test('two issues open the same review, keep bot comments folded and read a failed job only on demand', async ({ nonlinear, openWindow }) => {
  const other = await file(nonlinear.call, 'Another part of the change')
  const { id } = await linked(nonlinear, undefined, other)
  const page = await openWindow({ path: `/issue/${id}` })
  const panel = page.getByRole('region', { name: 'Pull request 7 in a/b' })
  await expect(panel.getByRole('link', { name: other })).toBeVisible()
  await panel.getByRole('link', { name: other }).click()
  await expect(panel.getByRole('link', { name: id })).toBeVisible()
  await panel.getByRole('button', { name: '2 open conversations' }).click()
  await expect(panel.getByText('Why change this?')).toBeVisible()
  await expect(panel.getByText('Check this case too.')).toHaveCount(0)
  expect(existsSync(join(nonlinear.home, 'logs'))).toBe(false)
  await panel.getByRole('button', { name: 'Tests failed' }).click()
  await expect(panel.getByRole('region', { name: 'Last lines of the log' })).toContainText('Test failed on line 4')
  await panel.getByRole('button', { name: '1 comment from 1 bot' }).click()
  const bot = panel.locator('.pull-comment').filter({ hasText: 'Check this case too.' })
  await expect(bot.getByRole('link', { name: /line 2/ })).toHaveAttribute('href', /conversation=thread-3/)
  await bot.getByRole('button', { name: 'Create issue…' }).click()
  const draft = page.getByRole('dialog', { name: 'New issue' })
  await expect(draft.getByRole('textbox', { name: 'Title' })).toHaveValue('Check this case too.')
  await expect(draft.getByRole('radio', { name: 'No parent issue' })).toBeChecked()
  await expect(draft.getByRole('radiogroup', { name: 'Sub-issue of' }).getByRole('radio')).toHaveCount(3)
  await draft.getByRole('button', { name: 'Create issue', exact: true }).click()
  await expect(draft).toBeHidden()
  const created = await there(nonlinear, 'TST-3')
  expect(created.outside).toBe(true)
  expect(created.description).toContain('#discussion_r4')
  expect(created.parent).toBeNull()
  expect((await there(nonlinear, id)).comments).toHaveLength(0)
  await bot.getByRole('link', { name: 'Reply' }).click()
  const target = page.locator('article.review-thread').filter({ hasText: 'Check this case too.' })
  await expect(target.getByRole('textbox', { name: /Reply at/ })).toBeVisible()
  await expect(page.locator('article.review-thread').filter({ hasText: 'Why change this?' }).getByRole('textbox')).toHaveCount(0)
})
