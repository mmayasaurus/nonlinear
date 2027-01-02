import { offToWrite } from '../away.ts'
import { MenuItem, MenuRule } from './offer.tsx'
import { Destinations, WithDestinations } from './actions.tsx'

interface RoomProps {
  href: string
  search?: (() => void) | undefined
  mark?: (() => void) | undefined
  hide?: (() => void) | undefined
  settled?: (() => void) | undefined
  hides?: boolean | undefined
  off?: string | undefined
}

export function RoomActions({ href, search, mark, hide, settled, hides, off }: RoomProps) {
  return <WithDestinations page={!!search} href={href}>
    <MenuItem icon="search" onAction={search} {...(!search && { href: href + '&find=1' })}>Search this room</MenuItem>
    <MenuItem icon="check" off={off ?? (mark ? undefined : hides !== undefined ? 'No unread messages' : 'Open the room first')} onAction={mark}>Mark all as read</MenuItem>
    <MenuItem icon="away" off={settled ? undefined : hides !== undefined ? 'No resolved messages' : 'Open the room first'} onAction={settled}>{hides ? 'Show resolved' : 'Hide resolved'}</MenuItem>
    {hide && <MenuRule />}
    {hide && <MenuItem icon="close" off={off} onAction={hide}>Hide from Rooms list</MenuItem>}
  </WithDestinations>
}

export function NoticeActions({ issue, read, off }: { issue?: string | undefined; read?: (() => void) | undefined; off?: string | undefined }) {
  return <>
    {issue && <MenuItem icon="todo" href={issue}>Open issue</MenuItem>}
    {read && <MenuItem icon="check" off={off} onAction={read}>Mark as read</MenuItem>}
  </>
}

export function ViewLines({ href, edit }: { href: string; edit?: () => void }) {
  return <>
    <Destinations href={href} />
    <MenuRule />
    <MenuItem icon="write" onAction={edit} {...(!edit && { href: href + '?edit=1' })}>Edit saved view…</MenuItem>
  </>
}

export function CycleLines({ add, choose, off }: { add?: (() => void) | undefined; choose?: (() => void) | undefined; off?: string | undefined }) {
  return <>
    <MenuItem icon="plus" onAction={add} off={off ?? (add ? undefined : 'This cycle has ended')}>New issue</MenuItem>
    <MenuItem icon="list" onAction={choose} off={off ?? (choose ? undefined : 'This cycle has ended')}>Choose issues…</MenuItem>
  </>
}

export function MilestoneLines({ href, add, edit, discard, trash, off }: {
  href: string; add: (() => void) | undefined; edit: () => void; discard: (() => void) | undefined; trash: () => void; off: string | undefined
}) {
  return <>
    <Destinations href={href} />
    <MenuRule />
    <MenuItem icon="plus" off={off ?? (add ? undefined : 'New issues aren’t available here')} onAction={add}>New issue…</MenuItem>
    <MenuItem icon="write" off={offToWrite(off)} onAction={edit}>{discard ? 'Continue editing' : 'Edit'}</MenuItem>
    {discard && <MenuItem onAction={discard}>Discard draft</MenuItem>}
    <MenuRule />
    <MenuItem icon="trash" off={off} onAction={trash}>Move to Trash</MenuItem>
  </>
}
