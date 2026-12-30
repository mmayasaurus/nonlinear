import type { EffectCallback, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { HistoryProps } from './history.tsx'
import { AllHistory } from './live.tsx'
import type { Part } from './reader.ts'

// What the page of the history asks the store for, without a window. Effects start by hand.

const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
interface Rows { window: { rows: { these: string[] } } }
let lines: HistoryLine[] = []
let here = new Set<string>()
let asked: string[][] = []
const nothing = { answer: undefined, problem: undefined, isGone: false, data: 0 }
const store = {
  subscribe: () => () => undefined,
  unsaved: () => [],
  row: (id: string) => (here.has(id) ? { id, title: `Here ${id}` } : undefined),
  watch: (op: Part | Rows) => {
    if ('rows' in op.window) asked.push(op.window.rows.these)
    return () => undefined
  },
  answered: ({ window }: Part | Rows) => {
    if ('rows' in window) return { ...nothing, answer: { rows: window.rows.these.map((id) => ({ id, title: `Old ${id}` })), gone: [], at: 1 } }
    const { before, limit } = window.history
    return { ...nothing, answer: lines.filter(({ event }) => event < (before ?? Infinity)).slice(0, limit) }
  },
}
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => store,
  useAnswer: (op: Rows) => {
    effects.push(() => { store.watch(op) })
    return store.answered(op)
  },
  useBasics: () => ({ crew: [], retired: [], teams: [], owner_name: null }),
  useNotNow: () => undefined,
  useWhichData: () => 0,
  usePref: () => [''],
  useUnsaved: () => [],
}))
vi.mock('../../parts/dialog.tsx', () => ({
  Dialog: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) => isOpen ? children : null,
}))
vi.mock('../shell/around.ts', () => ({ useIsBuilt: () => () => true, useKept: () => [lines.length, () => undefined] }))
vi.mock('../shell/router.tsx', () => ({ useChoice: () => ['everyone', () => undefined] }))
const undo = vi.fn()
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({ undo }) }))
let shown: HistoryProps | undefined
vi.mock('./history.tsx', () => ({ History: (props: HistoryProps) => { shown = props; return null } }))

const about = (issues: number): HistoryLine[] =>
  Array.from({ length: issues }, (_, i) => ({
    event: issues - i, step: issues - i, at: 1, by: 'owner', by_person: false, imported: false, issue: `TST-${String(i + 1)}`, what: 'issue.title', before: null, after: null,
    together: 0, can_undo: true, undone: false, undone_by: null, outside: false, why_not: null,
  }))
function draw() {
  asked = []
  renderToStaticMarkup(<AllHistory />)
  for (const start of effects.splice(0)) start()
}
beforeEach(() => {
  here = new Set()
  effects.length = 0
})

test('only a change with more text to read offers both texts', async () => {
  const { History } = await vi.importActual<typeof import('./history.tsx')>('./history.tsx')
  const preview = 'a'.repeat(299) + '…'
  lines = about(2).map((line, i) => ({ ...line, what: 'issue.description', before: preview, after: 'Short now.', more_text: i === 0 }))
  draw()
  const line = shown?.lines[0]
  if (!shown?.texts || !line) throw new Error('The history has no lines.')
  const page = renderToStaticMarkup(<History {...shown} />)
  expect(page.match(/>Show both texts</g)).toHaveLength(1)

  // A few megabytes, with a change inside one sentence. Only the first part goes on the page.
  const rest = ' A sentence.'.repeat(250_000) + ' Last of all.'
  const answer = { ...line, before: `One 🌑.${rest}`, after: `One 🌕.${rest}` }
  const both = renderToStaticMarkup(<History {...shown} texts={{ ...shown.texts, line, answer }} />)
  expect(both).toContain('<mark>🌑</mark>')
  expect(both).toContain('<mark>🌕</mark>')
  expect(both).not.toContain('Last of all.')
})

test('Undo goes by the data that the line came from, even if the store has moved on before the press', () => {
  lines = about(1)
  draw()
  const line = shown?.lines[0]
  if (!line || !shown) throw new Error('The history has no line.')
  shown.onUndo(line)
  expect(undo).toHaveBeenCalledWith(line.event, 0, expect.any(Function), shown.data)
})

test('of many old issues at most as many titles are asked for in one go as the server gives', () => {
  lines = about(2_300)
  draw()
  expect(Math.max(...asked.map(({ length }) => length))).toBeLessThanOrEqual(1_000)
  expect(new Set(asked.flat()).size).toBe(2_300)
  for (const id of ['TST-1', 'TST-2300']) expect(shown?.issueOf?.(id)?.title).toBe(`Old ${id}`)
})

test('nothing is asked for when the window has every issue already', () => {
  lines = about(5)
  here = new Set(lines.map(({ issue }) => issue ?? ''))
  draw()
  expect(asked).toEqual([])
  expect(shown?.issueOf?.('TST-3')?.title).toBe('Here TST-3')
})
