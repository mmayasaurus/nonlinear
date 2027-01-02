import { FakeNode, fakeWindow, mountOrUpdate, stage, unmountFiber, type Fiber } from '../../../scripts/chat-render.ts'
import type { ReactNode, Ref } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { PAUSE } from '../../parts/hanging.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { beside, bringUp, closeTab, empty, fillPage, putAway, readPage, saves, type Change, type View } from '../../parts/panes/layout.ts'
import { ManyChats } from './many.tsx'

let roomBox: HTMLElement | null = null
const menuReturnTos = new Map<string, (() => HTMLElement | null | undefined) | undefined>()
const toasts: { text: string; wrong?: boolean | undefined }[] = []

vi.mock('../../parts/toast.tsx', () => ({
  toast: (words: { text: string; wrong?: boolean | undefined }) => {
    toasts.push(words)
    return () => undefined
  },
}))

vi.mock('../../parts/panes/places.tsx', () => ({
  LandsHere: () => null,
  HeldTab: ({ children }: { children: string }) => <span>{children}</span>,
  useRoom: () => [(box: HTMLElement | null) => { roomBox = box }, { box: roomBox, room: stage.room }] as const,
  Places: ({ view, children }: { view: View; children: (chat: number) => ReactNode }) => (
    <div className="chats-places">
      {[...view.rects.keys()].map((chat) => <div key={chat}>{children(chat)}</div>)}
    </div>
  ),
}))
vi.mock('../../icons/icon.tsx', () => ({ Icon: () => null }))
vi.mock('../../parts/title.tsx', () => ({ Title: ({ children }: { children?: ReactNode }) => <span>{children}</span> }))
vi.mock('../../parts/keys.tsx', () => ({ Keys: () => null }))
vi.mock('../../parts/refused.tsx', () => ({ Refused: () => null }))
vi.mock('../../parts/button.tsx', () => ({
  Button: ({ children, label, look = 'secondary', onPress, ref }: { children?: ReactNode; label?: string; look?: string; onPress?: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} className={`button button-${look}`} aria-label={label ?? (typeof children === 'string' ? children : '')} onClick={onPress}>{children}</button>
  ),
  IconButton: ({ label, onPress, ref }: { label: string; onPress?: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} className="icon-button" aria-label={label} onClick={onPress} />
  ),
}))
vi.mock('../../parts/choices.tsx', () => ({
  Answer: ({ children, onPress, ref }: { children: string; onPress: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} className="choice choice-answer" aria-label={children} onClick={onPress}>{children}</button>
  ),
}))
vi.mock('../../parts/menu.tsx', () => ({
  Menu: ({ label, button, returnTo }: { label: string; button?: ReactNode; returnTo?: () => HTMLElement | null | undefined }) => {
    menuReturnTos.set(label, returnTo)
    return <div className="menu">{button}</div>
  },
  MenuItem: () => null,
  MenuRule: () => null,
  MenuSection: () => null,
  SubMenu: () => null,
}))
vi.mock('./find.tsx', () => ({ FindChat: () => null }))
vi.mock('./pick.tsx', () => ({ NewChat: () => null }))

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

const model = (id: number, name: string, program: 'claude' | 'codex'): ModelView => ({
  id, name, place: { account: { program, account: null } }, can: [], usual: {}, note: null,
})
const row = (id: number): ChatRow => ({
  id, name: `Chat ${String(id)}`, place: { account: { program: 'claude', account: null } },
  model: 'Model A', used_at: id, state: 'quiet', found: null, has_open_ask: false,
})

function mountMany(initialPage: JsonValue, { room = { width: 1_200, height: 800 }, otherWindowFirst = false } = {}) {
  const win = fakeWindow()
  stage.room = room
  roomBox = null
  menuReturnTos.clear()
  toasts.length = 0
  stage.body = new FakeNode('body')
  stage.body.isConnected = true

  let otherNewChat: FakeNode | undefined
  if (otherWindowFirst) {
    const otherMain = new FakeNode('main')
    const otherHead = new FakeNode('header')
    otherHead.className = 'chats-head'
    otherNewChat = new FakeNode('button')
    otherNewChat.className = 'button button-primary'
    otherNewChat.label = 'New chat'
    otherHead.append(otherNewChat)
    otherMain.append(otherHead)
    stage.body.append(otherMain)
  }

  const main = new FakeNode('main')
  stage.body.append(main)
  stage.active = stage.body

  class FakeResizeObserver {
    observe(target: FakeNode) { target.clientWidth = 800 }
    disconnect() { /* nothing */ }
  }

  vi.stubGlobal('window', win)
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }))
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })
  vi.stubGlobal('document', {
    body: stage.body,
    get activeElement() { return stage.active },
    querySelector: (selector: string) => stage.body.querySelector(selector),
  })

  let page: JsonValue = initialPage
  let chats: ChatRow[] = [row(1), row(2), row(3)]
  let models: ModelView[] = [model(1, 'Model A', 'claude'), model(2, 'Model B', 'codex')]
  let isSavingNew = false
  let pendingNew: (() => void) | undefined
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
        <ManyChats
          list={{ chats, in_trash: 0, total: chats.length }}
          models={models}
          accounts={[]}
          starting={{ isSaving: isSavingNew, refused: undefined }}
          opening={{ isSaving: false, refused: undefined }}
          onSearch={() => undefined}
          found={{ words: '', list: { chats, in_trash: 0, total: chats.length } }}
          onSignIn={() => undefined}
          trash="#trash"
          kept={{
            page,
            onKeep: (next) => {
              page = next
              render()
            },
            onSetAside: () => undefined,
          }}
          onNew={(_m, _t, then) => {
            isSavingNew = true
            pendingNew = () => {
              const id = 99
              chats = [...chats, row(id)]
              isSavingNew = false
              render()
              then(id)
              render()
            }
            render()
          }}
          onOwnWindow={(_chat, then) => { then() }}
        >
          {(chat, standing) => (
            <section className="chat" data-chat={chat}>
              <span className="chat-panes">
                <button aria-label="Show sidebar" />
                {standing.panes}
                <button className="icon-button" aria-haspopup="true" aria-label={`More about Chat ${String(chat)}`} />
                {standing.putAway}
              </span>
              <div className="chat-write"><textarea aria-label="Write to Model" /></div>
            </section>
          )}
        </ManyChats>
      )
      rootFiber = mountOrUpdate(el, rootFiber, main, layoutRuns, effectRuns)
      for (const run of layoutRuns) run()
      for (const run of effectRuns) run()
      renderCount = renderCount > before ? 1 : 0
    }
  }

  stage.rerender = render
  render()

  const findButton = (label: string, within: FakeNode = main): FakeNode | undefined => {
    const walk = (node: FakeNode): FakeNode | undefined => {
      if (node.tag === 'button' && node.label === label) return node
      for (const child of node.children) {
        const found = walk(child)
        if (found) return found
      }
      return undefined
    }
    return walk(within)
  }

  return {
    main,
    otherNewChat,
    toasts,
    findButton,
    chatNode: (id: number) => main.querySelector(`[data-stand="${String(id)}"]`),
    tabNode: (id: number) => main.querySelector(`[data-tab="${String(id)}"]`),
    menuReturnTo: (label: string) => menuReturnTos.get(label),
    active: () => stage.active,
    dispatch: win.dispatch,
    pressKey: (key: string, target: FakeNode = stage.active ?? stage.body) => win.pressKey(key, target),
    remoteChange: (by: Change) => {
      const next = by(readPage(page).page)
      page = saves({ ...next, last: [...next.last, crypto.randomUUID()] })
      render()
    },
    setChats: (next: ChatRow[]) => {
      chats = next
      render()
    },
    setModels: (next: ModelView[]) => {
      models = next
      render()
    },
    finishNew: () => {
      const run = pendingNew
      pendingNew = undefined
      run?.()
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
})

test('when another window removes the last shown chat while Arrange has focus, focus goes to this window’s New chat and keys rest', async () => {
  vi.useFakeTimers()
  const ui = mountMany(saves(bringUp(1, null)(empty)), { otherWindowFirst: true })
  const arrange = ui.findButton('Arrange')
  expect(arrange).toBeDefined()
  arrange?.focus()
  expect(ui.active()).toBe(arrange)

  // Arrange menu also returns focus to this window’s New chat if it disappears while open.
  const returnTo = ui.menuReturnTo('Arrange')
  expect(returnTo).toBeDefined()

  ui.remoteChange(putAway(1))
  await flushMicrotasks()

  expect(ui.findButton('Arrange')).toBeUndefined()
  expect(ui.active()).toBe(ui.findButton('New chat'))
  expect(ui.active()).not.toBe(ui.otherNewChat)
  expect(returnTo?.()).toBe(ui.findButton('New chat'))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('pressing “Put it back beside the others” into a narrow column moves focus to More about this chat without resting keys', async () => {
  vi.useFakeTimers()
  const three = beside(3, { side: 'right', of: [2] })(beside(2, { side: 'right', of: [1] })(bringUp(1, null)(empty)))
  const ui = mountMany(saves(fillPage(1)(three)), { room: { width: 1_050, height: 800 } })
  const chat1 = ui.chatNode(1)
  const back = ui.findButton('Put it back beside the others', chat1 ?? ui.main)
  expect(back).toBeDefined()
  back?.focus()
  back?.onPress?.()
  await flushMicrotasks()

  expect(ui.findButton('Put it back beside the others', ui.chatNode(1) ?? ui.main)).toBeUndefined()
  expect(ui.findButton('Fill the page', ui.chatNode(1) ?? ui.main)).toBeUndefined()
  expect(ui.active()).toBe(ui.findButton('More about Chat 1', ui.chatNode(1) ?? ui.main))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(false)
  ui.unmount()
})

test('when FirstChat or one of its model buttons disappears externally, focus recovers and keys rest; starting a chat here does not rest keys', async () => {
  vi.useFakeTimers()
  const ui = mountMany(saves(empty), { otherWindowFirst: true })

  // A single model disappears while its button has focus -> focus moves to “Every model…” and keys rest.
  const modelB = ui.findButton('Model B')
  expect(modelB).toBeDefined()
  modelB?.focus()
  ui.setModels([model(1, 'Model A', 'claude')])
  await flushMicrotasks()
  expect(ui.active()).toBe(ui.findButton('Every model…'))
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)

  // Another window opens a chat while “Every model…” has focus -> focus goes to this window’s main and keys rest.
  ui.remoteChange(bringUp(1, null))
  await flushMicrotasks()
  expect(ui.active()).toBe(ui.main)
  expect(ui.pressKey('Enter').defaultPrevented).toBe(true)
  vi.advanceTimersByTime(PAUSE)

  // Starting a chat from FirstChat here does not rest keys when FirstChat unmounts.
  ui.remoteChange(closeTab(1))
  await flushMicrotasks()
  const modelA = ui.findButton('Model A')
  modelA?.focus()
  modelA?.onPress?.()
  ui.finishNew()
  await flushMicrotasks()
  expect(ui.pressKey('Enter', ui.findButton('New chat')).defaultPrevented).toBe(false)
  ui.unmount()
})

test('clicking a tab while FirstChat has focus does not rest keys when FirstChat unmounts', async () => {
  vi.useFakeTimers()
  const ui = mountMany(saves(putAway(1)(bringUp(1, null)(empty))))

  // Focus on “Every model…”, then click tab 1 (Tab’s mousedown prevents default so focus stays inside FirstChat).
  const every = ui.findButton('Every model…')
  expect(every).toBeDefined()
  every?.focus()
  ui.tabNode(1)?.onPress?.()
  await flushMicrotasks()
  expect(ui.findButton('Every model…')).toBeUndefined()
  expect(ui.pressKey('Enter', ui.findButton('New chat')).defaultPrevented).toBe(false)

  // Same when focus is on a model Offer button inside FirstChat.
  ui.remoteChange(putAway(1))
  await flushMicrotasks()
  vi.advanceTimersByTime(PAUSE)
  const modelA = ui.findButton('Model A')
  expect(modelA).toBeDefined()
  modelA?.focus()
  ui.tabNode(1)?.onPress?.()
  await flushMicrotasks()
  expect(ui.findButton('Model A')).toBeUndefined()
  expect(ui.pressKey('Enter', ui.findButton('New chat')).defaultPrevented).toBe(false)
  ui.unmount()
})

test('a secondary pointerdown on another chat while dragging keeps the carried chat’s name if it goes to the trash', async () => {
  vi.useFakeTimers()
  const two = saves(beside(2, { side: 'right', of: [1] })(bringUp(1, null)(empty)))
  const ui = mountMany(two)

  const tab1 = ui.tabNode(1)
  const tab2 = ui.tabNode(2)
  expect(tab1).not.toBeNull()
  expect(tab2).not.toBeNull()
  tab1?.onPointerDown?.({ clientX: 50, clientY: 20, button: 0 })
  ui.dispatch('pointermove', { clientX: 400, clientY: 300, shiftKey: false })

  // A secondary button press on chat 2’s tab while dragging chat 1 must not overwrite `heldName`.
  tab2?.onPointerDown?.({ clientX: 200, clientY: 20, button: 2 })

  // Chat 1 goes to the trash before any further pointermove.
  ui.setChats([row(2), row(3)])
  await flushMicrotasks()

  expect(ui.toasts).toEqual([{ text: '“Chat 1” isn’t here any more, so nothing was moved.', wrong: true }])
  ui.unmount()
})
