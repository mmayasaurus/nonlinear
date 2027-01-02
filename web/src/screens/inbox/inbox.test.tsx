import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { useSendGuard } from '../../parts/send-with.ts'
import { Refused } from '../../store/carrier.ts'
import { StoreProvider, useSend, type Sending } from '../../store/hooks.tsx'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import type { InboxLine } from '../../wire/InboxLine.ts'
import { Inbox, type InboxProps } from './inbox.tsx'

// Lightweight stateful hook harness so we can drive the real `useSend` + `useSendGuard` across renders.
const harness = vi.hoisted(() => ({
  active: false,
  index: 0,
  states: [] as unknown[],
  refs: [] as { current: unknown }[],
  effects: [] as (() => void)[],
}))

vi.mock('react', async (original) => {
  const actual = await original<typeof import('react')>()
  return {
    ...actual,
    useState<T>(initial: T | (() => T)) {
      if (!harness.active) return actual.useState(initial)
      const slot = harness.index++
      if (!(slot in harness.states)) {
        harness.states[slot] = typeof initial === 'function' ? (initial as () => T)() : initial
      }
      const set = (next: T | ((prev: T) => T)) => {
        const prev = harness.states[slot] as T
        harness.states[slot] = typeof next === 'function' ? (next as (was: T) => T)(prev) : next
      }
      return [harness.states[slot] as T, set] as const
    },
    useRef<T>(initial: T) {
      if (!harness.active) return actual.useRef(initial)
      const slot = harness.index++
      harness.refs[slot] ??= { current: initial }
      return harness.refs[slot] as { current: T }
    },
    useSyncExternalStore<T>(_subscribe: unknown, getSnapshot: () => T) {
      if (!harness.active) return actual.useSyncExternalStore(_subscribe as never, getSnapshot)
      return getSnapshot()
    },
    useLayoutEffect(effect: () => (() => void) | undefined) {
      if (!harness.active) return
      harness.effects.push(() => {
        effect()
      })
    },
  }
})

vi.mock('../panes/panes.tsx', async (original) => ({
  ...await original<typeof import('../panes/panes.tsx')>(),
  PaneList: () => null,
}))

const stores: Store[] = []
afterEach(() => {
  harness.active = false
  harness.index = 0
  harness.states.length = 0
  harness.refs.length = 0
  harness.effects.length = 0
  for (const store of stores.splice(0)) store.close()
})

const readLine: InboxLine = {
  id: 1, at: 10, kind: 'finished', issue: 'TST-1', ask: null, by: 'agent-a', text: null,
  outside: false, pull: null, checked: false, count: 1, read_at: 20, done_at: null,
}

const renderInbox = (more: Partial<InboxProps>) =>
  renderToStaticMarkup(
    <Inbox
      {...({
        lines: [readLine], since: 5, began: 30, crew: [], row: () => undefined, hrefOf: (id: string) => `/issue/${id}`,
        today: '2026-12-30', open: null, onOpen: () => undefined, onRead: () => undefined, onReadAll: () => undefined,
        waitingHref: '/waiting', useAllDrafts: () => [], write: () => undefined, useDrafts: () => ({ drafts: {} }),
        ...more,
      } as InboxProps)}
    />,
  )

test('Mark all as read turns off when nothing is unread and stays on when unread lines exist', () => {
  expect(renderInbox({ unreadCount: 0 })).toContain('No unread activity')
  expect(renderInbox({ unreadCount: 2 })).not.toContain('No unread activity')
  expect(renderInbox({ lines: [{ ...readLine, read_at: null }], unreadCount: 0 })).not.toContain('No unread activity')
})

test('suggestions have a list of their own, which a link to one of them opens', () => {
  const line = (id: number): InboxLine => ({ ...readLine, id, kind: 'page_suggested', issue: null, page_suggested: { id, project: null, name: 'Notes', waiting: 1 } })
  const lines = [readLine, ...Array.from({ length: 15 }, (_, i) => line(i + 2))]
  const more = { lines, suggestedTotal: 40 }
  const chosen = (html: string) => /aria-checked="true"[^>]*>(?:<[^>]*>)*([^<]*)/.exec(html)?.[1]
  expect(chosen(renderInbox(more))).toBe('Activity')
  expect(renderInbox(more)).toContain('Suggested 40')
  expect(chosen(renderInbox({ ...more, open: 3 }))).toBe('Suggested 40')
  // Once somebody has chosen, the last answer doesn't lead them elsewhere.
  expect(renderInbox({ part: 'suggested' })).toContain('No suggestions waiting')
  // Unread ones among those aren't called nothing.
  expect(renderInbox({ ...more, unreadCount: 2 })).not.toContain('No unread activity')
})

test('each of the two lists opens a line of its own, and what goes wrong in one says nothing of the other', () => {
  const suggested: InboxLine = { ...readLine, id: 2, kind: 'page_suggested', issue: null, page_suggested: { id: 2, project: null, name: 'Notes', waiting: 1 } }
  const more = { lines: [readLine, suggested], suggestedTotal: 1 }
  harness.active = true
  const show = (part: 'activity' | 'suggested') => {
    harness.index = 0
    return renderInbox({ ...more, part })
  }
  for (const part of ['activity', 'suggested', 'activity'] as const) expect(show(part)).not.toContain('no longer available')
  harness.active = false
  const broken = { ...more, problem: 'It broke.', suggestedState: { isLoading: false, problem: undefined } }
  expect(renderInbox({ ...broken, part: 'activity' })).toContain('It broke.')
  expect(renderInbox({ ...broken, part: 'suggested' })).not.toContain('It broke.')
})

test('Send follows the Inbox comment in keyboard order', () => {
  const html = renderInbox({
    useDrafts: () => ({
      drafts: { comment: { from: '', text: 'Reply' } },
      write: vi.fn(), throwAway: vi.fn(), putAway: vi.fn(),
    }),
    useSend: () => ({ send: vi.fn(), forget: vi.fn(), isSaving: false, refused: undefined }),
    useUnsaved: () => [],
  })
  expect(html).toMatch(/<\/textarea>.*Send.*Format text/s)
})

test('a room reply cannot go out as a plain comment from the Inbox', () => {
  const html = renderInbox({
    messageHref: (room) => room !== 'everyone' && 'issue' in room ? `/rooms?room=${room.issue}` : '/rooms',
    useDrafts: () => ({
      drafts: { comment: { from: '', text: 'Reply' }, 'room reply': { from: '', text: 'c3' } },
      write: vi.fn(), throwAway: vi.fn(), putAway: vi.fn(),
    }),
    useSend: () => ({ send: vi.fn(), forget: vi.fn(), isSaving: false, refused: undefined }),
    useUnsaved: () => [],
  })
  expect(html).not.toContain('<textarea')
  expect(html).toContain('href="/rooms?room=TST-1"')
})

test('after an uncertain error, warning on B then C leaves the guard open so confirming C sends once', async () => {
  const server = new Listed([row('TST-1', { title: 'Test' })])
  let failOnce = true
  const posted: string[] = []
  server.answers['comment'] = (op) => {
    const body = (op as { comment: { body: string } }).comment.body
    if (failOnce) {
      failOnce = false
      throw new Refused(500, { message: 'Server fault', detail: null, life: null })
    }
    posted.push(body)
    return 1
  }
  const store = new Store(server, { first: 5, longest: 10, answer: 50, slow: 10 })
  stores.push(store)
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })

  let sending!: Sending
  let guard!: ReturnType<typeof useSendGuard>
  function Probe() {
    sending = useSend()
    guard = useSendGuard(sending.isSaving)
    return null
  }
  const draw = () => {
    harness.active = true
    harness.index = 0
    harness.effects.length = 0
    try {
      renderToStaticMarkup(<StoreProvider store={store} starting={() => null}><Probe /></StoreProvider>)
      for (const run of harness.effects.splice(0)) run()
    } finally {
      harness.active = false
    }
  }
  const press = (body: string) => guard.run(() => sending.send({ comment: { id: 'TST-1', body } }))

  // Send A -> Lost leaves outcome uncertain (`mayBeDone`).
  draw()
  expect(press('A')).toBe(true)
  expect(press('A')).toBe(false)
  await vi.waitFor(() => {
    draw()
    expect(sending.isSaving).toBe(false)
    expect(sending.refused).toBeDefined()
  })

  // Change to B and press -> warned (nothing started), guard opens immediately.
  expect(press('B')).toBe(false)
  draw()
  expect(sending.refused).toBe(words.mayAlready)
  expect(guard.isShut()).toBe(false)

  // Change to C and press -> warned again with the exact same `refused` text, guard still opens.
  expect(press('C')).toBe(false)
  draw()
  expect(sending.refused).toBe(words.mayAlready)
  expect(guard.isShut()).toBe(false)

  // Confirming C sends it once and shuts the guard against an immediate duplicate press.
  expect(press('C')).toBe(true)
  expect(press('C')).toBe(false)
  await vi.waitFor(() => {
    expect(posted).toEqual(['C'])
  })
})
