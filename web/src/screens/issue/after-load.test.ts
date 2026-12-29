import { afterEach, expect, test, vi } from 'vitest'
import type { Store } from '../../store/store.ts'
import { hasWords } from './after-load.ts'

const at = 1_000_000
const comment = (id: number, body: string, more: object = {}) => ({ id, author: 'owner', kind: 'comment', body, outside: false, at, attachment: null, gone_file: null, ...more })
const line = (id: number, text: string, proof: string | null = null) => ({ id, text, met_at: proof === null ? null : at, proof, by: null, attachment: null, gone_file: null })
const issue = {
  title: 'Dye it twice',
  description: 'With indigo.\n',
  comments: [comment(1, 'It smells.'), comment(2, 'An old one.', { at: at - 60_000 }), comment(3, 'By an agent.', { author: 'agent-a' })],
  done_means: [line(4, 'It is blue'), line(5, 'It is dry', 'I felt it.')],
  asks: [{ id: 6, answer: 'Dark' }, { id: 7, answer: null }] as never,
}
const has = (place: string, words: string) => hasWords(issue, { place, words, at })

test('words that were sent are found where they went, and only there', () => {
  for (const [place, words] of [
    ['title', 'Dye it twice'], ['description', 'With indigo.'], ['comment', 'It smells. '], ['check 1700000000000', 'It smells.'], ['new line 2', 'It is blue'],
    ['line 4', 'It is blue'], ['tick 5', 'I felt it.'], ['comment 1', 'It smells.'], ['answer 6', 'Dark'],
  ] as const) {
    expect(has(place, words), place).toBe(true)
    expect(has(place, 'Something else'), place).toBe(false)
  }
})

test('the same words from before, by somebody else or in another line don’t count', () => {
  for (const [place, words] of [
    ['comment', 'An old one.'], ['comment', 'By an agent.'], ['line 5', 'It is blue'], ['tick 4', 'I felt it.'], ['comment 2', 'It smells.'], ['answer 7', 'Dark'], ['touches', 'a.ts'],
  ] as const) expect(has(place, words), `${place}: ${words}`).toBe(false)
})

// ---- After a load ----

const ends: (() => void)[] = []
afterEach(() => {
  for (const end of ends.splice(0)) end()
  vi.unstubAllGlobals()
})
const waitFor = (so: () => void) => vi.waitFor(so, { timeout: 4_500, interval: 1 })

/** What the browser keeps for the window, over all of its pages. */
function session() {
  const kept = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => { kept.set(key, value) },
    removeItem: (key: string) => { kept.delete(key) },
  })
  return () => [...kept.values()].join('')
}
/** A page is loaded: it knows nothing but what the browser kept. */
async function page() {
  vi.resetModules()
  const [{ noteWords, takeOutSaved }, { Listed, row }, { Store }] = await Promise.all([import('./after-load.ts'), import('../../store/listed.ts'), import('../../store/store.ts')])
  return {
    noteWords,
    takeOutSaved,
    /** With what the server says of the issue, and a draft of the words that were sent. */
    opens: async (id: string, place: string, text: string, view: () => object) => {
      const server = new Listed([row(id)])
      server.answers['view'] = () => ({ ...issue, comments: [], id, ...view() })
      const key = `draft.${id}.${place}`
      server.drafts.set(key, { key, value: { from: '', text }, at: 1 })
      const store = new Store(server, { first: 2, longest: 5, typing: 5 })
      ends.push(() => { store.close() })
      store.start()
      await waitFor(() => { expect(store.standing().is).toBe('here') })
      return { server, store }
    },
  }
}
const isThere = () => ({ comments: [comment(1, 'It smells.', { at: Date.now() })] })
const draftOf = (store: Store, id: string, place: string) => store.drafts(id).drafts[place]?.text

test('words that got there are taken out of their field after a load', async () => {
  const kept = session()
  ;(await page()).noteWords('TST-1', 'comment', 'It smells.')
  const { takeOutSaved, opens } = await page()
  const { store } = await opens('TST-1', 'comment', 'It smells.', isThere)
  expect(draftOf(store, 'TST-1', 'comment')).toBe('It smells.')
  takeOutSaved(store)
  await waitFor(() => { expect(draftOf(store, 'TST-1', 'comment')).toBeUndefined() })
  expect(kept()).toBe('')
})

test('if nobody answers whether they got there, that isn’t forgotten, and it is asked once somebody does', async () => {
  const kept = session()
  ;(await page()).noteWords('TST-1', 'comment', 'It smells.')
  const { takeOutSaved, opens } = await page()
  const { server, store } = await opens('TST-1', 'comment', 'It smells.', isThere)
  server.goAway()
  await waitFor(() => { expect(store.standing().is).toBe('away') })
  takeOutSaved(store)
  await new Promise((resolve) => setTimeout(resolve, 20))
  // The page can be loaded once more in the meantime.
  expect(kept()).toContain('It smells.')
  expect(draftOf(store, 'TST-1', 'comment')).toBe('It smells.')
  server.comeBack()
  await waitFor(() => { expect(draftOf(store, 'TST-1', 'comment')).toBeUndefined() })
  expect(kept()).toBe('')
})

test('an issue that went to another team is found by the ID that it had', async () => {
  const kept = session()
  ;(await page()).noteWords('TST-1', 'comment', 'It smells.')
  // The server took the draft along, and this window has never heard the old ID.
  const { takeOutSaved, opens } = await page()
  const { store } = await opens('WEB-1', 'comment', 'It smells.', isThere)
  expect(store.calledNow('TST-1')).toBe('TST-1')
  takeOutSaved(store)
  await waitFor(() => { expect(draftOf(store, 'WEB-1', 'comment')).toBeUndefined() })
  expect(kept()).toBe('')
})

test('a line with the same words that was there before is no proof that the new one is', async () => {
  session()
  const had = [4]
  ;(await page()).noteWords('TST-1', 'new line 2', 'It is blue', had)
  const lines = [line(4, 'It is blue')]
  const { takeOutSaved, opens } = await page()
  const { server, store } = await opens('TST-1', 'new line 2', 'It is blue', () => ({ done_means: [...lines] }))
  const looks = () => server.names().filter((name) => name === 'view').length
  takeOutSaved(store)
  await waitFor(() => { expect(looks()).toBe(1) })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(draftOf(store, 'TST-1', 'new line 2')).toBe('It is blue')
  // The last call of the page before was still on its way.
  lines.push(line(9, 'It is blue'))
  await waitFor(() => { expect(draftOf(store, 'TST-1', 'new line 2')).toBeUndefined() })
})
