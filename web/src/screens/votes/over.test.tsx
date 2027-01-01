import { renderWithHooks, resetHooks, runLayouts } from '../../../scripts/hooks.tsx'
import type { ComponentProps, ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Button as RealButton } from '../../parts/button.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { VoteResult } from '../../wire/VoteResult.ts'
import { VoteOver } from './over.tsx'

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
  buttons.clear()
  return renderWithHooks(element, runLayouts)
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
  resetHooks()
  isOwn = undefined
  buttons.clear()
})

test('VoteOver tracks Set estimate and Dismiss results with useSentIt so refusals do not count as the owner’s doing', async () => {
  let settleTake!: { yes: () => void; no: (why: unknown) => void }
  let settleLeave!: { yes: () => void; no: (why: unknown) => void }
  const onTake = vi.fn(() => new Promise<void>((yes, no) => { settleTake = { yes, no } }))
  const onLeave = vi.fn(() => new Promise<void>((yes, no) => { settleLeave = { yes, no } }))
  const view = () => <VoteOver result={same} estimates={estimates} crew={crew} onTake={onTake} onLeave={onLeave} onAskAgain={() => undefined} />

  draw(view())
  expect(isOwn).toBeTypeOf('function')
  expect(isOwn?.()).toBe(false)

  // While Take 5 is on its way it is the owner's doing; after a refusal it isn't.
  press('Set estimate to 5')
  draw(view())
  expect(isOwn?.()).toBe(true)
  await Promise.resolve()
  settleTake.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(false)

  // Same for Dismiss results.
  press('Dismiss results')
  draw(view())
  expect(isOwn?.()).toBe(true)
  await Promise.resolve()
  settleLeave.no(new Error('The server said no.'))
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(false)

  // Once the server accepts Set estimate to 5, it counts as the owner's doing even after pending clears.
  press('Set estimate to 5')
  draw(view())
  await Promise.resolve()
  settleTake.yes()
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(true)
})

test('VoteOver treats an accepted Dismiss results action as the owner’s doing, and Start another vote… as not sending', async () => {
  const onLeave = vi.fn(() => Promise.resolve())
  const onAskAgain = vi.fn()
  const view = () => <VoteOver result={few} estimates={estimates} crew={crew} onTake={() => Promise.resolve()} onLeave={onLeave} onAskAgain={onAskAgain} />

  draw(view())
  press('Start another vote…')
  draw(view())
  expect(onAskAgain).toHaveBeenCalledOnce()
  expect(isOwn?.()).toBe(false)

  press('Dismiss results')
  await flush()
  draw(view())
  expect(isOwn?.()).toBe(true)
})
