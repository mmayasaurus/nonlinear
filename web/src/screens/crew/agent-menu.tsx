import { IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'

export interface AgentMenuProps {
  name: string
  onChange: () => void
  onShowSignOn: () => void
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
export function AgentMenu({ name, onChange, onShowSignOn, onRetire, isWriting = false, off, returnTo }: AgentMenuProps) {
  return (
    <Menu
      label={name}
      width={236}
      button={<IconButton icon="more" label={`More about ${name}`} iconSize={18} />}
      {...(returnTo && { returnTo })}
    >
      <MenuItem icon="write" off={off} onAction={onChange}>
        {isWriting ? 'Go on writing' : 'Change it'}
      </MenuItem>
      <MenuItem icon="send" onAction={onShowSignOn}>
        Show how to sign on
      </MenuItem>
      <MenuRule />
      <MenuItem icon="moon" off={off} onAction={onRetire}>
        Retire…
      </MenuItem>
    </Menu>
  )
}
