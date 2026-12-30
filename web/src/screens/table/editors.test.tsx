import { type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { fields, moreFields, ownRows, type OwnRow } from '../../gallery/table-samples.ts'
import { allColumns, type ShownColumn } from './columns.ts'
import { Editor, Typed, type LeaveTyped } from './editors.tsx'
import type { Make } from './saving.tsx'

const captured = vi.hoisted(() => ({
  onOpenChange: undefined as ((isOpen: boolean, byItself?: boolean) => void) | undefined,
  onTick: undefined as ((id: string, isOn: boolean) => void) | undefined,
  typeOnce: undefined as string | undefined,
  effects: [] as EffectCallback[],
  toasts: [] as { text: string; note?: string }[],
}))

vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { captured.effects.push(start) },
  useEffect: (start: EffectCallback) => { captured.effects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

vi.mock('../../parts/toast.tsx', () => ({
  toast: (words: { text: string; note?: string }) => {
    captured.toasts.push(words)
    return () => undefined
  },
}))

vi.mock('../../parts/field.tsx', () => ({
  Field: ({ value, onChange }: { value: string; onChange: (now: string) => void }) => {
    if (captured.typeOnce !== undefined) {
      const next = captured.typeOnce
      captured.typeOnce = undefined
      onChange(next)
    }
    return <input value={value} readOnly />
  },
}))

vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ children, onOpenChange }: { children: ReactNode; onOpenChange?: (isOpen: boolean, byItself?: boolean) => void }) => {
    captured.onOpenChange = onOpenChange
    return <div data-menu>{children}</div>
  },
  MenuSection: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  MenuItem: ({ children }: { children: ReactNode }) => <div data-item>{children}</div>,
  MenuRule: () => <hr />,
}))

vi.mock('../issues/choices.tsx', async (original) => {
  const real = await original<typeof import('../issues/choices.tsx')>()
  return {
    ...real,
    TickSections: ({ onChange }: { onChange: (id: string, isOn: boolean) => void }) => {
      captured.onTick = onChange
      return <div data-ticks />
    },
  }
})

afterEach(() => {
  captured.onOpenChange = undefined
  captured.onTick = undefined
  captured.typeOnce = undefined
  captured.effects.length = 0
  captured.toasts.length = 0
})

const allFields = [...fields, ...moreFields]
const column = (id: string): ShownColumn => {
  const its = allColumns(allFields).find((one) => one.id === id)
  if (!its) throw new Error(`There is no column ${id}.`)
  return { ...its, chosen: undefined }
}
const row = (id: string): OwnRow => {
  const its = ownRows.find((one) => one.id === id)
  if (!its) throw new Error(`There is no row ${id}.`)
  return its
}

test('None is offered when at least one chosen issue has a choice to clear, and hidden when all are empty', () => {
  const has = row('TST-14') // own 1 = 10 ("A lot")
  const empty = row('TST-15') // own 1 = null
  const alsoEmpty: OwnRow = { ...row('TST-34'), fields: {} }
  const draw = (rows: readonly OwnRow[]) =>
    renderToStaticMarkup(
      <Editor
        row={rows[0] ?? has}
        rows={rows}
        all={ownRows}
        column={column('own 1')}
        known={known}
        today="2026-12-26"
        off={undefined}
        find={() => null}
        returnTo={() => null}
        onSave={() => 'sent'}
        onClose={() => undefined}
      />,
    )
  expect(draw([has])).toContain('None')
  expect(draw([has, empty])).toContain('None')
  expect(draw([empty, has])).toContain('None')
  expect(draw([empty, alsoEmpty])).not.toContain('None')
})

test('a multi-choice menu that closes by itself saves nothing that was ticked', () => {
  const onSave = vi.fn(() => 'sent' as const)
  const onClose = vi.fn()
  const draw = () =>
    renderToStaticMarkup(
      <Editor
        row={row('TST-14')}
        rows={[row('TST-14')]}
        all={ownRows}
        column={column('own 7')}
        known={known}
        today="2026-12-26"
        off={undefined}
        find={() => null}
        returnTo={() => null}
        onSave={onSave}
        onClose={onClose}
      />,
    )
  draw()
  captured.onTick?.('70', true)
  captured.onOpenChange?.(false, true)
  expect(onSave).not.toHaveBeenCalled()
  expect(onClose).toHaveBeenCalledWith(undefined)

  // Closing by the user (not by itself) still saves what was ticked.
  onSave.mockClear()
  onClose.mockClear()
  draw()
  captured.onTick?.('70', true)
  captured.onOpenChange?.(false, false)
  expect(onSave).toHaveBeenCalledOnce()
})

test('leaving a typed cell synchronously before switching saves it and reports no lost words on unmount', () => {
  const hours = column('own 2')
  if (!hours.change || hours.change.as !== 'number') throw new Error('There is no Hours saved column.')
  const hoursChange = hours.change
  const its = row('TST-14')
  const drafts = { of: () => ({ text: '99', from: '6' }), write: vi.fn(), putAway: vi.fn() }

  const mount = (result: 'sent' | 'asked') => {
    captured.effects.length = 0
    captured.toasts.length = 0
    captured.typeOnce = '99'
    const saved: unknown[] = []
    const onSave = vi.fn((make: Make) => {
      saved.push(make([its]))
      return result
    })
    const onClose = vi.fn()
    let leave: LeaveTyped | null = null
    renderToStaticMarkup(
      <Typed
        row={its}
        rows={[its]}
        column={hours}
        change={hoursChange}
        drafts={drafts}
        off={undefined}
        onSave={onSave}
        onClose={onClose}
        onLeaving={(fn) => { if (fn) leave = fn }}
      />,
    )
    const cleanups = captured.effects.map((start) => start()).filter((end) => typeof end === 'function')
    return { saved, onSave, onClose, leave: leave as LeaveTyped | null, cleanups }
  }

  // Normal save: commits synchronously, reports no lost words on unmount, and ignores a later blur.
  const first = mount('sent')
  expect(first.leave).not.toBeNull()
  expect(first.leave?.()).toBe('done')
  for (const end of first.cleanups) end()
  first.leave?.()
  expect(first.onSave).toHaveBeenCalledOnce()
  expect(first.saved).toEqual([[{ what: { issue: 'TST-14' }, changes: [{ field: 'own', from: { 2: 6 }, to: { 2: 99 } }] }]])
  expect(first.onClose).toHaveBeenCalledOnce()
  expect(captured.toasts).toEqual([])

  // When saving opens a question, leaving reports 'asked' so the next cell doesn't open over it.
  const asked = mount('asked')
  expect(asked.leave?.()).toBe('asked')
  for (const end of asked.cleanups) end()
  expect(captured.toasts).toEqual([])
})
