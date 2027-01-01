import { expect, test } from 'vitest'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { nextTab, split, type TabHere, type TabSays } from './tabs.tsx'

function tab(id: number, more: { isShown?: boolean; says?: TabSays } = {}): TabHere {
  const chat: ChatRow = {
    id, name: `Chat ${String(id)}`, place: { account: { program: 'claude', account: null } },
    model: 'Model A', used_at: 0, state: 'quiet', found: null, has_open_ask: false,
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

test('nextTab picks the next surviving tab in the row, else the nearest before it, else what stands there now', () => {
  const four = [tab(1), tab(2), tab(3), tab(4)]
  // Middle tab gone -> next one.
  expect(nextTab(four, 2, [tab(1), tab(3), tab(4)], 1)).toBe(3)
  // Last tab gone -> last remaining one.
  expect(nextTab(four, 4, [tab(1), tab(2), tab(3)], 3)).toBe(3)
  // Several gone including one before -> next after the gone one, not skipping over it.
  expect(nextTab(four, 2, [tab(3), tab(4)], 1)).toBe(3)
  // Overflow row where a later tab slid in to fill the spot.
  expect(nextTab(four, 2, [tab(1), tab(4)], 1)).toBe(4)
  // All previous tabs replaced -> falls back to the slot index (or last).
  expect(nextTab([tab(1)], 1, [tab(9)], 0)).toBe(9)
  // No tabs left -> undefined (focus goes to New chat).
  expect(nextTab([tab(1)], 1, [], 0)).toBeUndefined()
})
