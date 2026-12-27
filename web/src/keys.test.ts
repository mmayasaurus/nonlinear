import { expect, test } from 'vitest'
import { areas, capsFor, capsOfLine, isKeyFor, keyGroups, LINGERS, readKey, taken, type KeyPress, type Situation } from './keys.ts'

const plain = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false }
/** `⌘k`, `⇧x`, `c`, `ArrowUp`, as the browser says it. */
function press(said: string): KeyPress {
  const [, signs = '', key = ''] = /^([⌘⇧⌥⌃]*)(.+)$/su.exec(said) ?? []
  return {
    ...plain,
    key: signs.includes('⇧') && key.length === 1 ? key.toUpperCase() : key,
    metaKey: signs.includes('⌘'),
    shiftKey: signs.includes('⇧'),
    altKey: signs.includes('⌥'),
    ctrlKey: signs.includes('⌃'),
  }
}
const at = (where: Situation['where'], more: Partial<Situation> = {}): Situation => ({ where, isTyping: false, begun: undefined, now: 1_000, ...more })
const does = (said: string, situation: Situation) => readKey(press(said), situation).does

test('each key does what the list says, in the place that it belongs to', () => {
  expect(does('⌘k', at('page'))).toBe('command')
  expect(does('c', at('page'))).toBe('new')
  expect(does('/', at('page'))).toBe('search')
  expect(does('⌘z', at('page'))).toBe('undo')
  expect(does('⇧?', at('page'))).toBe('shortcuts')
  expect(does('Escape', at('page'))).toBe('back')
  for (const [key, what] of [['ArrowUp', 'up'], ['k', 'up'], ['ArrowDown', 'down'], ['j', 'down'], ['Enter', 'open'], ['x', 'select'], ['⌘a', 'select-all'], [' ', 'pick-up']] as const) {
    expect(does(key, at('list')), key).toBe(what)
    expect(does(key, at('page')), key).toBeUndefined()
    expect(does(key, at('issue')), key).toBeUndefined()
  }
  for (const [key, what] of [['s', 'status'], ['p', 'priority'], ['l', 'label'], ['a', 'owner']] as const) {
    expect(does(key, at('list')), key).toBe(what)
    expect(does(key, at('issue')), key).toBe(what)
    expect(does(key, at('page')), key).toBeUndefined()
  }
})

test('while a card is picked up, the arrows move it and no letter changes anything', () => {
  expect(does('ArrowLeft', at('moving'))).toBe('move-left')
  expect(does('ArrowUp', at('moving'))).toBe('move-up')
  expect(does('ArrowDown', at('moving'))).toBe('move-down')
  expect(does('ArrowRight', at('moving'))).toBe('move-right')
  expect(does(' ', at('moving'))).toBe('pick-up')
  for (const key of ['c', 's', 'x', 'j', 'g', '/', '⌘k', 'Enter']) expect(readKey(press(key), at('moving')), key).toEqual({})
})

test('behind an open dialog or menu no key does anything', () => {
  for (const key of ['c', 's', 'g', '/', '?', 'Escape', '⌘k', '⌘z', '⌘Enter']) {
    expect(readKey(press(key), at('dialog')), key).toEqual({})
  }
})

test('while somebody types, only ⌘K, ⌘Enter and Esc are ours', () => {
  const typing = at('issue', { isTyping: true })
  const everyKey = ['a', 'c', 'g', 'i', 'j', 'k', 'l', 'm', 'p', 's', 'w', 'x', '/', '?', ' ', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', '⌘z', '⌘a']
  for (const where of ['page', 'list', 'issue'] as const) {
    for (const key of everyKey) expect(readKey(press(key), { ...typing, where }), `${where} ${key}`).toEqual({})
  }
  expect(does('⌘k', typing)).toBe('command')
  expect(does('⌘Enter', typing)).toBe('send')
  expect(does('Escape', typing)).toBe('back')
})

test('G and then a letter goes somewhere, and that letter means nothing else', () => {
  const { does: first, begun } = readKey(press('g'), at('list'))
  expect(first).toBeUndefined()
  expect(begun).toBe(1_000)
  const after = (key: string, ms = 300) => readKey(press(key), at('list', { begun, now: 1_000 + ms }))
  expect(after('w')).toEqual({ does: 'waiting' })
  expect(after('i')).toEqual({ does: 'inbox' })
  expect(after('m')).toEqual({ does: 'mine' })
  expect(after('a')).toEqual({ does: 'all' })
  expect(after('c')).toEqual({ does: 'crew' })
  // Not "select it", and not "status".
  for (const key of ['x', 's', 'p', 'j', '/', 'Enter', 'Escape', ' ']) expect(after(key), key).toEqual({ took: true })
  // A second G begins anew.
  expect(after('g')).toEqual({ begun: 1_300 })
  // With ⌘ it is a shortcut of its own.
  expect(after('⌘k')).toEqual({ does: 'command' })
})

test('G is forgotten after a while, and not when Shift or ⌘ is only held down', () => {
  const begun = 1_000
  const late = at('list', { begun, now: begun + LINGERS + 1 })
  expect(readKey(press('c'), late)).toEqual({ does: 'new' })
  expect(readKey(press('a'), late)).toEqual({ does: 'owner' })
  for (const key of ['Shift', 'Meta', 'Alt', 'Control', 'CapsLock']) {
    expect(readKey(press(key), at('list', { begun, now: begun + 100 })), key).toEqual({ begun })
  }
})

test('Tab goes on through the page, also right after G', () => {
  for (const key of ['Tab', '⇧Tab']) expect(readKey(press(key), at('list', { begun: 900 })), key).toEqual({})
})

test('G is nothing while somebody types, also if it was pressed just before', () => {
  expect(readKey(press('g'), at('page', { isTyping: true }))).toEqual({})
  expect(readKey(press('w'), at('page', { isTyping: true, begun: 900 }))).toEqual({})
})

test('Caps Lock changes nothing, and Shift, Option and Control make it another key', () => {
  expect(readKey({ ...plain, key: 'C' }, at('page')).does).toBe('new')
  for (const key of ['⇧c', '⌥c', '⌃c', '⌘c', '⇧⌘z', '⌥⌘k', '⌃⌘k', '⌃k']) {
    expect(readKey(press(key), at('list')), key).toEqual({})
  }
  // On many keyboards these two need Shift.
  expect(does('⇧/', at('page'))).toBe('search')
  expect(does('?', at('page'))).toBe('shortcuts')
})

test('a key that is held down goes on only where that is wanted', () => {
  const held = (key: string, where: Situation['where'] = 'list') => readKey({ ...press(key), repeat: true }, at(where))
  for (const key of ['ArrowDown', 'j', 'k']) expect(held(key).does, key).toBeDefined()
  expect(held('ArrowLeft', 'moving').does).toBe('move-left')
  for (const key of ['x', 'c', 's', ' ', '⌘z', '⌘k', 'Enter']) expect(held(key), key).toEqual({})
  expect(held(' ', 'moving')).toEqual({})
})

test('a letter that is still being put together is no shortcut', () => {
  expect(readKey({ ...press('c'), isComposing: true }, at('page'))).toEqual({})
})

const lines = keyGroups.flatMap(({ lines: some }) => some)
const bindings = lines.flatMap(({ does: some }) => some)

test('no key is used twice where both would count', () => {
  for (const [where, some] of Object.entries(areas)) {
    const used = bindings.filter(({ area, also }) => some.includes(area) || (also && some.includes(also))).flatMap(({ keys }) => keys)
    expect(used.length === 0, where).toBe(where === 'dialog')
    expect(used.filter((key, i) => used.indexOf(key) !== i), where).toEqual([])
  }
  const afterG = bindings.filter(({ area }) => area === 'go').flatMap(({ keys }) => keys)
  expect(new Set(afterG).size).toBe(afterG.length)
  // G itself is in no line of the list, so nothing else may have it.
  expect(bindings.filter(({ area }) => area !== 'go').flatMap(({ keys }) => keys)).not.toContain('G')
})

test('none is one that the Mac, the app’s menu or the web view needs', () => {
  for (const { keys } of bindings) for (const key of keys) expect(taken).not.toContain(key)
  // Without ⌘ these would take something away from whoever goes through the page by keyboard.
  for (const key of ['Tab', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', '⇧Tab']) {
    for (const where of ['page', 'list', 'issue', 'moving'] as const) expect(readKey(press(key), at(where)), key).toEqual({})
  }
  for (const key of taken) {
    const said = key.replace(/.$/u, (last) => last.toLowerCase())
    for (const where of ['page', 'list', 'issue', 'moving'] as const) expect(readKey(press(said), at(where)), key).toEqual({})
  }
})

test('every line of the list says something, once, and each of its keys works', () => {
  const words = lines.map((line) => line.words)
  expect(new Set(words).size).toBe(words.length)
  const ids = bindings.map(({ id }) => id)
  expect(new Set(ids).size).toBe(ids.length)
  const names: Record<string, string> = { '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight', Space: ' ', Esc: 'Escape' }
  for (const { id, area, keys } of bindings) {
    for (const key of keys) {
      const [, sign = '', cap = ''] = /^(⌘?)(.+)$/u.exec(key) ?? []
      const said = sign + (names[cap] ?? (cap.length === 1 ? cap.toLowerCase() : cap))
      const where = area === 'anywhere' || area === 'go' ? 'page' : area
      const begun = area === 'go' ? 900 : undefined
      expect(readKey(press(said), at(where, { begun })), `${id}: ${key}`).toEqual({ does: id })
    }
  }
})

test('the caps on the screen are those that the drawings have', () => {
  const shown = (words: string) => lines.filter((line) => line.words === words).map(capsOfLine)
  expect(shown('Up and down')).toEqual([['↑', '↓', 'K', 'J']])
  expect(shown('Move the card you picked up')).toEqual([['←', '↑', '↓', '→']])
  expect(shown('Send, or create')).toEqual([['⌘', 'Enter']])
  expect(capsFor('waiting')).toEqual(['G', 'W'])
  expect(capsFor('undo')).toEqual(['⌘', 'Z'])
  expect(capsFor('status')).toEqual(['S'])
})

test('a dialog can ask for its own key', () => {
  expect(isKeyFor('send', press('⌘Enter'))).toBe(true)
  for (const key of ['Enter', '⇧⌘Enter', '⌥⌘Enter', '⌘k']) expect(isKeyFor('send', press(key)), key).toBe(false)
  // Held down, it would create the same issue again and again.
  expect(isKeyFor('send', { ...press('⌘Enter'), repeat: true })).toBe(false)
})
