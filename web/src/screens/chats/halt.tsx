import { useRef, type ReactNode } from 'react'
import { CopyError } from '../../parts/copy-button.tsx'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import type { Color } from '../../theme/palettes.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'

interface HaltProps {
  icon: IconName
  color?: Color
  title: string
  children: ReactNode
  actions?: ReactNode
  /** Below its buttons: why the server said no to one of them. */
  no?: ReactNode
  /** Where the focus goes with its buttons, once they have done what they are for. */
  returnTo: ReturnTo
}

/** What came in between, where the answer would go on, and what can be done about it. It stands in
    something with the role `status` that is there before it comes: VoiceOver only reads out
    what comes into something that it knows. */
export function Halt({ icon, color = 'mut', title, children, actions, no, returnTo }: HaltProps) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const detail = useRef<HTMLDivElement>(null)
  return (
    <div ref={box} className="halt">
      <Icon name={icon} color={color} />
      <div className="halt-words">
        <strong>
          <Words>{title}</Words>
        </strong>
        <div ref={detail}>{children}</div>
        <div className="halt-actions">
          {actions}
          <CopyError message={() => [title, detail.current?.textContent].join('\n')} />
        </div>
        {no}
      </div>
    </div>
  )
}
