import type { ReactNode, Ref } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import './calendar.css'

/** Which days show: a step back, a step on, their name, and the way to today. */
export function Turner({ name, step, onTurn, onToday, today, children }: {
  name: string
  /** How far one step goes. */
  step: 'week' | 'month' | 'quarter'
  /** One step back, or on. */
  onTurn: (by: 1 | -1) => void
  onToday: () => void
  /** The button "Today". It has the focus if something beside it goes. */
  today?: Ref<HTMLButtonElement>
  /** The switch for how much shows at once, and what else belongs into this line. */
  children?: ReactNode
}) {
  return (
    <div className="calendar-turner">
      <span className="calendar-back">
        <IconButton icon="chevron" label={`The ${step} before`} size={28} again onPress={() => { onTurn(-1) }} />
      </span>
      <IconButton icon="chevron" label={`The ${step} after`} size={28} again onPress={() => { onTurn(1) }} />
      <h2 className="calendar-title" aria-live="polite">{name}</h2>
      <Button size="small" ref={today} onPress={onToday}>Today</Button>
      {children}
    </div>
  )
}
