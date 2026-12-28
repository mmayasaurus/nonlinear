import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { Standing } from '../../store/store.ts'
import type { CopyKind } from '../../wire/CopyKind.ts'

// The bars over everything else in the window: which copy of the data this is, and that
// Nonlinear doesn't answer. Each gets what it shows as props.

interface BarProps {
  /** The ground: `prog`, `check`, `rev` or `stuck`. */
  color: 'prog' | 'check' | 'rev' | 'stuck'
  icon: IconName
  /** What it is, in bold. */
  name: string
  /** What that means for whoever sits in front of it. */
  children: ReactNode
  actions?: ReactNode
  /** What VoiceOver calls the bar. */
  label: string
}

function Bar({ color, icon, name, children, actions, label }: BarProps) {
  return (
    <div className={`bar bar-${color}`} role="status" aria-label={label}>
      <Icon name={icon} size={18} />
      <p className="bar-words">
        <strong>{name}</strong> <span>{children}</span>
      </p>
      {actions}
    </div>
  )
}

/** Which copy of the data the window shows. The everyday one has no bar. What the buttons of
    the drawings would do, going back to a backup and closing a copy, the server can't be
    asked yet, so they aren't here. */
export function CopyBar({ copy }: { copy: CopyKind }) {
  const from = typeof copy === 'object' ? ('backup' in copy ? copy.backup.of : copy.practice.since) : 0
  const made = useClock((now) => when(from, now, 'line').replace(/^[A-Z]/, (first) => first.toLowerCase()))
  if (copy === 'everyday') return null
  if (copy === 'test') {
    return (
      <Bar color="prog" icon="shape" name="Test copy" label="About this copy">
        Nothing in here is real. Try anything you like.
      </Bar>
    )
  }
  if ('backup' in copy) {
    return (
      <Bar color="check" icon="away" name={`Backup from ${made}`} label="About this copy">
        You can look at everything in it, and change nothing.
      </Bar>
    )
  }
  return (
    <Bar color="rev" icon="cloud" name={`Practice copy, from ${made}`} label="About this copy">
      Try anything you like. Your real board never notices.
    </Bar>
  )
}

/** That Nonlinear doesn't answer, and since when. Nothing while it does. */
export function AwayBar({ standing, onTryNow }: { standing: Standing; onTryNow: () => void }) {
  const asOf = standing.is === 'away' || standing.is === 'over' ? standing.asOf : 0
  const time = useClock((now) => when(asOf, now, 'at').replace(/^today at /, ''))
  if (standing.is === 'away') {
    return (
      <Bar
        color="prog"
        icon="away"
        name="Nonlinear doesn’t answer"
        label="Nonlinear doesn’t answer"
        actions={<Button onPress={onTryNow}>Try now</Button>}
      >
        You see everything as it was at {time}, but nothing can be changed. It tries again by itself.
        {standing.says !== undefined && <> {standing.says}</>}
      </Bar>
    )
  }
  if (standing.is === 'over') {
    return (
      <Bar color="stuck" icon="away" name="This window can’t save anything any more" label="This window can’t save anything any more">
        {standing.says} You see everything as it was at {time}.
      </Bar>
    )
  }
  return null
}
