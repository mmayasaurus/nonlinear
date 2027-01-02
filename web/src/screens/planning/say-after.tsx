import { useRef, useState, type RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { number } from '../../parts/number.ts'
import { Segments } from '../../parts/segments.tsx'

const USUAL = [1, 2, 3]
const name = (weeks: number) => `${number(weeks)} ${weeks === 1 ? 'week' : 'weeks'}`

interface SayAfterProps {
  returnTo: ReturnTo
  /** So many whole weeks. `null`: no day is ever named. */
  value: number | null
  onChange: (weeks: number | null) => void
  off?: string | undefined
}

/** After how many whole weeks a day is named on which it could be finished. */
export function SayAfter({ returnTo, value, onChange, off }: SayAfterProps) {
  const around = useRef<HTMLDivElement>(null)
  const [isAsking, setAsking] = useState(false)
  const all = value === null || USUAL.includes(value) ? USUAL : [...USUAL, value]
  return (
    <div className="say-after">
      <div ref={around} className="say-after-row">
        <strong>Estimate a finish date after</strong>
        <Segments
          label="Estimate a finish date after"
          choices={[...all.map((weeks) => ({ id: String(weeks), name: name(weeks) })), { id: 'other', name: 'Other…' }, { id: 'never', name: 'Never' }]}
          value={value === null ? 'never' : String(value)}
          off={off}
          onChange={(to) => {
            if (to === 'other') {
              setAsking(true)
            } else onChange(to === 'never' ? null : Number(to))
          }}
        />
      </div>
      <OtherCount title="How many full weeks of data?" label="Full weeks" anchor={around} returnTo={returnTo} isOpen={isAsking} onOpenChange={setAsking} off={off} onChange={onChange} />
      <p className="plan-quiet">Estimates based on only one or two weeks are often inaccurate.</p>
    </div>
  )
}

export function OtherCount({ title, label, anchor, returnTo, isOpen, onOpenChange, about, off, onChange }: {
  title: string
  label: string
  anchor: RefObject<HTMLElement | null>
  returnTo: ReturnTo
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  /** What the number that stands there would do. */
  about?: (count: number) => { says: string } | { no: string } | undefined
  off?: string | undefined
  onChange: (value: number) => void
}) {
  const [typed, setTyped] = useState('')
  const count = /^\s*[1-9]\d*\s*$/.test(typed) && Number.isSafeInteger(Number(typed)) ? Number(typed) : null
  const does = count === null ? undefined : about?.(count)
  const no = does && 'no' in does ? does.no : typed.trim() !== '' && count === null ? 'Enter a whole number greater than 0.' : undefined
  // It opens empty, also after "Cancel".
  const open = (to: boolean) => {
    setTyped('')
    onOpenChange(to)
  }
  const take = () => {
    if (count === null || no !== undefined) return
    open(false)
    onChange(count)
  }
  return (
    <FieldAsk
      title={title}
      anchor={anchor}
      returnTo={returnTo}
      side="bottom start"
      width={280}
      isOpen={isOpen}
      onOpenChange={open}
      answers={(close) => (
        <>
          <Button look="primary" isDisabled={count === null || no !== undefined} off={off} onPress={take}>Save</Button>
          <Button look="quiet" onPress={close}>Cancel</Button>
        </>
      )}
    >
      <div
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          if (off === undefined) take()
        }}
      >
        <Field
          label={label}
          look="medium"
          width={110}
          inputMode="numeric"
          autoFocus
          value={typed}
          error={no}
          hint={does && 'says' in does ? does.says : undefined}
          onChange={setTyped}
        />
      </div>
    </FieldAsk>
  )
}
