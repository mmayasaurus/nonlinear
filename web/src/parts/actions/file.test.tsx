import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { FileLines } from './file.tsx'

const to = vi.fn()
const noted = vi.fn()
const send = vi.fn<(op: unknown, created: (reply: { created: number[] }) => void) => { answer: Promise<void> }>()
  .mockReturnValue({ answer: Promise.resolve() })
const store = {
  send, calledNow: (id: string) => id, whichData: () => 1,
  fetchFile: () => Promise.resolve({ blob: new Blob(['<svg></svg>']) }),
}
vi.mock('../../store/hooks.tsx', () => ({ useStore: () => store, useNotNow: () => undefined }))
vi.mock('../../screens/shell/undoing.tsx', () => ({ useUndoing: () => ({ sent: vi.fn(), noted }) }))
vi.mock('../../screens/shell/router.tsx', async (load) => ({
  ...await load<typeof import('../../screens/shell/router.tsx')>(), useGo: () => ({ to }),
}))
let add: (() => void) | undefined
vi.mock('./offer.tsx', () => ({
  MenuRule: () => null,
  MenuItem({ children, onAction }: { children: string; onAction: () => void }) {
    if (children === 'Create canvas from image') add = onAction
    return null
  },
}))

test('a new canvas still has Undo but cannot take another tab at the same address away', async () => {
  const href = '/issue/TST-1/file/1'
  const state = { key: 'first' }
  vi.stubGlobal('window', { location: { href }, history: { state } })
  vi.stubGlobal('Image', class { decode() { return Promise.resolve() } })
  const shown = { at: 0, author: 'owner', author_is_person: true, sha: 'a', size: 6, version: 1 }
  try {
    renderToStaticMarkup(<FileLines file={{ id: 1, name: 'one.svg', outside: false, versions: [shown] }} shown={shown} href={href} changes={['TST-1']} />)
    add?.()
    await vi.waitFor(() => { expect(send).toHaveBeenCalledOnce() })
    state.key = 'second'
    const created = send.mock.calls[0]?.[1]
    created?.({ created: [2, 3] })
    expect(noted).toHaveBeenCalledWith([3], ['TST-1'])
    expect(to).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
