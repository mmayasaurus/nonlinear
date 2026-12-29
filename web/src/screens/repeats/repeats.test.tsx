import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { crew, repeats as sampleRepeats, templates } from '../../gallery/planning-samples.ts'
import type { Menu as RealMenu, MenuItem as RealMenuItem } from '../../parts/menu.tsx'
import type { Switch as RealSwitch } from '../../parts/tick.tsx'
import { Repeats } from './repeats.tsx'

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

let currentMenu = ''
const menuActions = new Map<string, () => void>()
vi.mock('../../parts/menu.tsx', async (original) => {
  const real = await original<typeof import('../../parts/menu.tsx')>()
  return {
    ...real,
    Menu(props: ComponentProps<typeof RealMenu>) {
      currentMenu = props.label
      return <div>{props.children}</div>
    },
    MenuItem(props: ComponentProps<typeof RealMenuItem>) {
      const name = typeof props.children === 'string' ? props.children : ''
      if (name && props.onAction) menuActions.set(`${currentMenu}::${name}`, props.onAction)
      return <div>{props.children}</div>
    },
  }
})

const switches = new Map<string, (to: boolean) => void>()
vi.mock('../../parts/tick.tsx', async (original) => {
  const real = await original<typeof import('../../parts/tick.tsx')>()
  return {
    ...real,
    Switch(props: ComponentProps<typeof RealSwitch>) {
      if (props.onChange) switches.set(props.label, props.onChange)
      return <div />
    },
  }
})

vi.mock('../../parts/button.tsx', async (original) => {
  const real = await original<typeof import('../../parts/button.tsx')>()
  return {
    ...real,
    MayBeOff({ children }: { children?: ReactNode }) {
      return <button type="button">{children}</button>
    },
  }
})

const draw = (element: ReactNode) => {
  at = 0
  effects = []
  menuActions.clear()
  switches.clear()
  const html = renderToStaticMarkup(element)
  for (const run of effects) run()
  return html
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve()
}

beforeEach(() => {
  slots = []
  at = 0
  effects = []
  isOwn = undefined
  menuActions.clear()
  switches.clear()
})

const tabs = [{ id: 'general', name: 'General', href: '#general' }]

test('Repeats tracks Put it in the trash per line, and keeps refusals, switches and Make one now as not removing it', async () => {
  let settleTrash!: { yes: () => void; no: (why: unknown) => void }
  const onTrash = vi.fn(() => new Promise<void>((yes, no) => { settleTrash = { yes, no } }))
  const onTurn = vi.fn(() => Promise.resolve())
  const onMakeNow = vi.fn(() => Promise.resolve())
  let repeats = sampleRepeats
  const first = repeats[0]
  expect(first).toBeDefined()
  if (!first) return
  const key = String(first.id)
  const view = () => (
    <Repeats
      team={{ name: 'Test' }}
      tabs={tabs}
      repeats={repeats}
      templates={templates}
      crew={crew}
      today="2026-12-16"
      onLook={() => Promise.resolve([])}
      onSave={() => Promise.resolve()}
      onTurn={onTurn}
      onMakeNow={onMakeNow}
      onTrash={onTrash}
    />
  )

  draw(view())
  expect(isOwn).toBeTypeOf('function')
  expect(isOwn?.(key)).toBe(false)

  // Toggling the switch or making one now never removes the line.
  switches.get(`${first.name} comes back`)?.(false)
  await flush()
  expect(isOwn?.(key)).toBe(false)
  menuActions.get(`${first.name}::Make one now`)?.()
  await flush()
  expect(isOwn?.(key)).toBe(false)

  // Put it in the trash: owner's doing while in flight, not after a refusal, and refusal still shows.
  menuActions.get(`${first.name}::Put it in the trash`)?.()
  await Promise.resolve()
  await Promise.resolve()
  expect(isOwn?.(key)).toBe(true)
  expect(isOwn?.('2')).toBe(false)

  settleTrash.no(new Error('The server said no.'))
  await flush()
  const refused = draw(view())
  expect(isOwn?.(key)).toBe(false)
  expect(refused).toContain('It is still here.')
  expect(refused).toContain('The server said no.')

  // Accepted trash counts as the owner's doing until the row is gone.
  menuActions.get(`${first.name}::Put it in the trash`)?.()
  await Promise.resolve()
  await Promise.resolve()
  settleTrash.yes()
  await flush()
  expect(isOwn?.(key)).toBe(true)

  repeats = repeats.filter(({ id }) => id !== first.id)
  draw(view())
  expect(isOwn?.(key)).toBe(false)
})
