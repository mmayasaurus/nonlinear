import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { fields, ownRows } from '../../gallery/table-samples.ts'
import type { ShownIssues } from '../issues/another.ts'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { usualView } from '../issues/view.ts'
import { IssueTable, useWidths } from './table.tsx'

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

test('a person who listens hears the words of the footer hint, and only the keycaps are hidden', () => {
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
  const html = renderToStaticMarkup(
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
        setOpen={() => undefined}
        asking={null}
        setAsking={() => undefined}
        atRef={{ current: 'own 2' }}
        onFolded={() => undefined}
      />
    </ClaimQuestion>,
  )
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
