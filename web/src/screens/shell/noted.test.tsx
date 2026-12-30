import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { StoreProvider } from '../../store/hooks.tsx'
import { Listed, row } from '../../store/listed.ts'
import { Store } from '../../store/store.ts'
import type { Edit } from '../../wire/Edit.ts'
import { useNotedEdit, useNotedField, useSaidEdit } from './noted.ts'

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
const undoing = { sent: vi.fn((answer: Promise<unknown>) => { answer.catch(() => undefined) }), noted: vi.fn(), changed: vi.fn() }
vi.mock('./undoing.tsx', () => ({ useUndoing: () => undoing }))

const title = (issue: string, to: string): Edit => ({ what: { issue }, changes: [{ field: 'title', from: `The issue ${issue}`, to }] })

/** What the pages use, from a page that is gone afterwards: it was drawn once. */
async function opened() {
  for (const one of Object.values(undoing)) one.mockClear()
  const server = new Listed([row('TST-1', { title: 'The issue TST-1' }), row('TST-2', { title: 'The issue TST-2' })])
  const store = new Store(server, { first: 5, longest: 10 })
  store.start()
  await vi.waitFor(() => { expect(store.standing().is).toBe('here') })
  let used: { edit: (edits: Edit[]) => Promise<number[]>; said: (edits: Edit[]) => Promise<number[]>; save: () => void } | undefined
  function Page() {
    const writing = useNotedField({ issue: 'TST-1' }, 'title', 'The issue TST-1')
    used = { edit: useNotedEdit(), said: useSaidEdit(), save: writing.saveShown }
    return null
  }
  store.write('TST-1', 'title', 'Mine', 'The issue TST-1')
  renderToStaticMarkup(<StoreProvider store={store} starting={() => null}><Page /></StoreProvider>)
  if (!used) throw new Error('The page did not open.')
  server.byHand.add('edit')
  return { server, store, ...used }
}
const isHeld = async (server: Listed) => {
  await vi.waitFor(() => { expect(server.held).toHaveLength(1) })
  const [one] = server.held
  if (!one) throw new Error('Nothing is held.')
  return one
}

const sends = {
  'a pick': ({ edit }: Awaited<ReturnType<typeof opened>>) => { edit([title('TST-1', 'Mine')]).catch(() => undefined) },
  'a field': ({ save }: Awaited<ReturnType<typeof opened>>) => { save() },
}
for (const [what, send] of Object.entries(sends)) {
  test(`${what} that was refused is noted once “Save it again” has saved it`, async () => {
    const its = await opened()
    const { server, store } = its
    try {
      send(its)
      expect(undoing.sent).toHaveBeenCalledTimes(1)
      ;(await isHeld(server)).refuse(400, 'Not this one.')
      await vi.waitFor(() => { expect(store.unsaved()[0]?.needsYou).toBe(true) })
      expect(undoing.noted).not.toHaveBeenCalled()
      store.unsaved()[0]?.again()
      ;(await isHeld(server)).answer([7])
      await vi.waitFor(() => { expect(undoing.noted).toHaveBeenCalledExactlyOnceWith([7], [], 'The title of TST-1 was changed.') })
    } finally {
      store.close()
    }
  })

  test(`${what} that somebody else had changed first is noted once “Use mine” has saved it`, async () => {
    const its = await opened()
    const { server, store } = its
    try {
      send(its)
      ;(await isHeld(server)).refuse(409, 'It is another one by now.', { field: 'title', now: 'Theirs', what: 'TST-1' })
      await vi.waitFor(() => { expect(store.unsaved()[0]?.state).toBe('changed') })
      expect(undoing.noted).not.toHaveBeenCalled()
      store.unsaved()[0]?.answer('mine')
      ;(await isHeld(server)).answer([8])
      await vi.waitFor(() => { expect(undoing.noted).toHaveBeenCalledExactlyOnceWith([8], [], 'The title of TST-1 was changed.') })
    } finally {
      store.close()
    }
  })
}

test('of a change of two issues, one of which stays as somebody else made it, the message names only the other', async () => {
  const { server, store, said } = await opened()
  try {
    said([title('TST-1', 'Mine'), title('TST-2', 'Mine too')]).catch(() => undefined)
    ;(await isHeld(server)).refuse(409, 'It is another one by now.', { field: 'title', now: 'Theirs', what: 'TST-1' })
    await vi.waitFor(() => { expect(store.unsaved()[0]?.state).toBe('changed') })
    store.unsaved()[0]?.answer('theirs')
    ;(await isHeld(server)).answer([9])
    await vi.waitFor(() => { expect(undoing.changed).toHaveBeenCalledExactlyOnceWith('The title of TST-2 was changed.', [9], ['TST-2']) })
  } finally {
    store.close()
  }
})
