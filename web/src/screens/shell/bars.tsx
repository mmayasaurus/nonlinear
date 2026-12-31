import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { useAnswer } from '../../store/hooks.tsx'
import { When, useClock, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { listed } from '../../parts/listed.ts'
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

/** Which copy of the data the window shows. The everyday one has no bar. `actions`: what can be
    done with a backup or Practice (`BackupActions`, `PracticeActions`). */
export function CopyBar({ copy, actions, teams, agents }: {
  copy: CopyKind
  actions?: ReactNode
  teams?: readonly string[] | undefined
  agents?: boolean | undefined
}) {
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
      <Bar color="check" icon="away" name={`Backup from ${made}`} label="About this copy" actions={actions}>
        You can view everything in this backup. It’s read-only.
      </Bar>
    )
  }
  const filled = copy.practice.filled === 'made_up'
    ? 'Filled with made-up issues'
    : teams && teams.length > 0
      ? `Filled with ${listed(teams)} from Linear`
      : 'Filled from Linear'
  return (
    <Bar color="rev" icon="cloud" name="Practice" label="About this copy" actions={actions}>
      {filled}, {made}
      {agents !== undefined && <> · Agents: {agents ? 'On' : 'Off'}</>}
      {' · '}Changes here won’t affect your real board.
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
        name="Nonlinear isn’t responding"
        label="Nonlinear isn’t responding"
        actions={<Button onPress={onTryNow}>Try now</Button>}
      >
        Showing data as of {time}. You can’t make changes. Nonlinear retries automatically.
        {standing.says !== undefined && <> {standing.says}</>}
      </Bar>
    )
  }
  if (standing.is === 'over') {
    return (
      <Bar color="stuck" icon="away" name="This window can no longer save changes" label="This window can no longer save changes">
        {standing.says} Showing data as of {time}.
      </Bar>
    )
  }
  return null
}

/** One message for all linked teams. The GitHub settings page shows its own help. */
export function GitHubBar({ href }: { href: string }) {
  const { answer } = useAnswer({ window: 'github' }, { parts: ['teams'] })
  const gh = answer?.gh
  const resumed = useClock((now) => typeof gh === 'object' && 'waits' in gh && now >= gh.waits.until)
  if (resumed || !gh || gh === 'fine' || gh === 'off') return null
  if (typeof gh === 'string') {
    const missing = gh === 'not_there'
    return (
      <Bar
        color="check"
        icon="pr"
        label="GitHub"
        name={missing ? 'GitHub CLI not found' : 'Your GitHub sign-in ended'}
        actions={<Button href={href}>Open GitHub settings</Button>}
      >
        {missing ? 'Install it to resume updates.' : 'Sign in again to resume updates.'}
      </Bar>
    )
  }
  return 'waits' in gh ? (
    <Bar color="prog" icon="pr" label="GitHub" name="GitHub paused requests">
      Nonlinear will try again <When at={gh.waits.until} form="at" />.
    </Bar>
  ) : (
    <Bar color="prog" icon="away" label="GitHub" name="Can’t reach GitHub">
      Updates paused <When at={gh.away.since} form="at" />. Nonlinear will keep trying.
    </Bar>
  )
}
