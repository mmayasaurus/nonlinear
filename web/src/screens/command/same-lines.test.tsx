import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { ClaimView } from '../../wire/ClaimView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { IssueMenu } from '../issue/menu.tsx'
import { onIssue } from './commands.tsx'

// The menu on the page of an issue is closed until somebody opens it, and what is in it needs a
// browser. Here only its lines count.
vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
  MenuItem: ({ children, off }: { children: ReactNode; off?: string }) => <li>{children}{off !== undefined && ' (off)'}</li>,
  MenuRule: () => null,
  SubMenu: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
}))

const row = {
  id: 'TST-1', team: 'TST', title: 'Dye the wool', status: 1, status_kind: 'todo', priority: 0, type: null, area: null, project: null, parent: null,
  labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [], pulls_in_all: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null,
  order: 1, outside: false, created_by: 'owner', created_at: 0, status_since: 0, updated_at: 0, finished_at: null,
} satisfies IssueRow
const held: ClaimView = { crew: 'agent-a', kind: 'work', since: 0, last_heard: 0, running_quiet: false, ends_at: 0 }
const nothing = () => undefined

/** What the page of an issue offers in its own menu. */
function onItsPage(isFlagged: boolean, asksTrash: boolean, off?: string): string[] {
  const page = renderToStaticMarkup(
    <IssueMenu id="TST-1" history="/issue/TST-1/history" isFlagged={isFlagged} asksTrash={asksTrash} off={off} onFlag={nothing} onMoveTeam={nothing} onCopyMarkdown={nothing} onCopyBranch={nothing} onTrash={nothing} />,
  )
  return [...page.matchAll(/<li>(.*?)<\/li>/g)].map(([, words = '']) => words)
}

test('the command menu has every line that the menu of an issue has, in the same words, and off when that is off', () => {
  for (const isFlagged of [false, true]) {
    for (const [claim, off] of [[null, undefined], [held, undefined], [null, 'Not now']] as const) {
      const lines = onIssue({ ...row, claim, flags: isFlagged ? ['flagged'] : [] }, [], nothing, off).commands.map((one) => one.words + (one.off === undefined ? '' : ' (off)'))
      expect(onItsPage(isFlagged, claim !== null, off)).toHaveLength(10)
      expect(lines).toEqual(expect.arrayContaining(onItsPage(isFlagged, claim !== null, off)))
    }
  }
})
