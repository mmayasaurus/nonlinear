import { expect, test, vi } from 'vitest'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { finishedNow, follow, nothingYet } from './finished.ts'

// The store forgets most of what nobody watches. With more pages than it keeps, none may be let go
// for a moment while the next ones are watched: each would be asked for anew, again and again.

const COUNT = 45
const LONG_AGO = Date.now() - 30 * 24 * 60 * 60_000
const waitFor = (so: () => void) => vi.waitFor(so, { timeout: 4_000, interval: 1 })

test('more pages than the store keeps by itself are each asked for once', async () => {
  const server = new Listed(Array.from({ length: COUNT }, (_, i) => row(`TST-${String(i + 1)}`, { finished_at: LONG_AGO - i * 1_000 })))
  const { call } = server
  let asked = 0
  server.call = async (...all) => {
    asked += 1
    // Not at once, so a page that is asked for again and again fails the test and doesn't hang it.
    await new Promise((resolve) => setTimeout(resolve))
    return call(...all)
  }
  const store = new Store(server, { first: 2, longest: 5, typing: 5 })
  store.start()
  try {
    await waitFor(() => { expect(store.standing().is).toBe('here') })
    asked = 0
    let now = nothingYet
    let end = () => {}
    const look = () => {
      const next = finishedNow(store, now, 1)
      if (next === now) return
      now = next
      // As React does it: what was goes before the next one comes.
      end()
      end = follow(store, now, 1)
    }
    store.subscribe(look)
    look()
    await waitFor(() => { expect(now.rows).toHaveLength(COUNT) })
    // Each has one issue, and the one behind the last has none.
    await waitFor(() => { expect(now.pages).toHaveLength(COUNT + 1) })
    expect(asked).toBe(COUNT + 1)
    server.change('TST-20', { title: 'Another title' })
    await waitFor(() => { expect(now.rows.find(({ id }) => id === 'TST-20')?.title).toBe('Another title') })
    // That page, and the issue by its name.
    expect(asked).toBe(COUNT + 3)
  } finally {
    store.close()
  }
})
