import type { ReactNode } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import './calendar.css'

/** Which days show: a step back, a step on, their name, and the way to today. */
export function Turner({ name, onTurn, onToday, children }: {
  name: string
  /** A month before, or after. */
  onTurn: (by: 1 | -1) => void
  onToday: () => void
  children?: ReactNode
}) {
  return (
    <div className="calendar-turner">
      <span className="calendar-back">
        <IconButton icon="chevron" label="The month before" size={28} again onPress={() => { onTurn(-1) }} />
      </span>
      <IconButton icon="chevron" label="The month after" size={28} again onPress={() => { onTurn(1) }} />
      <h2 className="calendar-title" aria-live="polite">{name}</h2>
      <Button size="small" onPress={onToday}>Today</Button>
      {children}
    </div>
  )
}
