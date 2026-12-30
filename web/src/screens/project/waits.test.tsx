import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import { claims, waiting } from '../../gallery/planning-samples.ts'
import type { Button as RealButton } from '../../parts/button.tsx'
import { overlap } from './overlap.ts'
import { WaitsNote } from './waits.tsx'

let slots: unknown[] = []
let at = 0
let layouts: (() => void)[] = []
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
  useLayoutEffect(fn: () => void) {
    layouts.push(fn)
  },
}))

let isOwn: (() => boolean) | undefined
vi.mock('../../parts/hanging.ts', async (original) => {
  const real = await original<typeof import('../../parts/hanging.ts')>()
  return {
    ...real,
    useGoesAway(_returnTo?: unknown, own?: () => boolean) {
      isOwn = own
      return { current: null }
    },
  }
})

const buttons = new Map<string, () => void>()
vi.mock('../../parts/button.tsx', async (original) => {
  const real = await original<typeof import('../../parts/button.tsx')>()
  return {
    ...real,
    Button(props: ComponentProps<typeof RealButton>) {
      const text = Array.isArray(props.children) ? props.children.join('') : typeof props.children === 'string' ? props.children : ''
      if (text && 'onPress' in props && typeof props.onPress === 'function') {
        buttons.set(text, props.onPress as () => void)
      }
      return <button type="button">{props.children}</button>
    },
  }
})

const draw = (element: ReactNode) => {
  at = 0
  layouts = []
  buttons.clear()
  const html = renderToStaticMarkup(element)
  for (const run of layouts) run()
  return html
}
const press = (name: string) => {
  const onPress = buttons.get(name)
  expect(onPress, `button "${name}"`).toBeDefined()
  onPress?.()
}
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  slots = []
  at = 0
  layouts = []
  isOwn = undefined
  buttons.clear()
})

const early = overlap(waiting, [claims])

test('WaitsNote tracks both buttons with useSentIt so refusals do not exempt an external removal', async () => {
  expect(early).not.toBeNull()
  if (!early) return
  let settleShift!: { yes: () => void; no: (why: unknown) => void }
  let settleFree!: { yes: () => void; no: (why: unknown) => void }
  const onShift = vi.fn(() => new Promise<void>((yes, no) => { settleShift = { yes, no } }))
  const onWaitsFor = vi.fn(() => new Promise<void>((yes, no) => { settleFree = { yes, no } }))
  const view = () => (
    <WaitsNote
      planned={waiting}
      overlap={early}
      today="2026-12-16"
      onShift={onShift}
      onWaitsFor={onWaitsFor}
      returnTo={() => null}
      off={undefined}
    />
  )

  draw(view())
  expect(isOwn).toBeTypeOf('function')
  expect(isOwn?.()).toBe(false)

  press('Move it by 11 days')
  draw(view())
  expect(isOwn?.()).toBe(true)
  await Promise.resolve()
  settleShift.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(false)

  press('It doesn’t have to wait')
  draw(view())
  expect(isOwn?.()).toBe(true)
  await Promise.resolve()
  settleFree.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(false)

  press('Move it by 11 days')
  draw(view())
  await Promise.resolve()
  settleShift.yes()
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(true)
})

test('WaitsNote marks an accepted "It doesn’t have to wait" as the owner’s doing', async () => {
  expect(early).not.toBeNull()
  if (!early) return
  const view = () => (
    <WaitsNote
      planned={waiting}
      overlap={early}
      today="2026-12-16"
      onShift={() => Promise.resolve()}
      onWaitsFor={() => Promise.resolve()}
      returnTo={() => null}
      off={undefined}
    />
  )
  draw(view())
  press('It doesn’t have to wait')
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(true)
})
