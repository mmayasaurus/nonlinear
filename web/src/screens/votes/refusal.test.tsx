import type { ComponentProps, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Button as RealButton } from '../../parts/button.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { RunningVote } from '../../wire/RunningVote.ts'
import type { VoteResult } from '../../wire/VoteResult.ts'
import { AskVote } from './ask.tsx'
import { sizeDraft, whyDraft } from './drafts.ts'
import { VoteOver } from './over.tsx'
import { VoteRuns } from './running.tsx'

// Keep hook state across renders so async rejections can be drawn without a browser.
let slots: unknown[] = []
let at = 0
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
}))

const buttons = new Map<string, { onPress?: () => void; isPending?: boolean }>()
vi.mock('../../parts/button.tsx', async (original) => {
  const real = await original<typeof import('../../parts/button.tsx')>()
  return {
    ...real,
    Button(props: ComponentProps<typeof RealButton>) {
      const name = typeof props.children === 'string' ? props.children : ''
      const isPending = 'isPending' in props ? props.isPending : undefined
      if (name && 'onPress' in props) {
        buttons.set(name, {
          onPress: props.onPress as (() => void) | undefined,
          isPending,
        })
      }
      return <button type="button" data-pending={isPending || undefined}>{props.children}</button>
    },
  }
})

const estimates: Estimates = { scale: 'fibonacci', longer: false, zero: false, split_above: 8 }
const crew = [
  { name: 'agent-a', portrait: 'sheep-white', family: 'Claude' },
  { name: 'agent-b', portrait: 'sheep-gray', family: 'Codex' },
]
const running: RunningVote = {
  id: 3,
  until: null,
  asked: [{ crew: 'agent-a', has_voted: true }, { crew: 'agent-b', has_voted: false }],
  mine: null,
}

const draw = (element: ReactNode) => {
  at = 0
  buttons.clear()
  return renderToStaticMarkup(element)
}
const press = (name: string) => {
  const button = buttons.get(name)
  expect(button, `button "${name}"`).toBeDefined()
  button?.onPress?.()
}
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

beforeEach(() => {
  slots = []
  at = 0
  buttons.clear()
})

test('any number is voted as it is typed, and the latest vote stands there while it is left alone', () => {
  const show = (size: number, typed?: string) => draw(
    <VoteRuns vote={{ ...running, mine: { size, why: '' } }} estimates={{ ...estimates, scale: 'any' }} crew={crew}
      writing={{ drafts: typed === undefined ? {} : { [sizeDraft(3)]: { from: '', text: typed } }, write: vi.fn(), putAway: vi.fn() }} onVote={vi.fn()} onEnd={vi.fn()} />,
  )
  const waits = (name: string) => [...buttons.keys()].filter((one) => one.startsWith(name))
  show(5)
  expect(show(8)).toContain('value="8"')
  expect(waits('Vote')).toEqual(['Vote 8'])
  expect(show(8, '2,5')).toContain('value="2,5"')
  // Nobody has to press anything else first, and a half-typed number never sends the one before it.
  expect(waits('Vote')).toEqual(['Vote 2.5'])
  show(8, '2.')
  expect(waits('Vote')).toEqual(['Vote'])
  expect(buttons.has('Set estimate')).toBe(false)
})

test('VoteRuns shows the server’s refusal for Vote and End vote, and clears it on the next try', async () => {
  let rejectVote!: (why: unknown) => void
  let resolveEnd!: () => void
  const onVote = vi.fn(() => new Promise<undefined>((_, no) => { rejectVote = no }))
  const onEnd = vi.fn<() => Promise<void>>()
    .mockImplementationOnce(() => Promise.reject(new Error('Only the owner may end it.')))
    .mockImplementationOnce(() => new Promise<void>((yes) => { resolveEnd = yes }))
  const writing = {
    drafts: { [sizeDraft(3)]: { from: '', text: '5' }, [whyDraft(3)]: { from: '', text: 'Two screens.' } },
    write: () => undefined,
    putAway: () => undefined,
  }
  const view = () => <VoteRuns vote={running} estimates={estimates} crew={crew} writing={writing} onVote={onVote} onEnd={onEnd} />

  draw(view())
  press('Vote 5')
  expect(draw(view())).toContain('data-pending="true"')
  await Promise.resolve()
  rejectVote(new Error('The vote is already over.'))
  await flush()

  const afterVote = draw(view())
  expect(afterVote).not.toContain('data-pending="true"')
  expect(afterVote).toContain('Not sent.')
  expect(afterVote).toContain('The vote is already over.')
  expect(afterVote).toContain('What you wrote is still here.')

  press('End vote')
  await flush()
  const afterEnd = draw(view())
  expect(afterEnd).toContain('Not ended.')
  expect(afterEnd).toContain('Only the owner may end it.')
  expect(afterEnd).not.toContain('What you wrote is still here.')

  // Trying again clears the refusal while the new request is on its way.
  press('End vote')
  expect(draw(view())).not.toContain('Only the owner may end it.')
  await Promise.resolve()
  resolveEnd()
  await flush()
  expect(draw(view())).not.toContain('Not ended.')
})

test('VoteRuns omits "What you wrote is still here." when no reason was typed, and falls back for an empty error', async () => {
  const onVote = vi.fn(() => Promise.reject(new Error('')))
  const writing = {
    drafts: { [sizeDraft(3)]: { from: '', text: '3' } },
    write: () => undefined,
    putAway: () => undefined,
  }
  const view = () => <VoteRuns vote={running} estimates={estimates} crew={crew} writing={writing} onVote={onVote} onEnd={() => Promise.resolve()} />

  draw(view())
  press('Vote 3')
  await flush()
  const html = draw(view())
  expect(html).toContain('Not sent.')
  expect(html).toContain('Couldn’t send.')
  expect(html).not.toContain('What you wrote is still here.')
})

test('AskVote shows the server’s refusal and keeps the dialog open until a later try succeeds', async () => {
  const onDone = vi.fn()
  const onAsk = vi.fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('A vote is already running.'))
    .mockResolvedValueOnce()
  const view = () => <AskVote crew={crew} suggested={['agent-a']} today="2026-12-16" issues={1} onAsk={onAsk} onDone={onDone} />

  draw(view())
  press('Start vote')
  await flush()
  expect(onDone).not.toHaveBeenCalled()
  const refused = draw(view())
  expect(refused).not.toContain('data-pending="true"')
  expect(refused).toContain('Not asked.')
  expect(refused).toContain('A vote is already running.')

  press('Start vote')
  await flush()
  expect(onDone).toHaveBeenCalledOnce()
})

for (const [label, result, buttonName, expectedWhat] of [
  ['all_say take', { all_say: { size: 5, said: [{ who: 'agent-a', size: 5, why: 'Small.' }] } }, 'Set estimate to 5', 'Not set.'],
  ['all_say leave', { all_say: { size: 5, said: [{ who: 'agent-a', size: 5, why: 'Small.' }] } }, 'Dismiss results', 'That didn’t work.'],
  ['too_few leave', { too_few: { said: [], of: 2 } }, 'Dismiss results', 'That didn’t work.'],
  ['apart take', { apart: { low: { who: 'agent-a', size: 3, why: 'One file.' }, high: { who: 'agent-b', size: 8, why: 'Two.' }, others: [] } }, 'Set estimate to 8', 'Not set.'],
] satisfies [string, VoteResult, string, string][]) {
  test(`VoteOver (${label}) shows the server’s refusal and clears it on the next try`, async () => {
    const onTake = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('The server said no.')).mockResolvedValueOnce()
    const onLeave = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('The server said no.')).mockResolvedValueOnce()
    const view = () => (
      <VoteOver
        result={result}
        estimates={estimates}
        crew={crew}
        onTake={onTake}
        onLeave={onLeave}
        onAskAgain={() => undefined}
      />
    )

    draw(view())
    press(buttonName)
    await flush()
    const refused = draw(view())
    expect(refused).not.toContain('data-pending="true"')
    expect(refused).toContain(expectedWhat)
    expect(refused).toContain('The server said no.')

    press(buttonName)
    await flush()
    expect(draw(view())).not.toContain('The server said no.')
  })
}
