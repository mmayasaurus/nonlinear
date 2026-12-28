import { afterEach, expect, test, vi } from 'vitest'
import { answerIn } from './hanging.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('only a press on an answer or a choice belongs to its popup', () => {
  class Key extends Event {
    key = 'Enter'
  }
  class Part extends EventTarget {
    what = ''
    closest(selector: string) {
      if (selector === '.pop') return { getAttribute: () => 'this popup' }
      return selector.split(', ').includes(this.what) ? this : null
    }
    matches() { return false }
  }
  vi.stubGlobal('Element', Part)
  vi.stubGlobal('KeyboardEvent', Key)
  const press = (what: string, event: Event) => {
    const part = new Part()
    part.what = what
    part.dispatchEvent(event)
    return answerIn(event)
  }
  expect(press('dialog', new Key('keydown'))).toBeNull()
  expect(press('p', new Event('pointerdown'))).toBeNull()
  expect(press('p', new Event('click'))).toBeNull()
  expect(press('button', new Key('keydown'))).toBe('this popup')
  expect(press('button', Object.assign(new Key('keyup'), { key: ' ' }))).toBe('this popup')
  expect(press('button', Object.assign(new Key('keydown'), { key: 's' }))).toBeNull()
  expect(press('[role=option]', new Event('click'))).toBe('this popup')
})
