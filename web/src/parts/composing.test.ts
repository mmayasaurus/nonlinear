import { expect, test } from 'vitest'
import { isComposing } from './composing.ts'

test('a key of an input method is known by either sign', () => {
  expect(isComposing({ isComposing: true, keyCode: 13 })).toBe(true)
  // WebKit: the Enter that takes a word comes when the word is done.
  expect(isComposing({ isComposing: false, keyCode: 229 })).toBe(true)
  expect(isComposing({ isComposing: false, keyCode: 13 })).toBe(false)
  expect(isComposing({ keyCode: 27 })).toBe(false)
  expect(isComposing({})).toBe(false)
})

test('the event of React or React Aria is asked for the browser’s own', () => {
  expect(isComposing({ keyCode: 13, nativeEvent: { isComposing: true, keyCode: 13 } })).toBe(true)
  expect(isComposing({ keyCode: 13, nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true)
  // React gives 229 itself too.
  expect(isComposing({ keyCode: 229, nativeEvent: {} })).toBe(true)
  expect(isComposing({ keyCode: 13, nativeEvent: { isComposing: false, keyCode: 13 } })).toBe(false)
})
