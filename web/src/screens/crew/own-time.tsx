import { dayInWords, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { dayAt } from '../../parts/days.ts'
import { Field } from '../../parts/field.tsx'
import type { Ms } from '../rooms/made-of.ts'
import { atTyped, beginsTime } from './times.ts'

/** A day and a time that somebody chooses. */
export interface OwnTimeValue {
  /** "2026-12-30" */
  day: string
  /** As it was typed. */
  text: string
}

/** The time that is meant, if it lies on the right side of now. Otherwise why not. */
export function readOwnTime({ day, text }: OwnTimeValue, side: 'ahead' | 'behind', now: Ms): { at: Ms } | { wrong: string | undefined } {
  if (text.trim() === '' || beginsTime(text)) return { wrong: undefined }
  const at = atTyped(day, text)
  if (at === undefined) return { wrong: 'That isn’t a time. Try “6:30 PM” or “18:30”.' }
  if (side === 'ahead' && at <= now) return { wrong: 'That is over already. Choose a later time.' }
  if (side === 'behind' && at > now) return { wrong: 'That is still to come. Choose an earlier time.' }
  return { at }
}

interface OwnTimeProps {
  value: OwnTimeValue
  onChange: (value: OwnTimeValue) => void
  /** What is wrong with it. */
  error: string | undefined
}

/** A day to pick and a time to type, side by side. */
export function OwnTime({ value, onChange, error }: OwnTimeProps) {
  const today = useClock(dayAt)
  const day = dayInWords(value.day, today, 'day')
  return (
    <div className="own-time">
      <DayPick
        label="Day"
        side="bottom start"
        value={value.day}
        onChange={(picked) => { if (picked !== null) onChange({ ...value, day: picked }) }}
        button={<Button icon="calendar" label={`${day}, change the day`}>{day}</Button>}
      />
      <Field
        label="Time"
        hideLabel
        look="medium"
        autoFocus
        placeholder="Time, such as 6:30 PM"
        value={value.text}
        onChange={(text) => { onChange({ ...value, text }) }}
        error={error}
        hint={beginsTime(value.text) ? 'Such as 6:30 PM, or 18:30.' : undefined}
      />
    </div>
  )
}
