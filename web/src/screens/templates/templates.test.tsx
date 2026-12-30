import { isValidElement, useState, type EffectCallback, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { Draft } from '../../parts/drafts.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { InPlace } from './in-place.tsx'
import type { TemplateView } from './made-of.ts'
import { emptyShape } from './words.ts'

const effects: EffectCallback[] = []
const cleanups: (() => void)[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { effects.push(start) },
  useEffectEvent: (act: unknown) => act,
}))

interface MockToast {
  text: string
  note?: string
  wrong?: boolean
  stays?: boolean
  onlyWayBack?: boolean
  action?: { name: string; icon?: string; onPress: () => void }
  onGone?: () => void
}
const toasts: MockToast[] = []
const activeToasts = new Set<MockToast>()
vi.mock('../../parts/toast.tsx', () => ({
  toast: (message: MockToast) => {
    toasts.push(message)
    activeToasts.add(message)
    return () => {
      if (!activeToasts.delete(message)) return
      message.onGone?.()
    }
  },
}))

const { Templates } = await import('./templates.tsx')

const [firstTeam] = known.teams
if (!firstTeam) throw new Error('The made-up things have no team.')
const team: TeamView = firstTeam

const items: TemplateView[] = [
  { id: 1, name: 'Found on the way', default_for: 'agents', used: 2, body: { issue: { ...emptyShape, title: 'First' } } },
  { id: 2, name: 'Bug', default_for: 'nobody', used: 1, body: { issue: { ...emptyShape, kind: 'bug' } } },
]

function findOnTrash(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findOnTrash(child)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ template?: TemplateView; onTrash?: () => void; children?: ReactNode }>(node)) return undefined
  if (node.props.template && typeof node.props.onTrash === 'function') return node.props.onTrash
  return findOnTrash(node.props.children)
}

function flush() {
  for (const stop of cleanups.splice(0)) stop()
  for (const start of effects.splice(0)) {
    const stop = start()
    if (typeof stop === 'function') cleanups.push(stop)
  }
}

afterEach(() => {
  for (const stop of cleanups.splice(0)) stop()
  effects.length = 0
  vi.unstubAllGlobals()
})

function runTrash(switchTo: number | null) {
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let sent = false

  function Screen() {
    const [open, setOpen] = useState<number | null>(1)
    const tree = Templates({
      team,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates: items,
      open,
      onOpen: setOpen,
      onSave: () => Promise.resolve(),
      onNew: () => Promise.resolve(3),
      onTrash: () => new Promise<void>((_yes, no) => { refuse = no }),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    flush()
    if (!sent) {
      sent = true
      const onTrash = findOnTrash(tree)
      if (!onTrash) throw new Error('OneTemplate.onTrash not found.')
      onTrash()
      if (switchTo !== null) setOpen(switchTo)
    }
    return null
  }

  renderToStaticMarkup(<Screen />)
  return {
    refuse: async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (!refuse) throw new Error('onTrash was not called.')
      refuse(new Error('Refused.'))
      await new Promise((resolve) => setTimeout(resolve, 0))
    },
  }
}

test('a refusal to trash a template shows a toast when another template is open by then', async () => {
  const { refuse } = runTrash(2)
  await refuse()
  expect(toasts).toEqual([{ text: '“Found on the way” isn’t in the trash.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to trash a template shows no duplicate toast while that template is still open', async () => {
  const { refuse } = runTrash(null)
  await refuse()
  expect(toasts).toEqual([])
})

function findEl<P>(node: ReactNode, match: (element: ReactElement<P>) => boolean): ReactElement<P> | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findEl(child, match)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<P & { children?: ReactNode }>(node)) return undefined
  if (match(node as ReactElement<P>)) return node as ReactElement<P>
  return findEl(node.props.children, match)
}

function runInPlaceTitle(mode: 'visible' | 'drop-draft' | 'editing') {
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let stage = 0

  function Screen() {
    const [drafts, setDrafts] = useState<Record<string, Draft>>({ Title: { from: 'First', text: 'Second' } })
    const tree = Templates({
      team,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates: items,
      open: 1,
      onOpen: () => undefined,
      onSave: () => new Promise<void>((_yes, no) => { refuse = no }),
      onNew: () => Promise.resolve(3),
      onTrash: () => Promise.resolve(),
      useDrafts: () => ({ drafts, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const one = findEl<{ template?: TemplateView }>(tree, (el) => el.props.template?.id === 1)
    let onSaveTitle: ((from: string, to: string, then: () => void) => void) | undefined
    let onWritingTitle: ((isWriting: boolean) => void) | undefined
    if (one && typeof one.type === 'function') {
      const oneTree = (one.type as (props: unknown) => ReactNode)(one.props)
      const shapeEl = findEl<{ shape?: unknown }>(oneTree, (el) => el.props.shape !== undefined)
      if (shapeEl && typeof shapeEl.type === 'function') {
        const shapeTree = (shapeEl.type as (props: unknown) => ReactNode)(shapeEl.props)
        const titleEl = findEl<{
          label?: string
          onSave?: (from: string, to: string, then: () => void) => void
          onWriting?: (isWriting: boolean) => void
        }>(
          shapeTree,
          (el) => el.type === InPlace && el.props.label === 'Title',
        )
        onSaveTitle = titleEl?.props.onSave
        onWritingTitle = titleEl?.props.onWriting
      }
    }
    flush()
    if (stage === 0) {
      stage = 1
      if (!onSaveTitle) throw new Error('InPlace Title.onSave not found.')
      onSaveTitle('First', 'Second', () => undefined)
      if (mode === 'drop-draft') setDrafts({})
      if (mode === 'editing') onWritingTitle?.(true)
    }
    return null
  }

  renderToStaticMarkup(<Screen />)
  return async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (!refuse) throw new Error('onSave was not called.')
    refuse(new Error('Refused.'))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

test('a refusal to save a template field shows a toast if its draft goes away before the answer comes', async () => {
  const refuse = runInPlaceTitle('drop-draft')
  await refuse()
  expect(toasts).toEqual([{ text: '“Found on the way” wasn’t changed.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to save a template field shows a toast if the field is being edited when the answer comes', async () => {
  const refuse = runInPlaceTitle('editing')
  await refuse()
  expect(toasts).toEqual([{ text: '“Found on the way” wasn’t changed.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to save a template field shows no duplicate toast while its draft stays visible', async () => {
  const refuse = runInPlaceTitle('visible')
  await refuse()
  expect(toasts).toEqual([])
})

test('a refusal to add a template shows a toast when the name is cleared while its popover stays open', async () => {
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let stage = 0

  function Screen() {
    const [drafts, setDrafts] = useState<Record<string, Draft>>({ Name: { from: '', text: 'Question' } })
    const tree = Templates({
      team,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates: items,
      open: 1,
      onOpen: () => undefined,
      onSave: () => Promise.resolve(),
      onNew: () => new Promise<number>((_yes, no) => { refuse = no }),
      onTrash: () => Promise.resolve(),
      useDrafts: () => ({ drafts, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const nav = findEl<{ className?: string; children?: ReactNode }>(tree, (el) => el.props.className === 'templates-list')
    const newEl = findEl<{ onNew?: unknown }>(nav, (el) => typeof el.type === 'function' && typeof el.props.onNew === 'function')
    let ask: { onOpenChange?: (open: boolean) => void; onDone?: () => void } | undefined
    if (newEl && typeof newEl.type === 'function') {
      const askEl = (newEl.type as (props: unknown) => ReactNode)(newEl.props)
      if (isValidElement<{ onOpenChange?: (open: boolean) => void; onDone?: () => void }>(askEl)) ask = askEl.props
    }
    flush()
    if (stage === 0) {
      stage = 1
      ask?.onOpenChange?.(true)
    } else if (stage === 1) {
      stage = 2
      ask?.onDone?.()
      setDrafts({ Name: { from: '', text: '' } })
    }
    return null
  }

  renderToStaticMarkup(<Screen />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (!refuse) throw new Error('onNew was not called.')
  refuse(new Error('Refused.'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(toasts).toEqual([{ text: '“Question” wasn’t added.', note: 'Refused.', wrong: true, stays: true }])
})

test('a refusal to rename a template shows a toast when the name is cleared while its popover stays open', async () => {
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  let refuse: ((why: Error) => void) | undefined
  let stage = 0

  function Screen() {
    const [drafts, setDrafts] = useState<Record<string, Draft>>({ Name: { from: 'Found on the way', text: 'Mine' } })
    const tree = Templates({
      team,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates: items,
      open: 1,
      onOpen: () => undefined,
      onSave: () => new Promise<void>((_yes, no) => { refuse = no }),
      onNew: () => Promise.resolve(3),
      onTrash: () => Promise.resolve(),
      useDrafts: () => ({ drafts, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const one = findEl<{ template?: TemplateView }>(tree, (el) => el.props.template?.id === 1)
    let ask: { onOpenChange?: (open: boolean) => void; onDone?: () => void } | undefined
    if (one && typeof one.type === 'function') {
      const oneTree = (one.type as (props: unknown) => ReactNode)(one.props)
      const nameAsk = findEl<{ title?: string; onOpenChange?: (open: boolean) => void; onDone?: () => void }>(
        oneTree,
        (el) => el.props.title === 'What is it called?' && typeof el.props.onDone === 'function',
      )
      ask = nameAsk?.props
    }
    flush()
    if (stage === 0) {
      stage = 1
      ask?.onOpenChange?.(true)
    } else if (stage === 1) {
      stage = 2
      ask?.onDone?.()
      setDrafts({ Name: { from: 'Found on the way', text: '' } })
    }
    return null
  }

  renderToStaticMarkup(<Screen />)
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (!refuse) throw new Error('onSave was not called.')
  refuse(new Error('Refused.'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(toasts).toEqual([{ text: '“Found on the way” wasn’t renamed.', note: 'Refused.', wrong: true, stays: true }])
})

test('removing sub-issues marks the toast as the only way back and consolidates successive removals in place', async () => {
  toasts.length = 0
  activeToasts.clear()
  effects.length = 0
  cleanups.length = 0
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)

  const partA = { ...emptyShape, title: 'First part', priority: 1 }
  const partB = { ...emptyShape, title: 'Second part', priority: 2 }
  const partC = { ...emptyShape, title: 'Third part', priority: 3 }
  const bugPart = { ...emptyShape, title: 'Bug detail', priority: 4 }
  let currentTemplates: TemplateView[] = [
    { id: 1, name: 'Found on the way', default_for: 'agents', used: 2, body: { issue: { ...emptyShape, parts: [partA, partB, partC] } } },
    { id: 2, name: 'Bug', default_for: 'nobody', used: 1, body: { issue: { ...emptyShape, parts: [bugPart] } } },
  ]
  const saved: TemplateView[] = []
  let onGoneOne: ((gone: readonly { part: typeof partA; at: number }[]) => void) | undefined
  let openId = 1

  function Screen() {
    const tree = Templates({
      team,
      tabs: [],
      known,
      types: ['bug'],
      estimates: [],
      templates: currentTemplates,
      open: openId,
      onOpen: (next) => { if (next !== null) openId = next },
      onSave: (next) => {
        saved.push(next)
        currentTemplates = currentTemplates.map((one) => (one.id === next.id ? next : one))
        return Promise.resolve()
      },
      onNew: () => Promise.resolve(3),
      onTrash: () => Promise.resolve(),
      useDrafts: () => ({ drafts: {}, write: () => undefined, putAway: () => undefined, throwAway: () => undefined }),
      useAllDrafts: () => [],
      write: () => undefined,
    })
    const one = findEl<{ template?: TemplateView; onGone?: (gone: readonly { part: typeof partA; at: number }[]) => void }>(
      tree,
      (el) => el.props.template?.id === openId && typeof el.props.onGone === 'function',
    )
    onGoneOne = one?.props.onGone
    flush()
    return null
  }

  let trigger: ((step: number) => void) | undefined
  function Harness() {
    const [step, setStep] = useState(0)
    trigger = setStep
    Screen()
    if (step === 0) {
      // Remove First part (index 0) -> leaves [B, C].
      currentTemplates = currentTemplates.map((one) => (one.id === 1 && 'issue' in one.body ? { ...one, body: { issue: { ...one.body.issue, parts: [partB, partC] } } } : one))
      onGoneOne?.([{ part: partA, at: 0 }])
      setStep(1)
    } else if (step === 1) {
      // Remove Third part (now at index 1 in [B, C]) -> leaves [B].
      currentTemplates = currentTemplates.map((one) => (one.id === 1 && 'issue' in one.body ? { ...one, body: { issue: { ...one.body.issue, parts: [partB] } } } : one))
      onGoneOne?.([{ part: partC, at: 1 }])
      setStep(2)
    } else if (step === 2) {
      // Also remove a sub-issue from template 2 while the message is still showing.
      openId = 2
      setStep(3)
    } else if (step === 3) {
      currentTemplates = currentTemplates.map((one) => (one.id === 2 && 'issue' in one.body ? { ...one, body: { issue: { ...one.body.issue, parts: [] } } } : one))
      onGoneOne?.([{ part: bugPart, at: 0 }])
      setStep(4)
    }
    return null
  }

  renderToStaticMarkup(<Harness />)
  expect(trigger).toBeDefined()
  // Only one protected message stays active at a time, and every emission carries onlyWayBack.
  expect(toasts).toHaveLength(3)
  expect(toasts.every((one) => one.onlyWayBack === true)).toBe(true)
  expect(toasts[1]?.text).toBe('The sub-issues “First part” and “Third part” are gone from “Found on the way”')
  expect(activeToasts.size).toBe(1)
  const [current] = [...activeToasts]
  if (!current) throw new Error('Expected active toast.')
  expect(current.text).toBe('The sub-issues “First part”, “Third part” and “Bug detail” are gone')
  expect(current.action?.name).toBe('Undo')

  // Pressing Undo brings all removed sub-issues back into their original places on both templates.
  activeToasts.delete(current)
  current.onGone?.()
  current.action?.onPress()
  await new Promise((resolve) => setTimeout(resolve, 0))

  const one = currentTemplates.find((t) => t.id === 1)
  const two = currentTemplates.find((t) => t.id === 2)
  expect(one && 'issue' in one.body ? one.body.issue.parts : []).toEqual([partA, partB, partC])
  expect(two && 'issue' in two.body ? two.body.issue.parts : []).toEqual([bugPart])
  // Template 1 was restored in one save rather than two conflicting saves.
  expect(saved.filter((t) => t.id === 1)).toHaveLength(1)

  // A removal after the previous Undo toast has gone starts a fresh message.
  onGoneOne?.([{ part: bugPart, at: 0 }])
  expect(toasts.at(-1)?.text).toBe('The sub-issue “Bug detail” is gone from “Bug”')
  expect(toasts.at(-1)?.onlyWayBack).toBe(true)
})
