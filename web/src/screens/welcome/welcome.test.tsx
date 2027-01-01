import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { accounts } from '../../gallery/crew-samples.ts'
import { StartAgent, type NewAgent } from './welcome.tsx'

type Picker = ReactElement<{ value: string | null; onChange: (id: string) => void }>
type Fields = ReactElement<{ children: [unknown, unknown, ReactElement<{ children: Picker }>] }>
type Step = ReactElement<{ children: [Fields, unknown]; isWaiting: boolean; onGo: () => void }>

for (const left of [1, 0]) {
  test(`the account picked for the first agent went away, with ${String(left)} left`, () => {
    const onGo = vi.fn<(agent: NewAgent) => void>()
    function Choose() {
      const [first, setFirst] = useState(true)
      const [picked, onPicked] = useState('')
      const choices = first ? accounts : accounts.slice(0, left)
      const step = StartAgent({ name: 'agent-a', face: '', onFace: vi.fn(), picked, onPicked, accounts: choices, nonAt: null, isGoing: false, error: null, onName: vi.fn(), onLater: vi.fn(), onGo }) as Step
      const picker = step.props.children[0].props.children[2].props.children.props
      if (first) {
        const other = accounts[1]
        if (!other) throw new Error('This needs two accounts.')
        picker.onChange(other.label)
        setFirst(false)
      } else {
        expect(picker.value).toBe(choices[0]?.label ?? null)
        expect(step.props.isWaiting).toBe(left === 0)
        step.props.onGo()
      }
      return null
    }
    renderToStaticMarkup(<Choose />)
    expect(onGo.mock.calls.map(([agent]) => agent.account)).toEqual(left ? [accounts[0]?.label] : [])
  })
}

test('the first agent can try an unknown sign-in, but a paid key has to be chosen', () => {
  const [one, other] = accounts
  if (!one || !other) throw new Error('This needs two accounts.')
  const why = 'The program didn’t say how it is signed in.'
  const unknown = { ...one, signed_in: { unknown: why } }
  const paid = { ...one, signed_in: 'paid_key' as const }
  const show = (choices: typeof accounts) => renderToStaticMarkup(
    <StartAgent name="agent-a" face="" onFace={vi.fn()} picked="" onPicked={vi.fn()} accounts={choices} nonAt={null} isGoing={false} error={null} onName={vi.fn()} onLater={vi.fn()} onGo={vi.fn()} />,
  )
  expect(show([unknown])).toContain(why)
  expect(show([unknown, other])).toContain('Signed in with a plan')
  const onlyPaid = show([paid])
  expect(onlyPaid).toContain('Choose an account')
  expect(onlyPaid).toContain('Choose one, or do this later.')
  expect(show([{ ...one, signed_in: 'no' }])).toContain('Choose an account')
  expect(show([{ ...unknown, folder_problem: true }])).toContain('Choose an account')
  // On a new Mac each usual sign-in is in the list before its program is there.
  const missing = show([{ ...one, id: null, installed: false }])
  expect(missing).toContain('Choose an account')
  expect(missing).not.toContain(one.label)
})
