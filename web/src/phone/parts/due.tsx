import { useRef, useState } from 'react'
import { Input, Label, TextField } from 'react-aria-components/TextField'
import { dayInWords, isDay, useClock } from '../../parts/ago.tsx'
import { dayAt, friday, later } from '../../parts/days.ts'
import { Pick } from './pick.tsx'
import { Big, ComesUp } from './press.tsx'

const NONE = 'none'

/** A day to choose: the usual ones by one press, and any other with the wheel that the iPhone
    brings itself. That one changes while it is turned, so a button says when it is right. */
export function Due({ value, onPick }: { value: string | null; onPick: (day: string | null) => void }) {
  const today = useClock(dayAt)
  const [typed, setTyped] = useState(value ?? '')
  const field = useRef<HTMLInputElement>(null)
  const days = [
    { name: 'Today', day: today },
    { name: 'Tomorrow', day: later(today, { days: 1 }) },
    { name: 'End of the week', day: friday(today) },
    { name: 'In a week', day: later(today, { weeks: 1 }) },
  ]
  const chosen = days.find(({ day }) => day === value)
  const isNew = isDay(typed) && typed !== value
  return (
    <>
      <Pick
        label="Due"
        choices={[
          ...days.map(({ name, day }) => ({ id: name, name, icon: 'calendar' as const, right: dayInWords(day, today, 'plain') })),
          { id: NONE, name: 'No date', icon: 'blocked' as const },
        ]}
        value={value === null ? [NONE] : chosen ? [chosen.name] : []}
        onPick={(id) => { onPick(days.find(({ name }) => name === id)?.day ?? null) }}
      />
      <TextField className="due-other" type="date" value={typed} onChange={setTyped}>
        <Label>Another day</Label>
        <Input ref={field} />
      </TextField>
      {isNew && <ComesUp returnTo={() => field.current}><Big look="yes" onPress={() => { onPick(typed) }}>{`Due ${dayInWords(typed, today, 'on')}`}</Big></ComesUp>}
    </>
  )
}
