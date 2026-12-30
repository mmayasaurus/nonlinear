import { expect, test } from 'vitest'
import { answerTo, readKeys, sameKeys, saidKeys, type PressedKeys } from './may-be-keys.ts'

const press = (code: string, key: string, ...held: ('shift' | 'ctrl' | 'alt' | 'meta')[]) =>
  ({ code, key, shiftKey: held.includes('shift'), ctrlKey: held.includes('ctrl'), altKey: held.includes('alt'), metaKey: held.includes('meta') })
const keys = (...from: Parameters<typeof press>): PressedKeys => {
  const read = readKeys(press(...from))
  if (!read) throw new Error('These are no keys yet.')
  return read
}

test('the caps stand as they are drawn, whatever ⌥ makes of the letter', () => {
  expect(keys('KeyN', '˜', 'shift', 'alt', 'meta')).toEqual({ caps: ['⇧', '⌥', '⌘', 'N'], code: 'KeyN', isLetter: true })
  expect(keys('KeyN', 'Dead', 'ctrl', 'alt').caps).toEqual(['⌃', '⌥', 'N'])
  expect(keys('Space', ' ', 'meta').caps).toEqual(['⌘', 'Space'])
  expect(keys('Digit5', '%', 'shift', 'meta').caps).toEqual(['⇧', '⌘', '5'])
  expect(keys('ArrowUp', 'ArrowUp', 'ctrl').caps).toEqual(['⌃', '↑'])
  expect(keys('F5', 'F5', 'meta').caps).toEqual(['⌘', 'F5'])
})

test('a keyboard with its letters in other places says its own letter, as far as the page is told', () => {
  expect(keys('KeyQ', 'a', 'meta').caps).toEqual(['⌘', 'A'])
  // A letter of no Latin alphabet: the place of the key counts, as in the menus of the Mac.
  expect(keys('KeyK', 'л', 'meta').caps).toEqual(['⌘', 'K'])
})

test('while only ⌘, ⌥, ⌃ or ⇧ are held, it is no answer yet', () => {
  for (const [code, key] of [['MetaLeft', 'Meta'], ['AltRight', 'Alt'], ['ShiftLeft', 'Shift'], ['ControlLeft', 'Control'], ['CapsLock', 'CapsLock'], ['Fn', 'Fn']] as const) {
    expect(readKeys(press(code, key, 'meta'))).toBeNull()
  }
})

test('without ⌘ or ⌃ one key is missing', () => {
  expect(answerTo(keys('KeyN', 'N', 'shift'))).toBe('missing')
  expect(answerTo(keys('KeyN', '˜', 'alt'))).toBe('missing')
  expect(answerTo(keys('F5', 'F5'))).toBe('missing')
  expect(answerTo(keys('KeyN', '˜', 'shift', 'alt', 'meta'))).toBe('fine')
  expect(answerTo(keys('KeyJ', 'J', 'shift', 'ctrl'))).toBe('fine')
})

test('⌃ and ⌥ together are VoiceOver’s, also with more keys', () => {
  expect(answerTo(keys('KeyN', '˜', 'ctrl', 'alt'))).toBe('voiceover')
  expect(answerTo(keys('KeyN', '˜', 'ctrl', 'alt', 'meta'))).toBe('voiceover')
})

test('a key for sound is never one, whatever is held with it', () => {
  expect(keys('MediaPlayPause', 'MediaPlayPause').caps).toEqual(['⏯'])
  expect(answerTo(keys('MediaPlayPause', 'MediaPlayPause'))).toBe('sound')
  expect(answerTo(keys('AudioVolumeUp', 'AudioVolumeUp', 'meta'))).toBe('sound')
  expect(answerTo(keys('MediaTrackNext', 'MediaTrackNext', 'ctrl', 'alt'))).toBe('sound')
})

test('what the Mac, its apps or Nonlinear itself have is taken', () => {
  for (const from of [
    ['Space', ' ', 'meta'], ['KeyC', 'c', 'meta'], ['KeyK', 'k', 'meta'], ['Enter', 'Enter', 'meta'], ['KeyZ', 'Z', 'shift', 'meta'],
    ['Digit4', '$', 'shift', 'meta'], ['ArrowUp', 'ArrowUp', 'ctrl'], ['Space', ' ', 'ctrl'], ['KeyQ', 'q', 'ctrl', 'meta'], ['Escape', 'Escape', 'alt', 'meta'],
    ['KeyV', '◊', 'shift', 'alt', 'meta'], ['KeyA', 'a', 'ctrl'], ['Slash', '?', 'shift', 'meta'], ['F2', 'F2', 'ctrl'],
  ] as Parameters<typeof press>[]) expect([from, answerTo(keys(...from))]).toEqual([from, 'taken'])
})

test('two are the same if the same keys are pressed', () => {
  expect(sameKeys(keys('KeyN', '˜', 'shift', 'alt', 'meta'), keys('KeyN', 'n', 'shift', 'alt', 'meta'))).toBe(true)
  expect(sameKeys(keys('KeyN', 'n', 'meta'), keys('KeyN', 'n', 'ctrl'))).toBe(false)
})

test('VoiceOver hears the names of the signs', () => {
  expect(saidKeys(['⇧', '⌥', '⌘', 'N'])).toBe('Shift, Option, Command, N')
  expect(saidKeys(['⏯'])).toBe('Play or pause')
})
