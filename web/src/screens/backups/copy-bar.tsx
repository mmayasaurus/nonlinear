import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { listed } from '../../parts/listed.ts'
import type { CopyKind } from '../../wire/CopyKind.ts'
import './backups.css'

export interface CopyBarProps {
  /** `Basics.copy`. The everyday data has no bar. */
  copy: CopyKind
  /** Opens `GoBack`. Only the bar of a backup asks for it. */
  onGoBack: () => void
  /** Opens the discard question for Practice. */
  onDiscard?: () => void
  /** Closes the window of a backup or of the practice copy, and takes the copy away. */
  onClose: () => void
  teams?: readonly string[] | undefined
  agents?: boolean | undefined
  off?: string | undefined
}

/** Over everything in the window of a copy, so that nobody takes it for the real one. */
export function CopyBar({ copy, onGoBack, onDiscard, onClose, teams, agents, off }: CopyBarProps) {
  if (copy === 'everyday') return null
  if (copy === 'test') {
    return (
      <Bar kind="test" icon="shape" name="Test copy">
        Nothing in here is real. Try anything you like.
      </Bar>
    )
  }
  const close = <Button size="small" onPress={onClose}>Close</Button>
  if ('backup' in copy) {
    return (
      <Bar
        kind="backup"
        icon="away"
        name={<>Backup from <When at={copy.backup.of} form="at" /></>}
        actions={
          <>
            <Button size="small" onPress={onGoBack} off={off}>
              Restore this backup…
            </Button>
            {close}
          </>
        }
      >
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
    <Bar
      kind="practice"
      icon="cloud"
      name="Practice"
      actions={
        <>
          {onDiscard && <Button size="small" onPress={onDiscard} off={off}>Discard copy…</Button>}
          {close}
        </>
      }
    >
      {filled}, <When at={copy.practice.since} form="line" />
      {agents !== undefined && <> · Agents: {agents ? 'On' : 'Off'}</>}
      {' · '}Changes here won’t affect your real board.
    </Bar>
  )
}

interface BarProps {
  kind: 'test' | 'backup' | 'practice'
  icon: IconName
  name: ReactNode
  children: ReactNode
  actions?: ReactNode
}

function Bar({ kind, icon, name, children, actions }: BarProps) {
  return (
    <section className={`copy-bar copy-bar-${kind}`} aria-label="Copy type">
      <Icon name={icon} />
      <p>
        <strong>{name}</strong> <span>{children}</span>
      </p>
      {actions}
    </section>
  )
}
