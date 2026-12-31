import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { Graph } from './graph.tsx'

let second = false
vi.mock('./press.ts', async (original) => ({
  ...await original<typeof import('./press.ts')>(),
  isSecondOne: () => second,
}))

beforeEach(() => {
  second = false
})

const base = {
  label: 'Issues, week by week',
  today: '2026-12-16',
  days: ['2025-11-01', '2026-12-15', '2026-12-16'],
  lines: [{ id: 'all', name: 'in all', high: [10, 20, 22], says: 22 }],
  table: [{ id: 'all', name: 'in all', at: [10, 20, 22] }],
  height: 160,
  onPick: () => undefined,
}

type Slider = ReactElement<{
  role?: string
  onPointerCancel?: () => void
  onClick?: (event: {
    currentTarget: { getBoundingClientRect: () => DOMRect }
    clientX: number
    clientY: number
    detail: number
  }) => void
  onKeyDown?: (event: {
    key: string
    repeat: boolean
    metaKey: boolean
    ctrlKey: boolean
    altKey: boolean
    preventDefault: () => void
  }) => void
  children?: unknown
}>

const findSlider = (node: unknown): Slider | undefined => {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const one of node) {
      const found = findSlider(one)
      if (found) return found
    }
    return undefined
  }
  const el = node as Partial<Slider>
  if (el.props?.role === 'slider') return el as Slider
  return findSlider(el.props?.children)
}

const sliderOf = (props: Partial<Parameters<typeof Graph>[0]> = {}): Slider => {
  let slider: Slider | undefined
  function Probe() {
    slider = findSlider(Graph({ ...base, asTable: false, ...props }))
    return null
  }
  renderToStaticMarkup(<Probe />)
  expect(slider).toBeDefined()
  return slider as Slider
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
  expect(sliderOf().props.onPointerCancel).toBeTypeOf('function')
})

test('the second half of a double tap or click on the graph does nothing, while single taps, VoiceOver and Enter still open issues', () => {
  const onPick = vi.fn()
  const slider = sliderOf({ onPick })
  const box = { left: 0, top: 0, width: 100, height: 160 } as DOMRect
  const click = (detail: number) => {
    slider.props.onClick?.({ currentTarget: { getBoundingClientRect: () => box }, clientX: 100, clientY: 80, detail })
  }

  // First touch tap (detail === 1, not a second half).
  click(1)
  expect(onPick).toHaveBeenCalledTimes(1)
  expect(onPick).toHaveBeenLastCalledWith('2026-12-16', 'all')

  // Second touch tap (detail === 1, press.ts marks it as the second half).
  second = true
  click(1)
  expect(onPick).toHaveBeenCalledTimes(1)

  // VoiceOver press (detail === 0) still works even right after a double tap.
  click(0)
  expect(onPick).toHaveBeenCalledTimes(2)
  expect(onPick).toHaveBeenLastCalledWith('2026-12-16', 'all')

  // Keyboard Enter still works even right after a double tap.
  const preventDefault = vi.fn()
  slider.props.onKeyDown?.({ key: 'Enter', repeat: false, metaKey: false, ctrlKey: false, altKey: false, preventDefault })
  expect(onPick).toHaveBeenCalledTimes(3)
  expect(preventDefault).toHaveBeenCalledOnce()

  // The second half of a double click with the mouse does nothing either.
  click(2)
  expect(onPick).toHaveBeenCalledTimes(3)

  // A quick click that the browser counts as a second one, but that began on something else, opens.
  second = false
  click(2)
  expect(onPick).toHaveBeenCalledTimes(4)

  // While off, neither pointer nor VoiceOver opens anything.
  const offPick = vi.fn()
  const offSlider = sliderOf({ onPick: offPick, off: 'Unavailable while Nonlinear isn’t responding' })
  offSlider.props.onClick?.({ currentTarget: { getBoundingClientRect: () => box }, clientX: 99, clientY: 80, detail: 1 })
  offSlider.props.onClick?.({ currentTarget: { getBoundingClientRect: () => box }, clientX: 99, clientY: 80, detail: 0 })
  expect(offPick).not.toHaveBeenCalled()
})
