import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Button as RealButton } from '../../parts/button.tsx'
import type { Estimates, VoteResult } from '../planning/made-of.ts'
import { VoteOver } from './over.tsx'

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
      const name = typeof props.children === 'string' ? props.children : ''
      if (name && 'onPress' in props && typeof props.onPress === 'function') {
        buttons.set(name, props.onPress as () => void)
      }
      return <button type="button">{props.children}</button>
    },
  }
})

const estimates: Estimates = { scale: 'fibonacci', longer: false, zero: false, split_above: 8 }
const crew = [{ name: 'agent-a', portrait: 'sheep-white' }]
const same: VoteResult = { all_say: { size: 5, said: [{ who: 'agent-a', size: 5, why: 'Small.' }] } }
const few: VoteResult = { too_few: { said: [], of: 2 } }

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

test('VoteOver tracks Take and Leave it open with useSentIt so refusals do not count as the owner’s doing', async () => {
  let settleTake!: { yes: () => void; no: (why: unknown) => void }
  let settleLeave!: { yes: () => void; no: (why: unknown) => void }
  const onTake = vi.fn(() => new Promise<void>((yes, no) => { settleTake = { yes, no } }))
  const onLeave = vi.fn(() => new Promise<void>((yes, no) => { settleLeave = { yes, no } }))
  const view = () => <VoteOver result={same} estimates={estimates} crew={crew} onTake={onTake} onLeave={onLeave} onAskAgain={() => undefined} />

  draw(view())
  expect(isOwn).toBeTypeOf('function')
  expect(isOwn?.()).toBe(false)

  // While Take 5 is on its way it is the owner's doing; after a refusal it isn't.
  press('Take 5')
  draw(view())
  expect(isOwn?.()).toBe(true)
  await Promise.resolve()
  settleTake.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(false)

  // Same for Leave it open.
  press('Leave it open')
  draw(view())
  expect(isOwn?.()).toBe(true)
  await Promise.resolve()
  settleLeave.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(false)

  // Once the server accepts Take 5, it counts as the owner's doing even after pending clears.
  press('Take 5')
  draw(view())
  await Promise.resolve()
  settleTake.yes()
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(true)
})

test('VoteOver treats an accepted Leave it open as the owner’s doing, and Ask again as not sending', async () => {
  const onLeave = vi.fn(() => Promise.resolve())
  const onAskAgain = vi.fn()
  const view = () => <VoteOver result={few} estimates={estimates} crew={crew} onTake={() => Promise.resolve()} onLeave={onLeave} onAskAgain={onAskAgain} />

  draw(view())
  press('Ask again')
  draw(view())
  expect(onAskAgain).toHaveBeenCalledOnce()
  expect(isOwn?.()).toBe(false)

  press('Leave it open')
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(true)
})
