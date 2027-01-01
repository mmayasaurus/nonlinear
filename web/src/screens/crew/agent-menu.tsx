import { offToWrite } from '../../parts/away.ts'
import { IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'

export interface AgentMenuProps {
  name: string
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
export function AgentMenu({ name, onContext, rulesHref, onChange, onShowSignOn, onPause, onTakeBack, onRetire, isWriting = false, off, returnTo }: AgentMenuProps) {
  return (
    <Menu
      label={name}
      width={236}
      button={<IconButton icon="more" label={`More about ${name}`} iconSize={18} />}
      {...(returnTo && { returnTo })}
    >
      <MenuItem icon="write" off={offToWrite(off)} onAction={onChange}>
        {isWriting ? 'Resume draft' : 'Edit'}
      </MenuItem>
      {onContext && <MenuItem icon="brain" off={off} onAction={onContext}>Memory and rules…</MenuItem>}
      <MenuItem icon="send" onAction={onShowSignOn}>
        Sign-on instructions
      </MenuItem>
      {rulesHref && <MenuItem icon="list" href={rulesHref}>View rules</MenuItem>}
      <MenuRule />
      {onPause && <MenuItem icon="pause" off={off} onAction={onPause}>Pause new work…</MenuItem>}
      {onTakeBack && <MenuItem icon="undo" off={off} onAction={onTakeBack}>Undo changes since…</MenuItem>}
      {(onPause ?? onTakeBack) && <MenuRule />}
      <MenuItem icon="moon" off={off} onAction={onRetire}>
        Retire…
      </MenuItem>
    </Menu>
  )
}
