import { FakeNode, fakeWindow, mountOrUpdate, stage, unmountFiber, type FakeEvent, type Fiber } from '../../../scripts/chat-render.ts'
import type { ReactNode, Ref } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { PAUSE } from '../../parts/hanging.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { Tabs, type TabHere } from './tabs.tsx'

vi.mock('../../icons/icon.tsx', () => ({ Icon: () => null }))
vi.mock('../../parts/title.tsx', () => ({ Title: ({ children }: { children?: ReactNode }) => <span>{children}</span> }))
vi.mock('../../parts/button.tsx', () => ({
  Button: ({ children, label, ref }: { children?: ReactNode; label?: string; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} aria-label={label ?? (typeof children === 'string' ? children : '')}>{children}</button>
  ),
}))
let lastMenuReturnTo: (() => HTMLElement | null | undefined) | undefined
vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ button, children, returnTo }: { button?: ReactNode; children?: ReactNode; returnTo?: () => HTMLElement | null | undefined }) => {
    lastMenuReturnTo = returnTo
    return <div className="menu">{button}{children}</div>
  },
  MenuItem: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

function tab(id: number, more: { isShown?: boolean; says?: TabHere['says'] } = {}): TabHere {
  const chat: ChatRow = {
    id, name: `Chat ${String(id)}`, place: { account: { program: 'claude', account: null } },
    model: 'Model A', used_at: 0, state: 'quiet', found: null, has_open_ask: false,
  }
  return { chat, isShown: more.isShown ?? false, hasWindow: false, says: more.says }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

function mountTabs(initial: readonly TabHere[], { width = 900, now: initialNow = initial[0]?.chat.id ?? null, otherWindowFirst = false } = {}) {
  const win = fakeWindow()
  stage.fireFocusEvents = true
  stage.body = new FakeNode('body')
  stage.body.isConnected = true

  let otherNewChat: FakeNode | undefined
  if (otherWindowFirst) {
    const otherHead = new FakeNode('header')
    otherHead.className = 'chats-head'
    otherNewChat = new FakeNode('button')
    otherNewChat.className = 'button button-primary button-medium'
    otherNewChat.label = 'New chat'
    otherHead.append(otherNewChat)
    stage.body.append(otherHead)
  }

  const main = new FakeNode('main')
  const head = new FakeNode('header')
  head.className = 'chats-head'
  const slot = new FakeNode('div')
  slot.className = 'chats-tabs'
  const newChat = new FakeNode('button')
  newChat.className = 'button button-primary button-medium'
  newChat.label = 'New chat'
  const outside = new FakeNode('button')
  outside.label = 'Outside'
  head.append(slot)
  head.append(newChat)
  main.append(head)
  main.append(outside)
  stage.body.append(main)
  stage.active = stage.body

  const observed: { target: FakeNode; run: () => void }[] = []
  class FakeResizeObserver {
    #run: () => void
    constructor(run: () => void) { this.#run = run }
    observe(target: FakeNode) {
      target.clientWidth = width
      observed.push({ target, run: this.#run })
    }
    disconnect() { /* nothing */ }
  }

  vi.stubGlobal('window', win)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })
  vi.stubGlobal('document', {
    body: stage.body,
    get activeElement() { return stage.active },
    querySelector: (selector: string) => stage.body.querySelector(selector),
  })

  let tabs = [...initial]
  let now: number | null = initialNow
  let refuseClose = false
  const pressed: number[] = []
  const closed: number[] = []
  let rootFiber: Fiber | undefined
  let renderCount = 0

  const render = () => {
    renderCount += 1
    if (renderCount > 1) return
    while (renderCount > 0) {
      const before = renderCount
      const layoutRuns: (() => void)[] = []
      const effectRuns: (() => void)[] = []
      const el = (
        <Tabs
          tabs={tabs}
          now={now}
          carried={undefined}
          onPress={(id) => { pressed.push(id) }}
          onClose={(id) => {
            closed.push(id)
            if (refuseClose) return
            tabs = tabs.filter(({ chat }) => chat.id !== id)
            if (now === id) now = tabs[0]?.chat.id ?? null
            render()
          }}
          onHold={() => undefined}
        />
      )
      rootFiber = mountOrUpdate(el, rootFiber, slot, layoutRuns, effectRuns)
      for (const run of layoutRuns) run()
      for (const run of effectRuns) run()
      renderCount = renderCount > before ? 1 : 0
    }
  }

  stage.rerender = render
  render()

  const tabOf = (id: number) => slot.querySelector(`[data-tab="${String(id)}"]`)
  const moreButton = () => slot.querySelector('button')

  return {
    newChat,
    otherNewChat,
    outside,
    pressed,
    closed,
    tabOf,
    moreButton,
    menuReturnTo: () => lastMenuReturnTo,
    active: () => stage.active,
    pressKey: (key: string, target: FakeNode = stage.active ?? stage.body) => win.pressKey(key, target),
    clickClose: (id: number) => {
      const closeBtn = tabOf(id)?.querySelector('.chat-tab-close')
      if (!closeBtn) throw new Error(`No close button for tab ${String(id)}`)
      const event: FakeEvent = { defaultPrevented: false, stopPropagation: () => undefined, preventDefault: () => { event.defaultPrevented = true } }
      closeBtn.onClick?.(event)
    },
    setWidth: (next: number) => {
      for (const one of observed) {
        one.target.clientWidth = next
        one.run()
      }
    },
    setTabs: (next: readonly TabHere[], nextNow: number | null = now) => {
      tabs = [...next]
      now = nextNow
      render()
    },
    setRefuseClose: (next: boolean) => { refuseClose = next },
    /** Simulates losing OS window focus: blur fires on the tab, yet activeElement stays on it. */
    blurWindow: () => {
      stage.fireFocusEvents = false
      stage.active?.onBlur?.()
    },
    unmount: () => {
      stage.active = stage.body
      if (rootFiber) unmountFiber(rootFiber)
      rootFiber = undefined
    },
  }
}

afterEach(async () => {
  await flushMicrotasks()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  stage.rerender = undefined
  stage.fireFocusEvents = false
  lastMenuReturnTo = undefined
})

test('in an overflowing row, an externally closed focused tab hands focus to the tab standing in the row now', async () => {
  vi.useFakeTimers()
  // Room for two tabs plus overflow button: (340 - 46) / 146 = 2.
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3, { says: 'asks' })], { width: 340, now: 1 })
  // Initially 1 and 3 show; put focus on 3, then remove 3 so 2 takes its place.
  ui.tabOf(3)?.focus()
  expect(ui.active()).toBe(ui.tabOf(3))

  ui.setTabs([tab(1, { isShown: true }), tab(2)], 1)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([2])
  ui.unmount()
})

test('when several tabs including the focused one disappear at once, focus goes to the next surviving tab', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3), tab(4)])

  ui.tabOf(2)?.focus()
  ui.setTabs([tab(3), tab(4)], 3)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  ui.unmount()
})

test('when the window had blurred so went was cleared, activeElement on a removed tab still recovers focus', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(2)?.focus()
  ui.blurWindow()
  ui.setTabs([tab(1, { isShown: true }), tab(3)])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  ui.unmount()
})

test('closing an unfocused tab externally neither steals focus nor rests keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(1)?.focus()
  ui.setTabs([tab(1, { isShown: true }), tab(3)])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(1))
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([1])

  // Also when focus is outside the tab row entirely.
  ui.outside.focus()
  ui.setTabs([tab(1, { isShown: true })])
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.outside)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('when the person closes the tab with Delete, focus moves immediately without resting keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(2)?.focus()
  ui.pressKey('Delete')
  await flushMicrotasks()

  expect(ui.closed).toEqual([2])
  expect(ui.active()).toBe(ui.tabOf(3))
  // Keys do not rest: pressing Delete right away closes tab 3 immediately.
  ui.pressKey('Delete')
  await flushMicrotasks()
  expect(ui.closed).toEqual([2, 3])
  expect(ui.active()).toBe(ui.tabOf(1))
  ui.unmount()
})

test('when the person closes the last tab with Delete or clicks the close cross on a focused tab, Tabs neither steals focus nor rests keys', async () => {
  vi.useFakeTimers()
  // Clicking the close cross on a focused tab leaves focus handling to ManyChats and does not rest keys.
  const many = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])
  many.tabOf(2)?.focus()
  many.clickClose(2)
  await flushMicrotasks()
  expect(many.closed).toEqual([2])
  expect(many.active()).toBe(stage.body)
  expect(many.pressKey('Enter').defaultPrevented).toBe(false)
  many.unmount()

  // Pressing Delete on the last tab leaves focus handling to ManyChats and does not rest keys.
  const one = mountTabs([tab(1, { isShown: true })])
  one.tabOf(1)?.focus()
  one.pressKey('Delete')
  await flushMicrotasks()
  expect(one.closed).toEqual([1])
  expect(one.active()).toBe(stage.body)
  expect(one.pressKey('Enter').defaultPrevented).toBe(false)
  one.unmount()
})

test('clicking the close cross on an unfocused tab keeps focus on the focused tab without resting keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)])

  ui.tabOf(1)?.focus()
  ui.clickClose(2)
  await flushMicrotasks()

  expect(ui.closed).toEqual([2])
  expect(ui.active()).toBe(ui.tabOf(1))
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([1])
  ui.unmount()
})

test('when only one tab fits in the row and it disappears externally, focus goes to the tab that takes its place', async () => {
  vi.useFakeTimers()
  // Room for one tab plus overflow button: (200 - 46) / 146 = 1.
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 200, now: 1 })
  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))

  ui.setTabs([tab(2), tab(3)], 2)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  ui.unmount()
})

test('unmounting Tabs while a tab has focus (navigating away) does not rest keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2)])
  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))

  ui.unmount()
  await flushMicrotasks()

  expect(ui.pressKey('Enter', ui.outside).defaultPrevented).toBe(false)
})

test('when widening the row removes the focused +N button, focus goes to a surviving tab and keys rest', async () => {
  vi.useFakeTimers()
  // Room for two tabs plus overflow button: (340 - 46) / 146 = 2.
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  const more = ui.moreButton()
  expect(more).not.toBeNull()
  more?.focus()
  expect(ui.active()).toBe(more)

  // Widening enough for all three tabs unmounts the +1 button.
  ui.setWidth(500)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([])
  vi.advanceTimersByTime(PAUSE)
  ui.pressKey('Enter')
  expect(ui.pressed).toEqual([3])
  ui.unmount()
})

test('when another window closes enough tabs that the focused +N button disappears, focus goes to a surviving tab or New chat and keys rest', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1, otherWindowFirst: true })
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())

  // Another window closes tab 3: tabs 1 and 2 fit without +1.
  ui.setTabs([tab(1, { isShown: true }), tab(2)], 1)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  expect(ui.closed).toEqual([])
  vi.advanceTimersByTime(PAUSE)

  // Now put +1 back, focus it, and have another window close every tab at once.
  ui.setTabs([tab(1, { isShown: true }), tab(2), tab(3)], 1)
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())
  ui.setTabs([], null)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.newChat)
  expect(ui.active()).not.toBe(ui.otherNewChat)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('closing a tab here while +N has focus moves focus to a surviving tab without resting keys, and open menu returnTo finds a surviving tab or New chat', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())

  // Clicking the close cross on tab 1 removes +1 as a local action.
  ui.clickClose(1)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.tabOf(3)?.tabIndex).toBe(0)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([3])

  // Open menu returnTo also resolves to a surviving tab, else this window’s New chat button.
  ui.setTabs([tab(1, { isShown: true }), tab(2), tab(3)], 1)
  const returnTo = ui.menuReturnTo()
  expect(returnTo).toBeDefined()
  ui.setTabs([tab(1, { isShown: true }), tab(2)], 1)
  expect(returnTo?.()).toBe(ui.tabOf(2))
  ui.setTabs([], null)
  expect(returnTo?.()).toBe(ui.newChat)
  ui.unmount()
})

test('unmounting Tabs while +N has focus (navigating away) does not rest keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())

  ui.unmount()
  await flushMicrotasks()

  expect(ui.pressKey('Enter', ui.outside).defaultPrevented).toBe(false)
})

test('when a local tab close is refused, widening away +N or later external removal still recovers focus and rests keys', async () => {
  vi.useFakeTimers()
  const ui = mountTabs([tab(1, { isShown: true }), tab(2), tab(3)], { width: 340, now: 1 })
  ui.setRefuseClose(true)

  // Clicking × on tab 1 is refused (tab 1 stays in the row), then widening removes focused +1 in the same turn.
  ui.moreButton()?.focus()
  expect(ui.active()).toBe(ui.moreButton())
  ui.clickClose(1)
  ui.setWidth(500)
  await flushMicrotasks()

  expect(ui.moreButton()).toBeNull()
  expect(ui.active()).toBe(ui.tabOf(3))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  expect(ui.pressed).toEqual([])
  vi.advanceTimersByTime(PAUSE)

  // Clicking × on focused tab 1 is refused; after this turn, another window closing tab 1 still recovers focus and rests keys.
  ui.tabOf(1)?.focus()
  expect(ui.active()).toBe(ui.tabOf(1))
  ui.clickClose(1)
  vi.advanceTimersByTime(10)
  ui.setTabs([tab(2), tab(3)], 2)
  await flushMicrotasks()

  expect(ui.active()).toBe(ui.tabOf(2))
  expect(ui.tabOf(2)?.tabIndex).toBe(0)
  expect(ui.pressKey('Delete').defaultPrevented).toBe(true)
  expect(ui.closed).toEqual([1, 1])
  ui.unmount()
})
