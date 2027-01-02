import { activeScreen } from '../../parts/panes/active.ts'
import { useState, type ReactNode } from 'react'
import { useGoesAway } from '../../parts/hanging.ts'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { useGoesOn } from '../panes/goes-on.ts'

/** One of some things that an issue can be in. `value: null`: in none. */
interface OneOf {
  value: number | null
  choices: readonly PickerChoice<number>[]
  /** `from` is what stood there when the choices opened. It gives back what ends with the server's answer. */
  onChange: (to: number | null, from: number | null) => Promise<unknown>
}

export interface PlanFactsProps {
  /** The estimate with its choices. Without it the team has none. */
  estimate?: ReactNode
  /** How far a change of it has come, and why it wasn't taken. */
  estimateSaid?: ReactNode
  /** A step of its project. Without it the project has none. */
  step?: OneOf | undefined
  /** Without it the team has no cycles. */
  cycle?: OneOf | undefined
  off?: string | undefined
}

/** What planning adds to the column of an issue: its size, its step and its cycle. */
export function PlanFacts({ estimate, estimateSaid, step, cycle, off }: PlanFactsProps) {
  return (
    <>
      {estimate !== undefined && (
        <div className="issue-about" data-fact="estimate">
          <dt>Estimate</dt>
          <dd><span className="issue-value">{estimate}</span>{estimateSaid}</dd>
        </div>
      )}
      {step && <Chosen name="Step" {...step} off={off} />}
      {cycle && <Chosen name="Cycle" {...cycle} off={off} />}
    </>
  )
}

/** No step and no cycle has this number. */
const NONE = 0
const status = () => activeScreen().querySelector<HTMLElement>('[data-fact=status] button')

function Chosen({ name, value, choices, onChange, off }: OneOf & { name: string; off: string | undefined }) {
  const { now, sent } = useGoesOn(value)
  const [seen, setSeen] = useState<{ value: number | null } | null>(null)
  return (
    <div ref={useGoesAway<HTMLDivElement>(status)} className="issue-about" data-fact={name.toLowerCase()}>
      <dt>{name}</dt>
      <dd className={now === null ? 'issue-value-none' : undefined}>
        <Picker
          returnTo={status}
          label={name}
          look="plain"
          none="None"
          side="left top"
          off={off}
          choices={[{ id: NONE, name: 'None' }, ...choices]}
          value={now ?? NONE}
          onOpenChange={(isOpen) => { setSeen(isOpen ? { value: now } : null) }}
          onChange={(id) => {
            const to = id === NONE ? null : id
            if (to === now) return
            const over = sent(to)
            onChange(to, seen ? seen.value : now).then(over, over)
          }}
        />
      </dd>
    </div>
  )
}
