import { expect, test } from './nonlinear.ts'

test.use({ issues: 5_000 })

// Within a second is what was asked for. It took 300 ms on a calm Mac, of which the server needed
// 160, and up to 410 on one that was busy with other tests. The limit has room, because GitHub's
// Macs are slower.
test('5,000 rows: the first list is there soon, and one changed row draws one row', async ({ nonlinear, openWindow }) => {
  const page = await openWindow({ shows: 'dev' })
  const first = await page.waitForFunction(() => document.querySelector('[role=row]') !== null && performance.now())
  const ms = Number(await first.jsonValue())
  const count = (await nonlinear.call({ window: { rows: { current: { team: null } } } })).rows.length
  test.info().annotations.push({ type: 'first list', description: `${String(Math.round(ms))} ms for ${String(count)} rows` })
  expect(count).toBeGreaterThanOrEqual(5_000)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${String(count)} issues`)
  expect(ms).toBeLessThan(3_000)

  // The store counts as calm once nothing is drawn for a moment.
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: { rows: number } }).drawn.rows)
  let before = -1
  await expect.poll(async () => {
    const [now, last] = [await drawn(), before]
    before = now
    return now === last
  }).toBe(true)
  // One in sight, changed from elsewhere.
  const row = page.getByRole('row').nth(3)
  const shown = (await row.textContent())?.split(' ')[0] ?? ''
  const { title: old } = await nonlinear.call({ view: { id: shown } })
  await nonlinear.call({ edit: [{ what: { issue: shown }, changes: [{ field: 'title', from: old, to: 'Another title' }] }] })
  await expect(row).toContainText('Another title')
  expect((await drawn()) - before).toBe(1)
})
