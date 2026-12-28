import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { IssueMenu } from '../issue/menu.tsx'
import { onIssue } from './commands.tsx'

// The menu on the page of an issue is closed until somebody opens it, and what is in it needs a
// browser. Here only its lines count.
vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
  MenuItem: ({ children, off }: { children: ReactNode; off?: string }) => <li>{children}{off !== undefined && ' (off)'}</li>,
  MenuRule: () => null,
}))

const row = {
  id: 'TST-1', team: 'TST', title: 'Dye the wool', status: 1, status_kind: 'todo', priority: 0, type: null, area: null, project: null, parent: null,
  labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [], pulls_in_all: 0, due_on: null,
  order: 1, outside: false, created_by: 'owner', created_at: 0, updated_at: 0, finished_at: null,
} satisfies IssueRow
const nothing = () => undefined

/** What the page of an issue offers in its own menu. */
function onItsPage(isFlagged: boolean, off?: string): string[] {
  const page = renderToStaticMarkup(
    <IssueMenu id="TST-1" history="/issue/TST-1/history" isFlagged={isFlagged} off={off} onFlag={nothing} onMoveTeam={nothing} onCopyMarkdown={nothing} onCopyBranch={nothing} onTrash={nothing} />,
  )
  return [...page.matchAll(/<li>(.*?)<\/li>/g)].map(([, words = '']) => words)
}

test('the command menu has every line that the menu of an issue has, in the same words, and off when that is off', () => {
  for (const isFlagged of [false, true]) {
    for (const off of [undefined, 'Not now']) {
      const lines = onIssue({ ...row, flags: isFlagged ? ['flagged'] : [] }, [], nothing, off).commands.map((one) => one.words + (one.off === undefined ? '' : ' (off)'))
      expect(onItsPage(isFlagged, off)).toHaveLength(6)
      expect(lines).toEqual(expect.arrayContaining(onItsPage(isFlagged, off)))
    }
  }
})
