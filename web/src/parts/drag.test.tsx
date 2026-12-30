import { renderToStaticMarkup } from 'react-dom/server'
import type { DragAndDropOptions } from 'react-aria-components/useDragAndDrop'
import { afterEach, expect, test, vi } from 'vitest'

let passed: DragAndDropOptions | undefined
let virtualDragging = false

vi.mock('react-aria-components/useDragAndDrop', () => ({
  useDragAndDrop: (options: DragAndDropOptions) => {
    passed = options
    return {
      dragAndDropHooks: {
        isVirtualDragging: () => virtualDragging,
      },
    }
  },
}))

const { useDragList } = await import('./drag.ts')

class FakeKeyboardEvent {
  type: string
  key: string
  bubbles: boolean
  cancelable: boolean
  constructor(type: string, init: { key?: string; bubbles?: boolean; cancelable?: boolean } = {}) {
    this.type = type
    this.key = init.key ?? ''
    this.bubbles = init.bubbles ?? false
    this.cancelable = init.cancelable ?? false
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  passed = undefined
  virtualDragging = false
})

const endEvent = (dropOperation: 'cancel' | 'move' = 'cancel') => ({
  type: 'dragend' as const, x: 0, y: 0, keys: new Set([1]), dropOperation, isInternal: false,
})

test('a normal drag end forwards directly without dispatching Escape', () => {
  const escapes: FakeKeyboardEvent[] = []
  const ends: boolean[] = []
  vi.stubGlobal('KeyboardEvent', FakeKeyboardEvent)
  vi.stubGlobal('document', { dispatchEvent: (event: FakeKeyboardEvent) => { escapes.push(event); return true } })

  function Harness() {
    useDragList({
      getItems: () => [],
      onDragEnd: (_event, wasCutShort) => { ends.push(wasCutShort) },
    })
    return null
  }
  renderToStaticMarkup(<Harness />)

  passed?.onDragStart?.({ type: 'dragstart', x: 0, y: 0, keys: new Set([1]) })
  passed?.onDragEnd?.(endEvent('move'))
  expect(escapes).toEqual([])
  expect(ends).toEqual([false])
})

test('a premature end during virtual dragging dispatches Escape and calls onDragEnd once with wasCutShort', () => {
  const escapes: FakeKeyboardEvent[] = []
  const ends: boolean[] = []
  vi.stubGlobal('KeyboardEvent', FakeKeyboardEvent)
  vi.stubGlobal('document', {
    dispatchEvent: (event: FakeKeyboardEvent) => {
      escapes.push(event)
      if (event.type === 'keydown' && event.key === 'Escape' && virtualDragging) {
        virtualDragging = false
        passed?.onDragEnd?.(endEvent('cancel'))
      }
      return true
    },
  })

  function Harness() {
    useDragList({
      getItems: () => [],
      onDragEnd: (_event, wasCutShort) => { ends.push(wasCutShort) },
    })
    return null
  }
  renderToStaticMarkup(<Harness />)

  virtualDragging = true
  passed?.onDragStart?.({ type: 'dragstart', x: 0, y: 0, keys: new Set([1]) })
  passed?.onDragEnd?.(endEvent('cancel'))

  expect(escapes).toHaveLength(1)
  expect(escapes[0]).toMatchObject({ type: 'keydown', key: 'Escape', bubbles: true, cancelable: true })
  expect(ends).toEqual([true])

  // A subsequent normal drag end reports wasCutShort = false.
  passed?.onDragStart?.({ type: 'dragstart', x: 0, y: 0, keys: new Set([1]) })
  passed?.onDragEnd?.(endEvent('cancel'))
  expect(ends).toEqual([true, false])
})

test('if virtual dragging has not registered its Escape listener yet, it retries on the next animation frame', () => {
  const frames: FrameRequestCallback[] = []
  const ends: boolean[] = []
  let listening = false

  vi.stubGlobal('KeyboardEvent', FakeKeyboardEvent)
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length })
  vi.stubGlobal('document', {
    dispatchEvent: (event: FakeKeyboardEvent) => {
      if (listening && event.type === 'keydown' && event.key === 'Escape' && virtualDragging) {
        virtualDragging = false
        passed?.onDragEnd?.(endEvent('cancel'))
      }
      return true
    },
  })

  function Harness() {
    useDragList({
      getItems: () => [],
      onDragEnd: (_event, wasCutShort) => { ends.push(wasCutShort) },
    })
    return null
  }
  renderToStaticMarkup(<Harness />)

  virtualDragging = true
  passed?.onDragStart?.({ type: 'dragstart', x: 0, y: 0, keys: new Set([1]) })
  passed?.onDragEnd?.(endEvent('cancel'))
  expect(ends).toEqual([])
  expect(frames).toHaveLength(1)

  // React Aria sets up its Escape listener on the animation frame, then our retry runs right after.
  listening = true
  frames[0]?.(16)
  expect(virtualDragging).toBe(false)
  expect(ends).toEqual([true])
})
