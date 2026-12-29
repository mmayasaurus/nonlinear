import { isValidElement, useState, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { TemplateView } from './made-of.ts'
import { emptyShape } from './words.ts'

const effects: EffectCallback[] = []
const cleanups: (() => void)[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useLayoutEffect: (start: EffectCallback) => { effects.push(start) },
}))

const toasts: unknown[] = []
vi.mock('../../parts/toast.tsx', () => ({
  toast: (message: unknown) => {
    toasts.push(message)
    return () => undefined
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

function runTrash(switchTo: number | null) {
  toasts.length = 0
  effects.length = 0
  cleanups.length = 0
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
