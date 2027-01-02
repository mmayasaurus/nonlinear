import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { ProjectUpdate } from '../planning/made-of.ts'
import { Update } from './latest.tsx'

const base: ProjectUpdate = {
  id: 1,
  health: 'on_track',
  text: 'Everything holds.',
  drafted_by: 'owner',
  published_by: 'owner',
  at: Date.UTC(2026, 11, 16, 12),
  facts: { from: Date.UTC(2026, 11, 7, 12), to: Date.UTC(2026, 11, 16, 12), done: [], added: [], canceled: [], sent_back: [], stuck: [], waits_for_owner: [], worked: 0 },
  late_steps: [{ id: 2, name: 'The import', due_on: '2026-12-13', due_by: 'day', all: 16, done: 12 }],
}

test('a published "On track" update keeps the late milestones that stood beside it', () => {
  const html = renderToStaticMarkup(
    <Update today="2026-12-23" isPlanned={false} update={base} crew={[]} onShowIssues={() => undefined} onWrite={() => undefined} off={undefined} />,
  )
  expect(html).toContain('On track')
  expect(html).toContain('The milestone <strong>The import</strong> was due on December 13. 4 of 16 issues still open.')
  expect(html).not.toContain('The update will show both the missed due date and your “On track” rating.')
})

test('late milestones don’t stand beside "At risk" or "Off track"', () => {
  for (const health of ['at_risk', 'off_track'] as const) {
    const html = renderToStaticMarkup(
      <Update today="2026-12-23" isPlanned={false} update={{ ...base, health }} crew={[]} onShowIssues={() => undefined} onWrite={() => undefined} off={undefined} />,
    )
    expect(html).not.toContain('was due on December 13')
  }
})

test('earlier versions are said to be there, and none of them is drawn while they are folded', () => {
  const previous = [{ id: 9, health: 'at_risk', text: 'The import stops.' }] as const
  const html = renderToStaticMarkup(
    <Update today="2026-12-23" isPlanned={false} update={{ ...base, previous, versions: 40, revision: 9 }} crew={[]} onShowIssues={() => undefined} onWrite={() => undefined} off={undefined} />,
  )
  expect(html).toContain('Edited')
  expect(html).toContain('Earlier versions')
  expect(html).not.toContain('The import stops.')
})
