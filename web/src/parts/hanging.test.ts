import { afterEach, expect, test, vi } from 'vitest'
import { answerIn, sinceItClosed } from './hanging.ts'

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

test('a line that goes before its menu doesn’t count as having gone on, also while the menu is still there', () => {
  const node = (isConnected: boolean, root?: object) => {
    const it = { isConnected, getRootNode: () => root ?? it }
    return it as unknown as Element
  }
  const pop = node(true)
  const otherPop = node(true)
  const line = node(true, pop)
  const menu = node(true, pop)
  let focused: { one: Element | null; pop: Element | null } = { one: line, pop }
  const since = sinceItClosed(() => focused)
  since.opens()
  since.closes()

  // The pressed line goes first and the still-connected menu itself takes the focus.
  Object.assign(line, { isConnected: false, getRootNode: () => line })
  focused = { one: menu, pop }
  expect(since.hasGoneOn()).toBe(false)

  // And after the menu itself has gone too.
  Object.assign(menu, { isConnected: false })
  expect(since.hasGoneOn()).toBe(false)

  // Focus outside that menu — connected, in another popup, or gone by itself — has gone on.
  focused = { one: node(true), pop: null }
  expect(since.hasGoneOn()).toBe(true)
  focused = { one: node(true, otherPop), pop: otherPop }
  expect(since.hasGoneOn()).toBe(true)
  focused = { one: node(false), pop: null }
  expect(since.hasGoneOn()).toBe(true)
})
