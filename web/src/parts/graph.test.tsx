import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { Graph } from './graph.tsx'

const base = {
  label: 'Issues, week by week',
  today: '2026-12-16',
  days: ['2025-11-01', '2026-12-15', '2026-12-16'],
  lines: [{ id: 'all', name: 'in all', high: [10, 20, 22], says: 22 }],
  table: [{ id: 'all', name: 'in all', at: [10, 20, 22] }],
  height: 160,
  onPick: () => undefined,
}

test('the graph reuses its date formatters instead of making new ones while drawing', () => {
  // First draw warms any formatters used by ago.tsx; none may be made by Graph itself.
  renderToStaticMarkup(<Graph {...base} asTable={false} />)
  const made = vi.spyOn(Intl, 'DateTimeFormat')
  try {
    const graph = renderToStaticMarkup(<Graph {...base} asTable={false} />)
    const table = renderToStaticMarkup(<Graph {...base} asTable />)
    expect(graph).toContain('Nov 2025')
    expect(table).toContain('Nov 1, 2025')
    expect(made).not.toHaveBeenCalled()
  } finally {
    made.mockRestore()
  }
})

test('the graph lets go of the pointed day on pointercancel too', () => {
  type Node = ReactElement<{ role?: string; onPointerCancel?: () => void; children?: unknown }>
  const findSlider = (node: unknown): Node | undefined => {
    if (!node || typeof node !== 'object') return undefined
    if (Array.isArray(node)) {
      for (const one of node) {
        const found = findSlider(one)
        if (found) return found
      }
      return undefined
    }
    const el = node as Partial<Node>
    if (el.props?.role === 'slider') return el as Node
    return findSlider(el.props?.children)
  }
  let slider: Node | undefined
  function Probe() {
    slider = findSlider(Graph({ ...base, asTable: false }))
    return null
  }
  renderToStaticMarkup(<Probe />)
  expect(slider?.props.onPointerCancel).toBeTypeOf('function')
})
