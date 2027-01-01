import { AgentLines } from '../../parts/actions/agent.tsx'
import { IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Menu } from '../../parts/menu.tsx'

export interface AgentMenuProps {
  name: string
  href: string
  room: string
  give?: (() => void) | undefined
  rulesHref?: string | undefined
  onChange: () => void
  onShowSignOn: () => void
  /** Opens "Pause new work" for this agent. Without it that line isn't there. */
  onPause?: (() => void) | undefined
  /** Opens "Take back what … did". Without it that line isn't there. */
  onTakeBack?: (() => void) | undefined
  /** Asks first: it opens `AgentRetire`. */
  onRetire: () => void
  /** Somebody began to change it and didn't save: the form still has that. */
  isWriting?: boolean
  /** Why nothing can be changed now. How to sign on can still be read. */
  off?: string | undefined
  /** Who has the focus if the agent has gone from the list meanwhile. */
  returnTo?: ReturnTo
}

/** What there is to do with an agent. */
export function AgentMenu(props: AgentMenuProps) {
  const { name, returnTo } = props
  return (
    <Menu
      label={name}
      width={236}
      button={<IconButton data-action-button icon="more" label={`More about ${name}`} iconSize={18} />}
      {...(returnTo && { returnTo })}
    >
      <AgentLines {...props} />
    </Menu>
  )
}
