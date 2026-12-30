import { useState } from 'react'
import { Day } from '../parts/ago.tsx'
import { Button } from '../parts/button.tsx'
import { DayPick, DayRange } from '../parts/day-pick.tsx'
import { Part, Row } from './part.tsx'

/** The day of the drawings: a Saturday. */
const today = '2026-12-26'

interface Range {
  from: string | null
  to: string | null
}

function inShort({ from, to }: Range): string {
  if (from !== null) return to === null ? `From ${from}` : `${from} to ${to}`
  return to === null ? 'From, to' : `Until ${to}`
}

export function Days() {
  const [due, setDue] = useState<string | null>('2026-12-28')
  const [none, setNone] = useState<string | null>(null)
  const [now, setNow] = useState<string | null>(null)
  const [odd, setOdd] = useState<string | null>('2026-02-30')
  const [back, setBack] = useState<string | null>(null)
  const [open, setOpen] = useState<Range>({ from: '2026-12-01', to: null })
  const [ended, setEnded] = useState<Range>({ from: '2026-12-01', to: '2027-01-08' })
  const [neither, setNeither] = useState<Range>({ from: null, to: null })
  return (
    <Part name="A day to pick">
      <Row name="Due">
        <DayPick
          label="Due"
          value={due}
          onChange={setDue}
          today={today}
          button={<Button icon="calendar">{due ?? 'Due'}</Button>}
        />
        <DayPick
          label="Due, not yet"
          value={none}
          onChange={setNone}
          today={today}
          button={<Button icon="calendar">{none ?? 'No date'}</Button>}
        />
        <DayPick
          label="By the clock"
          value={now}
          onChange={setNow}
          button={<Button icon="calendar">{now === null ? 'By the clock' : <Day on={now} />}</Button>}
        />
        <DayPick
          label="No such day"
          value={odd}
          onChange={setOdd}
          today={today}
          button={<Button icon="calendar">{odd ?? 'None'}</Button>}
        />
        <DayPick
          label="It comes back"
          value={back}
          onChange={setBack}
          today={today}
          isLater
          none="Until somebody writes"
          button={<Button icon="calendar">{back ?? 'It comes back'}</Button>}
        />
      </Row>
      <Row name="From, to">
        {(
          [
            [open, setOpen],
            [ended, setEnded],
            [neither, setNeither],
          ] as const
        ).map(([range, setRange], i) => (
          <DayRange
            key={i}
            label="From, to"
            {...range}
            onChange={setRange}
            today={today}
            button={<Button icon="calendar">{inShort(range)}</Button>}
          />
        ))}
      </Row>
    </Part>
  )
}
