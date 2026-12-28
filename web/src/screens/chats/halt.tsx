import type { ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import type { Color } from '../../theme/palettes.ts'
import { Words } from '../../parts/long-words.tsx'

interface HaltProps {
  icon: IconName
  color?: Color
  title: string
  children: ReactNode
  actions?: ReactNode
}

/** What came in between, where the answer would go on, and what can be done about it. It stands in
    something with the role `status` that is there before it comes: VoiceOver only reads out
    what comes into something that it knows. */
export function Halt({ icon, color = 'mut', title, children, actions }: HaltProps) {
  return (
    <div className="halt">
      <Icon name={icon} color={color} />
      <div className="halt-words">
        <strong>
          <Words>{title}</Words>
        </strong>
        <div>{children}</div>
        {actions && <div className="halt-actions">{actions}</div>}
      </div>
    </div>
  )
}
