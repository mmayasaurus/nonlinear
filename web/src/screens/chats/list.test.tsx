import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { useChatList } from './list.ts'

const first = { data: 1, answer: { total: 1001, in_trash: 0, chats: Array.from({ length: 1000 }, (_, i) => ({ id: 1001 - i, used_at: 10 })) } }
const older = { data: 1, answer: { chat: { id: 1, used_at: 9 } } }
type Asked = { window: { chats: { open: { chat: number } } | { list: { after?: [number, number] } } } }
const read = vi.fn(({ window: { chats } }: Asked) => 'open' in chats ? older : chats.list.after ? {} : first)
vi.mock('../../store/hooks.tsx', () => ({ useStore: () => ({ answered: read }), useWhichData: () => 1 }))
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
}))

function Chats({ tabs }: { tabs: number[] }) {
  const { answer, pending } = useChatList('', tabs)
  if (pending.includes(1)) return 'waiting'
  return answer?.chats.some((chat) => chat.id === 1) ? 'tab is here' : 'missing'
}

test('a saved tab beyond the first thousand stays when the next page has not arrived', () => {
  read.mockReturnValueOnce(first).mockReturnValueOnce({})
  expect(renderToStaticMarkup(<Chats tabs={[1]} />)).toBe('waiting')
  expect(renderToStaticMarkup(<Chats tabs={[1]} />)).toBe('tab is here')
})

test('opening Chats does not ask for every page', () => {
  read.mockClear()
  renderToStaticMarkup(<Chats tabs={[]} />)
  expect(read).toHaveBeenCalledTimes(1)
})
