import { expect, test } from 'vitest'
import { onNameKeyDown, type Writing } from './general.tsx'

function makeWriting(overrides: Partial<Writing> = {}) {
  const calls: string[] = []
  const writing: Writing = {
    value: 'Owner',
    onChange: () => undefined,
    saveTyped: () => { calls.push('saveTyped') },
    saveShown: () => { calls.push('saveShown') },
    reset: () => { calls.push('reset') },
    isWritten: false,
    ...overrides,
  }
  return { writing, calls }
}

function makeEvent(key: string, mods: { metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean } = {}) {
  let continued = false
  const event = {
    key,
    metaKey: mods.metaKey ?? false,
    ctrlKey: mods.ctrlKey ?? false,
    altKey: mods.altKey ?? false,
    continuePropagation: () => { continued = true },
  }
  return { event, continued: () => continued }
}

test('Your name passes unused keys like ⌘[ on, and passes Esc on only when nothing was written', () => {
  // Unused keys (including ⌘[ and ⌘K) pass on to the window.
  const { writing: clean, calls: cleanCalls } = makeWriting({ value: 'Owner', isWritten: false })
  const back = makeEvent('[', { metaKey: true })
  onNameKeyDown(back.event, clean)
  expect(back.continued()).toBe(true)
  expect(cleanCalls).toEqual([])

  // Esc when nothing was written passes on instead of resetting or swallowing the key.
  const escClean = makeEvent('Escape')
  onNameKeyDown(escClean.event, clean)
  expect(escClean.continued()).toBe(true)
  expect(cleanCalls).toEqual([])

  // Esc when something was written resets the draft and does NOT pass on.
  const { writing: dirty, calls: dirtyCalls } = makeWriting({ value: 'Someone else', isWritten: true })
  const escDirty = makeEvent('Escape')
  onNameKeyDown(escDirty.event, dirty)
  expect(escDirty.continued()).toBe(false)
  expect(dirtyCalls).toEqual(['reset'])

  // Plain Enter when non-empty saves and does not pass on; empty Enter passes on.
  const enterDirty = makeEvent('Enter')
  onNameKeyDown(enterDirty.event, dirty)
  expect(enterDirty.continued()).toBe(false)
  expect(dirtyCalls).toEqual(['reset', 'saveShown'])

  const { writing: blank, calls: blankCalls } = makeWriting({ value: '   ', isWritten: true })
  const enterBlank = makeEvent('Enter')
  onNameKeyDown(enterBlank.event, blank)
  expect(enterBlank.continued()).toBe(true)
  expect(blankCalls).toEqual([])
})
