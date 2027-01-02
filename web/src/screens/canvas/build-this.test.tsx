import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { IssueDesign } from '../../wire/IssueDesign.ts'
import { CanvasesOfIssue } from './all.tsx'
import { BuildThis, linesFor } from './build-this.tsx'
import { CHANGED, IntoIssues, type Wanted } from './into-issues.tsx'
import { lostPlace, stopDraft } from './lost.ts'
import { asPicked, sinceSaid } from './picked.ts'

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

const shown = (thing: number, version: number, change = 4): CanvasPick => ({ thing, name: 'B', why: '', kept: { change, version, size: [390, 844], dark: false } })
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
  const build = (now: CanvasPick | null, since?: string) => {
    actions.length = 0
    return renderToStaticMarkup(<BuildThis {...rest} design={shown(1, 1)} now={now} since={since} changes={[]} check={undefined} onDraw={vi.fn()} keep={vi.fn()} onMake={sent} onAdd={sent} onSeparate={vi.fn()} />)
  }
  build(shown(1, 1))
  press(/^Add to existing issue TST-4/)
  await vi.waitFor(() => { expect(sent).toHaveBeenCalledTimes(1) })
  // The notes that were ticked go along with the words that were made of them.
  expect(sent.mock.lastCall?.[0]).toMatchObject({ design: { thing: 1, kept: shown(1, 1).kept }, build: { notes: [{ note: 1, line: 'Save both together.' }] } })
  // The screen has a newer version by now. That is said, and the pick still goes out.
  const since = sinceSaid({ picked: shown(1, 1), picked_now: { changed: true, gone: false, version: 2 } })
  expect(since).toBe('Changed since you picked it. The canvas now shows version 2. The issue gets version 1.')
  expect(build(shown(1, 1, 9), since)).toContain(since)
  expect(actions.some(({ off }) => off === CHANGED)).toBe(false)
  // Another design, another version, or none anymore.
  for (const now of [shown(2, 1), shown(1, 2), null]) {
    expect(build(now)).toContain(CHANGED)
    expect(actions.filter(({ off }) => off === CHANGED)).toHaveLength(2)
  }

  actions.length = 0
  renderToStaticMarkup(<IntoIssues {...rest} notes={[]} now={shown(1, 1)} since={undefined} check={() => undefined} pickedIssue={null} issueHref={String} getPicture={vi.fn()} onDraw={vi.fn()} onMake={sent} onAdd={sent} />)
  press(/^Create 1 issue/)
  await vi.waitFor(() => { expect(sent).toHaveBeenCalledTimes(2) })
  expect(sent.mock.lastCall?.[0]).toMatchObject({ note: null, design: { thing: 1, kept: shown(1, 1).kept } })
})

test('an issue that was found for another title can’t be taken', () => {
  for (const isFor of [true, false]) {
    actions.length = 0
    const choices = { ...rest.choices, useAlike: () => ({ found: [{ id: 'TST-4', title: 'Settings' }], isFor }) }
    renderToStaticMarkup(<BuildThis {...rest} choices={choices} design={shown(1, 1)} now={shown(1, 1)} since={undefined} changes={[]} check={undefined} onDraw={vi.fn()} keep={vi.fn()} onMake={vi.fn()} onAdd={vi.fn()} onSeparate={vi.fn()} />)
    renderToStaticMarkup(<IntoIssues {...rest} choices={choices} notes={[]} now={shown(1, 1)} since={undefined} check={() => undefined} pickedIssue={null} issueHref={String} getPicture={vi.fn()} onDraw={vi.fn()} onMake={vi.fn()} onAdd={vi.fn()} />)
    const why = isFor ? undefined : 'Checking for similar issues…'
    expect(actions.filter(({ children }) => children === 'Add to existing issue').map(({ off }) => off)).toEqual([why, why])
  }
})

test('the canvas of an issue says what the issue was made of, also once nothing is picked', () => {
  const canvas: CanvasRow = { id: 7, of: { issue: 'TST-1' }, title: 'Settings', change: 9, at: 1, who: [], things: 2, picked: null, picked_issue: null, project: null, links: [] }
  const show = (of: Partial<CanvasRow>) => {
    actions.length = 0
    return renderToStaticMarkup(
      <CanvasesOfIssue issue="TST-1" canvases={[{ ...canvas, ...of }]} built={[{ sha: 'a', name: 'built.png', line: 'It works.' }]} openNotes={new Map()} href={String} people={{ owner: 'You', crew: [] }}
        useThings={() => []} getPicture={vi.fn()} getScreen={vi.fn()} look={null} onAdd={vi.fn()} off={undefined} />,
    ).replace(/<[^>]+>/g, '')
  }
  const compares = () => actions.some(({ children }) => children === 'Compare')
  const linked: IssueDesign = { thing: 1, name: 'B', version: null, now: 3, gone: false, notes: 0 }
  const design: IssueDesign = { ...linked, version: 2, kept: { change: 4, version: 2, size: [390, 844], dark: false } }
  expect(show({ designs: [design] })).toContain('Based on B, version 2.The canvas now shows version 3.')
  expect(compares()).toBe(true)
  // Both are said: what it was made of, and what is picked by now.
  const both = show({ designs: [design], picked: shown(4, 1) })
  expect(both).toContain('Based on B, version 2.')
  expect(both).toContain('You picked B.')
  // One that is only linked made nothing.
  expect(show({ designs: [linked] })).not.toContain('Based on')
  expect(compares()).toBe(false)
})

test('many notes show their first few, and whatever is chosen', () => {
  actions.length = 0
  const many = [...Array.from({ length: 8 }, (_, i) => note(i + 1, `Idea ${String(i + 1)}.`, 'agent-b')), note(9, 'Save both together.', 'owner')]
  const all = renderToStaticMarkup(<BuildThis {...rest} notes={many} design={shown(1, 1)} now={shown(1, 1)} since={undefined} changes={[]} check={undefined} onDraw={vi.fn()} keep={vi.fn()} onMake={vi.fn()} onAdd={vi.fn()} onSeparate={vi.fn()} />)
  expect(many.filter(({ body }) => all.includes(body)).map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 9])
  expect(actions.some(({ children }) => children === 'Show 3 more')).toBe(true)
})

const on = (n: number, width: number, more: Partial<CanvasThing> = {}): CanvasThing => ({ id: String(n), n, name: `Thing ${String(n)}`, body: { type: 'frame', width, height: 10 }, whole: true, by: 'agent-a', change: 1, gone: false, ...more })

test('only the picked screen gets the size that was picked, and a drawing stays as it was', () => {
  const widths = (version?: number) => asPicked([on(1, 300), on(2, 50)], 1, { change: 1, ...(version !== undefined && { version }), size: [390, 844], dark: true })
    .map(({ body }) => (body as { width: number }).width)
  expect(widths(2)).toEqual([390, 50])
  expect(widths()).toEqual([300, 50])
})

test('words whose place has gone say where they were written', () => {
  const waits = (of: object) => on(1, 300, { screen: { html: null, version: 0, by: null, waits_for: 'agent-a', request: 12, ...of } })
  const canvas = { picked: shown(1, 2), picked_issue: null }
  const said = (name: string, things: CanvasThing[], of = {}) => lostPlace(name, 'Two are enough. ', { things, canvas, isOpen: false, ...of })
  const reason = stopDraft(1, 12)
  const gone = 'as the reason to stop waiting for “Thing 1”'
  expect(said(reason, [waits({})])).toBeNull()
  // The screen came, somebody else was asked, or all of it was removed.
  expect(said(reason, [waits({ html: 3, version: 1, waits_for: null })])).toBe(gone)
  expect(said(reason, [waits({ request: 13 })])).toBe(gone)
  expect(said(reason, [])).toBe('as the reason to stop waiting for a screen')
  // They were the reason, and the answer is on its way. Another window’s reason is another one.
  expect(said(reason, [waits({ waits_for: null, ended: { who: 'agent-a', by: 'owner', why: 'Two are enough.' } })])).toBeNull()
  expect(said(reason, [waits({ waits_for: null, ended: { who: 'agent-a', by: 'owner', why: 'No.' } })])).toBe(gone)
  // A title goes with the picked design, and a description with its version.
  expect(['build title 1', 'issue pick 1', 'build text 1 2', 'note'].map((name) => said(name, []))).toEqual([null, null, null, null])
  expect(said('build text 1 1', [])).toBe('in the description of an issue for a picked design')
  expect(said('build title 1', [], { canvas: { ...canvas, picked_issue: 'TST-9' } })).toBe('in the title of an issue for a picked design')
  expect(said('build title 1', [], { canvas: { ...canvas, picked_issue: 'TST-9' }, isOpen: true })).toBeNull()
})

test('a line that an agent wrote says so', () => {
  expect(linesFor(notes, [], 1).map(({ line }) => line)).toEqual(['Save both together.', 'Bigger letters. (from a note by agent-b)'])
})
