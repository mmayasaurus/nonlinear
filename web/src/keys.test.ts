import { expect, test } from 'vitest'
import { tabDigit, areas, capsFor, capsOfLine, isKeyFor, isSendWith, keyGroups, LINGERS, readKey, sendKeyCaps, sendKeyHint, sendsHere, taken, type KeyPress, type SendKeyEvent, type Situation } from './keys.ts'

const plain = { code: '', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false }
/** What a Mac web view actually sends for ⇧⌘?. */
const macGuide: KeyPress = { ...plain, key: '/', code: 'Slash', metaKey: true, shiftKey: true }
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
  expect(readKey({ ...press('ç'), code: 'KeyC', altKey: true }, at('page')).does).toBe('new-template')
  expect(isKeyFor('sidebar', { ...press('⌘∫'), code: 'KeyB', altKey: true })).toBe(true)
  expect(does('/', at('page'))).toBe('search')
  expect(['&', '1'].map((key, i) => tabDigit({ key, code: 'Digit1', shiftKey: i === 1 }))).toEqual(['1', '1'])
  expect(does('⌘z', at('page'))).toBe('undo')
  expect(does('⇧?', at('page'))).toBe('shortcuts')
  expect(readKey(macGuide, at('page')).does).toBe('guide')
  expect(does('⌘?', at('page'))).toBe('guide')
  expect(does('⇧⌘?', at('page'))).toBe('guide')
  expect(does('⌘/', at('page'))).toBeUndefined()
  expect(does('Escape', at('page'))).toBe('back')
  for (const [key, what] of [['ArrowUp', 'up'], ['k', 'up'], ['ArrowDown', 'down'], ['j', 'down'], ['Enter', 'open'], ['x', 'select'], ['⌘a', 'select-all'], [' ', 'look'], ['⌥ArrowLeft', 'move-left'], ['⌥ArrowUp', 'move-up']] as const) {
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

test('in Triage the four keys are answers, and nowhere else', () => {
  for (const [key, what] of [['1', 'take'], ['2', 'decline'], ['3', 'duplicate'], ['h', 'put-away']] as const) {
    expect(does(key, at('triage')), key).toBe(what)
    for (const where of ['page', 'list', 'issue'] as const) expect(does(key, at(where)), `${where} ${key}`).toBeUndefined()
    // Held down it answers once, and in a field it is a letter.
    expect(readKey({ ...press(key), repeat: true }, at('triage')), key).toEqual({})
    expect(readKey(press(key), at('triage', { isTyping: true })), key).toEqual({})
  }
  // On some keyboards a digit needs Shift.
  expect(does('⇧1', at('triage'))).toBe('take')
  // What an issue has on its own page isn't changed from here.
  for (const key of ['s', 'p', 'l', 'a', 'x']) expect(does(key, at('triage')), key).toBeUndefined()
})

test('behind an open dialog or menu no key does anything', () => {
  for (const key of ['c', 's', 'g', '/', '?', '⌘?', 'Escape', '⌘k', '⌘z', '⌘Enter']) {
    expect(readKey(press(key), at('dialog')), key).toEqual({})
  }
  expect(readKey(macGuide, at('dialog'))).toEqual({})
})

test('while somebody types, only ⌘K, ⌃⌘S, ⌘?, ⌘Enter and Esc are ours', () => {
  const typing = at('issue', { isTyping: true })
  const everyKey = ['a', 'c', 'g', 'i', 'j', 'k', 'l', 'm', 'p', 's', 'w', 'x', '/', '?', ' ', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', '⌘z', '⌘a']
  for (const where of ['page', 'list', 'issue'] as const) {
    for (const key of everyKey) expect(readKey(press(key), { ...typing, where }), `${where} ${key}`).toEqual({})
  }
  expect(does('⌘k', typing)).toBe('command')
  expect(does('⌃⌘s', typing)).toBe('main-sidebar')
  expect(readKey(macGuide, typing).does).toBe('guide')
  expect(does('⌘?', typing)).toBe('guide')
  expect(does('⇧⌘?', typing)).toBe('guide')
  expect(does('⌘Enter', typing)).toBe('send')
  expect(does('Escape', typing)).toBe('back')
})

test('G and then a letter goes somewhere, and that letter means nothing else', () => {
  const { does: first, begun } = readKey(press('g'), at('list'))
  expect(first).toBeUndefined()
  expect(begun).toBe(1_000)
  const after = (key: string, ms = 300) => readKey(press(key), at('list', { begun, now: 1_000 + ms }))
  expect(after('w')).toEqual({ does: 'waiting', took: true })
  expect(after('i')).toEqual({ does: 'inbox', took: true })
  expect(after('m')).toEqual({ does: 'mine', took: true })
  expect(after('a')).toEqual({ does: 'all', took: true })
  expect(after('c')).toEqual({ does: 'crew', took: true })
  expect(after('p')).toEqual({ does: 'projects', took: true })
  // Not "select it", and not "status".
  for (const key of ['x', 's', 'j', '/', 'Escape']) expect(after(key), key).toEqual({ took: true })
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
  expect(does('⇧c', at('list'))).toBe('cycle')
  for (const key of ['⌃c', '⌘c', '⇧⌘z', '⌥⌘k', '⌃⌘k', '⌃k']) {
    expect(readKey(press(key), at('list')), key).toEqual({})
  }
  // On many keyboards these two need Shift.
  expect(does('⇧/', at('page'))).toBe('search')
  expect(does('?', at('page'))).toBe('shortcuts')
})

test('a key that is held down goes on only where that is wanted', () => {
  const held = (key: string, where: Situation['where'] = 'list') => readKey({ ...press(key), repeat: true }, at(where))
  for (const key of ['ArrowDown', 'j', 'k']) expect(held(key).does, key).toBeDefined()
  expect(held('⌥ArrowLeft').does).toBe('move-left')
  for (const key of ['x', 'c', 's', ' ', '⌘z', '⌘k', 'Enter']) expect(held(key), key).toEqual({})
  // Repeats of ⌘? are swallowed everywhere so they don't reach the Mac's Help menu and flicker.
  for (const situation of [at('page'), at('issue', { isTyping: true }), at('dialog')]) {
    expect(readKey({ ...macGuide, repeat: true }, situation)).toEqual({ took: true })
  }
})

test('a keyboard that writes other letters counts by the place of its keys', () => {
  // Russian and Greek: the key where K is.
  expect(readKey({ ...press('⌘л'), code: 'KeyK' }, at('page')).does).toBe('command')
  expect(readKey({ ...press('κ'), code: 'KeyK' }, at('list')).does).toBe('up')
  expect(readKey({ ...press('с'), code: 'KeyC' }, at('page')).does).toBe('new')
  expect(readKey({ ...press('⇧Ы'), code: 'KeyS' }, at('issue')).does).toBeUndefined()
  expect(isKeyFor('command', { ...press('⌘λ'), code: 'KeyK' })).toBe(true)
  // Hebrew, Arabic, Persian, Thai and Hindi letters are neither big nor small.
  expect(readKey({ ...press('⌘ל'), code: 'KeyK' }, at('page')).does).toBe('command')
  for (const [key, code, does] of [['ד', 'KeyS', 'status'], ['ش', 'KeyA', 'owner'], ['س', 'KeyS', 'status'], ['ห', 'KeyS', 'status'], ['म', 'KeyC', 'new']] as const) {
    expect(readKey({ ...press(key), code }, at('issue')).does, key).toBe(does)
  }
  // A sign that only goes with a letter is no letter by itself: it stays what it is.
  expect(readKey({ ...press('\u093e'), code: 'KeyA' }, at('issue')).does).toBeUndefined()
  // G, and then the key where W is.
  const begun = readKey({ ...press('п'), code: 'KeyG' }, at('page')).begun
  expect(readKey({ ...press('ц'), code: 'KeyW' }, at('page', { begun })).does).toBe('waiting')
  // French and German keyboards write Latin letters: the letter counts, wherever its key is.
  expect(readKey({ ...press('a'), code: 'KeyQ' }, at('issue')).does).toBe('owner')
  expect(readKey({ ...press('ö'), code: 'Semicolon' }, at('issue')).does).toBeUndefined()
  expect(readKey({ ...press('é'), code: 'Digit2' }, at('issue')).does).toBeUndefined()
})

test('after G only a letter, a sign or Esc is used up, and every other key does what it always does', () => {
  const after = (said: string, where: Situation['where'] = 'list') => readKey(press(said), at(where, { begun: 900 }))
  for (const key of ['s', 'x', '⇧S', '1', '.', 'Escape']) expect(after(key), key).toEqual({ took: true })
  expect(after('ArrowDown')).toEqual({ does: 'down' })
  expect(after('Enter')).toEqual({ does: 'open' })
  for (const key of ['F5', 'PageDown', 'Backspace', '⌃F2', '⌃a', '⌥s']) expect(after(key), key).toEqual({})
  expect(after(' ')).toEqual({ does: 'look' })
})

const lines = keyGroups.flatMap(({ lines: some }) => some)
const bindings = lines.flatMap(({ does: some }) => some)

test('no key is used twice where both would count', () => {
  for (const [where, some] of Object.entries(areas)) {
    const used = bindings.filter(({ area }) => some.includes(area)).flatMap(({ keys }) => keys)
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
    for (const where of ['page', 'list', 'issue'] as const) expect(readKey(press(key), at(where)), key).toEqual({})
  }
  for (const key of taken) {
    const said = key.replace(/.$/u, (last) => last.toLowerCase())
    for (const where of ['page', 'list', 'issue'] as const) expect(readKey(press(said), at(where)), key).toEqual({})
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
      const [, sign = '', cap = ''] = /^(⌥?⇧?⌘?)(.+)$/u.exec(key) ?? []
      const said = sign + (names[cap] ?? (cap.length === 1 ? cap.toLowerCase() : cap))
      const where = area === 'anywhere' || area === 'go' ? 'page' : area === 'board' ? 'list' : area
      const begun = area === 'go' ? 900 : undefined
      expect(readKey(press(said), at(where, { begun })), `${id}: ${key}`).toEqual(area === 'go' ? { does: id, took: true } : { does: id })
    }
  }
})

test('the caps on the screen are those that the drawings have', () => {
  const shown = (words: string) => lines.filter((line) => line.words === words).map(capsOfLine)
  expect(shown('Up and down')).toEqual([['↑', '↓', 'K', 'J']])
  expect(shown('Move a card')).toEqual([['⌥', '←', '↑', '↓', '→']])
  expect(shown('Send or create')).toEqual([['⌘', 'Enter']])
  expect(capsFor('waiting')).toEqual(['G', 'W'])
  expect(capsFor('undo')).toEqual(['⌘', 'Z'])
  expect(capsFor('guide')).toEqual(['⌘', '?'])
  expect(capsFor('status')).toEqual(['S'])
  expect(capsFor('fill-page')).toEqual(['⇧', '⌘', 'Enter'])
})

test('a chat fills the page also while somebody writes in it, and nowhere else', () => {
  expect(does('⇧⌘Enter', at('chat', { isTyping: true }))).toBe('fill-page')
  for (const where of ['page', 'list', 'issue', 'dialog'] as const) expect(does('⇧⌘Enter', at(where)), where).toBeUndefined()
  expect(does('⌘Enter', at('chat'))).toBeUndefined()
})

test('a dialog can ask for its own key', () => {
  expect(isKeyFor('send', press('⌘Enter'))).toBe(true)
  for (const key of ['Enter', '⇧⌘Enter', '⌥⌘Enter', '⌘k']) expect(isKeyFor('send', press(key)), key).toBe(false)
  // Held down, it would create the same issue again and again.
  expect(isKeyFor('send', { ...press('⌘Enter'), repeat: true })).toBe(false)
})

const box = (attrs: Record<string, string> = {}): EventTarget =>
  ({ tagName: 'TEXTAREA', getAttribute: (name: string) => attrs[name] ?? null }) as unknown as EventTarget
const enterOn = (target: EventTarget | null, more: Partial<SendKeyEvent> = {}): SendKeyEvent => ({
  key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, target, ...more,
})

test('sendsHere follows the chosen key, only in a text box, and never while composing or picking', () => {
  expect(isSendWith('usual')).toBe(true)
  expect(isSendWith('command')).toBe(true)
  expect(isSendWith('enter')).toBe(true)
  expect(isSendWith('other')).toBe(false)

  const field = box()
  const button = { tagName: 'BUTTON' } as unknown as EventTarget
  const fileInput = { tagName: 'INPUT', type: 'file' } as unknown as EventTarget
  const textInput = { tagName: 'INPUT', type: 'text' } as unknown as EventTarget
  const editable = { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget

  // ⌘Enter always sends, whatever is chosen.
  expect(sendsHere(enterOn(field, { metaKey: true }), 'command')).toBe(true)
  expect(sendsHere(enterOn(field, { metaKey: true }), 'enter')).toBe(true)
  expect(sendsHere(enterOn(button, { metaKey: true }), 'command')).toBe(true)

  // Bare Enter sends only when "Enter" is chosen, and only in a text box itself.
  expect(sendsHere(enterOn(field), 'command')).toBe(false)
  expect(sendsHere(enterOn(field), 'enter')).toBe(true)
  // A held-down repeat still belongs to the send key so callers preventDefault() without inserting
  // newlines, while skipping the duplicate send via `event.repeat`.
  expect(sendsHere(enterOn(field, { repeat: true }), 'enter')).toBe(true)
  expect(sendsHere(enterOn(field, { metaKey: true, repeat: true }), 'command')).toBe(true)
  expect(sendsHere(enterOn(textInput), 'enter')).toBe(true)
  expect(sendsHere(enterOn(editable), 'enter')).toBe(true)
  expect(sendsHere(enterOn(button), 'enter')).toBe(false)
  expect(sendsHere(enterOn(fileInput), 'enter')).toBe(false)
  expect(sendsHere(enterOn(null), 'enter')).toBe(false)

  // ⇧Enter, ⌥Enter and ⌃Enter never send; neither does another key or an already-handled Enter.
  for (const mod of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true, shiftKey: true }, { metaKey: true, altKey: true }]) {
    expect(sendsHere(enterOn(field, mod), 'command')).toBe(false)
    expect(sendsHere(enterOn(field, mod), 'enter')).toBe(false)
  }
  expect(sendsHere(enterOn(field, { key: 'a' }), 'enter')).toBe(false)
  expect(sendsHere(enterOn(field, { defaultPrevented: true }), 'enter')).toBe(false)
  expect(sendsHere(enterOn(field, { isDefaultPrevented: () => true }), 'enter')).toBe(false)

  // Never while an input method is putting a word together (both isComposing and Safari's keyCode 229).
  for (const ime of [{ isComposing: true }, { keyCode: 229 }, { nativeEvent: { isComposing: true, keyCode: 13 } }, { nativeEvent: { isComposing: false, keyCode: 229 } }]) {
    expect(sendsHere(enterOn(field, ime), 'enter')).toBe(false)
    expect(sendsHere(enterOn(field, { ...ime, metaKey: true }), 'command')).toBe(false)
  }

  // Never while a list of suggestions hangs open at the caret; fine once it closes.
  expect(sendsHere(enterOn(box({ 'aria-autocomplete': 'list' })), 'enter')).toBe(true)
  expect(sendsHere(enterOn(box({ 'aria-expanded': 'true' })), 'enter')).toBe(false)
  expect(sendsHere(enterOn(box({ 'aria-activedescendant': 'names-1' })), 'enter')).toBe(false)
  expect(sendsHere(enterOn(box({ 'aria-autocomplete': 'list', 'aria-controls': 'names' })), 'enter')).toBe(false)

  expect(sendKeyCaps('command')).toBe('⌘ Enter')
  expect(sendKeyCaps('enter')).toBe('Enter')
  expect(sendKeyHint('command')).toBe('⌘Enter sends.')
  expect(sendKeyHint('enter')).toBe('Enter sends. Press ⇧Enter for a new line.')
})
