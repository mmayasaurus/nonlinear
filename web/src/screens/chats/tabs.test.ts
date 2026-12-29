import { expect, test } from 'vitest'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { split, type TabHere, type TabSays } from './tabs.tsx'

function tab(id: number, more: { isShown?: boolean; says?: TabSays } = {}): TabHere {
  const chat: ChatRow = {
    id, name: `Chat ${String(id)}`, place: { account: { program: 'claude', account: null } },
    model: 'Model A', used_at: 0, state: 'quiet', found: null,
  }
  return { chat, isShown: more.isShown ?? false, hasWindow: false, says: more.says }
}

const ids = (tabs: readonly TabHere[]) => tabs.map(({ chat }) => chat.id)

test('a tab with the focus stays in the row when another tab becomes more urgent', () => {
  // Room for two tabs plus the overflow button: (340 - 46) / 146 = 2.
  const width = 340
  const tabs = [tab(1, { isShown: true }), tab(2), tab(3, { says: 'asks' })]
  // Without focus, chat 3 takes the second spot because it asks something.
  expect(ids(split(tabs, 1, width, null).here)).toEqual([1, 3])
  // While chat 2 has the focus, it stays in the row instead of disappearing under it.
  expect(ids(split(tabs, 1, width, 2).here)).toEqual([1, 2])
  expect(ids(split(tabs, 1, width, 2).more)).toEqual([3])
  // Even when only one tab fits, the focused tab stays until focus leaves it.
  expect(ids(split(tabs, 1, 200, 2).here)).toEqual([2])
  expect(ids(split(tabs, 1, 200, null).here)).toEqual([1])
})
