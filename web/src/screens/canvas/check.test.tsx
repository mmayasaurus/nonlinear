import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { Shown } from './screens.tsx'
import { CheckPanel } from './check.tsx'
import type { Report } from './findings.ts'

// Exercise the handlers too, independently of React Aria suppressing a disabled press.
interface Action { children: string; label?: string; off?: string; onPress: () => void }
const actions: Action[] = []
vi.mock('../../parts/button.tsx', async (original) => ({
  ...await original<typeof import('../../parts/button.tsx')>(),
  Button(props: Action) {
    if (typeof props.children === 'string') actions.push(props)
    return null
  },
}))

test('repeated Check actions identify the finding and cannot change a read-only canvas', () => {
  const part = { name: 'next', text: 'Next', role: 'button', path: '0', id: null, hidden: false, at: { x: 2, y: 4, w: 50, h: 25 } }
  const element = { getAttribute: () => part.name, style: { getPropertyPriority: () => '' } }
  const doc = { body: { children: [element] }, querySelectorAll: () => [element], defaultView: { getComputedStyle: () => ({ getPropertyValue: () => '16px' }) } }
  const screen = { doc, parts: new Map([['0', part]]), originals: new Map([[part, part]]), view: { version: 1 } } as unknown as Shown
  const thing = { name: 'Form', screen: { version: 1 } } as CanvasThing
  const report: Report = { key: '', draft: null, layouts: [], agentVersion: 1, unknown: false,
    rows: ['390', '768'].map((id) => ({ id, part, missing: undefined, widths: [Number(id)], stamps: [id],
      what: { look: { property: 'font-size', actual: '14px', expected: '16px', name: 'body' } } })) }
  const off = 'This is a backup. Nothing can be changed in it.'
  const change = vi.fn()
  actions.length = 0
  renderToStaticMarkup(<CheckPanel {...{ screen, thing, report, off }} editingOff={off} status={undefined}
    onUse={change} onAsk={change} onDismiss={change} onPick={vi.fn()} onAgain={vi.fn()} />)
  expect(actions).toHaveLength(7)
  for (const action of actions) {
    expect(action.off).toBe(off)
    action.onPress()
  }
  expect.soft(change).not.toHaveBeenCalled()
  const repeated = actions.slice(0, 6)
  expect(new Set(repeated.map((action) => action.label)).size).toBe(6)
  for (const { label, children } of repeated) {
    expect(label).toContain(children)
    expect(label).toContain('Next')
  }
})
