import { offToWrite } from '../away.ts'
import type { AgentMenuProps } from '../../screens/crew/agent-menu.tsx'
import { MenuItem, MenuRule, MenuSection } from './offer.tsx'
import { Destinations } from './actions.tsx'

export function AgentLines({ href, room, give, rulesHref, onChange, onShowSignOn, onPause, onTakeBack, onRetire, isWriting = false, off }: AgentMenuProps) {
  return <>
    <Destinations href={href} />
    <MenuRule />
    <MenuItem icon="rooms" href={room}>Write to agent</MenuItem>
    <MenuItem icon="plus" off={off ?? (typeof give === 'function' ? undefined : give ?? 'New issues aren’t available here')} onAction={typeof give === 'function' ? give : undefined}>Give an issue…</MenuItem>
    <MenuItem icon="write" off={offToWrite(off)} onAction={onChange}>
      {isWriting ? 'Resume draft' : 'Edit'}
    </MenuItem>
    <MenuItem icon="send" onAction={onShowSignOn}>
      Sign-on instructions
    </MenuItem>
    {rulesHref && <MenuItem icon="list" href={rulesHref}>View rules</MenuItem>}
    <MenuRule />
    <MenuItem icon="pause" off={off ?? (onPause ? undefined : 'New work is paused')} onAction={onPause}>Pause new work…</MenuItem>
    {onTakeBack && <MenuItem icon="undo" off={off} onAction={onTakeBack}>Undo changes since…</MenuItem>}
    <MenuRule />
    <MenuItem icon="moon" off={off} onAction={onRetire}>
      Retire…
    </MenuItem>
  </>
}

export function SeveralAgents({ count, off, move, clear }: { count: number; off: string | undefined; move: () => void; clear: () => void }) {
  return <MenuSection title={`${String(count)} agents selected`}>
    <MenuItem icon="person" off={off} onAction={move}>Move to another account…</MenuItem>
    <MenuItem icon="close" onAction={clear}>Clear selection</MenuItem>
  </MenuSection>
}
