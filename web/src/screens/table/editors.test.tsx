import { useState, type EffectCallback, type ReactElement, type ReactNode } from 'react'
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

/** One draw per letter. The row and the connection can change between letters. */
function typeIn(id: string, letters: string[], last = row('TST-14'), off?: string, draft?: { text: string; from: string }) {
  const col = column(id)
  const change = col.change
  const drafts = {
    of: () => draft,
    write: vi.fn((_issue: string, _column: string, text: string, from: string) => { draft = { text, from } }),
    putAway: vi.fn((_issue: string, _column: string, text: string) => {
      if (draft?.text === text) draft = undefined
    }),
  }
  const onSave = vi.fn(() => 'sent' as const)
  const onClose = vi.fn()
  let leave: LeaveTyped | undefined
  type Key = { key: string; preventDefault: () => void; stopPropagation: () => void }
  let press: ((event: Key) => void) | undefined
  function Harness() {
    captured.effects.length = 0
    const [step, setStep] = useState(0)
    const its = step === 0 ? row('TST-14') : last
    if (!change || change.as === 'one' || change.as === 'some') throw new Error('This needs a field to type in.')
    const editor = Typed({
      row: its, rows: [its], column: col, change, drafts, off: step === 0 ? undefined : off,
      onSave, onClose, onLeaving: (fn) => { if (fn) leave = fn },
    }) as ReactElement<{ children: ReactElement<{ onChange: (text: string) => void }>; onKeyDown: (event: Key) => void }>
    press = editor.props.onKeyDown
    const letter = letters[step]
    if (letter !== undefined) {
      editor.props.children.props.onChange(letter)
      setStep(step + 1)
    }
    return editor
  }
  const html = renderToStaticMarkup(<Harness />)
  const cleanups = captured.effects.map((start) => start()).filter((end) => typeof end === 'function')
  const unmount = () => { for (const end of cleanups) end() }
  const key = (key: string) => press?.({ key, preventDefault: vi.fn(), stopPropagation: vi.fn() })
  return { html, drafts, onSave, onClose, leave: () => leave?.(), key, unmount }
}

test('passing through the original text after another edit keeps the words and their starting point', () => {
  const changed = { ...row('TST-14'), fields: { 4: 'Another note' } }
  const cleared = typeIn('own 4', ['Mine', ''], changed)
  expect(cleared.html).toContain('value=""')
  const continued = typeIn('own 4', ['Mine', '', 'New words'], changed)
  continued.leave()
  expect(continued.onSave).toHaveBeenCalledWith(expect.any(Function), 'New words', expect.objectContaining({ seen: new Map([['TST-14', '']]) }))
})

test('typing back to the starting value leaves no draft', () => {
  const cell = typeIn('own 2', ['69', '6'])
  expect(cell.leave()).toBe('done')
  expect(cell.onSave).not.toHaveBeenCalled()
  expect(cell.drafts.of()).toBeUndefined()
})

test('typing back to the starting value leaves no draft even if the row disappears before blur', () => {
  const cell = typeIn('own 2', ['69', '6'])
  cell.unmount()
  expect(cell.drafts.of()).toBeUndefined()
})

test('leaving while the server is away closes the field and says where the words are', () => {
  const cell = typeIn('own 2', ['9'], row('TST-14'), 'Not while Nonlinear doesn’t answer')
  expect(cell.leave()).toBe('done')
  expect(cell.onClose).toHaveBeenCalledOnce()
  expect(cell.onSave).not.toHaveBeenCalled()
  expect(cell.drafts.write).toHaveBeenCalledWith('TST-14', 'own 2', '9', '6')
  expect(cell.drafts.putAway).not.toHaveBeenCalled()
  expect(captured.toasts).toMatchObject([{ stays: true }])
  expect(captured.toasts[0]?.note).toContain('kept as a draft')
})

test('leaving an unfinished address keeps the draft and the advice until dismissed', () => {
  const cell = typeIn('own 6', ['https://example'])
  expect(cell.leave()).toBe('done')
  expect(cell.onClose).toHaveBeenCalledOnce()
  expect(cell.onSave).not.toHaveBeenCalled()
  expect(cell.drafts.putAway).not.toHaveBeenCalled()
  expect(captured.toasts).toMatchObject([{
    text: 'Write a whole address, such as https://example.com.',
    note: 'Link of TST-14. Not saved yet. Your words are kept as a draft.',
    stays: true,
  }])
})

test('while the server is away Tab goes on with a draft and Escape leaves without one', () => {
  const open = () => typeIn('own 2', ['9'], row('TST-14'), 'Not while Nonlinear doesn’t answer')
  const tab = open()
  tab.key('Tab')
  expect(tab.onClose).toHaveBeenCalledWith('right')
  expect(tab.onSave).not.toHaveBeenCalled()
  expect(tab.drafts.putAway).not.toHaveBeenCalled()
  const esc = open()
  esc.key('Escape')
  expect(esc.onClose).toHaveBeenCalledOnce()
  expect(esc.drafts.putAway).toHaveBeenCalledWith('TST-14', 'own 2', '9')
})

for (const [title, off] of [['', undefined], ['   ', undefined], ['', 'Not while Nonlinear doesn’t answer']] as const) {
  test(`leaving a title with ${String(title.length)} spaces gives it up${off ? ' while offline' : ''}`, () => {
    const cell = typeIn('title', [title], row('TST-14'), off)
    expect(cell.leave()).toBe('done')
    cell.unmount()
    expect(cell.onSave).not.toHaveBeenCalled()
    expect(cell.drafts.of()).toBeUndefined()
    expect(captured.toasts).toEqual([{
      text: 'A title needs at least one word.', note: 'The title of TST-14 is unchanged.', wrong: true,
    }])
  })
}

for (const [id, text, from] of [['own 2', '9', '6'], ['title', '', row('TST-14').title]] as const) {
  test(`replaying effects in Strict Mode leaves the reopened ${id} draft alone`, async () => {
    const draft = { text, from }
    const cell = typeIn(id, [], row('TST-14'), undefined, draft)
    cell.unmount()
    for (const start of captured.effects) start()
    await Promise.resolve()
    expect(cell.drafts.of()).toEqual(draft)
    expect(captured.toasts).toEqual([])
  })
}

for (const [text, off] of [['9', undefined], ['many', undefined], ['9', 'Not while Nonlinear doesn’t answer']] as const) {
  test(`a press that took the field away cannot save or report “${text}” again${off ? ' while offline' : ''}`, async () => {
    const cell = typeIn('own 2', [text], row('TST-14'), off)
    cell.unmount()
    // The blur waits for the end of the press that took the field away.
    cell.leave()
    await Promise.resolve()
    expect(captured.toasts).toMatchObject([text === 'many' ? {
      text: 'Write a number, such as 12 or 3.5.',
      note: 'Hours saved of TST-14. Not saved yet. Your words are kept as a draft.',
      stays: true,
    } : { text: 'What you wrote in Hours saved of TST-14 wasn’t saved.', stays: true }])
    expect(cell.onSave).not.toHaveBeenCalled()
    expect(cell.onClose).not.toHaveBeenCalled()
    expect(cell.drafts.of()?.text).toBe(text)
  })
}

test('an empty title leaves no draft if the press removes the field before blur', async () => {
  const cell = typeIn('title', [''])
  cell.unmount()
  await Promise.resolve()
  expect(cell.drafts.of()).toBeUndefined()
  expect(captured.toasts).toMatchObject([{ note: 'The title of TST-14 is unchanged.' }])
  cell.leave()
  expect(captured.toasts).toHaveLength(1)
  expect(cell.onSave).not.toHaveBeenCalled()
})
