import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { CanvasNote } from '../../parts/notes/said.ts'
import { BuildThis, linesFor } from './build-this.tsx'
import { CHANGED, IntoIssues, type Design, type Wanted } from './into-issues.tsx'

interface Action { children: string; label?: string; off?: string; onPress: () => void }
const actions: Action[] = []
vi.mock('../../parts/button.tsx', async (original) => ({
  ...await original<typeof import('../../parts/button.tsx')>(),
  Button(props: Action) {
    actions.push(props)
    return null
  },
}))
// There is no page to put a window on.
vi.mock('../../parts/dialog.tsx', () => ({ Dialog: ({ children, actions: below }: { children: ReactNode; actions: ReactNode }) => <>{children}{below}</> }))

const shown = (thing: number, version: number | null): Design => ({ picked: { thing, name: 'B', why: '' }, version, change: 4 })
const note = (id: number, body: string, author: string): CanvasNote => ({
  id, body, author, pin: { canvas: { canvas: 7, spot: { change: 4, mark: { point: { x: 1, y: 1 } }, on: [{ thing: 1, within: { x: 0, y: 0, w: 1, h: 1 } }] } } },
  found: 'sure', state: 'open', at: 1, for_who: null, picture: null, replies: [], seen_by: [], issue: null,
})
const notes = [note(1, 'Save both together.', 'owner'), note(2, 'Bigger letters.', 'agent-b')]
const rest = {
  canvas: { id: 7, title: 'Settings' }, notes, notesProblem: undefined, off: undefined, onClose: vi.fn(), returnTo: () => null,
  drafting: { drafts: {}, write: vi.fn(), putAway: vi.fn() } as never,
  choices: { who: [], projects: [], project: 1, statuses: [], status: 1, useAlike: () => ({ found: [{ id: 'TST-4', title: 'Settings' }], isFor: true }) },
}
const press = (name: RegExp) => { actions.find(({ label, children }) => name.test(label ?? children))?.onPress() }

test('a window sends the design that it shows, and nothing once another one is picked', async () => {
  const sent = vi.fn<(wanted: Wanted, issue?: string) => Promise<void>>(() => Promise.resolve())
  const build = (now: Design | null) => {
    actions.length = 0
    return renderToStaticMarkup(<BuildThis {...rest} design={shown(1, 1)} now={now} changes={[]} check={undefined} onDraw={vi.fn()} keep={vi.fn()} onMake={sent} onAdd={sent} onSeparate={vi.fn()} />)
  }
  build(shown(1, 1))
  press(/^Add it to TST-4/)
  await vi.waitFor(() => { expect(sent).toHaveBeenCalledTimes(1) })
  // The notes that were ticked go along with the words that were made of them.
  expect(sent.mock.lastCall?.[0]).toMatchObject({ design: { thing: 1, version: 1 }, build: { notes: [{ note: 1, line: 'Save both together.' }] } })
  // Another design, another version, or none anymore.
  for (const now of [shown(2, 1), shown(1, 2), null]) {
    expect(build(now)).toContain(CHANGED)
    expect(actions.filter(({ off }) => off === CHANGED)).toHaveLength(2)
  }

  actions.length = 0
  renderToStaticMarkup(<IntoIssues {...rest} notes={[]} now={shown(1, 1)} check={() => undefined} pickedIssue={null} issueHref={String} getPicture={vi.fn()} onDraw={vi.fn()} onMake={sent} onAdd={sent} />)
  press(/^Create 1 issue/)
  await vi.waitFor(() => { expect(sent).toHaveBeenCalledTimes(2) })
  expect(sent.mock.lastCall?.[0]).toMatchObject({ note: null, design: { thing: 1, version: 1 } })
})

test('a line that an agent wrote says so', () => {
  expect(linesFor(notes, [], 1).map(({ line }) => line)).toEqual(['Save both together.', 'Bigger letters. (from a note by agent-b)'])
})
