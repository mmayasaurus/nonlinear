import { useState, type EffectCallback, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { fields, ownRows } from '../../gallery/table-samples.ts'
import type { ShownIssues } from '../issues/another.ts'
import { ClaimQuestion, type ChangeAsked } from '../issues/claim-question.tsx'
import { usualView } from '../issues/view.ts'
import { IssueTable, useWidths } from './table.tsx'

const setOpen = vi.fn()
const setAsking = vi.fn()
const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback, deps?: readonly unknown[]) => {
    if (deps?.includes(setOpen) || deps?.includes(setAsking)) effects.push(start)
  },
}))

test('only the column whose edge was dragged is saved, even when the title width shifts during the drag', () => {
  const onWidth = vi.fn()
  let widthsApi: ReturnType<typeof useWidths> | undefined
  function Harness() {
    widthsApi = useWidths({ onWidth })
    return null
  }
  renderToStaticMarkup(<Harness />)
  expect(widthsApi).toBeDefined()

  // Dragging `due` while `title`'s width also shifts saves only `due`.
  widthsApi?.onResizing('due')
  widthsApi?.resizing.onResizeStart(new Map([['id', 70], ['title', 330], ['due', 80]]))
  widthsApi?.resizing.onResizeEnd(new Map([['id', 70], ['title', 290], ['due', 120]]))
  expect(onWidth).toHaveBeenCalledTimes(1)
  expect(onWidth).toHaveBeenCalledWith('due', 120)

  // If the dragged column ends at the same width, nothing is saved even if `title` shifted.
  onWidth.mockClear()
  widthsApi?.onResizing('due')
  widthsApi?.resizing.onResizeStart(new Map([['id', 70], ['title', 330], ['due', 80]]))
  widthsApi?.resizing.onResizeEnd(new Map([['id', 70], ['title', 290], ['due', 80]]))
  expect(onWidth).not.toHaveBeenCalled()

  // Dragging `title`'s own edge saves `title`.
  widthsApi?.onResizing('title')
  widthsApi?.resizing.onResizeStart(new Map([['id', 70], ['title', 330], ['due', 80]]))
  widthsApi?.resizing.onResizeEnd(new Map([['id', 70], ['title', 410], ['due', 80]]))
  expect(onWidth).toHaveBeenCalledTimes(1)
  expect(onWidth).toHaveBeenCalledWith('title', 410)
})

function drawTable() {
  effects.length = 0
  const rows = ownRows.slice(0, 2)
  const its: ShownIssues = {
    label: 'Test',
    rows,
    groups: [{ id: 'all', of: { by: 'nothing' }, rows }],
    chosen: new Set(),
    onChoose: () => undefined,
    onOpen: () => undefined,
    onEdit: () => undefined,
    known,
    today: '2026-12-26',
    show: [],
    returnTo: () => null,
    isNarrow: false,
  }
  return renderToStaticMarkup(
    <ClaimQuestion rows={rows} shown={rows} known={known} returnTo={() => null} onEdit={() => undefined}>
      <IssueTable
        its={its}
        props={{
          view: usualView,
          onView: () => undefined,
          table: {},
          onTable: () => undefined,
          folded: [],
          onFolded: () => undefined,
          fields,
        }}
        open={{ id: rows[0]?.id ?? 'TST-21', column: 'own 2', held: null }}
        setOpen={setOpen}
        asking={null}
        setAsking={setAsking}
        atRef={{ current: 'own 2' }}
        onFolded={() => undefined}
      />
    </ClaimQuestion>,
  )
}

test('leaving the table releases the open cell and the row held for a question', () => {
  drawTable()
  const cleanups = effects.map((start) => start())
  expect(setOpen).not.toHaveBeenCalled()
  for (const end of cleanups) end?.()
  expect(setOpen).toHaveBeenCalledWith(null)
  expect(setAsking).toHaveBeenCalledWith(null)
})

test('a person who listens hears the words of the footer hint, and only the keycaps are hidden', () => {
  const html = drawTable()
  const foot = html.match(/<p class="table-foot">([\s\S]*?)<\/p>/)?.[1] ?? ''
  expect(foot).not.toBe('')
  // The hint spans themselves are not hidden; only the `.keys` keycaps inside them are.
  expect(foot).not.toContain('<span aria-hidden="true">')
  expect(foot.match(/class="keys" aria-hidden="true"/g)).toHaveLength(3)
  // Removing aria-hidden elements leaves the spoken hint words intact.
  const spoken = foot
    .replace(/<span class="keys" aria-hidden="true">[\s\S]*?<\/span>/g, '')
    .replace(/<[^>]+>/g, '')
  expect(spoken).toContain('Enter saves and goes down')
  expect(spoken).toContain('Tab saves and goes right')
  expect(spoken).toContain('Escape leaves it as it was')
})

test('closing the old claim question after its row goes leaves the new question open', () => {
  const all = ownRows.filter(({ id }) => id === 'TST-14' || id === 'TST-33')
  let old: ((yes: boolean) => void) | undefined
  function Harness() {
    const [step, setStep] = useState(0)
    const rows = step < 2 ? all : all.filter(({ id }) => id !== 'TST-33')
    type Question = ReactElement<{ count: number; onAnswer: (yes: boolean) => void }>
    const provider = ClaimQuestion({
      rows, shown: rows, known, returnTo: () => null, onEdit: vi.fn(), children: null,
    }) as ReactElement<{ value: ChangeAsked; children: [null, Question | null] }>
    const question = provider.props.children[1]
    if (step === 0) {
      provider.props.value(all.map(({ id }) => ({ what: { issue: id }, changes: [{ field: 'status', from: 4, to: 7 }] })), { current: null })
    } else if (step === 1 && question) {
      expect(question.props.count).toBe(2)
      old = question.props.onAnswer
    } else if (step === 3) {
      expect(question?.props.count).toBe(1)
      // The popup notices that its cell disappeared after the new question opened.
      if (!old) throw new Error('The first question never opened.')
      old(false)
    } else if (step === 4) {
      expect(question?.props.count).toBe(1)
      return null
    }
    setStep(step + 1)
    return null
  }
  renderToStaticMarkup(<Harness />)
})
