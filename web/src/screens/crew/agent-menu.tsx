import { AgentLines } from '../../parts/actions/agent.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'

export interface AgentMenuProps {
  name: string
  href: string
  room: string
  give?: (() => void) | string | undefined
  onContext?: (() => void) | undefined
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
    <Actions name={name} label={`More about ${name}`} returnTo={returnTo}>
      <AgentLines {...props} />
    </Actions>
  )
}
