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

/** What was typed so far: a time, something that is wrong, or nothing that one can say yet. */
export type ReadTime = { at: Ms } | { wrong: string } | { asks: boolean }

/** The time that is meant, if it lies on the right side of now. Otherwise why not. `asks`: it says
    how a time is written, because this one isn't whole, or can be both halves of the day. Nobody
    is told then that it is wrong. */
export function readOwnTime({ day, text }: OwnTimeValue, side: 'ahead' | 'behind', now: Ms): ReadTime {
  if (text.trim() === '') return { asks: false }
  if (beginsTime(text)) return { asks: true }
  const all = atTyped(day, text)
  if (all.length === 0) return { wrong: 'Enter a valid time. Try “6:30 PM” or “18:30”.' }
  const [at, other] = all.filter((one) => (side === 'ahead' ? one > now : one <= now))
  if (at === undefined) return { wrong: side === 'ahead' ? 'That is over already. Choose a later time.' : 'That is still to come. Choose an earlier time.' }
  return other === undefined ? { at } : { asks: true }
}

interface OwnTimeProps {
  value: OwnTimeValue
  onChange: (value: OwnTimeValue) => void
  /** What `readOwnTime` says about it. */
  read: ReadTime | null
}

/** A day to pick and a time to type, side by side. */
export function OwnTime({ value, onChange, read }: OwnTimeProps) {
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
        error={read && 'wrong' in read ? read.wrong : undefined}
        hint={read && 'asks' in read && read.asks ? 'Such as 6:30 PM, or 18:30.' : undefined}
      />
    </div>
  )
}
