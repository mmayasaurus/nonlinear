import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { after, movedRows, overFlow, overRows, past, running } from '../../gallery/planning-samples.ts'
import type { Button as RealButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { usualView } from '../issues/view.ts'
import { CycleOver } from './over.tsx'

let slots: unknown[] = []
let at = 0
let effects: (() => void)[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useState<T>(init: T | (() => T)): [T, (to: T | ((now: T) => T)) => void] {
    const i = at++
    if (i >= slots.length) slots.push(typeof init === 'function' ? (init as () => T)() : init)
    return [
      slots[i] as T,
      (to) => { slots[i] = typeof to === 'function' ? (to as (now: T) => T)(slots[i] as T) : to },
    ]
  },
  useRef<T>(init: T) {
    const i = at++
    if (i >= slots.length) slots.push({ current: init })
    return slots[i] as { current: T }
  },
  useEffect(fn: () => void) {
    effects.push(fn)
  },
}))

vi.mock('../issues/issues.tsx', () => ({
  Issues({ above }: { above?: ReactNode }) {
    return <>{above}</>
  },
}))

let isOwn: ((key: string) => boolean) | undefined
vi.mock('../../parts/lines.ts', async (original) => {
  const real = await original<typeof import('../../parts/lines.ts')>()
  return {
    ...real,
    useNextLine(own?: (key: string) => boolean) {
      isOwn = own
      return () => undefined
    },
  }
})

const buttons = new Map<string, () => void>()
vi.mock('../../parts/button.tsx', async (original) => {
  const real = await original<typeof import('../../parts/button.tsx')>()
  return {
    ...real,
    Button(props: ComponentProps<typeof RealButton>) {
      const name = props.label ?? (typeof props.children === 'string' ? props.children : '')
      if (name && 'onPress' in props && typeof props.onPress === 'function') {
        buttons.set(name, props.onPress as () => void)
      }
      return <button type="button">{props.children}</button>
    },
  }
})

const noop = () => undefined
const draw = (element: ReactNode) => {
  at = 0
  effects = []
  buttons.clear()
  const html = renderToStaticMarkup(element)
  for (const run of effects) run()
  return html
}
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  slots = []
  at = 0
  effects = []
  isOwn = undefined
  buttons.clear()
})

test('Moved tracks Take it out again per issue so a refused take-out does not count as the owner’s doing', async () => {
  const latest = past[0]?.cycle
  expect(latest).toBeDefined()
  if (!latest) return
  let settle!: { yes: () => void; no: (why: unknown) => void }
  const onTakeOut = vi.fn(() => new Promise<void>((yes, no) => { settle = { yes, no } }))
  let rows = movedRows
  const view = () => (
    <CycleOver
      nowHref="#now"
      nextHref="#next"
      finishedHref="#finished"
      cycle={latest}
      past={past}
      cycleHref={(id) => `#cycle-${String(id)}`}
      running={running}
      next={after}
      flow={overFlow}
      moved={{ to: running, issues: movedRows.map(({ id }) => id), rows }}
      canceled={[]}
      reopened={[]}
      issues={{
        label: 'Issues of this cycle',
        kept: 'Kept for this team',
        rows: overRows,
        known,
        view: usualView,
        onView: noop,
        usual: usualView,
        empty: <Empty title="None" icon="cycle" />,
        onOpen: noop,
        onEdit: noop,
        onTrash: noop,
        onSearchEverything: noop,
      }}
      issueHref={(id) => `#${id}`}
      onTakeOut={onTakeOut}
      today="2026-12-16"
      onShow={noop}
      onShowIssues={noop}
    />
  )

  draw(view())
  expect(isOwn).toBeTypeOf('function')
  expect(isOwn?.('TST-15')).toBe(false)

  buttons.get('Take it out again: TST-15')?.()
  expect(isOwn?.('TST-15')).toBe(true)
  expect(isOwn?.('TST-12')).toBe(false)

  // Refused: no longer the owner's doing.
  await Promise.resolve()
  settle.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.('TST-15')).toBe(false)

  // Accepted: stays the owner's doing until the row is gone.
  buttons.get('Take it out again: TST-15')?.()
  await Promise.resolve()
  settle.yes()
  await flush()
  expect(isOwn?.('TST-15')).toBe(true)

  // Once the row has left the list and the effect cleans up, a later external removal is not exempt.
  rows = movedRows.filter(({ id }) => id !== 'TST-15')
  draw(view())
  // The list asks right after it was drawn.
  expect(isOwn?.('TST-15')).toBe(true)
  await flush()
  expect(isOwn?.('TST-15')).toBe(false)
})
