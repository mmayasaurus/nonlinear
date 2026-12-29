import { useRef, useState } from 'react'
import { Field } from '../../../parts/field.tsx'
import { Pick } from '../../parts/pick.tsx'
import { Big, ComesUp } from '../../parts/press.tsx'

const NEVER = 'never'

interface HowLongProps {
  label: string
  /** `null` is without an end. */
  value: number | null
  usual: readonly number[]
  unit: readonly [one: string, several: string]
  /** What `null` is called: "Never". */
  never: string
  /** What can go wrong with that. It stands there only once it is chosen. */
  risk: string
  onPick: (value: number | null) => void
}

/** A length of time: the usual ones, any other number, and without an end. */
export function HowLong({ label, value, usual, unit, never, risk, onPick }: HowLongProps) {
  const [typed, setTyped] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const all = value === null || usual.includes(value) ? usual : [...usual, value].sort((a, b) => a - b)
  const named = (much: number) => `${String(much)} ${much === 1 ? unit[0] : unit[1]}`
  const other = /^\d{1,5}$/.test(typed.trim()) ? Number(typed) : 0
  return (
    <>
      <Pick
        label={label}
        choices={[...all.map((much) => ({ id: String(much), name: named(much) })), { id: NEVER, name: never }]}
        value={[value === null ? NEVER : String(value)]}
        onPick={(id, isOn) => { if (isOn) onPick(id === NEVER ? null : Number(id)) }}
      />
      {value === null && <p className="risk" role="status">{risk}</p>}
      <Field label={`Another number of ${unit[1]}`} inputRef={field} inputMode="numeric" value={typed} onChange={setTyped} />
      {other > 0 && <ComesUp returnTo={() => field.current}><Big onPress={() => { onPick(other); setTyped('') }}>{`Take ${named(other)}`}</Big></ComesUp>}
    </>
  )
}
