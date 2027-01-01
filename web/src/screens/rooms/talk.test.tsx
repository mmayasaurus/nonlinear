import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { leftOf, type Draft, type Drafting, type Sending } from '../../parts/drafts.ts'
import type { AgentNow, Line, SaidView } from './made-of.ts'
import type { RoomProps } from './rooms.tsx'
import { Room } from './rooms.tsx'
import { RoomTalk } from './talk.tsx'
import { NAMES, WORDS, type GoingAlong } from './write.tsx'

interface CapturedMenu {
  label: string
  returnTo?: (() => HTMLElement | null | undefined) | undefined
  items: { text: string; off?: string | undefined; isDisabled?: boolean | undefined; onAction?: (() => void) | undefined }[]
}

const menus: CapturedMenu[] = []

function textContent(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textContent).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textContent(node.props.children)
  return ''
}

function collectItems(node: ReactNode, into: CapturedMenu['items']) {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) collectItems(child, into)
    return
  }
  if (!isValidElement<{ children?: ReactNode; off?: string; isDisabled?: boolean; onAction?: () => void }>(node)) return
  if (node.type === MockMenuItem) {
    into.push({ text: textContent(node.props.children), off: node.props.off, isDisabled: node.props.isDisabled, onAction: node.props.onAction })
    return
  }
  collectItems(node.props.children, into)
}

function MockMenuItem() {
  return null
}

vi.mock('../../parts/menu.tsx', () => ({
  Menu({ label, returnTo, children }: { label: string; returnTo?: () => HTMLElement | null | undefined; children: ReactNode }) {
    const items: CapturedMenu['items'] = []
    collectItems(children, items)
    menus.push({ label, returnTo, items })
    return null
  },
  MenuSection({ children }: { children: ReactNode }) {
    return <>{children}</>
  },
  MenuRule() {
    return null
  },
  MenuItem: MockMenuItem,
}))

const captured: { send?: (() => void) | undefined } = {}
const clearSend = () => { captured.send = undefined }

vi.mock('../../parts/button.tsx', async (original) => {
  const actual = await original<typeof import('../../parts/button.tsx')>()
  return {
    ...actual,
    Button(props: Parameters<typeof actual.Button>[0]) {
      if (props.label === 'Send' && 'onPress' in props) captured.send = props.onPress as (() => void) | undefined
      return actual.Button(props)
    },
  }
})

const quiet: Sending = { isSaving: false, refused: undefined }
const agentA: AgentNow = {
  id: 1, name: 'agent-a', family: 'Claude', portrait: null, shift: { working: ['TST-14'] },
  stuck: null, waiting_on_you: false, checks: null, leads: null, finished_at: null, used_up: null,
}

function makeDrafts(initial: Record<string, string> = {}): Drafting {
  let drafts: Record<string, Draft> = Object.fromEntries(Object.entries(initial).map(([k, text]) => [k, { from: '', text }]))
  return {
    get drafts() { return drafts },
    write(name, text) { drafts = { ...drafts, [name]: { from: drafts[name]?.from ?? '', text } } },
    putAway(name, sent) {
      const left = leftOf(name, drafts[name], sent)
      if (left) drafts = { ...drafts, [name]: left }
      else this.throwAway(name)
    },
    throwAway(name) { drafts = Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name)) },
  }
}

function makeSaid(id: number, more: Partial<SaidView> = {}): SaidView {
  return {
    id: { message: id }, by: 'agent-a', at: 1_700_000_000_000 + id * 1000, text: `Message ${String(id)}`,
    outside: false, answers: null, names: [], files: [], became: [], settled: null, opened_again: null, ...more,
  }
}

function makeRoomProps(more: Partial<RoomProps> = {}): RoomProps {
  return {
    here: { room: 'everyone', name: 'Everyone', agents: [agentA], holder: undefined, status: undefined, hasCircle: false },
    others: [],
    owner: 'Owner',
    page: { lines: [{ said: makeSaid(1) }], more: false },
    circle: null,
    writing: makeDrafts(),
    saying: quiet,
    files: [],
    settling: {},
    leaving: quiet,
    issue: () => undefined,
    fileHref: (file) => `#file-${String(file.id)}`,
    madeHref: (made) => `#${JSON.stringify(made)}`,
    useAllDrafts: () => [],
    useUnsaved: () => [],
    write: () => undefined,
    question: () => null,
    onSay: () => undefined,
    onAddFiles: () => undefined,
    onLeaveOut: () => undefined,
    onSettle: () => undefined,
    onEarlier: () => undefined,
    onSeen: () => undefined,
    onLeaveCircle: () => undefined,
    onCopyLine: () => undefined,
    onCopyLink: () => undefined,
    onMake: () => undefined,
    onHideSettled: () => undefined,
    ...more,
  }
}

test('an unsettled root talk has “Resolve” in its menu, and an answer does not', () => {
  menus.length = 0
  const onSettle = vi.fn()
  const lines: Line[] = [
    { said: makeSaid(1) },
    { said: makeSaid(2, { answers: { message: 1 } }) },
  ]
  renderToStaticMarkup(<RoomTalk {...makeRoomProps({ page: { lines, more: false }, onSettle })} />)

  expect(menus).toHaveLength(2)
  const rootMenu = menus[0]
  const answerMenu = menus[1]
  const settle = rootMenu?.items.find((item) => item.text === 'Resolve')
  expect(settle).toBeDefined()
  expect(answerMenu?.items.find((item) => item.text === 'Resolve')).toBeUndefined()

  settle?.onAction?.()
  expect(onSettle).toHaveBeenCalledExactlyOnceWith({ message: 1 }, true, expect.any(Function))
})

test('“Resolve” in the menu carries off while Nonlinear does not answer, and is disabled while busy', () => {
  menus.length = 0
  const onSettle = vi.fn()
  renderToStaticMarkup(
    <RoomTalk
      {...makeRoomProps({
        page: { lines: [{ said: makeSaid(1) }], more: false },
        off: 'Not while Nonlinear doesn’t answer',
        settling: { m1: { isSaving: true, refused: undefined } },
        onSettle,
      })}
    />,
  )
  const settle = menus[0]?.items.find((item) => item.text === 'Resolve')
  expect(settle?.off).toBe('Not while Nonlinear doesn’t answer')
  expect(settle?.isDisabled).toBe(true)
  settle?.onAction?.()
  expect(onSettle).not.toHaveBeenCalled()
})

test('selected files are passed on to onSay, including for a file-only message', () => {
  const files: GoingAlong[] = [{ key: 'log.txt 5001', name: 'log.txt', state: 'here' }]
  const onSay = vi.fn()
  clearSend()
  renderToStaticMarkup(<RoomTalk {...makeRoomProps({ writing: makeDrafts({ [WORDS]: 'See this' }), files, onSay })} />)
  captured.send?.()
  expect(onSay).toHaveBeenCalledExactlyOnceWith(
    { room: 'everyone', text: 'See this', names: [], answers: null },
    ['log.txt 5001'],
    expect.any(Function),
  )

  const onSayOnlyFile = vi.fn()
  clearSend()
  renderToStaticMarkup(<RoomTalk {...makeRoomProps({ writing: makeDrafts(), files, onSay: onSayOnlyFile })} />)
  captured.send?.()
  expect(onSayOnlyFile).toHaveBeenCalledExactlyOnceWith(
    { room: 'everyone', text: '', names: [], answers: null },
    ['log.txt 5001'],
    expect.any(Function),
  )
})

test('a late send keeps a mention at the same distance from the end of a new draft', () => {
  const writing = makeDrafts({ [WORDS]: '@agent-a', [NAMES]: '8\tcrew 1' })
  const onSay = vi.fn<RoomProps['onSay']>()
  clearSend()
  renderToStaticMarkup(<RoomTalk {...makeRoomProps({ writing, onSay })} />)
  captured.send?.()
  const saved = onSay.mock.calls[0]?.[2]
  if (!saved) throw new Error('The room did not send the message.')
  writing.write(WORDS, 'Ask @agent-a')
  saved('Ask @agent-a')
  expect(writing.drafts[WORDS]?.text).toBe('Ask @agent-a')
  expect(writing.drafts[NAMES]?.text).toBe('8\tcrew 1')
})

test('a file-only owner message shows its file without an empty text bubble', () => {
  const fileOnly = makeSaid(10, {
    by: 'owner',
    text: '',
    files: [{ id: 5, name: 'import-log.txt', version: 1, newest: 1, outside: false }],
  })
  const html = renderToStaticMarkup(<RoomTalk {...makeRoomProps({ page: { lines: [{ said: fileOnly }], more: false } })} />)
  expect(html).toContain('import-log.txt')
  expect(html).not.toContain('room-own-ground')
})

test('Room and RoomTalk key their inner state by room so switching rooms cannot mix them up', () => {
  const propsA = makeRoomProps({ here: { room: 'everyone', name: 'Everyone', agents: [agentA], holder: undefined, status: undefined, hasCircle: false } })
  const propsB = makeRoomProps({ here: { room: { project: 1 }, name: 'Claims', agents: [agentA], holder: undefined, status: undefined, hasCircle: false } })

  let talkA: ReactElement | undefined
  let talkB: ReactElement | undefined
  let roomA: ReactElement | undefined
  let roomB: ReactElement | undefined
  function Inspect() {
    talkA = RoomTalk(propsA) as ReactElement
    talkB = RoomTalk(propsB) as ReactElement
    roomA = Room(propsA) as ReactElement
    roomB = Room(propsB) as ReactElement
    return null
  }
  renderToStaticMarkup(<Inspect />)

  expect(talkA?.key).toBe('room-everyone')
  expect(talkB?.key).toBe('room-project-1')
  expect(roomA?.key).toBe('room-everyone')
  expect(roomB?.key).toBe('room-project-1')
})

test('a message menu returns focus to its own room’s scroll box, not the first one in the document', () => {
  menus.length = 0
  const queried = vi.fn(() => null)
  const originalDocument = globalThis.document
  Object.defineProperty(globalThis, 'document', { value: { querySelector: queried }, configurable: true })
  try {
    renderToStaticMarkup(<RoomTalk {...makeRoomProps({ page: { lines: [{ said: makeSaid(1) }], more: false } })} />)
    menus[0]?.returnTo?.()
    expect(queried).not.toHaveBeenCalled()
  } finally {
    Object.defineProperty(globalThis, 'document', { value: originalDocument, configurable: true })
  }
})
