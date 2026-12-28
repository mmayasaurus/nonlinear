import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Flag, flagKind, PriorityMark, StatusMark } from './icons/marks.tsx'
import type { IssueRow } from './wire/IssueRow.ts'

const row: IssueRow = {
  id: 'TST-14',
  team: 'TST',
  title: 'A title',
  status: 4,
  status_kind: 'review',
  priority: 2,
  type: null,
  area: null,
  project: null,
  parent: null,
  labels: [],
  owners: [],
  claim: null,
  flags: ['needs_owner', { blocked: { by: ['TST-2'] } }, { same_files: { with: ['TST-3'] } }],
  done_means: [1, 3],
  children: [0, 0],
  files: 0,
  comments: 0,
  pulls: [],
  pulls_in_all: 0,
  due_on: null,
  order: 1,
  outside: false,
  created_by: 'owner',
  created_at: 0,
  updated_at: 0,
  finished_at: null,
}

/** As a screen does it: what the server says goes into the marks as it is. */
const drawn = (from: IssueRow) =>
  renderToStaticMarkup(
    <>
      <StatusMark kind={from.status_kind} name="With a reviewer" />
      <PriorityMark level={from.priority} />
      {from.flags.map((flag) => (
        <Flag key={flagKind(flag)} kind={flagKind(flag)} />
      ))}
    </>,
  )

test('the marks take a row as the server sends it', () => {
  const html = drawn(row)
  expect(html).toContain('aria-label="With a reviewer"')
  expect(html).toContain('aria-label="High priority"')
  for (const words of ['Needs somebody', 'Blocked', 'Same files']) expect(html).toContain(words)
})

test('a kind of status or a priority that is not known here is no reason to fail', () => {
  const html = drawn({ ...row, status_kind: 'new_kind', priority: 9 })
  expect(html).toContain('aria-label="With a reviewer"')
  expect(html).toContain('aria-label="No priority"')
  // The ring of `todo`, also for a word that every object in JavaScript knows.
  const ring = (kind: string) => renderToStaticMarkup(<StatusMark kind={kind} silent />)
  for (const kind of ['new_kind', 'constructor', '']) expect(ring(kind), kind).toBe(ring('todo'))
})

test('every number that the server sends is one that JavaScript can hold', () => {
  const folder = join(import.meta.dirname, 'wire')
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts'))
  expect(files).toContain('IssueRow.ts')
  for (const file of files) expect(readFileSync(join(folder, file), 'utf8'), file).not.toContain('bigint')
  // Where a file system keeps its files. Those numbers can be too big.
  expect(files).not.toContain('FolderId.ts')
})
