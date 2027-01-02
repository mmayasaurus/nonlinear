import { Title } from '../title.tsx'
import { offToWrite } from '../away.ts'
import type { AgentMenuProps } from '../../screens/crew/agent-menu.tsx'
import { MenuItem, MenuRule, MenuSection } from './offer.tsx'
import { Destinations } from './actions.tsx'

export function AgentLines({ name, href, room, give, onContext, rulesHref, onChange, onShowSignOn, onPause, onTakeBack, onRetire, isWriting = false, off }: AgentMenuProps) {
  const message = `Message ${name}`
  const issue = `New issue for ${name}…`
  return <>
    <Destinations href={href} />
    <MenuRule />
    <MenuItem icon="rooms" href={room} text={message}><Title lines={1}>{message}</Title></MenuItem>
    <MenuItem icon="plus" off={off ?? (typeof give === 'function' ? undefined : give ?? 'New issues aren’t available here')} onAction={typeof give === 'function' ? give : undefined} text={issue}><Title lines={1}>{issue}</Title></MenuItem>
    <MenuItem icon="write" off={offToWrite(off)} onAction={onChange}>
      {isWriting ? 'Resume draft' : 'Edit'}
    </MenuItem>
    {onContext && <MenuItem icon="brain" off={off} onAction={onContext}>Memory and rule files…</MenuItem>}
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
