import { FakeNode, fakeWindow, mountOrUpdate, stage, unmountFiber, type Fiber } from '../../../scripts/chat-render.ts'
import { use, type ReactNode, type Ref } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { PAUSE, useGoesAway } from '../../parts/hanging.ts'
import { ChatLeaving } from './keeps-focus.tsx'
import { bringUp, empty, intoWindow, saves } from '../../parts/panes/layout.ts'
import { OwnWindow } from './own-window.tsx'

vi.mock('../../parts/button.tsx', () => ({
  Button: ({ children, onPress, ref, label }: { children?: ReactNode; onPress?: () => void; ref?: Ref<HTMLButtonElement>; label?: string }) => (
    <button ref={ref} aria-label={label ?? (typeof children === 'string' ? children : '')} onClick={onPress}>{children}</button>
  ),
  IconButton: ({ label, onPress, ref }: { label: string; onPress?: () => void; ref?: Ref<HTMLButtonElement> }) => (
    <button ref={ref} aria-label={label} onClick={onPress} />
  ),
}))

vi.mock('../../parts/empty.tsx', () => ({
  Empty: ({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) => (
    <div className="empty" aria-label={title}>{children}{actions}</div>
  ),
}))

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

const flushAll = async () => {
  await flushMicrotasks()
}

function ChatStandIn({ panes, isTrashing }: { panes: ReactNode; isTrashing: boolean }) {
  const leaving = use(ChatLeaving)
  const section = useGoesAway<HTMLElement>(leaving?.returnTo, () => isTrashing || (leaving?.isOwn?.() ?? false))
  return (
    <section ref={section} className="chat">
      {panes}
      <div className="chat-write">
        <textarea aria-label="Write to Model" />
      </div>
    </section>
  )
}

function mountOwnWindow(initial: JsonValue, { withChat = false, refuses = false } = {}) {
  const win = fakeWindow()
  stage.body = new FakeNode('body')
  stage.body.isConnected = true
  const main = new FakeNode('main')
  stage.body.append(main)
  const outside = new FakeNode('button')
  outside.label = 'Outside'
  stage.body.append(outside)
  stage.active = stage.body

  vi.stubGlobal('window', win)
  vi.stubGlobal('HTMLElement', FakeNode)
  vi.stubGlobal('Element', FakeNode)
  vi.stubGlobal('HTMLTextAreaElement', function FakeTextArea() { /* marker */ })
  vi.stubGlobal('HTMLInputElement', function FakeInput() { /* marker */ })
  vi.stubGlobal('document', {
    body: stage.body,
    get activeElement() { return stage.active },
    querySelector: (selector: string) => stage.body.querySelector(selector),
  })

  let page: JsonValue = initial
  let isTrashed = false
  let rootFiber: Fiber | undefined

  const render = () => {
    const layoutRuns: (() => void)[] = []
    const effectRuns: (() => void)[] = []
    const el = (
      <OwnWindow
        chat={1}
        kept={{
          page,
          onKeep: (next) => {
            if (refuses) return
            page = next
            render()
          },
          onSetAside: () => undefined,
        }}
      >
        {(panes) =>
          isTrashed ? null : withChat ? (
            <ChatStandIn panes={panes} isTrashing={false} />
          ) : (
            <section className="chat">
              {panes}
              <div className="chat-write">
                <textarea aria-label="Write to Model" />
              </div>
            </section>
          )}
      </OwnWindow>
    )
    rootFiber = mountOrUpdate(el, rootFiber, main, layoutRuns, effectRuns)
    for (const run of layoutRuns) run()
    for (const run of effectRuns) run()
  }

  stage.rerender = render
  render()

  const findButton = (label: string): FakeNode | undefined => {
    const walk = (node: FakeNode): FakeNode | undefined => {
      if (node.tag === 'button' && node.label === label) return node
      for (const child of node.children) {
        const found = walk(child)
        if (found) return found
      }
      return undefined
    }
    return walk(main)
  }

  return {
    main,
    outside,
    textarea: () => main.querySelector('.chat-write textarea'),
    putBackButton: () => findButton('Put it back into the big window'),
    showHereButton: () => findButton('Show it here'),
    active: () => stage.active,
    pressKey: (key: string, target: FakeNode = stage.active ?? stage.body) => win.pressKey(key, target),
    setRemotePage: (next: JsonValue) => {
      page = next
      render()
    },
    trashChat: () => {
      isTrashed = true
      render()
    },
    unmount: () => {
      stage.active = stage.body
      if (rootFiber) unmountFiber(rootFiber)
      rootFiber = undefined
    },
  }
}

const inOwnWindow = saves(intoWindow(1)(bringUp(1, null)(empty)))
const inBigWindow = saves({ ...bringUp(1, null)(empty), last: ['from-big-window'] })
const backInOwnWindow = saves({ ...intoWindow(1)(bringUp(1, null)(empty)), last: ['from-other-window'] })

afterEach(async () => {
  await flushAll()
  if (vi.isFakeTimers()) vi.advanceTimersByTime(PAUSE)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  stage.rerender = undefined
})

test('when focus is outside OwnWindow, an external location change neither steals focus nor rests keys', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow)

  app.outside.focus()
  expect(app.active()).toBe(app.outside)

  app.setRemotePage(inBigWindow)
  await flushAll()

  expect(app.active()).toBe(app.outside)
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})

test('trashing a focused chat in its own window moves focus to main and rests keys', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow, { withChat: true })
  app.textarea()?.focus()
  expect(app.active()).toBe(app.textarea())
  app.trashChat()
  await flushAll()
  expect(app.active()).toBe(app.main)
  expect(app.pressKey('Enter').defaultPrevented).toBe(true)
  app.unmount()
})

test('pointer clicks when activeElement is body still move focus to the next control without resting keys', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow, { withChat: true })
  expect(app.active()).toBe(stage.body)

  app.putBackButton()?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.showHereButton())
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)

  // Reset activeElement to body as Safari may on a mouse click.
  stage.body.focus()
  app.showHereButton()?.onPress?.()
  await flushAll()
  expect(app.active()).toBe(app.textarea())
  expect(app.pressKey('Enter').defaultPrevented).toBe(false)
  app.unmount()
})

test('after a press that led to nothing, a move by another window is not taken for one of this window', async () => {
  vi.useFakeTimers()
  const app = mountOwnWindow(inOwnWindow, { refuses: true })
  const putBack = app.putBackButton()
  putBack?.focus()
  putBack?.onPress?.()
  await flushAll()
  expect(app.showHereButton()).toBeUndefined()
  vi.advanceTimersByTime(1)

  // Whoever is somewhere else stays there.
  app.outside.focus()
  app.setRemotePage(inBigWindow)
  await flushAll()
  expect(app.active()).toBe(app.outside)

  // And whoever is in this window sees it first.
  app.showHereButton()?.focus()
  app.showHereButton()?.onPress?.()
  await flushAll()
  vi.advanceTimersByTime(1)
  app.setRemotePage(backInOwnWindow)
  await flushAll()
  expect(app.active()).toBe(app.textarea())
  expect(app.pressKey('Enter', app.putBackButton()).defaultPrevented).toBe(true)
  app.unmount()
})
