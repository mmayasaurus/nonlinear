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
      const choices = first ? accounts : accounts.slice(0, left)
      const step = StartAgent({ name: 'agent-a', accounts: choices, nonAt: null, isGoing: false, error: null, onName: vi.fn(), onLater: vi.fn(), onGo }) as Step
      const picker = step.props.children[0].props.children[2].props.children.props
      if (first) {
        const picked = accounts[1]
        if (!picked) throw new Error('This needs two accounts.')
        picker.onChange(picked.label)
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
