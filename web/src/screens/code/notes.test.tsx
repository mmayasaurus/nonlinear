import { FakeNode, mountOrUpdate, stage, type Fiber } from '../../../scripts/chat-render.ts'
import type { ReactElement, ReactNode } from 'react'
import { expect, test, vi } from 'vitest'
import { Changes, type Marked, type NotesHere } from './changes.tsx'
import { Boxes } from './note-box.tsx'

// Marking lines, and where a note stands among them. The browser test does it with a real page.

const wide = vi.hoisted(() => ({ is: false }))
vi.mock('../appearance/wear.ts', () => ({ useMedia: () => wide.is }))
vi.mock('./note-box.tsx', async (original) => ({ ...await original<typeof import('./note-box.tsx')>(), NoteBox: ({ children }: { children: ReactNode }) => children }))
vi.mock('../../parts/while-here.tsx', () => ({ WhileHere: ({ children }: { children: ReactNode }) => children }))
vi.mock('../../icons/icon.tsx', () => ({ Icon: () => null }))
const box = vi.hoisted((): { current: unknown } => ({ current: null }))
vi.mock('./stays.ts', () => ({ useStays: () => ({ ref: box, onScroll: () => undefined }) }))
interface Pressed { children: string; onPress: () => void; isDisabled?: boolean }
const buttons = new Map<string, Pressed>()
vi.mock('../../parts/button.tsx', () => ({
  Button: (props: Pressed) => {
    buttons.set(props.children, props)
    return <i />
  },
}))
vi.mock('../../parts/segments.tsx', () => ({ Segments: () => null }))
vi.stubGlobal('window', { addEventListener: () => undefined, removeEventListener: () => undefined, getSelection: () => null })
vi.stubGlobal('requestAnimationFrame', () => 0)

const Tag = ({ name }: { name: string }) => <p className={name} />
const all = (node: FakeNode): FakeNode[] => [node, ...node.children.flatMap(all)]

test('marked lines become a note, and a note stands under its lines however far down', () => {
  const lines = Array.from({ length: 1000 }, (_, i) => `line ${String(i + 1)}\n`)
  const changed = lines.with(499, 'changed\n')
  let marked: Marked | undefined
  const root = new FakeNode('body')
  root.isConnected = true
  let fiber: Fiber | undefined
  let page: ReactElement
  stage.rerender = () => {
    buttons.clear()
    const layouts: (() => void)[] = []
    const effects: (() => void)[] = []
    fiber = mountOrUpdate(page, fiber, root, layouts, effects)
    for (const run of layouts) run()
    box.current = { querySelector: () => null, focus: () => undefined }
    for (const run of effects) run()
  }
  const draw = (now: string, more: Partial<NotesHere> = {}, before = lines.join(''), kind: 'text' | 'other' = 'text') => {
    page = (
      <Changes path="a.rs" summary={null} writer={undefined} comparedWith="" head={(more) => more} side={wide.is ? 'two' : 'one'} onSide={() => undefined} stay={() => undefined}
        file={{ kind, before, now, cut: false, notes: [] }}
        notes={{ places: [], sign: (n) => <Tag name={`sign-${String(n)}`} />, open: null, lost: null, writing: null, act: 'Add note', boxes: new Boxes(), onMark: (spot) => { marked = spot }, off: undefined, ...more }} />
    )
    stage.rerender?.()
  }
  const cells = () => all(root).filter((node) => node.className === 'code-cell')
  const press = (before: string | undefined, after: string | undefined, shiftKey = false) => {
    const cell = cells().find(({ attrs }) => attrs['data-before'] === before && attrs['data-after'] === after)
    const gutter = cell && all(cell).find((node) => node.className === 'code-gutter')
    expect(gutter, `${String(before)}/${String(after)}`).toBeDefined()
    gutter?.onPointerDown?.({ button: 0, preventDefault: () => undefined, shiftKey })
  }
  const reading = () => all(root).find((node) => node.className === 'code-reading') ?? root
  const key = (name: string, shiftKey = false) => {
    reading().onKeyDown?.({ key: name, shiftKey, preventDefault: () => undefined, target: 1, currentTarget: 1 } as never)
  }
  const order = () => all(reading()).flatMap(({ className, attrs }) =>
    className === 'code-cell' ? [attrs['data-after'] ?? 'gone'] : /^(?:sign|thread|form)/.test(className) ? [className] : [])

  draw(changed.join(''))
  press(undefined, '500')
  press('502', '502', true)
  key('n')
  expect(marked).toEqual({
    side: 'now', from: 500, to: 502,
    quote: { lines: 'changed\nline 501\nline 502', above: 'line 497\nline 498\nline 499', below: 'line 503\nline 504\nline 505' },
  })
  press('500', undefined)
  key('n')
  expect(marked).toMatchObject({ side: 'before', from: 500, to: 500, quote: { lines: 'line 500' } })
  // The keys alone do it too.
  key('ArrowDown')
  key('ArrowDown')
  key('ArrowDown', true)
  buttons.get('Add note')?.onPress()
  expect(marked).toMatchObject({ side: 'now', from: 501, to: 502 })

  // A save between marking lines and pressing N mustn't put the note on different lines.
  press(undefined, '500')
  marked = undefined
  draw('new\n' + changed.join(''))
  key('n')
  expect(marked).toBeUndefined()

  // In a part that is folded otherwise.
  draw(changed.join(''), { places: [{ note: 4, side: 'now', from: 900, to: 901, found: 'sure' }], open: { note: 4, thread: <Tag name="thread" /> } })
  expect(order().slice(-4)).toEqual(['900', 'sign-4', '901', 'thread'])
  buttons.get('Show lines')?.onPress()
  expect(order()).toContain('1000')
  buttons.get('Collapse unchanged lines')?.onPress()
  expect(order().slice(-4)).toEqual(['900', 'sign-4', '901', 'thread'])
  // Lines come above while somebody writes, and then the marked ones go. What is written stays.
  const spot: Marked = { side: 'now', from: 500, to: 500, quote: { lines: 'changed', above: '', below: '' } }
  const writing = { spot, form: <Tag name="form" /> }
  draw(['new\n', 'new\n', ...changed].join(''), { writing })
  expect(order()[order().indexOf('form') - 1]).toBe('502')
  draw(`${lines.join('')}x\n`, { writing })
  expect(order()).toContain('form')
  draw('', { writing }, '', 'other')
  expect(order()).toContain('form')
  // Below what is drawn of a long file at first.
  draw(lines.join(''), { places: [{ note: 7, side: 'now', from: 950, to: 950, found: 'guess' }], open: { note: 7, thread: <Tag name="thread" /> } }, '')
  expect(order().slice(-3)).toEqual(['950', 'sign-7', 'thread'])

  press(undefined, '1')
  press(undefined, '201', true)
  marked = undefined
  key('n')
  expect(buttons.get('Add note')?.isDisabled).toBe(true)
  expect(marked).toBeUndefined()

  // Side by side the old lines are marked at the left, also those that are the same on both sides.
  wide.is = true
  draw(changed.join(''))
  press('501', '501')
  press('500', undefined, true)
  key('n')
  expect(marked).toMatchObject({ side: 'before', from: 500, to: 501, quote: { lines: 'line 500\nline 501' } })
})
