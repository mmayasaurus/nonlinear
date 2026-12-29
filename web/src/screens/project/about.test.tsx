import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { claims, crew } from '../../gallery/planning-samples.ts'
import { About } from './about.tsx'

interface RangeCallbacks {
  onOpenChange?: (isOpen: boolean) => void
  onChange: (range: { from: string | null; to: string | null }) => void
}

const ranges: RangeCallbacks[] = []
vi.mock('../../parts/day-pick.tsx', () => ({
  DayRange: (props: RangeCallbacks) => {
    ranges.push({ onOpenChange: props.onOpenChange, onChange: props.onChange })
    return null
  },
}))

test('two days chosen in one small window chain the second change from what the first one sent', () => {
  ranges.length = 0
  const calls: { to: { starts_on: string | null; due_on: string | null }; from: { starts_on: string | null; due_on: string | null } }[] = []
  const project = { ...claims.project, starts_on: '2026-10-19', due_on: '2027-01-29' }
  renderToStaticMarkup(
    <About
      planned={{ ...claims, project }}
      others={[]}
      crew={crew}
      today="2026-12-16"
      projectHref={(id) => `#project-${String(id)}`}
      onState={() => Promise.resolve()}
      onLead={() => Promise.resolve()}
      onDays={(to, from) => {
        calls.push({ to, from })
        return new Promise(() => undefined)
      }}
      onWaitsFor={() => Promise.resolve()}
    />,
  )
  const fromPick = ranges[0]
  expect(fromPick).toBeDefined()
  fromPick?.onOpenChange?.(true)
  fromPick?.onChange({ from: '2026-10-26', to: '2027-01-29' })
  fromPick?.onChange({ from: '2026-10-26', to: '2027-02-15' })

  expect(calls).toEqual([
    { to: { starts_on: '2026-10-26', due_on: '2027-01-29' }, from: { starts_on: '2026-10-19', due_on: '2027-01-29' } },
    { to: { starts_on: '2026-10-26', due_on: '2027-02-15' }, from: { starts_on: '2026-10-26', due_on: '2027-01-29' } },
  ])
})

test('if the first range edit in one popup fails, the next one falls back to what is shown', async () => {
  ranges.length = 0
  const calls: { to: { starts_on: string | null; due_on: string | null }; from: { starts_on: string | null; due_on: string | null } }[] = []
  const project = { ...claims.project, starts_on: '2026-10-19', due_on: '2027-01-29' }
  renderToStaticMarkup(
    <About
      planned={{ ...claims, project }}
      others={[]}
      crew={crew}
      today="2026-12-16"
      projectHref={(id) => `#project-${String(id)}`}
      onState={() => Promise.resolve()}
      onLead={() => Promise.resolve()}
      onDays={(to, from) => {
        calls.push({ to, from })
        return Promise.reject(new Error('no'))
      }}
      onWaitsFor={() => Promise.resolve()}
    />,
  )
  const fromPick = ranges[0]
  fromPick?.onOpenChange?.(true)
  fromPick?.onChange({ from: '2026-10-26', to: '2027-01-29' })
  await Promise.resolve()
  fromPick?.onChange({ from: '2026-10-19', to: '2027-02-15' })

  expect(calls).toEqual([
    { to: { starts_on: '2026-10-26', due_on: '2027-01-29' }, from: { starts_on: '2026-10-19', due_on: '2027-01-29' } },
    { to: { starts_on: '2026-10-19', due_on: '2027-02-15' }, from: { starts_on: '2026-10-19', due_on: '2027-01-29' } },
  ])
})
