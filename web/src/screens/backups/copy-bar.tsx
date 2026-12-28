import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { CopyKind } from '../../wire/CopyKind.ts'
import './backups.css'

export interface CopyBarProps {
  /** `Basics.copy`. The everyday data has no bar. */
  copy: CopyKind
  /** Opens `GoBack`. Only the bar of a backup asks for it. */
  onGoBack: () => void
  /** Closes the window of a backup or of the practice copy, and takes the copy away. */
  onClose: () => void
  off?: string | undefined
}

/** Over everything in the window of a copy, so that nobody takes it for the real one. */
export function CopyBar({ copy, onGoBack, onClose, off }: CopyBarProps) {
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
              Go back to this backup…
            </Button>
            {close}
          </>
        }
      >
        You can look at everything in it, and change nothing.
      </Bar>
    )
  }
  return (
    <Bar
      kind="practice"
      icon="cloud"
      name={<>Practice copy of Linear, from <When at={copy.practice.since} form="at" /></>}
      actions={close}
    >
      Try anything you like. Linear and your real board never notice, and agents can only look.
    </Bar>
  )
}

interface BarProps {
  kind: 'test' | 'backup' | 'practice'
  icon: IconName
  name: ReactNode
  children: string
  actions?: ReactNode
}

function Bar({ kind, icon, name, children, actions }: BarProps) {
  return (
    <section className={`copy-bar copy-bar-${kind}`} aria-label="Which copy this is">
      <Icon name={icon} />
      <p>
        <strong>{name}</strong> <span>{children}</span>
      </p>
      {actions}
    </section>
  )
}
