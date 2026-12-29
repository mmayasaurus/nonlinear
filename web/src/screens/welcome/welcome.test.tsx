import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { accounts } from '../../gallery/crew-samples.ts'
import { StartAgent, type FoundProgram, type NewAgent } from './welcome.tsx'

type Picker = ReactElement<{ value: string | null; onChange: (id: string) => void }>
type Fields = ReactElement<{ children: [unknown, unknown, ReactElement<{ children: Picker }>] }>
type Step = ReactElement<{ children: [Fields, unknown]; isWaiting: boolean; onGo: () => void }>

for (const left of [1, 0]) {
  test(`the program picked for the first agent went away, with ${String(left)} left`, () => {
    const all: FoundProgram[] = accounts.filter(({ id }) => id === null).map(({ program, label }) => ({ id: program, name: label, state: 'plan' }))
    const onGo = vi.fn<(agent: NewAgent) => void>()
    function Choose() {
      const [first, setFirst] = useState(true)
      const programs = first ? all : all.slice(0, left)
      const step = StartAgent({ name: 'agent-a', programs, nonAt: null, isGoing: false, error: null, onName: vi.fn(), onLater: vi.fn(), onGo }) as Step
      const picker = step.props.children[0].props.children[2].props.children.props
      if (first) {
        const picked = all[1]
        if (!picked) throw new Error('This needs two programs.')
        picker.onChange(picked.id)
        setFirst(false)
      } else {
        expect(picker.value).toBe(programs[0]?.id ?? null)
        expect(step.props.isWaiting).toBe(left === 0)
        step.props.onGo()
      }
      return null
    }
    renderToStaticMarkup(<Choose />)
    expect(onGo.mock.calls.map(([agent]) => agent.program)).toEqual(left ? [all[0]?.id] : [])
  })
}
