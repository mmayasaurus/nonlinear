import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { InboxLine } from '../../wire/InboxLine.ts'
import { Inbox, type InboxProps } from './inbox.tsx'

vi.mock('../panes/panes.tsx', async (original) => ({
  ...await original<typeof import('../panes/panes.tsx')>(),
  Panes: () => null,
}))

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
        waitingHref: '/waiting', useAllDrafts: () => [], write: () => undefined,
        ...more,
      } as InboxProps)}
    />,
  )

test('Mark all as read turns off when nothing is unread and stays on when unread lines exist', () => {
  expect(renderInbox({ unreadCount: 0 })).toContain('Nothing is unread')
  expect(renderInbox({ unreadCount: 2 })).not.toContain('Nothing is unread')
  expect(renderInbox({ lines: [{ ...readLine, read_at: null }], unreadCount: 0 })).not.toContain('Nothing is unread')
})
