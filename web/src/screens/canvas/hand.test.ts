import { expect, test } from 'vitest'
import { previewPart } from './frames.ts'
import { preview } from './hand.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'

test('a hidden part keeps the display value and priority across a save', () => {
  const attrs = new Map([['data-name', 'row']])
  const style = {
    display: 'flex', priority: 'important',
    getPropertyPriority: () => style.priority,
    setProperty: (_: string, value: string, priority: string) => {
      style.display = value
      style.priority = priority
    },
  }
  const parsed = { cssText: '', display: 'flex', getPropertyPriority: () => 'important' }
  const row = {
    ownerDocument: { createElement: () => ({ style: parsed }) },
    style, getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => attrs.set(name, value),
    removeAttribute: (name: string) => attrs.delete(name),
  }
  const doc = { body: { children: [row] } } as unknown as Document
  const part = { name: 'row', path: '0', hidden: false } as ScreenPart
  const hide = (hidden: boolean) => { preview(doc, [{ name: 'row', path: '0', to: { hidden } }], [part]) }
  hide(true)
  expect.soft(attrs.get('data-hidden')).toBe('flex !important')
  attrs.set('data-hidden', 'flex !important')
  hide(false)
  expect(parsed.cssText).toBe('display:flex !important')
  expect([style.display, style.priority]).toEqual(['flex', 'important'])
})

test('an unnamed anchor follows its original node across a preview move', () => {
  const label = { path: '0', name: null } as ScreenPart
  const other = { path: '1', name: 'next' } as ScreenPart
  const moved = { ...other, path: '0' }
  const now = { ...label, path: '1' }
  const screen = {
    parts: new Map([['0', moved], ['1', now]]),
    originals: new Map([[now, label], [moved, other]]),
  }
  expect(previewPart(screen, '0', null)).toBe(now)
  screen.parts.delete('1')
  expect(previewPart(screen, '0', null)).toBeUndefined()
})
